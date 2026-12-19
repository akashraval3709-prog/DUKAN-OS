import hmac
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


def require_admin_key(request: Request):
    """Protect sensitive admin endpoints (like APK rollout updates) with X-Admin-Key."""
    configured = os.getenv("ADMIN_API_KEY", "").strip()
    if not configured:
        raise HTTPException(
            status_code=403,
            detail="Admin updates require ADMIN_API_KEY configured on the server.",
        )
    provided = request.headers.get("X-Admin-Key", "").strip()
    if not provided or not hmac.compare_digest(provided, configured):
        raise HTTPException(status_code=403, detail="Invalid or missing X-Admin-Key.")


def verify_reset_request(request: Request):
    """Guard destructive demo-reset endpoint against CSRF and unauthorized bots."""
    configured = os.getenv("ADMIN_API_KEY", "").strip()
    if configured:
        provided = request.headers.get("X-Admin-Key", "").strip()
        if not provided or not hmac.compare_digest(provided, configured):
            raise HTTPException(status_code=403, detail="Invalid or missing X-Admin-Key.")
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

    def check(self, client_key: str) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            q = self._hits[client_key]
            while q and q[0] < cutoff:
                q.popleft()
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
