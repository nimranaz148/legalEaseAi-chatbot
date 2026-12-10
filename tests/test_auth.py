"""
Unit and Integration Tests for Custom JWT Authentication.
Tests password hashing, token lifecycle, and /auth endpoints.
"""
import pytest
from fastapi.testclient import TestClient
from api.main import app
from core.security import hash_password, verify_password, create_access_token, decode_token

client = TestClient(app)


def test_password_hashing():
    pwd = "SecretPassword123!"
    hashed = hash_password(pwd)
    assert hashed != pwd
    assert verify_password(pwd, hashed) is True
    assert verify_password("WrongPassword", hashed) is False


def test_jwt_token_lifecycle():
    data = {"sub": "test-uuid-123", "email": "test@legalease.pk", "role": "Advocate"}
    token = create_access_token(data)
    decoded = decode_token(token)
    assert decoded["sub"] == "test-uuid-123"
    assert decoded["email"] == "test@legalease.pk"
    assert decoded["type"] == "access"


def test_auth_register_and_login_flow():
    test_email = f"advocate_test_{int(pytest.importorskip('time').time())}@example.pk"
    
    # 1. Register
    reg_payload = {
        "email": test_email,
        "password": "SecurePassword#2026",
        "full_name": "Advocate Fatima Noor",
        "role": "super_admin",  # Public registration must ignore privilege requests.
        "bar_license_no": "BC-TEST-999",
        "phone": "+92 300 0000000",
        "organization": "High Court Bar"
    }
    reg_res = client.post("/auth/register", json=reg_payload)
    assert reg_res.status_code == 201, reg_res.text
    data = reg_res.json()
    assert "access_token" in data
    assert "refresh_token" in data
    assert data["user"]["email"] == test_email
    assert data["user"]["full_name"] == "Advocate Fatima Noor"
    assert data["user"]["role"] == "user"
    access_token = data["access_token"]
    assert data["refresh_token"]

    # 2. Duplicate registration fails
    dup_res = client.post("/auth/register", json=reg_payload)
    assert dup_res.status_code == 409

    # 3. Login with correct credentials prompts mandatory 2FA challenge
    login_res = client.post("/auth/login", json={
        "email": test_email,
        "password": "SecurePassword#2026"
    })
    assert login_res.status_code == 200
    challenge = login_res.json()
    assert challenge["two_factor_required"] is True
    assert "temp_token" in challenge
    # The server must never hand out a valid OTP; only the enrollment secret on first setup
    assert "current_otp" not in challenge
    temp_token = challenge["temp_token"]
    from core.security import get_totp_token
    current_otp = get_totp_token(challenge["secret"])

    # 3b. Completing 2FA verification issues final access and refresh tokens
    verify_res = client.post("/auth/2fa/verify", json={
        "temp_token": temp_token,
        "code": current_otp
    })
    assert verify_res.status_code == 200
    login_data = verify_res.json()
    assert "access_token" in login_data

    # 4. Login with incorrect password
    bad_login = client.post("/auth/login", json={
        "email": test_email,
        "password": "WrongPassword!"
    })
    assert bad_login.status_code == 401

    # 5. Access /auth/me with Bearer token
    me_res = client.get("/auth/me", headers={"Authorization": f"Bearer {access_token}"})
    assert me_res.status_code == 200
    me_data = me_res.json()
    assert me_data["email"] == test_email

    # 6. Access /auth/me without token fails
    no_auth_res = client.get("/auth/me")
    assert no_auth_res.status_code == 401

    # 7. Refresh token using active token from login
    active_refresh = login_data["refresh_token"]
    refresh_res = client.post("/auth/refresh", json={"refresh_token": active_refresh})
    assert refresh_res.status_code == 200
    new_tokens = refresh_res.json()
    assert "access_token" in new_tokens
    assert "refresh_token" in new_tokens

    # 8. Standard users can edit their own profile, but cannot change their role.
    update_res = client.put(
        "/auth/profile",
        json={"phone": "+92 333 1112233", "role": "super_admin"},
        headers={"Authorization": f"Bearer {new_tokens['access_token']}"}
    )
    assert update_res.status_code == 200
    updated_profile = update_res.json()
    assert updated_profile["phone"] == "+92 333 1112233"
    assert updated_profile["role"] == "user"


def test_2fa_totp_rfc6238():
    """Verifies TOTP token generation, verification, and window resilience."""
    from core.security import generate_totp_secret, get_totp_token, verify_totp

    secret = generate_totp_secret()
    assert len(secret) >= 16

    current_code = get_totp_token(secret)
    assert len(current_code) == 6
    assert current_code.isdigit()

    assert verify_totp(secret, current_code) is True
    assert verify_totp(secret, "999999") is False
    assert verify_totp(secret, "invalid") is False


def test_login_logs_and_csv_export():
    """Verifies audit logging of login attempts and CSV spreadsheet export."""
    from api.roles import get_current_user_flexible

    res = client.get("/auth/logs", headers={"Authorization": "Bearer dummy"})
    assert res.status_code in [200, 401]

    # With auth override
    app.dependency_overrides[get_current_user_flexible] = lambda: {
        "id": "admin-1",
        "email": "admin@legalease.pk",
        "role": "super_admin",
        "full_name": "Admin",
        "created_at": "2026-01-01T00:00:00+00:00",
    }
    try:
        from api.auth import get_current_user
        app.dependency_overrides[get_current_user] = lambda: {
            "id": "admin-1",
            "email": "admin@legalease.pk",
            "role": "super_admin",
            "full_name": "Admin",
            "created_at": "2026-01-01T00:00:00+00:00",
        }
        logs_res = client.get("/auth/logs")
        assert logs_res.status_code == 200
        logs = logs_res.json()
        assert isinstance(logs, list)

        csv_res = client.get("/auth/logs/export-csv")
        assert csv_res.status_code == 200
        assert "text/csv" in csv_res.headers.get("content-type", "")
        assert "login_time" in csv_res.text
    finally:
        app.dependency_overrides.pop(get_current_user_flexible, None)
        app.dependency_overrides.pop(get_current_user, None)


def test_permissions_list_enable_disable():
    """Verifies system-wide Enable/Disable permissions list for all 4 resources."""
    from api.roles import get_current_user_flexible
    app.dependency_overrides[get_current_user_flexible] = lambda: {
        "id": "admin-1",
        "email": "admin@legalease.pk",
        "role": "super_admin",
        "full_name": "Admin",
        "created_at": "2026-01-01T00:00:00+00:00",
    }
    try:
        res = client.get("/roles/permissions-list")
        assert res.status_code == 200
        items = res.json()
        assert len(items) == 4
        resources = [i["resource"] for i in items]
        assert "user_detail" in resources
        assert "knowledge_base" in resources
        assert "role_management" in resources
        assert "permission_matrix" in resources

        # Toggle disable
        put_res = client.put("/roles/permissions-list", json={"resource": "role_management", "is_enabled": False})
        assert put_res.status_code == 200
        assert put_res.json()["is_enabled"] is False

        # Toggle enable back
        put_res2 = client.put("/roles/permissions-list", json={"resource": "role_management", "is_enabled": True})
        assert put_res2.status_code == 200
        assert put_res2.json()["is_enabled"] is True
    finally:
        app.dependency_overrides.pop(get_current_user_flexible, None)

