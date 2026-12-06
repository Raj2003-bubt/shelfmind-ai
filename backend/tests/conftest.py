"""
Shared pytest fixtures.

Tests run against TEST_DATABASE_URL (from the environment or backend/.env) when it
is set — normally a local PostgreSQL database named shelfmind_test — and against
an in-memory SQLite database otherwise. Every test starts from empty tables.
"""
import os

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401  (registers all tables)
from app.core.config import get_settings
from app.db.base import Base
from app.db.session import build_engine, get_db
from app.main import app as fastapi_app


def _test_url() -> str:
    return os.environ.get("TEST_DATABASE_URL") or get_settings().test_database_url or "sqlite://"


@pytest.fixture(scope="session")
def engine() -> Engine:
    url = _test_url()
    if url.startswith("sqlite") and url in ("sqlite://", "sqlite:///:memory:"):
        eng = create_engine(url, connect_args={"check_same_thread": False}, poolclass=StaticPool)
    else:
        db_name = url.rsplit("/", 1)[-1].split("?")[0]
        if "test" not in db_name:
            pytest.exit(f"Refusing to run tests against database '{db_name}': its name must contain 'test'.")
        eng = build_engine(url)
    yield eng
    eng.dispose()


@pytest.fixture
def db_sessionmaker(engine: Engine) -> sessionmaker[Session]:
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    return sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


@pytest.fixture
def db(db_sessionmaker) -> Session:
    with db_sessionmaker() as session:
        yield session


@pytest.fixture
def client(db_sessionmaker) -> TestClient:
    def _override():
        with db_sessionmaker() as session:
            yield session

    fastapi_app.dependency_overrides[get_db] = _override
    with TestClient(fastapi_app) as c:
        yield c
    fastapi_app.dependency_overrides.clear()


@pytest.fixture
def dialect(engine: Engine) -> str:
    return engine.dialect.name
