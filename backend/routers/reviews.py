"""Product review endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from database import get_db
from models import Product, Review, User, UserRole
from schemas.common import MessageResponse
from schemas.review import ReviewCreate, ReviewListOut, ReviewOut, ReviewUpdate
from utils.deps import get_current_user

router = APIRouter(tags=["Reviews"])


def _get_review(db: Session, review_id: int) -> Review:
    review = db.scalars(
        select(Review).options(joinedload(Review.user)).where(Review.id == review_id)
    ).unique().first()
    if review is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Review not found.")
    return review


def _recalculate_product_rating(db: Session, product_id: int) -> None:
    db.flush()
    product = db.get(Product, product_id)
    if product is None:
        return
    average, count = db.execute(
        select(func.coalesce(func.avg(Review.rating), 0.0), func.count(Review.id)).where(
            Review.product_id == product_id
        )
    ).one()
    product.rating = round(float(average or 0.0), 2)
    product.review_count = int(count or 0)


@router.get("/products/{product_id}/reviews", response_model=ReviewListOut)
def list_reviews(product_id: int, db: Session = Depends(get_db)):
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    reviews = (
        db.scalars(
            select(Review)
            .options(joinedload(Review.user))
            .where(Review.product_id == product_id)
            .order_by(Review.created_at.desc(), Review.id.desc())
        )
        .unique()
        .all()
    )
    return ReviewListOut(
        items=[ReviewOut.model_validate(review) for review in reviews],
        average=round(float(product.rating or 0.0), 2),
        count=int(product.review_count or 0),
    )


@router.post("/products/{product_id}/reviews", response_model=ReviewOut, status_code=status.HTTP_201_CREATED)
def create_review(
    product_id: int,
    payload: ReviewCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Authenticated customers can write one review per product."""
    if current_user.role != UserRole.CUSTOMER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Only customer accounts can submit product reviews."
        )
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    existing = db.scalars(
        select(Review.id).where(Review.user_id == current_user.id, Review.product_id == product_id)
    ).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You have already reviewed this product. Edit your existing review instead.",
        )
    review = Review(
        user_id=current_user.id,
        product_id=product_id,
        rating=payload.rating,
        title=payload.title,
        comment=payload.comment,
    )
    db.add(review)
    _recalculate_product_rating(db, product_id)
    db.commit()
    return ReviewOut.model_validate(_get_review(db, review.id))


@router.put("/reviews/{review_id}", response_model=ReviewOut)
def update_review(
    review_id: int,
    payload: ReviewUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    review = _get_review(db, review_id)
    if review.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only edit your own reviews.")
    fields = payload.model_dump(exclude_unset=True)
    if fields.get("rating") is not None:
        review.rating = fields["rating"]
    if "title" in fields:
        review.title = fields["title"]
    if fields.get("comment") is not None:
        review.comment = fields["comment"]
    _recalculate_product_rating(db, review.product_id)
    db.commit()
    return ReviewOut.model_validate(_get_review(db, review.id))


@router.delete("/reviews/{review_id}", response_model=MessageResponse)
def delete_review(
    review_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    review = _get_review(db, review_id)
    if review.user_id != current_user.id and current_user.role != UserRole.ADMIN:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only delete your own reviews.")
    product_id = review.product_id
    db.delete(review)
    _recalculate_product_rating(db, product_id)
    db.commit()
    return MessageResponse(message="Review deleted successfully.")
