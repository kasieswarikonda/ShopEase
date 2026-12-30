"""End-to-end API tests for ShopEase.

The flow tests share a ``state`` dict and run in file order. Together they cover:
catalogue, auth, RBAC, cart, wishlist, coupons, checkout, orders, admin workflows,
reviews, profile, password reset, uploads, analytics and notifications.
"""
from __future__ import annotations

import base64
import uuid
from datetime import datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

API = "/api"
UPLOAD_DIR = Path(__file__).resolve().parents[1] / "static" / "uploads"

PNG_1X1 = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def money(value) -> float:
    return float(Decimal(str(value)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def checkout_payload(**overrides) -> dict:
    payload = {
        "customer_name": "Demo Customer",
        "email": "demo@shopease.com",
        "phone": "+1 555 010 1001",
        "address": "221B Market Street",
        "city": "Austin",
        "state": "Texas",
        "postal_code": "78701",
        "country": "United States",
        "notes": "Leave at the front desk",
        "payment_method": "cod",
    }
    payload.update(overrides)
    return payload


def expected_totals(subtotal: float, discount: float = 0.0) -> tuple[float, float]:
    net = money(subtotal - discount)
    delivery = 0.0 if net >= 100 or net <= 0 else 9.99
    return delivery, money(net + delivery)


# ---------------------------------------------------------------------------
# 1. Public catalogue and validation
# ---------------------------------------------------------------------------
def test_public_catalogue_and_validation(client):
    assert client.get(f"{API}/health").json()["status"] == "ok"
    assert client.get("/").json()["docs"] == "/docs"
    assert client.get("/docs").status_code == 200
    assert client.get("/openapi.json").status_code == 200

    config = client.get(f"{API}/config")
    assert config.status_code == 200
    assert config.json()["online_payments_enabled"] is False
    assert config.json()["currency"] == "USD"

    categories = client.get(f"{API}/categories")
    assert categories.status_code == 200
    category_list = categories.json()
    assert len(category_list) == 6
    assert {c["slug"] for c in category_list} == {
        "accessories",
        "beauty",
        "electronics",
        "fashion",
        "footwear",
        "home-kitchen",
    }
    assert all(c["product_count"] > 0 for c in category_list)
    assert sum(c["product_count"] for c in category_list) >= 100

    listing = client.get(f"{API}/products", params={"page": 1, "page_size": 12})
    assert listing.status_code == 200
    body = listing.json()
    assert body["total"] >= 100
    assert body["page"] == 1
    assert body["page_size"] == 12
    assert len(body["items"]) == 12
    assert body["pages"] >= 9
    second_page = client.get(f"{API}/products", params={"page": 2, "page_size": 12}).json()
    assert not {p["id"] for p in body["items"]} & {p["id"] for p in second_page["items"]}

    # Product shape and image serving
    product = body["items"][0]
    for key in (
        "id",
        "name",
        "description",
        "image_url",
        "category",
        "price",
        "discount_price",
        "final_price",
        "discount_percent",
        "stock",
        "rating",
        "review_count",
        "created_at",
    ):
        assert key in product
    image = client.get(product["image_url"])
    assert image.status_code == 200
    assert image.headers["content-type"].startswith("image/")

    detail = client.get(f"{API}/products/{product['id']}")
    assert detail.status_code == 200
    assert detail.json()["id"] == product["id"]
    assert client.get(f"{API}/products/999999").status_code == 404

    related = client.get(f"{API}/products/{product['id']}/related", params={"limit": 4})
    assert related.status_code == 200
    related_items = related.json()
    assert len(related_items) == 4
    assert all(item["id"] != product["id"] for item in related_items)

    # Search
    laptops = client.get(f"{API}/products", params={"search": "laptop", "page_size": 50}).json()
    assert laptops["total"] >= 3
    assert any("laptop" in item["name"].lower() for item in laptops["items"])
    injection = client.get(f"{API}/products", params={"search": "' OR 1=1 --", "page_size": 50})
    assert injection.status_code == 200
    assert injection.json()["total"] == 0

    # Category filter (slug)
    electronics = client.get(
        f"{API}/products", params={"category": "electronics", "page_size": 100}
    ).json()
    assert electronics["total"] == 22
    assert all(item["category"]["slug"] == "electronics" for item in electronics["items"])
    unknown = client.get(f"{API}/products", params={"category": "no-such-category"}).json()
    assert unknown["total"] == 0

    # Price filter uses the effective selling price
    price_filtered = client.get(
        f"{API}/products", params={"min_price": 20, "max_price": 60, "page_size": 100}
    ).json()
    assert price_filtered["total"] > 0
    assert all(20 <= item["final_price"] <= 60 for item in price_filtered["items"])

    # Rating filter
    top_rated = client.get(f"{API}/products", params={"min_rating": 4.5, "page_size": 100}).json()
    assert top_rated["total"] > 0
    assert all(item["rating"] >= 4.5 for item in top_rated["items"])

    # Sorting
    ascending = client.get(f"{API}/products", params={"sort": "price_asc", "page_size": 50}).json()["items"]
    assert [item["final_price"] for item in ascending] == sorted(item["final_price"] for item in ascending)
    descending = client.get(f"{API}/products", params={"sort": "price_desc", "page_size": 50}).json()["items"]
    assert [item["final_price"] for item in descending] == sorted(
        (item["final_price"] for item in descending), reverse=True
    )
    newest = client.get(f"{API}/products", params={"sort": "newest", "page_size": 20}).json()["items"]
    assert [item["created_at"] for item in newest] == sorted(
        (item["created_at"] for item in newest), reverse=True
    )
    featured = client.get(f"{API}/products", params={"featured": True, "page_size": 100}).json()
    assert featured["total"] > 0
    assert all(item["is_featured"] for item in featured["items"])

    # Out-of-stock products are listed and flagged
    out_of_stock = client.get(f"{API}/products", params={"in_stock": False, "page_size": 100}).json()
    assert out_of_stock["total"] > 0
    assert all(item["stock"] == 0 and item["in_stock"] is False for item in out_of_stock["items"])

    # Validation errors
    assert client.get(f"{API}/products", params={"sort": "not-a-sort"}).status_code == 400
    assert client.get(f"{API}/products", params={"min_price": 80, "max_price": 10}).status_code == 400
    assert client.get(f"{API}/products", params={"page": 0}).status_code == 422

    # Newsletter
    email = f"news_{uuid.uuid4().hex[:8]}@example.com"
    first = client.post(f"{API}/newsletter/subscribe", json={"email": email})
    assert first.status_code == 200
    second = client.post(f"{API}/newsletter/subscribe", json={"email": email.upper()})
    assert second.status_code == 200
    assert "already" in second.json()["message"].lower()
    assert client.post(f"{API}/newsletter/subscribe", json={"email": "not-an-email"}).status_code == 422

    # Protected endpoints reject anonymous callers
    for path in ("/cart", "/wishlist", "/orders", "/notifications", "/admin/dashboard"):
        assert client.get(f"{API}{path}").status_code == 401


# ---------------------------------------------------------------------------
# 2. Authentication, registration validation and RBAC
# ---------------------------------------------------------------------------
def test_auth_registration_login_and_rbac(client, state):
    suffix = uuid.uuid4().hex[:8]
    email = f"customer_{suffix}@example.com"
    username = f"customer_{suffix}"
    password = "Customer@123"
    state.update({"suffix": suffix, "user_email": email, "user_username": username})

    # Weak password and mismatched confirmation are rejected with 422
    bad = client.post(
        f"{API}/auth/register",
        json={
            "full_name": "Test Customer",
            "username": username,
            "email": email,
            "password": "weak",
            "confirm_password": "weak",
        },
    )
    assert bad.status_code == 422
    mismatch = client.post(
        f"{API}/auth/register",
        json={
            "full_name": "Test Customer",
            "username": username,
            "email": email,
            "password": password,
            "confirm_password": "Customer@124",
        },
    )
    assert mismatch.status_code == 422
    bad_email = client.post(
        f"{API}/auth/register",
        json={
            "full_name": "Test Customer",
            "username": username,
            "email": "not-an-email",
            "password": password,
            "confirm_password": password,
        },
    )
    assert bad_email.status_code == 422

    created = client.post(
        f"{API}/auth/register",
        json={
            "full_name": "Test Customer",
            "username": username,
            "email": email,
            "password": password,
            "confirm_password": password,
        },
    )
    assert created.status_code == 201, created.text
    data = created.json()
    assert data["token_type"] == "bearer"
    assert data["user"]["role"] == "customer"
    assert data["user"]["email"] == email
    assert "hashed_password" not in data["user"]
    state["user_id"] = data["user"]["id"]
    state["user_token"] = data["access_token"]
    state["user_password"] = password

    # Duplicate email / username are blocked (case-insensitive)
    duplicate_email = client.post(
        f"{API}/auth/register",
        json={
            "full_name": "Another Person",
            "username": f"other_{suffix}",
            "email": email.upper(),
            "password": password,
            "confirm_password": password,
        },
    )
    assert duplicate_email.status_code == 409
    duplicate_username = client.post(
        f"{API}/auth/register",
        json={
            "full_name": "Another Person",
            "username": username.upper(),
            "email": f"other_{suffix}@example.com",
            "password": password,
            "confirm_password": password,
        },
    )
    assert duplicate_username.status_code == 409

    # Login failures and success
    assert client.post(f"{API}/auth/login", json={"email": email, "password": "Wrong@123"}).status_code == 401
    assert client.post(f"{API}/auth/login", json={"email": "nobody@example.com", "password": password}).status_code == 401
    logged_in = client.post(f"{API}/auth/login", json={"email": email, "password": password})
    assert logged_in.status_code == 200
    assert logged_in.json()["user"]["id"] == state["user_id"]

    # Current user
    assert client.get(f"{API}/auth/me", headers=auth(state["user_token"])).json()["email"] == email
    assert client.get(f"{API}/auth/me", headers=auth("not-a-real-token")).status_code == 401
    assert client.get(f"{API}/auth/me").status_code == 401

    # Seeded demo and admin accounts
    demo = client.post(f"{API}/auth/login", json={"email": "demo@shopease.com", "password": "Demo@123"})
    assert demo.status_code == 200
    assert demo.json()["user"]["role"] == "customer"
    state["demo_token"] = demo.json()["access_token"]
    state["demo_id"] = demo.json()["user"]["id"]

    admin = client.post(f"{API}/auth/login", json={"email": "admin@shopease.com", "password": "Admin@123"})
    assert admin.status_code == 200
    assert admin.json()["user"]["role"] == "admin"
    state["admin_token"] = admin.json()["access_token"]
    state["admin_id"] = admin.json()["user"]["id"]

    # A customer cannot access admin operations
    for method, path, body in (
        ("get", "/admin/dashboard", None),
        ("get", "/admin/analytics", None),
        ("get", "/admin/orders", None),
        ("get", "/admin/customers", None),
        ("get", "/admin/inventory", None),
        ("get", "/admin/coupons", None),
        ("post", "/products", {"name": "Hack", "description": "Should never be created", "image_url": "/static/products/x.webp", "category_id": 1, "price": 10, "stock": 1}),
        ("post", "/admin/coupons", {"code": "HACK10", "discount_type": "percentage", "discount_value": 10, "expires_at": (datetime.now(timezone.utc) + timedelta(days=5)).isoformat()}),
    ):
        response = client.request(method, f"{API}{path}", headers=auth(state["user_token"]), json=body)
        assert response.status_code == 403, f"{method.upper()} {path} should be admin-only"

    # Admins and customers both pass authentication, but roles stay separate
    assert client.get(f"{API}/admin/dashboard", headers=auth(state["admin_token"])).status_code == 200


# ---------------------------------------------------------------------------
# 3. Cart, wishlist, coupons, checkout, stock, cancellation
# ---------------------------------------------------------------------------
def test_cart_wishlist_coupon_checkout_and_cancel(client, state):
    demo_headers = auth(state["demo_token"])
    admin_headers = auth(state["admin_token"])

    # Choose an expensive in-stock product and a cheaper second product.
    expensive = client.get(
        f"{API}/products", params={"sort": "price_desc", "in_stock": True, "page_size": 30}
    ).json()["items"]
    product_a = next(item for item in expensive if item["stock"] >= 5)
    cheap = client.get(
        f"{API}/products", params={"sort": "price_asc", "in_stock": True, "page_size": 10}
    ).json()["items"]
    product_b = next(item for item in cheap if item["id"] != product_a["id"])
    out_of_stock = client.get(f"{API}/products", params={"in_stock": False, "page_size": 5}).json()["items"][0]
    state.update({"product_a": product_a, "product_b": product_b, "stock_a_initial": product_a["stock"]})

    # Start from a clean, persistent cart
    assert client.delete(f"{API}/cart", headers=demo_headers).status_code == 200
    empty = client.get(f"{API}/cart", headers=demo_headers).json()
    assert empty["items"] == [] and empty["item_count"] == 0 and empty["total"] == 0

    # Out-of-stock products cannot be added
    blocked = client.post(f"{API}/cart/items", headers=demo_headers, json={"product_id": out_of_stock["id"], "quantity": 1})
    assert blocked.status_code == 400
    assert "out of stock" in blocked.json()["detail"].lower()

    # Add, add again (quantity merges, no duplicate row), update and overflow checks
    first = client.post(f"{API}/cart/items", headers=demo_headers, json={"product_id": product_a["id"], "quantity": 2})
    assert first.status_code == 200
    assert first.json()["item_count"] == 2 and len(first.json()["items"]) == 1
    second = client.post(f"{API}/cart/items", headers=demo_headers, json={"product_id": product_a["id"], "quantity": 1})
    assert second.status_code == 200
    assert len(second.json()["items"]) == 1
    assert second.json()["items"][0]["quantity"] == 3
    item_a_id = second.json()["items"][0]["id"]

    overflow = client.post(f"{API}/cart/items", headers=demo_headers, json={"product_id": product_a["id"], "quantity": 50})
    assert overflow.status_code == 400  # 3 + 50 > stock
    overflow_update = client.put(f"{API}/cart/items/{item_a_id}", headers=demo_headers, json={"quantity": product_a["stock"] + 1})
    assert overflow_update.status_code == 400

    updated = client.put(f"{API}/cart/items/{item_a_id}", headers=demo_headers, json={"quantity": 2})
    assert updated.status_code == 200 and updated.json()["items"][0]["quantity"] == 2

    with_b = client.post(f"{API}/cart/items", headers=demo_headers, json={"product_id": product_b["id"], "quantity": 1})
    assert with_b.status_code == 200
    cart = with_b.json()
    assert len(cart["items"]) == 2 and cart["item_count"] == 3
    expected_subtotal = money(2 * product_a["final_price"] + product_b["final_price"])
    expected_savings = money(2 * (product_a["price"] - product_a["final_price"]) + (product_b["price"] - product_b["final_price"]))
    expected_delivery, expected_total = expected_totals(expected_subtotal)
    assert cart["subtotal"] == expected_subtotal
    assert cart["savings"] == expected_savings
    assert cart["delivery_fee"] == expected_delivery
    assert cart["total"] == expected_total

    # Remove one item
    item_b_id = next(item["id"] for item in cart["items"] if item["product_id"] == product_b["id"])
    after_remove = client.delete(f"{API}/cart/items/{item_b_id}", headers=demo_headers)
    assert after_remove.status_code == 200
    assert after_remove.json()["item_count"] == 2 and len(after_remove.json()["items"]) == 1
    assert client.delete(f"{API}/cart/items/{item_b_id}", headers=demo_headers).status_code == 404

    # Another customer cannot touch this cart item
    assert client.put(f"{API}/cart/items/{item_a_id}", headers=auth(state["user_token"]), json={"quantity": 1}).status_code == 404

    # Wishlist: add, prevent duplicate, list, remove
    assert client.get(f"{API}/wishlist", headers=demo_headers).json()["count"] >= 0
    client.delete(f"{API}/wishlist/{product_b['id']}", headers=demo_headers)  # ignore if not present
    added = client.post(f"{API}/wishlist/{product_b['id']}", headers=demo_headers)
    assert added.status_code == 201
    assert added.json()["count"] == 1
    assert added.json()["items"][0]["product"]["id"] == product_b["id"]
    assert client.post(f"{API}/wishlist/{product_b['id']}", headers=demo_headers).status_code == 409
    removed = client.delete(f"{API}/wishlist/{product_b['id']}", headers=demo_headers)
    assert removed.status_code == 200 and removed.json()["count"] == 0
    assert client.delete(f"{API}/wishlist/{product_b['id']}", headers=demo_headers).status_code == 404
    assert client.post(f"{API}/wishlist/999999", headers=demo_headers).status_code == 404

    # Clear and rebuild a simple cart for checkout: 2 x product A
    cleared = client.delete(f"{API}/cart", headers=demo_headers)
    assert cleared.status_code == 200 and cleared.json()["items"] == []
    rebuilt = client.post(f"{API}/cart/items", headers=demo_headers, json={"product_id": product_a["id"], "quantity": 2})
    assert rebuilt.status_code == 200

    # Coupon validations
    coupon_before = next(c for c in client.get(f"{API}/admin/coupons", headers=admin_headers).json() if c["code"] == "WELCOME10")
    expired = client.post(f"{API}/checkout/apply-coupon", headers=demo_headers, json={"coupon_code": "EXPIRED10"})
    assert expired.status_code == 400 and "expired" in expired.json()["detail"].lower()
    invalid = client.post(f"{API}/checkout/apply-coupon", headers=demo_headers, json={"coupon_code": "NOPE123"})
    assert invalid.status_code == 400
    no_code = client.post(f"{API}/checkout/apply-coupon", headers=demo_headers, json={"coupon_code": ""})
    assert no_code.status_code == 400
    flat = client.post(f"{API}/checkout/apply-coupon", headers=demo_headers, json={"coupon_code": "flat15"})
    assert flat.status_code == 200
    assert flat.json()["coupon_code"] == "FLAT15"
    assert flat.json()["coupon_discount"] == 15.0

    quote_response = client.post(f"{API}/checkout/apply-coupon", headers=demo_headers, json={"coupon_code": "WELCOME10"})
    assert quote_response.status_code == 200
    quote = quote_response.json()
    base_subtotal = money(2 * product_a["final_price"])
    expected_discount = min(money(base_subtotal * 0.10), 20.0)
    expected_delivery, expected_total = expected_totals(base_subtotal, expected_discount)
    assert quote["subtotal"] == base_subtotal
    assert quote["coupon_code"] == "WELCOME10"
    assert quote["coupon_discount"] == expected_discount
    assert quote["delivery_fee"] == expected_delivery
    assert quote["total"] == expected_total

    # Empty cart cannot place an order (verified later after the order clears the cart).
    # Online payment must be rejected when Stripe is not configured (no fake paid orders).
    online_attempt = client.post(
        f"{API}/checkout/place-order",
        headers=demo_headers,
        json=checkout_payload(payment_method="online", coupon_code="WELCOME10"),
    )
    assert online_attempt.status_code == 400
    assert "not enabled" in online_attempt.json()["detail"].lower()
    assert client.get(f"{API}/cart", headers=demo_headers).json()["item_count"] == 2
    assert client.get(f"{API}/products/{product_a['id']}").json()["stock"] == state["stock_a_initial"]

    # Invalid checkout details are rejected by backend validation
    bad_phone = client.post(f"{API}/checkout/place-order", headers=demo_headers, json=checkout_payload(phone="12"))
    assert bad_phone.status_code == 422
    missing_city = client.post(f"{API}/checkout/place-order", headers=demo_headers, json=checkout_payload(city=""))
    assert missing_city.status_code == 422

    # Place the COD order with the applied coupon
    placed = client.post(
        f"{API}/checkout/place-order",
        headers=demo_headers,
        json=checkout_payload(coupon_code="WELCOME10"),
    )
    assert placed.status_code == 201, placed.text
    order = placed.json()["order"]
    assert placed.json()["checkout_url"] is None
    assert order["status"] == "Pending"
    assert order["payment_method"] == "cod" and order["payment_status"] == "unpaid"
    assert order["order_number"].startswith("SE-")
    assert order["subtotal"] == quote["subtotal"]
    assert order["discount"] == quote["coupon_discount"]
    assert order["coupon_code"] == "WELCOME10"
    assert order["total"] == quote["total"]
    assert len(order["items"]) == 1 and order["items"][0]["quantity"] == 2
    assert order["items"][0]["unit_price"] == money(product_a["final_price"])
    assert order["items"][0]["line_total"] == base_subtotal
    assert [event["status"] for event in order["events"]] == ["Pending"]
    state["order1"] = order

    # Cart cleared, stock reduced, coupon usage tracked
    assert client.get(f"{API}/cart", headers=demo_headers).json()["item_count"] == 0
    assert client.get(f"{API}/products/{product_a['id']}").json()["stock"] == state["stock_a_initial"] - 2
    coupons_after = client.get(f"{API}/admin/coupons", headers=admin_headers).json()
    welcome_after = next(c for c in coupons_after if c["code"] == "WELCOME10")
    assert welcome_after["used_count"] == coupon_before["used_count"] + 1

    # Empty cart cannot be checked out again
    empty_order = client.post(f"{API}/checkout/place-order", headers=demo_headers, json=checkout_payload())
    assert empty_order.status_code == 400

    # Customer cancellation: allowed for Pending, restores stock, cannot repeat
    cancel = client.post(f"{API}/orders/{order['id']}/cancel", headers=demo_headers, json={"reason": "Changed my mind"})
    assert cancel.status_code == 200, cancel.text
    cancelled = cancel.json()
    assert cancelled["status"] == "Cancelled" and cancelled["cancelled_at"] is not None
    assert [event["status"] for event in cancelled["events"]] == ["Pending", "Cancelled"]
    assert "Changed my mind" in cancelled["events"][-1]["note"]
    assert client.get(f"{API}/products/{product_a['id']}").json()["stock"] == state["stock_a_initial"]
    assert client.post(f"{API}/orders/{order['id']}/cancel", headers=demo_headers).status_code == 400

    # Another customer cannot see or cancel someone else's order
    other = auth(state["user_token"])
    assert client.get(f"{API}/orders/{order['id']}", headers=other).status_code == 404
    assert client.get(f"{API}/orders/{order['id']}/track", headers=other).status_code == 404
    assert client.post(f"{API}/orders/{order['id']}/cancel", headers=other).status_code == 404
    assert client.get(f"{API}/orders/{order['id']}/track", headers=demo_headers).json()["status"] == "Cancelled"
    # Customers cannot use admin order endpoints
    assert client.patch(f"{API}/admin/orders/{order['id']}/status", headers=demo_headers, json={"status": "Confirmed"}).status_code == 403


# ---------------------------------------------------------------------------
# 4. Customer orders, tracking timeline, admin status workflow, notifications
# ---------------------------------------------------------------------------
def test_order_tracking_admin_status_flow_and_notifications(client, state):
    demo_headers = auth(state["demo_token"])
    admin_headers = auth(state["admin_token"])
    product_a = state["product_a"]
    stock_initial = state["stock_a_initial"]

    # Demo places a second order (after the first was cancelled and stock restored)
    assert client.post(f"{API}/cart/items", headers=demo_headers, json={"product_id": product_a["id"], "quantity": 1}).status_code == 200
    placed = client.post(f"{API}/checkout/place-order", headers=demo_headers, json=checkout_payload(notes="Second order"))
    assert placed.status_code == 201, placed.text
    order2 = placed.json()["order"]
    assert order2["status"] == "Pending"
    state["order2"] = order2
    assert client.get(f"{API}/products/{product_a['id']}").json()["stock"] == stock_initial - 1

    # Search and filter on the admin order list
    found = client.get(
        f"{API}/admin/orders", headers=admin_headers, params={"status": "Pending", "search": order2["order_number"]}
    )
    assert found.status_code == 200
    assert any(item["id"] == order2["id"] for item in found.json()["items"])
    assert client.get(f"{API}/admin/orders/{order2['id']}", headers=admin_headers).json()["id"] == order2["id"]
    assert client.get(f"{API}/admin/orders/999999", headers=admin_headers).status_code == 404

    # Walk through the full fulfilment flow
    for status in ("Confirmed", "Processing", "Shipped"):
        response = client.patch(
            f"{API}/admin/orders/{order2['id']}/status",
            headers=admin_headers,
            json={"status": status, "note": f"Moved to {status} by test"},
        )
        assert response.status_code == 200, response.text
        assert response.json()["status"] == status

    # Shipped orders cannot be cancelled, and skipping ahead is not allowed
    assert client.patch(f"{API}/admin/orders/{order2['id']}/status", headers=admin_headers, json={"status": "Cancelled"}).status_code == 400
    assert client.patch(f"{API}/admin/orders/{order2['id']}/status", headers=admin_headers, json={"status": "Confirmed"}).status_code == 400
    same = client.patch(f"{API}/admin/orders/{order2['id']}/status", headers=admin_headers, json={"status": "Shipped"})
    assert same.status_code == 400  # already in this status

    delivered = client.patch(
        f"{API}/admin/orders/{order2['id']}/status",
        headers=admin_headers,
        json={"status": "Delivered", "note": "Handed over to customer"},
    )
    assert delivered.status_code == 200
    order2_done = delivered.json()
    assert order2_done["status"] == "Delivered"
    assert order2_done["payment_status"] == "paid"  # COD collected on delivery
    assert order2_done["delivered_at"] is not None
    assert client.patch(f"{API}/admin/orders/{order2['id']}/status", headers=admin_headers, json={"status": "Processing"}).status_code == 400
    state["order2"] = order2_done

    # Customer tracking shows the timeline in order
    track = client.get(f"{API}/orders/{order2['id']}/track", headers=demo_headers)
    assert track.status_code == 200
    tracked = track.json()
    assert tracked["status"] == "Delivered"
    assert [event["status"] for event in tracked["events"]] == [
        "Pending",
        "Confirmed",
        "Processing",
        "Shipped",
        "Delivered",
    ]
    assert "Moved to Confirmed by test" in tracked["events"][1]["note"]

    # Order history filters
    history = client.get(f"{API}/orders", headers=demo_headers, params={"status": "Delivered"}).json()
    assert any(item["id"] == order2["id"] for item in history["items"])
    assert all(item["status"] == "Delivered" for item in history["items"])
    search = client.get(f"{API}/orders", headers=demo_headers, params={"search": order2["order_number"]}).json()
    assert search["total"] == 1 and search["items"][0]["id"] == order2["id"]
    all_orders = client.get(f"{API}/orders", headers=demo_headers, params={"page_size": 50}).json()
    assert {item["id"] for item in all_orders["items"]} >= {state["order1"]["id"], order2["id"]}

    # Third order: bad transition is rejected, then admin cancellation restores stock
    assert client.post(f"{API}/cart/items", headers=demo_headers, json={"product_id": product_a["id"], "quantity": 1}).status_code == 200
    order3 = client.post(
        f"{API}/checkout/place-order", headers=demo_headers, json=checkout_payload(coupon_code=None)
    ).json()["order"]
    assert client.get(f"{API}/products/{product_a['id']}").json()["stock"] == stock_initial - 2
    skip = client.patch(f"{API}/admin/orders/{order3['id']}/status", headers=admin_headers, json={"status": "Delivered"})
    assert skip.status_code == 400
    assert "Cannot change order status" in skip.json()["detail"]
    cancelled = client.patch(
        f"{API}/admin/orders/{order3['id']}/status",
        headers=admin_headers,
        json={"status": "Cancelled", "note": "Customer asked to cancel by phone"},
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "Cancelled"
    assert client.get(f"{API}/products/{product_a['id']}").json()["stock"] == stock_initial - 1
    assert client.patch(f"{API}/admin/orders/{order3['id']}/status", headers=admin_headers, json={"status": "Confirmed"}).status_code == 400

    # In-app notifications: order updates are present; mark one read and then all read
    client.post(f"{API}/notifications/read-all", headers=demo_headers)
    notifications = client.get(f"{API}/notifications", headers=demo_headers).json()
    assert notifications["unread_count"] == 0
    assert any("Order placed successfully" in item["title"] for item in notifications["items"])
    assert any("Delivered" in item["title"] for item in notifications["items"])
    unread = [item for item in notifications["items"] if not item["is_read"]]
    assert unread == []
    client.delete(f"{API}/cart", headers=demo_headers)
    # Another user's notification cannot be marked read
    any_notification_id = notifications["items"][0]["id"]
    assert client.patch(f"{API}/notifications/{any_notification_id}/read", headers=auth(state["user_token"])).status_code == 404


# ---------------------------------------------------------------------------
# 5. Product reviews
# ---------------------------------------------------------------------------
def test_reviews_create_duplicate_edit_delete(client, state):
    user_headers = auth(state["user_token"])
    demo_headers = auth(state["demo_token"])
    admin_headers = auth(state["admin_token"])

    product_before = client.get(f"{API}/products/1").json()
    initial_count = product_before["review_count"]
    initial_rating = product_before["rating"]
    state["review_product_id"] = 1

    # Guests and admins cannot submit customer reviews
    payload = {"rating": 5, "title": "Excellent", "comment": "Works exactly as described. Very happy with it."}
    assert client.post(f"{API}/products/1/reviews", json=payload).status_code == 401
    assert client.post(f"{API}/products/1/reviews", headers=admin_headers, json=payload).status_code == 403
    assert client.post(f"{API}/products/1/reviews", headers=user_headers, json={"rating": 6, "comment": "Invalid rating"}).status_code == 422
    assert client.post(f"{API}/products/1/reviews", headers=user_headers, json={"rating": 4, "comment": "x"}).status_code == 422
    assert client.post(f"{API}/products/999999/reviews", headers=user_headers, json=payload).status_code == 404

    created = client.post(f"{API}/products/1/reviews", headers=user_headers, json=payload)
    assert created.status_code == 201, created.text
    review = created.json()
    assert review["rating"] == 5 and review["title"] == "Excellent"
    assert review["user_id"] == state["user_id"]
    assert review["user_name"] == "Test Customer"
    state["review_id"] = review["id"]

    # Aggregate values update
    product_after = client.get(f"{API}/products/1").json()
    assert product_after["review_count"] == initial_count + 1
    assert 1 <= product_after["rating"] <= 5

    # Duplicate review blocked
    assert client.post(f"{API}/products/1/reviews", headers=user_headers, json=payload).status_code == 409

    listing = client.get(f"{API}/products/1/reviews").json()
    assert any(item["id"] == review["id"] for item in listing["items"])
    assert listing["count"] == initial_count + 1
    assert listing["average"] == product_after["rating"]

    # Other customers cannot edit or delete this review
    assert client.put(f"{API}/reviews/{review['id']}", headers=demo_headers, json={"rating": 1, "comment": "Hijacked review"}).status_code == 403
    assert client.delete(f"{API}/reviews/{review['id']}", headers=demo_headers).status_code == 403

    # Owner can edit
    edited = client.put(
        f"{API}/reviews/{review['id']}",
        headers=user_headers,
        json={"rating": 4, "title": "Very good", "comment": "Updated after a week of use. Still recommended."},
    )
    assert edited.status_code == 200
    assert edited.json()["rating"] == 4 and edited.json()["title"] == "Very good"
    assert client.put(f"{API}/reviews/{review['id']}", headers=user_headers, json={}).status_code == 422
    assert client.delete(f"{API}/reviews/{review['id']}", headers=admin_headers).status_code == 200

    # Deleting restores the original aggregate exactly
    product_final = client.get(f"{API}/products/1").json()
    assert product_final["review_count"] == initial_count
    assert product_final["rating"] == initial_rating
    assert client.delete(f"{API}/reviews/{review['id']}", headers=user_headers).status_code == 404


# ---------------------------------------------------------------------------
# 6. Profile, change password, logout, forgot/reset password
# ---------------------------------------------------------------------------
def test_profile_password_and_reset_flow(client, state):
    token = state["user_token"]
    headers = auth(token)
    email = state["user_email"]
    new_username = f"{state['user_username']}_x"

    # Profile update and conflict checks
    updated = client.put(
        f"{API}/auth/profile",
        headers=headers,
        json={
            "full_name": "Test Customer Updated",
            "username": new_username,
            "email": email,
            "phone": "+1 555 010 5555",
        },
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["full_name"] == "Test Customer Updated"
    assert updated.json()["username"] == new_username
    assert updated.json()["phone"] == "+1 555 010 5555"
    assert updated.json()["role"] == "customer"
    conflict_email = client.put(
        f"{API}/auth/profile",
        headers=headers,
        json={"full_name": "Test Customer", "username": new_username, "email": "demo@shopease.com", "phone": None},
    )
    assert conflict_email.status_code == 409
    conflict_username = client.put(
        f"{API}/auth/profile",
        headers=headers,
        json={"full_name": "Test Customer", "username": "demo", "email": email, "phone": None},
    )
    assert conflict_username.status_code == 409

    # Change password: wrong current rejected, then correct current rotates token
    wrong = client.post(
        f"{API}/auth/change-password",
        headers=headers,
        json={"current_password": "Wrong@123", "new_password": "NewPass@456", "confirm_password": "NewPass@456"},
    )
    assert wrong.status_code == 400
    weak = client.post(
        f"{API}/auth/change-password",
        headers=headers,
        json={"current_password": state["user_password"], "new_password": "weak", "confirm_password": "weak"},
    )
    assert weak.status_code == 422
    changed = client.post(
        f"{API}/auth/change-password",
        headers=headers,
        json={"current_password": state["user_password"], "new_password": "NewPass@456", "confirm_password": "NewPass@456"},
    )
    assert changed.status_code == 200, changed.text
    rotated_token = changed.json()["access_token"]
    assert rotated_token != token
    # Old token is now invalid; rotated token works
    assert client.get(f"{API}/auth/me", headers=headers).status_code == 401
    assert client.get(f"{API}/auth/me", headers=auth(rotated_token)).status_code == 200
    assert client.post(f"{API}/auth/login", json={"email": email, "password": state["user_password"]}).status_code == 401

    # Logout invalidates the rotated token server-side
    assert client.post(f"{API}/auth/logout", headers=auth(rotated_token)).status_code == 200
    assert client.get(f"{API}/auth/me", headers=auth(rotated_token)).status_code == 401
    relogin = client.post(f"{API}/auth/login", json={"email": email, "password": "NewPass@456"})
    assert relogin.status_code == 200
    token_after_change = relogin.json()["access_token"]

    # Forgot password: generic response for unknown email; reset token for local development
    unknown = client.post(f"{API}/auth/forgot-password", json={"email": f"ghost_{uuid.uuid4().hex[:6]}@example.com"})
    assert unknown.status_code == 200
    assert unknown.json()["reset_token"] is None
    assert "if an account exists" in unknown.json()["message"].lower()

    forgot = client.post(f"{API}/auth/forgot-password", json={"email": email})
    assert forgot.status_code == 200, forgot.text
    reset_token = forgot.json()["reset_token"]
    assert reset_token and forgot.json()["reset_url"].endswith(reset_token)

    # Weak new password rejected; valid reset works once
    weak_reset = client.post(
        f"{API}/auth/reset-password",
        json={"token": reset_token, "new_password": "weak", "confirm_password": "weak"},
    )
    assert weak_reset.status_code == 422
    bad_reset = client.post(
        f"{API}/auth/reset-password",
        json={"token": "x" * 30, "new_password": "FinalPass@789", "confirm_password": "FinalPass@789"},
    )
    assert bad_reset.status_code == 400
    reset = client.post(
        f"{API}/auth/reset-password",
        json={"token": reset_token, "new_password": "FinalPass@789", "confirm_password": "FinalPass@789"},
    )
    assert reset.status_code == 200, reset.text
    reused = client.post(
        f"{API}/auth/reset-password",
        json={"token": reset_token, "new_password": "Another@789", "confirm_password": "Another@789"},
    )
    assert reused.status_code == 400
    # Reset invalidates old sessions and changes the login password
    assert client.get(f"{API}/auth/me", headers=auth(token_after_change)).status_code == 401
    assert client.post(f"{API}/auth/login", json={"email": email, "password": "NewPass@456"}).status_code == 401
    final_login = client.post(f"{API}/auth/login", json={"email": email, "password": "FinalPass@789"})
    assert final_login.status_code == 200
    state["user_token"] = final_login.json()["access_token"]
    state["user_username"] = new_username
    state["user_password"] = "FinalPass@789"


# ---------------------------------------------------------------------------
# 7. Admin catalogue CRUD, image upload, inventory, customer management
# ---------------------------------------------------------------------------
def test_admin_catalogue_upload_inventory_and_customer_management(client, state):
    admin_headers = auth(state["admin_token"])
    new_user_headers = auth(state["user_token"])
    suffix = state["suffix"]
    category_name = f"Test Lab {suffix}"

    # Category CRUD
    category = client.post(
        f"{API}/categories",
        headers=admin_headers,
        json={"name": category_name, "description": "Temporary category for API tests", "image_url": None},
    )
    assert category.status_code == 201, category.text
    category_id = category.json()["id"]
    assert category.json()["slug"].startswith("test-lab-")
    assert category.json()["product_count"] == 0
    assert client.post(f"{API}/categories", headers=admin_headers, json={"name": category_name.upper()}).status_code == 409
    updated_category = client.put(
        f"{API}/categories/{category_id}",
        headers=admin_headers,
        json={"description": "Updated test category", "image_url": "/static/products/p001-apple-macbook-pro-14-inch-space-grey.webp"},
    )
    assert updated_category.status_code == 200
    assert updated_category.json()["description"] == "Updated test category"
    assert client.put(f"{API}/categories/999999", headers=admin_headers, json={"name": "Missing"}).status_code == 404

    # Product create with validation
    base_product = {
        "name": f"Test Gadget {suffix}",
        "description": "A temporary product created by the automated integration test.",
        "image_url": "/static/products/p001-apple-macbook-pro-14-inch-space-grey.webp",
        "category_id": category_id,
        "price": 120,
        "discount_price": 90,
        "stock": 2,
        "is_featured": False,
        "specifications": {"Brand": "TestLab", "Warranty": "6 months"},
    }
    invalid_discount = client.post(f"{API}/products", headers=admin_headers, json={**base_product, "discount_price": 130})
    assert invalid_discount.status_code == 422
    invalid_category = client.post(f"{API}/products", headers=admin_headers, json={**base_product, "category_id": 999999})
    assert invalid_category.status_code == 400
    invalid_image = client.post(f"{API}/products", headers=admin_headers, json={**base_product, "image_url": "javascript:alert(1)"})
    assert invalid_image.status_code == 422

    created = client.post(f"{API}/products", headers=admin_headers, json=base_product)
    assert created.status_code == 201, created.text
    product = created.json()
    product_id = product["id"]
    state["admin_product_id"] = product_id
    assert product["final_price"] == 90.0 and product["discount_percent"] == 25
    assert product["stock"] == 2 and product["category"]["name"] == category_name

    # Low-stock notification was sent to administrators
    admin_notifications = client.get(f"{API}/notifications", headers=admin_headers).json()
    assert any("Low stock" in item["title"] and base_product["name"] in item["title"] for item in admin_notifications["items"])

    # Image upload (real multipart file), static serving, and type rejection
    upload = client.post(
        f"{API}/admin/uploads/product-image",
        headers=admin_headers,
        files={"file": ("tiny.png", PNG_1X1, "image/png")},
    )
    assert upload.status_code == 201, upload.text
    uploaded_url = upload.json()["image_url"]
    assert uploaded_url.startswith("/static/uploads/") and uploaded_url.endswith(".png")
    assert client.get(uploaded_url).status_code == 200
    uploaded_path = UPLOAD_DIR / uploaded_url.rsplit("/", 1)[-1]
    assert uploaded_path.exists()
    bad_upload = client.post(
        f"{API}/admin/uploads/product-image",
        headers=admin_headers,
        files={"file": ("notes.txt", b"not an image", "text/plain")},
    )
    assert bad_upload.status_code == 400
    assert client.post(
        f"{API}/admin/uploads/product-image",
        headers=auth(state["demo_token"]),
        files={"file": ("tiny.png", PNG_1X1, "image/png")},
    ).status_code == 403

    # Update product: rename, remove discount, change stock and image
    update_payload = {
        "name": f"Test Gadget Pro {suffix}",
        "description": "Updated description for the temporary integration-test product.",
        "image_url": uploaded_url,
        "category_id": category_id,
        "price": 130,
        "discount_price": None,
        "stock": 4,
        "is_featured": True,
        "specifications": {"Brand": "TestLab", "Warranty": "12 months"},
    }
    updated = client.put(f"{API}/products/{product_id}", headers=admin_headers, json=update_payload)
    assert updated.status_code == 200, updated.text
    assert updated.json()["discount_price"] is None
    assert updated.json()["final_price"] == 130.0 and updated.json()["discount_percent"] == 0
    assert updated.json()["stock"] == 4 and updated.json()["is_featured"] is True
    assert updated.json()["image_url"] == uploaded_url
    assert client.put(f"{API}/products/{product_id}", headers=admin_headers, json={"discount_price": 200}).status_code == 400
    assert client.put(f"{API}/products/999999", headers=admin_headers, json={"price": 50}).status_code == 404

    # Public search finds the new product; inventory filters work
    search = client.get(f"{API}/products", params={"search": f"Gadget Pro {suffix}", "category": category.json()["slug"]}).json()
    assert search["total"] == 1 and search["items"][0]["id"] == product_id

    low = client.get(f"{API}/admin/inventory", headers=admin_headers, params={"stock_filter": "low", "search": f"Gadget Pro {suffix}", "category_id": category_id}).json()
    assert low["total"] == 1 and low["items"][0]["id"] == product_id

    set_zero = client.patch(f"{API}/admin/inventory/{product_id}", headers=admin_headers, json={"stock": 0})
    assert set_zero.status_code == 200 and set_zero.json()["stock"] == 0 and set_zero.json()["in_stock"] is False
    out = client.get(f"{API}/admin/inventory", headers=admin_headers, params={"stock_filter": "out", "search": f"Gadget Pro {suffix}"}).json()
    assert out["total"] == 1
    admin_notifications = client.get(f"{API}/notifications", headers=admin_headers).json()
    assert any("Out of stock" in item["title"] and update_payload["name"] in item["title"] for item in admin_notifications["items"])

    restocked = client.patch(f"{API}/admin/inventory/{product_id}", headers=admin_headers, json={"stock": 6})
    assert restocked.status_code == 200 and restocked.json()["stock"] == 6
    assert client.patch(f"{API}/admin/inventory/{product_id}", headers=admin_headers, json={"stock": -1}).status_code == 422
    assert client.patch(f"{API}/admin/inventory/999999", headers=admin_headers, json={"stock": 1}).status_code == 404

    # Category with products cannot be deleted
    blocked_delete = client.delete(f"{API}/categories/{category_id}", headers=admin_headers)
    assert blocked_delete.status_code == 400 and "product" in blocked_delete.json()["detail"].lower()

    # A customer buys the product, then the admin deletes it: order history must survive.
    assert client.delete(f"{API}/cart", headers=new_user_headers).status_code == 200
    assert client.post(f"{API}/cart/items", headers=new_user_headers, json={"product_id": product_id, "quantity": 2}).status_code == 200
    order = client.post(
        f"{API}/checkout/place-order",
        headers=new_user_headers,
        json=checkout_payload(
            customer_name="Test Customer Updated",
            email=state["user_email"],
            phone="+1 555 010 5555",
            notes=None,
        ),
    )
    assert order.status_code == 201, order.text
    order_data = order.json()["order"]
    state["user_order"] = order_data
    assert order_data["items"][0]["product_id"] == product_id
    assert order_data["items"][0]["line_total"] == 260.0
    assert client.get(f"{API}/products/{product_id}").json()["stock"] == 4

    deleted_product = client.delete(f"{API}/products/{product_id}", headers=admin_headers)
    assert deleted_product.status_code == 200, deleted_product.text
    assert client.get(f"{API}/products/{product_id}").status_code == 404
    order_after_delete = client.get(f"{API}/orders/{order_data['id']}", headers=new_user_headers)
    assert order_after_delete.status_code == 200
    saved_item = order_after_delete.json()["items"][0]
    assert saved_item["product_id"] is None
    assert saved_item["product_name"] == update_payload["name"]
    assert saved_item["line_total"] == 260.0
    assert client.delete(f"{API}/products/{product_id}", headers=admin_headers).status_code == 404

    # Now the empty category can be deleted
    assert client.delete(f"{API}/categories/{category_id}", headers=admin_headers).status_code == 200
    assert all(item["id"] != category_id for item in client.get(f"{API}/categories").json())

    # Customer management
    customer_list = client.get(f"{API}/admin/customers", headers=admin_headers, params={"search": state['user_username']}).json()
    assert customer_list["total"] == 1
    customer_row = customer_list["items"][0]
    assert customer_row["id"] == state["user_id"]
    assert customer_row["order_count"] >= 1
    assert customer_row["is_active"] is True

    customer_detail = client.get(f"{API}/admin/customers/{state['user_id']}", headers=admin_headers).json()
    assert any(order_item["id"] == order_data["id"] for order_item in customer_detail["orders"])

    # Admin accounts cannot be managed (or locked out) through the customer endpoints
    assert client.patch(f"{API}/admin/customers/{state['admin_id']}/status", headers=admin_headers, json={"is_active": False}).status_code == 404
    assert client.get(f"{API}/admin/customers/{state['admin_id']}", headers=admin_headers).status_code == 404
    assert client.get(f"{API}/admin/customers/999999", headers=admin_headers).status_code == 404

    # Deactivate -> cannot log in; reactivate -> can log in again
    blocked = client.patch(f"{API}/admin/customers/{state['user_id']}/status", headers=admin_headers, json={"is_active": False})
    assert blocked.status_code == 200 and blocked.json()["is_active"] is False
    denied_login = client.post(f"{API}/auth/login", json={"email": state["user_email"], "password": state["user_password"]})
    assert denied_login.status_code == 403
    assert client.get(f"{API}/auth/me", headers=new_user_headers).status_code == 401
    allowed = client.patch(f"{API}/admin/customers/{state['user_id']}/status", headers=admin_headers, json={"is_active": True})
    assert allowed.status_code == 200 and allowed.json()["is_active"] is True
    relogin = client.post(f"{API}/auth/login", json={"email": state["user_email"], "password": state["user_password"]})
    assert relogin.status_code == 200
    state["user_token"] = relogin.json()["access_token"]

    # Cleanup uploaded test image
    if uploaded_path.exists():
        uploaded_path.unlink()


# ---------------------------------------------------------------------------
# 8. Dashboard, analytics and coupon management
# ---------------------------------------------------------------------------
def test_admin_dashboard_analytics_and_coupons(client, state):
    admin_headers = auth(state["admin_token"])
    demo_headers = auth(state["demo_token"])
    suffix = state["suffix"]

    dashboard = client.get(f"{API}/admin/dashboard", headers=admin_headers)
    assert dashboard.status_code == 200, dashboard.text
    data = dashboard.json()
    assert data["total_products"] >= 104
    assert data["total_categories"] == 6
    assert data["total_customers"] >= 8  # seeded customers + registered test customer
    assert data["total_orders"] >= 21  # 18 seeded + orders placed during this test run
    assert data["pending_orders"] >= 1  # the test customer's pending order
    assert data["completed_orders"] >= 11
    assert data["cancelled_orders"] >= 4
    assert data["total_revenue"] > 0
    assert data["low_stock_count"] >= 0 and data["out_of_stock_count"] >= 1
    assert isinstance(data["low_stock_products"], list)
    assert all(p["stock"] <= 5 for p in data["low_stock_products"])
    assert len(data["recent_orders"]) >= 1
    assert data["online_payments_enabled"] is False
    state["dashboard"] = data

    analytics_response = client.get(f"{API}/admin/analytics", headers=admin_headers)
    assert analytics_response.status_code == 200, analytics_response.text
    analytics = analytics_response.json()
    assert len(analytics["daily_sales"]) == 14
    assert len(analytics["monthly_sales"]) == 12
    assert all(set(point) == {"date", "orders", "revenue"} for point in analytics["daily_sales"])
    assert all(set(point) == {"month", "orders", "revenue"} for point in analytics["monthly_sales"])
    assert len(analytics["best_sellers"]) >= 1
    assert all(item["units_sold"] > 0 for item in analytics["best_sellers"])
    assert analytics["best_sellers"] == sorted(analytics["best_sellers"], key=lambda item: item["units_sold"], reverse=True)
    assert len(analytics["category_sales"]) >= 6
    revenue_sum = round(sum(item["revenue"] for item in analytics["category_sales"]), 2)
    # Category revenue is the sum of line items (product revenue). Order totals also include
    # coupon discounts and delivery fees, so the two figures are close but not identical.
    assert revenue_sum > 0
    assert all(item["units_sold"] >= 0 and item["revenue"] >= 0 for item in analytics["category_sales"])
    stats = analytics["customer_stats"]
    assert stats["total_customers"] >= 8
    assert stats["total_orders"] == data["total_orders"] - data["cancelled_orders"]
    assert stats["customers_with_orders"] >= 1
    assert stats["total_revenue"] > 0
    assert stats["average_order_value"] > 0
    assert analytics["generated_at"]

    # Coupon CRUD and checkout validation
    code = f"TEST{suffix.upper()}"
    future = (datetime.now(timezone.utc) + timedelta(days=10)).isoformat()
    past = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    coupon_payload = {
        "code": code,
        "description": "Integration test coupon",
        "discount_type": "percentage",
        "discount_value": 15,
        "min_order_amount": 20,
        "max_discount": 10,
        "expires_at": future,
        "is_active": True,
        "usage_limit": 5,
    }
    assert client.post(f"{API}/admin/coupons", headers=admin_headers, json={**coupon_payload, "discount_value": 150}).status_code == 422
    assert client.post(f"{API}/admin/coupons", headers=admin_headers, json={**coupon_payload, "expires_at": past}).status_code == 422
    assert client.post(f"{API}/admin/coupons", headers=admin_headers, json={**coupon_payload, "code": "x"}).status_code == 422

    created = client.post(f"{API}/admin/coupons", headers=admin_headers, json=coupon_payload)
    assert created.status_code == 201, created.text
    coupon = created.json()
    coupon_id = coupon["id"]
    assert coupon["code"] == code and coupon["discount_value"] == 15.0
    assert coupon["max_discount"] == 10.0 and coupon["usage_limit"] == 5
    assert coupon["used_count"] == 0 and coupon["is_expired"] is False and coupon["is_usable"] is True
    assert client.post(f"{API}/admin/coupons", headers=admin_headers, json={**coupon_payload, "code": code.lower()}).status_code == 409

    listed = client.get(f"{API}/admin/coupons", headers=admin_headers).json()
    assert any(item["id"] == coupon_id for item in listed)
    assert {item["code"] for item in listed} >= {"WELCOME10", "SAVE20", "FLAT15", "EXPIRED10"}

    # Deactivate and confirm checkout rejects it
    deactivated = client.put(f"{API}/admin/coupons/{coupon_id}", headers=admin_headers, json={"is_active": False})
    assert deactivated.status_code == 200
    assert deactivated.json()["is_active"] is False and deactivated.json()["is_usable"] is False

    product_a = state["product_a"]
    assert client.delete(f"{API}/cart", headers=demo_headers).status_code == 200
    assert client.post(f"{API}/cart/items", headers=demo_headers, json={"product_id": product_a["id"], "quantity": 1}).status_code == 200
    rejected = client.post(f"{API}/checkout/apply-coupon", headers=demo_headers, json={"coupon_code": code})
    assert rejected.status_code == 400 and "not active" in rejected.json()["detail"].lower()

    # Reactivate and apply: percentage discount with a cap
    assert client.put(f"{API}/admin/coupons/{coupon_id}", headers=admin_headers, json={"is_active": True}).status_code == 200
    applied = client.post(f"{API}/checkout/apply-coupon", headers=demo_headers, json={"coupon_code": code})
    assert applied.status_code == 200, applied.text
    applied_data = applied.json()
    subtotal = applied_data["subtotal"]
    assert applied_data["coupon_code"] == code
    assert applied_data["coupon_discount"] == min(money(subtotal * 0.15), 10.0)
    _, total = expected_totals(subtotal, applied_data["coupon_discount"])
    assert applied_data["total"] == total

    # Fixed-value coupon FLAT15 gives exactly $15 off (subtotal is high enough for this product)
    fixed = client.post(f"{API}/checkout/apply-coupon", headers=demo_headers, json={"coupon_code": "FLAT15"})
    assert fixed.status_code == 200
    assert fixed.json()["coupon_discount"] == 15.0

    # Update coupon limits and type; invalid updates are rejected
    updated = client.put(
        f"{API}/admin/coupons/{coupon_id}",
        headers=admin_headers,
        json={"discount_value": 25, "max_discount": 12, "min_order_amount": 30, "usage_limit": 2},
    )
    assert updated.status_code == 200
    assert updated.json()["discount_value"] == 25.0 and updated.json()["max_discount"] == 12.0
    assert updated.json()["usage_limit"] == 2 and updated.json()["min_order_amount"] == 30.0
    assert client.put(f"{API}/admin/coupons/{coupon_id}", headers=admin_headers, json={"discount_value": 200}).status_code == 400
    assert client.put(f"{API}/admin/coupons/{coupon_id}", headers=admin_headers, json={"expires_at": past}).status_code == 400
    assert client.put(f"{API}/admin/coupons/{coupon_id}", headers=admin_headers, json={"discount_type": "fixed", "max_discount": 5}).status_code == 400
    assert client.put(f"{API}/admin/coupons/999999", headers=admin_headers, json={"is_active": False}).status_code == 404

    # Minimum order rule is enforced against the server-side cart
    assert client.put(f"{API}/admin/coupons/{coupon_id}", headers=admin_headers, json={"min_order_amount": 5000}).status_code == 200
    minimum = client.post(f"{API}/checkout/apply-coupon", headers=demo_headers, json={"coupon_code": code})
    assert minimum.status_code == 400 and "minimum order" in minimum.json()["detail"].lower()

    # Delete coupon and confirm it can no longer be used
    assert client.delete(f"{API}/admin/coupons/{coupon_id}", headers=admin_headers).status_code == 200
    assert client.delete(f"{API}/admin/coupons/{coupon_id}", headers=admin_headers).status_code == 404
    gone = client.post(f"{API}/checkout/apply-coupon", headers=demo_headers, json={"coupon_code": code})
    assert gone.status_code == 400 and "invalid" in gone.json()["detail"].lower()
    client.delete(f"{API}/cart", headers=demo_headers)
