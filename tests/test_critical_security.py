"""
Regression tests for the critical security fixes (audit 2026-12-27):
1. 2FA: an enrolled user's TOTP secret is never exposed in the login temp token.
2. Audit logs and revisions require an administrator role.
3. Password and 2FA attempts are locked out after repeated failures.
4. Uploaded documents are only visible/searchable by their owner (and admins).
5. Embedding quota errors are raised, never masked by hash embeddings.
"""
import uuid

import jwt
import pytest
from fastapi.testclient import TestClient

import api.main as main_module
import core.config as config
import core.llm as llm
from api.auth import get_current_user, get_optional_user
from api.main import app
from core.security import (
    create_2fa_temp_token,
    generate_totp_secret,
    get_totp_token,
    hash_password,
)
from core.user_db import create_user, set_user_2fa

client = TestClient(app)
PASSWORD = "correct-horse-battery"


def _new_user(enrolled: bool):
    user = create_user(
        email=f"sec-{uuid.uuid4().hex[:10]}@example.test",
        password_hash=hash_password(PASSWORD),
        full_name="Security Test",
        role="user",
    )
    secret = None
    if enrolled:
        secret = generate_totp_secret()
        set_user_2fa(str(user["id"]), secret, enabled=True)
    return user, secret


def _profile(role: str, user_id: str = "sec-user"):
    return {
        "id": user_id,
        "email": f"{user_id}@example.test",
        "full_name": "Security Test",
        "role": role,
        "created_at": "2026-01-01T00:00:00+00:00",
    }


@pytest.fixture
def as_user():
    def _set(profile):
        app.dependency_overrides[get_current_user] = lambda: profile
        app.dependency_overrides[get_optional_user] = lambda: profile

    yield _set
    app.dependency_overrides.pop(get_current_user, None)
    app.dependency_overrides.pop(get_optional_user, None)


# ---------------- 1. 2FA secret never leaves the server ----------------

def test_enrolled_user_temp_token_does_not_contain_secret():
    user, secret = _new_user(enrolled=True)
    res = client.post("/auth/login", json={"email": user["email"], "password": PASSWORD})
    assert res.status_code == 200
    body = res.json()
    assert body["two_factor_required"] is True and body["is_setup"] is True
    assert body.get("secret") is None
    payload = jwt.decode(body["temp_token"], options={"verify_signature": False})
    assert "pending_secret" not in payload
    assert secret not in body["temp_token"]


def test_enrolled_user_verify_ignores_secret_supplied_in_token():
    """A temp token carrying an attacker-chosen secret must not satisfy 2FA."""
    user, real_secret = _new_user(enrolled=True)
    attacker_secret = generate_totp_secret()
    forged = create_2fa_temp_token(str(user["id"]), user["email"], secret=attacker_secret)

    bad = client.post("/auth/2fa/verify", json={"temp_token": forged, "code": get_totp_token(attacker_secret)})
    assert bad.status_code == 400

    good = client.post("/auth/2fa/verify", json={"temp_token": forged, "code": get_totp_token(real_secret)})
    assert good.status_code == 200
    assert "access_token" in good.json()


def test_login_code_rejected_when_2fa_not_enrolled():
    user, _ = _new_user(enrolled=False)
    res = client.post("/auth/login", json={"email": user["email"], "password": PASSWORD, "code": "123456"})
    assert res.status_code == 400


# ---------------- 2. Audit logs / revisions need an admin role ----------------

@pytest.mark.parametrize("path", [
    "/auth/logs",
    "/auth/logs/export-csv",
    "/logs/login",
    "/logs/login/export-csv",
    "/logs/user-detail",
    "/logs/knowledge-base",
    "/logs/role-management/export-csv",
    "/revisions",
    "/revisions/RV-01/diff",
])
def test_regular_user_cannot_read_audit_data(as_user, path):
    as_user(_profile("user"))
    assert client.get(path).status_code == 403


def test_regular_user_and_admin_cannot_reverse_revisions(as_user):
    as_user(_profile("user"))
    assert client.post("/revisions/RV-01/reverse").status_code == 403
    as_user(_profile("admin"))
    assert client.post("/revisions/RV-01/reverse").status_code == 403


def test_admin_can_read_audit_data(as_user):
    as_user(_profile("admin"))
    assert client.get("/logs/login").status_code == 200
    assert client.get("/auth/logs").status_code == 200
    assert client.get("/revisions").status_code == 200


# ---------------- 3. Brute-force lockout ----------------

def test_password_lockout_after_repeated_failures():
    user, _ = _new_user(enrolled=True)
    limit = config.get_settings().LOGIN_MAX_FAILED_ATTEMPTS
    for _ in range(limit):
        assert client.post("/auth/login", json={"email": user["email"], "password": "wrong"}).status_code == 401
    # Even the correct password is refused while locked.
    locked = client.post("/auth/login", json={"email": user["email"], "password": PASSWORD})
    assert locked.status_code == 429


def test_2fa_lockout_after_repeated_wrong_codes():
    user, real_secret = _new_user(enrolled=True)
    temp = client.post("/auth/login", json={"email": user["email"], "password": PASSWORD}).json()["temp_token"]
    real_code = get_totp_token(real_secret)
    wrong = "000000" if real_code != "000000" else "111111"
    limit = config.get_settings().LOGIN_MAX_FAILED_ATTEMPTS
    for _ in range(limit):
        assert client.post("/auth/2fa/verify", json={"temp_token": temp, "code": wrong}).status_code == 400
    locked = client.post("/auth/2fa/verify", json={"temp_token": temp, "code": real_code})
    assert locked.status_code == 429


# ---------------- 4. Document ownership ----------------

DOCS = [
    {"doc_id": "userdoc_alice", "filename": "alice.pdf", "owner_id": "alice"},
    {"doc_id": "userdoc_bob", "filename": "bob.pdf", "owner_id": "bob"},
    {"doc_id": "userdoc_legacy", "filename": "legacy.pdf"},
]


@pytest.fixture
def fake_docs(monkeypatch):
    monkeypatch.setattr(main_module, "get_user_documents", lambda: [dict(d) for d in DOCS])


@pytest.fixture
def captured_search(monkeypatch):
    calls = []

    def fake_retrieve(question, law_ids=None, top_k=None):
        calls.append(law_ids)
        return [], [], None

    monkeypatch.setattr(main_module, "retrieve_relevant_chunks", fake_retrieve)
    return calls


def _doc_ids(laws):
    return {law["law_id"] for law in laws if law["is_user_doc"]}


def test_laws_catalog_hides_other_users_documents(fake_docs, as_user):
    anon = client.get("/laws")
    assert anon.status_code == 200
    assert _doc_ids(anon.json()) == set()

    as_user(_profile("user", "alice"))
    assert _doc_ids(client.get("/laws").json()) == {"userdoc_alice"}


def test_ask_only_searches_statutes_and_own_documents(fake_docs, captured_search, as_user):
    enabled = set(config.get_enabled_laws())

    assert client.post("/ask", json={"question": "what is consideration"}).status_code == 200
    assert set(captured_search[-1]) == enabled

    as_user(_profile("user", "alice"))
    assert client.post("/ask", json={"question": "what is consideration"}).status_code == 200
    assert set(captured_search[-1]) == enabled | {"userdoc_alice"}

    # Explicitly requesting someone else's document id is ignored.
    client.post("/ask", json={"question": "x clause", "law_ids": ["userdoc_bob"]})
    assert set(captured_search[-1]) == {"userdoc_alice"}


def test_ask_never_runs_an_unfiltered_search(fake_docs, captured_search):
    # Anonymous caller asking only for a private document: nothing to search,
    # so retrieval must not run at all (an empty filter would mean "everything").
    res = client.post("/ask", json={"question": "x clause", "law_ids": ["userdoc_bob"]})
    assert res.status_code == 200
    assert res.json()["found"] is False
    assert captured_search == []


def test_other_users_document_chunks_are_not_reachable(fake_docs, as_user):
    assert client.get("/chunks/userdoc_bob/1").status_code == 404
    as_user(_profile("user", "alice"))
    assert client.get("/chunks/userdoc_bob/1").status_code == 404
    assert client.get("/documents/userdoc_bob/chunks").status_code == 404
    listed = {d["doc_id"] for d in client.get("/documents").json()}
    assert listed == {"userdoc_alice"}


def test_admin_manages_all_documents_including_legacy(fake_docs, as_user, monkeypatch):
    monkeypatch.setattr(main_module, "delete_user_document", lambda doc_id: True)
    as_user(_profile("admin", "admin-1"))
    listed = {d["doc_id"] for d in client.get("/documents").json()}
    assert listed == {"userdoc_alice", "userdoc_bob", "userdoc_legacy"}
    assert client.delete("/documents/userdoc_legacy").status_code == 200
    assert client.delete("/documents/userdoc_missing").status_code == 404


# ---------------- 5. No silent embedding fallback ----------------

def test_embedding_quota_error_is_raised_not_masked(monkeypatch):
    monkeypatch.setattr(config.get_settings(), "GEMINI_API_KEY", "fake-key-for-test")

    class _Models:
        def embed_content(self, **kwargs):
            raise RuntimeError("429 RESOURCE_EXHAUSTED: quota exceeded")

    class _Client:
        models = _Models()

    monkeypatch.setattr(llm, "get_genai_client", lambda: _Client())
    monkeypatch.setattr(llm, "call_with_retry", lambda fn, **kw: fn())
    with pytest.raises(RuntimeError, match="429"):
        llm.embed_texts(["some clause text"], task_type="RETRIEVAL_QUERY")
