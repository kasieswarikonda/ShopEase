"""Optional Stripe Checkout integration.

Online payment is active only when STRIPE_SECRET_KEY is configured. No fake
payment success is ever produced: an order becomes paid only after Stripe
confirms the Checkout Session as paid.
"""
from __future__ import annotations

from fastapi import HTTPException, status

from config import settings


def online_payments_enabled() -> bool:
    return settings.online_payments_enabled


def _client():
    if not settings.STRIPE_SECRET_KEY:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Online payment is not enabled. Choose Cash on Delivery.",
        )
    try:
        import stripe  # imported lazily so the app runs without online payments
    except ImportError as exc:  # pragma: no cover - depends on deployment
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Online payment is not available because the Stripe package is not installed.",
        ) from exc
    stripe.api_key = settings.STRIPE_SECRET_KEY
    return stripe


def create_checkout_session(order) -> tuple[str, str]:
    """Create a Stripe Checkout Session. Returns (checkout_url, session_id)."""
    stripe = _client()
    try:
        session = stripe.checkout.Session.create(
            mode="payment",
            customer_email=order.email,
            client_reference_id=str(order.id),
            metadata={"order_id": str(order.id), "order_number": order.order_number},
            line_items=[
                {
                    "price_data": {
                        "currency": "usd",
                        "product_data": {"name": f"ShopEase order {order.order_number}"},
                        "unit_amount": int(round(float(order.total) * 100)),
                    },
                    "quantity": 1,
                }
            ],
            success_url=f"{settings.FRONTEND_URL}/orders/{order.id}?session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{settings.FRONTEND_URL}/orders/{order.id}?payment=cancelled",
        )
    except Exception as exc:  # stripe.error.StripeError and network errors
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not start the online payment. Please try again or use Cash on Delivery.",
        ) from exc
    return session.url, session.id


def retrieve_session(session_id: str) -> dict:
    stripe = _client()
    try:
        session = stripe.checkout.Session.retrieve(session_id)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Could not verify this payment session with Stripe.",
        ) from exc
    # StripeObject supports attribute access; convert the fields we need to a plain dict.
    return {
        "id": session.get("id"),
        "payment_status": session.get("payment_status"),
        "payment_intent": session.get("payment_intent"),
        "metadata": dict(session.get("metadata") or {}),
        "amount_total": session.get("amount_total"),
        "currency": session.get("currency"),
    }


def refund_checkout_session(session_id: str) -> None:
    """Refund the paid payment intent behind a Checkout Session."""
    session = retrieve_session(session_id)
    payment_intent = session.get("payment_intent")
    if not payment_intent:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Stripe did not return a payment to refund. Cancel the order after checking Stripe.",
        )
    stripe = _client()
    try:
        stripe.Refund.create(payment_intent=payment_intent)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Stripe refund failed. The order was not cancelled. Check Stripe and try again.",
        ) from exc
