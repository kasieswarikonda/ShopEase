"""Catalogue schemas: categories, products and stock."""
from __future__ import annotations

import re
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


def _validate_image_url(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("Image URL is required.")
    if not (value.startswith("/static/") or value.startswith("http://") or value.startswith("https://")):
        raise ValueError("Image URL must start with /static/, http:// or https://.")
    if len(value) > 500:
        raise ValueError("Image URL is too long.")
    return value


class CategoryBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str
    description: str | None = None
    image_url: str | None = None
    product_count: int = 0
    created_at: datetime
    updated_at: datetime


class CategoryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=1000)
    image_url: str | None = Field(default=None, max_length=500)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Category name is too short.")
        return value

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @field_validator("image_url")
    @classmethod
    def check_image(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return _validate_image_url(value)


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=1000)
    image_url: str | None = Field(default=None, max_length=500)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Category name is too short.")
        return value

    @field_validator("image_url")
    @classmethod
    def check_image(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        return _validate_image_url(value)


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str
    image_url: str
    category_id: int
    category: CategoryBrief
    price: float
    discount_price: float | None = None
    final_price: float
    discount_percent: int
    stock: int
    in_stock: bool
    rating: float
    review_count: int
    is_featured: bool
    sales_count: int
    specifications: dict = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime


class ProductListOut(BaseModel):
    items: list[ProductOut]
    total: int
    page: int
    page_size: int
    pages: int


class ProductCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    description: str = Field(min_length=10, max_length=5000)
    image_url: str = Field(min_length=1, max_length=500)
    category_id: int = Field(gt=0)
    price: float = Field(gt=0, le=1_000_000)
    discount_price: float | None = Field(default=None, ge=0, le=1_000_000)
    stock: int = Field(default=0, ge=0, le=1_000_000)
    is_featured: bool = False
    specifications: dict[str, str] = Field(default_factory=dict)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Product name is too short.")
        return value

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 10:
            raise ValueError("Description must be at least 10 characters.")
        return value

    @field_validator("image_url")
    @classmethod
    def check_image(cls, value: str) -> str:
        return _validate_image_url(value)

    @field_validator("specifications")
    @classmethod
    def clean_specs(cls, value: dict[str, str]) -> dict[str, str]:
        cleaned: dict[str, str] = {}
        if len(value) > 30:
            raise ValueError("At most 30 specifications are allowed.")
        for key, item in value.items():
            k = str(key).strip()[:60]
            v = str(item).strip()[:300]
            if k and v:
                cleaned[k] = v
        return cleaned

    @model_validator(mode="after")
    def validate_prices(self):
        if self.discount_price is not None and self.discount_price >= self.price:
            raise ValueError("Discount price must be lower than the original price.")
        return self


class ProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, min_length=10, max_length=5000)
    image_url: str | None = Field(default=None, min_length=1, max_length=500)
    category_id: int | None = Field(default=None, gt=0)
    price: float | None = Field(default=None, gt=0, le=1_000_000)
    discount_price: float | None = Field(default=None, ge=0, le=1_000_000)
    stock: int | None = Field(default=None, ge=0, le=1_000_000)
    is_featured: bool | None = None
    specifications: dict[str, str] | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Product name is too short.")
        return value

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if len(value) < 10:
            raise ValueError("Description must be at least 10 characters.")
        return value

    @field_validator("image_url")
    @classmethod
    def check_image(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return _validate_image_url(value)

    @field_validator("specifications")
    @classmethod
    def clean_specs(cls, value: dict[str, str] | None) -> dict[str, str] | None:
        if value is None:
            return None
        cleaned: dict[str, str] = {}
        if len(value) > 30:
            raise ValueError("At most 30 specifications are allowed.")
        for key, item in value.items():
            k = str(key).strip()[:60]
            v = str(item).strip()[:300]
            if k and v:
                cleaned[k] = v
        return cleaned


class StockUpdate(BaseModel):
    stock: int = Field(ge=0, le=1_000_000)


class ImageUploadResponse(BaseModel):
    image_url: str


# Kept here for convenience so routers can import a single pattern.
SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
