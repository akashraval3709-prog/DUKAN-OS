from datetime import datetime, timedelta, timezone
from decimal import Decimal
import urllib.parse
from sqlalchemy.orm import Session
from .models import (
    Customer,
    CustomerOrder,
    Product,
    Sale,
    SaleItem,
    ShopProfile,
    StockMovement,
    UdharTransaction,
)


def make_avatar_svg(initials: str, bg: str, ring: str, shirt: str) -> str:
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">'
        f'<rect width="120" height="120" rx="60" fill="{bg}"/>'
        f'<circle cx="60" cy="44" r="20" fill="#F4C7A1"/>'
        f'<path d="M40 40c0-14 9-22 20-22s20 8 20 22c-4-7-11-10-20-10s-16 3-20 10z" fill="#2A2421"/>'
        f'<path d="M24 114c4-24 18-34 36-34s32 10 36 34z" fill="{shirt}"/>'
        f'<circle cx="53" cy="45" r="2.2" fill="#2A2421"/>'
        f'<circle cx="67" cy="45" r="2.2" fill="#2A2421"/>'
        f'<path d="M53 54c4 4 10 4 14 0" stroke="#9C563C" stroke-width="2.2" fill="none" stroke-linecap="round"/>'
        f'<rect x="74" y="78" width="38" height="22" rx="11" fill="{ring}"/>'
        f'<text x="93" y="93" font-family="sans-serif" font-size="11" font-weight="bold" fill="#FFFFFF" text-anchor="middle">{initials}</text>'
        f'</svg>'
    )
    return "data:image/svg+xml;utf8," + urllib.parse.quote(svg)


def seed_database(db: Session, force: bool = False):
    if not force and db.query(ShopProfile).first() is not None:
        return

    if force:
        db.query(UdharTransaction).delete()
        db.query(SaleItem).delete()
        db.query(Sale).delete()
        db.query(CustomerOrder).delete()
        db.query(StockMovement).delete()
        db.query(Customer).delete()
        db.query(Product).delete()
        db.query(ShopProfile).delete()
        db.commit()

    now = datetime.now(timezone.utc).replace(tzinfo=None)

    shop = ShopProfile(
        shop_name_gu="પટેલ કિરાણા સ્ટોર",
        shop_name_en="Patel Kirana Store",
        owner_name="Akash Patel",
        phone="98795 11223",
        address="Shop 4, Shivam Complex, Nikol, Ahmedabad",
        upi_id="patelkirana@okaxis",
        monthly_fixed_expense=Decimal("8500.00"),
    )
    db.add(shop)

    products_data = [
        ("બાસમતી ચોખા", "Basmati Rice", "Grains & Dal", "kg", 95, 76, 82.5, 15, "🍚"),
        ("લોકવન ઘઉં", "Lokwan Wheat", "Grains & Dal", "kg", 38, 30, 120.0, 25, "🌾"),
        ("ખાંડ", "White Sugar", "Spices & Staples", "kg", 46, 39, 8.5, 12, "🧂"),
        ("સીંગતેલ", "Groundnut Oil", "Oil & Ghee", "litre", 185, 158, 44.0, 10, "🫗"),
        ("તુવેર દાળ", "Toor Dal", "Grains & Dal", "kg", 150, 126, 36.0, 10, "🥣"),
        ("મગ દાળ", "Moong Dal", "Grains & Dal", "kg", 125, 102, 28.0, 8, "🟡"),
        ("ચણાનો લોટ", "Besan Flour", "Grains & Dal", "kg", 92, 74, 19.0, 6, "🥖"),
        ("હળદર પાવડર", "Turmeric Powder", "Spices & Staples", "kg", 220, 175, 4.2, 5, "🧡"),
        ("લાલ મરચું", "Red Chilli Powder", "Spices & Staples", "kg", 310, 250, 7.5, 5, "🌶️"),
        ("મીઠું", "Tata Iodized Salt", "Spices & Staples", "packet", 28, 22, 0.0, 10, "🧂"),
        ("ચાની પત્તી", "Assam Tea", "Snacks & Tea", "kg", 360, 290, 11.0, 4, "🍵"),
        ("અમૂલ ઘી", "Amul Pure Ghee", "Oil & Ghee", "litre", 640, 565, 14.0, 4, "🧈"),
        ("અમૂલ ગોલ્ડ દૂધ", "Amul Gold Milk", "Dairy & Daily", "litre", 66, 61, 18.0, 8, "🥛"),
        ("પારલે-જી બિસ્કિટ", "Parle-G Family Pack", "Snacks & Tea", "packet", 30, 24, 42.0, 12, "🍪"),
        ("લાઈફબોય સાબુ", "Lifebuoy Soap", "Dairy & Daily", "piece", 36, 29, 34.0, 10, "🧼"),
        ("કોલગેટ ટૂથપેસ્ટ", "Colgate Strong Teeth", "Dairy & Daily", "piece", 95, 78, 16.0, 5, "🪥"),
    ]

    products = []
    for n_gu, n_en, cat, unit, sp, pp, stock, min_a, emoji in products_data:
        p = Product(
            name_gu=n_gu,
            name_en=n_en,
            category=cat,
            base_unit=unit,
            selling_price=Decimal(str(sp)),
            purchase_price=Decimal(str(pp)),
            stock_qty=Decimal(str(stock)),
            min_stock_alert=Decimal(str(min_a)),
            emoji=emoji,
        )
        db.add(p)
        products.append(p)
    db.flush()

    for p in products:
        db.add(
            StockMovement(
                product_id=p.id,
                movement_type="stock_in",
                qty_delta=p.stock_qty,
                unit_cost=p.purchase_price,
                note="Opening inventory setup",
            )
        )

    customers_data = [
        ("Rameshbhai Patel", "9825011122", "old", make_avatar_svg("RP", "#E3ECEF", "#315762", "#315762"), 1850, 14200, 19),
        ("Meenaben Shah", "9825033344", "regular", make_avatar_svg("MS", "#FDF0E8", "#E9631A", "#E9631A"), 420, 9850, 14),
        ("Kishorbhai Prajapati", "9879055566", "old", make_avatar_svg("KP", "#E7F5EC", "#15803D", "#2E6F4E"), 3100, 22400, 27),
        ("Hetalben Desai", "9909077788", "regular", make_avatar_svg("HD", "#FEF3C7", "#D97706", "#315762"), 0, 6450, 11),
        ("Sureshbhai Parmar", "9724099900", "old", make_avatar_svg("SP", "#E3ECEF", "#315762", "#B45309"), 1280, 11300, 16),
        ("Nidhi Joshi", "9898012345", "new", make_avatar_svg("NJ", "#FDF0E8", "#E9631A", "#315762"), 0, 940, 2),
        ("Harshil Trivedi", "9824067890", "new", make_avatar_svg("HT", "#E3ECEF", "#315762", "#E9631A"), 650, 1650, 3),
    ]

    customers = []
    for name, phone, ctype, avatar, udhar, spent, visits in customers_data:
        c = Customer(
            name=name,
            phone=phone,
            customer_type=ctype,
            avatar_url=avatar,
            udhar_balance=Decimal(str(udhar)),
            total_spent=Decimal(str(spent)),
            visit_count=visits,
        )
        db.add(c)
        customers.append(c)
    db.flush()

    # Seed udhar history for customers with pending balance
    for c in customers:
        if c.udhar_balance > 0:
            db.add(
                UdharTransaction(
                    customer_id=c.id,
                    tx_type="debit",
                    amount=c.udhar_balance + Decimal("500.00"),
                    note="Monthly Kirana Khata Bill",
                    created_at=now - timedelta(days=4),
                )
            )
            db.add(
                UdharTransaction(
                    customer_id=c.id,
                    tx_type="credit",
                    amount=Decimal("500.00"),
                    note="Partial Cash Received",
                    created_at=now - timedelta(days=2),
                )
            )

    # Historical & today sales so Dashboard P&L Ring and Analytics are alive
    # Distributed inside the current month so Monthly P&L always shows positive realistic numbers
    start_of_month = now.replace(day=1, hour=9, minute=0, second=0, microsecond=0)
    span_hours = max(int((now - start_of_month).total_seconds() // 3600), 12)

    def month_dt(frac: float) -> datetime:
        return start_of_month + timedelta(hours=int(span_hours * frac))

    # Each tuple: (created_dt, customer_idx, pay_method, [(prod_idx, qty_input, unit_input, base_qty)])
    sample_sales = [
        (now - timedelta(hours=2), 1, "cash", [(0, 2, "kg", 2), (2, 500, "gram", 0.5), (3, 1, "litre", 1)]),
        (now - timedelta(hours=3), 3, "upi", [(4, 1, "kg", 1), (12, 2, "litre", 2), (13, 2, "packet", 2)]),
        (now - timedelta(hours=4), 0, "udhar", [(1, 5, "kg", 5), (11, 500, "ml", 0.5), (8, 250, "gram", 0.25)]),
        (month_dt(0.10), 2, "cash", [(0, 25, "kg", 25), (3, 15, "litre", 15), (10, 5, "kg", 5)]),
        (month_dt(0.22), 4, "upi", [(2, 30, "kg", 30), (5, 18, "kg", 18), (11, 10, "litre", 10)]),
        (month_dt(0.35), 5, "card", [(11, 8, "litre", 8), (15, 25, "piece", 25), (0, 35, "kg", 35)]),
        (month_dt(0.48), 1, "cash", [(1, 60, "kg", 60), (3, 20, "litre", 20), (6, 25, "kg", 25)]),
        (month_dt(0.62), 2, "upi", [(4, 24, "kg", 24), (2, 40, "kg", 40), (13, 60, "packet", 60)]),
        (month_dt(0.75), 3, "cash", [(0, 40, "kg", 40), (7, 12, "kg", 12), (8, 15, "kg", 15)]),
        (month_dt(0.88), 6, "upi", [(12, 50, "litre", 50), (14, 45, "piece", 45), (11, 12, "litre", 12)]),
    ]

    for idx, (sale_dt, c_idx, method, lines) in enumerate(sample_sales, start=1):
        cust = customers[c_idx]
        total_amt = Decimal("0.00")
        total_cost = Decimal("0.00")
        sale_items_objs = []

        for p_idx, q_in, u_in, b_qty in lines:
            prod = products[p_idx]
            d_b = Decimal(str(b_qty))
            line_tot = (prod.selling_price * d_b).quantize(Decimal("0.01"))
            line_cst = (prod.purchase_price * d_b).quantize(Decimal("0.01"))
            total_amt += line_tot
            total_cost += line_cst
            sale_items_objs.append(
                SaleItem(
                    product_id=prod.id,
                    product_name_gu=prod.name_gu,
                    product_name_en=prod.name_en,
                    qty_input=Decimal(str(q_in)),
                    unit_input=u_in,
                    base_qty=d_b,
                    rate_per_base=prod.selling_price,
                    line_total=line_tot,
                    line_cost=line_cst,
                )
            )

        details = None
        if method == "cash":
            received = int(((total_amt // 100) + 1) * 100)
            details = {"notes": {"500": received // 500, "100": (received % 500) // 100}, "cash_received": received, "change_returned": float(Decimal(received) - total_amt)}
        elif method == "upi":
            details = {"upi_ref": f"UPI{409280 + idx}", "verified_demo": True}
        elif method == "card":
            details = {"pos_ref": f"POS{8810 + idx}", "card_last4": "4821"}

        sale = Sale(
            bill_number=f"BILL-{1000 + idx}",
            customer_id=cust.id,
            customer_name=cust.name,
            customer_phone=cust.phone,
            total_amount=total_amt,
            cost_total=total_cost,
            payment_method=method,
            payment_details=details,
            created_at=sale_dt,
        )
        sale.items = sale_items_objs
        db.add(sale)

    # Seed Home Orders with customer photos
    order_1_items = [
        {
            "product_id": products[0].id,
            "name_gu": products[0].name_gu,
            "name_en": products[0].name_en,
            "qty_input": 2,
            "unit_input": "kg",
            "base_qty": 2.0,
            "rate_per_base": float(products[0].selling_price),
            "line_total": float(products[0].selling_price * 2),
        },
        {
            "product_id": products[2].id,
            "name_gu": products[2].name_gu,
            "name_en": products[2].name_en,
            "qty_input": 500,
            "unit_input": "gram",
            "base_qty": 0.5,
            "rate_per_base": float(products[2].selling_price),
            "line_total": float(products[2].selling_price * Decimal("0.5")),
        },
        {
            "product_id": products[3].id,
            "name_gu": products[3].name_gu,
            "name_en": products[3].name_en,
            "qty_input": 1,
            "unit_input": "litre",
            "base_qty": 1.0,
            "rate_per_base": float(products[3].selling_price),
            "line_total": float(products[3].selling_price),
        },
    ]

    order_2_items = [
        {
            "product_id": products[1].id,
            "name_gu": products[1].name_gu,
            "name_en": products[1].name_en,
            "qty_input": 5,
            "unit_input": "kg",
            "base_qty": 5.0,
            "rate_per_base": float(products[1].selling_price),
            "line_total": float(products[1].selling_price * 5),
        },
        {
            "product_id": products[4].id,
            "name_gu": products[4].name_gu,
            "name_en": products[4].name_en,
            "qty_input": 1,
            "unit_input": "kg",
            "base_qty": 1.0,
            "rate_per_base": float(products[4].selling_price),
            "line_total": float(products[4].selling_price),
        },
    ]

    db.add(
        CustomerOrder(
            order_number="ORD-501",
            customer_id=customers[0].id,
            customer_name=customers[0].name,
            customer_phone=customers[0].phone,
            customer_photo=customers[0].avatar_url,
            items=order_1_items,
            total_amount=Decimal(str(sum(i["line_total"] for i in order_1_items))),
            status="new",
            pickup_note="સાંજે 6 વાગ્યે દીકરો આવીને લઈ જશે (Son will pick up at 6 PM)",
            stock_deducted=0,
            created_at=now - timedelta(minutes=18),
        )
    )
    db.add(
        CustomerOrder(
            order_number="ORD-502",
            customer_id=customers[1].id,
            customer_name=customers[1].name,
            customer_phone=customers[1].phone,
            customer_photo=customers[1].avatar_url,
            items=order_2_items,
            total_amount=Decimal(str(sum(i["line_total"] for i in order_2_items))),
            status="ready",
            pickup_note="Self Pickup in 30 mins",
            stock_deducted=1,
            created_at=now - timedelta(hours=1),
        )
    )

    db.commit()
