"""Administrator-only endpoints: dashboard, analytics, inventory, customers, orders, coupons and uploads."""
from __future__ import annotations

import uuid
from decimal import Decimal
from math import ceil
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from config import settings
from database import get_db
from models import (
    Coupon,
    DiscountType,
    Order,
    OrderItem,
    OrderStatus,
    Product,
    User,
    UserRole,
)
from schemas.admin import (
    AnalyticsOut,
    CouponCreate,
    CouponOut,
    CouponUpdate,
    CustomerDetail,
    CustomerListOut,
    CustomerOut,
    CustomerStatusUpdate,
    DashboardOut,
    InventoryListOut,
)
from schemas.auth import UserOut
from schemas.common import MessageResponse
from schemas.order import OrderListOut, OrderOut, OrderStatusUpdate
from schemas.product import ImageUploadResponse, ProductOut, StockUpdate
from services import analytics_service
from services.notification_service import create_notification, notify_stock_level
from services.order_service import transition_order
from utils.deps import require_admin
from utils.validators import escape_like, money, utcnow

router = APIRouter(prefix="/admin", tags=["Admin"], dependencies=[Depends(require_admin)])

STATIC_DIR = Path(__file__).resolve().parents[1] / "static"
UPLOAD_DIR = STATIC_DIR / "uploads"
ALLOWED_IMAGE_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}


# ---------------------------------------------------------------------------
# Dashboard and reports
# ---------------------------------------------------------------------------
@router.get("/dashboard", response_model=DashboardOut)
def admin_dashboard(db: Session = Depends(get_db)):
    """Live statistics, low-stock products and recent orders."""
    return analytics_service.get_dashboard(db)


@router.get("/analytics", response_model=AnalyticsOut)
def admin_analytics(db: Session = Depends(get_db)):
    """Daily/monthly sales, best sellers, category sales and customer statistics."""
    return analytics_service.get_analytics(db)


# ---------------------------------------------------------------------------
# Orders
# ---------------------------------------------------------------------------
def _load_order(db: Session, order_id: int) -> Order:
    order = db.scalars(
        select(Order)
        .options(selectinload(Order.items), selectinload(Order.events))
        .where(Order.id == order_id)
    ).unique().first()
    if order is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order not found.")
    return order


@router.get("/orders", response_model=OrderListOut)
def admin_list_orders(
    search: str | None = Query(default=None, max_length=100),
    status_filter: OrderStatus | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
):
    filters = []
    if status_filter is not None:
        filters.append(Order.status == status_filter)
    if search:
        pattern = f"%{escape_like(search.strip())}%"
        filters.append(
            or_(
                Order.order_number.ilike(pattern, escape="\\"),
                Order.customer_name.ilike(pattern, escape="\\"),
                Order.email.ilike(pattern, escape="\\"),
            )
        )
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


@router.get("/orders/{order_id}", response_model=OrderOut)
def admin_get_order(order_id: int, db: Session = Depends(get_db)):
    return OrderOut.model_validate(_load_order(db, order_id))


@router.patch("/orders/{order_id}/status", response_model=OrderOut)
def admin_update_order_status(
    order_id: int,
    payload: OrderStatusUpdate,
    db: Session = Depends(get_db),
):
    """Move an order to the next allowed status. Cancelling restores stock (and refunds paid Stripe orders)."""
    order = _load_order(db, order_id)
    if payload.status == OrderStatus.CANCELLED and not payload.note:
        note = "Cancelled by the ShopEase team."
        updated = transition_order(db, order, payload.status, note=note)
    else:
        updated = transition_order(db, order, payload.status, note=payload.note)
    return OrderOut.model_validate(updated)


# ---------------------------------------------------------------------------
# Inventory
# ---------------------------------------------------------------------------
@router.get("/inventory", response_model=InventoryListOut)
def admin_inventory(
    search: str | None = Query(default=None, max_length=100),
    category_id: int | None = Query(default=None, gt=0),
    stock_filter: str = Query(default="all", pattern="^(all|low|out|in)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=100),
    db: Session = Depends(get_db),
):
    """Inventory list with low-stock and out-of-stock filters."""
    threshold = settings.LOW_STOCK_THRESHOLD
    filters = []
    if search:
        pattern = f"%{escape_like(search.strip())}%"
        filters.append(Product.name.ilike(pattern, escape="\\"))
    if category_id is not None:
        filters.append(Product.category_id == category_id)
    if stock_filter == "low":
        filters.append(Product.stock > 0)
        filters.append(Product.stock <= threshold)
    elif stock_filter == "out":
        filters.append(Product.stock == 0)
    elif stock_filter == "in":
        filters.append(Product.stock > 0)

    total = db.scalar(select(func.count()).select_from(Product).where(*filters)) or 0
    items = (
        db.scalars(
            select(Product)
            .options(joinedload(Product.category))
            .where(*filters)
            .order_by(Product.stock.asc(), Product.name.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        .unique()
        .all()
    )
    low_count = db.scalar(
        select(func.count()).select_from(Product).where(Product.stock > 0, Product.stock <= threshold)
    ) or 0
    out_count = db.scalar(select(func.count()).select_from(Product).where(Product.stock == 0)) or 0
    total_products = db.scalar(select(func.count()).select_from(Product)) or 0
    return InventoryListOut(
        items=[ProductOut.model_validate(item) for item in items],
        total=int(total),
        page=page,
        page_size=page_size,
        pages=ceil(total / page_size) if total else 0,
        low_stock_count=int(low_count),
        out_of_stock_count=int(out_count),
        total_products=int(total_products),
        low_stock_threshold=threshold,
    )


@router.patch("/inventory/{product_id}", response_model=ProductOut)
def admin_update_stock(
    product_id: int,
    payload: StockUpdate,
    db: Session = Depends(get_db),
):
    product = db.scalars(
        select(Product).options(joinedload(Product.category)).where(Product.id == product_id)
    ).unique().first()
    if product is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")
    old_stock = product.stock
    if payload.stock != old_stock:
        product.stock = payload.stock
        notify_stock_level(db, product, old_stock, force=payload.stock < old_stock)
        db.commit()
        product = db.scalars(
            select(Product).options(joinedload(Product.category)).where(Product.id == product_id)
        ).unique().first()
    return ProductOut.model_validate(product)


# ---------------------------------------------------------------------------
# Customers
# ---------------------------------------------------------------------------
def _customer_stats(db: Session, customer_ids: list[int]) -> dict[int, dict]:
    if not customer_ids:
        return {}
    spent_expr = func.coalesce(
        func.sum(
            case((Order.status != OrderStatus.CANCELLED, Order.total), else_=Decimal("0.00"))
        ),
        Decimal("0.00"),
    )
    rows = db.execute(
        select(
            Order.user_id,
            func.count(Order.id),
            spent_expr,
            func.max(Order.created_at),
        )
        .where(Order.user_id.in_(customer_ids))
        .group_by(Order.user_id)
    ).all()
    return {
        row[0]: {"order_count": int(row[1] or 0), "total_spent": money(row[2] or 0), "last_order_at": row[3]}
        for row in rows
    }


def _customer_out(customer: User, stats: dict) -> CustomerOut:
    base = UserOut.model_validate(customer).model_dump()
    return CustomerOut(
        **base,
        order_count=stats.get("order_count", 0),
        total_spent=float(stats.get("total_spent", money(0))),
        last_order_at=stats.get("last_order_at"),
    )


def _load_customer(db: Session, customer_id: int) -> User:
    customer = db.scalars(
        select(User).where(User.id == customer_id, User.role == UserRole.CUSTOMER)
    ).first()
    if customer is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Customer not found.")
    return customer


@router.get("/customers", response_model=CustomerListOut)
def admin_list_customers(
    search: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
):
    filters = [User.role == UserRole.CUSTOMER]
    if search:
        pattern = f"%{escape_like(search.strip())}%"
        filters.append(
            or_(
                User.full_name.ilike(pattern, escape="\\"),
                User.username.ilike(pattern, escape="\\"),
                User.email.ilike(pattern, escape="\\"),
            )
        )
    total = db.scalar(select(func.count()).select_from(User).where(*filters)) or 0
    customers = db.scalars(
        select(User)
        .where(*filters)
        .order_by(User.created_at.desc(), User.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    stats = _customer_stats(db, [customer.id for customer in customers])
    return CustomerListOut(
        items=[_customer_out(customer, stats.get(customer.id, {})) for customer in customers],
        total=int(total),
        page=page,
        page_size=page_size,
        pages=ceil(total / page_size) if total else 0,
    )


@router.get("/customers/{customer_id}", response_model=CustomerDetail)
def admin_get_customer(customer_id: int, db: Session = Depends(get_db)):
    customer = _load_customer(db, customer_id)
    stats = _customer_stats(db, [customer.id]).get(customer.id, {})
    orders = (
        db.scalars(
            select(Order)
            .options(selectinload(Order.items), selectinload(Order.events))
            .where(Order.user_id == customer.id)
            .order_by(Order.created_at.desc(), Order.id.desc())
        )
        .unique()
        .all()
    )
    base = _customer_out(customer, stats)
    return CustomerDetail(**base.model_dump(), orders=[OrderOut.model_validate(order) for order in orders])


@router.patch("/customers/{customer_id}/status", response_model=CustomerOut)
def admin_set_customer_status(
    customer_id: int,
    payload: CustomerStatusUpdate,
    db: Session = Depends(get_db),
):
    """Activate or deactivate a customer account. Admin accounts cannot be changed here."""
    customer = _load_customer(db, customer_id)
    if customer.is_active != payload.is_active:
        customer.is_active = payload.is_active
        if payload.is_active:
            create_notification(
                db,
                customer.id,
                "Account reactivated",
                "Your ShopEase account is active again. You can log in and continue shopping.",
                type_="account",
            )
        db.commit()
        db.refresh(customer)
    stats = _customer_stats(db, [customer.id]).get(customer.id, {})
    return _customer_out(customer, stats)


# ---------------------------------------------------------------------------
# Coupons
# ---------------------------------------------------------------------------
@router.get("/coupons", response_model=list[CouponOut])
def admin_list_coupons(db: Session = Depends(get_db)):
    coupons = db.scalars(select(Coupon).order_by(Coupon.created_at.desc(), Coupon.id.desc())).all()
    return [CouponOut.model_validate(coupon) for coupon in coupons]


@router.post("/coupons", response_model=CouponOut, status_code=status.HTTP_201_CREATED)
def admin_create_coupon(payload: CouponCreate, db: Session = Depends(get_db)):
    exists = db.scalar(select(Coupon.id).where(func.upper(Coupon.code) == payload.code))
    if exists:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A coupon with this code already exists.")
    coupon = Coupon(
        code=payload.code,
        description=payload.description,
        discount_type=payload.discount_type,
        discount_value=money(payload.discount_value),
        min_order_amount=money(payload.min_order_amount),
        max_discount=money(payload.max_discount) if payload.max_discount is not None else None,
        expires_at=payload.expires_at,
        is_active=payload.is_active,
        usage_limit=payload.usage_limit,
        used_count=0,
    )
    db.add(coupon)
    db.commit()
    db.refresh(coupon)
    return CouponOut.model_validate(coupon)


@router.put("/coupons/{coupon_id}", response_model=CouponOut)
def admin_update_coupon(coupon_id: int, payload: CouponUpdate, db: Session = Depends(get_db)):
    coupon = db.get(Coupon, coupon_id)
    if coupon is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coupon not found.")
    fields = payload.model_dump(exclude_unset=True)

    if fields.get("code") is not None and fields["code"].upper() != coupon.code:
        duplicate = db.scalar(
            select(Coupon.id).where(func.upper(Coupon.code) == fields["code"].upper(), Coupon.id != coupon_id)
        )
        if duplicate:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="A coupon with this code already exists.")

    final_type = fields.get("discount_type") or coupon.discount_type
    final_value = fields.get("discount_value") if fields.get("discount_value") is not None else coupon.discount_value
    if final_type == DiscountType.PERCENTAGE and Decimal(str(final_value)) > Decimal("100"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Percentage discount cannot be more than 100.")

    if "max_discount" in fields:
        max_discount = money(fields["max_discount"]) if fields["max_discount"] is not None else None
    else:
        max_discount = money(coupon.max_discount) if coupon.max_discount is not None else None
    if final_type == DiscountType.FIXED:
        if "max_discount" in fields and fields["max_discount"] is not None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Maximum discount applies only to percentage coupons.",
            )
        max_discount = None

    if fields.get("expires_at") is not None:
        if fields["expires_at"] <= utcnow():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Expiry date must be in the future.")
        coupon.expires_at = fields["expires_at"]

    if fields.get("code") is not None:
        coupon.code = fields["code"]
    if "description" in fields:
        coupon.description = fields["description"]
    if fields.get("discount_type") is not None:
        coupon.discount_type = fields["discount_type"]
    if fields.get("discount_value") is not None:
        coupon.discount_value = money(fields["discount_value"])
    if fields.get("min_order_amount") is not None:
        coupon.min_order_amount = money(fields["min_order_amount"])
    coupon.max_discount = max_discount
    if fields.get("is_active") is not None:
        coupon.is_active = fields["is_active"]
    if "usage_limit" in fields:
        coupon.usage_limit = fields["usage_limit"]

    db.commit()
    db.refresh(coupon)
    return CouponOut.model_validate(coupon)


@router.delete("/coupons/{coupon_id}", response_model=MessageResponse)
def admin_delete_coupon(coupon_id: int, db: Session = Depends(get_db)):
    coupon = db.get(Coupon, coupon_id)
    if coupon is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coupon not found.")
    db.delete(coupon)
    db.commit()
    return MessageResponse(message="Coupon deleted successfully.")


# ---------------------------------------------------------------------------
# Image upload
# ---------------------------------------------------------------------------
@router.post("/uploads/product-image", response_model=ImageUploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_product_image(file: UploadFile = File(...)):
    """Admin: upload a product or category image (JPEG, PNG, WebP or GIF, max 5 MB by default)."""
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image type. Upload a JPEG, PNG, WebP or GIF file.",
        )
    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    content = await file.read(max_bytes + 1)
    if not content:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The uploaded file is empty.")
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Image is too large. Maximum size is {settings.MAX_UPLOAD_MB} MB.",
        )
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}{ALLOWED_IMAGE_TYPES[file.content_type]}"
    (UPLOAD_DIR / filename).write_bytes(content)
    return ImageUploadResponse(image_url=f"/static/uploads/{filename}")
