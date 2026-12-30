"""FastAPI dependencies for authentication and role checks."""
from __future__ import annotations

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from database import get_db
from models import User, UserRole
from utils.security import decode_access_token

bearer_scheme = HTTPBearer(auto_error=False, description="JWT access token from /api/auth/login")


def _unauthorized(detail: str = "Could not validate credentials. Please log in again.") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized("Authentication required. Please log in.")
    try:
        payload = decode_access_token(credentials.credentials)
        if payload.get("type") != "access":
            raise _unauthorized()
        user_id = int(payload.get("sub", "0"))
        token_version = int(payload.get("ver", -1))
    except (jwt.PyJWTError, ValueError, TypeError):
        raise _unauthorized()

    user = db.get(User, user_id)
    if user is None or not user.is_active or user.token_version != token_version:
        raise _unauthorized("Your session has ended. Please log in again.")
    return user


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access is required for this action.",
        )
    return current_user
