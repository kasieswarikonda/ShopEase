"""Customer order history, tracking and cancellation endpoints."""
from __future__ import annotations

from math import ceil

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from database import get_db
from models import Order, OrderStatus, User, UserRole
from schemas.order import CancelOrderRequest, OrderListOut, OrderOut
from services.order_service import cancel_order_by_customer
from utils.deps import get_current_user
from utils.validators import escape_like

router = APIRouter(prefix="/orders", tags=["Orders"])


def _load_visible_order(db: Session, order_id: int, user: User) -> Order:
    order = db.scalars(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.events))
        .where(Order.id == order_id)
    ).unique().first()
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    if order.user_id != user.id and user.role != UserRole.ADMIN:
        # Hide other customers' orders instead of revealing that they exist.
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    return order


@router.get("", response_model=OrderListOut)
def list_my_orders(
    status_filter: OrderStatus | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=60),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    filters = [Order.user_id == current_user.id]
    if status_filter is not None:
        filters.append(Order.status == status_filter)
    if search:
        pattern = f"%{escape_like(search.strip())}%"
        filters.append(Order.order_number.ilike(pattern, escape="\\"))

    total = db.scalar(select(func.count()).select_from(Order).where(*filters)) or 0
    orders = (
        db.scalars(
            select(Order)
            .options(selectinload(Order.items), selectinload(Order.events))
            .where(*filters)
            .order_by(Order.created_at.desc(), Order.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        .unique()
        .all()
    )
    return OrderListOut(
        items=[OrderOut.model_validate(order) for order in orders],
        total=int(total),
        page=page,
        page_size=page_size,
        pages=ceil(total / page_size) if total else 0,
    )


@router.get("/{order_id}", response_model=OrderOut)
def get_order(
    order_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return OrderOut.model_validate(_load_visible_order(db, order_id, current_user))


@router.get("/{order_id}/track", response_model=OrderOut)
def track_order(
    order_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return order details with the status timeline."""
    return OrderOut.model_validate(_load_visible_order(db, order_id, current_user))


@router.post("/{order_id}/cancel", response_model=OrderOut)
def cancel_order(
    order_id: int,
    payload: CancelOrderRequest | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Customers can cancel Pending or Confirmed orders. Stock is restored automatically."""
    order = _load_visible_order(db, order_id, current_user)
    updated = cancel_order_by_customer(db, current_user, order, payload.reason if payload else None)
    return OrderOut.model_validate(updated)
