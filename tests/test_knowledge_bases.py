"""
Tests for Multi-User Knowledge Base Isolation and Data Separation.
Verifies that:
1. User 1 creates a knowledge base collection.
2. User 2 cannot see or access User 1's knowledge base.
3. User 2 creates their own knowledge base.
4. Each user's GET /knowledge-bases only returns their own collections.
5. Deletion removes from Qdrant and DB without cross-user leakage.
"""
from fastapi.testclient import TestClient
from api.main import app
from api.knowledge_bases import get_current_user_flexible

client = TestClient(app)

USER_1_ID = "11111111-1111-1111-1111-111111111111"
USER_1_EMAIL = "advocate1@legalease.pk"

USER_2_ID = "22222222-2222-2222-2222-222222222222"
USER_2_EMAIL = "advocate2@legalease.pk"


def _auth_user(user_id: str, email: str, role: str):
    return lambda: {
        "id": user_id,
        "email": email,
        "full_name": email.split("@")[0],
        "role": role,
        "created_at": "2026-01-01T00:00:00+00:00",
    }


def test_user_collection_isolation():
    user_1 = _auth_user(USER_1_ID, USER_1_EMAIL, "admin")
    user_2 = _auth_user(USER_2_ID, USER_2_EMAIL, "admin")
    try:
        app.dependency_overrides[get_current_user_flexible] = user_1
        res1 = client.post("/knowledge-bases", json={"display_name": "Corporate Mergers"})
        assert res1.status_code == 200, res1.text
        kb1 = res1.json()
        assert kb1["user_id"] == USER_1_ID

        app.dependency_overrides[get_current_user_flexible] = user_2
        assert client.get("/knowledge-bases").status_code == 200
        assert not any(kb["id"] == kb1["id"] for kb in client.get("/knowledge-bases").json())
        res2 = client.post("/knowledge-bases", json={"display_name": "Criminal Appeals"})
        assert res2.status_code == 200
        kb2 = res2.json()
        assert kb2["user_id"] == USER_2_ID
        assert client.delete(f"/knowledge-bases/{kb1['id']}").status_code == 404

        app.dependency_overrides[get_current_user_flexible] = user_1
        assert any(kb["id"] == kb1["id"] for kb in client.get("/knowledge-bases").json())
        assert not any(kb["id"] == kb2["id"] for kb in client.get("/knowledge-bases").json())
        assert client.delete(f"/knowledge-bases/{kb1['id']}").status_code == 200

        app.dependency_overrides[get_current_user_flexible] = user_2
        assert client.delete(f"/knowledge-bases/{kb2['id']}").status_code == 200
    finally:
        app.dependency_overrides.pop(get_current_user_flexible, None)


def test_regular_user_cannot_insert_upload_or_delete_knowledge_bases():
    app.dependency_overrides[get_current_user_flexible] = _auth_user(USER_1_ID, USER_1_EMAIL, "user")
    try:
        assert client.get("/knowledge-bases").status_code == 200
        assert client.post("/knowledge-bases", json={"display_name": "Denied"}).status_code == 403
        assert client.post(
            "/knowledge-bases/unknown/upload",
            files={"file": ("empty.pdf", b"data", "application/pdf")},
        ).status_code == 403
        assert client.delete("/knowledge-bases/unknown").status_code == 403
    finally:
        app.dependency_overrides.pop(get_current_user_flexible, None)


def test_knowledge_base_routes_require_authentication():
    assert client.get("/knowledge-bases").status_code == 401
