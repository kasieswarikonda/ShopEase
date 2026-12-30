"""Coupon validation and discount calculation."""
from __future__ import annotations

from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from models import Coupon, DiscountType
from utils.validators import money


def calculate_coupon_discount(coupon: Coupon, subtotal: Decimal) -> Decimal:
    """Return the discount amount for a coupon on a sale-price subtotal."""
    if coupon.discount_type == DiscountType.PERCENTAGE:
        discount = subtotal * Decimal(str(coupon.discount_value)) / Decimal("100")
        if coupon.max_discount is not None:
            discount = min(discount, Decimal(str(coupon.max_discount)))
    else:
        discount = Decimal(str(coupon.discount_value))
    discount = min(discount, subtotal)
    return max(money(discount), money(0))


def validate_coupon(db: Session, code: str, subtotal: Decimal) -> tuple[Coupon, Decimal]:
    """Find a coupon by code and validate it against a merchandise subtotal.

    Raises HTTPException(400) with a customer-friendly message on any problem.
    """
    normalized = (code or "").strip().upper()
    if not normalized:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Enter a coupon code.")

    coupon = db.scalars(select(Coupon).where(func.upper(Coupon.code) == normalized)).first()
    if coupon is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This coupon code is invalid.")

    if not coupon.is_active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This coupon is not active.")
    if coupon.is_expired:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This coupon has expired.")
    if coupon.usage_limit is not None and coupon.used_count >= coupon.usage_limit:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="This coupon has reached its usage limit."
        )
    minimum = money(coupon.min_order_amount)
    if subtotal < minimum:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"This coupon requires a minimum order of ${minimum:.2f}.",
        )

    discount = calculate_coupon_discount(coupon, subtotal)
    if discount <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="This coupon gives no discount on this order."
        )
    return coupon, discount
