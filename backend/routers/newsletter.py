"""Newsletter subscription endpoint."""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from database import get_db
from models import NewsletterSubscriber
from schemas.admin import NewsletterSubscribeRequest
from schemas.common import MessageResponse

router = APIRouter(prefix="/newsletter", tags=["Newsletter"])


@router.post("/subscribe", response_model=MessageResponse)
def subscribe(payload: NewsletterSubscribeRequest, db: Session = Depends(get_db)):
    """Save a newsletter subscriber. Duplicate emails are handled gracefully."""
    existing = db.scalar(
        select(NewsletterSubscriber.id).where(func.lower(NewsletterSubscriber.email) == payload.email)
    )
    if existing:
        return MessageResponse(message="You are already on the ShopEase newsletter list.")
    db.add(NewsletterSubscriber(email=payload.email))
    db.commit()
    return MessageResponse(message="Thanks for subscribing! Watch your inbox for new offers.")
