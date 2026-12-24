from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    JSON,
)
from sqlalchemy.orm import relationship
from .database import Base


def utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


class ShopProfile(Base):
    __tablename__ = "shop_profiles"

    id = Column(Integer, primary_key=True, index=True)
    shop_name_gu = Column(String(160), nullable=False)
    shop_name_en = Column(String(160), nullable=False)
    owner_name = Column(String(120), nullable=False)
    phone = Column(String(32), nullable=False)
    address = Column(String(300), nullable=False)
    upi_id = Column(String(120), nullable=False)
    monthly_fixed_expense = Column(Numeric(12, 2), nullable=False, default=12000)
    logo_url = Column(Text, nullable=True)
    tagline = Column(String(160), nullable=True)
    gst_number = Column(String(32), nullable=True)
    bill_prefix = Column(String(16), nullable=True, default="BILL")
    bill_theme_color = Column(String(16), nullable=True, default="#1E3940")
    bill_footer_note = Column(String(300), nullable=True)
    bill_terms = Column(String(300), nullable=True)
    signature_label = Column(String(120), nullable=True)
    show_watermark = Column(Integer, nullable=False, default=1)
    show_powered_by = Column(Integer, nullable=False, default=0)
    owner_username = Column(String(64), nullable=True, default="admin")
    owner_pin_hash = Column(String(255), nullable=True)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)


class AuthSession(Base):
    __tablename__ = "auth_sessions"

    token_hash = Column(String(128), primary_key=True, index=True)
    username = Column(String(64), nullable=False)
    created_at = Column(DateTime, default=utcnow)
    expires_at = Column(DateTime, nullable=False, index=True)
    abs_expires_at = Column(DateTime, nullable=True, index=True)


class RateLimitCounter(Base):
    __tablename__ = "rate_limit_counters"

    key = Column(String(160), primary_key=True, index=True)
    fail_count = Column(Integer, nullable=False, default=0)
    locked_until = Column(DateTime, nullable=True, index=True)
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)


class Product(Base):
    __tablename__ = "products"

    id = Column(Integer, primary_key=True, index=True)
    barcode = Column(String(64), nullable=True, unique=True, index=True)
    name_gu = Column(String(160), nullable=False)
    name_en = Column(String(160), nullable=False)
    category = Column(String(80), nullable=False, index=True)
    base_unit = Column(String(24), nullable=False)  # kg, litre, piece, packet
    selling_price = Column(Numeric(12, 2), nullable=False)
    purchase_price = Column(Numeric(12, 2), nullable=False)
    stock_qty = Column(Numeric(12, 3), nullable=False, default=0)
    min_stock_alert = Column(Numeric(12, 3), nullable=False, default=5)
    emoji = Column(String(16), nullable=False, default="🛒")
    image_url = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utcnow)

    movements = relationship("StockMovement", back_populates="product", cascade="all, delete-orphan")
    batches = relationship(
        "ProductBatch",
        back_populates="product",
        cascade="all, delete-orphan",
        order_by="ProductBatch.id.asc()",
    )


class ProductBatch(Base):
    __tablename__ = "product_batches"

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    batch_label = Column(String(64), nullable=True)
    selling_price = Column(Numeric(12, 2), nullable=False)
    purchase_price = Column(Numeric(12, 2), nullable=False, default=0)
    stock_qty = Column(Numeric(12, 3), nullable=False, default=0)
    expiry_date = Column(String(16), nullable=True)  # Optional YYYY-MM-DD
    created_at = Column(DateTime, default=utcnow, index=True)

    product = relationship("Product", back_populates="batches")


class StockMovement(Base):
    __tablename__ = "stock_movements"

    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    movement_type = Column(String(32), nullable=False)  # stock_in, sale_out, order_out, order_restore
    qty_delta = Column(Numeric(12, 3), nullable=False)
    unit_cost = Column(Numeric(12, 2), nullable=True)
    note = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=utcnow)

    product = relationship("Product", back_populates="movements")


class Customer(Base):
    __tablename__ = "customers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    phone = Column(String(32), nullable=False, unique=True, index=True)
    customer_type = Column(String(24), nullable=False, default="new")  # old, regular, new
    avatar_url = Column(Text, nullable=True)
    udhar_balance = Column(Numeric(12, 2), nullable=False, default=0)
    total_spent = Column(Numeric(12, 2), nullable=False, default=0)
    visit_count = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime, default=utcnow)

    udhar_transactions = relationship("UdharTransaction", back_populates="customer", cascade="all, delete-orphan")


class Sale(Base):
    __tablename__ = "sales"

    id = Column(Integer, primary_key=True, index=True)
    bill_number = Column(String(40), nullable=False, unique=True, index=True)
    customer_id = Column(Integer, ForeignKey("customers.id", ondelete="SET NULL"), nullable=True, index=True)
    customer_name = Column(String(120), nullable=True)
    customer_phone = Column(String(32), nullable=True)
    total_amount = Column(Numeric(12, 2), nullable=False)
    cost_total = Column(Numeric(12, 2), nullable=False, default=0)
    payment_method = Column(String(24), nullable=False)  # cash, upi, card, udhar
    payment_details = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=utcnow, index=True)

    items = relationship("SaleItem", back_populates="sale", cascade="all, delete-orphan")


class SaleItem(Base):
    __tablename__ = "sale_items"

    id = Column(Integer, primary_key=True, index=True)
    sale_id = Column(Integer, ForeignKey("sales.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = Column(Integer, ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    batch_id = Column(Integer, ForeignKey("product_batches.id", ondelete="SET NULL"), nullable=True)
    product_name_gu = Column(String(160), nullable=False)
    product_name_en = Column(String(160), nullable=False)
    qty_input = Column(Numeric(12, 3), nullable=False)
    unit_input = Column(String(24), nullable=False)
    base_qty = Column(Numeric(12, 3), nullable=False)
    rate_per_base = Column(Numeric(12, 2), nullable=False)
    line_total = Column(Numeric(12, 2), nullable=False)
    line_cost = Column(Numeric(12, 2), nullable=False, default=0)

    sale = relationship("Sale", back_populates="items")


class UdharTransaction(Base):
    __tablename__ = "udhar_transactions"

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(Integer, ForeignKey("customers.id", ondelete="CASCADE"), nullable=False, index=True)
    sale_id = Column(Integer, ForeignKey("sales.id", ondelete="SET NULL"), nullable=True)
    tx_type = Column(String(24), nullable=False)  # debit (udhar taken), credit (paid back)
    amount = Column(Numeric(12, 2), nullable=False)
    note = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=utcnow)

    customer = relationship("Customer", back_populates="udhar_transactions")


class CustomerOrder(Base):
    __tablename__ = "customer_orders"

    id = Column(Integer, primary_key=True, index=True)
    order_number = Column(String(40), nullable=False, unique=True, index=True)
    customer_id = Column(Integer, ForeignKey("customers.id", ondelete="SET NULL"), nullable=True)
    customer_name = Column(String(120), nullable=False)
    customer_phone = Column(String(32), nullable=False)
    customer_photo = Column(Text, nullable=True)
    items = Column(JSON, nullable=False)  # list of {product_id, name_gu, name_en, qty_input, unit_input, base_qty, line_total}
    total_amount = Column(Numeric(12, 2), nullable=False)
    status = Column(String(32), nullable=False, default="new")  # new, accepted, packing, ready, completed, cancelled
    pickup_note = Column(String(255), nullable=True)
    stock_deducted = Column(Integer, nullable=False, default=0)  # 0 or 1
    created_at = Column(DateTime, default=utcnow, index=True)


class Expense(Base):
    __tablename__ = "shop_expenses"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(160), nullable=False)
    category = Column(String(64), nullable=False, default="Other")
    amount = Column(Numeric(12, 2), nullable=False)
    note = Column(String(255), nullable=True)
    created_at = Column(DateTime, default=utcnow, index=True)
    deleted_at = Column(DateTime, nullable=True, index=True)
    deleted_by = Column(String(64), nullable=True)


class AppVersionConfig(Base):
    __tablename__ = "app_version_config"

    id = Column(Integer, primary_key=True, index=True)
    latest_version_code = Column(Integer, nullable=False, default=2)
    min_supported_version_code = Column(Integer, nullable=False, default=2)
    latest_version_name = Column(String(32), nullable=False, default="2.0.0")
    force_update = Column(Integer, nullable=False, default=1)
    download_url = Column(String(500), nullable=False, default="https://dukan-os.pages.dev/DukaanOS.apk")
    release_notes = Column(
        String(500),
        nullable=False,
        default="Multi-item Voice Billing, Premium Logo, and In-App Auto Update",
    )
    updated_at = Column(DateTime, default=utcnow, onupdate=utcnow)
