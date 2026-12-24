from datetime import datetime, timezone
import threading
import time
from typing import Any
from sqlalchemy.orm import Session
from .models import AppVersionConfig, ShopProfile

_lock = threading.Lock()

SHOP_CACHE_TTL_SEC = 15.0
APP_VER_CACHE_TTL_SEC = 30.0
SESSION_CACHE_TTL_SEC = 60.0
STOREFRONT_CACHE_TTL_SEC = 30.0
BOOTSTRAP_CACHE_TTL_SEC = 20.0

_shop_entry: tuple[float, dict[str, Any]] | None = None
_app_ver_entry: tuple[float, dict[str, Any]] | None = None
_storefront_entry: tuple[float, dict[str, Any]] | None = None
_bootstrap_entry: tuple[float, dict[str, Any]] | None = None
_session_cache: dict[str, tuple[float, dict[str, Any]]] = {}


def shop_to_dict(shop: ShopProfile | None) -> dict[str, Any] | None:
    if not shop:
        return None
    return {
        "id": shop.id,
        "shop_name_gu": shop.shop_name_gu,
        "shop_name_en": shop.shop_name_en,
        "owner_name": shop.owner_name,
        "phone": shop.phone,
        "address": shop.address,
        "upi_id": shop.upi_id,
        "monthly_fixed_expense": float(shop.monthly_fixed_expense or 0),
        "logo_url": shop.logo_url,
        "tagline": shop.tagline,
        "gst_number": shop.gst_number,
        "bill_prefix": shop.bill_prefix or "BILL",
        "bill_theme_color": shop.bill_theme_color or "#1E3940",
        "bill_footer_note": shop.bill_footer_note,
        "bill_terms": shop.bill_terms,
        "signature_label": shop.signature_label,
        "show_watermark": bool(shop.show_watermark) if shop.show_watermark is not None else True,
        "show_powered_by": bool(shop.show_powered_by) if shop.show_powered_by is not None else False,
        "configured": bool(shop.owner_pin_hash),
    }


def get_cached_shop_dict(db: Session) -> dict[str, Any] | None:
    global _shop_entry
    now_mono = time.monotonic()
    with _lock:
        if _shop_entry and (now_mono - _shop_entry[0]) < SHOP_CACHE_TTL_SEC:
            return _shop_entry[1]
    shop = db.query(ShopProfile).first()
    data = shop_to_dict(shop)
    if data is not None:
        with _lock:
            _shop_entry = (now_mono, data)
    return data


def invalidate_shop_cache():
    global _shop_entry, _storefront_entry, _bootstrap_entry
    with _lock:
        _shop_entry = None
        _storefront_entry = None
        _bootstrap_entry = None


def get_cached_storefront() -> dict[str, Any] | None:
    now_mono = time.monotonic()
    with _lock:
        if _storefront_entry and (now_mono - _storefront_entry[0]) < STOREFRONT_CACHE_TTL_SEC:
            return _storefront_entry[1]
    return None


def set_cached_storefront(data: dict[str, Any] | None):
    global _storefront_entry
    with _lock:
        _storefront_entry = (time.monotonic(), data) if data is not None else None


def get_cached_bootstrap() -> dict[str, Any] | None:
    now_mono = time.monotonic()
    with _lock:
        if _bootstrap_entry and (now_mono - _bootstrap_entry[0]) < BOOTSTRAP_CACHE_TTL_SEC:
            return _bootstrap_entry[1]
    return None


def set_cached_bootstrap(data: dict[str, Any] | None):
    global _bootstrap_entry
    with _lock:
        _bootstrap_entry = (time.monotonic(), data) if data is not None else None


def invalidate_data_caches():
    global _storefront_entry, _bootstrap_entry
    with _lock:
        _storefront_entry = None
        _bootstrap_entry = None


def app_version_to_dict(cfg: AppVersionConfig | None) -> dict[str, Any] | None:
    if not cfg:
        return None
    return {
        "latest_version_code": cfg.latest_version_code,
        "min_supported_version_code": cfg.min_supported_version_code,
        "latest_version_name": cfg.latest_version_name,
        "force_update": bool(cfg.force_update),
        "download_url": cfg.download_url,
        "release_notes": cfg.release_notes,
    }


def get_cached_app_version_dict(db: Session) -> dict[str, Any] | None:
    global _app_ver_entry
    now_mono = time.monotonic()
    with _lock:
        if _app_ver_entry and (now_mono - _app_ver_entry[0]) < APP_VER_CACHE_TTL_SEC:
            return _app_ver_entry[1]
    cfg = db.query(AppVersionConfig).first()
    data = app_version_to_dict(cfg)
    if data is not None:
        with _lock:
            _app_ver_entry = (now_mono, data)
    return data


def set_cached_app_version_dict(data: dict[str, Any] | None):
    global _app_ver_entry
    with _lock:
        _app_ver_entry = (time.monotonic(), data) if data is not None else None


def invalidate_app_version_cache():
    global _app_ver_entry
    with _lock:
        _app_ver_entry = None


def get_cached_session(token_hash: str) -> dict[str, Any] | None:
    now_mono = time.monotonic()
    with _lock:
        entry = _session_cache.get(token_hash)
        if not entry:
            return None
        cached_at, payload = entry
        if (now_mono - cached_at) >= SESSION_CACHE_TTL_SEC:
            _session_cache.pop(token_hash, None)
            return None
        return payload


def set_cached_session(
    token_hash: str,
    username: str,
    created_at: datetime | None,
    expires_at: datetime,
    abs_expires_at: datetime | None,
):
    now_mono = time.monotonic()
    with _lock:
        # Opportunistically cap map size
        if len(_session_cache) > 256:
            expired_keys = [
                k for k, (ts, _) in _session_cache.items() if (now_mono - ts) >= SESSION_CACHE_TTL_SEC
            ]
            for k in expired_keys:
                _session_cache.pop(k, None)
        _session_cache[token_hash] = (
            now_mono,
            {
                "token_hash": token_hash,
                "username": username,
                "created_at": created_at,
                "expires_at": expires_at,
                "abs_expires_at": abs_expires_at,
            },
        )


def invalidate_session_cache(token_hash: str | None = None):
    with _lock:
        if token_hash is None:
            _session_cache.clear()
        else:
            _session_cache.pop(token_hash, None)
