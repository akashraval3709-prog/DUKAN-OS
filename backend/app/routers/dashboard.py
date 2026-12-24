from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session
from ..batches import attach_active_batches_to_products
from ..cache import (
    get_cached_app_version_dict,
    get_cached_bootstrap,
    get_cached_shop_dict,
    set_cached_bootstrap,
)
from ..database import DB_ENGINE_TYPE, get_db
from ..models import AppVersionConfig, Customer, CustomerOrder, Expense, Product, Sale, SaleItem, ShopProfile

router = APIRouter(prefix="/api", tags=["Dashboard & Bootstrap"])


def _compute_dashboard_and_analytics(
    shop: ShopProfile | dict | None,
    products: list[Product],
    customers: list[Customer],
    orders: list[CustomerOrder],
    month_sales_rows: list[Sale],
    sale_stats,
    month_expenses_rows: list[Expense] | None = None,
    expiring_batches: list[dict] | None = None,
):
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    start_of_today = now.replace(hour=0, minute=0, second=0, microsecond=0)

    if isinstance(shop, dict):
        fixed_expense = float(shop.get("monthly_fixed_expense") or 0)
    else:
        fixed_expense = float(shop.monthly_fixed_expense) if shop else 0.0
    daily_expenses_total = sum(float(e.amount or 0) for e in (month_expenses_rows or []))
    total_operating_expense = round(fixed_expense + daily_expenses_total, 2)
    today_sales = 0.0
    m_sales = 0.0
    m_cogs = 0.0
    pay_map: dict[str, dict] = {}

    for s in month_sales_rows:
        amt = float(s.total_amount or 0)
        cst = float(s.cost_total or 0)
        m_sales += amt
        m_cogs += cst
        if s.created_at and s.created_at >= start_of_today:
            today_sales += amt
        pm = s.payment_method or "cash"
        if pm not in pay_map:
            pay_map[pm] = {"method": pm, "count": 0, "amount": 0.0}
        pay_map[pm]["count"] += 1
        pay_map[pm]["amount"] = round(pay_map[pm]["amount"] + amt, 2)

    gross_profit = round(m_sales - m_cogs, 2)
    net_profit = round(gross_profit - total_operating_expense, 2)
    profit_margin_pct = round((net_profit / m_sales * 100), 1) if m_sales > 0 else 0.0

    old_count = 0
    regular_count = 0
    new_count = 0
    total_udhar = 0.0
    udhar_customers_count = 0

    for c in customers:
        if c.customer_type == "old":
            old_count += 1
        elif c.customer_type == "regular":
            regular_count += 1
        else:
            new_count += 1
        ub = float(c.udhar_balance or 0)
        if ub > 0:
            total_udhar += ub
            udhar_customers_count += 1

    pending_orders_count = sum(1 for o in orders if o.status in ("new", "accepted", "packing"))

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

    dashboard_data = {
        "today_sales": round(today_sales, 2),
        "month_sales": round(m_sales, 2),
        "month_cogs": round(m_cogs, 2),
        "fixed_expense": round(fixed_expense, 2),
        "daily_expenses": round(daily_expenses_total, 2),
        "total_expenses": total_operating_expense,
        "gross_profit": gross_profit,
        "net_profit": net_profit,
        "profit_margin_pct": profit_margin_pct,
        "month_bills_count": len(month_sales_rows),
        "customers": {
            "total": len(customers),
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
        "expiring_batches": expiring_batches or [],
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
            for o in orders[:4]
        ],
    }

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
        sell_p = float(p.selling_price)
        buy_p = float(p.purchase_price)
        margin_pct = round(((sell_p - buy_p) / sell_p * 100), 1) if sell_p > 0 else 0.0
        target_stock = max(min_a * 2.5, 10.0)
        suggested_reorder = round(max(0.0, target_stock - stock_qty), 2) if stock_qty <= min_a else 0.0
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
                "selling_price": sell_p,
                "purchase_price": buy_p,
                "margin_pct": margin_pct,
                "suggested_reorder": suggested_reorder,
                "reorder_cost": round(suggested_reorder * buy_p, 2),
                "sold_qty": round(sold_qty, 3),
                "revenue": round(revenue, 2),
                "profit": round(revenue - cost, 2),
                "order_hits": hits,
                "demand_score": demand_score,
            }
        )

    analytics_data = {
        "top_selling": sorted(items_perf, key=lambda x: x["revenue"], reverse=True)[:6],
        "least_selling": sorted(items_perf, key=lambda x: (x["revenue"], x["sold_qty"]))[:6],
        "high_demand": sorted(items_perf, key=lambda x: x["demand_score"], reverse=True)[:6],
        "reorder_plan": [x for x in sorted(items_perf, key=lambda x: x["suggested_reorder"], reverse=True) if x["suggested_reorder"] > 0][:10],
        "all_margins": sorted(items_perf, key=lambda x: x["margin_pct"], reverse=True),
        "payment_split": list(pay_map.values()),
    }

    return dashboard_data, analytics_data


@router.get("/bootstrap")
def get_bootstrap(db: Session = Depends(get_db)):
    cached = get_cached_bootstrap()
    if cached is not None:
        return cached

    now = datetime.now(timezone.utc).replace(tzinfo=None)
    start_of_month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)

    shop = get_cached_shop_dict(db)
    app_ver = get_cached_app_version_dict(db)
    products = db.query(Product).order_by(Product.id.desc()).all()
    customers = db.query(Customer).order_by(Customer.id.desc()).all()
    orders = db.query(CustomerOrder).order_by(CustomerOrder.created_at.desc()).all()
    month_sales_rows = db.query(Sale).filter(Sale.created_at >= start_of_month).all()
    month_expenses_rows = (
        db.query(Expense)
        .filter(Expense.created_at >= start_of_month, Expense.deleted_at.is_(None))
        .order_by(Expense.created_at.desc())
        .all()
    )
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

    batch_map = attach_active_batches_to_products(db, products)
    cutoff_date = (datetime.now(timezone.utc) + timedelta(days=30)).strftime("%Y-%m-%d")
    today_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    expiring_batches = []
    for p in products:
        for b in batch_map.get(p.id, []):
            exp = b.get("expiry_date")
            if exp and exp <= cutoff_date:
                expiring_batches.append({
                    "batch_id": b["id"],
                    "product_id": p.id,
                    "name_gu": p.name_gu,
                    "name_en": p.name_en,
                    "emoji": p.emoji,
                    "batch_label": b["batch_label"],
                    "selling_price": b["selling_price"],
                    "stock_qty": b["stock_qty"],
                    "base_unit": p.base_unit,
                    "expiry_date": exp,
                    "is_expired": exp < today_date,
                })
    expiring_batches.sort(key=lambda x: x["expiry_date"])

    dashboard_data, analytics_data = _compute_dashboard_and_analytics(
        shop, products, customers, orders, month_sales_rows, sale_stats, month_expenses_rows, expiring_batches
    )
    _boot_result = {
        "health": {"status": "ok", "database_engine": DB_ENGINE_TYPE},
        "app_version": app_ver
        if app_ver
        else {
            "latest_version_code": 2,
            "min_supported_version_code": 2,
            "latest_version_name": "2.0.0",
            "force_update": True,
            "download_url": "https://dukan-os.pages.dev/DukaanOS.apk",
            "release_notes": "Multi-item Voice Billing, Premium DukaanOS Logo & Forced Update Support",
        },
        "shop": {
            "id": shop["id"],
            "shop_name_gu": shop["shop_name_gu"],
            "shop_name_en": shop["shop_name_en"],
            "owner_name": shop["owner_name"],
            "phone": shop["phone"],
            "address": shop["address"],
            "upi_id": shop["upi_id"],
            "monthly_fixed_expense": float(shop.get("monthly_fixed_expense") or 0),
            "logo_url": shop["logo_url"],
            "tagline": shop["tagline"],
            "gst_number": shop["gst_number"],
            "bill_prefix": shop.get("bill_prefix") or "BILL",
            "bill_theme_color": shop.get("bill_theme_color") or "#1E3940",
            "bill_footer_note": shop["bill_footer_note"],
            "bill_terms": shop["bill_terms"],
            "signature_label": shop["signature_label"],
            "show_watermark": bool(shop.get("show_watermark", True)),
            "show_powered_by": bool(shop.get("show_powered_by", False)),
        }
        if shop
        else None,
        "dashboard": dashboard_data,
        "analytics": analytics_data,
        "products": [
            {
                "id": p.id,
                "barcode": p.barcode,
                "name_gu": p.name_gu,
                "name_en": p.name_en,
                "category": p.category,
                "base_unit": p.base_unit,
                "selling_price": float(p.selling_price),
                "purchase_price": float(p.purchase_price),
                "stock_qty": float(p.stock_qty),
                "min_stock_alert": float(p.min_stock_alert),
                "emoji": p.emoji,
                "image_url": p.image_url,
                "batches": batch_map.get(p.id, []),
            }
            for p in products
        ],
        "customers": [
            {
                "id": c.id,
                "name": c.name,
                "phone": c.phone,
                "customer_type": c.customer_type,
                "avatar_url": c.avatar_url,
                "udhar_balance": float(c.udhar_balance),
                "total_spent": float(c.total_spent),
                "visit_count": c.visit_count,
                "created_at": c.created_at.isoformat(),
            }
            for c in customers
        ],
        "orders": [
            {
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
            for o in orders
        ],
        "expenses": [
            {
                "id": e.id,
                "title": e.title,
                "category": e.category,
                "amount": float(e.amount),
                "note": e.note,
                "created_at": e.created_at.isoformat(),
            }
            for e in month_expenses_rows
        ],
    }
    payload = _boot_result
    set_cached_bootstrap(payload)
    return payload


@router.get("/dashboard")
def get_dashboard(db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    start_of_month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    shop = get_cached_shop_dict(db)
    products = db.query(Product).all()
    customers = db.query(Customer).all()
    orders = db.query(CustomerOrder).order_by(CustomerOrder.created_at.desc()).all()
    month_sales_rows = db.query(Sale).filter(Sale.created_at >= start_of_month).all()
    month_expenses_rows = (
        db.query(Expense)
        .filter(Expense.created_at >= start_of_month, Expense.deleted_at.is_(None))
        .all()
    )
    dashboard_data, _ = _compute_dashboard_and_analytics(
        shop, products, customers, orders, month_sales_rows, [], month_expenses_rows
    )
    return dashboard_data


@router.get("/dashboard/analytics")
def get_analytics(db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    start_of_month = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    shop = get_cached_shop_dict(db)
    products = db.query(Product).all()
    month_sales_rows = db.query(Sale).filter(Sale.created_at >= start_of_month).all()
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
    _, analytics_data = _compute_dashboard_and_analytics(
        shop, products, [], [], month_sales_rows, sale_stats
    )
    return analytics_data
