"""FastAPI dependencies for authentication and the login throttle."""
from __future__ import annotations

import time
from collections import defaultdict, deque
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.security import decode_token, role_at_least
from app.core.config import get_settings
from app.db.session import get_db
from app.models import User

MIN_SECRET_LENGTH = 32


def signing_secret() -> str:
    secret = get_settings().secret_key
    value = secret.get_secret_value() if secret else ""
    if len(value) < MIN_SECRET_LENGTH:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Authentication is not configured (SECRET_KEY).")
    return value


def current_user(request: Request, db: Annotated[Session, Depends(get_db)]) -> User | None:
    """The signed-in user, or None when no valid token was sent."""
    header = request.headers.get("authorization", "")
    if not header.lower().startswith("bearer "):
        return None
    claims = decode_token(header[7:].strip(), signing_secret())
    if not claims:
        return None
    user = db.scalars(select(User).where(User.username == claims.get("sub"))).first()
    return user if user is not None and user.is_active else None


def require_role(minimum: str):
    """Dependency: allow the request when auth is off, else require a user with at least `minimum` role."""

    def check(request: Request, db: Annotated[Session, Depends(get_db)]) -> User | None:
        if not get_settings().auth_enabled:
            return None
        user = current_user(request, db)
        if user is None:
            raise HTTPException(
                status.HTTP_401_UNAUTHORIZED, "Sign in to do this.", headers={"WWW-Authenticate": "Bearer"}
            )
        if not role_at_least(user.role, minimum):
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"This needs the {minimum} role; you are {user.role}.")
        return user

    return check


class LoginThrottle:
    """At most `limit` failed logins per username or client per `window` seconds (per process)."""

    def __init__(self, limit: int = 5, window: float = 900) -> None:
        self.limit, self.window = limit, window
        self.failures: dict[str, deque[float]] = defaultdict(deque)

    def _recent(self, key: str) -> deque[float]:
        q, cutoff = self.failures[key], time.monotonic() - self.window
        while q and q[0] < cutoff:
            q.popleft()
        return q

    def blocked(self, *keys: str) -> bool:
        return any(len(self._recent(k)) >= self.limit for k in keys)

    def fail(self, *keys: str) -> None:
        for k in keys:
            self.failures[k].append(time.monotonic())

    def reset(self, *keys: str) -> None:
        for k in keys:
            self.failures.pop(k, None)


throttle = LoginThrottle()
