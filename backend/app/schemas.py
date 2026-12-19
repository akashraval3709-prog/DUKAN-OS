from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class ShopProfileOut(BaseModel):
    id: int
    shop_name_gu: str
    shop_name_en: str
    owner_name: str
    phone: str
    address: str
    upi_id: str
    monthly_fixed_expense: float

    model_config = {"from_attributes": True}


class ShopProfileUpdate(BaseModel):
    shop_name_gu: str
    shop_name_en: str
    owner_name: str
    phone: str
    address: str
    upi_id: str
    monthly_fixed_expense: float = Field(ge=0)


class ProductCreate(BaseModel):
    name_gu: str = Field(min_length=1, max_length=160)
    name_en: str = Field(min_length=1, max_length=160)
    category: str = Field(min_length=1, max_length=80)
    base_unit: str = Field(pattern="^(kg|litre|piece|packet)$")
    selling_price: float = Field(gt=0)
    purchase_price: float = Field(ge=0)
    stock_qty: float = Field(ge=0)
    min_stock_alert: float = Field(ge=0, default=5)
    emoji: str = "🛒"


class ProductUpdate(BaseModel):
    name_gu: Optional[str] = None
    name_en: Optional[str] = None
    category: Optional[str] = None
    selling_price: Optional[float] = Field(default=None, gt=0)
    purchase_price: Optional[float] = Field(default=None, ge=0)
    min_stock_alert: Optional[float] = Field(default=None, ge=0)
    emoji: Optional[str] = None


class StockInRequest(BaseModel):
    qty: float = Field(gt=0)
    unit: str
    purchase_price: Optional[float] = Field(default=None, ge=0)
    note: Optional[str] = "New stock arrival"


class ProductOut(BaseModel):
    id: int
    name_gu: str
    name_en: str
    category: str
    base_unit: str
    selling_price: float
    purchase_price: float
    stock_qty: float
    min_stock_alert: float
    emoji: str

    model_config = {"from_attributes": True}


class CustomerCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=8, max_length=32)
    customer_type: str = Field(default="new", pattern="^(old|regular|new)$")
    avatar_url: Optional[str] = None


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
    amount: float = Field(gt=0)
    note: Optional[str] = "Cash/UPI Udhar Payment Received"


class SaleItemInput(BaseModel):
    product_id: int
    qty_input: float = Field(gt=0)
    unit_input: str


class SaleCreate(BaseModel):
    customer_id: Optional[int] = None
    customer_name: Optional[str] = None
    customer_phone: Optional[str] = None
    payment_method: str = Field(pattern="^(cash|upi|card|udhar)$")
    payment_details: Optional[Dict[str, Any]] = None
    items: List[SaleItemInput] = Field(min_length=1)


class OrderCreate(BaseModel):
    customer_id: Optional[int] = None
    customer_name: str = Field(min_length=1, max_length=120)
    customer_phone: str = Field(min_length=8, max_length=32)
    customer_photo: Optional[str] = None
    pickup_note: Optional[str] = "Self Pickup"
    items: List[SaleItemInput] = Field(min_length=1)


class OrderStatusUpdate(BaseModel):
    status: str = Field(pattern="^(new|accepted|packing|ready|completed|cancelled)$")


class OrderCompletePaymentRequest(BaseModel):
    payment_method: str = Field(pattern="^(cash|upi|card|udhar)$")
    payment_details: Optional[Dict[str, Any]] = None


class ExpenseCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    category: str = Field(default="Other", max_length=64)
    amount: float = Field(gt=0)
    note: Optional[str] = None


class ExpenseOut(BaseModel):
    id: int
    title: str
    category: str
    amount: float
    note: Optional[str] = None
    created_at: datetime

    model_config = {"from_attributes": True}


class AppVersionOut(BaseModel):
    latest_version_code: int
    min_supported_version_code: int
    latest_version_name: str
    force_update: bool
    download_url: str
    release_notes: str


class AppVersionUpdate(BaseModel):
    latest_version_code: int = Field(ge=1)
    min_supported_version_code: int = Field(ge=1)
    latest_version_name: str = Field(min_length=1, max_length=32)
    force_update: bool = True
    download_url: str = Field(min_length=5, max_length=500)
    release_notes: str = Field(min_length=1, max_length=500)
