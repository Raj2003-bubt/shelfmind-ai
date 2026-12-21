"""Startup tasks: seed a SQLite database file and create the first administrator."""
from __future__ import annotations

import gzip
import logging
import shutil
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.engine import make_url

from app.auth.deps import MIN_SECRET_LENGTH
from app.auth.security import ROLES, hash_password
from app.core.config import BACKEND_DIR, Settings
from app.db.session import get_sessionmaker
from app.models import User

log = logging.getLogger("shelfmind")


def seed_sqlite(settings: Settings) -> None:
    """Copy DATABASE_SEED_FILE to the SQLite path in DATABASE_URL if that file is missing."""
    if not settings.database_seed_file or not settings.database_url.startswith("sqlite"):
        return
    target = make_url(settings.database_url).database
    if not target or target == ":memory:" or Path(target).exists():
        return
    seed = Path(settings.database_seed_file)
    if not seed.is_absolute():
        seed = BACKEND_DIR / seed
    Path(target).parent.mkdir(parents=True, exist_ok=True)
    tmp = Path(f"{target}.part")
    if seed.suffix == ".gz":
        with gzip.open(seed, "rb") as src, open(tmp, "wb") as dst:
            shutil.copyfileobj(src, dst)
    else:
        shutil.copyfile(seed, tmp)
    tmp.replace(target)
    log.info("Seeded SQLite database from %s", seed.name)


def check_security(settings: Settings) -> None:
    if not settings.auth_enabled:
        if settings.environment == "production":
            log.warning("AUTH_ENABLED is false in production: anyone can change data.")
        return
    secret = settings.secret_key.get_secret_value() if settings.secret_key else ""
    if len(secret) < MIN_SECRET_LENGTH:
        message = f"AUTH_ENABLED needs SECRET_KEY with at least {MIN_SECRET_LENGTH} characters."
        if settings.environment == "production":
            raise RuntimeError(message)
        log.warning(message)


def ensure_admin(settings: Settings) -> None:
    if not (settings.auth_enabled and settings.admin_username and settings.admin_password):
        return
    with get_sessionmaker()() as db:
        if db.scalars(select(User).where(User.username == settings.admin_username)).first() is None:
            db.add(User(username=settings.admin_username, role="admin",
                        password_hash=hash_password(settings.admin_password.get_secret_value())))
            db.commit()
            log.info("Created administrator account from ADMIN_USERNAME")


def create_user(username: str, password: str, role: str) -> None:
    if role not in ROLES:
        raise ValueError(f"role must be one of {', '.join(ROLES)}")
    if len(password) < 10:
        raise ValueError("password must be at least 10 characters")
    with get_sessionmaker()() as db:
        user = db.scalars(select(User).where(User.username == username)).first()
        if user is None:
            db.add(User(username=username, role=role, password_hash=hash_password(password)))
        else:
            user.role, user.password_hash, user.is_active = role, hash_password(password), True
        db.commit()
