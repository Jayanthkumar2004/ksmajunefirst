-- =============================================================================
-- 0020_mock_test_formats_and_rankings.sql
-- Adds flexible Mock Test formats (mcq_only, coding_only, mixed), optional
-- section durations, MCQ vs Coding / Section-wise attempt breakdowns, and a
-- public-safe SECURITY DEFINER company/test-wise leaderboard RPC.
-- Run AFTER 0018_mock_test_center.sql and 0019_mock_test_security_and_companies.sql
-- in Supabase project ihsfuvirywtocqfuqqal.
-- Additive only: never drops, resets, or alters existing student records.
-- =============================================================================

-- 1. Test Format on mock_tests
ALTER TABLE public.mock_tests
  ADD COLUMN IF NOT EXISTS test_format TEXT NOT NULL DEFAULT 'mixed';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'mock_tests_test_format_check'
      AND conrelid = 'public.mock_tests'::regclass
  ) THEN
    ALTER TABLE public.mock_tests
      ADD CONSTRAINT mock_tests_test_format_check
      CHECK (test_format IN ('mcq_only', 'coding_only', 'mixed'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_mock_tests_format
  ON public.mock_tests (test_format)
  WHERE deleted_at IS NULL;

-- 2. Optional duration per section on mock_test_sections
ALTER TABLE public.mock_test_sections
  ADD COLUMN IF NOT EXISTS duration_minutes INTEGER;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'mock_test_sections_duration_check'
      AND conrelid = 'public.mock_test_sections'::regclass
  ) THEN
    ALTER TABLE public.mock_test_sections
      ADD CONSTRAINT mock_test_sections_duration_check
      CHECK (duration_minutes IS NULL OR (duration_minutes > 0 AND duration_minutes <= 360));
  END IF;
END $$;

-- 3. Breakdown columns on mock_test_attempts
ALTER TABLE public.mock_test_attempts
  ADD COLUMN IF NOT EXISTS section_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS mcq_marks_obtained NUMERIC(8, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS mcq_total_marks NUMERIC(8, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS coding_total_marks NUMERIC(8, 2) NOT NULL DEFAULT 0;

-- 4. High-speed leaderboard index
CREATE INDEX IF NOT EXISTS idx_mta_leaderboard_rank
  ON public.mock_test_attempts (
    mock_test_id,
    status,
    marks_obtained DESC,
    accuracy_percent DESC,
    time_taken_seconds ASC,
    submitted_at ASC
  );

-- 5. Public-safe Test-Wise Leaderboard RPC
-- Never mixes different tests. Excludes in_progress/abandoned attempts.
-- Supports p_basis = 'best' (default) or 'latest'.
-- Tie-breakers: Higher Marks -> Higher Accuracy -> Lower Time Taken -> Earlier Submission.
-- Identical values across all 4 receive equal rank via SQL RANK().
CREATE OR REPLACE FUNCTION public.get_mock_test_leaderboard(
  p_mock_test_id UUID,
  p_basis TEXT DEFAULT 'best',
  p_limit INTEGER DEFAULT 100
)
RETURNS TABLE (
  rank BIGINT,
  student_id UUID,
  full_name TEXT,
  avatar_url TEXT,
  attempt_id UUID,
  marks_obtained NUMERIC,
  total_marks NUMERIC,
  percentage NUMERIC,
  accuracy_percent NUMERIC,
  time_taken_seconds INTEGER,
  submitted_at TIMESTAMPTZ,
  total_participants BIGINT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH completed AS (
    SELECT
      a.id AS attempt_id,
      a.student_id,
      a.marks_obtained,
      a.total_marks,
      a.percentage,
      a.accuracy_percent,
      a.time_taken_seconds,
      COALESCE(a.submitted_at, a.started_at) AS submitted_at
    FROM public.mock_test_attempts a
    WHERE a.mock_test_id = p_mock_test_id
      AND a.status IN ('submitted', 'auto_submitted', 'graded')
  ),
  picked AS (
    SELECT DISTINCT ON (c.student_id)
      c.attempt_id,
      c.student_id,
      c.marks_obtained,
      c.total_marks,
      c.percentage,
      c.accuracy_percent,
      c.time_taken_seconds,
      c.submitted_at
    FROM completed c
    ORDER BY
      c.student_id,
      CASE WHEN LOWER(COALESCE(p_basis, 'best')) = 'latest' THEN EXTRACT(EPOCH FROM c.submitted_at) END DESC NULLS LAST,
      c.marks_obtained DESC,
      c.accuracy_percent DESC,
      c.time_taken_seconds ASC,
      c.submitted_at ASC
  ),
  ranked AS (
    SELECT
      RANK() OVER (
        ORDER BY
          p.marks_obtained DESC,
          p.accuracy_percent DESC,
          p.time_taken_seconds ASC,
          p.submitted_at ASC
      ) AS rank,
      p.student_id,
      COALESCE(pr.full_name, 'Student') AS full_name,
      pr.avatar_url,
      p.attempt_id,
      p.marks_obtained,
      p.total_marks,
      p.percentage,
      p.accuracy_percent,
      p.time_taken_seconds,
      p.submitted_at,
      COUNT(*) OVER () AS total_participants
    FROM picked p
    LEFT JOIN public.profiles pr ON pr.id = p.student_id
  )
  SELECT
    r.rank,
    r.student_id,
    r.full_name,
    r.avatar_url,
    r.attempt_id,
    r.marks_obtained,
    r.total_marks,
    r.percentage,
    r.accuracy_percent,
    r.time_taken_seconds,
    r.submitted_at,
    r.total_participants
  FROM ranked r
  ORDER BY r.rank ASC, r.full_name ASC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 100), 500));
$$;

GRANT EXECUTE ON FUNCTION public.get_mock_test_leaderboard(UUID, TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_mock_test_leaderboard(UUID, TEXT, INTEGER) TO service_role;

NOTIFY pgrst, 'reload schema';
