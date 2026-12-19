from decimal import Decimal
import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import (
    Customer,
    Product,
    Sale,
    SaleItem,
    ShopProfile,
    StockMovement,
    UdharTransaction,
)
from ..schemas import SaleCreate
from ..security import lock_query
from ..seed import make_avatar_svg
from ..units import convert_to_base_qty, round_money

router = APIRouter(prefix="/api/sales", tags=["Billing / POS"])


def _format_sale(sale: Sale, shop: ShopProfile | None = None) -> dict:
    return {
        "id": sale.id,
        "bill_number": sale.bill_number,
        "customer_id": sale.customer_id,
        "customer_name": sale.customer_name or "Walk-in Customer",
        "customer_phone": sale.customer_phone,
        "total_amount": float(sale.total_amount),
        "cost_total": float(sale.cost_total),
        "payment_method": sale.payment_method,
        "payment_details": sale.payment_details or {},
        "created_at": sale.created_at.isoformat(),
        "shop_name_gu": shop.shop_name_gu if shop else "પટેલ કિરાણા સ્ટોર",
        "shop_name_en": shop.shop_name_en if shop else "Patel Kirana Store",
        "shop_phone": shop.phone if shop else "",
        "items": [
            {
                "id": it.id,
                "product_id": it.product_id,
                "product_name_gu": it.product_name_gu,
                "product_name_en": it.product_name_en,
                "qty_input": float(it.qty_input),
                "unit_input": it.unit_input,
                "base_qty": float(it.base_qty),
                "rate_per_base": float(it.rate_per_base),
                "line_total": float(it.line_total),
            }
            for it in sale.items
        ],
    }


@router.get("")
def list_sales(db: Session = Depends(get_db)):
    shop = db.query(ShopProfile).first()
    sales = db.query(Sale).order_by(Sale.created_at.desc()).limit(40).all()
    return [_format_sale(s, shop) for s in sales]


@router.post("")
def create_sale(payload: SaleCreate, db: Session = Depends(get_db)):
    shop = db.query(ShopProfile).first()

    # Resolve or create customer if provided
    customer = None
    if payload.customer_id:
        customer = db.query(Customer).filter(Customer.id == payload.customer_id).first()
        if not customer:
            raise HTTPException(status_code=404, detail="Customer not found")
    elif payload.customer_phone and payload.customer_phone.strip():
        clean_phone = payload.customer_phone.strip()
        customer = db.query(Customer).filter(Customer.phone == clean_phone).first()
        if not customer:
            cname = (payload.customer_name or "Customer").strip()
            initials = "".join([w[0].upper() for w in cname.split()[:2]]) or "CU"
            customer = Customer(
                name=cname,
                phone=clean_phone,
                customer_type="new",
                avatar_url=make_avatar_svg(initials, "#E3ECEF", "#315762", "#E9631A"),
                udhar_balance=Decimal("0.00"),
                total_spent=Decimal("0.00"),
                visit_count=0,
            )
            db.add(customer)
            db.flush()

    if payload.payment_method == "udhar" and not customer:
        raise HTTPException(
            status_code=400,
            detail="Udhar payment requires customer name and mobile number.",
        )

    total_amount = Decimal("0.00")
    cost_total = Decimal("0.00")
    sale_items = []
    stock_deductions = []

    prod_ids = sorted({item_in.product_id for item_in in payload.items})
    prods_map = {
        p.id: p for p in lock_query(db.query(Product).filter(Product.id.in_(prod_ids))).all()
    } if prod_ids else {}
    pending_stock_left = {pid: Decimal(str(p.stock_qty)) for pid, p in prods_map.items()}

    for item_in in payload.items:
        prod = prods_map.get(item_in.product_id)
        if not prod:
            raise HTTPException(status_code=404, detail=f"Product #{item_in.product_id} not found")

        try:
            base_qty = convert_to_base_qty(item_in.qty_input, item_in.unit_input, prod.base_unit)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

        current_stock = pending_stock_left[prod.id]
        if current_stock < base_qty:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient stock for {prod.name_en} ({current_stock} {prod.base_unit} left)",
            )
        pending_stock_left[prod.id] = current_stock - base_qty

        line_total = round_money(Decimal(str(prod.selling_price)) * base_qty)
        line_cost = round_money(Decimal(str(prod.purchase_price)) * base_qty)
        total_amount += line_total
        cost_total += line_cost

        sale_items.append(
            SaleItem(
                product_id=prod.id,
                product_name_gu=prod.name_gu,
                product_name_en=prod.name_en,
                qty_input=Decimal(str(item_in.qty_input)),
                unit_input=item_in.unit_input.lower(),
                base_qty=base_qty,
                rate_per_base=prod.selling_price,
                line_total=line_total,
                line_cost=line_cost,
            )
        )
        stock_deductions.append((prod, base_qty, item_in.qty_input, item_in.unit_input))

    temp_bill_number = f"TMP-{uuid.uuid4().hex[:16]}"

    sale = Sale(
        bill_number=temp_bill_number,
        customer_id=customer.id if customer else None,
        customer_name=customer.name if customer else (payload.customer_name or "Walk-in Customer"),
        customer_phone=customer.phone if customer else payload.customer_phone,
        total_amount=round_money(total_amount),
        cost_total=round_money(cost_total),
        payment_method=payload.payment_method,
        payment_details=payload.payment_details,
    )
    sale.items = sale_items
    db.add(sale)
    db.flush()
    bill_number = f"BILL-{1000 + int(sale.id)}"
    sale.bill_number = bill_number

    for prod, base_qty, q_in, u_in in stock_deductions:
        prod.stock_qty = Decimal(str(prod.stock_qty)) - base_qty
        db.add(
            StockMovement(
                product_id=prod.id,
                movement_type="sale_out",
                qty_delta=-base_qty,
                unit_cost=prod.purchase_price,
                note=f"{bill_number} ({q_in} {u_in})",
            )
        )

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
                    note=f"Udhar Bill {bill_number}",
                )
            )

    db.commit()
    db.refresh(sale)

    result = _format_sale(sale, shop)
    if payload.payment_method == "udhar" and customer:
        result["soft_reminder_text"] = (
            f"નમસ્તે {customer.name} જી, આજે {shop.shop_name_gu if shop else 'અમારી દુકાન'} માંથી "
            f"₹{float(sale.total_amount):.2f} ની ખરીદી તમારા ઉધાર ખાતામાં ઉમેરાઈ છે. "
            f"તમારા ખાતામાં કુલ ₹{float(customer.udhar_balance):.2f} બાકી છે. સમય મળે ત્યારે યાદ કરીને ચુકવવા વિનંતી. આભાર!"
        )
    return result
