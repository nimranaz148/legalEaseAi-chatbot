"""
Regression tests for security hardening:
- login never leaks a valid TOTP code
- test_user 2FA bypass only works in DEMO_MODE
- JWT secret has no hardcoded fallback
- CORS only allows configured origins
- public LLM endpoints are rate limited per client
"""
import pytest
from fastapi.testclient import TestClient

import core.config as config
from api import main as api_main
from api.main import app

client = TestClient(app)


def test_test_user_requires_2fa_when_demo_mode_off(monkeypatch):
    monkeypatch.setattr(config.get_settings(), "DEMO_MODE", False)
    res = client.post("/auth/login", json={"email": "new_user@legalease.pk", "password": "new_user1234"})
    assert res.status_code == 200
    data = res.json()
    assert "access_token" not in data
    assert data["two_factor_required"] is True
    assert "current_otp" not in data


def test_jwt_secret_has_no_hardcoded_default(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "")
    monkeypatch.setattr(config, "_settings", None)
    with pytest.warns(UserWarning, match="JWT_SECRET is not set"):
        first = config.get_settings().JWT_SECRET
    assert first and "legalease" not in first

    monkeypatch.setattr(config, "_settings", None)
    with pytest.warns(UserWarning):
        second = config.get_settings().JWT_SECRET
    assert first != second, "ephemeral secrets must be random per process"


def test_cors_rejects_unknown_origin():
    headers = {"Access-Control-Request-Method": "POST"}
    evil = client.options("/ask", headers={**headers, "Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in evil.headers

    ok = client.options("/ask", headers={**headers, "Origin": "http://localhost:3000"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_public_llm_endpoints_are_rate_limited(monkeypatch):
    monkeypatch.setattr(config.get_settings(), "PUBLIC_LLM_RATE_LIMIT_PER_MINUTE", 2)
    api_main._llm_request_log.clear()
    try:
        # Blank topic is rejected before any Gemini call, so this costs no quota.
        codes = [client.post("/draft", json={"topic": " "}).status_code for _ in range(3)]
        assert codes[:2] != [429, 429]
        assert codes[2] == 429
    finally:
        api_main._llm_request_log.clear()
