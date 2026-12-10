from core.logs_db import (
    log_user_detail_change,
    get_user_detail_logs,
    log_kb_activity,
    get_kb_logs,
    log_role_activity,
    get_role_activity_logs,
    export_logs_to_csv_string,
)
from core.user_db import log_login_attempt, get_login_logs


def test_login_logout_logs():
    """Verify login and logout events are recorded and retrievable."""
    log_login_attempt("test@example.com", "success", user_id="usr_001", ip_address="192.168.1.1")
    log_login_attempt("test@example.com", "logout", user_id="usr_001", ip_address="192.168.1.1")
    
    logs = get_login_logs(limit=10)
    assert len(logs) >= 2
    statuses = [l["status"] for l in logs[:2]]
    assert "logout" in statuses or "success" in statuses


def test_user_detail_logs():
    """Verify user detail modification logs."""
    rec = log_user_detail_change(
        user_id="usr_002",
        email="client@legal.pk",
        field_name="phone",
        old_val="+923001234567",
        new_val="+923009999999",
        changed_by="admin@legal.pk"
    )
    assert rec["field_name"] == "phone"
    assert rec["old_value"] == "+923001234567"
    assert rec["new_value"] == "+923009999999"
    assert rec["changed_by"] == "admin@legal.pk"

    all_logs = get_user_detail_logs(limit=10)
    assert len(all_logs) >= 1
    assert any(l["id"] == rec["id"] for l in all_logs)


def test_knowledge_base_logs():
    """Verify Knowledge Base activity logs."""
    rec = log_kb_activity(
        kb_name="Tax Law 2026",
        action="CREATE_VAULT",
        details="Created isolated collection qdrant_tax_2026",
        performed_by="advocate@chamber.pk",
        kb_id="kb_tax_01"
    )
    assert rec["action"] == "CREATE_VAULT"
    assert rec["kb_name"] == "Tax Law 2026"
    assert rec["performed_by"] == "advocate@chamber.pk"

    kb_logs = get_kb_logs(limit=10)
    assert len(kb_logs) >= 1
    assert any(l["id"] == rec["id"] for l in kb_logs)


def test_role_management_logs():
    """Verify Role management activity logs."""
    rec = log_role_activity(
        role_name="paralegal",
        action="UPDATE_PERMISSIONS",
        details="Granted can_view on knowledge_base",
        performed_by="super_admin@legal.pk",
        role_id="role_paralegal"
    )
    assert rec["action"] == "UPDATE_PERMISSIONS"
    assert rec["role_name"] == "paralegal"

    role_logs = get_role_activity_logs(limit=10)
    assert len(role_logs) >= 1
    assert any(l["id"] == rec["id"] for l in role_logs)


def test_csv_export():
    """Verify CSV string generation for all log categories."""
    csv_ud = export_logs_to_csv_string("user_detail")
    assert "User id,Email,Field,Old Value,New Value,Changed By,Timestamp" in csv_ud

    csv_kb = export_logs_to_csv_string("knowledge_base")
    assert "KB ID,KB Name,Action,Details,Performed By,Timestamp" in csv_kb

    csv_rm = export_logs_to_csv_string("role_management")
    assert "Role ID,Role Name,Action,Details,Performed By,Timestamp" in csv_rm
