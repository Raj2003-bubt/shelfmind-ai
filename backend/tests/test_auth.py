"""Authentication: hashing, tokens, role checks on write endpoints, login throttle."""
import time

import pytest

from app.auth import deps
from app.auth.security import create_token, decode_token, hash_password, role_at_least, verify_password
from app.core.config import get_settings
from app.models import User

SECRET = "s" * 40


@pytest.fixture
def auth_on(monkeypatch):
    from pydantic import SecretStr

    s = get_settings()
    monkeypatch.setattr(s, "auth_enabled", True)
    monkeypatch.setattr(s, "secret_key", SecretStr(SECRET))
    monkeypatch.setattr(deps, "throttle", deps.LoginThrottle(limit=3))
    import app.routers.auth as auth_router

    monkeypatch.setattr(auth_router, "throttle", deps.throttle)
    return s


def add_user(db, name, role, password="correct horse battery"):
    db.add(User(username=name, role=role, password_hash=hash_password(password)))
    db.commit()


def login(client, name, password="correct horse battery"):
    return client.post("/api/v1/auth/login", json={"username": name, "password": password})


def test_password_hash_and_verify():
    h = hash_password("correct horse battery")
    assert h.startswith("scrypt$") and "correct" not in h
    assert verify_password("correct horse battery", h)
    assert not verify_password("wrong", h)
    assert not verify_password("x", "garbage")
    assert hash_password("same") != hash_password("same")  # random salt


def test_token_signature_and_expiry():
    token, _ = create_token("ana", "analyst", SECRET, 5)
    assert decode_token(token, SECRET)["sub"] == "ana"
    assert decode_token(token, "t" * 40) is None
    head, payload, sig = token.split(".")
    assert decode_token(f"{head}.{payload}x.{sig}", SECRET) is None
    expired, _ = create_token("ana", "analyst", SECRET, -1)
    assert decode_token(expired, SECRET) is None
    assert role_at_least("admin", "analyst") and not role_at_least("viewer", "analyst")


def test_auth_disabled_allows_writes_and_reports_config(client):
    assert client.get("/api/v1/auth/config").json()["auth_enabled"] is False
    # Write endpoint reaches validation instead of 401
    assert client.post("/api/v1/inventory/plans", json={}).status_code == 422


def test_write_endpoints_need_analyst(client, db, auth_on):
    add_user(db, "viewer1", "viewer")
    add_user(db, "analyst1", "analyst")
    assert client.get("/api/v1/auth/config").json()["auth_enabled"] is True
    r = client.post("/api/v1/inventory/plans", json={})
    assert r.status_code == 401 and r.headers["www-authenticate"] == "Bearer"
    assert client.post("/api/v1/forecast/runs", json={}).status_code == 401
    assert client.post("/api/v1/imports/stores", files={"file": ("s.csv", b"x", "text/csv")}).status_code == 401
    # Reading stays public
    assert client.get("/api/v1/data/summary").status_code == 200

    viewer = login(client, "viewer1").json()["access_token"]
    r = client.post("/api/v1/inventory/plans", json={}, headers={"Authorization": f"Bearer {viewer}"})
    assert r.status_code == 403

    body = login(client, "analyst1").json()
    assert body["user"] == {"username": "analyst1", "role": "analyst"} and body["token_type"] == "bearer"
    auth = {"Authorization": f"Bearer {body['access_token']}"}
    assert client.get("/api/v1/auth/me", headers=auth).json()["username"] == "analyst1"
    # Passes auth; fails later because no forecast run exists
    assert client.post("/api/v1/inventory/plans", json={}, headers=auth).status_code == 422
    assert client.post("/api/v1/inventory/plans", json={}, headers={"Authorization": "Bearer junk"}).status_code == 401


def test_login_failures_and_throttle(client, db, auth_on):
    add_user(db, "ana", "analyst")
    assert login(client, "ana", "wrong").status_code == 401
    assert login(client, "nobody", "wrong").status_code == 401
    assert login(client, "ana", "wrong").status_code == 401
    # The client IP now has 3 failures: blocked even with the right password
    assert login(client, "ana").status_code == 429


def test_inactive_user_cannot_sign_in(client, db, auth_on):
    db.add(User(username="old", role="admin", is_active=False, password_hash=hash_password("correct horse battery")))
    db.commit()
    assert login(client, "old").status_code == 401


def test_weak_secret_is_refused(client, db, auth_on, monkeypatch):
    from pydantic import SecretStr

    monkeypatch.setattr(auth_on, "secret_key", SecretStr("short"))
    add_user(db, "ana", "analyst")
    assert login(client, "ana").status_code == 503


def test_security_headers(client):
    r = client.get("/api/v1/data/summary")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert r.headers["cache-control"] == "no-store"


def test_throttle_window_expires():
    t = deps.LoginThrottle(limit=1, window=0.05)
    t.fail("k")
    assert t.blocked("k")
    time.sleep(0.06)
    assert not t.blocked("k")
