"""Pytest setup: use a throw-away SQLite database and seed it once for the test session."""
from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

TEST_DB = BACKEND_DIR / "test_shopease.db"
if TEST_DB.exists():
    TEST_DB.unlink()

# Set environment BEFORE importing the application so config picks these up.
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"
os.environ["SECRET_KEY"] = "shopease-test-secret-key-only-for-pytest"
os.environ["SEED_ON_STARTUP"] = "true"
os.environ["EXPOSE_RESET_TOKEN"] = "true"
os.environ["APP_ENV"] = "test"
os.environ["STRIPE_SECRET_KEY"] = ""  # online payment disabled in tests
os.environ["SMTP_HOST"] = ""
os.environ["FRONTEND_URL"] = "http://localhost:5173"

from fastapi.testclient import TestClient  # noqa: E402

from main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as test_client:
        yield test_client
    from database import engine

    engine.dispose()
    if TEST_DB.exists():
        TEST_DB.unlink()


@pytest.fixture(scope="session")
def state():
    """Shared state for the ordered integration flow tests."""
    return {}
