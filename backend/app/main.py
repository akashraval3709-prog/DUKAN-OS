import asyncio
from contextlib import asynccontextmanager
import logging
import os
from urllib.request import Request as UrlRequest, urlopen
from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import inspect, text
from .auth import require_owner_auth, router as auth_router
from .batches import backfill_missing_batches
from .database import Base, SessionLocal, engine
from .routers import customers, dashboard, expenses, orders, products, sales, shop
from .security import SlidingWindowRateLimiter, get_client_ip
from .seed import seed_database

logger = logging.getLogger("dukaanos")


def _ensure_schema_migrations():
    """Safely apply lightweight additive column migrations on existing DBs."""
    try:
        inspector = inspect(engine)
        if "products" not in inspector.get_table_names():
            return
        cols = {c["name"] for c in inspector.get_columns("products")}
        if "barcode" not in cols:
            dialect = engine.dialect.name.lower()
            with engine.begin() as conn:
                if "sqlite" in dialect:
                    conn.execute(text("ALTER TABLE products ADD COLUMN barcode VARCHAR(64)"))
                    conn.execute(
                        text("CREATE UNIQUE INDEX IF NOT EXISTS ix_products_barcode ON products (barcode)")
                    )
                else:
                    conn.execute(text("ALTER TABLE products ADD COLUMN barcode VARCHAR(64) NULL"))
                    try:
                        conn.execute(text("CREATE UNIQUE INDEX ix_products_barcode ON products (barcode)"))
                    except Exception:
                        logger.info("ix_products_barcode already exists or skipped")
            logger.info("Applied migration: added products.barcode column")

        if "image_url" not in cols:
            dialect = engine.dialect.name.lower()
            col_type = "TEXT" if "sqlite" in dialect else "MEDIUMTEXT NULL"
            with engine.begin() as conn:
                conn.execute(text(f"ALTER TABLE products ADD COLUMN image_url {col_type}"))
            logger.info("Applied migration: added products.image_url column")

        if "sale_items" in inspector.get_table_names():
            si_cols = {c["name"] for c in inspector.get_columns("sale_items")}
            if "batch_id" not in si_cols:
                dialect = engine.dialect.name.lower()
                with engine.begin() as conn:
                    if "sqlite" in dialect:
                        conn.execute(text("ALTER TABLE sale_items ADD COLUMN batch_id INTEGER"))
                    else:
                        conn.execute(text("ALTER TABLE sale_items ADD COLUMN batch_id INT NULL"))
                logger.info("Applied migration: added sale_items.batch_id column")

        if "shop_profiles" in inspector.get_table_names():
            sp_cols = {c["name"] for c in inspector.get_columns("shop_profiles")}
            dialect = engine.dialect.name.lower()
            is_sqlite = "sqlite" in dialect
            shop_migrations = [
                ("logo_url", "TEXT" if is_sqlite else "MEDIUMTEXT NULL"),
                ("tagline", "VARCHAR(160)" if is_sqlite else "VARCHAR(160) NULL"),
                ("gst_number", "VARCHAR(32)" if is_sqlite else "VARCHAR(32) NULL"),
                ("bill_prefix", "VARCHAR(16) DEFAULT 'BILL'" if is_sqlite else "VARCHAR(16) NULL DEFAULT 'BILL'"),
                ("bill_theme_color", "VARCHAR(16) DEFAULT '#1E3940'" if is_sqlite else "VARCHAR(16) NULL DEFAULT '#1E3940'"),
                ("bill_footer_note", "VARCHAR(300)" if is_sqlite else "VARCHAR(300) NULL"),
                ("bill_terms", "VARCHAR(300)" if is_sqlite else "VARCHAR(300) NULL"),
                ("signature_label", "VARCHAR(120)" if is_sqlite else "VARCHAR(120) NULL"),
                ("show_watermark", "INTEGER DEFAULT 1" if is_sqlite else "INT NOT NULL DEFAULT 1"),
                ("show_powered_by", "INTEGER DEFAULT 0" if is_sqlite else "INT NOT NULL DEFAULT 0"),
                ("owner_username", "VARCHAR(64) DEFAULT 'admin'" if is_sqlite else "VARCHAR(64) NULL DEFAULT 'admin'"),
                ("owner_pin_hash", "VARCHAR(255)" if is_sqlite else "VARCHAR(255) NULL"),
            ]
            with engine.begin() as conn:
                for col_name, col_def in shop_migrations:
                    if col_name not in sp_cols:
                        conn.execute(text(f"ALTER TABLE shop_profiles ADD COLUMN {col_name} {col_def}"))
                        logger.info("Applied migration: added shop_profiles.%s column", col_name)

        if "auth_sessions" in inspector.get_table_names():
            as_cols = {c["name"] for c in inspector.get_columns("auth_sessions")}
            if "abs_expires_at" not in as_cols:
                with engine.begin() as conn:
                    conn.execute(text("ALTER TABLE auth_sessions ADD COLUMN abs_expires_at DATETIME NULL"))
                logger.info("Applied migration: added auth_sessions.abs_expires_at column")

        if "shop_expenses" in inspector.get_table_names():
            ex_cols = {c["name"] for c in inspector.get_columns("shop_expenses")}
            dialect = engine.dialect.name.lower()
            is_sqlite = "sqlite" in dialect
            with engine.begin() as conn:
                if "deleted_at" not in ex_cols:
                    conn.execute(text("ALTER TABLE shop_expenses ADD COLUMN deleted_at DATETIME NULL"))
                    logger.info("Applied migration: added shop_expenses.deleted_at column")
                if "deleted_by" not in ex_cols:
                    col_def = "VARCHAR(64)" if is_sqlite else "VARCHAR(64) NULL"
                    conn.execute(text(f"ALTER TABLE shop_expenses ADD COLUMN deleted_by {col_def}"))
                    logger.info("Applied migration: added shop_expenses.deleted_by column")
    except Exception:
        logger.exception("Schema migration check failed")

DEFAULT_ALLOWED_ORIGINS = [
    "https://dukan-os.pages.dev",
    "https://localhost",
    "http://localhost",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "capacitor://localhost",
]

MAX_WRITE_BODY_BYTES = 512 * 1024  # 512 KB cap per write request
write_rate_limiter = SlidingWindowRateLimiter(max_requests=150, window_seconds=60)


def _ping_health_sync(url: str) -> int:
    req = UrlRequest(url, headers={"User-Agent": "DukaanOS-KeepAlive/1.0"})
    with urlopen(req, timeout=15) as resp:
        return getattr(resp, "status", 200)


async def _keep_alive_loop():
    """Periodically ping own public /api/shop/health URL on Render to reduce idle spin-down."""
    enabled = os.getenv("KEEP_ALIVE_ENABLED", "true").strip().lower() not in ("0", "false", "no")
    if not enabled:
        logger.info("Keep-alive loop disabled via KEEP_ALIVE_ENABLED")
        return

    custom_url = os.getenv("KEEP_ALIVE_URL", "").strip()
    render_url = os.getenv("RENDER_EXTERNAL_URL", "").strip().rstrip("/")
    target_url = custom_url or (f"{render_url}/api/shop/health" if render_url else "")
    if not target_url or not target_url.startswith(("http://", "https://")):
        logger.info("Keep-alive loop inactive (no RENDER_EXTERNAL_URL or KEEP_ALIVE_URL set)")
        return

    try:
        interval = max(60, int(os.getenv("KEEP_ALIVE_INTERVAL_SECONDS", "780")))
    except ValueError:
        interval = 780

    logger.info("Keep-alive loop active: pinging %s every %ss", target_url, interval)
    try:
        while True:
            await asyncio.sleep(interval)
            try:
                status = await asyncio.to_thread(_ping_health_sync, target_url)
                logger.info("Keep-alive ping OK (%s) -> %s", status, target_url)
            except Exception as exc:
                logger.warning("Keep-alive ping failed for %s: %s", target_url, exc)
    except asyncio.CancelledError:
        logger.info("Keep-alive loop stopped")
        raise


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _ensure_schema_migrations()
    db = SessionLocal()
    try:
        seed_database(db)
        backfill_missing_batches(db)
    finally:
        db.close()
    keep_alive_task = asyncio.create_task(_keep_alive_loop())
    try:
        yield
    finally:
        keep_alive_task.cancel()
        try:
            await keep_alive_task
        except asyncio.CancelledError:
            pass


enable_docs = os.getenv("ENABLE_DOCS", "false").strip().lower() == "true"

app = FastAPI(
    title="DukaanOS API",
    description="Smart Kirana & Grocery Store Management Platform (TiDB + SQLite compatible)",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs" if enable_docs else None,
    redoc_url="/redoc" if enable_docs else None,
    openapi_url="/openapi.json" if enable_docs else None,
)

raw_origins = os.getenv("ALLOWED_ORIGINS", "").strip()
if raw_origins == "*":
    origins = ["*"]
elif raw_origins:
    origins = [o.strip() for o in raw_origins.split(",") if o.strip()]
else:
    origins = DEFAULT_ALLOWED_ORIGINS

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False if origins == ["*"] else True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Admin-Key", "X-DukaanOS-Confirm"],
)
app.add_middleware(GZipMiddleware, minimum_size=500)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    # Rate limit state-changing requests
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        client_ip = get_client_ip(request)
        allowed, retry_after = write_rate_limiter.check(client_ip)
        if not allowed:
            return JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={"detail": "Too many write requests. Please slow down and retry shortly."},
            )

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(self), microphone=(self), geolocation=()"
    response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


class ChunkSafeBodyLimitMiddleware:
    """Pure ASGI byte-counting middleware rejecting > max_bytes payloads even with chunked encoding."""

    def __init__(self, app, max_bytes: int = MAX_WRITE_BODY_BYTES):
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope.get("method") not in ("POST", "PUT", "PATCH", "DELETE"):
            await self.app(scope, receive, send)
            return

        # Fast-reject when Content-Length is already oversized
        for name, val in scope.get("headers") or []:
            if name.lower() == b"content-length":
                try:
                    if int(val.decode("ascii")) > self.max_bytes:
                        resp = JSONResponse(
                            status_code=413,
                            content={"detail": "Request payload too large (max 512 KB)."},
                        )
                        await resp(scope, receive, send)
                        return
                except ValueError:
                    resp = JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header."})
                    await resp(scope, receive, send)
                    return

        chunks: list[bytes] = []
        received = 0
        more_body = True
        while more_body:
            message = await receive()
            msg_type = message.get("type")
            if msg_type == "http.disconnect":
                await self.app(scope, receive, send)
                return
            if msg_type == "http.request":
                body = message.get("body", b"")
                received += len(body)
                if received > self.max_bytes:
                    resp = JSONResponse(
                        status_code=413,
                        content={"detail": "Request payload too large (max 512 KB)."},
                    )
                    await resp(scope, receive, send)
                    return
                if body:
                    chunks.append(body)
                more_body = bool(message.get("more_body", False))
            else:
                break

        full_body = b"".join(chunks)
        body_sent = False

        async def replay_receive():
            nonlocal body_sent
            if not body_sent:
                body_sent = True
                return {"type": "http.request", "body": full_body, "more_body": False}
            return await receive()

        await self.app(scope, replay_receive, send)


app.add_middleware(ChunkSafeBodyLimitMiddleware, max_bytes=MAX_WRITE_BODY_BYTES)


@app.exception_handler(Exception)
async def safe_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error. Please try again."},
    )


_owner_deps = [Depends(require_owner_auth)]

app.include_router(auth_router)
app.include_router(shop.router)
app.include_router(dashboard.router, dependencies=_owner_deps)
app.include_router(products.router, dependencies=_owner_deps)
app.include_router(sales.router, dependencies=_owner_deps)
app.include_router(customers.router, dependencies=_owner_deps)
app.include_router(orders.router, dependencies=_owner_deps)
app.include_router(expenses.router, dependencies=_owner_deps)


@app.get("/")
def root():
    return {"app": "DukaanOS Backend", "version": "1.0.0", "health": "/api/shop/health"}
