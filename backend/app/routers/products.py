from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from ..barcode_lookup import SAFE_BARCODE_RE, lookup_external_barcode, search_external_products_by_name
from ..batches import (
    attach_active_batches_to_products,
    ensure_opening_batch_if_missing,
    get_active_batches,
    next_batch_label,
    serialize_batch,
    sync_oldest_active_batch_price,
    sync_product_from_batches,
)
from ..cache import invalidate_data_caches
from ..database import get_db
from ..models import Product, ProductBatch, StockMovement
from ..schemas import ProductCreate, ProductOut, ProductUpdate, StockInRequest
from ..security import lock_query
from ..units import convert_to_base_qty

router = APIRouter(prefix="/api/products", tags=["Products & Inventory"])


def _serialize_product(prod: Product, batches: list[dict]) -> dict:
    return {
        "id": prod.id,
        "barcode": prod.barcode,
        "name_gu": prod.name_gu,
        "name_en": prod.name_en,
        "category": prod.category,
        "base_unit": prod.base_unit,
        "selling_price": float(prod.selling_price),
        "purchase_price": float(prod.purchase_price),
        "stock_qty": float(prod.stock_qty),
        "min_stock_alert": float(prod.min_stock_alert),
        "emoji": prod.emoji,
        "image_url": prod.image_url,
        "batches": batches,
    }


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
    batch_map = attach_active_batches_to_products(db, products)
    return [_serialize_product(p, batch_map.get(p.id, [])) for p in products]


@router.get("/search-photos")
def search_product_photos_by_name(q: str = Query(min_length=2, max_length=80)):
    results = search_external_products_by_name(q)
    return {"query": q.strip(), "results": results}


@router.get("/barcode-lookup/{code}")
def waterfall_barcode_lookup(code: str, db: Session = Depends(get_db)):
    clean = code.strip()
    if not SAFE_BARCODE_RE.match(clean):
        raise HTTPException(status_code=400, detail="Invalid barcode format")

    prod = db.query(Product).filter(Product.barcode == clean).first()
    if prod:
        active = [serialize_batch(b) for b in get_active_batches(db, prod.id)]
        return {
            "found": True,
            "found_in_db": True,
            "barcode": clean,
            "product": _serialize_product(prod, active),
            "suggestion": None,
        }

    suggestion = lookup_external_barcode(clean)
    return {
        "found": bool(suggestion),
        "found_in_db": False,
        "barcode": clean,
        "product": None,
        "suggestion": suggestion,
    }


@router.get("/by-barcode/{code}", response_model=ProductOut)
def get_product_by_barcode(code: str, db: Session = Depends(get_db)):
    clean = code.strip()
    if not clean:
        raise HTTPException(status_code=400, detail="Barcode is required")
    prod = db.query(Product).filter(Product.barcode == clean).first()
    if not prod:
        raise HTTPException(status_code=404, detail=f"No product linked with barcode '{clean}'")
    active = [serialize_batch(b) for b in get_active_batches(db, prod.id)]
    return _serialize_product(prod, active)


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
        image_url=payload.image_url,
    )
    db.add(prod)
    db.flush()

    initial_batch = None
    if payload.stock_qty > 0:
        initial_batch = ProductBatch(
            product_id=prod.id,
            batch_label="B1",
            selling_price=prod.selling_price,
            purchase_price=prod.purchase_price,
            stock_qty=prod.stock_qty,
        )
        db.add(initial_batch)
        db.add(
            StockMovement(
                product_id=prod.id,
                movement_type="stock_in",
                qty_delta=prod.stock_qty,
                unit_cost=prod.purchase_price,
                note="Initial stock added (Batch B1)",
            )
        )
    db.commit()
    invalidate_data_caches()
    active = [serialize_batch(initial_batch)] if initial_batch else []
    return _serialize_product(prod, active)


@router.patch("/{product_id}", response_model=ProductOut)
def update_product(product_id: int, payload: ProductUpdate, db: Session = Depends(get_db)):
    prod = lock_query(db.query(Product).filter(Product.id == product_id)).first()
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
    new_sell = Decimal(str(payload.selling_price)) if payload.selling_price is not None else None
    new_buy = Decimal(str(payload.purchase_price)) if payload.purchase_price is not None else None
    if new_sell is not None:
        prod.selling_price = new_sell
    if new_buy is not None:
        prod.purchase_price = new_buy
    if new_sell is not None or new_buy is not None:
        sync_oldest_active_batch_price(db, prod, new_sell, new_buy)
    if payload.min_stock_alert is not None:
        prod.min_stock_alert = Decimal(str(payload.min_stock_alert))
    if payload.emoji is not None:
        prod.emoji = payload.emoji
    if "image_url" in payload.model_fields_set:
        prod.image_url = payload.image_url

    db.commit()
    invalidate_data_caches()
    active = [serialize_batch(b) for b in get_active_batches(db, prod.id)]
    return _serialize_product(prod, active)


@router.get("/{product_id}/batches")
def list_product_batches(product_id: int, db: Session = Depends(get_db)):
    prod = db.query(Product).filter(Product.id == product_id).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    rows = (
        db.query(ProductBatch)
        .filter(ProductBatch.product_id == product_id)
        .order_by(ProductBatch.created_at.asc(), ProductBatch.id.asc())
        .all()
    )
    return [serialize_batch(b) for b in rows]


@router.post("/{product_id}/stock-in", response_model=ProductOut)
def add_stock(product_id: int, payload: StockInRequest, db: Session = Depends(get_db)):
    prod = lock_query(db.query(Product).filter(Product.id == product_id)).first()
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")

    try:
        base_qty = convert_to_base_qty(payload.qty, payload.unit, prod.base_unit)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    ensure_opening_batch_if_missing(db, prod)
    new_buy = (
        Decimal(str(payload.purchase_price))
        if payload.purchase_price is not None
        else Decimal(str(prod.purchase_price))
    )

    if payload.price_mode == "new_batch":
        new_sell = (
            Decimal(str(payload.selling_price))
            if payload.selling_price is not None
            else Decimal(str(prod.selling_price))
        )
        label = (payload.batch_label or "").strip() or next_batch_label(db, prod.id)
        expiry = (payload.expiry_date or "").strip() or None
        db.add(
            ProductBatch(
                product_id=prod.id,
                batch_label=label,
                selling_price=new_sell,
                purchase_price=new_buy,
                stock_qty=base_qty,
                expiry_date=expiry,
            )
        )
        unit_cost_for_log = new_buy
        note_text = payload.note or f"New batch {label} @ ₹{new_sell} (+{payload.qty} {payload.unit})"
    else:
        # Same price: top up matching active batch (same selling price) or oldest/new batch
        active = get_active_batches(db, prod.id)
        target_sell = Decimal(str(prod.selling_price))
        target_batch = next(
            (b for b in reversed(active) if Decimal(str(b.selling_price)) == target_sell),
            active[-1] if active else None,
        )
        if target_batch:
            target_batch.stock_qty = Decimal(str(target_batch.stock_qty)) + base_qty
            if payload.purchase_price is not None:
                target_batch.purchase_price = new_buy
            label = target_batch.batch_label or f"B{target_batch.id}"
        else:
            label = next_batch_label(db, prod.id)
            db.add(
                ProductBatch(
                    product_id=prod.id,
                    batch_label=label,
                    selling_price=target_sell,
                    purchase_price=new_buy,
                    stock_qty=base_qty,
                )
            )
        unit_cost_for_log = new_buy
        note_text = payload.note or f"Added to {label} (+{payload.qty} {payload.unit})"

    db.flush()
    sync_product_from_batches(db, prod)

    db.add(
        StockMovement(
            product_id=prod.id,
            movement_type="stock_in",
            qty_delta=base_qty,
            unit_cost=unit_cost_for_log,
            note=note_text,
        )
    )
    db.commit()
    invalidate_data_caches()
    active = [serialize_batch(b) for b in get_active_batches(db, prod.id)]
    return _serialize_product(prod, active)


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
