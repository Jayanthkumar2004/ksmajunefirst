-- =============================================================================
-- 0014_leaderboard_metric_overrides.sql
-- Independent, reversible admin CRUD overrides for leaderboard metrics:
--   - Points (points_override)
--   - Average Exam % (avg_exam_percentage_override)
--   - Coding Solved (coding_solved_override)
-- Never modifies or deletes historical exam_results, coding_submissions,
-- assignment_submissions, badges, or student profiles.
-- Removing an override (setting column to NULL) immediately restores the
-- automatic calculation.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.leaderboard_metric_overrides (
  student_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  points_override BIGINT CHECK (points_override IS NULL OR points_override >= 0),
  avg_exam_percentage_override NUMERIC(6, 2) CHECK (
    avg_exam_percentage_override IS NULL
    OR (avg_exam_percentage_override >= 0 AND avg_exam_percentage_override <= 100)
  ),
  coding_solved_override INTEGER CHECK (
    coding_solved_override IS NULL OR coding_solved_override >= 0
  ),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_lmo_updated_at
  ON public.leaderboard_metric_overrides(updated_at DESC);

DROP TRIGGER IF EXISTS trg_lmo_updated_at ON public.leaderboard_metric_overrides;
CREATE TRIGGER trg_lmo_updated_at
  BEFORE UPDATE ON public.leaderboard_metric_overrides
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.leaderboard_metric_overrides ENABLE ROW LEVEL SECURITY;

-- Only admins can view or mutate raw manual override entries.
-- Students only receive final computed rankings via get_leaderboard().
DROP POLICY IF EXISTS "lmo_admin_all" ON public.leaderboard_metric_overrides;
CREATE POLICY "lmo_admin_all" ON public.leaderboard_metric_overrides FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.leaderboard_metric_overrides TO authenticated;
GRANT ALL ON TABLE public.leaderboard_metric_overrides TO service_role;

-- Update get_leaderboard RPC to apply active independent overrides while
-- keeping exact same signature, columns, tie-breakers, assignments, and badges.
CREATE OR REPLACE FUNCTION public.get_leaderboard(
  p_scope TEXT DEFAULT 'global',
  p_scope_id UUID DEFAULT NULL,
  p_limit INTEGER DEFAULT 50,
  p_offset INTEGER DEFAULT 0
)
RETURNS TABLE (
  rank BIGINT,
  student_id UUID,
  full_name TEXT,
  avatar_url TEXT,
  total_points BIGINT,
  avg_exam_percentage NUMERIC,
  accepted_coding_count BIGINT,
  completed_assignments BIGINT,
  badge_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH eligible_students AS (
    SELECT p.id, p.full_name, p.avatar_url
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'student'
    WHERE p.is_active = TRUE
      AND (
        p_scope NOT IN ('course', 'batch')
        OR (p_scope = 'course' AND EXISTS (SELECT 1 FROM public.student_enrollments se WHERE se.student_id = p.id AND se.course_id = p_scope_id))
        OR (p_scope = 'batch' AND EXISTS (SELECT 1 FROM public.student_enrollments se WHERE se.student_id = p.id AND se.batch_id = p_scope_id))
      )
  ),
  pts AS (
    SELECT
      pt.student_id,
      COALESCE(SUM(pt.points), 0) AS total_points,
      MAX(pt.created_at) AS last_point_at
    FROM public.point_transactions pt
    WHERE (
      (p_scope = 'weekly' AND pt.created_at >= NOW() - INTERVAL '7 days')
      OR (p_scope = 'monthly' AND pt.created_at >= NOW() - INTERVAL '30 days')
      OR (p_scope = 'coding' AND pt.event_type IN ('correct_coding', 'coding_bonus'))
      OR (p_scope = 'practice' AND pt.event_type = 'practice_completion')
      OR p_scope NOT IN ('weekly', 'monthly', 'coding', 'practice')
    )
    GROUP BY pt.student_id
  ),
  exam_agg AS (
    SELECT er.student_id, ROUND(AVG(er.percentage), 2) AS avg_pct
    FROM public.exam_results er
    WHERE er.is_released = TRUE
    GROUP BY er.student_id
  ),
  coding_agg AS (
    SELECT cs.student_id, COUNT(DISTINCT cs.problem_id) AS accepted_cnt
    FROM public.coding_submissions cs
    WHERE cs.verdict = 'accepted'
    GROUP BY cs.student_id
  ),
  assign_agg AS (
    SELECT s.student_id, COUNT(*) AS done_cnt
    FROM public.assignment_submissions s
    WHERE s.status = 'approved'
    GROUP BY s.student_id
  ),
  badge_agg AS (
    SELECT sa.student_id, COUNT(*) AS cnt
    FROM public.student_achievements sa
    GROUP BY sa.student_id
  ),
  combined AS (
    SELECT
      es.id AS student_id,
      es.full_name,
      es.avatar_url,
      COALESCE(lmo.points_override, COALESCE(pts.total_points, 0))::bigint AS eff_points,
      COALESCE(lmo.avg_exam_percentage_override, COALESCE(exam_agg.avg_pct, 0)) AS eff_avg_pct,
      COALESCE(lmo.coding_solved_override, COALESCE(coding_agg.accepted_cnt, 0))::bigint AS eff_coding_cnt,
      COALESCE(assign_agg.done_cnt, 0)::bigint AS completed_assignments,
      COALESCE(badge_agg.cnt, 0)::bigint AS badge_count,
      COALESCE(pts.last_point_at, NOW()) AS last_point_at
    FROM eligible_students es
    LEFT JOIN pts ON pts.student_id = es.id
    LEFT JOIN exam_agg ON exam_agg.student_id = es.id
    LEFT JOIN coding_agg ON coding_agg.student_id = es.id
    LEFT JOIN assign_agg ON assign_agg.student_id = es.id
    LEFT JOIN badge_agg ON badge_agg.student_id = es.id
    LEFT JOIN public.leaderboard_metric_overrides lmo ON lmo.student_id = es.id
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY
        c.eff_points DESC,
        c.eff_avg_pct DESC,
        c.eff_coding_cnt DESC,
        c.last_point_at ASC
    ) AS rank,
    c.student_id,
    c.full_name,
    c.avatar_url,
    c.eff_points AS total_points,
    c.eff_avg_pct AS avg_exam_percentage,
    c.eff_coding_cnt AS accepted_coding_count,
    c.completed_assignments,
    c.badge_count
  FROM combined c
  ORDER BY rank
  LIMIT LEAST(100, GREATEST(1, p_limit))
  OFFSET GREATEST(0, p_offset);
$$;

NOTIFY pgrst, 'reload schema';
