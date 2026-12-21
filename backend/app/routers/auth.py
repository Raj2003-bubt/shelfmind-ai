"""Sign-in endpoints. Tokens are short-lived bearer tokens; there is no refresh token."""
from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.deps import current_user, signing_secret, throttle
from app.auth.security import create_token, verify_password
from app.core.config import get_settings
from app.db.session import get_db
from app.models import User

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication"])

DB = Annotated[Session, Depends(get_db)]


class AuthConfig(BaseModel):
    auth_enabled: bool
    write_role: Literal["analyst"] = "analyst"


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


class UserOut(BaseModel):
    username: str
    role: str

    model_config = {"from_attributes": True}


class TokenOut(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int
    user: UserOut


@router.get("/config", response_model=AuthConfig, summary="Whether sign-in is required to change data")
def auth_config() -> AuthConfig:
    return AuthConfig(auth_enabled=get_settings().auth_enabled)


@router.post("/login", response_model=TokenOut, summary="Exchange a username and password for an access token")
def login(body: LoginRequest, request: Request, db: DB) -> TokenOut:
    settings = get_settings()
    if not settings.auth_enabled:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Authentication is disabled on this server.")
    secret = signing_secret()
    client = request.client.host if request.client else "unknown"
    keys = (f"user:{body.username.lower()}", f"ip:{client}")
    if throttle.blocked(*keys):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many failed sign-ins. Try again in 15 minutes.")
    user = db.scalars(select(User).where(User.username == body.username)).first()
    if user is None or not user.is_active or not verify_password(body.password, user.password_hash):
        throttle.fail(*keys)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Wrong username or password.")
    throttle.reset(*keys)
    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    token, expires = create_token(user.username, user.role, secret, settings.access_token_minutes)
    return TokenOut(access_token=token, expires_in=expires, user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut, summary="The signed-in user")
def me(user: Annotated[User | None, Depends(current_user)]) -> UserOut:
    if user is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not signed in.", headers={"WWW-Authenticate": "Bearer"})
    return UserOut.model_validate(user)
