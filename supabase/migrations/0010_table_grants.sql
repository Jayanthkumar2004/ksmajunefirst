-- =============================================================================
-- 0010_table_grants.sql
-- Explicit PostgreSQL role GRANTs for Supabase Data API (anon, authenticated,
-- service_role). Required on newer Supabase projects where default table
-- privileges on schema `public` are restricted.
-- Row Level Security (RLS) policies in 0006 & 0009 still enforce row access!
-- =============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Service role gets full backend access
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

-- Anon (unauthenticated public website visitors): read-only on public catalog tables only.
-- RLS filters strictly to is_published = TRUE / status = 'published' / public keys.
GRANT SELECT ON TABLE
  public.programs,
  public.courses,
  public.platform_settings
TO anon;

-- Authenticated users: base privileges on public tables & sequences;
-- strict RLS policies enforce who can actually read/insert/update/delete each row.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Extra defense in depth: never allow authenticated users to mutate immutable audit logs
REVOKE INSERT, UPDATE, DELETE ON TABLE public.audit_logs FROM anon;
REVOKE UPDATE, DELETE ON TABLE public.audit_logs FROM authenticated;

-- Never allow authenticated users to write directly to the immutable points ledger
REVOKE INSERT, UPDATE, DELETE ON TABLE public.point_transactions FROM anon, authenticated;

-- Never allow anon/authenticated to tamper with hidden test cases directly (RLS also blocks)
REVOKE ALL ON TABLE public.code_execution_jobs FROM anon;
