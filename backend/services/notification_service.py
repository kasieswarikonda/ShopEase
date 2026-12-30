"""In-app notification helpers."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from config import settings
from models import Notification, Product, User, UserRole


def create_notification(
    db: Session,
    user_id: int,
    title: str,
    message: str,
    *,
    type_: str = "info",
    link: str | None = None,
) -> Notification:
    notification = Notification(
        user_id=user_id, title=title, message=message, type=type_, link=link
    )
    db.add(notification)
    return notification


def notify_admins(db: Session, title: str, message: str, *, type_: str = "warning", link: str | None = None) -> None:
    admin_ids = db.scalars(
        select(User.id).where(User.role == UserRole.ADMIN, User.is_active.is_(True))
    ).all()
    for admin_id in admin_ids:
        create_notification(db, admin_id, title, message, type_=type_, link=link)


def notify_stock_level(
    db: Session, product: Product, old_stock: int | None, *, force: bool = False
) -> None:
    """Notify admins when a product becomes low on stock or out of stock.

    A notification is created when stock crosses into the low-stock range,
    becomes zero, or when ``force`` is true (new product / explicit stock edit).
    """
    threshold = settings.LOW_STOCK_THRESHOLD
    new_stock = product.stock
    if new_stock > threshold:
        return
    crossed_low = old_stock is None or old_stock > threshold
    became_out = new_stock == 0 and (old_stock is None or old_stock != 0)
    if not (force or crossed_low or became_out):
        return

    if new_stock == 0:
        title = f"Out of stock: {product.name}"
        message = f"'{product.name}' is now out of stock. Restock it to keep taking orders."
    else:
        title = f"Low stock: {product.name}"
        message = f"'{product.name}' has only {new_stock} unit(s) left. Consider restocking soon."
    notify_admins(db, title, message, type_="warning", link="/admin/inventory")
