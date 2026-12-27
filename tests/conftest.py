"""
Shared pytest setup. Runs before any test module imports the app, so these
environment values take precedence over a developer's local .env.
"""
import os

os.environ.setdefault("JWT_SECRET", "test-only-jwt-secret-not-for-production")
# The wireframe tests exercise the seeded 'new_user' demo account.
os.environ["DEMO_MODE"] = "true"
# Keep the public LLM rate limit out of the way of functional tests.
os.environ["PUBLIC_LLM_RATE_LIMIT_PER_MINUTE"] = "0"
# Tests are hermetic: never read or write a developer's Supabase project.
os.environ["DATABASE_BACKEND"] = "sqlite"
# ...and never depend on a Qdrant server from .env (local disk / localhost probe only).
os.environ["QDRANT_URL"] = ""

import pytest  # noqa: E402


@pytest.fixture(autouse=True)
def _reset_login_guard():
    """Failed-login counters are process-wide; isolate them per test."""
    from core import login_guard

    login_guard.clear_all()
    yield
    login_guard.clear_all()
