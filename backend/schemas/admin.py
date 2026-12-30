"""Admin, coupon, notification and analytics schemas."""
from __future__ import annotations

import re
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from models import DiscountType
from schemas.auth import UserOut
from schemas.order import OrderOut
from schemas.product import ProductOut
from utils.validators import normalize_email, utcnow


def _naive_utc(value: datetime | None) -> datetime | None:
    """Convert an aware datetime to naive UTC so SQLite and PostgreSQL behave the same."""
    if value is None:
        return None
    if value.tzinfo is not None:
        from datetime import timezone

        return value.astimezone(timezone.utc).replace(tzinfo=None)
    return value


# ---------------------------------------------------------------------------
# Customers
# ---------------------------------------------------------------------------
class CustomerOut(UserOut):
    order_count: int = 0
    total_spent: float = 0.0
    last_order_at: datetime | None = None


class CustomerDetail(CustomerOut):
    orders: list[OrderOut] = Field(default_factory=list)


class CustomerListOut(BaseModel):
    items: list[CustomerOut]
    total: int
    page: int
    page_size: int
    pages: int


class CustomerStatusUpdate(BaseModel):
    is_active: bool


# ---------------------------------------------------------------------------
# Dashboard and analytics
# ---------------------------------------------------------------------------
class DashboardOut(BaseModel):
    total_customers: int
    total_products: int
    total_categories: int
    total_orders: int
    pending_orders: int
    completed_orders: int
    cancelled_orders: int
    total_revenue: float
    low_stock_count: int
    out_of_stock_count: int
    low_stock_products: list[ProductOut]
    recent_orders: list[OrderOut]
    online_payments_enabled: bool


class DailySalesPoint(BaseModel):
    date: str
    orders: int
    revenue: float


class MonthlySalesPoint(BaseModel):
    month: str
    orders: int
    revenue: float


class CategorySalesPoint(BaseModel):
    category_id: int | None = None
    category: str
    units_sold: int
    revenue: float


class BestSellerOut(BaseModel):
    product_id: int | None = None
    name: str
    image_url: str
    units_sold: int
    revenue: float


class CustomerStatsOut(BaseModel):
    total_customers: int
    new_this_month: int
    customers_with_orders: int
    repeat_customers: int
    average_order_value: float
    total_orders: int
    total_revenue: float


class AnalyticsOut(BaseModel):
    daily_sales: list[DailySalesPoint]
    monthly_sales: list[MonthlySalesPoint]
    best_sellers: list[BestSellerOut]
    category_sales: list[CategorySalesPoint]
    customer_stats: CustomerStatsOut
    generated_at: datetime


class InventoryListOut(BaseModel):
    items: list[ProductOut]
    total: int
    page: int
    page_size: int
    pages: int
    low_stock_count: int
    out_of_stock_count: int
    total_products: int
    low_stock_threshold: int


# ---------------------------------------------------------------------------
# Coupons
# ---------------------------------------------------------------------------
def _clean_coupon_code(value: str) -> str:
    value = value.strip().upper()
    if not re.fullmatch(r"[A-Z0-9_-]{3,30}", value):
        raise ValueError("Coupon code must be 3-30 characters using letters, numbers, hyphens or underscores.")
    return value


class CouponCreate(BaseModel):
    code: str = Field(min_length=3, max_length=30)
    description: str | None = Field(default=None, max_length=255)
    discount_type: DiscountType
    discount_value: float = Field(gt=0, le=1_000_000)
    min_order_amount: float = Field(default=0, ge=0, le=1_000_000)
    max_discount: float | None = Field(default=None, gt=0, le=1_000_000)
    expires_at: datetime
    is_active: bool = True
    usage_limit: int | None = Field(default=None, gt=0, le=1_000_000)

    @field_validator("code")
    @classmethod
    def clean_code(cls, value: str) -> str:
        return _clean_coupon_code(value)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("expires_at")
    @classmethod
    def normalize_expiry(cls, value: datetime) -> datetime:
        return _naive_utc(value)  # type: ignore[return-value]

    @model_validator(mode="after")
    def validate_rules(self):
        if self.discount_type == DiscountType.PERCENTAGE and self.discount_value > 100:
            raise ValueError("Percentage discount cannot be more than 100.")
        if self.max_discount is not None and self.discount_type == DiscountType.FIXED:
            raise ValueError("Maximum discount applies only to percentage coupons.")
        if self.expires_at <= utcnow():
            raise ValueError("Expiry date must be in the future.")
        return self


class CouponUpdate(BaseModel):
    code: str | None = Field(default=None, min_length=3, max_length=30)
    description: str | None = Field(default=None, max_length=255)
    discount_type: DiscountType | None = None
    discount_value: float | None = Field(default=None, gt=0, le=1_000_000)
    min_order_amount: float | None = Field(default=None, ge=0, le=1_000_000)
    max_discount: float | None = Field(default=None, gt=0, le=1_000_000)
    expires_at: datetime | None = None
    is_active: bool | None = None
    usage_limit: int | None = Field(default=None, gt=0, le=1_000_000)

    @field_validator("code")
    @classmethod
    def clean_code(cls, value: str | None) -> str | None:
        return None if value is None else _clean_coupon_code(value)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("expires_at")
    @classmethod
    def normalize_expiry(cls, value: datetime | None) -> datetime | None:
        return _naive_utc(value)


class CouponOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    description: str | None = None
    discount_type: DiscountType
    discount_value: float
    min_order_amount: float
    max_discount: float | None = None
    expires_at: datetime
    is_active: bool
    usage_limit: int | None = None
    used_count: int
    is_expired: bool
    is_usable: bool
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Notifications and newsletter
# ---------------------------------------------------------------------------
class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    message: str
    type: str
    link: str | None = None
    is_read: bool
    created_at: datetime


class NotificationListOut(BaseModel):
    items: list[NotificationOut]
    unread_count: int


class NewsletterSubscribeRequest(BaseModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def email_lower(cls, value: str) -> str:
        return normalize_email(value)
