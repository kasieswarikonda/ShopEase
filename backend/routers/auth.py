"""Authentication, profile and password management endpoints."""
from __future__ import annotations

import hashlib
import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from config import settings
from database import get_db
from models import PasswordResetToken, User
from schemas.auth import (
    ChangePasswordRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    ProfileUpdateRequest,
    RegisterRequest,
    ResetPasswordRequest,
    TokenResponse,
    UserOut,
)
from schemas.common import MessageResponse
from services.email_service import send_password_reset_email
from services.notification_service import create_notification
from utils.deps import get_current_user
from utils.security import create_access_token, hash_password, verify_password
from utils.validators import utcnow

router = APIRouter(prefix="/auth", tags=["Authentication"])

RESET_TOKEN_MINUTES = 30


def _hash_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    """Create a customer account and return a JWT so the user is logged in immediately."""
    email_exists = db.scalar(select(User.id).where(func.lower(User.email) == payload.email))
    if email_exists:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    username_exists = db.scalar(select(User.id).where(func.lower(User.username) == payload.username.lower()))
    if username_exists:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This username is already taken.")

    user = User(
        full_name=payload.full_name,
        username=payload.username,
        email=payload.email,
        hashed_password=hash_password(payload.password),
    )
    db.add(user)
    db.flush()
    create_notification(
        db,
        user.id,
        "Welcome to ShopEase!",
        "Your account is ready. Explore products, save favourites and use WELCOME10 for 10% off your first order.",
        type_="account",
        link="/products",
    )
    db.commit()
    db.refresh(user)
    return TokenResponse(access_token=create_access_token(user), user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    """Login with email and password. Returns a JWT access token."""
    user = db.scalars(select(User).where(func.lower(User.email) == payload.email)).first()
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated. Please contact support.",
        )
    return TokenResponse(access_token=create_access_token(user), user=UserOut.model_validate(user))


@router.post("/logout", response_model=MessageResponse)
def logout(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Invalidate all existing tokens for this account (server-side session end)."""
    current_user.token_version += 1
    db.commit()
    return MessageResponse(message="Logged out successfully.")


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return UserOut.model_validate(current_user)


@router.put("/profile", response_model=UserOut)
def update_profile(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    email_owner = db.scalar(
        select(User.id).where(func.lower(User.email) == payload.email, User.id != current_user.id)
    )
    if email_owner:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")
    username_owner = db.scalar(
        select(User.id).where(func.lower(User.username) == payload.username.lower(), User.id != current_user.id)
    )
    if username_owner:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This username is already taken.")

    current_user.full_name = payload.full_name
    current_user.username = payload.username
    current_user.email = payload.email
    current_user.phone = payload.phone
    db.commit()
    db.refresh(current_user)
    return UserOut.model_validate(current_user)


@router.post("/change-password", response_model=TokenResponse)
def change_password(
    payload: ChangePasswordRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect.")
    current_user.hashed_password = hash_password(payload.new_password)
    current_user.token_version += 1
    db.commit()
    db.refresh(current_user)
    # Return a fresh token so this device stays logged in while other sessions end.
    return TokenResponse(access_token=create_access_token(current_user), user=UserOut.model_validate(current_user))


@router.post("/forgot-password", response_model=ForgotPasswordResponse)
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    """Request a password reset link. The response is always generic."""
    generic_message = (
        "If an account exists for that email, we have created a password reset link. "
        "The link expires in 30 minutes."
    )
    user = db.scalars(select(User).where(func.lower(User.email) == payload.email)).first()
    if user is None or not user.is_active:
        return ForgotPasswordResponse(message=generic_message)

    now = utcnow()
    # Invalidate earlier unused tokens for this user.
    old_tokens = db.scalars(
        select(PasswordResetToken).where(
            PasswordResetToken.user_id == user.id, PasswordResetToken.used_at.is_(None)
        )
    ).all()
    for token in old_tokens:
        token.used_at = now

    raw_token = secrets.token_urlsafe(32)
    db.add(
        PasswordResetToken(
            user_id=user.id,
            token_hash=_hash_reset_token(raw_token),
            expires_at=now + timedelta(minutes=RESET_TOKEN_MINUTES),
        )
    )
    db.commit()

    reset_url = f"{settings.FRONTEND_URL}/reset-password?token={raw_token}"
    email_sent = send_password_reset_email(user.email, user.full_name, reset_url)

    if settings.EXPOSE_RESET_TOKEN:
        note = (
            "Email delivery is configured, and the link is also returned here because EXPOSE_RESET_TOKEN is on."
            if email_sent
            else "Email delivery is not configured, so the reset link is returned here for local use."
        )
        return ForgotPasswordResponse(message=f"{generic_message} {note}", reset_token=raw_token, reset_url=reset_url)
    return ForgotPasswordResponse(message=generic_message)


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    token_hash = _hash_reset_token(payload.token)
    reset = db.scalars(select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)).first()
    now = utcnow()
    if reset is None or reset.used_at is not None or now > reset.expires_at:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This reset link is invalid or has expired. Please request a new one.",
        )
    user = db.get(User, reset.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="This account is not available.")

    user.hashed_password = hash_password(payload.new_password)
    user.token_version += 1
    reset.used_at = now
    create_notification(
        db,
        user.id,
        "Password changed",
        "Your ShopEase password was reset successfully. If this was not you, contact support immediately.",
        type_="security",
    )
    db.commit()
    return MessageResponse(message="Your password has been reset. You can now log in with your new password.")
