"""Authenticated wishlist endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from database import get_db
from models import Product, User, WishlistItem
from schemas.cart import WishlistItemOut, WishlistOut
from services.cart_service import get_wishlist_items
from utils.deps import get_current_user

router = APIRouter(prefix="/wishlist", tags=["Wishlist"])


def _wishlist_out(db: Session, user_id: int) -> WishlistOut:
    items = get_wishlist_items(db, user_id)
    return WishlistOut(items=[WishlistItemOut.model_validate(item) for item in items], count=len(items))


@router.get("", response_model=WishlistOut)
def get_wishlist(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _wishlist_out(db, current_user.id)


@router.post("/{product_id}", response_model=WishlistOut, status_code=status.HTTP_201_CREATED)
def add_to_wishlist(
    product_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    existing = db.scalars(
        select(WishlistItem).where(
            WishlistItem.user_id == current_user.id, WishlistItem.product_id == product_id
        )
    ).first()
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This product is already in your wishlist.")
    db.add(WishlistItem(user_id=current_user.id, product_id=product_id))
    db.commit()
    return _wishlist_out(db, current_user.id)


@router.delete("/{product_id}", response_model=WishlistOut)
def remove_from_wishlist(
    product_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    item = db.scalars(
        select(WishlistItem)
        .options(joinedload(WishlistItem.product))
        .where(WishlistItem.user_id == current_user.id, WishlistItem.product_id == product_id)
    ).unique().first()
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This product is not in your wishlist.")
    db.delete(item)
    db.commit()
    return _wishlist_out(db, current_user.id)
