from datetime import datetime
import math
import re
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field, field_validator
from .security import validate_apk_download_url

PHONE_RE = re.compile(r"^[0-9+\-\s()]{8,24}$")
UPI_RE = re.compile(r"^[a-zA-Z0-9._\-]{2,64}@[a-zA-Z0-9.\-]{2,32}$")
SAFE_HTTP_OR_DATA_IMG = re.compile(
    r"^(https://[^\s\"'<>]{3,2000}|http://(localhost|127\.0\.0\.1)[:/][^\s\"'<>]{1,500}|data:image/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+)$",
    re.IGNORECASE,
)
DANGEROUS_SVG_PATTERNS = re.compile(r"(<script|javascript:|vbscript:|onload=|onerror=|onclick=|onfocus=|onbegin=)", re.IGNORECASE)


def _ensure_finite(value: Optional[float], max_val: float = 10_000_000.0) -> Optional[float]:
    if value is None:
        return None
    if not math.isfinite(value) or value > max_val:
        raise ValueError(f"Numeric value must be finite and <= {max_val}")
    return value


def _ensure_safe_image(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    clean = value.strip()
    if not clean:
        return None
    if len(clean) > 150_000:
        raise ValueError("Image payload too large (max 150 KB)")
    if not SAFE_HTTP_OR_DATA_IMG.match(clean):
        raise ValueError("Invalid avatar/photo URL or image data URI")
    if DANGEROUS_SVG_PATTERNS.search(clean):
        raise ValueError("Unsafe script/event content inside image URL")
    return clean


HEX_COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
BILL_PREFIX_RE = re.compile(r"^[A-Za-z0-9\-]{1,12}$")


class ShopProfileOut(BaseModel):
    id: int
    shop_name_gu: str
    shop_name_en: str
    owner_name: str
    phone: str
    address: str
    upi_id: str
    monthly_fixed_expense: float
    logo_url: Optional[str] = None
    tagline: Optional[str] = None
    gst_number: Optional[str] = None
    bill_prefix: Optional[str] = "BILL"
    bill_theme_color: Optional[str] = "#1E3940"
    bill_footer_note: Optional[str] = None
    bill_terms: Optional[str] = None
    signature_label: Optional[str] = None
    show_watermark: bool = True
    show_powered_by: bool = False

    model_config = {"from_attributes": True}


class ShopProfileUpdate(BaseModel):
    shop_name_gu: str = Field(min_length=1, max_length=120)
    shop_name_en: str = Field(min_length=1, max_length=120)
    owner_name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=8, max_length=24)
    address: str = Field(min_length=2, max_length=255)
    upi_id: str = Field(min_length=5, max_length=100)
    monthly_fixed_expense: float = Field(ge=0, le=10_000_000)
    logo_url: Optional[str] = None
    tagline: Optional[str] = Field(default=None, max_length=160)
    gst_number: Optional[str] = Field(default=None, max_length=32)
    bill_prefix: Optional[str] = Field(default="BILL", max_length=16)
    bill_theme_color: Optional[str] = Field(default="#1E3940", max_length=16)
    bill_footer_note: Optional[str] = Field(default=None, max_length=300)
    bill_terms: Optional[str] = Field(default=None, max_length=300)
    signature_label: Optional[str] = Field(default=None, max_length=120)
    show_watermark: Optional[bool] = True
    show_powered_by: Optional[bool] = False

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        clean = v.strip()
        if not PHONE_RE.match(clean):
            raise ValueError("Invalid shop phone format")
        return clean

    @field_validator("upi_id")
    @classmethod
    def check_upi(cls, v: str) -> str:
        clean = v.strip()
        if not UPI_RE.match(clean):
            raise ValueError("Invalid UPI ID format (expected handle@bank)")
        return clean

    @field_validator("monthly_fixed_expense")
    @classmethod
    def check_finite_exp(cls, v: float) -> float:
        return _ensure_finite(v)

    @field_validator("logo_url")
    @classmethod
    def check_logo(cls, v: Optional[str]) -> Optional[str]:
        return _ensure_safe_image(v)

    @field_validator("bill_theme_color")
    @classmethod
    def check_theme_color(cls, v: Optional[str]) -> str:
        clean = (v or "#1E3940").strip()
        if not HEX_COLOR_RE.match(clean):
            return "#1E3940"
        return clean

    @field_validator("bill_prefix")
    @classmethod
    def check_bill_prefix(cls, v: Optional[str]) -> str:
        clean = (v or "BILL").strip().upper()
        if not clean:
            return "BILL"
        if not BILL_PREFIX_RE.match(clean):
            raise ValueError("Bill prefix can only use letters, numbers, or - (max 12 chars)")
        return clean


def _normalize_barcode(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    clean = value.strip()
    if not clean:
        return None
    if len(clean) > 64:
        raise ValueError("Barcode must be 64 characters or fewer")
    if not re.match(r"^[A-Za-z0-9\-_./]+$", clean):
        raise ValueError("Barcode can only contain letters, numbers, -, _, ., /")
    return clean


class ProductCreate(BaseModel):
    barcode: Optional[str] = Field(default=None, max_length=64)
    name_gu: str = Field(min_length=1, max_length=160)
    name_en: str = Field(min_length=1, max_length=160)
    category: str = Field(min_length=1, max_length=80)
    base_unit: str = Field(pattern="^(kg|litre|piece|packet)$")
    selling_price: float = Field(gt=0, le=1_000_000)
    purchase_price: float = Field(ge=0, le=1_000_000)
    stock_qty: float = Field(ge=0, le=100_000)
    min_stock_alert: float = Field(ge=0, le=100_000, default=5)
    emoji: str = Field(default="🛒", max_length=16)
    image_url: Optional[str] = None

    @field_validator("barcode")
    @classmethod
    def check_barcode(cls, v: Optional[str]) -> Optional[str]:
        return _normalize_barcode(v)

    @field_validator("image_url")
    @classmethod
    def check_image_url(cls, v: Optional[str]) -> Optional[str]:
        return _ensure_safe_image(v)

    @field_validator("selling_price", "purchase_price", "stock_qty", "min_stock_alert")
    @classmethod
    def check_finite(cls, v: float) -> float:
        return _ensure_finite(v, 1_000_000.0)


class ProductUpdate(BaseModel):
    barcode: Optional[str] = Field(default=None, max_length=64)
    name_gu: Optional[str] = Field(default=None, min_length=1, max_length=160)
    name_en: Optional[str] = Field(default=None, min_length=1, max_length=160)
    category: Optional[str] = Field(default=None, min_length=1, max_length=80)
    selling_price: Optional[float] = Field(default=None, gt=0, le=1_000_000)
    purchase_price: Optional[float] = Field(default=None, ge=0, le=1_000_000)
    min_stock_alert: Optional[float] = Field(default=None, ge=0, le=100_000)
    emoji: Optional[str] = Field(default=None, max_length=16)
    image_url: Optional[str] = None

    @field_validator("barcode")
    @classmethod
    def check_barcode(cls, v: Optional[str]) -> Optional[str]:
        return _normalize_barcode(v)

    @field_validator("image_url")
    @classmethod
    def check_image_url(cls, v: Optional[str]) -> Optional[str]:
        return _ensure_safe_image(v)

    @field_validator("selling_price", "purchase_price", "min_stock_alert")
    @classmethod
    def check_finite(cls, v: Optional[float]) -> Optional[float]:
        return _ensure_finite(v, 1_000_000.0)


class StockInRequest(BaseModel):
    qty: float = Field(gt=0, le=100_000)
    unit: str = Field(min_length=1, max_length=16)
    price_mode: str = Field(default="same", pattern="^(same|new_batch)$")
    purchase_price: Optional[float] = Field(default=None, ge=0, le=1_000_000)
    selling_price: Optional[float] = Field(default=None, gt=0, le=1_000_000)
    expiry_date: Optional[str] = Field(default=None, max_length=16)
    batch_label: Optional[str] = Field(default=None, max_length=64)
    note: Optional[str] = Field(default="New stock arrival", max_length=255)

    @field_validator("qty", "purchase_price", "selling_price")
    @classmethod
    def check_finite(cls, v: Optional[float]) -> Optional[float]:
        return _ensure_finite(v, 1_000_000.0)


class ProductBatchOut(BaseModel):
    id: int
    product_id: int
    batch_label: Optional[str] = None
    selling_price: float
    purchase_price: float
    stock_qty: float
    expiry_date: Optional[str] = None
    created_at: Optional[datetime] = None

    model_config = {"from_attributes": True}


class ProductOut(BaseModel):
    id: int
    barcode: Optional[str] = None
    name_gu: str
    name_en: str
    category: str
    base_unit: str
    selling_price: float
    purchase_price: float
    stock_qty: float
    min_stock_alert: float
    emoji: str
    image_url: Optional[str] = None
    batches: List[ProductBatchOut] = []

    model_config = {"from_attributes": True}


class CustomerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=8, max_length=24)
    customer_type: str = Field(default="new", pattern="^(old|regular|new)$")
    avatar_url: Optional[str] = None

    @field_validator("phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        clean = v.strip()
        if not PHONE_RE.match(clean):
            raise ValueError("Invalid mobile number format")
        return clean

    @field_validator("avatar_url")
    @classmethod
    def check_avatar(cls, v: Optional[str]) -> Optional[str]:
        return _ensure_safe_image(v)


class CustomerOut(BaseModel):
    id: int
    name: str
    phone: str
    customer_type: str
    avatar_url: Optional[str] = None
    udhar_balance: float
    total_spent: float
    visit_count: int
    created_at: datetime

    model_config = {"from_attributes": True}


class UdharPaymentRequest(BaseModel):
    amount: float = Field(gt=0, le=10_000_000)
    note: Optional[str] = Field(default="Cash/UPI Udhar Payment Received", max_length=255)

    @field_validator("amount")
    @classmethod
    def check_finite(cls, v: float) -> float:
        return _ensure_finite(v)


class SaleItemInput(BaseModel):
    product_id: int = Field(ge=1)
    batch_id: Optional[int] = Field(default=None, ge=1)
    qty_input: float = Field(gt=0, le=100_000)
    unit_input: str = Field(min_length=1, max_length=16)

    @field_validator("qty_input")
    @classmethod
    def check_finite(cls, v: float) -> float:
        return _ensure_finite(v, 100_000.0)


class SaleCreate(BaseModel):
    customer_id: Optional[int] = Field(default=None, ge=1)
    customer_name: Optional[str] = Field(default=None, max_length=120)
    customer_phone: Optional[str] = Field(default=None, max_length=24)
    payment_method: str = Field(pattern="^(cash|upi|card|udhar)$")
    payment_details: Optional[Dict[str, Any]] = None
    items: List[SaleItemInput] = Field(min_length=1, max_length=100)

    @field_validator("customer_phone")
    @classmethod
    def check_phone(cls, v: Optional[str]) -> Optional[str]:
        if v is None or not v.strip():
            return None
        clean = v.strip()
        if not PHONE_RE.match(clean):
            raise ValueError("Invalid customer phone format")
        return clean

    @field_validator("payment_details")
    @classmethod
    def check_payment_details_size(cls, v: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        if v is not None and len(str(v)) > 4096:
            raise ValueError("payment_details too large")
        return v


class OrderCreate(BaseModel):
    customer_id: Optional[int] = Field(default=None, ge=1)
    customer_name: str = Field(min_length=1, max_length=120)
    customer_phone: str = Field(min_length=8, max_length=24)
    customer_photo: Optional[str] = None
    pickup_note: Optional[str] = Field(default="Self Pickup", max_length=255)
    items: List[SaleItemInput] = Field(min_length=1, max_length=100)

    @field_validator("customer_phone")
    @classmethod
    def check_phone(cls, v: str) -> str:
        clean = v.strip()
        if not PHONE_RE.match(clean):
            raise ValueError("Invalid mobile number format")
        return clean

    @field_validator("customer_photo")
    @classmethod
    def check_photo(cls, v: Optional[str]) -> Optional[str]:
        return _ensure_safe_image(v)


class OrderStatusUpdate(BaseModel):
    status: str = Field(pattern="^(new|accepted|packing|ready|completed|cancelled)$")


class OrderCompleteItemOverride(BaseModel):
    product_id: int = Field(ge=1)
    batch_id: Optional[int] = Field(default=None, ge=1)
    qty_input: float = Field(gt=0, le=100_000)
    unit_input: str = Field(min_length=1, max_length=16)

    @field_validator("qty_input")
    @classmethod
    def check_finite(cls, v: float) -> float:
        return _ensure_finite(v, 100_000.0)


class OrderCompletePaymentRequest(BaseModel):
    payment_method: str = Field(pattern="^(cash|upi|card|udhar)$")
    payment_details: Optional[Dict[str, Any]] = None
    items_override: Optional[List[OrderCompleteItemOverride]] = Field(default=None, min_length=1, max_length=100)

    @field_validator("payment_details")
    @classmethod
    def check_payment_details_size(cls, v: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        if v is not None and len(str(v)) > 4096:
            raise ValueError("payment_details too large")
        return v


class ExpenseCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    category: str = Field(default="Other", max_length=64)
    amount: float = Field(gt=0, le=10_000_000)
    note: Optional[str] = Field(default=None, max_length=255)

    @field_validator("amount")
    @classmethod
    def check_finite(cls, v: float) -> float:
        return _ensure_finite(v)


class ExpenseOut(BaseModel):
    id: int
    title: str
    category: str
    amount: float
    note: Optional[str] = None
    created_at: datetime
    deleted_at: Optional[datetime] = None
    deleted_by: Optional[str] = None

    model_config = {"from_attributes": True}


class ResetDemoRequest(BaseModel):
    current_password: Optional[str] = Field(default=None, max_length=128)


class AppVersionOut(BaseModel):
    latest_version_code: int
    min_supported_version_code: int
    latest_version_name: str
    force_update: bool
    download_url: str
    release_notes: str


class AppVersionUpdate(BaseModel):
    latest_version_code: int = Field(ge=1, le=999999)
    min_supported_version_code: int = Field(ge=1, le=999999)
    latest_version_name: str = Field(min_length=1, max_length=32)
    force_update: bool = True
    download_url: str = Field(min_length=10, max_length=500)
    release_notes: str = Field(min_length=1, max_length=500)

    @field_validator("download_url")
    @classmethod
    def check_url(cls, v: str) -> str:
        return validate_apk_download_url(v)
