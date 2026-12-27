"""
Regression tests for the high-priority audit fixes (2026-12-27):
6.  Revisions are recorded for real permission changes and reverse restores them.
7/8 Client IP: X-Forwarded-For only trusted from a trusted proxy.
9.  Supabase backend never silently falls back to SQLite.
10. Upload size limit.
11. Internal error details are not returned to clients.
12. Refresh tokens are stored hashed and revoked on logout.
13. The 'new_user' demo alias only works in DEMO_MODE.
"""
import uuid

import pytest
from fastapi.testclient import TestClient
from starlette.requests import Request

import api.main as main_module
import core.config as config
import core.user_db as user_db
from api.auth import get_current_user
from api.http_utils import get_client_ip
from api.main import app
from api.roles import get_current_user_flexible
from core.rbac_db import get_role_by_name, get_role_permissions, update_role_permissions_batch
from core.security import generate_totp_secret, get_totp_token, hash_password

client = TestClient(app)
PASSWORD = "correct-horse-battery"
SUPER = {
    "id": "super-test",
    "email": "super@example.test",
    "full_name": "Super",
    "role": "super_admin",
    "created_at": "2026-01-01T00:00:00+00:00",
}


@pytest.fixture
def as_super_admin():
    app.dependency_overrides[get_current_user] = lambda: SUPER
    app.dependency_overrides[get_current_user_flexible] = lambda: SUPER
    yield
    app.dependency_overrides.pop(get_current_user, None)
    app.dependency_overrides.pop(get_current_user_flexible, None)


# ---------------- 6. Real revisions ----------------

def _flags(role_id):
    return {p["resource"]: p["can_view"] for p in get_role_permissions(role_id)}


def test_permission_change_creates_revision_and_reverse_restores_it(as_super_admin):
    role = get_role_by_name("user")
    original = get_role_permissions(role["id"])
    try:
        before = _flags(role["id"])
        changed = [
            {**{k: p[k] for k in ("resource", "can_view", "can_insert", "can_edit", "can_delete")},
             "can_view": (not p["can_view"]) if p["resource"] == "permission_matrix" else p["can_view"]}
            for p in original
        ]
        assert client.put(f"/roles/{role['id']}/permissions", json={"permissions": changed}).status_code == 200
        assert _flags(role["id"])["permission_matrix"] != before["permission_matrix"]

        revs = client.get("/revisions").json()
        rev = next(r for r in revs if r["title"] == "Permission matrix updated for role 'user'" and not r["is_reversed"])

        res = client.post(f"/revisions/{rev['id']}/reverse")
        assert res.status_code == 200, res.text
        assert _flags(role["id"]) == before
    finally:
        update_role_permissions_batch(role_id=role["id"], permissions=original)


# ---------------- 7/8. Client IP behind proxies ----------------

def _request(peer, xff=None):
    headers = [(b"x-forwarded-for", xff.encode())] if xff else []
    return Request({"type": "http", "client": (peer, 1234), "headers": headers})


def test_forwarded_header_ignored_from_untrusted_peer():
    assert get_client_ip(_request("203.0.113.9", "1.2.3.4")) == "203.0.113.9"


def test_forwarded_header_used_from_trusted_proxy():
    assert get_client_ip(_request("127.0.0.1", "198.51.100.7")) == "198.51.100.7"
    # A spoofed left-most entry is ignored: the right-most non-proxy hop wins.
    assert get_client_ip(_request("127.0.0.1", "6.6.6.6, 198.51.100.7")) == "198.51.100.7"
    assert get_client_ip(_request("127.0.0.1")) == "127.0.0.1"


def test_trusted_proxies_accept_cidr_ranges(monkeypatch):
    monkeypatch.setattr(config.get_settings(), "TRUSTED_PROXIES", "127.0.0.1,172.16.0.0/12")
    assert get_client_ip(_request("172.18.0.5", "198.51.100.7")) == "198.51.100.7"
    assert get_client_ip(_request("10.0.0.5", "198.51.100.7")) == "10.0.0.5"


def test_public_rate_limit_is_per_forwarded_client(monkeypatch):
    monkeypatch.setattr(config.get_settings(), "PUBLIC_LLM_RATE_LIMIT_PER_MINUTE", 1)
    main_module._llm_request_log.clear()
    real_ip = main_module.get_client_ip
    monkeypatch.setattr(main_module, "get_client_ip", lambda req: req.headers.get("x-test-ip", real_ip(req)))
    try:
        a1 = client.post("/draft", json={"topic": " "}, headers={"x-test-ip": "10.0.0.1"})
        b1 = client.post("/draft", json={"topic": " "}, headers={"x-test-ip": "10.0.0.2"})
        a2 = client.post("/draft", json={"topic": " "}, headers={"x-test-ip": "10.0.0.1"})
        assert a1.status_code != 429 and b1.status_code != 429
        assert a2.status_code == 429
    finally:
        main_module._llm_request_log.clear()


# ---------------- 9. No SQLite fallback in Supabase mode ----------------

def _sqlite_user():
    return user_db.create_user(
        email=f"split-{uuid.uuid4().hex[:8]}@example.test",
        password_hash=hash_password(PASSWORD),
        full_name="Split Brain",
        role="user",
    )


def test_supabase_mode_does_not_read_stale_sqlite_rows(monkeypatch):
    user = _sqlite_user()  # exists only in SQLite
    monkeypatch.setattr(user_db, "_is_supabase_live", lambda: True)
    monkeypatch.setattr(user_db, "_supabase_request", lambda *a, **k: [])
    assert user_db.get_user_by_email(user["email"]) is None
    assert user_db.get_user_by_id(str(user["id"])) is None


def test_supabase_outage_raises_and_api_returns_503(monkeypatch):
    settings = config.get_settings()
    monkeypatch.setattr(settings, "DATABASE_BACKEND", "supabase")
    monkeypatch.setattr(settings, "SUPABASE_URL", "http://127.0.0.1:9")
    monkeypatch.setattr(settings, "SUPABASE_SECRET_KEY", "test-key")
    with pytest.raises(user_db.DatabaseUnavailableError):
        user_db.get_user_by_email("anyone@example.test")
    res = client.post("/auth/login", json={"email": "anyone@example.test", "password": "x"})
    assert res.status_code == 503
    assert "127.0.0.1" not in res.text


def test_supabase_backend_without_config_fails_loudly(monkeypatch):
    settings = config.get_settings()
    monkeypatch.setattr(settings, "DATABASE_BACKEND", "supabase")
    monkeypatch.setattr(settings, "SUPABASE_URL", "")
    with pytest.raises(user_db.DatabaseUnavailableError):
        user_db.get_user_by_email("anyone@example.test")


# ---------------- 10. Upload size limit ----------------

def test_oversized_upload_rejected_before_processing(monkeypatch):
    monkeypatch.setattr(config.get_settings(), "MAX_UPLOAD_MB", 1)
    called = []
    monkeypatch.setattr(main_module, "generate_text", lambda **kw: called.append(1) or "x")
    big = b"a" * (1024 * 1024 + 10)
    res = client.post("/summarize", files={"file": ("big.txt", big, "text/plain")})
    assert res.status_code == 413
    assert called == []


# ---------------- 11. No internal error leaks ----------------

def test_internal_errors_are_not_returned(monkeypatch):
    def boom(**kwargs):
        raise RuntimeError("db password=hunter2 at /srv/internal/path")

    monkeypatch.setattr(main_module, "generate_text", boom)
    res = client.post("/draft", json={"topic": "Rent agreement"})
    assert res.status_code == 500
    assert "hunter2" not in res.text and "/srv/internal" not in res.text


def test_quota_errors_map_to_503(monkeypatch):
    def quota(**kwargs):
        raise RuntimeError("429 RESOURCE_EXHAUSTED")

    monkeypatch.setattr(main_module, "generate_text", quota)
    assert client.post("/draft", json={"topic": "Rent agreement"}).status_code == 503


# ---------------- 12. Refresh tokens ----------------

def _signed_in_user():
    user = user_db.create_user(
        email=f"refresh-{uuid.uuid4().hex[:8]}@example.test",
        password_hash=hash_password(PASSWORD),
        full_name="Refresh Test",
        role="user",
    )
    secret = generate_totp_secret()
    user_db.set_user_2fa(str(user["id"]), secret, enabled=True)
    temp = client.post("/auth/login", json={"email": user["email"], "password": PASSWORD}).json()["temp_token"]
    tokens = client.post("/auth/2fa/verify", json={"temp_token": temp, "code": get_totp_token(secret)}).json()
    return user, tokens


def test_refresh_token_stored_hashed():
    user, tokens = _signed_in_user()
    stored = user_db.get_user_by_id(str(user["id"]))["refresh_token"]
    assert stored and stored != tokens["refresh_token"]
    assert stored == user_db.hash_refresh_token(tokens["refresh_token"])
    rotated = client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert rotated.status_code == 200


def test_logout_revokes_refresh_token():
    _, tokens = _signed_in_user()
    out = client.post("/auth/logout", headers={"Authorization": f"Bearer {tokens['access_token']}"})
    assert out.status_code == 200
    res = client.post("/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert res.status_code == 401


# ---------------- 13. Demo alias ----------------

def test_new_user_alias_disabled_outside_demo_mode(monkeypatch):
    monkeypatch.setattr(config.get_settings(), "DEMO_MODE", False)
    res = client.post("/auth/login", json={"email": "new_user", "password": "new_user1234"})
    assert res.status_code == 401
