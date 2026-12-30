"""ShopEase FastAPI application entry point.

Run from the backend folder:
    uvicorn main:app --reload --port 8000
Swagger UI: http://localhost:8000/docs
"""
from __future__ import annotations

import logging
import mimetypes
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from config import settings
from database import SessionLocal, init_db
from routers import (
    admin,
    auth,
    cart,
    categories,
    checkout,
    meta,
    newsletter,
    notifications,
    orders,
    products,
    reviews,
    wishlist,
)
from services.seed_service import seed_database

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("shopease")

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
STATIC_DIR.mkdir(parents=True, exist_ok=True)
(STATIC_DIR / "uploads").mkdir(parents=True, exist_ok=True)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    if settings.SEED_ON_STARTUP:
        db = SessionLocal()
        try:
            seed_database(db)
        finally:
            db.close()
    logger.info("%s started (env=%s, online_payments=%s)", settings.APP_NAME, settings.APP_ENV, settings.online_payments_enabled)
    yield


DESCRIPTION = """
**ShopEase** is a complete e-commerce REST API.

* Customer registration, login, JWT sessions and password reset
* 100+ product catalogue with search, filters, sorting and pagination
* Persistent cart, wishlist, coupons, checkout and order tracking
* Product reviews, in-app notifications and admin analytics
* Role-based access: customer and administrator

Use the **Authorize** button with the access token returned by `/api/auth/login`.
Seeded accounts (development only): `admin@shopease.com` / `Admin@123` and `demo@shopease.com` / `Demo@123`.
"""

app = FastAPI(
    title=settings.APP_NAME,
    description=DESCRIPTION,
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve seeded product images and admin uploads.
# Some minimal Linux images (for example python:3.12-slim containers) do not know
# .webp, so register it here to serve product images with the correct Content-Type.
mimetypes.add_type("image/webp", ".webp")
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

for api_router in (
    meta.router,
    auth.router,
    products.router,
    categories.router,
    cart.router,
    wishlist.router,
    reviews.router,
    checkout.router,
    orders.router,
    notifications.router,
    newsletter.router,
    admin.router,
):
    app.include_router(api_router, prefix=settings.API_PREFIX)


@app.get("/", tags=["App"])
def root():
    return {
        "name": settings.APP_NAME,
        "version": "1.0.0",
        "docs": "/docs",
        "health": f"{settings.API_PREFIX}/health",
    }


@app.get(f"{settings.API_PREFIX}/health", tags=["App"])
def health():
    return {"status": "ok", "service": "ShopEase API"}
