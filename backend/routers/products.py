"""Product catalogue endpoints (public reads, admin writes)."""
from __future__ import annotations

from math import ceil
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, func, or_, select, update
from sqlalchemy.orm import Session, joinedload

from database import get_db
from models import CartItem, Category, OrderItem, Product, Review, WishlistItem
from schemas.common import MessageResponse
from schemas.product import ProductCreate, ProductListOut, ProductOut, ProductUpdate
from services.notification_service import notify_stock_level
from utils.deps import require_admin
from utils.validators import escape_like, money

router = APIRouter(prefix="/products", tags=["Products"])

SORT_OPTIONS = {"newest", "price_asc", "price_desc", "popular", "rating", "best_seller", "relevance"}


def _get_product_or_404(db: Session, product_id: int) -> Product:
    product = db.scalars(
        select(Product).options(joinedload(Product.category)).where(Product.id == product_id)
    ).unique().first()
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    return product


def _apply_sort(query, sort: str):
    effective_price = func.coalesce(Product.discount_price, Product.price)
    if sort == "newest":
        return query.order_by(Product.created_at.desc(), Product.id.desc())
    if sort == "price_asc":
        return query.order_by(effective_price.asc(), Product.id.asc())
    if sort == "price_desc":
        return query.order_by(effective_price.desc(), Product.id.desc())
    if sort == "rating":
        return query.order_by(Product.rating.desc(), Product.review_count.desc(), Product.id.asc())
    if sort in {"popular", "best_seller"}:
        return query.order_by(Product.sales_count.desc(), Product.rating.desc(), Product.id.asc())
    return query.order_by(Product.is_featured.desc(), Product.sales_count.desc(), Product.id.asc())


@router.get("", response_model=ProductListOut)
def list_products(
    db: Session = Depends(get_db),
    search: str | None = Query(default=None, max_length=100),
    category: str | None = Query(default=None, max_length=100, description="Category slug or name"),
    category_id: int | None = Query(default=None, gt=0),
    min_price: float | None = Query(default=None, ge=0),
    max_price: float | None = Query(default=None, ge=0),
    min_rating: float | None = Query(default=None, ge=0, le=5),
    sort: str = Query(default="relevance"),
    featured: bool | None = Query(default=None),
    in_stock: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=100),
):
    """List, search, filter, sort and paginate products."""
    if sort not in SORT_OPTIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid sort option. Use one of: {', '.join(sorted(SORT_OPTIONS))}.",
        )
    if min_price is not None and max_price is not None and min_price > max_price:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Minimum price cannot be greater than maximum price.")

    filters = []
    if search:
        for term in search.strip().split():
            pattern = f"%{escape_like(term)}%"
            filters.append(
                or_(
                    Product.name.ilike(pattern, escape="\\"),
                    Product.description.ilike(pattern, escape="\\"),
                )
            )
    if category_id is not None:
        filters.append(Product.category_id == category_id)
    elif category:
        category_key = category.strip()
        if category_key.isdigit():
            filters.append(Product.category_id == int(category_key))
        else:
            category_row = db.scalars(
                select(Category).where(
                    or_(
                        func.lower(Category.slug) == category_key.lower(),
                        func.lower(Category.name) == category_key.lower(),
                    )
                )
            ).first()
            if category_row is None:
                return ProductListOut(items=[], total=0, page=page, page_size=page_size, pages=0)
            filters.append(Product.category_id == category_row.id)
    if min_price is not None:
        filters.append(func.coalesce(Product.discount_price, Product.price) >= min_price)
    if max_price is not None:
        filters.append(func.coalesce(Product.discount_price, Product.price) <= max_price)
    if min_rating is not None:
        filters.append(Product.rating >= min_rating)
    if featured is not None:
        filters.append(Product.is_featured.is_(featured))
    if in_stock is not None:
        filters.append(Product.stock > 0 if in_stock else Product.stock == 0)

    total = db.scalar(select(func.count()).select_from(Product).where(*filters)) or 0
    query = (
        select(Product)
        .options(joinedload(Product.category))
        .where(*filters)
    )
    items = (
        db.scalars(_apply_sort(query, sort).offset((page - 1) * page_size).limit(page_size))
        .unique()
        .all()
    )
    return ProductListOut(
        items=[ProductOut.model_validate(item) for item in items],
        total=int(total),
        page=page,
        page_size=page_size,
        pages=ceil(total / page_size) if total else 0,
    )


@router.get("/{product_id}", response_model=ProductOut)
def get_product(product_id: int, db: Session = Depends(get_db)):
    return ProductOut.model_validate(_get_product_or_404(db, product_id))


@router.get("/{product_id}/related", response_model=list[ProductOut])
def get_related_products(
    product_id: int,
    limit: int = Query(default=4, ge=1, le=8),
    db: Session = Depends(get_db),
):
    product = db.get(Product, product_id)
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    related = (
        db.scalars(
            select(Product)
            .options(joinedload(Product.category))
            .where(Product.category_id == product.category_id, Product.id != product.id)
            .order_by(Product.sales_count.desc(), Product.rating.desc(), Product.id.asc())
            .limit(limit)
        )
        .unique()
        .all()
    )
    if len(related) < limit:
        extra = (
            db.scalars(
                select(Product)
                .options(joinedload(Product.category))
                .where(Product.category_id != product.category_id, Product.id != product.id)
                .order_by(Product.sales_count.desc(), Product.id.asc())
                .limit(limit - len(related))
            )
            .unique()
            .all()
        )
        related = [*related, *extra]
    return [ProductOut.model_validate(item) for item in related]


@router.post("", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreate,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Admin: add a new product."""
    category = db.get(Category, payload.category_id)
    if category is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Selected category does not exist.")

    product = Product(
        name=payload.name,
        description=payload.description,
        image_url=payload.image_url,
        category_id=payload.category_id,
        price=money(payload.price),
        discount_price=money(payload.discount_price) if payload.discount_price is not None else None,
        stock=payload.stock,
        is_featured=payload.is_featured,
        specifications=payload.specifications,
        sales_count=0,
        rating=0.0,
        review_count=0,
    )
    db.add(product)
    db.flush()
    notify_stock_level(db, product, None, force=True)
    db.commit()
    return ProductOut.model_validate(_get_product_or_404(db, product.id))


@router.put("/{product_id}", response_model=ProductOut)
def update_product(
    product_id: int,
    payload: ProductUpdate,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Admin: edit product details, price, discount, stock, category or image."""
    product = _get_product_or_404(db, product_id)
    fields = payload.model_dump(exclude_unset=True)

    if "category_id" in fields and fields["category_id"] is not None:
        if db.get(Category, fields["category_id"]) is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Selected category does not exist.")

    new_price = money(fields["price"]) if fields.get("price") is not None else money(product.price)
    if "discount_price" in fields:
        new_discount = money(fields["discount_price"]) if fields["discount_price"] is not None else None
    else:
        new_discount = money(product.discount_price) if product.discount_price is not None else None
    if new_discount is not None and new_discount >= new_price:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Discount price must be lower than the original price."
        )

    old_stock = product.stock
    for field in ("name", "description", "image_url", "category_id", "stock", "is_featured", "specifications"):
        if field in fields and fields[field] is not None:
            setattr(product, field, fields[field])
    product.price = new_price
    product.discount_price = new_discount

    if "stock" in fields and fields["stock"] is not None and product.stock != old_stock:
        notify_stock_level(db, product, old_stock, force=product.stock < old_stock)

    db.commit()
    return ProductOut.model_validate(_get_product_or_404(db, product.id))


@router.delete("/{product_id}", response_model=MessageResponse)
def delete_product(
    product_id: int,
    db: Session = Depends(get_db),
    _admin=Depends(require_admin),
):
    """Admin: delete a product. Historical order items keep their saved product details."""
    product = _get_product_or_404(db, product_id)
    # Keep order history intact by detaching order items; remove live shopping references.
    db.execute(update(OrderItem).where(OrderItem.product_id == product_id).values(product_id=None))
    db.execute(delete(CartItem).where(CartItem.product_id == product_id))
    db.execute(delete(WishlistItem).where(WishlistItem.product_id == product_id))
    db.execute(delete(Review).where(Review.product_id == product_id))
    db.delete(product)
    db.commit()
    return MessageResponse(message="Product deleted successfully.")
