-- =============================================================================
-- 0013_coding_submissions_realtime.sql
-- Enables Supabase Realtime updates on coding_submissions so the Student
-- Dashboard 30-Day Coding Consistency Tracker updates immediately after an
-- accepted submission without manual refresh.
-- Zero table alterations, zero data changes.
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.coding_submissions;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
