-- =============================================================================
-- 0008_rpc_grants.sql
-- Restrict sensitive SECURITY DEFINER functions from direct browser calls.
-- =============================================================================

-- Students must NEVER be able to call award_points directly via PostgREST.
REVOKE ALL ON FUNCTION public.award_points(UUID, TEXT, INTEGER, TEXT, TEXT, UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.award_points(UUID, TEXT, INTEGER, TEXT, TEXT, UUID, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.award_points(UUID, TEXT, INTEGER, TEXT, TEXT, UUID, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.award_points(UUID, TEXT, INTEGER, TEXT, TEXT, UUID, TEXT) TO service_role;

-- Admin stats only for authenticated users (function itself verifies is_admin()).
REVOKE ALL ON FUNCTION public.get_admin_dashboard_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_stats() TO authenticated, service_role;

-- Exam RPCs for authenticated users only.
REVOKE ALL ON FUNCTION public.start_exam_attempt(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_exam_attempt(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_attempt_questions(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_attempt_questions(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.submit_exam_attempt(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_exam_attempt(UUID, BOOLEAN) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_student_dashboard_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_student_dashboard_stats() TO authenticated;

REVOKE ALL ON FUNCTION public.get_leaderboard(TEXT, UUID, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_leaderboard(TEXT, UUID, INTEGER, INTEGER) TO authenticated, service_role;
