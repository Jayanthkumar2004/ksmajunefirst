-- =============================================================================
-- 0012_student_presence.sql
-- Database-backed student Online/Offline presence & Last Seen tracking
--   - Persisted across refreshes & admin sessions
--   - Realtime-enabled for instant live updates in the Admin Panel
--   - RLS strictly restricts visibility of all users' presence to admins/staff
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.user_presence (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_online BOOLEAN NOT NULL DEFAULT FALSE,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_presence_online_seen
  ON public.user_presence(is_online, last_seen_at DESC);

ALTER TABLE public.user_presence ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_presence_own_read" ON public.user_presence;
CREATE POLICY "user_presence_own_read" ON public.user_presence FOR SELECT
  USING (user_id = auth.uid() OR public.is_admin() OR public.has_role('instructor') OR public.has_role('mentor'));

DROP POLICY IF EXISTS "user_presence_own_insert" ON public.user_presence;
CREATE POLICY "user_presence_own_insert" ON public.user_presence FOR INSERT
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "user_presence_own_update" ON public.user_presence;
CREATE POLICY "user_presence_own_update" ON public.user_presence FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "user_presence_admin_all" ON public.user_presence;
CREATE POLICY "user_presence_admin_all" ON public.user_presence FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

GRANT SELECT, INSERT, UPDATE ON TABLE public.user_presence TO authenticated;
GRANT ALL ON TABLE public.user_presence TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.user_presence;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';
