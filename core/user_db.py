"""
User Database Access Layer for Legal Assistant.
Interacts with Supabase PostgreSQL via PostgREST with service_role secret key,
and includes local SQLite fallback (data/users.db) for offline resilience.
Law-agnostic and clean modular architecture.
"""
from datetime import datetime, timezone
import hashlib
import hmac
import json
import logging
import sqlite3
import urllib.parse
import urllib.error
import urllib.request
from pathlib import Path
from typing import Optional, Dict, Any
import uuid
from core.config import get_settings

logger = logging.getLogger(__name__)


def _get_sqlite_db_path() -> Path:
    data_dir = Path("data")
    data_dir.mkdir(parents=True, exist_ok=True)
    return data_dir / "users.db"


def _init_sqlite_db():
    db_path = _get_sqlite_db_path()
    with sqlite3.connect(db_path) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                full_name TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'Advocate',
                bar_license_no TEXT,
                phone TEXT,
                organization TEXT,
                refresh_token TEXT,
                two_factor_secret TEXT,
                two_factor_enabled INTEGER DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
        """)
        # Migrations for existing tables
        try:
            conn.execute("ALTER TABLE users ADD COLUMN two_factor_secret TEXT DEFAULT NULL;")
        except Exception:
            pass
        try:
            conn.execute("ALTER TABLE users ADD COLUMN two_factor_enabled INTEGER DEFAULT 0;")
        except Exception:
            pass

        conn.execute("""
            CREATE TABLE IF NOT EXISTS login_logs (
                id TEXT PRIMARY KEY,
                user_id TEXT,
                email TEXT NOT NULL,
                status TEXT NOT NULL,
                ip_address TEXT,
                user_agent TEXT,
                login_time TEXT NOT NULL
            );
        """)
        if get_settings().DEMO_MODE:
            _seed_default_test_user(conn)
        conn.commit()


def _seed_default_test_user(conn: sqlite3.Connection):
    """Seeds the wireframe demo account 'new_user' (role: test_user) if not present."""
    cur = conn.cursor()
    cur.execute("SELECT id FROM users WHERE LOWER(email) = 'new_user@legalease.pk'")
    if not cur.fetchone():
        from core.security import hash_password
        hashed_pwd = hash_password("new_user1234")
        now_iso = datetime.now(timezone.utc).isoformat()
        user_id = "test-user-new-user-uuid"
        cur.execute(
            """
            INSERT OR REPLACE INTO users (
                id, email, password_hash, full_name, role,
                bar_license_no, phone, organization, refresh_token,
                two_factor_secret, two_factor_enabled, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, ?, ?)
            """,
            (
                user_id,
                "new_user@legalease.pk",
                hashed_pwd,
                "New User",
                "test_user",
                "TEST-2026-001",
                "+92 300 0000000",
                "Legal Chamber",
                now_iso,
                now_iso,
            ),
        )


class DatabaseUnavailableError(RuntimeError):
    """The configured primary database could not serve a request.

    Raised instead of silently falling back to SQLite, which used to let the two
    stores diverge (users/roles existing in one but not the other)."""


def _supabase_configured() -> bool:
    settings = get_settings()
    return bool(
        settings.SUPABASE_URL
        and settings.SUPABASE_SECRET_KEY
        and settings.SUPABASE_URL.startswith("http")
    )


def _is_supabase_live() -> bool:
    """True when Supabase is THE source of truth for users, roles and logs.

    DATABASE_BACKEND: 'sqlite' -> local SQLite only; 'supabase' -> Supabase only
    (must be configured); 'auto' (default) -> Supabase if configured, else SQLite.
    The choice is static: a failing Supabase raises, it never switches to SQLite.
    """
    backend = (get_settings().DATABASE_BACKEND or "auto").strip().lower()
    if backend == "sqlite":
        return False
    if backend == "supabase":
        if not _supabase_configured():
            raise DatabaseUnavailableError(
                "DATABASE_BACKEND=supabase but SUPABASE_URL / SUPABASE_SECRET_KEY are not set."
            )
        return True
    return _supabase_configured()


def _supabase_request(path: str, method: str = "GET", body: Optional[Dict[str, Any]] = None) -> Optional[Any]:
    """Calls Supabase PostgREST. Returns None only when Supabase is not the active
    backend; any failure while it IS active raises DatabaseUnavailableError."""
    settings = get_settings()
    if not _is_supabase_live():
        return None

    url = f"{settings.SUPABASE_URL.rstrip('/')}/rest/v1/{path}"
    headers = {
        "apikey": settings.SUPABASE_SECRET_KEY,
        "Authorization": f"Bearer {settings.SUPABASE_SECRET_KEY}",
        "Content-Type": "application/json",
        "Prefer": "return=representation",
    }

    data_bytes = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data_bytes, headers=headers, method=method)
    table = path.split("?", 1)[0]
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            res_body = response.read().decode("utf-8")
            return json.loads(res_body) if res_body else []
    except urllib.error.HTTPError as e:
        logger.error("Supabase %s %s failed: HTTP %s", method, table, e.code)
        raise DatabaseUnavailableError(f"Supabase {method} {table} failed with HTTP {e.code}.") from e
    except Exception as e:
        logger.error("Supabase %s %s failed: %s", method, table, e)
        raise DatabaseUnavailableError(f"Supabase {method} {table} is unreachable.") from e


def get_user_by_email(email: str) -> Optional[Dict[str, Any]]:
    """Retrieves a user by email from Supabase PostgreSQL, with SQLite fallback."""
    clean_email = email.strip().lower()
    # Wireframe demo shortcut: 'new_user' logs in as the seeded demo account,
    # only while DEMO_MODE is on.
    if clean_email == "new_user" and get_settings().DEMO_MODE:
        clean_email = "new_user@legalease.pk"
    encoded = urllib.parse.quote(clean_email)
    
    # 1. Try Supabase PostgreSQL
    sb_res = _supabase_request(f"users?email=eq.{encoded}&select=*")
    if sb_res is not None and isinstance(sb_res, list) and len(sb_res) > 0:
        return sb_res[0]
    if _is_supabase_live():
        return None

    # 2. Local SQLite fallback
    _init_sqlite_db()
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute("SELECT * FROM users WHERE LOWER(email) = ?", (clean_email,))
        row = cur.fetchone()
        if row:
            return dict(row)
    return None


def get_user_by_id(user_id: str) -> Optional[Dict[str, Any]]:
    """Retrieves a user by unique ID from Supabase PostgreSQL, with SQLite fallback."""
    encoded = urllib.parse.quote(str(user_id))
    
    # 1. Try Supabase PostgreSQL
    sb_res = _supabase_request(f"users?id=eq.{encoded}&select=*")
    if sb_res is not None and isinstance(sb_res, list) and len(sb_res) > 0:
        return sb_res[0]
    if _is_supabase_live():
        return None

    # 2. Local SQLite fallback
    _init_sqlite_db()
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute("SELECT * FROM users WHERE id = ?", (str(user_id),))
        row = cur.fetchone()
        if row:
            return dict(row)
    return None


def create_user(
    email: str,
    password_hash: str,
    full_name: str,
    role: str = "Advocate",
    bar_license_no: Optional[str] = None,
    phone: Optional[str] = None,
    organization: Optional[str] = None
) -> Dict[str, Any]:
    """Creates a new user record in Supabase PostgreSQL and local fallback store."""
    user_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    clean_email = email.strip().lower()

    payload = {
        "id": user_id,
        "email": clean_email,
        "password_hash": password_hash,
        "full_name": full_name.strip(),
        "role": role,
        "bar_license_no": bar_license_no or "",
        "phone": phone or "",
        "organization": organization or "",
        "refresh_token": None,
        "created_at": now_iso,
        "updated_at": now_iso
    }

    # 1. Try Supabase
    sb_res = _supabase_request("users", method="POST", body=payload)
    if sb_res is not None and isinstance(sb_res, list) and len(sb_res) > 0:
        created = sb_res[0]
    else:
        created = payload

    # 2. Always persist to SQLite fallback as well
    _init_sqlite_db()
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.execute("""
            INSERT OR REPLACE INTO users (
                id, email, password_hash, full_name, role,
                bar_license_no, phone, organization, refresh_token,
                created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            created["id"],
            created["email"],
            created["password_hash"],
            created["full_name"],
            created["role"],
            created.get("bar_license_no", ""),
            created.get("phone", ""),
            created.get("organization", ""),
            created.get("refresh_token"),
            created["created_at"],
            created["updated_at"]
        ))
        conn.commit()

    return created


def get_all_users() -> list[Dict[str, Any]]:
    """Retrieves all registered users from Supabase PostgreSQL, with SQLite fallback."""
    # 1. Try Supabase
    sb_res = _supabase_request(
        "users?select=id,email,full_name,role,bar_license_no,phone,organization,created_at,updated_at&order=created_at.desc"
    )
    if _is_supabase_live():
        return sb_res or []

    # 2. Local SQLite
    _init_sqlite_db()
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute(
            "SELECT id, email, full_name, role, bar_license_no, phone, organization, created_at, updated_at FROM users ORDER BY created_at DESC"
        )
        rows = cur.fetchall()
        return [dict(r) for r in rows]


def update_user_role(user_id: str, new_role: str) -> Optional[Dict[str, Any]]:
    """Updates the assigned role for a user in Supabase PostgreSQL and SQLite."""
    return update_user_profile(user_id, {"role": new_role})


def update_user_profile(
    user_id: str,
    updates: Dict[str, Any]
) -> Optional[Dict[str, Any]]:
    """Updates profile fields for a user."""
    now_iso = datetime.now(timezone.utc).isoformat()
    allowed = ["full_name", "role", "bar_license_no", "phone", "organization"]
    patch_data = {k: v for k, v in updates.items() if k in allowed}
    patch_data["updated_at"] = now_iso

    # 1. Try Supabase
    encoded = urllib.parse.quote(str(user_id))
    _supabase_request(f"users?id=eq.{encoded}", method="PATCH", body=patch_data)
    
    # 2. Update SQLite
    _init_sqlite_db()
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.row_factory = sqlite3.Row
        set_clauses = [f"{k} = ?" for k in patch_data.keys()]
        values = list(patch_data.values()) + [str(user_id)]
        conn.execute(f"UPDATE users SET {', '.join(set_clauses)} WHERE id = ?", values)
        conn.commit()

    return get_user_by_id(user_id)


def hash_refresh_token(refresh_token: str) -> str:
    """Refresh tokens are stored as SHA-256 digests, so a leaked users table
    (or SQLite file) cannot be replayed as live sessions."""
    return hashlib.sha256(refresh_token.encode("utf-8")).hexdigest()


def refresh_token_matches(user: Dict[str, Any], refresh_token: str) -> bool:
    stored = user.get("refresh_token") or ""
    return bool(stored) and hmac.compare_digest(stored, hash_refresh_token(refresh_token))


def save_refresh_token(user_id: str, refresh_token: Optional[str]) -> bool:
    """Saves (hashed) or revokes (None) the user's single active refresh token."""
    now_iso = datetime.now(timezone.utc).isoformat()
    refresh_token = hash_refresh_token(refresh_token) if refresh_token else None
    patch_data = {
        "refresh_token": refresh_token,
        "updated_at": now_iso
    }

    # 1. Supabase
    encoded = urllib.parse.quote(str(user_id))
    _supabase_request(f"users?id=eq.{encoded}", method="PATCH", body=patch_data)

    # 2. SQLite
    _init_sqlite_db()
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.execute("UPDATE users SET refresh_token = ?, updated_at = ? WHERE id = ?", (refresh_token, now_iso, str(user_id)))
        conn.commit()

    return True


# ================= Knowledge Bases Isolation (Per-User) =================

def _slugify(text: str) -> str:
    """Creates a clean Qdrant collection name segment."""
    import re
    cleaned = re.sub(r"[^a-zA-Z0-9_]+", "_", text.strip().lower())
    return cleaned.strip("_")[:20] or "custom"


def create_knowledge_base(
    user_id: str,
    display_name: str,
    collection_name: Optional[str] = None
) -> Dict[str, Any]:
    """Creates a new isolated knowledge base record for a specific user."""
    kb_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    clean_display = display_name.strip()
    slug = _slugify(clean_display)
    # Generate clean Qdrant collection name
    col_name = collection_name or f"kb_{slug}_{uuid.uuid4().hex[:8]}"

    payload = {
        "id": kb_id,
        "user_id": str(user_id),
        "collection_name": col_name,
        "display_name": clean_display,
        "doc_count": 0,
        "chunk_count": 0,
        "created_at": now_iso
    }

    # 1. Supabase PostgreSQL
    sb_res = _supabase_request("knowledge_bases", method="POST", body=payload)
    if sb_res is not None and isinstance(sb_res, list) and len(sb_res) > 0:
        record = sb_res[0]
    else:
        record = payload

    # 2. Local SQLite fallback
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.execute("""
            INSERT OR REPLACE INTO knowledge_bases (
                id, user_id, collection_name, display_name, doc_count, chunk_count, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            record["id"],
            record["user_id"],
            record["collection_name"],
            record["display_name"],
            record["doc_count"],
            record["chunk_count"],
            record["created_at"]
        ))
        conn.commit()

    return record


def get_user_knowledge_bases(user_id: str) -> list[Dict[str, Any]]:
    """Returns all knowledge bases owned exclusively by the given user_id."""
    clean_uid = str(user_id).strip()
    encoded = urllib.parse.quote(clean_uid)

    # 1. Supabase
    sb_res = _supabase_request(f"knowledge_bases?user_id=eq.{encoded}&order=created_at.desc&select=*")
    if sb_res is not None and isinstance(sb_res, list):
        return sb_res

    # 2. SQLite fallback
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute("SELECT * FROM knowledge_bases WHERE user_id = ? ORDER BY created_at DESC", (clean_uid,))
        return [dict(row) for row in cur.fetchall()]


def get_knowledge_base_by_id(kb_id: str, user_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """Retrieves a single knowledge base by ID, verifying user ownership if provided."""
    encoded_id = urllib.parse.quote(str(kb_id))

    # 1. Supabase
    url = f"knowledge_bases?id=eq.{encoded_id}&select=*"
    if user_id:
        url += f"&user_id=eq.{urllib.parse.quote(str(user_id))}"
    sb_res = _supabase_request(url)
    if sb_res is not None and isinstance(sb_res, list) and len(sb_res) > 0:
        return sb_res[0]
    if _is_supabase_live():
        return None

    # 2. SQLite fallback
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        if user_id:
            cur.execute("SELECT * FROM knowledge_bases WHERE id = ? AND user_id = ?", (str(kb_id), str(user_id)))
        else:
            cur.execute("SELECT * FROM knowledge_bases WHERE id = ?", (str(kb_id),))
        row = cur.fetchone()
        if row:
            return dict(row)
    return None


def update_knowledge_base_counts(kb_id: str, doc_count: int, chunk_count: int) -> Optional[Dict[str, Any]]:
    """Updates the document and chunk counts for a knowledge base."""
    patch_data = {
        "doc_count": doc_count,
        "chunk_count": chunk_count
    }
    encoded = urllib.parse.quote(str(kb_id))
    _supabase_request(f"knowledge_bases?id=eq.{encoded}", method="PATCH", body=patch_data)

    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.execute("UPDATE knowledge_bases SET doc_count = ?, chunk_count = ? WHERE id = ?", (doc_count, chunk_count, str(kb_id)))
        conn.commit()

    return get_knowledge_base_by_id(kb_id)


def delete_knowledge_base(kb_id: str, user_id: str) -> Optional[Dict[str, Any]]:
    """Deletes a knowledge base owned by user_id and returns the deleted record."""
    record = get_knowledge_base_by_id(kb_id, user_id=user_id)
    if not record:
        return None

    encoded = urllib.parse.quote(str(kb_id))
    _supabase_request(f"knowledge_bases?id=eq.{encoded}", method="DELETE")

    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.execute("DELETE FROM knowledge_bases WHERE id = ? AND user_id = ?", (str(kb_id), str(user_id)))
        conn.commit()

    return record


# ================= Two-Factor Authentication DB Helpers =================

def set_user_2fa(user_id: str, secret: str, enabled: bool = True) -> bool:
    """Saves user 2FA secret and enabled flag in DB."""
    now_iso = datetime.now(timezone.utc).isoformat()
    # 1. Supabase
    encoded = urllib.parse.quote(str(user_id))
    _supabase_request(f"users?id=eq.{encoded}", method="PATCH", body={
        "two_factor_secret": secret,
        "two_factor_enabled": enabled,
        "updated_at": now_iso
    })

    # 2. SQLite
    _init_sqlite_db()
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.execute(
            "UPDATE users SET two_factor_secret = ?, two_factor_enabled = ?, updated_at = ? WHERE id = ?",
            (secret, 1 if enabled else 0, now_iso, str(user_id))
        )
        conn.commit()
    return True


def get_user_2fa_status(user_id: str) -> Dict[str, Any]:
    """Returns 2FA status and secret for a user."""
    user = get_user_by_id(user_id)
    if not user:
        return {"enabled": False, "secret": None}
    return {
        "enabled": bool(user.get("two_factor_enabled")),
        "secret": user.get("two_factor_secret")
    }


# ================= Login Logs Management =================

def log_login_attempt(
    email: str,
    status: str,
    user_id: Optional[str] = None,
    ip_address: Optional[str] = None,
    user_agent: Optional[str] = None
) -> Dict[str, Any]:
    """Logs every login attempt (success, 2fa_pending, 2fa_verified, failed)."""
    log_id = str(uuid.uuid4())
    now_iso = datetime.now(timezone.utc).isoformat()
    record = {
        "id": log_id,
        "user_id": user_id or "anonymous",
        "email": email.strip().lower(),
        "status": status,
        "ip_address": ip_address or "127.0.0.1",
        "user_agent": (user_agent or "Browser")[:100],
        "login_time": now_iso,
    }

    # 1. Supabase attempt
    _supabase_request("login_logs", method="POST", body=record)

    # 2. SQLite fallback
    _init_sqlite_db()
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.execute(
            """
            INSERT INTO login_logs (id, user_id, email, status, ip_address, user_agent, login_time)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["id"],
                record["user_id"],
                record["email"],
                record["status"],
                record["ip_address"],
                record["user_agent"],
                record["login_time"],
            )
        )
        conn.commit()

    return record


def get_login_logs(limit: int = 50, offset: int = 0) -> list[Dict[str, Any]]:
    """Retrieves list of login logs, newest first."""
    # 1. Supabase attempt
    sb_res = _supabase_request(f"login_logs?select=*&order=login_time.desc&limit={limit}&offset={offset}")
    if _is_supabase_live():
        return sb_res or []

    # 2. SQLite fallback
    _init_sqlite_db()
    with sqlite3.connect(_get_sqlite_db_path()) as conn:
        conn.row_factory = sqlite3.Row
        cur = conn.cursor()
        cur.execute(
            "SELECT id, user_id, email, status, ip_address, user_agent, login_time FROM login_logs ORDER BY login_time DESC LIMIT ? OFFSET ?",
            (limit, offset)
        )
        rows = cur.fetchall()
        return [dict(r) for r in rows]


