"""Public application configuration endpoint."""
from __future__ import annotations

from fastapi import APIRouter

from config import settings
from services import stripe_service

router = APIRouter(tags=["App"])


@router.get("/config")
def get_public_config():
    """Public store settings used by the frontend."""
    return {
        "app_name": settings.APP_NAME,
        "currency": "USD",
        "online_payments_enabled": stripe_service.online_payments_enabled(),
        "free_delivery_threshold": settings.FREE_DELIVERY_THRESHOLD,
        "delivery_fee": settings.DELIVERY_FEE,
        "low_stock_threshold": settings.LOW_STOCK_THRESHOLD,
        "support_email": "support@shopease.example",
    }
