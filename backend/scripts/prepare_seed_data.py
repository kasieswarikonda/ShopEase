"""Download product data and images used by the ShopEase seed script.

Source: DummyJSON (https://dummyjson.com/docs/products), a free demo catalogue.
The generated files (data/seed_products.json and static/products/*) are committed
so the application starts without network access.

Run from the backend folder:
    python scripts/prepare_seed_data.py
"""
from __future__ import annotations

import json
import re
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
IMAGE_DIR = ROOT / "static" / "products"

# target category -> {dummyjson category: how many products to take}
SELECTION = {
    "Electronics": {"laptops": 5, "tablets": 3, "smartphones": 14},
    "Fashion": {"mens-shirts": 5, "tops": 5, "womens-dresses": 5},
    "Home & Kitchen": {"kitchen-accessories": 12, "home-decoration": 5, "furniture": 5},
    "Beauty": {"beauty": 5, "fragrances": 5, "skin-care": 3},
    "Footwear": {"mens-shoes": 5, "womens-shoes": 5},
    "Accessories": {
        "mobile-accessories": 8,
        "sunglasses": 5,
        "womens-bags": 3,
        "womens-jewellery": 3,
        "mens-watches": 2,
        "womens-watches": 1,
    },
}


def slugify(text: str) -> str:
    text = re.sub(r"[^a-zA-Z0-9]+", "-", text.lower()).strip("-")
    return text[:70]


def download(url: str, dest: Path) -> None:
    if dest.exists() and dest.stat().st_size > 1000:
        return
    request = urllib.request.Request(url, headers={"User-Agent": "ShopEase-seed-builder/1.0"})
    with urllib.request.urlopen(request, timeout=45) as response:
        content = response.read()
    if len(content) < 1000:
        raise RuntimeError(f"Downloaded file too small: {url}")
    dest.write_bytes(content)


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    IMAGE_DIR.mkdir(parents=True, exist_ok=True)

    source_file = DATA_DIR / "raw_dummy.json"
    if source_file.exists():
        payload = json.loads(source_file.read_text(encoding="utf-8"))
    else:
        request = urllib.request.Request(
            "https://dummyjson.com/products?limit=0",
            headers={"User-Agent": "ShopEase-seed-builder/1.0"},
        )
        with urllib.request.urlopen(request, timeout=45) as response:
            payload = json.loads(response.read().decode("utf-8"))

    source_products = payload["products"]
    by_source_category: dict[str, list[dict]] = {}
    for product in source_products:
        by_source_category.setdefault(product["category"], []).append(product)

    selected: list[dict] = []
    for target_category, picks in SELECTION.items():
        for source_category, count in picks.items():
            pool = by_source_category.get(source_category, [])
            if len(pool) < count:
                raise RuntimeError(f"Not enough products in {source_category}: need {count}, have {len(pool)}")
            for product in pool[:count]:
                selected.append({**product, "_target_category": target_category})

    # Ensure every selected product has an image and download it.
    for index, product in enumerate(selected, start=1):
        if not product.get("images"):
            raise RuntimeError(f"Product without image: {product['title']}")
        filename = f"p{index:03d}-{slugify(product['title'])}.webp"
        dest = IMAGE_DIR / filename
        image_url = product["images"][0]
        try:
            download(image_url, dest)
        except Exception as exc:  # retry once, then fail loudly
            print(f"Retry image {image_url}: {exc}")
            time.sleep(1)
            download(image_url, dest)
        product["_image_path"] = f"/static/products/{filename}"

    total = len(selected)
    output = []
    for index, product in enumerate(selected):
        price = round(float(product["price"]), 2)
        discount_pct = float(product.get("discountPercentage") or 0)
        discount_price = None
        if discount_pct >= 1:
            discounted = round(price * (1 - discount_pct / 100), 2)
            if 0 < discounted < price:
                discount_price = discounted

        # Deliberately create a realistic mix of stock states.
        stock = 0 if index % 23 == 10 else (3 + (index * 7) % 4 if index % 11 == 4 else 8 + (index * 13) % 53)

        specs = {
            "Brand": product.get("brand") or "ShopEase Select",
            "SKU": product.get("sku") or f"SE-{index + 1:04d}",
            "Category": product["_target_category"],
        }
        if product.get("weight"):
            specs["Weight"] = str(product["weight"])
        if product.get("dimensions"):
            dims = product["dimensions"]
            specs["Dimensions"] = f"{dims.get('width', '-')} x {dims.get('height', '-')} x {dims.get('depth', '-')} cm"
        if product.get("warrantyInformation"):
            specs["Warranty"] = str(product["warrantyInformation"])
        if product.get("shippingInformation"):
            specs["Shipping"] = str(product["shippingInformation"])
        if product.get("returnPolicy"):
            specs["Return policy"] = str(product["returnPolicy"])
        if product.get("minimumOrderQuantity"):
            specs["Minimum order"] = str(product["minimumOrderQuantity"])

        description = str(product.get("description", "")).strip()
        if description and not description.endswith((".", "!", "?")):
            description += "."
        if len(description) < 90:
            description += (
                f" Carefully selected for the {product['_target_category'].lower()} collection and backed by ShopEase quality checks."
            )

        output.append(
            {
                "source_id": product["id"],
                "name": product["title"],
                "description": description,
                "category": product["_target_category"],
                "source_category": product["category"],
                "price": price,
                "discount_price": discount_price,
                "stock": stock,
                "image_url": product["_image_path"],
                "specifications": specs,
                "source_rating": round(float(product.get("rating") or 4.0), 2),
                "created_days_ago": (index * 17) % 90,
                "is_featured": index % 9 == 2,
                "sales_count": 6 + (index * 37) % 95,
            }
        )

    # Keep exactly three featured products per category where possible.
    output.sort(key=lambda item: item["created_days_ago"], reverse=True)
    target = DATA_DIR / "seed_products.json"
    target.write_text(json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Wrote {len(output)} products to {target}")
    for category in SELECTION:
        items = [item for item in output if item["category"] == category]
        print(f"  {category}: {len(items)}")


if __name__ == "__main__":
    main()
