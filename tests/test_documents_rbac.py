"""RBAC protection for legacy shared custom-document endpoints."""
from fastapi.testclient import TestClient

from api.auth import get_current_user
from api.main import app


client = TestClient(app)


def _user(role: str):
    return {
        "id": "rbac-doc-test-user",
        "email": "rbac-doc-test@example.test",
        "full_name": "RBAC Document Test",
        "role": role,
        "created_at": "2026-01-01T00:00:00+00:00",
    }


def test_legacy_document_routes_require_authentication():
    assert client.get("/documents").status_code == 401
    assert client.post(
        "/documents/index",
        files={"file": ("test.txt", b"document", "text/plain")},
    ).status_code == 401
    assert client.delete("/documents/userdoc_missing").status_code == 401
    assert client.get("/documents/userdoc_missing/chunks").status_code == 401


def test_regular_user_can_view_but_cannot_mutate_legacy_documents(monkeypatch):
    import api.main as main_module

    app.dependency_overrides[get_current_user] = lambda: _user("user")
    monkeypatch.setattr(main_module, "get_user_documents", lambda: [])
    try:
        assert client.get("/documents").status_code == 200
        assert client.post(
            "/documents/index",
            files={"file": ("test.txt", b"document", "text/plain")},
        ).status_code == 403
        assert client.delete("/documents/userdoc_missing").status_code == 403
    finally:
        app.dependency_overrides.pop(get_current_user, None)


def test_admin_can_insert_and_delete_legacy_documents(monkeypatch):
    import api.main as main_module

    app.dependency_overrides[get_current_user] = lambda: _user("admin")
    monkeypatch.setattr(
        main_module,
        "index_user_document",
        lambda **kwargs: {"doc_id": "userdoc_test", "filename": "test.txt", "chunk_count": 1},
    )
    monkeypatch.setattr(main_module, "delete_user_document", lambda doc_id: True)
    # Delete now checks the document exists in the registry (ownership check).
    monkeypatch.setattr(
        main_module,
        "get_user_documents",
        lambda: [{"doc_id": "userdoc_test", "filename": "test.txt", "owner_id": "someone-else"}],
    )
    try:
        indexed = client.post(
            "/documents/index",
            files={"file": ("test.txt", b"document", "text/plain")},
        )
        assert indexed.status_code == 200
        assert indexed.json()["document"]["doc_id"] == "userdoc_test"
        assert client.delete("/documents/userdoc_test").status_code == 200
    finally:
        app.dependency_overrides.pop(get_current_user, None)
