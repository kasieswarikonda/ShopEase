"""Checkout quote, coupon application, order placement and payment verification."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from database import get_db
from models import User
from schemas.order import (
    CheckoutQuoteRequest,
    CheckoutSummary,
    OrderCreate,
    OrderOut,
    PaymentInitResponse,
    PaymentVerifyResponse,
)
from services import order_service
from utils.deps import get_current_user

router = APIRouter(prefix="/checkout", tags=["Checkout"])


@router.get("/summary", response_model=CheckoutSummary)
def get_checkout_summary(
    coupon_code: str | None = Query(default=None, max_length=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Calculate the checkout summary from the server-side cart."""
    code = coupon_code.strip().upper() if coupon_code else None
    return order_service.quote_cart(db, current_user.id, code or None)


@router.post("/apply-coupon", response_model=CheckoutSummary)
def apply_coupon(
    payload: CheckoutQuoteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Validate and apply a coupon code to the current cart."""
    if not payload.coupon_code:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Enter a coupon code.")
    return order_service.quote_cart(db, current_user.id, payload.coupon_code)


@router.post("/place-order", response_model=PaymentInitResponse, status_code=status.HTTP_201_CREATED)
def place_order(
    payload: OrderCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Place an order. Totals, discounts and stock are verified again on the backend."""
    order, checkout_url = order_service.place_order(db, current_user, payload)
    return PaymentInitResponse(order=OrderOut.model_validate(order), checkout_url=checkout_url)


@router.post("/verify-payment", response_model=PaymentVerifyResponse)
def verify_payment(
    session_id: str = Query(min_length=5, max_length=255),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Verify a Stripe Checkout Session after the customer returns from Stripe."""
    order, paid = order_service.verify_online_payment(db, current_user, session_id)
    return PaymentVerifyResponse(
        order=OrderOut.model_validate(order),
        paid=paid,
        message="Payment confirmed. Your order is paid." if paid else "Payment is not complete yet.",
    )
