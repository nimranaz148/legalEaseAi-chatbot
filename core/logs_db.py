"""
Comprehensive Activity Logs Database Layer for Legal Assistant Admin Panel.
Tracks:
1. User Detail Changes (profile field modifications, role alterations)
2. Knowledge Base Activity (vault creations, document uploads, deletions, inspections)
3. Role Management Activity (role creations, status updates, permissions matrix alterations)
Uses SQLite local persistence (data/users.db) with Supabase PostgreSQL fallback support.
Law-agnostic and clean modular architecture.
"""
from datetime import datetime, timezone
import io
import csv
import sqlite3
import uuid
from typing import Optional, Dict, Any, List
from core.user_db import (
    _get_sqlite_db_path,
    _is_supabase_live,
    _supabase_request,
    get_login_logs,
)


def _init_logs_tables():
    """Initializes dedicated audit log tables in SQLite."""
    db_path = _get_sqlite_db_path()
    with sqlite3.connect(db_path) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS user_detail_logs (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                email TEXT NOT NULL,
                field_name TEXT NOT NULL,
                old_value TEXT,
                new_value TEXT,
                changed_by TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
        """)

        conn.execute("""
            CREATE TABLE IF NOT EXISTS knowledge_base_logs (
                id TEXT PRIMARY KEY,
                kb_id TEXT,
                kb_name TEXT NOT NULL,
                action TEXT NOT NULL,
                details TEXT,
                performed_by TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
        """)

        conn.execute("""
            CREATE TABLE IF NOT EXISTS role_management_logs (
                id TEXT PRIMARY KEY,
                role_id TEXT,
                role_name TEXT NOT NULL,
                action TEXT NOT NULL,
                details TEXT,
                performed_by TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
        """)
        conn.commit()


# ================= 1. User Detail Changing Logs =================

def log_user_detail_change(
    user_id: str,
    email: str,
    field_name: str,
    old_val: Optional[str],
    new_val: Optional[str],
    changed_by: str,
) -> Dict[str, Any]:
    """Records an audit event whenever user details/profile attributes are altered."""
    _init_logs_tables()
    log_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    record = {
        "id": log_id,
        "user_id": str(user_id),
        "email": str(email).strip().lower(),
        "field_name": str(field_name),
        "old_value": str(old_val) if old_val is not None else "",
        "new_value": str(new_val) if new_val is not None else "",
        "changed_by": str(changed_by),
        "created_at": now_iso,
    }

    # 1. Supabase attempt if configured
    if _is_supabase_live():
        _supabase_request("user_detail_logs", method="POST", body=record)

    # 2. SQLite local database
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.execute(
            """
            INSERT INTO user_detail_logs (id, user_id, email, field_name, old_value, new_value, changed_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["id"],
                record["user_id"],
                record["email"],
                record["field_name"],
                record["old_value"],
                record["new_value"],
                record["changed_by"],
                record["created_at"],
            ),
        )
        conn.commit()

    return record


def get_user_detail_logs(limit: int = 50, offset: int = 0) -> List[Dict[str, Any]]:
    """Retrieves user detail change logs, newest first."""
    _init_logs_tables()
    if _is_supabase_live():
        res = _supabase_request(f"user_detail_logs?select=*&order=created_at.desc&limit={limit}&offset={offset}")
        if res and isinstance(res, list) and len(res) > 0:
            return res

    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute(
            "SELECT * FROM user_detail_logs ORDER BY created_at DESC LIMIT ? OFFSET ?",
            (limit, offset),
        )
        return [dict(r) for r in cur.fetchall()]


# ================= 2. Knowledge Base Activity Logs =================

def log_kb_activity(
    kb_name: str,
    action: str,
    details: Optional[str] = None,
    performed_by: str = "system",
    kb_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Records an audit event whenever a knowledge base vault is created, modified, or populated."""
    _init_logs_tables()
    log_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    record = {
        "id": log_id,
        "kb_id": str(kb_id or ""),
        "kb_name": str(kb_name),
        "action": str(action).upper(),
        "details": str(details or ""),
        "performed_by": str(performed_by),
        "created_at": now_iso,
    }

    if _is_supabase_live():
        _supabase_request("knowledge_base_logs", method="POST", body=record)

    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.execute(
            """
            INSERT INTO knowledge_base_logs (id, kb_id, kb_name, action, details, performed_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["id"],
                record["kb_id"],
                record["kb_name"],
                record["action"],
                record["details"],
                record["performed_by"],
                record["created_at"],
            ),
        )
        conn.commit()

    return record


def get_kb_logs(limit: int = 50, offset: int = 0) -> List[Dict[str, Any]]:
    """Retrieves knowledge base activity logs, newest first."""
    _init_logs_tables()
    if _is_supabase_live():
        res = _supabase_request(f"knowledge_base_logs?select=*&order=created_at.desc&limit={limit}&offset={offset}")
        if res and isinstance(res, list) and len(res) > 0:
            return res

    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute(
            "SELECT * FROM knowledge_base_logs ORDER BY created_at DESC LIMIT ? OFFSET ?",
            (limit, offset),
        )
        return [dict(r) for r in cur.fetchall()]


# ================= 3. Role Management Activity Logs =================

def log_role_activity(
    role_name: str,
    action: str,
    details: Optional[str] = None,
    performed_by: str = "system",
    role_id: Optional[str] = None,
) -> Dict[str, Any]:
    """Records an audit event whenever roles or permission matrix rules are changed."""
    _init_logs_tables()
    log_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    record = {
        "id": log_id,
        "role_id": str(role_id or ""),
        "role_name": str(role_name),
        "action": str(action).upper(),
        "details": str(details or ""),
        "performed_by": str(performed_by),
        "created_at": now_iso,
    }

    if _is_supabase_live():
        _supabase_request("role_management_logs", method="POST", body=record)

    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.execute(
            """
            INSERT INTO role_management_logs (id, role_id, role_name, action, details, performed_by, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["id"],
                record["role_id"],
                record["role_name"],
                record["action"],
                record["details"],
                record["performed_by"],
                record["created_at"],
            ),
        )
        conn.commit()

    return record


def get_role_activity_logs(limit: int = 50, offset: int = 0) -> List[Dict[str, Any]]:
    """Retrieves role management activity logs, newest first."""
    _init_logs_tables()
    if _is_supabase_live():
        res = _supabase_request(f"role_management_logs?select=*&order=created_at.desc&limit={limit}&offset={offset}")
        if res and isinstance(res, list) and len(res) > 0:
            return res

    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute(
            "SELECT * FROM role_management_logs ORDER BY created_at DESC LIMIT ? OFFSET ?",
            (limit, offset),
        )
        return [dict(r) for r in cur.fetchall()]


# ================= CSV Export Utility =================

def export_logs_to_csv_string(category: str) -> str:
    """Serializes the requested log category into a valid CSV string for download."""
    output = io.StringIO()
    writer = csv.writer(output)

    if category == "login":
        writer.writerow(["Log ID", "User ID", "Email", "Status", "IP Address", "User Agent", "Timestamp"])
        for l in get_login_logs(limit=500):
            writer.writerow([
                l.get("id"),
                l.get("user_id"),
                l.get("email"),
                l.get("status"),
                l.get("ip_address"),
                l.get("user_agent"),
                l.get("login_time"),
            ])
    elif category == "user_detail":
        writer.writerow(["User id", "Email", "Field", "Old Value", "New Value", "Changed By", "Timestamp"])
        for l in get_user_detail_logs(limit=500):
            writer.writerow([
                l.get("user_id"),
                l.get("email"),
                l.get("field_name"),
                l.get("old_value"),
                l.get("new_value"),
                l.get("changed_by"),
                l.get("created_at"),
            ])
    elif category == "knowledge_base":
        writer.writerow(["KB ID", "KB Name", "Action", "Details", "Performed By", "Timestamp"])
        for l in get_kb_logs(limit=500):
            writer.writerow([
                l.get("kb_id"),
                l.get("kb_name"),
                l.get("action"),
                l.get("details"),
                l.get("performed_by"),
                l.get("created_at"),
            ])
    elif category == "role_management":
        writer.writerow(["Role ID", "Role Name", "Action", "Details", "Performed By", "Timestamp"])
        for l in get_role_activity_logs(limit=500):
            writer.writerow([
                l.get("role_id"),
                l.get("role_name"),
                l.get("action"),
                l.get("details"),
                l.get("performed_by"),
                l.get("created_at"),
            ])
    else:
        raise ValueError(f"Unknown log category: {category}")

    return output.getvalue()
