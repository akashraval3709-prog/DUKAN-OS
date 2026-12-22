from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import os
import secrets
from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel, Field
from fastapi import APIRouter
from sqlalchemy.orm import Session
from .database import get_db
from .models import AuthSession, ShopProfile
from .security import SlidingWindowRateLimiter, get_client_ip

try:
    SESSION_DAYS = min(30, max(1, int(os.getenv("SESSION_DAYS", "14"))))
except ValueError:
    SESSION_DAYS = 14
PBKDF2_ITERATIONS = 180_000
auth_rate_limiter = SlidingWindowRateLimiter(max_requests=15, window_seconds=300)
account_fail_limiter = SlidingWindowRateLimiter(max_requests=6, window_seconds=300)
WEAK_SECRETS = {
    "0000", "1111", "2222", "3333", "4444", "5555", "6666", "7777", "8888", "9999",
    "1234", "4321", "12345", "123456", "654321", "admin", "password", "pass", "dukaanos", "qwerty",
}


def validate_pin_strength(secret_val: str):
    clean = secret_val.strip().lower()
    if clean in WEAK_SECRETS or len(set(clean)) <= 1:
        raise ValueError(
            "Password/PIN is too weak or common (avoid 1234, 0000, admin, repeated digits). Use 6+ characters."
        )

router = APIRouter(prefix="/api/auth", tags=["Owner Authentication"])


def _utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def hash_secret(plain: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", plain.encode("utf-8"), bytes.fromhex(salt), PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${dk.hex()}"


def verify_secret(plain: str, stored_hash: str | None) -> bool:
    if not stored_hash or "$" not in stored_hash:
        return False
    try:
        algo, iter_str, salt_hex, hash_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iters = int(iter_str)
        dk = hashlib.pbkdf2_hmac("sha256", plain.encode("utf-8"), bytes.fromhex(salt_hex), iters)
        return hmac.compare_digest(dk.hex(), hash_hex)
    except Exception:
        return False


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _extract_bearer_token(request: Request) -> str | None:
    auth_header = request.headers.get("Authorization", "").strip()
    if auth_header.lower().startswith("bearer "):
        tok = auth_header[7:].strip()
        return tok or None
    return None


def create_session_token(db: Session, username: str) -> str:
    # Prune expired sessions opportunistically
    now = _utcnow()
    db.query(AuthSession).filter(AuthSession.expires_at < now).delete(synchronize_session=False)
    raw = secrets.token_urlsafe(32)
    sess = AuthSession(
        token_hash=_hash_token(raw),
        username=username,
        created_at=now,
        expires_at=now + timedelta(days=SESSION_DAYS),
    )
    db.add(sess)
    db.commit()
    return raw


def get_valid_session(request: Request, db: Session) -> AuthSession | None:
    raw = _extract_bearer_token(request)
    if not raw:
        return None
    sess = db.query(AuthSession).filter(AuthSession.token_hash == _hash_token(raw)).first()
    if not sess:
        return None
    now = _utcnow()
    if sess.expires_at < now:
        db.delete(sess)
        db.commit()
        return None
    # Sliding session refresh when past half of lifetime
    if (sess.expires_at - now) < timedelta(days=max(1, SESSION_DAYS // 2)):
        sess.expires_at = now + timedelta(days=SESSION_DAYS)
        db.commit()
    return sess


def require_owner_auth(request: Request, db: Session = Depends(get_db)) -> AuthSession:
    """Dependency to strictly protect all shopkeeper dashboard & business endpoints."""
    sess = get_valid_session(request, db)
    if not sess:
        raise HTTPException(
            status_code=401,
            detail="Authentication required. Please sign in as shopkeeper.",
        )
    return sess


class SetupPayload(BaseModel):
    username: str = Field(default="admin", min_length=2, max_length=64)
    password: str = Field(min_length=4, max_length=128)


class LoginPayload(BaseModel):
    username: str = Field(default="admin", min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class ChangePasswordPayload(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_username: str | None = Field(default=None, min_length=2, max_length=64)
    new_password: str = Field(min_length=4, max_length=128)


@router.get("/status")
def auth_status(request: Request, db: Session = Depends(get_db)):
    shop = db.query(ShopProfile).first()
    configured = bool(shop and shop.owner_pin_hash)
    sess = get_valid_session(request, db) if configured else None
    return {
        "configured": configured,
        "authenticated": bool(sess),
        "username": sess.username if sess else None,
        "shop_name_gu": shop.shop_name_gu if shop else "DukaanOS",
        "shop_name_en": shop.shop_name_en if shop else "Store Login",
        "logo_url": shop.logo_url if shop else None,
        "bill_theme_color": (shop.bill_theme_color if shop and shop.bill_theme_color else "#1E3940"),
    }


@router.post("/setup")
def setup_owner_auth(payload: SetupPayload, request: Request, db: Session = Depends(get_db)):
    allowed, retry_after = auth_rate_limiter.check(f"setup:{get_client_ip(request)}")
    if not allowed:
        raise HTTPException(status_code=429, detail=f"Too many attempts. Retry in {retry_after}s.")

    shop = db.query(ShopProfile).first()
    if not shop:
        raise HTTPException(status_code=404, detail="Shop profile not initialized.")
    if shop.owner_pin_hash:
        raise HTTPException(status_code=403, detail="Shopkeeper account is already configured. Please sign in.")

    clean_user = payload.username.strip().lower()
    if not clean_user:
        raise HTTPException(status_code=400, detail="Username is required.")
    try:
        validate_pin_strength(payload.password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    shop.owner_username = clean_user
    shop.owner_pin_hash = hash_secret(payload.password)
    db.commit()

    token = create_session_token(db, clean_user)
    return {"token": token, "username": clean_user}


@router.post("/login")
def login_owner(payload: LoginPayload, request: Request, db: Session = Depends(get_db)):
    client_ip = get_client_ip(request)
    allowed, retry_after = auth_rate_limiter.check(f"login:{client_ip}")
    if not allowed:
        raise HTTPException(status_code=429, detail=f"Too many failed attempts. Retry in {retry_after}s.")

    provided_user = payload.username.strip().lower()
    acct_key = f"acct:{provided_user}"
    acct_ok, acct_retry = account_fail_limiter.peek(acct_key)
    if not acct_ok:
        raise HTTPException(
            status_code=429,
            detail=f"Account temporarily locked after repeated wrong PIN attempts. Retry in {acct_retry}s.",
        )

    shop = db.query(ShopProfile).first()
    if not shop or not shop.owner_pin_hash:
        raise HTTPException(status_code=400, detail="Shopkeeper login is not set up yet.")

    expected_user = (shop.owner_username or "admin").strip().lower()
    user_ok = hmac.compare_digest(provided_user, expected_user)
    pass_ok = verify_secret(payload.password, shop.owner_pin_hash)

    if not (user_ok and pass_ok):
        account_fail_limiter.check(acct_key)
        raise HTTPException(status_code=401, detail="Invalid username or password/PIN.")

    account_fail_limiter.reset(acct_key)
    token = create_session_token(db, expected_user)
    return {"token": token, "username": expected_user}


@router.post("/refresh")
def refresh_session(sess: AuthSession = Depends(require_owner_auth), db: Session = Depends(get_db)):
    now = _utcnow()
    sess.expires_at = now + timedelta(days=SESSION_DAYS)
    db.commit()
    return {"status": "refreshed", "expires_at": sess.expires_at.isoformat()}


@router.post("/logout")
def logout_owner(request: Request, db: Session = Depends(get_db)):
    raw = _extract_bearer_token(request)
    if raw:
        db.query(AuthSession).filter(AuthSession.token_hash == _hash_token(raw)).delete(synchronize_session=False)
        db.commit()
    return {"status": "logged_out"}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordPayload,
    request: Request,
    db: Session = Depends(get_db),
    sess: AuthSession = Depends(require_owner_auth),
):
    shop = db.query(ShopProfile).first()
    if not shop or not verify_secret(payload.current_password, shop.owner_pin_hash):
        raise HTTPException(status_code=401, detail="Current password/PIN is incorrect.")

    try:
        validate_pin_strength(payload.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    if payload.new_username:
        shop.owner_username = payload.new_username.strip().lower()
    shop.owner_pin_hash = hash_secret(payload.new_password)

    # Invalidate other old sessions for safety, keep current session valid
    raw = _extract_bearer_token(request)
    cur_hash = _hash_token(raw) if raw else ""
    db.query(AuthSession).filter(AuthSession.token_hash != cur_hash).delete(synchronize_session=False)
    if payload.new_username:
        sess.username = shop.owner_username
    db.commit()
    return {"status": "updated", "username": shop.owner_username}
