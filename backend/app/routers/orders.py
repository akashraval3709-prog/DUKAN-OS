from decimal import Decimal
import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..batches import (
    deduct_batches_fifo,
    preload_active_batches_for_products,
    restore_stock_to_batches,
    sync_product_from_batches,
)
from ..cache import get_cached_shop_dict, invalidate_data_caches
from ..database import get_db
from ..models import (
    Customer,
    CustomerOrder,
    Product,
    ProductBatch,
    Sale,
    SaleItem,
    ShopProfile,
    StockMovement,
    UdharTransaction,
)
from ..schemas import OrderCompletePaymentRequest, OrderCreate, OrderStatusUpdate
from ..security import lock_query
from ..units import convert_to_base_qty, round_money
from .customers import get_or_create_customer
from .sales import _format_sale

router = APIRouter(prefix="/api/orders", tags=["Customer Home Orders"])


def _format_order(o: CustomerOrder) -> dict:
    return {
        "id": o.id,
        "order_number": o.order_number,
        "customer_id": o.customer_id,
        "customer_name": o.customer_name,
        "customer_phone": o.customer_phone,
        "customer_photo": o.customer_photo,
        "items": o.items or [],
        "total_amount": float(o.total_amount),
        "status": o.status,
        "pickup_note": o.pickup_note,
        "stock_deducted": bool(o.stock_deducted),
        "created_at": o.created_at.isoformat(),
    }


def _load_products_map(db: Session, product_ids: list[int], lock: bool = False) -> dict[int, Product]:
    if not product_ids:
        return {}
    q = db.query(Product).filter(Product.id.in_(sorted(set(product_ids))))
    if lock:
        q = lock_query(q)
    return {p.id: p for p in q.all()}


def _deduct_order_stock(db: Session, order: CustomerOrder, prods_map: dict[int, Product]):
    preloaded_batches = preload_active_batches_for_products(db, prods_map, lock=True) if prods_map else {}
    updated_items = []
    for line in order.items or []:
        line_copy = dict(line)
        prod = prods_map.get(line_copy["product_id"])
        if prod:
            b_qty = Decimal(str(line_copy["base_qty"]))
            if Decimal(str(prod.stock_qty)) < b_qty:
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient stock for {prod.name_en} while packing",
                )
            actual_cost, fifo_rows = deduct_batches_fifo(
                db,
                prod,
                b_qty,
                preloaded_batches=preloaded_batches.get(prod.id, []),
            )
            rounded_cost = round_money(actual_cost)
            line_copy["batch_id"] = fifo_rows[0][0].id if fifo_rows else line_copy.get("batch_id")
            line_copy["deducted_cost"] = float(rounded_cost)
            unit_cost = round_money(rounded_cost / b_qty) if b_qty > 0 else prod.purchase_price
            db.add(
                StockMovement(
                    product_id=prod.id,
                    movement_type="order_out",
                    qty_delta=-b_qty,
                    unit_cost=unit_cost,
                    note=f"{order.order_number} packed",
                )
            )
        updated_items.append(line_copy)
    order.items = updated_items
    order.stock_deducted = 1


@router.get("")
def list_orders(db: Session = Depends(get_db)):
    orders = db.query(CustomerOrder).order_by(CustomerOrder.created_at.desc()).all()
    return [_format_order(o) for o in orders]


@router.get("/by-number/{order_number}")
def get_order_by_number(order_number: str, db: Session = Depends(get_db)):
    clean = order_number.strip()
    if clean.upper().startswith("DUKAANOS_ORDER:"):
        clean = clean.split(":", 1)[1].strip()
    order = db.query(CustomerOrder).filter(CustomerOrder.order_number == clean.upper()).first()
    if not order:
        order = db.query(CustomerOrder).filter(CustomerOrder.order_number == clean).first()
    if not order:
        raise HTTPException(status_code=404, detail=f"Order '{clean}' not found")
    return _format_order(order)


@router.post("")
def create_order(payload: OrderCreate, db: Session = Depends(get_db)):
    customer = None
    if payload.customer_id:
        customer = db.query(Customer).filter(Customer.id == payload.customer_id).first()
    if not customer:
        customer = get_or_create_customer(
            db,
            name=payload.customer_name,
            phone=payload.customer_phone,
            avatar_bg="#FDF0E8",
            avatar_ring="#E9631A",
            avatar_shirt="#315762",
            custom_avatar=payload.customer_photo,
            initial_visit_count=1,
        )

    prods_map = _load_products_map(db, [item_in.product_id for item_in in payload.items])
    pending_stock_left = {pid: Decimal(str(p.stock_qty)) for pid, p in prods_map.items()}
    order_items = []
    total_amount = Decimal("0.00")

    for item_in in payload.items:
        prod = prods_map.get(item_in.product_id)
        if not prod:
            raise HTTPException(status_code=404, detail=f"Product #{item_in.product_id} not found")

        try:
            base_qty = convert_to_base_qty(item_in.qty_input, item_in.unit_input, prod.base_unit)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

        if pending_stock_left[prod.id] < base_qty:
            raise HTTPException(
                status_code=400,
                detail=f"Not enough stock for {prod.name_en}",
            )
        pending_stock_left[prod.id] -= base_qty

        line_total = round_money(Decimal(str(prod.selling_price)) * base_qty)
        total_amount += line_total
        order_items.append(
            {
                "product_id": prod.id,
                "name_gu": prod.name_gu,
                "name_en": prod.name_en,
                "qty_input": item_in.qty_input,
                "unit_input": item_in.unit_input.lower(),
                "base_qty": float(base_qty),
                "rate_per_base": float(prod.selling_price),
                "line_total": float(line_total),
            }
        )

    order = CustomerOrder(
        order_number=f"TMP-{uuid.uuid4().hex[:16]}",
        customer_id=customer.id,
        customer_name=customer.name,
        customer_phone=customer.phone,
        customer_photo=payload.customer_photo or customer.avatar_url,
        items=order_items,
        total_amount=round_money(total_amount),
        status="new",
        pickup_note=payload.pickup_note or "Self Pickup",
        stock_deducted=0,
    )
    db.add(order)
    db.flush()
    order.order_number = f"ORD-{500 + int(order.id)}"
    db.commit()
    invalidate_data_caches()
    db.refresh(order)
    return _format_order(order)


@router.patch("/{order_id}/status")
def update_order_status(order_id: int, payload: OrderStatusUpdate, db: Session = Depends(get_db)):
    order = lock_query(db.query(CustomerOrder).filter(CustomerOrder.id == order_id)).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.status == "completed" and payload.status != "completed":
        raise HTTPException(status_code=400, detail="Completed order cannot be reverted")

    new_status = payload.status
    prod_ids = [line["product_id"] for line in (order.items or []) if line.get("product_id")]
    prods_map = _load_products_map(db, prod_ids, lock=True)

    if new_status in ("packing", "ready", "completed") and not order.stock_deducted:
        _deduct_order_stock(db, order, prods_map)

    if new_status == "cancelled" and order.stock_deducted:
        for line in order.items or []:
            prod = prods_map.get(line["product_id"])
            if prod:
                b_qty = Decimal(str(line["base_qty"]))
                restore_stock_to_batches(db, prod, b_qty)
                db.add(
                    StockMovement(
                        product_id=prod.id,
                        movement_type="order_restore",
                        qty_delta=b_qty,
                        unit_cost=prod.purchase_price,
                        note=f"{order.order_number} cancelled",
                    )
                )
        order.stock_deducted = 0

    order.status = new_status
    db.commit()
    invalidate_data_caches()
    db.refresh(order)
    return _format_order(order)


@router.post("/{order_id}/complete")
def complete_order_with_payment(
    order_id: int,
    payload: OrderCompletePaymentRequest,
    db: Session = Depends(get_db),
):
    order = lock_query(db.query(CustomerOrder).filter(CustomerOrder.id == order_id)).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.status == "completed":
        raise HTTPException(status_code=400, detail="Order is already completed and billed")
    if order.status == "cancelled":
        raise HTTPException(status_code=400, detail="Cancelled order cannot be billed")

    shop = get_cached_shop_dict(db)
    override_items = payload.items_override
    prod_ids = (
        [it.product_id for it in override_items]
        if override_items
        else [line["product_id"] for line in (order.items or []) if line.get("product_id")]
    )
    prods_map = _load_products_map(db, prod_ids, lock=True)

    # Resolve customer
    customer = None
    if order.customer_id:
        customer = db.query(Customer).filter(Customer.id == order.customer_id).first()
    if not customer and order.customer_phone:
        customer = db.query(Customer).filter(Customer.phone == order.customer_phone).first()

    if payload.payment_method == "udhar" and not customer:
        customer = get_or_create_customer(
            db,
            name=order.customer_name,
            phone=order.customer_phone,
            avatar_bg="#E3ECEF",
            avatar_ring="#315762",
            avatar_shirt="#E9631A",
            custom_avatar=order.customer_photo,
            initial_visit_count=0,
        )

    total_amount = Decimal("0.00")
    cost_total = Decimal("0.00")
    sale_items = []

    if override_items:
        # If stock was already FIFO-deducted during packing status, restore it cleanly before exact batch deduction
        if order.stock_deducted:
            old_prod_ids = [line["product_id"] for line in (order.items or []) if line.get("product_id")]
            old_prods_map = _load_products_map(db, old_prod_ids, lock=True)
            for line in order.items or []:
                old_p = old_prods_map.get(line["product_id"])
                if old_p:
                    restore_stock_to_batches(db, old_p, Decimal(str(line["base_qty"])))
            order.stock_deducted = 0
            # refresh products map references
            for k, v in old_prods_map.items():
                prods_map[k] = v

        preloaded_batches = preload_active_batches_for_products(db, prods_map, lock=True) if prods_map else {}
        batch_ids = sorted({it.batch_id for it in override_items if it.batch_id})
        batches_map = {}
        if batch_ids:
            for plist in preloaded_batches.values():
                for b in plist:
                    if b.id in batch_ids:
                        batches_map[b.id] = b
            missing_bids = [bid for bid in batch_ids if bid not in batches_map]
            if missing_bids:
                for b in lock_query(db.query(ProductBatch).filter(ProductBatch.id.in_(missing_bids))).all():
                    batches_map[b.id] = b
        new_order_items = []
        pending_stock = {pid: Decimal(str(p.stock_qty)) for pid, p in prods_map.items()}
        pending_batch = {bid: Decimal(str(b.stock_qty)) for bid, b in batches_map.items()}

        for item_in in override_items:
            prod = prods_map.get(item_in.product_id)
            if not prod:
                raise HTTPException(status_code=404, detail=f"Product #{item_in.product_id} not found")
            try:
                b_qty = convert_to_base_qty(item_in.qty_input, item_in.unit_input, prod.base_unit)
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc))

            chosen_batch = None
            if item_in.batch_id is not None:
                chosen_batch = batches_map.get(item_in.batch_id)
                if not chosen_batch or chosen_batch.product_id != prod.id:
                    raise HTTPException(status_code=404, detail=f"Batch #{item_in.batch_id} invalid for {prod.name_en}")
                if pending_batch[chosen_batch.id] < b_qty:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Insufficient stock in batch {chosen_batch.batch_label or chosen_batch.id} for {prod.name_en}",
                    )
                pending_batch[chosen_batch.id] -= b_qty
                pending_stock[prod.id] -= b_qty
                rate = Decimal(str(chosen_batch.selling_price))
                buy_rate = Decimal(str(chosen_batch.purchase_price))
            else:
                if pending_stock[prod.id] < b_qty:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Insufficient stock for {prod.name_en}",
                    )
                pending_stock[prod.id] -= b_qty
                rate = Decimal(str(prod.selling_price))
                buy_rate = Decimal(str(prod.purchase_price))

            line_total = round_money(rate * b_qty)
            line_cost = round_money(buy_rate * b_qty)
            total_amount += line_total
            cost_total += line_cost

            si = SaleItem(
                product_id=prod.id,
                batch_id=chosen_batch.id if chosen_batch else None,
                product_name_gu=prod.name_gu,
                product_name_en=prod.name_en,
                qty_input=Decimal(str(item_in.qty_input)),
                unit_input=item_in.unit_input.lower(),
                base_qty=b_qty,
                rate_per_base=rate,
                line_total=line_total,
                line_cost=line_cost,
            )
            sale_items.append(si)

            prod_batches = preloaded_batches.get(prod.id, [])
            if chosen_batch is not None:
                chosen_batch.stock_qty = Decimal(str(chosen_batch.stock_qty)) - b_qty
                sync_product_from_batches(db, prod, active_batches=prod_batches)
                blabel = chosen_batch.batch_label or f"B{chosen_batch.id}"
                db.add(
                    StockMovement(
                        product_id=prod.id,
                        movement_type="order_out",
                        qty_delta=-b_qty,
                        unit_cost=chosen_batch.purchase_price,
                        note=f"{order.order_number} [{blabel}] packed",
                    )
                )
            else:
                actual_cost, fifo_rows = deduct_batches_fifo(
                    db, prod, b_qty, preloaded_batches=prod_batches
                )
                rounded_actual_cost = round_money(actual_cost)
                cost_total += rounded_actual_cost - line_cost
                si.line_cost = rounded_actual_cost
                if fifo_rows:
                    si.batch_id = fifo_rows[0][0].id
                db.add(
                    StockMovement(
                        product_id=prod.id,
                        movement_type="order_out",
                        qty_delta=-b_qty,
                        unit_cost=prod.purchase_price,
                        note=f"{order.order_number} packed",
                    )
                )

            new_order_items.append(
                {
                    "product_id": prod.id,
                    "batch_id": si.batch_id,
                    "batch_label": (chosen_batch.batch_label if chosen_batch else None),
                    "name_gu": prod.name_gu,
                    "name_en": prod.name_en,
                    "qty_input": item_in.qty_input,
                    "unit_input": item_in.unit_input.lower(),
                    "base_qty": float(b_qty),
                    "rate_per_base": float(rate),
                    "line_total": float(line_total),
                    "deducted_cost": float(si.line_cost),
                }
            )

        order.items = new_order_items
        order.total_amount = round_money(total_amount)
        order.stock_deducted = 1
    else:
        if not order.stock_deducted:
            _deduct_order_stock(db, order, prods_map)

        for line in order.items or []:
            prod = prods_map.get(line["product_id"])
            b_qty = Decimal(str(line["base_qty"]))
            rate = Decimal(str(line.get("rate_per_base") or (prod.selling_price if prod else 0)))
            line_total = round_money(rate * b_qty)
            if line.get("deducted_cost") is not None:
                line_cost = round_money(Decimal(str(line["deducted_cost"])))
            else:
                line_cost = round_money((Decimal(str(prod.purchase_price)) if prod else Decimal("0")) * b_qty)
            total_amount += line_total
            cost_total += line_cost
            sale_items.append(
                SaleItem(
                    product_id=prod.id if prod else None,
                    batch_id=line.get("batch_id"),
                    product_name_gu=line["name_gu"],
                    product_name_en=line["name_en"],
                    qty_input=Decimal(str(line["qty_input"])),
                    unit_input=str(line["unit_input"]).lower(),
                    base_qty=b_qty,
                    rate_per_base=rate,
                    line_total=line_total,
                    line_cost=line_cost,
                )
            )

    sale = Sale(
        bill_number=f"TMP-{uuid.uuid4().hex[:16]}",
        customer_id=customer.id if customer else None,
        customer_name=customer.name if customer else order.customer_name,
        customer_phone=customer.phone if customer else order.customer_phone,
        total_amount=round_money(total_amount),
        cost_total=round_money(cost_total),
        payment_method=payload.payment_method,
        payment_details={**(payload.payment_details or {}), "order_number": order.order_number},
    )
    sale.items = sale_items
    db.add(sale)
    db.flush()
    prefix = str((shop.get("bill_prefix") if isinstance(shop, dict) else shop.bill_prefix) if shop else "BILL").strip().upper() or "BILL"
    bill_number = f"{prefix}-{1000 + int(sale.id)}"
    sale.bill_number = bill_number

    if customer:
        customer.total_spent = Decimal(str(customer.total_spent)) + sale.total_amount
        customer.visit_count = int(customer.visit_count or 0) + 1
        if customer.visit_count >= 5 and customer.customer_type == "new":
            customer.customer_type = "regular"

        if payload.payment_method == "udhar":
            customer.udhar_balance = Decimal(str(customer.udhar_balance)) + sale.total_amount
            db.add(
                UdharTransaction(
                    customer_id=customer.id,
                    sale_id=sale.id,
                    tx_type="debit",
                    amount=sale.total_amount,
                    note=f"Home Order {order.order_number} ({bill_number})",
                )
            )

    order.status = "completed"
    db.commit()
    invalidate_data_caches()
    db.refresh(order)
    db.refresh(sale)

    sale_payload = _format_sale(sale, shop)
    if payload.payment_method == "udhar" and customer:
        sale_payload["soft_reminder_text"] = (
            f"નમસ્તે {customer.name} જી, તમારા Home Order ({order.order_number}) ના "
            f"₹{float(sale.total_amount):.2f} તમારા ઉધાર ખાતામાં ઉમેરાયા છે. "
            f"તમારા ખાતામાં કુલ ₹{float(customer.udhar_balance):.2f} બાકી છે. સમય મળે ત્યારે યાદ કરીને ચુકવવા વિનંતી. આભાર!"
        )

    return {"order": _format_order(order), "sale": sale_payload}
