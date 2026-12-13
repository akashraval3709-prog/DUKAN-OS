from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..database import get_db, IS_SQLITE
from ..models import ShopProfile
from ..schemas import ShopProfileOut, ShopProfileUpdate
from ..seed import seed_database

router = APIRouter(prefix="/api/shop", tags=["Shop & Demo"])


@router.get("", response_model=ShopProfileOut)
def get_shop_profile(db: Session = Depends(get_db)):
    shop = db.query(ShopProfile).first()
    if not shop:
        raise HTTPException(status_code=404, detail="Shop profile not initialized")
    return shop


@router.put("", response_model=ShopProfileOut)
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

    db.commit()
    db.refresh(shop)
    return shop


@router.get("/health")
def health_check():
    return {"status": "ok", "database_engine": "sqlite" if IS_SQLITE else "tidb_mysql"}


@router.post("/demo-reset")
def reset_demo_data(db: Session = Depends(get_db)):
    seed_database(db, force=True)
    return {"status": "reset_complete"}
