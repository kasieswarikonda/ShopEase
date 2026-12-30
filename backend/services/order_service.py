"""Checkout quoting, order placement, payment verification and status changes."""
from __future__ import annotations

import secrets
from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from config import settings
from models import (
    ADMIN_TRANSITIONS,
    CUSTOMER_CANCELLABLE,
    CartItem,
    Coupon,
    Order,
    OrderEvent,
    OrderItem,
    OrderStatus,
    Product,
    User,
)
from schemas.order import CheckoutSummary, OrderCreate
from services import stripe_service
from services.cart_service import get_cart_items
from services.coupon_service import validate_coupon
from services.notification_service import create_notification, notify_stock_level
from utils.validators import money, utcnow

DEFAULT_EVENT_NOTES = {
    OrderStatus.PENDING: "Order placed.",
    OrderStatus.CONFIRMED: "Order confirmed by the store.",
    OrderStatus.PROCESSING: "Your items are being prepared for dispatch.",
    OrderStatus.SHIPPED: "Your order has been handed to the delivery partner.",
    OrderStatus.DELIVERED: "Order delivered successfully.",
    OrderStatus.CANCELLED: "Order cancelled.",
}


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------
def _validate_stock(lines: list[tuple[Product, int]]) -> None:
    for product, quantity in lines:
        if product.stock <= 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"'{product.name}' is out of stock. Remove it from your cart to continue.",
            )
        if quantity > product.stock:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Only {product.stock} unit(s) of '{product.name}' are available. Update your cart.",
            )


def _generate_order_number(db: Session) -> str:
    prefix = f"SE-{utcnow().strftime('%Y%m%d')}"
    for _ in range(10):
        candidate = f"{prefix}-{secrets.token_hex(3).upper()}"
        exists = db.scalar(select(Order.id).where(Order.order_number == candidate))
        if not exists:
            return candidate
    raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Could not create an order number.")


def _load_order(db: Session, order_id: int) -> Order:
    order = db.scalars(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.events))
        .where(Order.id == order_id)
    ).unique().first()
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    return order


# ---------------------------------------------------------------------------
# Quote
# ---------------------------------------------------------------------------
def quote_cart(db: Session, user_id: int, coupon_code: str | None = None) -> CheckoutSummary:
    """Calculate an order summary from the server-side cart and optional coupon."""
    items = get_cart_items(db, user_id)
    if not items:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Your cart is empty.")
    lines = [(item.product, item.quantity) for item in items]
    _validate_stock(lines)
    # Pass the real session so coupon lookup works.
    summary = _calculate_for_session(db, lines, coupon_code)
    return summary


def _calculate_for_session(db: Session, lines: list[tuple[Product, int]], coupon_code: str | None) -> CheckoutSummary:
    subtotal = Decimal("0.00")
    savings = Decimal("0.00")
    item_count = 0
    for product, quantity in lines:
        subtotal += money(product.final_price) * quantity
        savings += (money(product.price) - money(product.final_price)) * quantity
        item_count += quantity
    subtotal = money(subtotal)
    savings = money(savings)

    coupon: Coupon | None = None
    coupon_discount = Decimal("0.00")
    coupon_message = None
    if coupon_code:
        coupon, coupon_discount = validate_coupon(db, coupon_code, subtotal)

    net = money(subtotal - coupon_discount)
    if net <= 0 or net >= money(settings.FREE_DELIVERY_THRESHOLD):
        delivery_fee = Decimal("0.00")
    else:
        delivery_fee = money(settings.DELIVERY_FEE)
    total = money(net + delivery_fee)
    if coupon is not None:
        coupon_message = f"{coupon.code} applied. You save ${float(coupon_discount):.2f}."

    return CheckoutSummary(
        item_count=item_count,
        subtotal=float(subtotal),
        savings=float(savings),
        coupon_code=coupon.code if coupon else None,
        coupon_discount=float(coupon_discount),
        coupon_message=coupon_message,
        delivery_fee=float(delivery_fee),
        total=float(total),
        free_delivery_threshold=float(settings.FREE_DELIVERY_THRESHOLD),
    )


# ---------------------------------------------------------------------------
# Place order
# ---------------------------------------------------------------------------
def place_order(db: Session, user: User, payload: OrderCreate) -> tuple[Order, str | None]:
    """Create an order atomically. Returns (order, optional Stripe checkout URL).

    All prices, discounts, delivery fees, coupons and stock levels are
    recalculated on the server from locked product rows.
    """
    if payload.payment_method == "online" and not stripe_service.online_payments_enabled():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Online payment is not enabled. Please choose Cash on Delivery.",
        )

    cart_items = get_cart_items(db, user.id)
    if not cart_items:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Your cart is empty.")
    product_ids = [item.product_id for item in cart_items]

    locked_rows = (
        db.scalars(
            select(Product)
            .options(joinedload(Product.category))
            .where(Product.id.in_(product_ids))
            .with_for_update()
            .execution_options(populate_existing=True)
        )
        .unique()
        .all()
    )
    locked = {product.id: product for product in locked_rows}
    if len(locked) != len(product_ids):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Some items in your cart are no longer available. Please review your cart.",
        )

    lines: list[tuple[Product, int]] = []
    for item in cart_items:
        product = locked[item.product_id]
        if item.quantity > product.stock:
            if product.stock <= 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"'{product.name}' is out of stock. Remove it from your cart to continue.",
                )
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Only {product.stock} unit(s) of '{product.name}' are available. Update your cart.",
            )
        lines.append((product, item.quantity))

    checkout_url: str | None = None
    try:
        summary = _calculate_for_session(db, lines, payload.coupon_code)
        coupon = None
        if summary.coupon_code:
            coupon = db.scalars(select(Coupon).where(Coupon.code == summary.coupon_code)).first()

        order = Order(
            order_number=_generate_order_number(db),
            user_id=user.id,
            status=OrderStatus.PENDING,
            payment_method=payload.payment_method,
            payment_status="pending" if payload.payment_method == "online" else "unpaid",
            subtotal=money(summary.subtotal),
            discount=money(summary.coupon_discount),
            coupon_id=coupon.id if coupon else None,
            coupon_code=coupon.code if coupon else None,
            delivery_fee=money(summary.delivery_fee),
            total=money(summary.total),
            customer_name=payload.customer_name,
            email=payload.email,
            phone=payload.phone,
            address=payload.address,
            city=payload.city,
            state=payload.state,
            postal_code=payload.postal_code,
            country=payload.country,
            notes=payload.notes,
        )
        db.add(order)
        db.flush()

        old_stock: dict[int, int] = {}
        for product, quantity in lines:
            old_stock[product.id] = product.stock
            order.items.append(
                OrderItem(
                    product_id=product.id,
                    product_name=product.name,
                    product_image=product.image_url,
                    unit_price=money(product.final_price),
                    quantity=quantity,
                    line_total=money(product.final_price) * quantity,
                )
            )
            product.stock -= quantity
            product.sales_count += quantity

        if coupon is not None:
            coupon.used_count += 1

        payment_note = (
            "Payment via Stripe Checkout is pending."
            if payload.payment_method == "online"
            else "Payment method: Cash on Delivery."
        )
        order.events.append(
            OrderEvent(
                status=OrderStatus.PENDING,
                note=f"Order placed on ShopEase. {payment_note}",
                created_at=utcnow(),
            )
        )
        db.flush()

        create_notification(
            db,
            user.id,
            "Order placed successfully",
            f"Your order {order.order_number} for ${float(order.total):.2f} has been placed. We will keep you updated.",
            type_="order",
            link=f"/orders/{order.id}",
        )
        for product, _quantity in lines:
            notify_stock_level(db, product, old_stock[product.id])

        if payload.payment_method == "online":
            checkout_url, session_id = stripe_service.create_checkout_session(order)
            order.payment_reference = session_id

        db.execute(delete(CartItem).where(CartItem.user_id == user.id))
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    return _load_order(db, order.id), checkout_url


# ---------------------------------------------------------------------------
# Status changes
# ---------------------------------------------------------------------------
def _append_status_event(order: Order, new_status: OrderStatus, note: str | None) -> None:
    order.events.append(
        OrderEvent(
            status=new_status,
            note=note or DEFAULT_EVENT_NOTES.get(new_status, "Order status updated."),
            created_at=utcnow(),
        )
    )


def transition_order(
    db: Session,
    order: Order,
    new_status: OrderStatus,
    *,
    note: str | None = None,
    title: str | None = None,
    message: str | None = None,
    type_: str = "order",
) -> Order:
    """Apply an allowed status transition, restore stock on cancellation and notify the customer."""
    if new_status == order.status:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Order is already in '{order.status.value}' status.",
        )
    allowed = ADMIN_TRANSITIONS.get(order.status, set())
    if new_status not in allowed:
        allowed_text = ", ".join(sorted(item.value for item in allowed)) or "none"
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Cannot change order status from '{order.status.value}' to '{new_status.value}'. "
                f"Allowed next status: {allowed_text}."
            ),
        )

    if order.payment_method == "online" and order.payment_status != "paid" and new_status in {
        OrderStatus.PROCESSING,
        OrderStatus.SHIPPED,
        OrderStatus.DELIVERED,
    }:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Online payment is still pending. Confirm payment before processing this order.",
        )

    now = utcnow()
    if new_status == OrderStatus.CANCELLED:
        # Refund first (if online + paid) so a refund failure does not cancel the order.
        if order.payment_method == "online" and order.payment_status == "paid":
            if not order.payment_reference:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="No online payment reference found. Cancel this order from the Stripe dashboard.",
                )
            stripe_service.refund_checkout_session(order.payment_reference)
            order.payment_status = "refunded"
        elif order.payment_status == "pending":
            order.payment_status = "failed"

        for item in order.items:
            if item.product_id is not None:
                product = db.get(Product, item.product_id)
                if product is not None:
                    product.stock += item.quantity
                    product.sales_count = max(0, product.sales_count - item.quantity)
        order.cancelled_at = now
    elif new_status == OrderStatus.CONFIRMED:
        order.confirmed_at = now
    elif new_status == OrderStatus.PROCESSING:
        order.processing_at = now
    elif new_status == OrderStatus.SHIPPED:
        order.shipped_at = now
    elif new_status == OrderStatus.DELIVERED:
        order.delivered_at = now
        if order.payment_method == "cod":
            order.payment_status = "paid"

    order.status = new_status
    _append_status_event(order, new_status, note)

    event_message = message or DEFAULT_EVENT_NOTES.get(new_status, "Your order status changed.")
    create_notification(
        db,
        order.user_id,
        title or f"Order {order.order_number} is now {new_status.value}",
        event_message,
        type_="order" if new_status != OrderStatus.CANCELLED else "cancellation",
        link=f"/orders/{order.id}",
    )
    db.commit()
    return _load_order(db, order.id)


def cancel_order_by_customer(db: Session, user: User, order: Order, reason: str | None) -> Order:
    if order.user_id != user.id:
        # Do not reveal that another customer's order exists.
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    if order.status not in CUSTOMER_CANCELLABLE:
        if order.status == OrderStatus.CANCELLED:
            detail = "This order is already cancelled."
        elif order.status in {OrderStatus.PROCESSING, OrderStatus.SHIPPED, OrderStatus.DELIVERED}:
            detail = "This order can no longer be cancelled online. Please contact support for help."
        else:
            detail = "This order cannot be cancelled."
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)
    return transition_order(
        db,
        order,
        OrderStatus.CANCELLED,
        note=reason or "Cancelled by customer.",
        title="Order cancelled",
        message=(
            f"Your order {order.order_number} has been cancelled. "
            + ("Any online payment will be refunded to the original payment method. " if order.payment_method == "online" else "")
            + "Stock has been returned to our inventory."
        ),
        type_="cancellation",
    )


def verify_online_payment(db: Session, user: User, session_id: str) -> tuple[Order, bool]:
    """Verify a Stripe Checkout Session and mark its order as paid when Stripe confirms it."""
    if not stripe_service.online_payments_enabled():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Online payment is not enabled on this store."
        )
    if not session_id or len(session_id) > 255:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid payment session.")

    # Find the user's pending online order that references this session.
    order = db.scalars(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.events))
        .where(Order.payment_reference == session_id, Order.user_id == user.id)
    ).unique().first()
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found for this payment session.")

    session = stripe_service.retrieve_session(session_id)
    if str(session.get("metadata", {}).get("order_id")) != str(order.id):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Payment session does not match this order.")

    if session.get("payment_status") != "paid":
        return order, False

    if order.payment_status != "paid":
        order.payment_status = "paid"
        if order.status == OrderStatus.PENDING:
            order.status = OrderStatus.CONFIRMED
            order.confirmed_at = utcnow()
            order.events.append(
                OrderEvent(
                    status=OrderStatus.CONFIRMED,
                    note="Online payment received. Order confirmed automatically.",
                    created_at=utcnow(),
                )
            )
            create_notification(
                db,
                user.id,
                "Payment received",
                f"We received your payment for order {order.order_number}. Your order is now confirmed.",
                type_="order",
                link=f"/orders/{order.id}",
            )
        db.commit()
    return _load_order(db, order.id), True
