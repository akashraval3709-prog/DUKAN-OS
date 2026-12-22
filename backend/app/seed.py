from decimal import Decimal
import html
import urllib.parse
from sqlalchemy.orm import Session
from .models import (
    AppVersionConfig,
    Customer,
    CustomerOrder,
    Expense,
    Product,
    Sale,
    SaleItem,
    ShopProfile,
    StockMovement,
    UdharTransaction,
)


def make_avatar_svg(initials: str, bg: str, ring: str, shirt: str) -> str:
    safe_initials = html.escape((initials or "CU")[:4])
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
        f'<text x="93" y="93" font-family="sans-serif" font-size="11" font-weight="bold" fill="#FFFFFF" text-anchor="middle">{safe_initials}</text>'
        f'</svg>'
    )
    return "data:image/svg+xml;utf8," + urllib.parse.quote(svg)


CURRENT_APK_VERSION_CODE = 18
CURRENT_APK_VERSION_NAME = "1.0.0"


def ensure_app_version_current(db: Session):
    cfg = db.query(AppVersionConfig).first()
    notes = (
        "DukaanOS v1.0.0 Live Cloud UI Shell: UI updates load automatically over internet without APK reinstalls, "
        "clean No-Internet Retry screen, and In-App Native Version check."
    )
    if not cfg:
        cfg = AppVersionConfig(
            latest_version_code=CURRENT_APK_VERSION_CODE,
            min_supported_version_code=CURRENT_APK_VERSION_CODE,
            latest_version_name=CURRENT_APK_VERSION_NAME,
            force_update=1,
            download_url="https://dukan-os.pages.dev/DukaanOS.apk",
            release_notes=notes,
        )
        db.add(cfg)
        db.commit()
    elif cfg.latest_version_code < CURRENT_APK_VERSION_CODE:
        cfg.latest_version_code = CURRENT_APK_VERSION_CODE
        cfg.min_supported_version_code = CURRENT_APK_VERSION_CODE
        cfg.latest_version_name = CURRENT_APK_VERSION_NAME
        cfg.force_update = 1
        cfg.download_url = "https://dukan-os.pages.dev/DukaanOS.apk"
        cfg.release_notes = notes
        db.commit()


def reset_accounts_only(db: Session) -> int:
    """Clear transactional/account records back to zero while preserving all products, batches & shop profile."""
    if db.query(ShopProfile).first() is None:
        seed_database(db, force=False)
        return db.query(Product).count()

    db.query(Expense).delete()
    db.query(UdharTransaction).delete()
    db.query(SaleItem).delete()
    db.query(Sale).delete()
    db.query(CustomerOrder).delete()
    db.query(StockMovement).delete()
    db.query(Customer).delete()
    db.commit()
    return db.query(Product).count()


def seed_database(db: Session, force: bool = False):
    ensure_app_version_current(db)
    if not force and db.query(ShopProfile).first() is not None:
        return

    if force:
        db.query(Expense).delete()
        db.query(UdharTransaction).delete()
        db.query(SaleItem).delete()
        db.query(Sale).delete()
        db.query(CustomerOrder).delete()
        db.query(StockMovement).delete()
        db.query(Customer).delete()
        db.query(Product).delete()
        db.query(ShopProfile).delete()
        db.commit()

    # Fresh clean ShopProfile with 0 fixed expense so Dashboard starts cleanly at ₹0
    shop = ShopProfile(
        shop_name_gu="પટેલ કિરાણા સ્ટોર",
        shop_name_en="Patel Kirana Store",
        owner_name="Akash Patel",
        phone="98795 11223",
        address="Shop 4, Shivam Complex, Nikol, Ahmedabad",
        upi_id="patelkirana@okaxis",
        monthly_fixed_expense=Decimal("0.00"),
    )
    db.add(shop)

    # 36 daily-use grocery, dry fruits, sweets, dairy, spices, oils & grains items
    products_data = [
        # Grains & Dal (9)
        ("બાસમતી ચોખા", "Basmati Rice", "Grains & Dal", "kg", 95, 76, 80.0, 15, "🍚"),
        ("કોલમ ચોખા", "Kolam Rice", "Grains & Dal", "kg", 62, 50, 100.0, 20, "🍚"),
        ("લોકવન ઘઉં", "Lokwan Wheat", "Grains & Dal", "kg", 38, 30, 120.0, 25, "🌾"),
        ("તુવેર દાળ", "Toor Dal", "Grains & Dal", "kg", 150, 126, 45.0, 10, "🥣"),
        ("મગ દાળ", "Moong Dal", "Grains & Dal", "kg", 125, 102, 35.0, 8, "🟡"),
        ("ચણા દાળ", "Chana Dal", "Grains & Dal", "kg", 90, 74, 40.0, 10, "🫘"),
        ("ચણાનો લોટ / બેસન", "Besan Flour", "Grains & Dal", "kg", 92, 74, 30.0, 6, "🥖"),
        ("પૌઆ", "Thick Poha", "Grains & Dal", "kg", 56, 44, 25.0, 5, "🥣"),
        ("રવો / સોજી", "Suji / Rava", "Grains & Dal", "kg", 54, 42, 22.0, 5, "🌾"),

        # Oil & Ghee (3)
        ("સીંગતેલ", "Groundnut Oil", "Oil & Ghee", "litre", 185, 158, 50.0, 10, "🫗"),
        ("કપાસિયા તેલ", "Cottonseed Oil", "Oil & Ghee", "litre", 145, 124, 45.0, 10, "🫗"),
        ("અમૂલ શુદ્ધ ઘી", "Amul Pure Ghee", "Oil & Ghee", "litre", 640, 565, 18.0, 4, "🧈"),

        # Spices & Staples (8)
        ("ખાંડ", "White Sugar", "Spices & Staples", "kg", 46, 39, 60.0, 12, "🧂"),
        ("દેશી ગોળ", "Desi Jaggery (Gol)", "Spices & Staples", "kg", 64, 50, 30.0, 8, "🟫"),
        ("મીઠું", "Tata Iodized Salt", "Spices & Staples", "packet", 28, 22, 45.0, 10, "🧂"),
        ("હળદર પાવડર", "Turmeric Powder", "Spices & Staples", "kg", 220, 175, 14.0, 4, "🧡"),
        ("લાલ મરચું પાવડર", "Red Chilli Powder", "Spices & Staples", "kg", 310, 250, 16.0, 4, "🌶️"),
        ("ધાણાજીરું પાવડર", "Dhana Jeera Powder", "Spices & Staples", "kg", 240, 190, 12.0, 3, "🌿"),
        ("જીરું", "Cumin Seeds (Jeera)", "Spices & Staples", "kg", 420, 345, 10.0, 3, "🌱"),
        ("રાઈ", "Mustard Seeds (Rai)", "Spices & Staples", "kg", 140, 112, 15.0, 4, "⚫"),

        # Dry Fruits (5)
        ("કાજુ", "Whole Cashews (Kaju)", "Dry Fruits", "kg", 880, 740, 12.0, 3, "🥜"),
        ("બદામ", "California Almonds (Badam)", "Dry Fruits", "kg", 760, 640, 14.0, 3, "🌰"),
        ("દ્રાક્ષ / કિસમિસ", "Golden Raisins (Kismis)", "Dry Fruits", "kg", 360, 290, 10.0, 2, "🍇"),
        ("પિસ્તા", "Salted Pista", "Dry Fruits", "kg", 1180, 990, 6.0, 2, "🟢"),
        ("અખરોટ", "Walnut Kernels (Akhrot)", "Dry Fruits", "kg", 1250, 1040, 5.0, 2, "🧠"),

        # Sweets & Snacks (5)
        ("કાજુ કતરી", "Kaju Katli", "Sweets & Snacks", "kg", 960, 780, 8.0, 2, "🍬"),
        ("મોતીચૂર લાડુ", "Motichoor Ladoo", "Sweets & Snacks", "kg", 420, 330, 10.0, 3, "🟠"),
        ("સોનપાપડી", "Haldiram Soan Papdi (500g)", "Sweets & Snacks", "packet", 145, 118, 24.0, 5, "🍮"),
        ("ગુલાબ જાંબુ મિક્સ", "Gits Gulab Jamun Mix", "Sweets & Snacks", "packet", 130, 104, 20.0, 5, "🍯"),
        ("ડેરી મિલ્ક ચોકલેટ", "Cadbury Dairy Milk", "Sweets & Snacks", "piece", 20, 16, 60.0, 12, "🍫"),

        # Dairy, Tea & Daily Needs (6)
        ("અમૂલ ગોલ્ડ દૂધ", "Amul Gold Milk", "Dairy & Daily", "litre", 66, 61, 30.0, 8, "🥛"),
        ("અમૂલ બટર", "Amul Butter (100g)", "Dairy & Daily", "packet", 60, 52, 25.0, 6, "🧈"),
        ("ચાની પત્તી", "Wagh Bakri Assam Tea", "Dairy & Daily", "kg", 380, 310, 20.0, 5, "🍵"),
        ("પારલે-જી બિસ્કિટ", "Parle-G Family Pack", "Dairy & Daily", "packet", 30, 24, 50.0, 12, "🍪"),
        ("લાઈફબોય સાબુ", "Lifebuoy Bath Soap", "Dairy & Daily", "piece", 36, 29, 40.0, 10, "🧼"),
        ("કોલગેટ ટૂથપેસ્ટ", "Colgate Strong Teeth", "Dairy & Daily", "piece", 95, 78, 25.0, 6, "🪥"),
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

    db.commit()
