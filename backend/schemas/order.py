"""Checkout and order schemas."""
from __future__ import annotations

import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from models import OrderStatus
from utils.validators import normalize_email


class CheckoutQuoteRequest(BaseModel):
    coupon_code: str | None = Field(default=None, max_length=50)

    @field_validator("coupon_code")
    @classmethod
    def clean_coupon(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip().upper()
        return value or None


class CheckoutSummary(BaseModel):
    item_count: int
    subtotal: float
    savings: float
    coupon_code: str | None = None
    coupon_discount: float = 0.0
    coupon_message: str | None = None
    delivery_fee: float
    total: float
    free_delivery_threshold: float


class OrderCreate(BaseModel):
    customer_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str = Field(min_length=7, max_length=20)
    address: str = Field(min_length=5, max_length=255)
    city: str = Field(min_length=2, max_length=100)
    state: str = Field(min_length=2, max_length=100)
    postal_code: str = Field(min_length=3, max_length=12)
    country: str = Field(min_length=2, max_length=100)
    notes: str | None = Field(default=None, max_length=500)
    payment_method: Literal["cod", "online"] = "cod"
    coupon_code: str | None = Field(default=None, max_length=50)

    @field_validator("customer_name", "address", "city", "state", "country")
    @classmethod
    def clean_text(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("This field is too short.")
        return value

    @field_validator("email")
    @classmethod
    def email_lower(cls, value: str) -> str:
        return normalize_email(value)

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, value: str) -> str:
        value = value.strip()
        if not re.fullmatch(r"[0-9+\-() ]{7,20}", value) or sum(ch.isdigit() for ch in value) < 7:
            raise ValueError("Enter a valid phone number (7-15 digits).")
        return value

    @field_validator("postal_code")
    @classmethod
    def clean_postal(cls, value: str) -> str:
        value = value.strip().upper()
        if not re.fullmatch(r"[A-Z0-9][A-Z0-9 \-]{2,11}", value):
            raise ValueError("Enter a valid postal code.")
        return value

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("coupon_code")
    @classmethod
    def clean_coupon(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip().upper()
        return value or None


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int | None = None
    product_name: str
    product_image: str
    unit_price: float
    quantity: int
    line_total: float


class OrderEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    status: OrderStatus
    note: str | None = None
    created_at: datetime


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    order_number: str
    user_id: int
    status: OrderStatus
    payment_method: str
    payment_status: str
    subtotal: float
    discount: float
    coupon_code: str | None = None
    delivery_fee: float
    total: float
    customer_name: str
    email: str
    phone: str
    address: str
    city: str
    state: str
    postal_code: str
    country: str
    notes: str | None = None
    confirmed_at: datetime | None = None
    processing_at: datetime | None = None
    shipped_at: datetime | None = None
    delivered_at: datetime | None = None
    cancelled_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    items: list[OrderItemOut] = Field(default_factory=list)
    events: list[OrderEventOut] = Field(default_factory=list)


class OrderListOut(BaseModel):
    items: list[OrderOut]
    total: int
    page: int
    page_size: int
    pages: int


class CancelOrderRequest(BaseModel):
    reason: str | None = Field(default=None, max_length=300)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None


class OrderStatusUpdate(BaseModel):
    status: OrderStatus
    note: str | None = Field(default=None, max_length=300)

    @field_validator("note")
    @classmethod
    def clean_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None


class PaymentInitResponse(BaseModel):
    order: OrderOut
    checkout_url: str | None = None


class PaymentVerifyResponse(BaseModel):
    order: OrderOut
    paid: bool
    message: str
