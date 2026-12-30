"""Category endpoints."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from database import get_db
from models import Category
from schemas.common import MessageResponse
from schemas.product import CategoryCreate, CategoryOut, CategoryUpdate
from utils.deps import require_admin
from utils.validators import slugify

router = APIRouter(prefix="/categories", tags=["Categories"])


def _get_category(db: Session, category_id: int) -> Category:
    category = db.scalars(
        select(Category).options(selectinload(Category.products)).where(Category.id == category_id)
    ).unique().first()
    if category is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Category not found.")
    return category


def _unique_slug(db: Session, name: str, exclude_id: int | None = None) -> str:
    base = slugify(name)
    candidate = base
    counter = 2
    while True:
        query = select(Category.id).where(Category.slug == candidate)
        if exclude_id is not None:
            query = query.where(Category.id != exclude_id)
        if db.scalar(query) is None:
            return candidate
        candidate = f"{base}-{counter}"
        counter += 1


@router.get("", response_model=list[CategoryOut])
def list_categories(db: Session = Depends(get_db)):
    categories = (
        db.scalars(select(Category).options(selectinload(Category.products)).order_by(Category.name.asc()))
        .unique()
        .all()
    )
    return [CategoryOut.model_validate(category) for category in categories]


@router.get("/{category_id}", response_model=CategoryOut)
def get_category(category_id: int, db: Session = Depends(get_db)):
    return CategoryOut.model_validate(_get_category(db, category_id))


@router.post("", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreate,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Admin: create a category."""
    exists = db.scalar(select(Category.id).where(func.lower(Category.name) == payload.name.lower()))
    if exists:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A category with this name already exists.")
    category = Category(
        name=payload.name,
        slug=_unique_slug(db, payload.name),
        description=payload.description,
        image_url=payload.image_url,
    )
    db.add(category)
    db.commit()
    return CategoryOut.model_validate(_get_category(db, category.id))


@router.put("/{category_id}", response_model=CategoryOut)
def update_category(
    category_id: int,
    payload: CategoryUpdate,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Admin: edit a category."""
    category = _get_category(db, category_id)
    fields = payload.model_dump(exclude_unset=True)
    if fields.get("name") is not None:
        duplicate = db.scalar(
            select(Category.id).where(
                func.lower(Category.name) == fields["name"].lower(), Category.id != category_id
            )
        )
        if duplicate:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A category with this name already exists.")
        category.name = fields["name"]
        category.slug = _unique_slug(db, fields["name"], exclude_id=category_id)
    if "description" in fields:
        category.description = fields["description"]
    if "image_url" in fields:
        category.image_url = fields["image_url"]
    db.commit()
    return CategoryOut.model_validate(_get_category(db, category.id))


@router.delete("/{category_id}", response_model=MessageResponse)
def delete_category(
    category_id: int,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Admin: delete an empty category. Products must be moved or deleted first."""
    category = _get_category(db, category_id)
    if category.products:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"This category still has {len(category.products)} product(s). "
                "Move or delete those products before deleting the category."
            ),
        )
    db.delete(category)
    db.commit()
    return MessageResponse(message="Category deleted successfully.")
