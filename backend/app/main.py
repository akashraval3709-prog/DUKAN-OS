from contextlib import asynccontextmanager
import logging
import os
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import inspect, text
from .database import Base, SessionLocal, engine
from .routers import customers, dashboard, expenses, orders, products, sales, shop
from .security import SlidingWindowRateLimiter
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


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _ensure_schema_migrations()
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


enable_docs = os.getenv("ENABLE_DOCS", "false").strip().lower() == "true"

app = FastAPI(
    title="DukaanOS API",
    description="Smart Kirana & Grocery Store Management Platform (TiDB + SQLite compatible)",
    version="2.4.1",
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
    allow_headers=["Content-Type", "X-Admin-Key", "X-DukaanOS-Confirm"],
)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    # Enforce payload size and write rate limiting on state-changing requests
    if request.method in ("POST", "PUT", "PATCH", "DELETE"):
        content_length = request.headers.get("content-length")
        if content_length:
            try:
                if int(content_length) > MAX_WRITE_BODY_BYTES:
                    return JSONResponse(
                        status_code=413,
                        content={"detail": "Request payload too large (max 512 KB)."},
                    )
            except ValueError:
                return JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header."})

        forwarded_for = request.headers.get("x-forwarded-for", "")
        client_ip = (
            forwarded_for.split(",")[0].strip()
            if forwarded_for
            else (request.client.host if request.client else "unknown")
        )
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
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(Exception)
async def safe_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error. Please try again."},
    )


app.include_router(shop.router)
app.include_router(dashboard.router)
app.include_router(products.router)
app.include_router(sales.router)
app.include_router(customers.router)
app.include_router(orders.router)
app.include_router(expenses.router)


@app.get("/")
def root():
    return {"app": "DukaanOS Backend", "version": "2.4.1", "health": "/api/shop/health"}
