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
