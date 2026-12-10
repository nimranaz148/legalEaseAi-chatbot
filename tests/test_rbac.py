"""
Unit and Integration Tests for RBAC Role Management and Permission Matrix.
Verifies all capabilities from the Eraser architectural diagram:
1. Roles listing and active_only filtering
2. Role creation, editing status, and deletion
3. Inactive role exclusion from Permission Matrix
4. 4-resource permission matrix retrieval and updating
5. Default 'user' role on signup
6. Protection of 'super_admin' from deletion
"""
import pytest
from fastapi.testclient import TestClient
from api.main import app
from api.roles import get_current_user_flexible

client = TestClient(app)


def _test_super_admin():
    return {
        "id": "test-super-admin",
        "email": "test-super-admin@example.test",
        "full_name": "Test Super Admin",
        "role": "super_admin",
        "created_at": "2026-01-01T00:00:00+00:00",
    }


@pytest.fixture(autouse=True)
def setup_super_admin_override():
    app.dependency_overrides[get_current_user_flexible] = _test_super_admin
    yield
    # Remove the override so it cannot leak into later test modules that rely on
    # real JWT-authenticated requests (e.g. tests/test_test_user_wireframe.py).
    app.dependency_overrides.pop(get_current_user_flexible, None)


def test_list_roles_and_seed_data():
    """Verifies default roles super_admin, admin, user exist."""
    res = client.get("/roles")
    assert res.status_code == 200
    roles = res.json()
    role_names = [r["name"] for r in roles]
    assert "super_admin" in role_names
    assert "admin" in role_names
    assert "user" in role_names


def test_role_crud_and_inactive_filter():
    """Verifies role creation, toggling to inactive, and active_only filter for Permission Matrix."""
    from core.rbac_db import get_role_by_name, delete_role
    existing = get_role_by_name("test_auditor")
    if existing:
        delete_role(existing["id"])

    # 1. Create a custom role 'auditor'
    res_create = client.post("/roles", json={"name": "test_auditor", "is_active": True})
    assert res_create.status_code == 201
    created_role = res_create.json()
    assert created_role["name"] == "test_auditor"
    assert created_role["is_active"] is True
    role_id = created_role["id"]

    # 2. Check that default 4 resources were provisioned in permission matrix
    res_perms = client.get(f"/roles/{role_id}/permissions")
    assert res_perms.status_code == 200
    perms = res_perms.json()
    assert len(perms) == 4
    resources = [p["resource"] for p in perms]
    assert "user_detail" in resources
    assert "knowledge_base" in resources
    assert "role_management" in resources
    assert "permission_matrix" in resources

    # 3. Set role to inactive
    res_update = client.put(f"/roles/{role_id}", json={"is_active": False})
    assert res_update.status_code == 200
    assert res_update.json()["is_active"] is False

    # 4. Check active_only=true -> MUST NOT include 'test_auditor'
    res_active = client.get("/roles?active_only=true")
    assert res_active.status_code == 200
    active_role_names = [r["name"] for r in res_active.json()]
    assert "test_auditor" not in active_role_names, "RULE VIOLATION: Inactive role appeared in active_only filter!"

    # 5. Delete custom role
    res_delete = client.delete(f"/roles/{role_id}")
    assert res_delete.status_code == 200
    assert res_delete.json()["success"] is True


def test_protect_super_admin_deletion():
    """Verifies super_admin role cannot be deleted."""
    res = client.get("/roles")
    super_admin = next(r for r in res.json() if r["name"] == "super_admin")
    res_del = client.delete(f"/roles/{super_admin['id']}")
    assert res_del.status_code == 400
    assert "super_admin" in res_del.json()["detail"]


def test_role_reads_require_authentication():
    app.dependency_overrides.pop(get_current_user_flexible, None)
    try:
        assert client.get("/roles").status_code == 401
    finally:
        app.dependency_overrides[get_current_user_flexible] = _test_super_admin


def test_regular_user_cannot_read_or_edit_permission_matrix():
    from core.rbac_db import get_role_by_name

    app.dependency_overrides[get_current_user_flexible] = lambda: {
        "id": "test-user",
        "email": "test-user@example.test",
        "full_name": "Test User",
        "role": "user",
        "created_at": "2026-01-01T00:00:00+00:00",
    }
    try:
        user_role = get_role_by_name("user")
        assert user_role is not None
        role_id = user_role["id"]

        assert client.get("/roles").status_code == 403
        assert client.get("/roles?active_only=true").status_code == 403
        assert client.get(f"/roles/{role_id}/permissions").status_code == 403
        assert client.put(
            f"/roles/{role_id}/permissions",
            json={"permissions": []},
        ).status_code == 403
    finally:
        app.dependency_overrides[get_current_user_flexible] = _test_super_admin


def test_admin_can_view_but_cannot_change_roles_or_permission_matrix():
    from core.rbac_db import get_role_by_name

    app.dependency_overrides[get_current_user_flexible] = lambda: {
        "id": "test-admin",
        "email": "test-admin@example.test",
        "full_name": "Test Admin",
        "role": "admin",
        "created_at": "2026-01-01T00:00:00+00:00",
    }
    try:
        role = get_role_by_name("admin")
        assert role is not None
        assert client.get("/roles").status_code == 200
        assert client.get("/roles?active_only=true").status_code == 200
        assert client.get(f"/roles/{role['id']}/permissions").status_code == 200
        assert client.put(
            f"/roles/{role['id']}/permissions",
            json={"permissions": []},
        ).status_code == 403
        assert client.put(
            "/roles/users/missing-user/assign-role",
            json={"role": "user"},
        ).status_code == 403
    finally:
        app.dependency_overrides[get_current_user_flexible] = _test_super_admin


def test_user_seed_matrix_matches_reference():
    roles = client.get("/roles").json()
    user_role = next(role for role in roles if role["name"] == "user")
    matrix = client.get(f"/roles/{user_role['id']}/permissions").json()
    by_resource = {row["resource"]: row for row in matrix}
    user_detail = by_resource["user_detail"]
    assert [user_detail[k] for k in ("can_view", "can_insert", "can_edit", "can_delete")] == [True] * 4
    knowledge_base = by_resource["knowledge_base"]
    assert [knowledge_base[k] for k in ("can_view", "can_insert", "can_edit", "can_delete")] == [True, False, False, False]
    for resource in ("role_management", "permission_matrix"):
        assert [by_resource[resource][k] for k in ("can_view", "can_insert", "can_edit", "can_delete")] == [False] * 4


def test_admin_seed_matrix_has_operations_but_read_only_role_controls():
    roles = client.get("/roles").json()
    admin_role = next(role for role in roles if role["name"] == "admin")
    matrix = client.get(f"/roles/{admin_role['id']}/permissions").json()
    by_resource = {row["resource"]: row for row in matrix}

    assert [by_resource["knowledge_base"][key] for key in ("can_view", "can_insert", "can_edit", "can_delete")] == [True] * 4
    assert [by_resource["role_management"][key] for key in ("can_view", "can_insert", "can_edit", "can_delete")] == [True, False, False, False]
    assert [by_resource["permission_matrix"][key] for key in ("can_view", "can_insert", "can_edit", "can_delete")] == [True, False, False, False]


def test_super_admin_permission_response_grants_all_actions():
    response = client.get("/roles/my-permissions")
    assert response.status_code == 200
    permissions = response.json()
    assert permissions["is_super_admin"] is True
    assert all(
        all(actions.values())
        for actions in permissions["permissions"].values()
    )


def test_user_directory_is_limited_to_current_account():
    app.dependency_overrides[get_current_user_flexible] = lambda: {
        "id": "test-user",
        "email": "test-user@example.test",
        "full_name": "Test User",
        "role": "user",
        "created_at": "2026-01-01T00:00:00+00:00",
    }
    try:
        response = client.get("/roles/users/list")
        assert response.status_code == 200
        assert response.json() == [{
            "id": "test-user",
            "email": "test-user@example.test",
            "full_name": "Test User",
            "role": "user",
            "created_at": "2026-01-01T00:00:00+00:00",
            "updated_at": "2026-01-01T00:00:00+00:00",
        }]
    finally:
        app.dependency_overrides[get_current_user_flexible] = _test_super_admin


def test_assigned_role_cannot_be_deleted():
    import time
    created = client.post("/roles", json={"name": f"assigned_{time.time_ns()}"}).json()
    registration = client.post("/auth/register", json={
        "email": f"assigned_{time.time_ns()}@example.test",
        "password": "Password123!",
        "full_name": "Assigned User",
    }).json()
    assigned = client.put(
        f"/roles/users/{registration['user']['id']}/assign-role",
        json={"role": created["name"]},
    )
    assert assigned.status_code == 200
    response = client.delete(f"/roles/{created['id']}")
    assert response.status_code == 409


def test_permission_matrix_update():
    """Verifies 2D permission matrix updates for a role."""
    res_roles = client.get("/roles")
    admin_role = next(r for r in res_roles.json() if r["name"] == "admin")
    role_id = admin_role["id"]

    # Fetch initial permissions
    res_perms = client.get(f"/roles/{role_id}/permissions")
    assert res_perms.status_code == 200
    matrix = res_perms.json()

    # Modify knowledge_base delete permission
    for row in matrix:
        if row["resource"] == "knowledge_base":
            row["can_delete"] = True

    res_put = client.put(f"/roles/{role_id}/permissions", json={"permissions": matrix})
    assert res_put.status_code == 200
    updated_matrix = res_put.json()
    kb_row = next(r for r in updated_matrix if r["resource"] == "knowledge_base")
    assert kb_row["can_delete"] is True


def test_signup_default_role_is_user():
    """Verifies that new users default to role 'user' upon registration."""
    import time
    email = f"student_{int(time.time())}@legalease.pk"
    res = client.post("/auth/register", json={
        "email": email,
        "password": "Password123!",
        "full_name": "Test Student User"
    })
    assert res.status_code == 201
    user_data = res.json()["user"]
    assert user_data["role"] == "user", f"Expected default role 'user', got {user_data['role']}"


def test_current_session_role_and_user_list():
    """Verifies retrieval of current session identity/role and full system users list."""
    res_session = client.get("/roles/current-session")
    assert res_session.status_code == 200
    session_data = res_session.json()
    assert "email" in session_data
    assert "role" in session_data
    assert session_data["role"] in ["super_admin", "admin", "user"]

    res_users = client.get("/roles/users/list")
    assert res_users.status_code == 200
    users = res_users.json()
    assert len(users) > 0
    assert all("email" in u and "role" in u for u in users)


def test_assign_role_lifecycle():
    """Verifies assigning admin, super_admin, and user roles to any registered account."""
    import time
    test_email = f"assignee_{int(time.time())}@legalease.pk"
    reg_res = client.post("/auth/register", json={
        "email": test_email,
        "password": "Password123!",
        "full_name": "Role Assignment Testee"
    })
    assert reg_res.status_code == 201
    user_id = reg_res.json()["user"]["id"]
    assert reg_res.json()["user"]["role"] == "user"

    # 1. Promote to 'admin'
    res_admin = client.put(f"/roles/users/{user_id}/assign-role", json={"role": "admin"})
    assert res_admin.status_code == 200
    assert res_admin.json()["role"] == "admin"

    # 2. Promote to 'super_admin'
    res_super = client.put(f"/roles/users/{user_id}/assign-role", json={"role": "super_admin"})
    assert res_super.status_code == 200
    assert res_super.json()["role"] == "super_admin"

    # 3. Demote back to 'user'
    res_user = client.put(f"/roles/users/{user_id}/assign-role", json={"role": "user"})
    assert res_user.status_code == 200
    assert res_user.json()["role"] == "user"

    # 4. Reject nonexistent role
    res_invalid = client.put(f"/roles/users/{user_id}/assign-role", json={"role": "nonexistent_role_999"})
    assert res_invalid.status_code == 400
    assert "does not exist" in res_invalid.json()["detail"]

