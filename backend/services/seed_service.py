"""Seed ShopEase with realistic catalogue, users, reviews, coupons and orders.

Seeding runs once, at startup, when the products table is empty. All seeded rows
are real database records, so dashboard statistics and reports come from the DB.
"""
from __future__ import annotations

import json
import secrets
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from config import settings
from models import (
    STATUS_SEQUENCE,
    Category,
    Coupon,
    DiscountType,
    Order,
    OrderEvent,
    OrderItem,
    OrderStatus,
    Product,
    Review,
    User,
    UserRole,
    utcnow,
)
from services.coupon_service import calculate_coupon_discount
from services.notification_service import create_notification, notify_stock_level
from utils.security import hash_password
from utils.validators import money, slugify

DATA_FILE = Path(__file__).resolve().parents[1] / "data" / "seed_products.json"

CATEGORY_INFO = {
    "Electronics": "Smartphones, laptops and tablets for work, study and entertainment.",
    "Fashion": "Everyday clothing and statement outfits for men and women.",
    "Home & Kitchen": "Cookware, furniture and decor that make your home feel special.",
    "Beauty": "Skincare, makeup and fragrances for your daily routine.",
    "Footwear": "Sneakers, formal shoes and comfortable everyday pairs.",
    "Accessories": "Bags, watches, eyewear, jewellery and mobile add-ons.",
}

REVIEWER_NAMES = [
    ("Aarav Sharma", "aarav"),
    ("Maya Chen", "maya"),
    ("Liam Walker", "liam"),
    ("Sofia Garcia", "sofia"),
    ("Noah Patel", "noah"),
    ("Emma Wilson", "emma"),
]

REVIEW_TITLES = {
    5: ["Excellent buy", "Loved it", "Highly recommended", "Five stars"],
    4: ["Very good", "Great value", "Happy with it", "Good quality"],
    3: ["Decent product", "Does the job", "Okay for the price"],
    2: ["Could be better", "Not as expected"],
    1: ["Disappointed", "Would not recommend"],
}

REVIEW_COMMENTS = {
    "Electronics": [
        "Setup was quick and the performance feels smooth every day.",
        "Build quality is solid and it has worked reliably for my daily use.",
        "Good features for the price. Delivery arrived earlier than expected.",
    ],
    "Fashion": [
        "The fabric feels comfortable and the fit matches the size guide.",
        "Colour looks the same as the photos. Happy with this purchase.",
        "Stitching and finish are neat. A nice addition to my wardrobe.",
    ],
    "Home & Kitchen": [
        "Looks lovely at home and feels sturdy. Easy to clean too.",
        "This made my daily routine simpler. Good finish and solid build.",
        "Packed safely and arrived without damage. Works as described.",
    ],
    "Beauty": [
        "The texture feels gentle and the result is noticeable after a few uses.",
        "Lovely scent and packaging. Arrived sealed and well packed.",
        "Good value for the quantity. I will order this again.",
    ],
    "Footwear": [
        "Cushioning is comfortable for long walks and the grip is good.",
        "True to size and looks better in person. Happy with the purchase.",
        "Lightweight and easy to wear all day. Good finish.",
    ],
    "Accessories": [
        "Good finish and very useful every day. Looks more expensive than it costs.",
        "Matches the photos well and feels durable in daily use.",
        "Nice design and practical. Delivery was quick and safe.",
    ],
}

SAMPLE_ADDRESSES = [
    ("221B Market Street", "Austin", "Texas", "78701", "United States"),
    ("14 Lakeview Road", "Seattle", "Washington", "98101", "United States"),
    ("78 Maple Avenue", "Boston", "Massachusetts", "02108", "United States"),
    ("305 Sunset Boulevard", "Los Angeles", "California", "90012", "United States"),
    ("52 River Drive", "Chicago", "Illinois", "60601", "United States"),
    ("9 Garden Lane", "Denver", "Colorado", "80202", "United States"),
]

COUPON_INFO = {
    "WELCOME10": {
        "description": "10% off your order (max $20 off). Minimum spend $50.",
        "discount_type": DiscountType.PERCENTAGE,
        "discount_value": Decimal("10"),
        "min_order_amount": Decimal("50"),
        "max_discount": Decimal("20"),
        "days_valid": 90,
        "usage_limit": None,
        "is_active": True,
    },
    "SAVE20": {
        "description": "20% off orders over $150 (max $50 off).",
        "discount_type": DiscountType.PERCENTAGE,
        "discount_value": Decimal("20"),
        "min_order_amount": Decimal("150"),
        "max_discount": Decimal("50"),
        "days_valid": 60,
        "usage_limit": 500,
        "is_active": True,
    },
    "FLAT15": {
        "description": "$15 off orders of $100 or more.",
        "discount_type": DiscountType.FIXED,
        "discount_value": Decimal("15"),
        "min_order_amount": Decimal("100"),
        "max_discount": None,
        "days_valid": 45,
        "usage_limit": 200,
        "is_active": True,
    },
    "EXPIRED10": {
        "description": "Expired summer offer (kept to test coupon rejection).",
        "discount_type": DiscountType.PERCENTAGE,
        "discount_value": Decimal("10"),
        "min_order_amount": Decimal("0"),
        "max_discount": None,
        "days_valid": -2,
        "usage_limit": None,
        "is_active": True,
    },
}

# (days_ago, status, order_user_index, item_count, coupon_code)
ORDER_PLAN = [
    (74, OrderStatus.DELIVERED, 0, 2, "WELCOME10"),
    (68, OrderStatus.DELIVERED, 1, 1, None),
    (61, OrderStatus.DELIVERED, 2, 3, None),
    (54, OrderStatus.CANCELLED, 3, 1, None),
    (47, OrderStatus.DELIVERED, 4, 2, "SAVE20"),
    (41, OrderStatus.DELIVERED, 5, 1, None),
    (34, OrderStatus.DELIVERED, 1, 2, None),
    (29, OrderStatus.CANCELLED, 2, 2, None),
    (25, OrderStatus.DELIVERED, 3, 1, "FLAT15"),
    (20, OrderStatus.DELIVERED, 4, 2, None),
    (16, OrderStatus.DELIVERED, 0, 1, None),
    (12, OrderStatus.DELIVERED, 5, 2, "WELCOME10"),
    (9, OrderStatus.DELIVERED, 1, 1, None),
    (6, OrderStatus.SHIPPED, 2, 2, None),
    (4, OrderStatus.PROCESSING, 3, 1, "FLAT15"),
    (2, OrderStatus.CONFIRMED, 4, 2, None),
    (0, OrderStatus.PENDING, 0, 1, None),
    (1, OrderStatus.CANCELLED, 5, 1, None),
]


def _review_rating(source_rating: float, position: int) -> int:
    offsets = (0.5, 0.0, -0.5)
    return max(1, min(5, int(round(source_rating + offsets[position]))))


def _seed_users(db: Session) -> tuple[User, User, list[User]]:
    now = utcnow()
    admin = User(
        full_name="ShopEase Admin",
        username="admin",
        email="admin@shopease.com",
        hashed_password=hash_password("Admin@123"),
        phone="+1 555 010 1000",
        role=UserRole.ADMIN,
        is_active=True,
        created_at=now - timedelta(days=180),
        updated_at=now - timedelta(days=180),
    )
    demo = User(
        full_name="Demo Customer",
        username="demo",
        email="demo@shopease.com",
        hashed_password=hash_password("Demo@123"),
        phone="+1 555 010 1001",
        role=UserRole.CUSTOMER,
        is_active=True,
        created_at=now - timedelta(days=35),
        updated_at=now - timedelta(days=35),
    )
    db.add_all([admin, demo])

    reviewer_hash = hash_password("Reviewer@123")
    reviewers: list[User] = []
    for index, (full_name, username) in enumerate(REVIEWER_NAMES):
        joined = now - timedelta(days=150 - index * 21)
        reviewer = User(
            full_name=full_name,
            username=username,
            email=f"{username}@example.com",
            hashed_password=reviewer_hash,
            phone=f"+1 555 010 20{index + 1:02d}",
            role=UserRole.CUSTOMER,
            is_active=True,
            created_at=joined,
            updated_at=joined,
        )
        reviewers.append(reviewer)
        db.add(reviewer)
    db.flush()
    return admin, demo, reviewers


def seed_database(db: Session) -> None:
    if db.scalar(select(func.count()).select_from(Product)):
        return
    if not DATA_FILE.exists():
        raise RuntimeError(f"Seed data file not found: {DATA_FILE}")

    products_data = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    now = utcnow()
    admin, demo, reviewers = _seed_users(db)

    # ---------------- Categories -------------------------------------------
    first_image_by_category: dict[str, str] = {}
    for item in products_data:
        first_image_by_category.setdefault(item["category"], item["image_url"])

    categories: dict[str, Category] = {}
    for name, description in CATEGORY_INFO.items():
        category = Category(
            name=name,
            slug=slugify(name),
            description=description,
            image_url=first_image_by_category.get(name),
            created_at=now - timedelta(days=120),
            updated_at=now - timedelta(days=120),
        )
        categories[name] = category
        db.add(category)
    db.flush()

    # ---------------- Products and reviews ---------------------------------
    products: list[Product] = []
    for index, item in enumerate(products_data):
        created_at = now - timedelta(days=item["created_days_ago"], hours=(index * 5) % 20)
        product = Product(
            name=item["name"],
            description=item["description"],
            image_url=item["image_url"],
            category_id=categories[item["category"]].id,
            price=money(item["price"]),
            discount_price=money(item["discount_price"]) if item.get("discount_price") else None,
            stock=int(item["stock"]),
            rating=0.0,
            review_count=0,
            is_featured=bool(item.get("is_featured")),
            sales_count=int(item.get("sales_count", 0)),
            specifications=item.get("specifications") or {},
            created_at=created_at,
            updated_at=created_at,
        )
        db.add(product)
        products.append(product)
    db.flush()

    templates = REVIEW_COMMENTS
    for index, product in enumerate(products):
        category_name = products_data[index]["category"]
        source_rating = float(products_data[index].get("source_rating", 4.2))
        ratings: list[int] = []
        for position in range(3):
            reviewer = reviewers[(index + position) % len(reviewers)]
            rating = _review_rating(source_rating, position)
            ratings.append(rating)
            title = REVIEW_TITLES[rating][(index + position) % len(REVIEW_TITLES[rating])]
            comment = templates[category_name][(index + position) % len(templates[category_name])]
            if position == 1 and rating >= 4:
                comment += " I would recommend it to a friend."
            if position == 2 and rating == 3:
                comment += " Packaging could be a little better."
            created_at = min(now - timedelta(hours=2), product.created_at + timedelta(days=2 + position * 3))
            db.add(
                Review(
                    user_id=reviewer.id,
                    product_id=product.id,
                    rating=rating,
                    title=title,
                    comment=comment,
                    created_at=created_at,
                    updated_at=created_at,
                )
            )
        product.rating = round(sum(ratings) / len(ratings), 2)
        product.review_count = len(ratings)

    # ---------------- Coupons ----------------------------------------------
    coupons: dict[str, Coupon] = {}
    for code, info in COUPON_INFO.items():
        coupon = Coupon(
            code=code,
            description=info["description"],
            discount_type=info["discount_type"],
            discount_value=info["discount_value"],
            min_order_amount=info["min_order_amount"],
            max_discount=info["max_discount"],
            expires_at=now + timedelta(days=info["days_valid"]),
            is_active=info["is_active"],
            usage_limit=info["usage_limit"],
            used_count=0,
            created_at=now - timedelta(days=30),
            updated_at=now - timedelta(days=30),
        )
        coupons[code] = coupon
        db.add(coupon)
    db.flush()

    # ---------------- Historical orders ------------------------------------
    order_users = [demo, *reviewers]
    available = [product for product in products if product.stock >= 6 and product.discount_percent < 35]
    cursor = 0
    for plan_index, (days_ago, final_status, user_index, item_count, coupon_code) in enumerate(ORDER_PLAN):
        customer = order_users[user_index]
        if days_ago == 0:
            created_at = now - timedelta(minutes=95 + plan_index * 2)
        else:
            created_at = (now - timedelta(days=days_ago)).replace(
                hour=9 + (plan_index * 3) % 9, minute=(plan_index * 7) % 60, second=0, microsecond=0
            )

        chosen: list[tuple[Product, int]] = []
        attempts = 0
        while len(chosen) < item_count and attempts < len(available):
            product = available[cursor % len(available)]
            cursor += 13
            attempts += 1
            quantity = 1 + ((plan_index + len(chosen)) % 2)
            if final_status == OrderStatus.CANCELLED:
                quantity = 1
            if product.stock >= quantity + 2 and product not in [item[0] for item in chosen]:
                chosen.append((product, quantity))
        if not chosen:
            continue

        subtotal = money(sum((money(p.final_price) * qty for p, qty in chosen), Decimal("0.00")))
        discount = Decimal("0.00")
        applied_coupon = coupons.get(coupon_code) if coupon_code else None
        if applied_coupon is not None and applied_coupon.is_usable and subtotal >= money(applied_coupon.min_order_amount):
            discount = calculate_coupon_discount(applied_coupon, subtotal)
        else:
            applied_coupon = None
        net = money(subtotal - discount)
        delivery_fee = Decimal("0.00") if net >= money(settings.FREE_DELIVERY_THRESHOLD) else money(settings.DELIVERY_FEE)
        total = money(net + delivery_fee)

        # Build the timeline first so timestamps and events stay consistent.
        statuses: list[tuple[OrderStatus, timedelta, str]] = [
            (OrderStatus.PENDING, timedelta(0), "Order placed on ShopEase. Payment method: Cash on Delivery.")
        ]
        if final_status == OrderStatus.CANCELLED:
            if plan_index % 2 == 0:
                statuses.append((OrderStatus.CONFIRMED, timedelta(hours=5), "Order confirmed by the store."))
                statuses.append((OrderStatus.CANCELLED, timedelta(hours=22), "Cancelled by customer."))
            else:
                statuses.append((OrderStatus.CANCELLED, timedelta(hours=3), "Cancelled by customer."))
        else:
            offsets = {
                OrderStatus.CONFIRMED: timedelta(hours=4),
                OrderStatus.PROCESSING: timedelta(days=1),
                OrderStatus.SHIPPED: timedelta(days=2),
                OrderStatus.DELIVERED: timedelta(days=4),
            }
            for status_value in STATUS_SEQUENCE[1:]:
                statuses.append((status_value, offsets[status_value], ""))
                if status_value == final_status:
                    break

        final_time = created_at + statuses[-1][1]
        address, city, state, postal_code, country = SAMPLE_ADDRESSES[(plan_index + user_index) % len(SAMPLE_ADDRESSES)]
        order = Order(
            order_number=f"SE-{created_at.strftime('%Y%m%d')}-{secrets.token_hex(3).upper()}",
            user_id=customer.id,
            status=final_status,
            payment_method="cod",
            payment_status="paid" if final_status == OrderStatus.DELIVERED else "unpaid",
            subtotal=subtotal,
            discount=discount,
            coupon_id=applied_coupon.id if applied_coupon else None,
            coupon_code=applied_coupon.code if applied_coupon else None,
            delivery_fee=delivery_fee,
            total=total,
            customer_name=customer.full_name,
            email=customer.email,
            phone=customer.phone or "+1 555 010 1001",
            address=address,
            city=city,
            state=state,
            postal_code=postal_code,
            country=country,
            created_at=created_at,
            updated_at=final_time,
        )
        for status_value, offset, note in statuses:
            event_time = created_at + offset
            order.events.append(OrderEvent(status=status_value, note=note or None, created_at=event_time))
            if status_value == OrderStatus.CONFIRMED:
                order.confirmed_at = event_time
            elif status_value == OrderStatus.PROCESSING:
                order.processing_at = event_time
            elif status_value == OrderStatus.SHIPPED:
                order.shipped_at = event_time
            elif status_value == OrderStatus.DELIVERED:
                order.delivered_at = event_time
            elif status_value == OrderStatus.CANCELLED:
                order.cancelled_at = event_time

        for product, quantity in chosen:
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
            if final_status != OrderStatus.CANCELLED:
                product.stock -= quantity
                product.sales_count += quantity

        if applied_coupon is not None:
            applied_coupon.used_count += 1

        db.add(order)

    # ---------------- Welcome and low-stock notifications ------------------
    create_notification(
        db,
        demo.id,
        "Welcome to ShopEase",
        "Thanks for joining ShopEase. Explore our latest arrivals and use coupon WELCOME10 for 10% off your first order.",
        type_="account",
        link="/products",
    )
    low_stock = sorted((p for p in products if p.stock <= settings.LOW_STOCK_THRESHOLD), key=lambda p: p.stock)[:3]
    for product in low_stock:
        notify_stock_level(db, product, None, force=True)

    db.commit()
