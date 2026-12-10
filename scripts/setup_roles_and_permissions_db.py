"""
Setup script to initialize public.roles and public.role_permissions tables
in Supabase PostgreSQL and local SQLite fallback, and seed default RBAC matrix.
"""
from datetime import datetime, timezone
from pathlib import Path
import sqlite3
import uuid
import psycopg2

CONN_STR = "postgresql://postgres.flxiwnklbquckomojefx:CDELgelwA3YgHeZb@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres"

RESOURCES = ["user_detail", "knowledge_base", "role_management", "permission_matrix"]

PG_SQL = """
CREATE TABLE IF NOT EXISTS public.roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT UNIQUE NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
    resource TEXT NOT NULL,
    can_view BOOLEAN NOT NULL DEFAULT false,
    can_insert BOOLEAN NOT NULL DEFAULT false,
    can_edit BOOLEAN NOT NULL DEFAULT false,
    can_delete BOOLEAN NOT NULL DEFAULT false,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_role_resource UNIQUE (role_id, resource)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_role_id ON public.role_permissions(role_id);
"""

SQLITE_SQL = """
CREATE TABLE IF NOT EXISTS roles (
    id TEXT PRIMARY KEY,
    name TEXT UNIQUE NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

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

CREATE INDEX IF NOT EXISTS idx_rp_role_id ON role_permissions(role_id);
"""

# Default matrix configuration
ROLE_SPECS = {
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


def setup_supabase():
    print("Connecting to Supabase PostgreSQL...")
    try:
        conn = psycopg2.connect(CONN_STR, connect_timeout=15)
        cur = conn.cursor()
        cur.execute(PG_SQL)
        conn.commit()
        print("Tables created in Supabase PostgreSQL.")

        # Seed roles & permissions
        for role_name, perms in ROLE_SPECS.items():
            cur.execute("SELECT id FROM public.roles WHERE name = %s", (role_name,))
            row = cur.fetchone()
            if row:
                role_id = row[0]
            else:
                cur.execute(
                    "INSERT INTO public.roles (name, is_active) VALUES (%s, true) RETURNING id",
                    (role_name,)
                )
                role_id = cur.fetchone()[0]

            cur.execute("DELETE FROM public.role_permissions WHERE role_id = %s", (role_id,))

            for resource, (can_v, can_i, can_e, can_d) in perms.items():
                cur.execute("""
                    INSERT INTO public.role_permissions (role_id, resource, can_view, can_insert, can_edit, can_delete, updated_at)
                    VALUES (%s, %s, %s, %s, %s, %s, NOW())
                    ON CONFLICT (role_id, resource) DO UPDATE
                    SET can_view = EXCLUDED.can_view,
                        can_insert = EXCLUDED.can_insert,
                        can_edit = EXCLUDED.can_edit,
                        can_delete = EXCLUDED.can_delete,
                        updated_at = NOW();
                """, (role_id, resource, can_v, can_i, can_e, can_d))

        conn.commit()
        print("SUCCESS: Supabase PostgreSQL roles & permissions initialized; existing user assignments preserved.")
        cur.close()
        conn.close()
    except Exception as e:
        print(f"Warning: Supabase PostgreSQL setup error: {e}")


def setup_sqlite():
    print("Setting up local SQLite fallback (data/users.db)...")
    try:
        db_path = Path("data/users.db")
        db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(db_path))
        cur = conn.cursor()
        cur.executescript(SQLITE_SQL)
        conn.commit()

        now_iso = datetime.now(timezone.utc).isoformat()
        for role_name, perms in ROLE_SPECS.items():
            cur.execute("SELECT id FROM roles WHERE name = ?", (role_name,))
            row = cur.fetchone()
            if row:
                role_id = row[0]
            else:
                role_id = str(uuid.uuid4())
                cur.execute(
                    "INSERT INTO roles (id, name, is_active, created_at, updated_at) VALUES (?, ?, 1, ?, ?)",
                    (role_id, role_name, now_iso, now_iso)
                )

            cur.execute("DELETE FROM role_permissions WHERE role_id = ?", (role_id,))

            for resource, (can_v, can_i, can_e, can_d) in perms.items():
                rp_id = str(uuid.uuid4())
                cur.execute("""
                    INSERT INTO role_permissions (id, role_id, resource, can_view, can_insert, can_edit, can_delete, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (role_id, resource) DO UPDATE
                    SET can_view = excluded.can_view,
                        can_insert = excluded.can_insert,
                        can_edit = excluded.can_edit,
                        can_delete = excluded.can_delete,
                        updated_at = excluded.updated_at
                """, (rp_id, role_id, resource, 1 if can_v else 0, 1 if can_i else 0, 1 if can_e else 0, 1 if can_d else 0, now_iso))

        conn.commit()
        conn.close()
        print("SUCCESS: SQLite roles & permissions initialized; existing user assignments preserved.")
    except Exception as e:
        print(f"Warning: SQLite setup error: {e}")


if __name__ == "__main__":
    setup_supabase()
    setup_sqlite()
