from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Customer, CustomerOrder, Product, StockMovement
from ..schemas import OrderCreate, OrderStatusUpdate
from ..seed import make_avatar_svg
from ..units import convert_to_base_qty, round_money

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


@router.get("")
def list_orders(db: Session = Depends(get_db)):
    orders = db.query(CustomerOrder).order_by(CustomerOrder.created_at.desc()).all()
    return [_format_order(o) for o in orders]


@router.post("")
def create_order(payload: OrderCreate, db: Session = Depends(get_db)):
    customer = None
    if payload.customer_id:
        customer = db.query(Customer).filter(Customer.id == payload.customer_id).first()
    if not customer:
        clean_phone = payload.customer_phone.strip()
        customer = db.query(Customer).filter(Customer.phone == clean_phone).first()

    if not customer:
        initials = "".join([w[0].upper() for w in payload.customer_name.strip().split()[:2]]) or "CU"
        photo = payload.customer_photo or make_avatar_svg(initials, "#FDF0E8", "#E9631A", "#315762")
        customer = Customer(
            name=payload.customer_name.strip(),
            phone=payload.customer_phone.strip(),
            customer_type="new",
            avatar_url=photo,
            udhar_balance=Decimal("0.00"),
            total_spent=Decimal("0.00"),
            visit_count=1,
        )
        db.add(customer)
        db.flush()

    order_items = []
    total_amount = Decimal("0.00")

    for item_in in payload.items:
        prod = db.query(Product).filter(Product.id == item_in.product_id).first()
        if not prod:
            raise HTTPException(status_code=404, detail=f"Product #{item_in.product_id} not found")

        try:
            base_qty = convert_to_base_qty(item_in.qty_input, item_in.unit_input, prod.base_unit)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

        if Decimal(str(prod.stock_qty)) < base_qty:
            raise HTTPException(
                status_code=400,
                detail=f"Not enough stock for {prod.name_en}",
            )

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

    max_id = db.query(func.coalesce(func.max(CustomerOrder.id), 0)).scalar() or 0
    order_number = f"ORD-{501 + int(max_id)}"

    order = CustomerOrder(
        order_number=order_number,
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
    db.commit()
    db.refresh(order)
    return _format_order(order)


@router.patch("/{order_id}/status")
def update_order_status(order_id: int, payload: OrderStatusUpdate, db: Session = Depends(get_db)):
    order = db.query(CustomerOrder).filter(CustomerOrder.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    new_status = payload.status

    # Deduct stock when owner starts packing or marks ready/completed
    if new_status in ("packing", "ready", "completed") and not order.stock_deducted:
        for line in order.items or []:
            prod = db.query(Product).filter(Product.id == line["product_id"]).first()
            if prod:
                b_qty = Decimal(str(line["base_qty"]))
                if Decimal(str(prod.stock_qty)) < b_qty:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Insufficient stock for {prod.name_en} while packing",
                    )
                prod.stock_qty = Decimal(str(prod.stock_qty)) - b_qty
                db.add(
                    StockMovement(
                        product_id=prod.id,
                        movement_type="order_out",
                        qty_delta=-b_qty,
                        unit_cost=prod.purchase_price,
                        note=f"{order.order_number} packed",
                    )
                )
        order.stock_deducted = 1

    # Restore stock if cancelled after deduction
    if new_status == "cancelled" and order.stock_deducted:
        for line in order.items or []:
            prod = db.query(Product).filter(Product.id == line["product_id"]).first()
            if prod:
                b_qty = Decimal(str(line["base_qty"]))
                prod.stock_qty = Decimal(str(prod.stock_qty)) + b_qty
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
    db.refresh(order)
    return _format_order(order)
