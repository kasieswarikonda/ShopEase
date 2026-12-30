"""Application configuration loaded from environment variables."""
from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import quote_plus

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def _as_bool(value: str | None, default: bool = False) -> bool:
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _database_url() -> str:
    raw = os.getenv("DATABASE_URL", "").strip()
    if not raw:
        return f"sqlite:///{(BASE_DIR / 'shopease.db').as_posix()}"
    if raw.startswith("postgres://"):
        raw = "postgresql+psycopg://" + raw[len("postgres://") :]
    elif raw.startswith("postgresql://"):
        raw = "postgresql+psycopg://" + raw[len("postgresql://") :]
    # Allow URL-encoded passwords in .env files without breaking on special characters.
    if raw.startswith("postgresql+psycopg://") and "@" in raw:
        scheme, rest = raw.split("://", 1)
        credentials, host_part = rest.rsplit("@", 1)
        if ":" in credentials and "%" not in credentials.split(":", 1)[1]:
            user, password = credentials.split(":", 1)
            raw = f"{scheme}://{user}:{quote_plus(password)}@{host_part}"
    return raw


class Settings:
    APP_NAME: str = os.getenv("APP_NAME", "ShopEase API")
    APP_ENV: str = os.getenv("APP_ENV", "development")
    API_PREFIX: str = "/api"
    DATABASE_URL: str = _database_url()

    SECRET_KEY: str = os.getenv(
        "SECRET_KEY", "shopease-development-secret-key-change-this-in-production-please"
    )
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440"))

    CORS_ORIGINS: list[str] = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
        if origin.strip()
    ]
    FRONTEND_URL: str = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")

    LOW_STOCK_THRESHOLD: int = int(os.getenv("LOW_STOCK_THRESHOLD", "5"))
    FREE_DELIVERY_THRESHOLD: float = float(os.getenv("FREE_DELIVERY_THRESHOLD", "100"))
    DELIVERY_FEE: float = float(os.getenv("DELIVERY_FEE", "9.99"))
    MAX_UPLOAD_MB: int = int(os.getenv("MAX_UPLOAD_MB", "5"))

    SEED_ON_STARTUP: bool = _as_bool(os.getenv("SEED_ON_STARTUP"), True)
    EXPOSE_RESET_TOKEN: bool = _as_bool(os.getenv("EXPOSE_RESET_TOKEN"), True)

    # Optional SMTP email delivery. Email is sent only when these are configured.
    SMTP_HOST: str = os.getenv("SMTP_HOST", "")
    SMTP_PORT: int = int(os.getenv("SMTP_PORT", "587"))
    SMTP_USER: str = os.getenv("SMTP_USER", "")
    SMTP_PASSWORD: str = os.getenv("SMTP_PASSWORD", "")
    SMTP_FROM: str = os.getenv("SMTP_FROM", "")

    # Optional Stripe online payments. When no secret key is set, online payment is disabled.
    STRIPE_SECRET_KEY: str = os.getenv("STRIPE_SECRET_KEY", "")
    STRIPE_WEBHOOK_SECRET: str = os.getenv("STRIPE_WEBHOOK_SECRET", "")

    @property
    def online_payments_enabled(self) -> bool:
        return bool(self.STRIPE_SECRET_KEY)

    @property
    def smtp_enabled(self) -> bool:
        return bool(self.SMTP_HOST and self.SMTP_FROM)


settings = Settings()
