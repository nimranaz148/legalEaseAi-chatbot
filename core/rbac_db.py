"""
RBAC Database Layer for Role Management and Permission Matrix.
Connects with Supabase PostgreSQL via PostgREST / direct queries
with SQLite fallback (data/users.db) for offline resilience.
Law-agnostic and clean modular architecture.
"""
from datetime import datetime, timezone
import sqlite3
import urllib.parse
import urllib.request
from typing import Optional, Dict, Any, List
import uuid

from core.user_db import _is_supabase_live, _supabase_request, _get_sqlite_db_path

RESOURCES = ["user_detail", "knowledge_base", "role_management", "permission_matrix"]

DEFAULT_ROLES_CONFIG = {
    "super_admin": {
        "user_detail": (True, True, True, True),
        "knowledge_base": (True, True, True, True),
        "role_management": (True, True, True, True),
        "permission_matrix": (True, True, True, True),
    },
    "admin": {
        "user_detail": (True, False, True, False),
        "knowledge_base": (True, True, True, True),
        "role_management": (True, False, False, False),
        "permission_matrix": (True, False, False, False),
    },
    "user": {
        "user_detail": (True, True, True, True),
        "knowledge_base": (True, False, False, False),
        "role_management": (False, False, False, False),
        "permission_matrix": (False, False, False, False),
    },
    "test_user": {
        "user_detail": (True, False, True, False),
        "knowledge_base": (False, False, False, False),
        "role_management": (False, False, False, False),
        "permission_matrix": (False, False, False, False),
    },
}


def _ensure_default_roles_seeded():
    """Seeds default system roles and permissions into local fallback DB if missing."""
    db_path = _get_sqlite_db_path()
    with sqlite3.connect(db_path) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS roles (
                id TEXT PRIMARY KEY,
                name TEXT UNIQUE NOT NULL,
                is_active INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS role_permissions (
                id TEXT PRIMARY KEY,
                role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
                resource TEXT NOT NULL,
                can_view INTEGER NOT NULL DEFAULT 0,
                can_insert INTEGER NOT NULL DEFAULT 0,
                can_edit INTEGER NOT NULL DEFAULT 0,
                can_delete INTEGER NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL,
                UNIQUE(role_id, resource)
            );
        """)
        now_iso = datetime.now(timezone.utc).isoformat()
        for role_name, perms in DEFAULT_ROLES_CONFIG.items():
            cur = conn.cursor()
            cur.execute("SELECT id FROM roles WHERE LOWER(name) = ?", (role_name,))
            row = cur.fetchone()
            if row:
                role_id = row[0]
            else:
                role_id = str(uuid.uuid4())
                cur.execute(
                    "INSERT INTO roles (id, name, is_active, created_at, updated_at) VALUES (?, ?, 1, ?, ?)",
                    (role_id, role_name, now_iso, now_iso),
                )
            for resource, (can_v, can_i, can_e, can_d) in perms.items():
                cur.execute("""
                    INSERT INTO role_permissions (id, role_id, resource, can_view, can_insert, can_edit, can_delete, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(role_id, resource) DO UPDATE
                    SET updated_at = excluded.updated_at
                """, (
                    str(uuid.uuid4()),
                    role_id,
                    resource,
                    1 if can_v else 0,
                    1 if can_i else 0,
                    1 if can_e else 0,
                    1 if can_d else 0,
                    now_iso
                ))
        conn.commit()


def get_all_roles(active_only: bool = False) -> List[Dict[str, Any]]:
    """Retrieves all roles from Supabase or SQLite fallback."""
    _ensure_default_roles_seeded()
    if _is_supabase_live():
        path = "roles?select=*&order=created_at.asc"
        if active_only:
            path += "&is_active=eq.true"
        res = _supabase_request(path, method="GET")
        if res is not None and isinstance(res, list):
            return res

    # SQLite fallback
    db_path = _get_sqlite_db_path()
    with sqlite3.connect(db_path) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        query = "SELECT * FROM roles"
        if active_only:
            query += " WHERE is_active = 1"
        query += " ORDER BY created_at ASC"
        cur.execute(query)
        rows = cur.fetchall()
        return [
            {
                "id": r["id"],
                "name": r["name"],
                "is_active": bool(r["is_active"]),
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
            }
            for r in rows
        ]


def get_role_by_id(role_id: str) -> Optional[Dict[str, Any]]:
    """Retrieves a single role by ID."""
    _ensure_default_roles_seeded()
    if _is_supabase_live():
        res = _supabase_request(f"roles?id=eq.{role_id}&select=*", method="GET")
        if res and isinstance(res, list) and len(res) > 0:
            return res[0]
        return None

    db_path = _get_sqlite_db_path()
    with sqlite3.connect(db_path) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute("SELECT * FROM roles WHERE id = ?", (role_id,))
        r = cur.fetchone()
        if not r:
            return None
        return {
            "id": r["id"],
            "name": r["name"],
            "is_active": bool(r["is_active"]),
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
        }


def get_role_by_name(name: str) -> Optional[Dict[str, Any]]:
    """Retrieves a single role by unique name."""
    _ensure_default_roles_seeded()
    clean_name = name.strip().lower()
    if _is_supabase_live():
        encoded = urllib.parse.quote(clean_name)
        res = _supabase_request(f"roles?name=eq.{encoded}&select=*", method="GET")
        if res and isinstance(res, list) and len(res) > 0:
            return res[0]
        return None

    db_path = _get_sqlite_db_path()
    with sqlite3.connect(db_path) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute("SELECT * FROM roles WHERE LOWER(name) = ?", (clean_name,))
        r = cur.fetchone()
        if not r:
            return None
        return {
            "id": r["id"],
            "name": r["name"],
            "is_active": bool(r["is_active"]),
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
        }


def create_role(name: str, is_active: bool = True) -> Dict[str, Any]:
    """Creates a new role and seeds empty/default permissions for all 4 resources."""
    clean_name = name.strip().lower().replace(" ", "_")
    now_iso = datetime.now(timezone.utc).isoformat()
    role_id = str(uuid.uuid4())

    record = {
        "id": role_id,
        "name": clean_name,
        "is_active": is_active,
        "created_at": now_iso,
        "updated_at": now_iso,
    }

    # 1. Supabase attempt
    if _is_supabase_live():
        res = _supabase_request("roles", method="POST", body=record)
        if res and isinstance(res, list) and len(res) > 0:
            role_id = res[0]["id"]
            record = res[0]
            # Seed default permissions in Supabase
            for res_name in RESOURCES:
                perm_rec = {
                    "role_id": role_id,
                    "resource": res_name,
                    "can_view": False,
                    "can_insert": False,
                    "can_edit": False,
                    "can_delete": False,
                    "updated_at": now_iso,
                }
                _supabase_request("role_permissions", method="POST", body=perm_rec)

    # 2. SQLite fallback (always keep SQLite in sync)
    db_path = _get_sqlite_db_path()
    with sqlite3.connect(db_path) as conn:
        cur = conn.cursor()
        cur.execute(
            "INSERT OR REPLACE INTO roles (id, name, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            (role_id, clean_name, 1 if is_active else 0, now_iso, now_iso),
        )
        for res_name in RESOURCES:
            rp_id = str(uuid.uuid4())
            cur.execute(
                """
                INSERT OR IGNORE INTO role_permissions (id, role_id, resource, can_view, can_insert, can_edit, can_delete, updated_at)
                VALUES (?, ?, ?, 0, 0, 0, 0, ?)
                """,
                (rp_id, role_id, res_name, now_iso),
            )
        conn.commit()

    return record


def update_role(
    role_id: str,
    name: Optional[str] = None,
    is_active: Optional[bool] = None,
) -> Optional[Dict[str, Any]]:
    """Updates role name or active status."""
    now_iso = datetime.now(timezone.utc).isoformat()
    update_payload: Dict[str, Any] = {"updated_at": now_iso}

    if name is not None:
        update_payload["name"] = name.strip().lower().replace(" ", "_")
    if is_active is not None:
        update_payload["is_active"] = is_active

    if _is_supabase_live():
        res = _supabase_request(f"roles?id=eq.{role_id}", method="PATCH", body=update_payload)
        if res and isinstance(res, list) and len(res) > 0:
            return res[0]

    # SQLite fallback
    db_path = _get_sqlite_db_path()
    with sqlite3.connect(db_path) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        set_clauses = []
        vals = []
        for k, v in update_payload.items():
            if k == "is_active":
                set_clauses.append(f"{k} = ?")
                vals.append(1 if v else 0)
            else:
                set_clauses.append(f"{k} = ?")
                vals.append(v)
        vals.append(role_id)
        cur.execute(f"UPDATE roles SET {', '.join(set_clauses)} WHERE id = ?", vals)
        conn.commit()

        cur.execute("SELECT * FROM roles WHERE id = ?", (role_id,))
        r = cur.fetchone()
        if not r:
            return None
        return {
            "id": r["id"],
            "name": r["name"],
            "is_active": bool(r["is_active"]),
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
        }


def delete_role(role_id: str) -> bool:
    """Deletes a role and its permissions. Protects 'super_admin' from deletion."""
    role = get_role_by_id(role_id)
    if not role or role["name"] == "super_admin":
        return False

    if _is_supabase_live():
        _supabase_request(f"roles?id=eq.{role_id}", method="DELETE")

    # SQLite fallback
    db_path = _get_sqlite_db_path()
    with sqlite3.connect(db_path) as conn:
        cur = conn.cursor()
        cur.execute("DELETE FROM role_permissions WHERE role_id = ?", (role_id,))
        cur.execute("DELETE FROM roles WHERE id = ?", (role_id,))
        conn.commit()

    return True


def get_role_permissions(role_id: str) -> List[Dict[str, Any]]:
    """Retrieves the permissions matrix for a specific role across all resources."""
    existing_perms: Dict[str, Dict[str, Any]] = {}

    if _is_supabase_live():
        res = _supabase_request(f"role_permissions?role_id=eq.{role_id}&select=*", method="GET")
        if res is not None and isinstance(res, list):
            for p in res:
                existing_perms[p["resource"]] = p

    if not existing_perms and not _is_supabase_live():
        db_path = _get_sqlite_db_path()
        with sqlite3.connect(db_path) as conn:
            conn.row_factory = sqlite3.Row
            cur = conn.cursor()
            cur.execute("SELECT * FROM role_permissions WHERE role_id = ?", (role_id,))
            for r in cur.fetchall():
                existing_perms[r["resource"]] = {
                    "id": r["id"],
                    "role_id": r["role_id"],
                    "resource": r["resource"],
                    "can_view": bool(r["can_view"]),
                    "can_insert": bool(r["can_insert"]),
                    "can_edit": bool(r["can_edit"]),
                    "can_delete": bool(r["can_delete"]),
                    "updated_at": r["updated_at"],
                }

    # Ensure all 4 resources are present in the output
    matrix = []
    for res_name in RESOURCES:
        if res_name in existing_perms:
            matrix.append(existing_perms[res_name])
        else:
            matrix.append({
                "id": str(uuid.uuid4()),
                "role_id": role_id,
                "resource": res_name,
                "can_view": False,
                "can_insert": False,
                "can_edit": False,
                "can_delete": False,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            })

    return matrix


def update_role_permissions_batch(
    role_id: str,
    permissions: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Updates the full 4-resource permission matrix for a role."""
    now_iso = datetime.now(timezone.utc).isoformat()
    updated_list = []

    for item in permissions:
        resource = item.get("resource")
        if resource not in RESOURCES:
            continue

        can_v = bool(item.get("can_view", False))
        can_i = bool(item.get("can_insert", False))
        can_e = bool(item.get("can_edit", False))
        can_d = bool(item.get("can_delete", False))

        payload = {
            "role_id": role_id,
            "resource": resource,
            "can_view": can_v,
            "can_insert": can_i,
            "can_edit": can_e,
            "can_delete": can_d,
            "updated_at": now_iso,
        }

        # Supabase update
        if _is_supabase_live():
            res = _supabase_request(
                f"role_permissions?role_id=eq.{role_id}&resource=eq.{resource}",
                method="PATCH",
                body=payload,
            )
            if not res or len(res) == 0:
                _supabase_request("role_permissions", method="POST", body=payload)

        # SQLite update
        db_path = _get_sqlite_db_path()
        with sqlite3.connect(db_path) as conn:
            cur = conn.cursor()
            rp_id = str(uuid.uuid4())
            cur.execute(
                """
                INSERT INTO role_permissions (id, role_id, resource, can_view, can_insert, can_edit, can_delete, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (role_id, resource) DO UPDATE
                SET can_view = excluded.can_view,
                    can_insert = excluded.can_insert,
                    can_edit = excluded.can_edit,
                    can_delete = excluded.can_delete,
                    updated_at = excluded.updated_at
                """,
                (
                    rp_id,
                    role_id,
                    resource,
                    1 if can_v else 0,
                    1 if can_i else 0,
                    1 if can_e else 0,
                    1 if can_d else 0,
                    now_iso,
                ),
            )
            conn.commit()

        updated_list.append(payload)

    return get_role_permissions(role_id)


def check_user_permission(role_name: str, resource: str, action: str) -> bool:
    """
    Checks if a role has permission for a specific resource and action.
    'super_admin' always has unrestricted access across all resources.
    """
    clean_role = (role_name or "").strip().lower()
    if clean_role == "super_admin":
        return True

    role = get_role_by_name(clean_role)
    if not role or not role.get("is_active", True):
        return False

    perms = get_role_permissions(role["id"])
    action_key = f"can_{action}" if not action.startswith("can_") else action

    for p in perms:
        if p["resource"] == resource:
            return bool(p.get(action_key, False))

    return False


# ================= System Permissions List (Module Enable/Disable) =================

def _init_system_permissions_table():
    """Initializes system_permissions table and seeds default active state for all 4 resources."""
    db_path = _get_sqlite_db_path()
    with sqlite3.connect(db_path) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS system_permissions (
                resource TEXT PRIMARY KEY,
                is_enabled INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL
            );
        """)
        now_iso = datetime.now(timezone.utc).isoformat()
        for res in RESOURCES:
            conn.execute(
                "INSERT OR IGNORE INTO system_permissions (resource, is_enabled, updated_at) VALUES (?, 1, ?)",
                (res, now_iso)
            )
        conn.commit()


def get_system_permissions() -> List[Dict[str, Any]]:
    """Retrieves the system-wide Enable/Disable status for all 4 resources."""
    _init_system_permissions_table()

    # 1. Supabase attempt
    if _is_supabase_live():
        sb_res = _supabase_request("system_permissions?select=*")
        found = {r["resource"]: bool(r.get("is_enabled", True)) for r in (sb_res or [])}
        return [{"resource": res, "is_enabled": found.get(res, True)} for res in RESOURCES]

    # 2. SQLite fallback
    db_path = _get_sqlite_db_path()
    with sqlite3.connect(db_path) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute("SELECT resource, is_enabled, updated_at FROM system_permissions")
        rows = cur.fetchall()
        # Build map with defaults
        found = {r["resource"]: bool(r["is_enabled"]) for r in rows}
        result = []
        for res in RESOURCES:
            result.append({
                "resource": res,
                "is_enabled": found.get(res, True),
            })
        return result


def update_system_permission(resource: str, is_enabled: bool) -> Dict[str, Any]:
    """Updates the Enable/Disable status for a specific resource."""
    _init_system_permissions_table()
    now_iso = datetime.now(timezone.utc).isoformat()

    # 1. Supabase
    if _is_supabase_live():
        _supabase_request(
            f"system_permissions?resource=eq.{resource}",
            method="PATCH",
            body={"is_enabled": is_enabled, "updated_at": now_iso}
        )

    # 2. SQLite
    db_path = _get_sqlite_db_path()
    with sqlite3.connect(db_path) as conn:
        conn.execute(
            """
            INSERT INTO system_permissions (resource, is_enabled, updated_at)
            VALUES (?, ?, ?)
            ON CONFLICT (resource) DO UPDATE
            SET is_enabled = excluded.is_enabled,
                updated_at = excluded.updated_at
            """,
            (resource, 1 if is_enabled else 0, now_iso)
        )
        conn.commit()

    return {"resource": resource, "is_enabled": is_enabled, "updated_at": now_iso}
