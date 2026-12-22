import hmac
import ipaddress
import os
import time
from collections import defaultdict, deque
from threading import Lock
from urllib.parse import urlparse
from fastapi import HTTPException, Request
from .database import IS_SQLITE

ALLOWED_APK_HOSTS = {
    "dukan-os.pages.dev",
    "github.com",
    "objects.githubusercontent.com",
}


def lock_query(query):
    """Apply SELECT ... FOR UPDATE on MySQL/TiDB while remaining SQLite-safe."""
    if IS_SQLITE:
        return query
    return query.with_for_update()


def get_client_ip(request: Request) -> str:
    """Resolve real client IP from rightmost trusted proxy hop instead of trusting spoofable left X-Forwarded-For."""
    try:
        proxy_count = max(0, int(os.getenv("TRUSTED_PROXY_COUNT", "1")))
    except ValueError:
        proxy_count = 1

    direct_ip = request.client.host if request.client else "unknown"
    if proxy_count <= 0:
        return direct_ip

    fwd = request.headers.get("x-forwarded-for", "").strip()
    if not fwd:
        return direct_ip

    valid_ips: list[str] = []
    for raw in fwd.split(","):
        candidate = raw.strip()
        if not candidate:
            continue
        try:
            valid_ips.append(str(ipaddress.ip_address(candidate)))
        except ValueError:
            continue

    if not valid_ips:
        return direct_ip
    idx = max(0, len(valid_ips) - proxy_count)
    return valid_ips[idx]


def has_valid_admin_key(request: Request) -> bool:
    configured = os.getenv("ADMIN_API_KEY", "").strip()
    if not configured:
        return False
    provided = request.headers.get("X-Admin-Key", "").strip()
    return bool(provided and hmac.compare_digest(provided, configured))


def require_admin_key(request: Request):
    """Protect sensitive admin endpoints (like APK rollout updates) with X-Admin-Key."""
    configured = os.getenv("ADMIN_API_KEY", "").strip()
    if not configured:
        raise HTTPException(
            status_code=403,
            detail="Admin updates require ADMIN_API_KEY configured on the server.",
        )
    if not has_valid_admin_key(request):
        raise HTTPException(status_code=403, detail="Invalid or missing X-Admin-Key.")


def verify_reset_request(request: Request):
    """Guard destructive demo-reset endpoint against CSRF; owner PIN is verified in router."""
    if has_valid_admin_key(request):
        return

    if request.headers.get("X-DukaanOS-Confirm", "").strip().lower() != "reset":
        raise HTTPException(
            status_code=403,
            detail="Missing X-DukaanOS-Confirm confirmation header.",
        )


def validate_apk_download_url(url: str) -> str:
    clean = url.strip()
    parsed = urlparse(clean)
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError("download_url must use https://")
    host = (parsed.hostname or "").lower()
    if os.getenv("ALLOW_CUSTOM_DOWNLOAD_ORIGIN", "").lower() != "true":
        if host not in ALLOWED_APK_HOSTS:
            raise ValueError(f"download_url host '{host}' is not in trusted APK hosts")
    return clean


class SlidingWindowRateLimiter:
    """Thread-safe per-IP sliding-window rate limiter for write requests."""

    def __init__(self, max_requests: int = 120, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def _prune_locked(self, q: deque[float], cutoff: float):
        while q and q[0] < cutoff:
            q.popleft()

    def peek(self, client_key: str) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            q = self._hits[client_key]
            self._prune_locked(q, cutoff)
            if len(q) >= self.max_requests:
                retry_after = max(1, int(self.window_seconds - (now - q[0])))
                return False, retry_after
            return True, 0

    def reset(self, client_key: str):
        with self._lock:
            self._hits.pop(client_key, None)

    def check(self, client_key: str) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            q = self._hits[client_key]
            self._prune_locked(q, cutoff)
            if len(q) >= self.max_requests:
                retry_after = max(1, int(self.window_seconds - (now - q[0])))
                return False, retry_after
            q.append(now)
            # Prune stale keys periodically to bound memory
            if len(self._hits) > 2000:
                stale = [k for k, dq in self._hits.items() if not dq or dq[-1] < cutoff]
                for k in stale[:500]:
                    del self._hits[k]
            return True, 0
