from decimal import Decimal
import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..batches import (
    deduct_batches_fifo,
    ensure_opening_batch_if_missing,
    sync_product_from_batches,
)
from ..database import get_db
from ..models import (
    Customer,
    Product,
    ProductBatch,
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
        "shop_address": shop.address if shop else "",
        "shop_upi_id": shop.upi_id if shop else "",
        "shop_logo_url": shop.logo_url if shop else None,
        "shop_tagline": shop.tagline if shop else None,
        "shop_gst_number": shop.gst_number if shop else None,
        "shop_bill_theme_color": (shop.bill_theme_color if shop and shop.bill_theme_color else "#1E3940"),
        "shop_bill_footer_note": shop.bill_footer_note if shop else None,
        "shop_bill_terms": shop.bill_terms if shop else None,
        "shop_signature_label": shop.signature_label if shop else None,
        "shop_show_watermark": bool(shop.show_watermark) if shop and shop.show_watermark is not None else True,
        "shop_show_powered_by": bool(shop.show_powered_by) if shop and shop.show_powered_by is not None else False,
        "items": [
            {
                "id": it.id,
                "product_id": it.product_id,
                "batch_id": it.batch_id,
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

    batch_ids = sorted({item_in.batch_id for item_in in payload.items if item_in.batch_id})
    batches_map = {
        b.id: b for b in lock_query(db.query(ProductBatch).filter(ProductBatch.id.in_(batch_ids))).all()
    } if batch_ids else {}
    pending_batch_left = {bid: Decimal(str(b.stock_qty)) for bid, b in batches_map.items()}

    for item_in in payload.items:
        prod = prods_map.get(item_in.product_id)
        if not prod:
            raise HTTPException(status_code=404, detail=f"Product #{item_in.product_id} not found")

        try:
            base_qty = convert_to_base_qty(item_in.qty_input, item_in.unit_input, prod.base_unit)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

        selected_batch = None
        if item_in.batch_id is not None:
            selected_batch = batches_map.get(item_in.batch_id)
            if not selected_batch or selected_batch.product_id != prod.id:
                raise HTTPException(status_code=404, detail=f"Batch #{item_in.batch_id} not found for {prod.name_en}")
            b_left = pending_batch_left[selected_batch.id]
            if b_left < base_qty:
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient stock in batch {selected_batch.batch_label or selected_batch.id} for {prod.name_en} ({b_left} {prod.base_unit} left)",
                )
            pending_batch_left[selected_batch.id] = b_left - base_qty
            pending_stock_left[prod.id] = pending_stock_left[prod.id] - base_qty
            sell_rate = Decimal(str(selected_batch.selling_price))
            buy_rate = Decimal(str(selected_batch.purchase_price))
        else:
            current_stock = pending_stock_left[prod.id]
            if current_stock < base_qty:
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient stock for {prod.name_en} ({current_stock} {prod.base_unit} left)",
                )
            pending_stock_left[prod.id] = current_stock - base_qty
            sell_rate = Decimal(str(prod.selling_price))
            buy_rate = Decimal(str(prod.purchase_price))

        line_total = round_money(sell_rate * base_qty)
        line_cost = round_money(buy_rate * base_qty)
        total_amount += line_total
        cost_total += line_cost

        sale_item = SaleItem(
            product_id=prod.id,
            batch_id=selected_batch.id if selected_batch else None,
            product_name_gu=prod.name_gu,
            product_name_en=prod.name_en,
            qty_input=Decimal(str(item_in.qty_input)),
            unit_input=item_in.unit_input.lower(),
            base_qty=base_qty,
            rate_per_base=sell_rate,
            line_total=line_total,
            line_cost=line_cost,
        )
        sale_items.append(sale_item)
        stock_deductions.append((prod, selected_batch, base_qty, item_in.qty_input, item_in.unit_input, sale_item))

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
    prefix = (shop.bill_prefix if shop and shop.bill_prefix else "BILL").strip().upper()
    bill_number = f"{prefix}-{1000 + int(sale.id)}"
    sale.bill_number = bill_number

    fifo_cost_delta = Decimal("0.00")
    for prod, selected_batch, base_qty, q_in, u_in, sale_item in stock_deductions:
        if selected_batch is not None:
            selected_batch.stock_qty = Decimal(str(selected_batch.stock_qty)) - base_qty
            db.flush()
            sync_product_from_batches(db, prod)
            blabel = selected_batch.batch_label or f"B{selected_batch.id}"
            db.add(
                StockMovement(
                    product_id=prod.id,
                    movement_type="sale_out",
                    qty_delta=-base_qty,
                    unit_cost=selected_batch.purchase_price,
                    note=f"{bill_number} [{blabel}] ({q_in} {u_in})",
                )
            )
        else:
            ensure_opening_batch_if_missing(db, prod)
            actual_cost, fifo_rows = deduct_batches_fifo(db, prod, base_qty)
            rounded_actual_cost = round_money(actual_cost)
            fifo_cost_delta += rounded_actual_cost - Decimal(str(sale_item.line_cost))
            sale_item.line_cost = rounded_actual_cost
            if fifo_rows:
                sale_item.batch_id = fifo_rows[0][0].id
                unit_cost_used = fifo_rows[0][0].purchase_price
                batches_note = ", ".join(
                    f"{b.batch_label or f'B{b.id}'}:-{float(qty)}" for b, qty in fifo_rows
                )
                note = f"{bill_number} [{batches_note}] ({q_in} {u_in})"
            else:
                unit_cost_used = prod.purchase_price
                note = f"{bill_number} ({q_in} {u_in})"
            db.add(
                StockMovement(
                    product_id=prod.id,
                    movement_type="sale_out",
                    qty_delta=-base_qty,
                    unit_cost=unit_cost_used,
                    note=note,
                )
            )

    if fifo_cost_delta != 0:
        sale.cost_total = round_money(Decimal(str(sale.cost_total)) + fifo_cost_delta)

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
