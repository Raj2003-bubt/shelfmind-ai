"""
Application settings, loaded from environment variables and backend/.env.

backend/.env is git-ignored and holds local development values only.
See backend/.env.example for the variables the application reads.
"""
from functools import lru_cache
from pathlib import Path

from pydantic import Field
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

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
