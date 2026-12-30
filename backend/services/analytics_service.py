"""Admin dashboard statistics and sales analytics from real database records."""
from __future__ import annotations

from collections import defaultdict
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from config import settings
from models import Category, Order, OrderStatus, Product, User, UserRole
from schemas.admin import (
    AnalyticsOut,
    BestSellerOut,
    CategorySalesPoint,
    CustomerStatsOut,
    DailySalesPoint,
    DashboardOut,
    MonthlySalesPoint,
)
from schemas.product import ProductOut
from services import stripe_service
from utils.validators import money, utcnow


def _month_keys(count: int) -> list[str]:
    today = utcnow().date()
    keys: list[str] = []
    for offset in range(count - 1, -1, -1):
        month = today.month - offset
        year = today.year
        while month <= 0:
            month += 12
            year -= 1
        keys.append(f"{year:04d}-{month:02d}")
    return keys


def get_dashboard(db: Session) -> DashboardOut:
    threshold = settings.LOW_STOCK_THRESHOLD

    total_customers = db.scalar(
        select(func.count()).select_from(User).where(User.role == UserRole.CUSTOMER)
    ) or 0
    total_products = db.scalar(select(func.count()).select_from(Product)) or 0
    total_categories = db.scalar(select(func.count()).select_from(Category)) or 0
    total_orders = db.scalar(select(func.count()).select_from(Order)) or 0

    status_rows = db.execute(select(Order.status, func.count(Order.id)).group_by(Order.status)).all()
    status_counts = {row[0]: int(row[1]) for row in status_rows}

    revenue_raw = db.scalar(
        select(func.coalesce(func.sum(Order.total), 0)).where(Order.status != OrderStatus.CANCELLED)
    )
    total_revenue = float(money(revenue_raw or 0))

    low_stock_count = db.scalar(
        select(func.count())
        .select_from(Product)
        .where(Product.stock > 0, Product.stock <= threshold)
    ) or 0
    out_of_stock_count = db.scalar(
        select(func.count()).select_from(Product).where(Product.stock == 0)
    ) or 0

    low_stock_products = (
        db.scalars(
            select(Product)
            .options(joinedload(Product.category))
            .where(Product.stock <= threshold)
            .order_by(Product.stock.asc(), Product.name.asc())
            .limit(8)
        )
        .unique()
        .all()
    )
    recent_orders = (
        db.scalars(
            select(Order)
            .options(selectinload(Order.items), selectinload(Order.events))
            .order_by(Order.created_at.desc(), Order.id.desc())
            .limit(7)
        )
        .unique()
        .all()
    )

    return DashboardOut(
        total_customers=int(total_customers),
        total_products=int(total_products),
        total_categories=int(total_categories),
        total_orders=int(total_orders),
        pending_orders=status_counts.get(OrderStatus.PENDING, 0),
        completed_orders=status_counts.get(OrderStatus.DELIVERED, 0),
        cancelled_orders=status_counts.get(OrderStatus.CANCELLED, 0),
        total_revenue=total_revenue,
        low_stock_count=int(low_stock_count),
        out_of_stock_count=int(out_of_stock_count),
        low_stock_products=[ProductOut.model_validate(product) for product in low_stock_products],
        recent_orders=recent_orders,
        online_payments_enabled=stripe_service.online_payments_enabled(),
    )


def get_analytics(db: Session) -> AnalyticsOut:
    orders = (
        db.scalars(select(Order).options(selectinload(Order.items)).order_by(Order.created_at.asc()))
        .unique()
        .all()
    )
    valid_orders = [order for order in orders if order.status != OrderStatus.CANCELLED]

    # ---- Daily sales (last 14 days, including today) ----------------------
    today = utcnow().date()
    daily_map: dict[str, dict[str, float | int]] = {}
    for offset in range(13, -1, -1):
        key = (today - timedelta(days=offset)).isoformat()
        daily_map[key] = {"orders": 0, "revenue": Decimal("0.00")}
    for order in valid_orders:
        key = order.created_at.date().isoformat()
        if key in daily_map:
            daily_map[key]["orders"] += 1
            daily_map[key]["revenue"] += money(order.total)
    daily_sales = [
        DailySalesPoint(date=key, orders=int(values["orders"]), revenue=float(money(values["revenue"])))
        for key, values in daily_map.items()
    ]

    # ---- Monthly sales (last 12 months, including current month) ----------
    monthly_keys = _month_keys(12)
    monthly_map: dict[str, dict[str, float | int]] = {
        key: {"orders": 0, "revenue": Decimal("0.00")} for key in monthly_keys
    }
    for order in valid_orders:
        key = order.created_at.strftime("%Y-%m")
        if key in monthly_map:
            monthly_map[key]["orders"] += 1
            monthly_map[key]["revenue"] += money(order.total)
    monthly_sales = [
        MonthlySalesPoint(month=key, orders=int(values["orders"]), revenue=float(money(values["revenue"])))
        for key, values in monthly_map.items()
    ]

    # ---- Category lookup ---------------------------------------------------
    category_rows = db.execute(select(Category.id, Category.name)).all()
    category_names = {row[0]: row[1] for row in category_rows}
    product_category_rows = db.execute(select(Product.id, Product.category_id)).all()
    product_category = {row[0]: row[1] for row in product_category_rows}

    # ---- Best sellers and category sales ----------------------------------
    best: dict[tuple[int | None, str], dict] = {}
    category_totals: dict[str, dict] = {
        name: {"category_id": cid, "units": 0, "revenue": Decimal("0.00")}
        for cid, name in category_names.items()
    }
    other_totals = {"category_id": None, "units": 0, "revenue": Decimal("0.00")}

    for order in valid_orders:
        for item in order.items:
            revenue = money(item.line_total)
            key = (item.product_id, item.product_name)
            entry = best.setdefault(
                key, {"name": item.product_name, "image_url": item.product_image, "units": 0, "revenue": Decimal("0.00")}
            )
            entry["units"] += item.quantity
            entry["revenue"] += revenue

            category_id = product_category.get(item.product_id) if item.product_id else None
            if category_id is not None and category_id in category_names:
                bucket = category_totals[category_names[category_id]]
            else:
                bucket = other_totals
            bucket["units"] += item.quantity
            bucket["revenue"] += revenue

    best_sellers = [
        BestSellerOut(
            product_id=product_id,
            name=entry["name"],
            image_url=entry["image_url"],
            units_sold=int(entry["units"]),
            revenue=float(money(entry["revenue"])),
        )
        for (product_id, _name), entry in sorted(
            best.items(), key=lambda pair: (-pair[1]["units"], -pair[1]["revenue"], pair[1]["name"])
        )[:8]
    ]

    category_sales = [
        CategorySalesPoint(
            category_id=item["category_id"],
            category=name,
            units_sold=int(item["units"]),
            revenue=float(money(item["revenue"])),
        )
        for name, item in category_totals.items()
    ]
    if other_totals["units"] > 0:
        category_sales.append(
            CategorySalesPoint(
                category_id=None,
                category="Other / removed products",
                units_sold=int(other_totals["units"]),
                revenue=float(money(other_totals["revenue"])),
            )
        )
    category_sales.sort(key=lambda point: (-point.revenue, point.category))

    # ---- Customer statistics ----------------------------------------------
    customers = db.scalars(select(User).where(User.role == UserRole.CUSTOMER)).all()
    month_start = utcnow().replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    new_this_month = sum(1 for customer in customers if customer.created_at >= month_start)
    orders_per_customer: dict[int, int] = defaultdict(int)
    for order in valid_orders:
        orders_per_customer[order.user_id] += 1
    repeat_customers = sum(1 for count in orders_per_customer.values() if count > 1)
    total_revenue = sum((money(order.total) for order in valid_orders), Decimal("0.00"))
    total_valid_orders = len(valid_orders)

    customer_stats = CustomerStatsOut(
        total_customers=len(customers),
        new_this_month=int(new_this_month),
        customers_with_orders=len(orders_per_customer),
        repeat_customers=int(repeat_customers),
        average_order_value=float(money(total_revenue / total_valid_orders)) if total_valid_orders else 0.0,
        total_orders=total_valid_orders,
        total_revenue=float(money(total_revenue)),
    )

    return AnalyticsOut(
        daily_sales=daily_sales,
        monthly_sales=monthly_sales,
        best_sellers=best_sellers,
        category_sales=category_sales,
        customer_stats=customer_stats,
        generated_at=utcnow(),
    )
