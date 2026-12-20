from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Product, StockMovement
from ..schemas import ProductCreate, ProductOut, ProductUpdate, StockInRequest
from ..security import lock_query
from ..units import convert_to_base_qty

router = APIRouter(prefix="/api/products", tags=["Products & Inventory"])


@router.get("", response_model=list[ProductOut])
def list_products(
    search: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    stock_filter: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(Product)
    if category and category != "All":
        query = query.filter(Product.category == category)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            (Product.name_en.ilike(term))
            | (Product.name_gu.ilike(term))
            | (Product.barcode.ilike(term))
        )

    products = query.order_by(Product.id.desc()).all()
    if stock_filter == "low":
        products = [p for p in products if 0 < float(p.stock_qty) <= float(p.min_stock_alert)]
    elif stock_filter == "out":
        products = [p for p in products if float(p.stock_qty) <= 0]
    return products


@router.get("/by-barcode/{code}", response_model=ProductOut)
def get_product_by_barcode(code: str, db: Session = Depends(get_db)):
    clean = code.strip()
    if not clean:
        raise HTTPException(status_code=400, detail="Barcode is required")
    prod = db.query(Product).filter(Product.barcode == clean).first()
    if not prod:
        raise HTTPException(status_code=404, detail=f"No product linked with barcode '{clean}'")
    return prod


@router.post("", response_model=ProductOut)
def create_product(payload: ProductCreate, db: Session = Depends(get_db)):
    if payload.barcode:
        existing = db.query(Product).filter(Product.barcode == payload.barcode).first()
        if existing:
            raise HTTPException(
                status_code=409,
                detail=f"Barcode '{payload.barcode}' is already linked to {existing.name_en} ({existing.name_gu})",
            )

    prod = Product(
        barcode=payload.barcode,
        name_gu=payload.name_gu.strip(),
        name_en=payload.name_en.strip(),
        category=payload.category.strip(),
        base_unit=payload.base_unit,
        selling_price=Decimal(str(payload.selling_price)),
        purchase_price=Decimal(str(payload.purchase_price)),
        stock_qty=Decimal(str(payload.stock_qty)),
        min_stock_alert=Decimal(str(payload.min_stock_alert)),
        emoji=payload.emoji or "🛒",
    )
    db.add(prod)
    db.flush()

    if payload.stock_qty > 0:
        db.add(
            StockMovement(
                product_id=prod.id,
                movement_type="stock_in",
                qty_delta=prod.stock_qty,
                unit_cost=prod.purchase_price,
                note="Initial stock added",
            )
        )
    db.commit()
    db.refresh(prod)
    return prod


@router.patch("/{product_id}", response_model=ProductOut)
def update_product(product_id: int, payload: ProductUpdate, db: Session = Depends(get_db)):
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")

    if "barcode" in payload.model_fields_set:
        if payload.barcode:
            existing = (
                db.query(Product)
                .filter(Product.barcode == payload.barcode, Product.id != product_id)
                .first()
            )
            if existing:
                raise HTTPException(
                    status_code=409,
                    detail=f"Barcode '{payload.barcode}' is already linked to {existing.name_en} ({existing.name_gu})",
                )
        prod.barcode = payload.barcode

    if payload.name_gu is not None:
        prod.name_gu = payload.name_gu.strip()
    if payload.name_en is not None:
        prod.name_en = payload.name_en.strip()
    if payload.category is not None:
        prod.category = payload.category.strip()
    if payload.selling_price is not None:
        prod.selling_price = Decimal(str(payload.selling_price))
    if payload.purchase_price is not None:
        prod.purchase_price = Decimal(str(payload.purchase_price))
    if payload.min_stock_alert is not None:
        prod.min_stock_alert = Decimal(str(payload.min_stock_alert))
    if payload.emoji is not None:
        prod.emoji = payload.emoji

    db.commit()
    db.refresh(prod)
    return prod


@router.post("/{product_id}/stock-in", response_model=ProductOut)
def add_stock(product_id: int, payload: StockInRequest, db: Session = Depends(get_db)):
    prod = lock_query(db.query(Product).filter(Product.id == product_id)).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")

    try:
        base_qty = convert_to_base_qty(payload.qty, payload.unit, prod.base_unit)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    prod.stock_qty = Decimal(str(prod.stock_qty)) + base_qty
    if payload.purchase_price is not None:
        prod.purchase_price = Decimal(str(payload.purchase_price))

    db.add(
        StockMovement(
            product_id=prod.id,
            movement_type="stock_in",
            qty_delta=base_qty,
            unit_cost=prod.purchase_price,
            note=payload.note or f"Added {payload.qty} {payload.unit}",
        )
    )
    db.commit()
    db.refresh(prod)
    return prod


@router.get("/{product_id}/movements")
def get_stock_movements(product_id: int, db: Session = Depends(get_db)):
    rows = (
        db.query(StockMovement)
        .filter(StockMovement.product_id == product_id)
        .order_by(StockMovement.created_at.desc())
        .limit(20)
        .all()
    )
    return [
        {
            "id": r.id,
            "movement_type": r.movement_type,
            "qty_delta": float(r.qty_delta),
            "unit_cost": float(r.unit_cost) if r.unit_cost is not None else None,
            "note": r.note,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]
