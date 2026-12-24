from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import os
import re
import secrets
from fastapi import Depends, HTTPException, Request
from pydantic import BaseModel, Field
from fastapi import APIRouter
from sqlalchemy.orm import Session
from .cache import (
    get_cached_session,
    get_cached_shop_dict,
    invalidate_session_cache,
    invalidate_shop_cache,
    set_cached_session,
)
from .database import get_db
from .models import AuthSession, RateLimitCounter, ShopProfile
from .security import SlidingWindowRateLimiter, get_client_ip

try:
    SESSION_DAYS = min(30, max(1, int(os.getenv("SESSION_DAYS", "14"))))
except ValueError:
    SESSION_DAYS = 14
ABSOLUTE_SESSION_DAYS = 30
PBKDF2_ITERATIONS = 600_000
MAX_PAIR_FAILS = 5
MAX_ACCT_FAILS = 20
MAX_PIN_VERIFY_FAILS = 5

auth_rate_limiter = SlidingWindowRateLimiter(max_requests=25, window_seconds=300)
WEAK_WORDS = {
    "admin", "admin123", "admin1234", "password", "password1", "dukaanos", "qwerty", "qwerty123", "letmein",
}


def validate_pin_strength(secret_val: str):
    clean = secret_val.strip()
    low = clean.lower()
    if len(set(low)) <= 1 or low in WEAK_WORDS:
        raise ValueError(
            "Use a stronger PIN (6+ digits) or Password (8+ characters); avoid repeated characters or common words."
        )
    if clean.isdigit():
        if len(clean) < 6:
            raise ValueError("Numeric PIN must be at least 6 digits (or use an 8+ character mixed password).")
        # Block ascending or descending numeric sequences (e.g. 123456, 654321, 012345)
        asc = "01234567890123456789"
        desc = "98765432109876543210"
        if clean in asc or clean in desc:
            raise ValueError("PIN cannot be a simple sequence like 123456 or 654321.")
    elif len(clean) < 8:
        raise ValueError("Alphanumeric password must be at least 8 characters (or use at least a 6-digit PIN).")


def _get_hash_iterations(stored_hash: str | None) -> int:
    if not stored_hash or "$" not in stored_hash:
        return 0
    try:
        _, iter_str, _, _ = stored_hash.split("$", 3)
        return int(iter_str)
    except Exception:
        return 0


def _db_peek_lock(db: Session, key: str) -> tuple[bool, int]:
    row = db.query(RateLimitCounter).filter(RateLimitCounter.key == key).first()
    if not row or not row.locked_until:
        return True, 0
    now = _utcnow()
    if row.locked_until > now:
        retry = max(1, int((row.locked_until - now).total_seconds()))
        return False, retry
    return True, 0


def _db_record_fail(
    db: Session,
    key: str,
    threshold: int,
    base_seconds: int = 30,
    max_seconds: int = 900,
) -> tuple[int, int]:
    now = _utcnow()
    row = db.query(RateLimitCounter).filter(RateLimitCounter.key == key).first()
    if not row:
        row = RateLimitCounter(key=key, fail_count=1, updated_at=now)
        db.add(row)
    else:
        if row.locked_until and row.locked_until <= now and row.fail_count >= threshold:
            # Decay gently only when previous lock expired long ago (>30m), else keep escalating
            if (now - row.locked_until) > timedelta(minutes=30):
                row.fail_count = 0
        row.fail_count = int(row.fail_count or 0) + 1
        row.updated_at = now

    lock_secs = 0
    if row.fail_count >= threshold:
        exp = min(6, row.fail_count - threshold)
        lock_secs = min(max_seconds, base_seconds * (2 ** exp))
        row.locked_until = now + timedelta(seconds=lock_secs)
    db.commit()
    return row.fail_count, lock_secs


def _db_reset_fail(db: Session, key: str):
    row = db.query(RateLimitCounter).filter(RateLimitCounter.key == key).first()
    if row:
        db.delete(row)
        db.commit()


def verify_pin_with_lockout(
    db: Session,
    shop: ShopProfile,
    sess: AuthSession,
    candidate_pin: str | None,
    revoke_on_limit: bool = True,
) -> bool:
    """Verify current owner PIN/password with persistent DB failure tracking; revoke session after 5 wrong guesses."""
    pin_key = f"pin_verify:{(sess.username or 'admin').lower()}"
    ok_lock, retry_after = _db_peek_lock(db, pin_key)
    if not ok_lock:
        raise HTTPException(
            status_code=429,
            detail=f"Too many incorrect PIN attempts. Retry in {retry_after}s.",
        )

    if not candidate_pin or not verify_secret(candidate_pin, shop.owner_pin_hash):
        fails, _ = _db_record_fail(db, pin_key, threshold=MAX_PIN_VERIFY_FAILS, base_seconds=300, max_seconds=900)
        if revoke_on_limit and fails >= MAX_PIN_VERIFY_FAILS:
            tok_hash = sess.token_hash
            db.query(AuthSession).filter(AuthSession.token_hash == tok_hash).delete(synchronize_session=False)
            db.commit()
            invalidate_session_cache(tok_hash)
            raise HTTPException(
                status_code=401,
                detail="Too many wrong PIN attempts. Session revoked for security — please sign in again.",
            )
        return False

    _db_reset_fail(db, pin_key)
    return True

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
    abs_exp = now + timedelta(days=ABSOLUTE_SESSION_DAYS)
    idle_exp = min(abs_exp, now + timedelta(days=SESSION_DAYS))
    sess = AuthSession(
        token_hash=_hash_token(raw),
        username=username,
        created_at=now,
        expires_at=idle_exp,
        abs_expires_at=abs_exp,
    )
    db.add(sess)
    db.commit()
    set_cached_session(sess.token_hash, sess.username, sess.created_at, sess.expires_at, sess.abs_expires_at)
    return raw


def get_valid_session(request: Request, db: Session, bypass_cache: bool = False) -> AuthSession | None:
    raw = _extract_bearer_token(request)
    if not raw:
        return None
    tok_hash = _hash_token(raw)
    now = _utcnow()
    refresh_threshold = timedelta(days=max(1, SESSION_DAYS // 2))

    if not bypass_cache:
        cached = get_cached_session(tok_hash)
        if cached:
            exp = cached["expires_at"]
            abs_exp = cached["abs_expires_at"] or (
                (cached["created_at"] + timedelta(days=ABSOLUTE_SESSION_DAYS)) if cached["created_at"] else exp
            )
            if exp >= now and abs_exp >= now and (exp - now) >= refresh_threshold:
                return AuthSession(
                    token_hash=tok_hash,
                    username=cached["username"],
                    created_at=cached["created_at"],
                    expires_at=exp,
                    abs_expires_at=abs_exp,
                )

    sess = db.query(AuthSession).filter(AuthSession.token_hash == tok_hash).first()
    if not sess:
        invalidate_session_cache(tok_hash)
        return None
    abs_exp = sess.abs_expires_at or (
        (sess.created_at + timedelta(days=ABSOLUTE_SESSION_DAYS)) if sess.created_at else sess.expires_at
    )
    if sess.expires_at < now or abs_exp < now:
        db.delete(sess)
        db.commit()
        invalidate_session_cache(tok_hash)
        return None
    # Sliding session refresh capped by 30-day absolute lifetime
    if (sess.expires_at - now) < refresh_threshold and abs_exp > sess.expires_at:
        sess.expires_at = min(abs_exp, now + timedelta(days=SESSION_DAYS))
        db.commit()
    set_cached_session(tok_hash, sess.username, sess.created_at, sess.expires_at, sess.abs_expires_at)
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


def require_owner_auth_fresh(request: Request, db: Session = Depends(get_db)) -> AuthSession:
    """DB-attached session check bypassing short cache (for refresh/password/reset)."""
    sess = get_valid_session(request, db, bypass_cache=True)
    if not sess:
        raise HTTPException(
            status_code=401,
            detail="Authentication required. Please sign in as shopkeeper.",
        )
    return sess


class SetupPayload(BaseModel):
    username: str = Field(default="admin", min_length=2, max_length=64)
    password: str = Field(min_length=6, max_length=128)
    setup_token: str = Field(min_length=1, max_length=256)


class LoginPayload(BaseModel):
    username: str = Field(default="admin", min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class ChangePasswordPayload(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_username: str | None = Field(default=None, min_length=2, max_length=64)
    new_password: str = Field(min_length=6, max_length=128)


@router.get("/status")
def auth_status(request: Request, db: Session = Depends(get_db)):
    shop = get_cached_shop_dict(db)
    configured = bool(shop and shop.get("configured"))
    sess = get_valid_session(request, db) if configured else None
    return {
        "configured": configured,
        "authenticated": bool(sess),
        "username": sess.username if sess else None,
        "shop_name_gu": shop["shop_name_gu"] if shop else "DukaanOS",
        "shop_name_en": shop["shop_name_en"] if shop else "Store Login",
        "logo_url": shop["logo_url"] if shop else None,
        "bill_theme_color": (shop.get("bill_theme_color") if shop and shop.get("bill_theme_color") else "#1E3940"),
    }


@router.post("/setup")
def setup_owner_auth(payload: SetupPayload, request: Request, db: Session = Depends(get_db)):
    allowed, retry_after = auth_rate_limiter.check(f"setup:{get_client_ip(request)}")
    if not allowed:
        raise HTTPException(status_code=429, detail=f"Too many attempts. Retry in {retry_after}s.")

    expected_setup_token = os.getenv("SETUP_TOKEN", "").strip()
    if not expected_setup_token:
        raise HTTPException(
            status_code=503,
            detail="Initial setup is disabled until SETUP_TOKEN is configured on the server.",
        )
    if not hmac.compare_digest(payload.setup_token.strip(), expected_setup_token):
        raise HTTPException(status_code=403, detail="Invalid setup token.")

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
    invalidate_shop_cache()

    token = create_session_token(db, clean_user)
    return {"token": token, "username": clean_user}


@router.post("/login")
def login_owner(payload: LoginPayload, request: Request, db: Session = Depends(get_db)):
    client_ip = get_client_ip(request)
    allowed, retry_after = auth_rate_limiter.check(f"login:{client_ip}")
    if not allowed:
        raise HTTPException(status_code=429, detail=f"Too many failed attempts. Retry in {retry_after}s.")

    provided_user = payload.username.strip().lower()
    pair_key = f"login_pair:{client_ip}:{provided_user}"
    acct_key = f"login_acct:{provided_user}"

    pair_ok, pair_retry = _db_peek_lock(db, pair_key)
    if not pair_ok:
        raise HTTPException(
            status_code=429,
            detail=f"Too many wrong attempts from this device. Retry in {pair_retry}s.",
        )
    acct_ok, acct_retry = _db_peek_lock(db, acct_key)
    if not acct_ok:
        raise HTTPException(
            status_code=429,
            detail=f"Account temporarily locked after excessive wrong attempts. Retry in {acct_retry}s.",
        )

    shop = db.query(ShopProfile).first()
    if not shop or not shop.owner_pin_hash:
        raise HTTPException(status_code=400, detail="Shopkeeper login is not set up yet.")

    expected_user = (shop.owner_username or "admin").strip().lower()
    user_ok = hmac.compare_digest(provided_user, expected_user)
    pass_ok = verify_secret(payload.password, shop.owner_pin_hash)

    if not (user_ok and pass_ok):
        _db_record_fail(db, pair_key, threshold=MAX_PAIR_FAILS, base_seconds=30, max_seconds=900)
        _db_record_fail(db, acct_key, threshold=MAX_ACCT_FAILS, base_seconds=300, max_seconds=900)
        raise HTTPException(status_code=401, detail="Invalid username or password/PIN.")

    _db_reset_fail(db, pair_key)
    _db_reset_fail(db, acct_key)
    if _get_hash_iterations(shop.owner_pin_hash) < PBKDF2_ITERATIONS:
        shop.owner_pin_hash = hash_secret(payload.password)
        db.commit()

    token = create_session_token(db, expected_user)
    return {"token": token, "username": expected_user}


@router.post("/refresh")
def refresh_session(sess: AuthSession = Depends(require_owner_auth_fresh), db: Session = Depends(get_db)):
    now = _utcnow()
    abs_exp = sess.abs_expires_at or (
        (sess.created_at + timedelta(days=ABSOLUTE_SESSION_DAYS)) if sess.created_at else now + timedelta(days=ABSOLUTE_SESSION_DAYS)
    )
    if abs_exp <= now:
        db.delete(sess)
        db.commit()
        invalidate_session_cache(sess.token_hash)
        raise HTTPException(status_code=401, detail="Session reached 30-day maximum lifetime. Please sign in again.")
    sess.expires_at = min(abs_exp, now + timedelta(days=SESSION_DAYS))
    db.commit()
    set_cached_session(sess.token_hash, sess.username, sess.created_at, sess.expires_at, sess.abs_expires_at)
    return {"status": "refreshed", "expires_at": sess.expires_at.isoformat()}


@router.post("/logout")
def logout_owner(request: Request, db: Session = Depends(get_db)):
    raw = _extract_bearer_token(request)
    if raw:
        tok_hash = _hash_token(raw)
        db.query(AuthSession).filter(AuthSession.token_hash == tok_hash).delete(synchronize_session=False)
        db.commit()
        invalidate_session_cache(tok_hash)
    return {"status": "logged_out"}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordPayload,
    request: Request,
    db: Session = Depends(get_db),
    sess: AuthSession = Depends(require_owner_auth_fresh),
):
    shop = db.query(ShopProfile).first()
    if not shop or not verify_pin_with_lockout(db, shop, sess, payload.current_password, revoke_on_limit=True):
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
    invalidate_session_cache()
    invalidate_shop_cache()
    if cur_hash:
        set_cached_session(cur_hash, sess.username, sess.created_at, sess.expires_at, sess.abs_expires_at)
    return {"status": "updated", "username": shop.owner_username}
