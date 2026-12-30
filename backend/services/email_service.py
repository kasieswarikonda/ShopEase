"""Optional SMTP email delivery.

Emails are sent only when SMTP settings are present in the backend environment.
The rest of the application works without email through in-app notifications.
"""
from __future__ import annotations

import logging
import smtplib
from email.message import EmailMessage

from config import settings

logger = logging.getLogger("shopease.email")


def _send(to_email: str, subject: str, body: str) -> bool:
    if not settings.smtp_enabled:
        return False
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = settings.SMTP_FROM
    message["To"] = to_email
    message.set_content(body)
    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=15) as server:
            server.starttls()
            if settings.SMTP_USER:
                server.login(settings.SMTP_USER, settings.SMTP_PASSWORD)
            server.send_message(message)
        return True
    except Exception:  # pragma: no cover - depends on external SMTP service
        logger.exception("Could not send email to %s", to_email)
        return False


def send_password_reset_email(to_email: str, full_name: str, reset_url: str) -> bool:
    body = (
        f"Hello {full_name},\n\n"
        "We received a request to reset your ShopEase password.\n"
        f"Open this link within 30 minutes to choose a new password:\n{reset_url}\n\n"
        "If you did not ask for this, you can ignore this email.\n\n"
        "ShopEase Team"
    )
    return _send(to_email, "Reset your ShopEase password", body)
