"""Cart and wishlist schemas."""
from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from schemas.product import ProductOut


class CartItemAdd(BaseModel):
    product_id: int = Field(gt=0)
    quantity: int = Field(default=1, ge=1, le=99)


class CartItemUpdate(BaseModel):
    quantity: int = Field(ge=1, le=99)


class CartItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    quantity: int
    product: ProductOut
    unit_price: float
    line_total: float


class CartOut(BaseModel):
    items: list[CartItemOut]
    item_count: int
    subtotal: float
    savings: float
    delivery_fee: float
    total: float
    free_delivery_threshold: float


class WishlistItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product: ProductOut
    created_at: datetime


class WishlistOut(BaseModel):
    items: list[WishlistItemOut]
    count: int
