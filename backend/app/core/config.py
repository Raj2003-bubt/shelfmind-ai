"""
Application settings, loaded from environment variables and backend/.env.

backend/.env is git-ignored and holds local development values only.
See backend/.env.example for the variables the application reads.
"""
from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # SQLAlchemy URL, e.g. postgresql+psycopg://user:pass@localhost:5432/shelfmind
    database_url: str = Field(default="sqlite:///./shelfmind-dev.db")

    # Database used by the test suite. Tests drop and recreate every table here,
    # so it must never point at a database holding data you want to keep.
    # When unset, tests run against an in-memory SQLite database.
    test_database_url: str | None = Field(default=None)

    # Comma-separated list of origins allowed to call the API from a browser.
    cors_origins: str = Field(default="http://localhost:3000")

    # Upload limits for data ingestion.
    max_upload_bytes: int = Field(default=25 * 1024 * 1024)
    max_import_rows: int = Field(default=500_000)

    # Echo SQL statements (debugging only).
    sql_echo: bool = Field(default=False)

    # "development" or "production". Production refuses to start with auth on and a weak secret.
    environment: str = Field(default="development")

    # Authentication. When enabled, endpoints that change data (imports, forecast
    # runs, inventory plans) need a bearer token from POST /api/v1/auth/login.
    # Reading stays public so a read-only demo can be shared.
    auth_enabled: bool = Field(default=False)
    secret_key: SecretStr | None = Field(default=None)  # token signing key, at least 32 characters
    access_token_minutes: int = Field(default=480, ge=5, le=7 * 24 * 60)
    # Optional first administrator, created at startup when it does not exist yet.
    admin_username: str | None = Field(default=None)
    admin_password: SecretStr | None = Field(default=None)

    # SQLite deployments: copy this (optionally .gz) database file to the
    # DATABASE_URL path at startup when that file does not exist yet.
    database_seed_file: str | None = Field(default=None)

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
