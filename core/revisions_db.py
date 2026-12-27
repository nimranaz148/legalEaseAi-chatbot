"""
System Revisions & State Diff Rollback Database Layer.
Tracks configuration snapshots, role/permission matrix versions,
and provides unified/split diff computation and rollback capabilities.
Law-agnostic and clean modular architecture.
"""
from datetime import datetime, timezone
import difflib
import json
import sqlite3
from typing import Optional, Dict, Any, List
from core.config import get_settings
from core.user_db import (
    _get_sqlite_db_path,
)

# Revision target types whose before_state can be re-applied by reverse_revision.
PERMISSION_MATRIX = "PERMISSION_MATRIX"
SYSTEM_PERMISSION = "SYSTEM_PERMISSION"
from core.logs_db import log_role_activity


def _init_revisions_db():
    """Initializes system_revisions table. The wireframe sample revisions
    (RV-01, RV-02) are seeded only in DEMO_MODE: they describe no live state."""
    db_path = _get_sqlite_db_path()
    with sqlite3.connect(db_path) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS system_revisions (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                description TEXT,
                author TEXT NOT NULL,
                target_type TEXT NOT NULL,
                target_id TEXT,
                before_state TEXT NOT NULL,
                after_state TEXT NOT NULL,
                is_reversed INTEGER DEFAULT 0,
                reversed_at TEXT,
                reversed_by TEXT,
                created_at TEXT NOT NULL
            );
        """)
        conn.commit()

        # Check if empty, seed RV-01 and RV-02 from wireframe
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) FROM system_revisions")
        count = cur.fetchone()[0]
        if count == 0 and get_settings().DEMO_MODE:
            _seed_default_revisions(conn)


def _seed_default_revisions(conn: sqlite3.Connection):
    """Seeds RV-01 (23-11-2026) and RV-02 (24-11-2026) matching Eraser wireframe."""
    rv01_before = {
        "roles": ["super_admin", "admin", "user"],
        "permissions": {
            "admin": {
                "user_detail": {"view": True, "edit": True, "delete": True},
                "knowledge_base": {"view": True, "edit": True, "delete": True},
                "role_management": {"view": True, "edit": True, "delete": True},
                "permission_matrix": {"view": True, "edit": True, "delete": True},
            }
        },
        "two_factor_policy": "OPTIONAL",
    }
    rv01_after = {
        "roles": ["super_admin", "admin", "user"],
        "permissions": {
            "admin": {
                "user_detail": {"view": True, "edit": True, "delete": False},
                "knowledge_base": {"view": True, "edit": True, "delete": True},
                "role_management": {"view": True, "edit": False, "delete": False},
                "permission_matrix": {"view": True, "edit": False, "delete": False},
            }
        },
        "two_factor_policy": "OPTIONAL",
    }

    rv02_before = {
        "role_management_view": "ALL_ROLES",
        "permission_matrix_filter": "ALL_ROLES",
        "two_factor_policy": "OPTIONAL",
        "resources_enabled": {
            "user_detail": True,
            "knowledge_base": True,
            "role_management": True,
            "permission_matrix": True,
        },
    }
    rv02_after = {
        "role_management_view": "ACTIVE_ROLES_ONLY",
        "permission_matrix_filter": "ACTIVE_ROLES_ONLY",
        "two_factor_policy": "MANDATORY_RFC_6238",
        "resources_enabled": {
            "user_detail": True,
            "knowledge_base": True,
            "role_management": True,
            "permission_matrix": True,
        },
    }

    revisions = [
        (
            "RV-01",
            "Initial RBAC Matrix Baseline & Privilege Hardening",
            "Restricted admin role to read-only for role management and permission matrix; disabled user deletion for non-superadmin.",
            "super_admin@legal.pk",
            "PERMISSION_MATRIX",
            "admin",
            json.dumps(rv01_before, indent=2),
            json.dumps(rv01_after, indent=2),
            0,
            None,
            None,
            "2026-11-23T10:30:00Z",
        ),
        (
            "RV-02",
            "Mandatory 2FA Policy & Active Role Matrix Filter",
            "Enforced RFC 6238 TOTP authentication challenge on all accounts; filtered inactive roles from matrix display.",
            "security_officer@legal.pk",
            "SECURITY_POLICY",
            "global",
            json.dumps(rv02_before, indent=2),
            json.dumps(rv02_after, indent=2),
            0,
            None,
            None,
            "2026-11-24T14:15:00Z",
        ),
    ]

    conn.executemany(
        """
        INSERT INTO system_revisions (
            id, title, description, author, target_type, target_id,
            before_state, after_state, is_reversed, reversed_at, reversed_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        revisions,
    )
    conn.commit()


def create_revision(
    rev_id: str,
    title: str,
    author: str,
    target_type: str,
    target_id: str,
    before_state: Dict[str, Any],
    after_state: Dict[str, Any],
    description: Optional[str] = None,
) -> Dict[str, Any]:
    """Records a new system revision snapshot."""
    _init_revisions_db()
    now_iso = datetime.now(timezone.utc).isoformat()
    record = {
        "id": rev_id.strip().upper(),
        "title": title,
        "description": description or "",
        "author": author,
        "target_type": target_type,
        "target_id": target_id,
        "before_state": json.dumps(before_state, indent=2),
        "after_state": json.dumps(after_state, indent=2),
        "is_reversed": False,
        "reversed_at": None,
        "reversed_by": None,
        "created_at": now_iso,
    }

    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.execute(
            """
            INSERT OR REPLACE INTO system_revisions (
                id, title, description, author, target_type, target_id,
                before_state, after_state, is_reversed, reversed_at, reversed_by, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["id"],
                record["title"],
                record["description"],
                record["author"],
                record["target_type"],
                record["target_id"],
                record["before_state"],
                record["after_state"],
                0,
                None,
                None,
                record["created_at"],
            ),
        )
        conn.commit()

    return record


def next_revision_id() -> str:
    """Next sequential id: RV-01, RV-02, ... (ignores non-numeric ids)."""
    _init_revisions_db()
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        ids = [r[0] for r in conn.execute("SELECT id FROM system_revisions")]
    nums = [int(i[3:]) for i in ids if i.upper().startswith("RV-") and i[3:].isdigit()]
    return f"RV-{(max(nums) + 1 if nums else 1):02d}"


def record_revision(
    title: str,
    author: str,
    target_type: str,
    target_id: str,
    before_state: Dict[str, Any],
    after_state: Dict[str, Any],
    description: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Records a revision for a real configuration change. No-op when nothing changed."""
    if before_state == after_state:
        return None
    return create_revision(
        rev_id=next_revision_id(),
        title=title,
        author=author,
        target_type=target_type,
        target_id=target_id,
        before_state=before_state,
        after_state=after_state,
        description=description,
    )


def _apply_state(target_type: str, target_id: str, state: Dict[str, Any]) -> Optional[str]:
    """Re-applies a recorded state. Returns an error message if it cannot."""
    from core.rbac_db import get_role_by_id, update_role_permissions_batch, update_system_permission

    if target_type == PERMISSION_MATRIX and isinstance(state.get("permissions"), list):
        if not get_role_by_id(target_id):
            return "The role this revision belongs to no longer exists."
        update_role_permissions_batch(role_id=target_id, permissions=state["permissions"])
        return None
    if target_type == SYSTEM_PERMISSION and "is_enabled" in state:
        update_system_permission(target_id, bool(state["is_enabled"]))
        return None
    return "This revision has no live configuration to restore (sample or unsupported record)."


def get_all_revisions() -> List[Dict[str, Any]]:
    """Retrieves all revisions, newest first (RV-02, RV-01)."""
    _init_revisions_db()
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute("SELECT * FROM system_revisions ORDER BY created_at DESC")
        rows = cur.fetchall()
        return [
            {
                "id": r["id"],
                "title": r["title"],
                "description": r["description"],
                "author": r["author"],
                "target_type": r["target_type"],
                "target_id": r["target_id"],
                "is_reversed": bool(r["is_reversed"]),
                "reversed_at": r["reversed_at"],
                "reversed_by": r["reversed_by"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]


def get_revision_by_id(rev_id: str) -> Optional[Dict[str, Any]]:
    """Retrieves single revision with before/after state payloads."""
    _init_revisions_db()
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute("SELECT * FROM system_revisions WHERE id = ?", (rev_id.strip().upper(),))
        r = cur.fetchone()
        if not r:
            return None
        return {
            "id": r["id"],
            "title": r["title"],
            "description": r["description"],
            "author": r["author"],
            "target_type": r["target_type"],
            "target_id": r["target_id"],
            "before_state": json.loads(r["before_state"]) if r["before_state"] else {},
            "after_state": json.loads(r["after_state"]) if r["after_state"] else {},
            "is_reversed": bool(r["is_reversed"]),
            "reversed_at": r["reversed_at"],
            "reversed_by": r["reversed_by"],
            "created_at": r["created_at"],
        }


def compute_revision_diff(rev_id: str) -> Optional[Dict[str, Any]]:
    """Computes a line-by-line diff between before_state and after_state of a revision."""
    rev = get_revision_by_id(rev_id)
    if not rev:
        return None

    before_lines = json.dumps(rev["before_state"], indent=2).splitlines(keepends=True)
    after_lines = json.dumps(rev["after_state"], indent=2).splitlines(keepends=True)

    diff = list(difflib.unified_diff(
        before_lines,
        after_lines,
        fromfile=f"{rev['id']} (Before / Previous State)",
        tofile=f"{rev['id']} (After / Applied State)",
        n=3,
    ))

    structured_lines = []
    for line in diff:
        line_clean = line.rstrip("\r\n")
        if line.startswith("+++") or line.startswith("---"):
            structured_lines.append({"type": "header", "text": line_clean})
        elif line.startswith("@@"):
            structured_lines.append({"type": "range", "text": line_clean})
        elif line.startswith("+"):
            structured_lines.append({"type": "added", "text": line_clean})
        elif line.startswith("-"):
            structured_lines.append({"type": "removed", "text": line_clean})
        else:
            structured_lines.append({"type": "unchanged", "text": line_clean})

    return {
        "revision_id": rev["id"],
        "title": rev["title"],
        "description": rev["description"],
        "author": rev["author"],
        "target_type": rev["target_type"],
        "created_at": rev["created_at"],
        "is_reversed": rev["is_reversed"],
        "reversed_at": rev["reversed_at"],
        "reversed_by": rev["reversed_by"],
        "before_state": rev["before_state"],
        "after_state": rev["after_state"],
        "diff_lines": structured_lines,
    }


def reverse_revision(rev_id: str, reversed_by: str) -> Dict[str, Any]:
    """
    Executes a rollback on the revision:
    Marks revision as reversed, and logs an audit trail event.
    """
    _init_revisions_db()
    clean_id = rev_id.strip().upper()
    rev = get_revision_by_id(clean_id)
    if not rev:
        return {"success": False, "message": f"Revision {clean_id} not found."}
    if rev.get("is_reversed"):
        return {"success": False, "message": f"Revision {clean_id} has already been reversed."}

    # Actually restore the configuration first; only then mark it reversed.
    error = _apply_state(rev["target_type"], rev.get("target_id") or "", rev["before_state"])
    if error:
        return {"success": False, "message": error}

    now_iso = datetime.now(timezone.utc).isoformat()
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.execute(
            """
            UPDATE system_revisions
            SET is_reversed = 1, reversed_at = ?, reversed_by = ?
            WHERE id = ?
            """,
            (now_iso, reversed_by, clean_id),
        )
        conn.commit()

    # Log in audit trail
    log_role_activity(
        role_name=f"Revision {clean_id}",
        action="REVERSE_ROLLBACK",
        details=f"Reversed changes from revision '{rev['title']}' to restore previous state.",
        performed_by=reversed_by,
        role_id=clean_id,
    )

    updated = get_revision_by_id(clean_id)
    return {
        "success": True,
        "message": f"Revision {clean_id} successfully reversed to prior baseline.",
        "revision": updated,
    }
