"""
Tests for the /health endpoint.
Run with:  pytest backend/tests/ -v
"""
import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_returns_200():
    """GET /health must respond with HTTP 200."""
    response = client.get("/health")
    assert response.status_code == 200


def test_health_response_body():
    """GET /health must return the correct JSON payload."""
    response = client.get("/health")
    data = response.json()
    assert data["status"] == "ok"
    assert data["project"] == "ShelfMind AI"


def test_health_content_type():
    """GET /health must return JSON content-type."""
    response = client.get("/health")
    assert "application/json" in response.headers["content-type"]
