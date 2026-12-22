from decimal import Decimal
from fastapi import APIRouter, Body, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from ..auth import require_owner_auth, verify_secret
from ..batches import attach_active_batches_to_products
from ..database import DB_ENGINE_TYPE, DB_SSL_ENABLED, get_db
from ..models import AppVersionConfig, Product, ShopProfile
from ..schemas import AppVersionOut, AppVersionUpdate, ResetDemoRequest, ShopProfileOut, ShopProfileUpdate
from ..security import has_valid_admin_key, require_admin_key, verify_reset_request
from ..seed import CURRENT_APK_VERSION_CODE, CURRENT_APK_VERSION_NAME, reset_accounts_only, seed_database

router = APIRouter(prefix="/api/shop", tags=["Shop & Demo"])


def get_or_init_app_version(db: Session) -> AppVersionConfig:
    cfg = db.query(AppVersionConfig).first()
    if not cfg:
        cfg = AppVersionConfig(
            latest_version_code=CURRENT_APK_VERSION_CODE,
            min_supported_version_code=CURRENT_APK_VERSION_CODE,
            latest_version_name=CURRENT_APK_VERSION_NAME,
            force_update=1,
            download_url="https://dukan-os.pages.dev/DukaanOS.apk",
            release_notes=(
                "Security hardening, branded DukaanOS launch & loading screen, "
                "race-safe stock/billing & multi-item voice billing."
            ),
        )
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


@router.get("/app-version", response_model=AppVersionOut)
def get_app_version(db: Session = Depends(get_db)):
    cfg = get_or_init_app_version(db)
    return {
        "latest_version_code": cfg.latest_version_code,
        "min_supported_version_code": cfg.min_supported_version_code,
        "latest_version_name": cfg.latest_version_name,
        "force_update": bool(cfg.force_update),
        "download_url": cfg.download_url,
        "release_notes": cfg.release_notes,
    }


@router.put("/app-version", response_model=AppVersionOut, dependencies=[Depends(require_admin_key)])
def update_app_version(payload: AppVersionUpdate, db: Session = Depends(get_db)):
    if payload.min_supported_version_code > payload.latest_version_code:
        raise HTTPException(
            status_code=400,
            detail="min_supported_version_code cannot exceed latest_version_code",
        )
    cfg = get_or_init_app_version(db)
    cfg.latest_version_code = payload.latest_version_code
    cfg.min_supported_version_code = payload.min_supported_version_code
    cfg.latest_version_name = payload.latest_version_name.strip()
    cfg.force_update = 1 if payload.force_update else 0
    cfg.download_url = payload.download_url.strip()
    cfg.release_notes = payload.release_notes.strip()
    db.commit()
    db.refresh(cfg)
    return {
        "latest_version_code": cfg.latest_version_code,
        "min_supported_version_code": cfg.min_supported_version_code,
        "latest_version_name": cfg.latest_version_name,
        "force_update": bool(cfg.force_update),
        "download_url": cfg.download_url,
        "release_notes": cfg.release_notes,
    }


@router.get("", response_model=ShopProfileOut, dependencies=[Depends(require_owner_auth)])
def get_shop_profile(db: Session = Depends(get_db)):
    shop = db.query(ShopProfile).first()
    if not shop:
        raise HTTPException(status_code=404, detail="Shop profile not initialized")
    return shop


@router.put("", response_model=ShopProfileOut, dependencies=[Depends(require_owner_auth)])
def update_shop_profile(payload: ShopProfileUpdate, db: Session = Depends(get_db)):
    shop = db.query(ShopProfile).first()
    if not shop:
        raise HTTPException(status_code=404, detail="Shop profile not found")

    shop.shop_name_gu = payload.shop_name_gu.strip()
    shop.shop_name_en = payload.shop_name_en.strip()
    shop.owner_name = payload.owner_name.strip()
    shop.phone = payload.phone.strip()
    shop.address = payload.address.strip()
    shop.upi_id = payload.upi_id.strip()
    shop.monthly_fixed_expense = Decimal(str(payload.monthly_fixed_expense))
    if "logo_url" in payload.model_fields_set:
        shop.logo_url = payload.logo_url
    if "tagline" in payload.model_fields_set:
        shop.tagline = (payload.tagline or "").strip() or None
    if "gst_number" in payload.model_fields_set:
        shop.gst_number = (payload.gst_number or "").strip().upper() or None
    if "bill_prefix" in payload.model_fields_set:
        shop.bill_prefix = (payload.bill_prefix or "BILL").strip().upper()
    if "bill_theme_color" in payload.model_fields_set:
        shop.bill_theme_color = (payload.bill_theme_color or "#1E3940").strip()
    if "bill_footer_note" in payload.model_fields_set:
        shop.bill_footer_note = (payload.bill_footer_note or "").strip() or None
    if "bill_terms" in payload.model_fields_set:
        shop.bill_terms = (payload.bill_terms or "").strip() or None
    if "signature_label" in payload.model_fields_set:
        shop.signature_label = (payload.signature_label or "").strip() or None
    if "show_watermark" in payload.model_fields_set and payload.show_watermark is not None:
        shop.show_watermark = 1 if payload.show_watermark else 0
    if "show_powered_by" in payload.model_fields_set and payload.show_powered_by is not None:
        shop.show_powered_by = 1 if payload.show_powered_by else 0

    db.commit()
    db.refresh(shop)
    return shop


@router.get("/storefront")
def get_public_storefront(db: Session = Depends(get_db)):
    """Public customer-safe endpoint returning only shop branding & catalog (no owner stats or customer PII)."""
    shop = db.query(ShopProfile).first()
    products = db.query(Product).order_by(Product.id.desc()).all()
    batch_map = attach_active_batches_to_products(db, products)
    return {
        "shop": {
            "shop_name_gu": shop.shop_name_gu,
            "shop_name_en": shop.shop_name_en,
            "phone": shop.phone,
            "address": shop.address,
            "logo_url": shop.logo_url,
            "tagline": shop.tagline,
            "gst_number": shop.gst_number,
            "bill_theme_color": shop.bill_theme_color or "#1E3940",
            "bill_footer_note": shop.bill_footer_note,
        }
        if shop
        else None,
        "products": [
            {
                "id": p.id,
                "name_gu": p.name_gu,
                "name_en": p.name_en,
                "category": p.category,
                "base_unit": p.base_unit,
                "selling_price": float(p.selling_price),
                "stock_qty": float(p.stock_qty),
                "min_stock_alert": float(p.min_stock_alert),
                "emoji": p.emoji,
                "image_url": p.image_url,
                "has_multiple_mrp": len({round(b["selling_price"], 2) for b in batch_map.get(p.id, [])}) > 1,
            }
            for p in products
        ],
    }


@router.get("/health")
def health_check():
    return {"status": "ok", "database_engine": DB_ENGINE_TYPE, "db_ssl_enabled": DB_SSL_ENABLED}


@router.post("/demo-reset", dependencies=[Depends(require_owner_auth)])
def reset_demo_data(
    request: Request,
    payload: ResetDemoRequest | None = Body(default=None),
    db: Session = Depends(get_db),
):
    verify_reset_request(request)
    if not has_valid_admin_key(request):
        shop = db.query(ShopProfile).first()
        if shop and shop.owner_pin_hash:
            pin = payload.current_password if payload else None
            if not pin or not verify_secret(pin, shop.owner_pin_hash):
                raise HTTPException(
                    status_code=401,
                    detail="Current Owner Password/PIN is required to reset store data.",
                )
    kept_products = reset_accounts_only(db)
    return {"status": "reset_complete", "products_preserved": kept_products}
