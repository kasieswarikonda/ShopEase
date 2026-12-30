"""Shopping cart calculations and queries."""
from __future__ import annotations

from decimal import Decimal

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from config import settings
from models import CartItem, Product
from schemas.cart import CartItemOut, CartOut
from utils.validators import money


def get_cart_items(db: Session, user_id: int) -> list[CartItem]:
    return list(
        db.scalars(
            select(CartItem)
            .options(joinedload(CartItem.product).joinedload(Product.category))
            .where(CartItem.user_id == user_id)
            .order_by(CartItem.created_at, CartItem.id)
        )
        .unique()
        .all()
    )


def get_wishlist_items(db: Session, user_id: int):
    from models import WishlistItem

    return list(
        db.scalars(
            select(WishlistItem)
            .options(joinedload(WishlistItem.product).joinedload(Product.category))
            .where(WishlistItem.user_id == user_id)
            .order_by(WishlistItem.created_at.desc(), WishlistItem.id.desc())
        )
        .unique()
        .all()
    )


def build_cart_out(db: Session, user_id: int) -> CartOut:
    items = get_cart_items(db, user_id)
    subtotal = Decimal("0.00")
    savings = Decimal("0.00")
    count = 0
    for item in items:
        product = item.product
        subtotal += money(product.final_price) * item.quantity
        savings += (money(product.price) - money(product.final_price)) * item.quantity
        count += item.quantity
    subtotal = money(subtotal)
    savings = money(savings)
    delivery_fee = Decimal("0.00")
    if items and subtotal < money(settings.FREE_DELIVERY_THRESHOLD):
        delivery_fee = money(settings.DELIVERY_FEE)
    return CartOut(
        items=[CartItemOut.model_validate(item) for item in items],
        item_count=count,
        subtotal=float(subtotal),
        savings=float(savings),
        delivery_fee=float(delivery_fee),
        total=float(money(subtotal + delivery_fee)),
        free_delivery_threshold=float(settings.FREE_DELIVERY_THRESHOLD),
    )


def add_to_cart(db: Session, user_id: int, product_id: int, quantity: int) -> CartOut:
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    if product.stock <= 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This product is out of stock.")

    existing = db.scalars(
        select(CartItem).where(CartItem.user_id == user_id, CartItem.product_id == product_id)
    ).first()
    new_quantity = quantity + (existing.quantity if existing else 0)
    if new_quantity > product.stock:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Only {product.stock} unit(s) of '{product.name}' are available.",
        )

    if existing is None:
        db.add(CartItem(user_id=user_id, product_id=product_id, quantity=quantity))
    else:
        existing.quantity = new_quantity
    db.commit()
    return build_cart_out(db, user_id)


def update_cart_item(db: Session, user_id: int, item_id: int, quantity: int) -> CartOut:
    item = db.scalars(
        select(CartItem)
        .options(joinedload(CartItem.product))
        .where(CartItem.id == item_id, CartItem.user_id == user_id)
    ).unique().first()
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cart item not found.")
    if item.product.stock <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"'{item.product.name}' is out of stock. Remove it from your cart.",
        )
    if quantity > item.product.stock:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Only {item.product.stock} unit(s) of '{item.product.name}' are available.",
        )
    item.quantity = quantity
    db.commit()
    return build_cart_out(db, user_id)


def remove_cart_item(db: Session, user_id: int, item_id: int) -> CartOut:
    item = db.scalars(
        select(CartItem).where(CartItem.id == item_id, CartItem.user_id == user_id)
    ).first()
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Cart item not found.")
    db.delete(item)
    db.commit()
    return build_cart_out(db, user_id)


def clear_cart(db: Session, user_id: int) -> CartOut:
    for item in get_cart_items(db, user_id):
        db.delete(item)
    db.commit()
    return build_cart_out(db, user_id)
