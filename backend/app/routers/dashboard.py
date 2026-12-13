from datetime import datetime, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Customer, CustomerOrder, Product, Sale, SaleItem, ShopProfile

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])


@router.get("")
def get_dashboard(db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    start_of_today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    start_of_month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    shop = db.query(ShopProfile).first()
    fixed_expense = float(shop.monthly_fixed_expense) if shop else 0.0

    today_sales = (
        db.query(func.coalesce(func.sum(Sale.total_amount), 0))
        .filter(Sale.created_at >= start_of_today)
        .scalar()
    )
    month_sales = (
        db.query(func.coalesce(func.sum(Sale.total_amount), 0))
        .filter(Sale.created_at >= start_of_month)
        .scalar()
    )
    month_cogs = (
        db.query(func.coalesce(func.sum(Sale.cost_total), 0))
        .filter(Sale.created_at >= start_of_month)
        .scalar()
    )
    month_bills_count = (
        db.query(func.count(Sale.id))
        .filter(Sale.created_at >= start_of_month)
        .scalar()
    )

    m_sales = float(month_sales or 0)
    m_cogs = float(month_cogs or 0)
    gross_profit = round(m_sales - m_cogs, 2)
    net_profit = round(gross_profit - fixed_expense, 2)
    profit_margin_pct = round((net_profit / m_sales * 100), 1) if m_sales > 0 else 0.0

    # Customer counts
    old_count = db.query(func.count(Customer.id)).filter(Customer.customer_type == "old").scalar() or 0
    regular_count = db.query(func.count(Customer.id)).filter(Customer.customer_type == "regular").scalar() or 0
    new_count = db.query(func.count(Customer.id)).filter(Customer.customer_type == "new").scalar() or 0
    total_customers = old_count + regular_count + new_count

    total_udhar = float(db.query(func.coalesce(func.sum(Customer.udhar_balance), 0)).scalar() or 0)
    udhar_customers_count = (
        db.query(func.count(Customer.id)).filter(Customer.udhar_balance > 0).scalar() or 0
    )

    pending_orders_count = (
        db.query(func.count(CustomerOrder.id))
        .filter(CustomerOrder.status.in_(["new", "accepted", "packing"]))
        .scalar()
        or 0
    )

    products = db.query(Product).all()
    low_stock_items = []
    out_of_stock_items = []
    for p in products:
        qty = float(p.stock_qty)
        min_a = float(p.min_stock_alert)
        item_info = {
            "id": p.id,
            "name_gu": p.name_gu,
            "name_en": p.name_en,
            "base_unit": p.base_unit,
            "stock_qty": qty,
            "min_stock_alert": min_a,
            "emoji": p.emoji,
        }
        if qty <= 0:
            out_of_stock_items.append(item_info)
        elif qty <= min_a:
            low_stock_items.append(item_info)

    recent_orders = (
        db.query(CustomerOrder)
        .order_by(CustomerOrder.created_at.desc())
        .limit(4)
        .all()
    )

    return {
        "today_sales": round(float(today_sales or 0), 2),
        "month_sales": round(m_sales, 2),
        "month_cogs": round(m_cogs, 2),
        "fixed_expense": round(fixed_expense, 2),
        "gross_profit": gross_profit,
        "net_profit": net_profit,
        "profit_margin_pct": profit_margin_pct,
        "month_bills_count": month_bills_count or 0,
        "customers": {
            "total": total_customers,
            "old": old_count,
            "regular": regular_count,
            "new": new_count,
        },
        "udhar": {
            "total_pending": round(total_udhar, 2),
            "pending_customers": udhar_customers_count,
        },
        "pending_orders_count": pending_orders_count,
        "stock_alerts": {
            "out_of_stock": out_of_stock_items,
            "low_stock": low_stock_items,
            "total_alerts": len(out_of_stock_items) + len(low_stock_items),
        },
        "recent_orders": [
            {
                "id": o.id,
                "order_number": o.order_number,
                "customer_name": o.customer_name,
                "customer_phone": o.customer_phone,
                "customer_photo": o.customer_photo,
                "total_amount": float(o.total_amount),
                "status": o.status,
                "pickup_note": o.pickup_note,
                "items_count": len(o.items or []),
                "created_at": o.created_at.isoformat(),
            }
            for o in recent_orders
        ],
    }


@router.get("/analytics")
def get_analytics(db: Session = Depends(get_db)):
    products = db.query(Product).all()
    sale_stats = (
        db.query(
            SaleItem.product_id,
            func.coalesce(func.sum(SaleItem.base_qty), 0).label("sold_qty"),
            func.coalesce(func.sum(SaleItem.line_total), 0).label("revenue"),
            func.coalesce(func.sum(SaleItem.line_cost), 0).label("cost"),
            func.count(SaleItem.id).label("order_hits"),
        )
        .group_by(SaleItem.product_id)
        .all()
    )
    stats_map = {row.product_id: row for row in sale_stats}

    items_perf = []
    for p in products:
        st = stats_map.get(p.id)
        sold_qty = float(st.sold_qty) if st else 0.0
        revenue = float(st.revenue) if st else 0.0
        cost = float(st.cost) if st else 0.0
        hits = int(st.order_hits) if st else 0
        stock_qty = float(p.stock_qty)
        min_a = float(p.min_stock_alert)

        demand_score = hits * 10 + (15 if stock_qty <= min_a else 0)
        items_perf.append(
            {
                "id": p.id,
                "name_gu": p.name_gu,
                "name_en": p.name_en,
                "category": p.category,
                "base_unit": p.base_unit,
                "emoji": p.emoji,
                "stock_qty": stock_qty,
                "min_stock_alert": min_a,
                "sold_qty": round(sold_qty, 3),
                "revenue": round(revenue, 2),
                "profit": round(revenue - cost, 2),
                "order_hits": hits,
                "demand_score": demand_score,
            }
        )

    top_selling = sorted(items_perf, key=lambda x: x["revenue"], reverse=True)[:6]
    least_selling = sorted(items_perf, key=lambda x: (x["revenue"], x["sold_qty"]))[:6]
    high_demand = sorted(items_perf, key=lambda x: x["demand_score"], reverse=True)[:6]

    # Payment method split
    pay_rows = (
        db.query(
            Sale.payment_method,
            func.count(Sale.id).label("cnt"),
            func.coalesce(func.sum(Sale.total_amount), 0).label("amt"),
        )
        .group_by(Sale.payment_method)
        .all()
    )
    payment_split = [
        {"method": r.payment_method, "count": int(r.cnt), "amount": round(float(r.amt), 2)}
        for r in pay_rows
    ]

    return {
        "top_selling": top_selling,
        "least_selling": least_selling,
        "high_demand": high_demand,
        "payment_split": payment_split,
    }
