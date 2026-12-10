"""
Setup script to initialize public.knowledge_bases table in Supabase PostgreSQL
and SQLite fallback.
"""
import sqlite3
from pathlib import Path
import psycopg2

CONN_STR = "postgresql://postgres.flxiwnklbquckomojefx:CDELgelwA3YgHeZb@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres"

PG_SQL = """
CREATE TABLE IF NOT EXISTS public.knowledge_bases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    collection_name TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    doc_count INT NOT NULL DEFAULT 0,
    chunk_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_bases_user_id ON public.knowledge_bases(user_id);
"""

SQLITE_SQL = """
CREATE TABLE IF NOT EXISTS knowledge_bases (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    collection_name TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    doc_count INTEGER NOT NULL DEFAULT 0,
    chunk_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_kb_user_id ON knowledge_bases(user_id);
"""

def main():
    print("Connecting to Supabase PostgreSQL...")
    try:
        conn = psycopg2.connect(CONN_STR, connect_timeout=15)
        cur = conn.cursor()
        cur.execute(PG_SQL)
        conn.commit()
        print("SUCCESS: public.knowledge_bases table created in Supabase PostgreSQL!")
        cur.close()
        conn.close()
    except Exception as e:
        print(f"Warning: Could not connect to Supabase PostgreSQL: {e}")

    # Also setup local SQLite fallback
    try:
        db_path = Path("data/users.db")
        db_path.parent.mkdir(parents=True, exist_ok=True)
        s_conn = sqlite3.connect(str(db_path))
        s_cur = s_conn.cursor()
        s_cur.executescript(SQLITE_SQL)
        s_conn.commit()
        s_conn.close()
        print("SUCCESS: knowledge_bases table created in local SQLite fallback!")
    except Exception as e:
        print(f"Warning: Could not setup SQLite fallback: {e}")

if __name__ == "__main__":
    main()
