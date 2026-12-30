"""Shared validation and formatting helpers."""
from __future__ import annotations

import re
from datetime import datetime, timezone
from decimal import ROUND_HALF_UP, Decimal

TWOPLACES = Decimal("0.01")


def money(value) -> Decimal:
    """Convert a number to a 2-decimal Decimal using normal rounding."""
    if isinstance(value, Decimal):
        return value.quantize(TWOPLACES, rounding=ROUND_HALF_UP)
    return Decimal(str(value)).quantize(TWOPLACES, rounding=ROUND_HALF_UP)


def slugify(text: str) -> str:
    text = re.sub(r"[^a-zA-Z0-9]+", "-", text.lower()).strip("-")
    return text[:90] or "item"


def normalize_email(email: str) -> str:
    return email.strip().lower()


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def password_problems(password: str) -> list[str]:
    """Return a list of unmet password rules. Empty list means strong password."""
    problems: list[str] = []
    if len(password) < 8:
        problems.append("at least 8 characters")
    if len(password.encode("utf-8")) > 72:
        problems.append("at most 72 bytes")
    if not re.search(r"[A-Z]", password):
        problems.append("one uppercase letter")
    if not re.search(r"[a-z]", password):
        problems.append("one lowercase letter")
    if not re.search(r"\d", password):
        problems.append("one number")
    if not re.search(r"[^A-Za-z0-9]", password):
        problems.append("one special character")
    return problems


def validate_password_strength(password: str) -> str:
    problems = password_problems(password)
    if problems:
        raise ValueError("Password must contain " + ", ".join(problems) + ".")
    return password


def escape_like(value: str) -> str:
    """Escape LIKE wildcards for safe contains-search with an explicit ESCAPE clause."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
