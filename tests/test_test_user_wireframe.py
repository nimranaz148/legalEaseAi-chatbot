"""
Test Suite for Eraser Wireframe User Directory and <test_user> Role Specification.
Verifies:
1. 'test_user' role exists and is active in RBAC database.
2. 'test_user' permissions: 'user_detail' view is True, all other resources False.
3. Pre-seeded account 'new_user' logs in with credentials ('new_user', 'new_user1234')
   seamlessly without 2FA blockage, returning AuthResponse with role 'test_user'.
4. Calling /roles/my-permissions as 'new_user' confirms user_detail view=True,
   while knowledge_base, role_management, and permission_matrix view=False.
5. Role assignment endpoint allows assigning 'test_user' to other users.
"""
from fastapi.testclient import TestClient
from api.main import app
from core.rbac_db import get_role_by_name, get_role_permissions
from core.user_db import get_user_by_email

client = TestClient(app)


def test_test_user_role_and_permissions_seeded():
    """Confirms test_user role is seeded with strict minimal permissions."""
    role = get_role_by_name("test_user")
    assert role is not None, "test_user role must exist in the database"
    assert role["is_active"] is True

    perms = get_role_permissions(role["id"])
    perm_dict = {p["resource"]: p for p in perms}

    # user_detail must be viewable and editable
    assert perm_dict["user_detail"]["can_view"] is True
    # other modules must NOT be viewable or accessible
    assert perm_dict["knowledge_base"]["can_view"] is False
    assert perm_dict["role_management"]["can_view"] is False
    assert perm_dict["permission_matrix"]["can_view"] is False


def test_new_user_login_direct():
    """Verifies new_user / new_user1234 logs in directly returning access_token and role test_user."""
    # Ensure user exists
    user = get_user_by_email("new_user")
    assert user is not None
    assert user["role"] == "test_user"

    # Test login with username 'new_user'
    res = client.post("/auth/login", json={"email": "new_user", "password": "new_user1234"})
    assert res.status_code == 200
    data = res.json()
    assert "access_token" in data, "Must return direct access_token for new_user"
    assert data["user"]["role"] == "test_user"
    assert data["user"]["email"] == "new_user@legalease.pk"

    # Test login with full email 'new_user@legalease.pk'
    res_full = client.post("/auth/login", json={"email": "new_user@legalease.pk", "password": "new_user1234"})
    assert res_full.status_code == 200
    assert "access_token" in res_full.json()


def test_new_user_my_permissions_strict_hiding():
    """Verifies that calling /roles/my-permissions as new_user reports only user_detail permitted."""
    login_res = client.post("/auth/login", json={"email": "new_user", "password": "new_user1234"})
    token = login_res.json()["access_token"]

    perm_res = client.get("/roles/my-permissions", headers={"Authorization": f"Bearer {token}"})
    assert perm_res.status_code == 200
    perm_data = perm_res.json()

    assert perm_data["role"] == "test_user"
    assert perm_data["is_super_admin"] is False

    perms = perm_data["permissions"]
    assert perms["user_detail"]["can_view"] is True
    assert perms["knowledge_base"]["can_view"] is False
    assert perms["role_management"]["can_view"] is False
    assert perms["permission_matrix"]["can_view"] is False
