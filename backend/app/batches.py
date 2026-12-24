from decimal import Decimal
from sqlalchemy.orm import Session
from .models import Product, ProductBatch
from .security import lock_query


def serialize_batch(b: ProductBatch) -> dict:
    return {
        "id": b.id,
        "product_id": b.product_id,
        "batch_label": b.batch_label or f"B{b.id}",
        "selling_price": float(b.selling_price),
        "purchase_price": float(b.purchase_price),
        "stock_qty": float(b.stock_qty),
        "expiry_date": b.expiry_date,
        "created_at": b.created_at.isoformat() if b.created_at else None,
    }


def get_active_batches(db: Session, product_id: int) -> list[ProductBatch]:
    return (
        db.query(ProductBatch)
        .filter(ProductBatch.product_id == product_id, ProductBatch.stock_qty > 0)
        .order_by(ProductBatch.created_at.asc(), ProductBatch.id.asc())
        .all()
    )


def ensure_opening_batch_if_missing(db: Session, prod: Product) -> ProductBatch | None:
    """Create initial Batch B1 for legacy products that have stock but no batch rows yet."""
    existing = db.query(ProductBatch).filter(ProductBatch.product_id == prod.id).first()
    if existing:
        return existing
    qty = max(Decimal("0"), Decimal(str(prod.stock_qty or 0)))
    batch = ProductBatch(
        product_id=prod.id,
        batch_label="B1",
        selling_price=Decimal(str(prod.selling_price)),
        purchase_price=Decimal(str(prod.purchase_price)),
        stock_qty=qty,
    )
    db.add(batch)
    db.flush()
    return batch


def sync_product_from_batches(
    db: Session,
    prod: Product,
    active_batches: list[ProductBatch] | None = None,
):
    """Keep Product.stock_qty equal to sum of batches & rates aligned to oldest active batch."""
    if active_batches is not None:
        active = [b for b in active_batches if Decimal(str(b.stock_qty or 0)) > 0]
        if active:
            total_qty = sum((Decimal(str(b.stock_qty)) for b in active), Decimal("0"))
            prod.stock_qty = total_qty
            prod.selling_price = Decimal(str(active[0].selling_price))
            prod.purchase_price = Decimal(str(active[0].purchase_price))
        elif len(active_batches) > 0:
            prod.stock_qty = Decimal("0")
        return

    active = get_active_batches(db, prod.id)
    if active:
        total_qty = sum((Decimal(str(b.stock_qty)) for b in active), Decimal("0"))
        prod.stock_qty = total_qty
        prod.selling_price = Decimal(str(active[0].selling_price))
        prod.purchase_price = Decimal(str(active[0].purchase_price))
    else:
        all_batches = db.query(ProductBatch).filter(ProductBatch.product_id == prod.id).count()
        if all_batches > 0:
            prod.stock_qty = Decimal("0")


def sync_oldest_active_batch_price(
    db: Session,
    prod: Product,
    new_sell: Decimal | None,
    new_buy: Decimal | None,
):
    """Sync direct product price edits into the active front batch so future sales/sync stay consistent."""
    active = get_active_batches(db, prod.id)
    if not active and Decimal(str(prod.stock_qty or 0)) > 0:
        ensure_opening_batch_if_missing(db, prod)
        active = get_active_batches(db, prod.id)
    if not active:
        return
    front = active[0]
    if new_sell is not None:
        front.selling_price = Decimal(str(new_sell))
    if new_buy is not None:
        front.purchase_price = Decimal(str(new_buy))
    db.flush()
    sync_product_from_batches(db, prod)


def next_batch_label(db: Session, product_id: int) -> str:
    count = db.query(ProductBatch).filter(ProductBatch.product_id == product_id).count()
    return f"B{count + 1}"


def preload_active_batches_for_products(
    db: Session,
    prods_map: dict[int, Product],
    lock: bool = False,
) -> dict[int, list[ProductBatch]]:
    """Batch-load all active FIFO batches for multiple products in 1-2 queries, creating opening B1 if missing."""
    if not prods_map:
        return {}
    prod_ids = sorted(prods_map.keys())
    q = (
        db.query(ProductBatch)
        .filter(ProductBatch.product_id.in_(prod_ids), ProductBatch.stock_qty > 0)
        .order_by(ProductBatch.created_at.asc(), ProductBatch.id.asc())
    )
    if lock:
        q = lock_query(q)
    grouped: dict[int, list[ProductBatch]] = {pid: [] for pid in prod_ids}
    for row in q.all():
        grouped.setdefault(row.product_id, []).append(row)

    missing_active_pids = [pid for pid, rows in grouped.items() if not rows]
    if missing_active_pids:
        existing_any = {
            row[0]
            for row in db.query(ProductBatch.product_id)
            .filter(ProductBatch.product_id.in_(missing_active_pids))
            .distinct()
            .all()
        }
        created_batches: list[ProductBatch] = []
        for pid in missing_active_pids:
            if pid not in existing_any:
                prod = prods_map[pid]
                qty = max(Decimal("0"), Decimal(str(prod.stock_qty or 0)))
                b = ProductBatch(
                    product_id=pid,
                    batch_label="B1",
                    selling_price=Decimal(str(prod.selling_price)),
                    purchase_price=Decimal(str(prod.purchase_price)),
                    stock_qty=qty,
                )
                db.add(b)
                created_batches.append(b)
                if qty > 0:
                    grouped[pid].append(b)
        if created_batches:
            db.flush()

    return grouped


def deduct_batches_fifo(
    db: Session,
    prod: Product,
    qty_needed: Decimal,
    preloaded_batches: list[ProductBatch] | None = None,
) -> tuple[Decimal, list[tuple[ProductBatch, Decimal]]]:
    """Deduct qty_needed across oldest active batches (FIFO). Returns (weighted_cost, deductions)."""
    if preloaded_batches is not None:
        active = [b for b in preloaded_batches if Decimal(str(b.stock_qty or 0)) > 0]
    else:
        ensure_opening_batch_if_missing(db, prod)
        active = get_active_batches(db, prod.id)
    remaining = Decimal(str(qty_needed))
    total_cost = Decimal("0")
    deductions: list[tuple[ProductBatch, Decimal]] = []

    for batch in active:
        if remaining <= 0:
            break
        b_qty = Decimal(str(batch.stock_qty))
        take = min(b_qty, remaining)
        if take > 0:
            batch.stock_qty = b_qty - take
            total_cost += Decimal(str(batch.purchase_price)) * take
            deductions.append((batch, take))
            remaining -= take

    if remaining > 0:
        # Fallback cost if legacy stock drifted out of sync
        total_cost += Decimal(str(prod.purchase_price)) * remaining

    sync_product_from_batches(db, prod, active_batches=preloaded_batches)
    return total_cost, deductions


def restore_stock_to_batches(db: Session, prod: Product, qty_to_restore: Decimal):
    """Restore cancelled order quantity into oldest active batch (or newest existing batch)."""
    ensure_opening_batch_if_missing(db, prod)
    qty = Decimal(str(qty_to_restore))
    active = get_active_batches(db, prod.id)
    if active:
        active[0].stock_qty = Decimal(str(active[0].stock_qty)) + qty
    else:
        latest = (
            db.query(ProductBatch)
            .filter(ProductBatch.product_id == prod.id)
            .order_by(ProductBatch.created_at.desc(), ProductBatch.id.desc())
            .first()
        )
        if latest:
            latest.stock_qty = Decimal(str(latest.stock_qty)) + qty
        else:
            db.add(
                ProductBatch(
                    product_id=prod.id,
                    batch_label="B1",
                    selling_price=Decimal(str(prod.selling_price)),
                    purchase_price=Decimal(str(prod.purchase_price)),
                    stock_qty=qty,
                )
            )
    db.flush()
    sync_product_from_batches(db, prod)


def attach_active_batches_to_products(db: Session, products: list[Product]) -> dict[int, list[dict]]:
    if not products:
        return {}
    prod_ids = [p.id for p in products]
    rows = (
        db.query(ProductBatch)
        .filter(ProductBatch.product_id.in_(prod_ids), ProductBatch.stock_qty > 0)
        .order_by(ProductBatch.created_at.asc(), ProductBatch.id.asc())
        .all()
    )
    grouped: dict[int, list[dict]] = {}
    for r in rows:
        grouped.setdefault(r.product_id, []).append(serialize_batch(r))
    return grouped


def backfill_missing_batches(db: Session):
    """Idempotently create opening Batch B1 for any existing product without batch records."""
    existing_prod_ids = {
        row[0] for row in db.query(ProductBatch.product_id).distinct().all()
    }
    products = db.query(Product).all()
    created = 0
    for p in products:
        if p.id not in existing_prod_ids:
            qty = max(Decimal("0"), Decimal(str(p.stock_qty or 0)))
            db.add(
                ProductBatch(
                    product_id=p.id,
                    batch_label="B1",
                    selling_price=Decimal(str(p.selling_price)),
                    purchase_price=Decimal(str(p.purchase_price)),
                    stock_qty=qty,
                )
            )
            created += 1
    if created:
        db.commit()
