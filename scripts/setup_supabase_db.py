"""
Setup script to initialize public.users table in Supabase PostgreSQL
"""
import psycopg2

CONN_STR = "postgresql://postgres.flxiwnklbquckomojefx:CDELgelwA3YgHeZb@aws-0-ap-northeast-1.pooler.supabase.com:5432/postgres"

SQL = """
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'Advocate',
    bar_license_no TEXT,
    phone TEXT,
    organization TEXT,
    refresh_token TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON public.users(email);
CREATE INDEX IF NOT EXISTS idx_users_id ON public.users(id);

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE tablename = 'users' AND policyname = 'Allow service_role full access to users'
    ) THEN
        CREATE POLICY "Allow service_role full access to users"
            ON public.users
            FOR ALL
            TO service_role
            USING (true)
            WITH CHECK (true);
    END IF;
END $$;
"""

def main():
    print("Connecting to Supabase PostgreSQL...")
    try:
        conn = psycopg2.connect(CONN_STR, connect_timeout=15)
        cur = conn.cursor()
        cur.execute(SQL)
        conn.commit()
        print("SUCCESS: public.users table created / verified in Supabase PostgreSQL!")
        cur.execute("SELECT count(*) FROM public.users;")
        row_count = cur.fetchone()[0]
        print(f"Current user count in Supabase PostgreSQL: {row_count}")
        cur.close()
        conn.close()
    except Exception as e:
        print(f"FAILED to connect: {e}")

if __name__ == "__main__":
    main()
