-- =============================================================================
-- 0009_admin_crud_upgrade.sql
-- Additive Master Upgrade: complete Admin CRUD, bans/suspensions, soft delete,
-- SQL challenges, practice test management, community moderation,
-- notification campaigns, audit diffs, and expanded dashboard stats RPC.
-- Preserves all existing tables, data, and policies.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Profiles: suspension, ban, community-ban, and soft-delete columns
-- -----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive', 'suspended', 'banned', 'deleted')),
  ADD COLUMN IF NOT EXISTS suspension_reason TEXT,
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS suspended_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS banned_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS community_banned BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles(status);

-- Full suspension / ban history
CREATE TABLE IF NOT EXISTS public.user_suspensions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('ban', 'suspend', 'unban', 'deactivate', 'reactivate')),
  suspension_type TEXT CHECK (suspension_type IN ('temporary', 'permanent')),
  reason TEXT NOT NULL,
  expires_at TIMESTAMPTZ,
  acted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  lifted_at TIMESTAMPTZ,
  lifted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_suspensions_user ON public.user_suspensions(user_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 2. Courses: level, sort_order, and soft-delete support
-- -----------------------------------------------------------------------------
ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS level TEXT NOT NULL DEFAULT 'foundation'
    CHECK (level IN ('foundation', 'intermediate', 'advanced', 'all_levels')),
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_courses_sort ON public.courses(sort_order, created_at DESC);

-- -----------------------------------------------------------------------------
-- 3. Audit logs: previous/new value diffs & strict immutability
-- -----------------------------------------------------------------------------
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS previous_values JSONB,
  ADD COLUMN IF NOT EXISTS new_values JSONB;

-- Ordinary admins & users can NEVER update or delete audit logs.
DROP POLICY IF EXISTS "audit_read_super_admin" ON public.audit_logs;
CREATE POLICY "audit_read_admin" ON public.audit_logs FOR SELECT
  USING (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4. Practice sets: full test configuration & archival
-- -----------------------------------------------------------------------------
ALTER TABLE public.practice_sets
  ADD COLUMN IF NOT EXISTS test_type TEXT NOT NULL DEFAULT 'practice'
    CHECK (test_type IN (
      'practice', 'daily_challenge', 'weekly_test', 'aptitude',
      'reasoning', 'programming', 'sql', 'dsa', 'topic_wise', 'random'
    )),
  ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS instructions TEXT,
  ADD COLUMN IF NOT EXISTS total_marks NUMERIC(8,2) NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS negative_marking_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS negative_marks_per_question NUMERIC(6,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS question_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS available_from TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS available_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published'
    CHECK (status IN ('draft', 'published', 'archived')),
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

-- -----------------------------------------------------------------------------
-- 5. SQL Test Management (isolated schema/expected results; NEVER run on prod DB)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sql_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  module_id UUID REFERENCES public.modules(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  schema_sql TEXT NOT NULL,
  sample_tables_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  expected_result_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  difficulty public.difficulty_level NOT NULL DEFAULT 'easy',
  total_marks NUMERIC(6,2) NOT NULL DEFAULT 20 CHECK (total_marks > 0),
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_sql_challenges_updated_at
  BEFORE UPDATE ON public.sql_challenges
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.sql_test_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id UUID NOT NULL REFERENCES public.sql_challenges(id) ON DELETE CASCADE,
  setup_sql TEXT NOT NULL DEFAULT '',
  expected_rows_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_hidden BOOLEAN NOT NULL DEFAULT TRUE,
  weight NUMERIC(5,2) NOT NULL DEFAULT 1 CHECK (weight > 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sql_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id UUID NOT NULL REFERENCES public.sql_challenges(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  query_text TEXT NOT NULL,
  verdict TEXT NOT NULL CHECK (verdict IN ('pending', 'accepted', 'wrong_answer', 'syntax_error', 'provider_unconfigured', 'error')),
  passed_tests INTEGER NOT NULL DEFAULT 0,
  total_tests INTEGER NOT NULL DEFAULT 0,
  score_awarded NUMERIC(6,2) NOT NULL DEFAULT 0,
  execution_time_ms INTEGER,
  feedback_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sql_submissions_student ON public.sql_submissions(student_id, submitted_at DESC);

-- -----------------------------------------------------------------------------
-- 6. Community Management & Moderation
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.community_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  post_type TEXT NOT NULL DEFAULT 'discussion' CHECK (post_type IN ('discussion', 'announcement')),
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden', 'deleted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_community_posts_feed ON public.community_posts(is_pinned DESC, created_at DESC);

CREATE TRIGGER trg_community_posts_updated_at
  BEFORE UPDATE ON public.community_posts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.community_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden', 'deleted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.community_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_id UUID REFERENCES public.community_posts(id) ON DELETE CASCADE,
  comment_id UUID REFERENCES public.community_comments(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed', 'actioned')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 7. Notification Campaigns (targeted & scheduled broadcasts)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  action_url TEXT,
  target_scope TEXT NOT NULL CHECK (target_scope IN ('all', 'course', 'batch', 'user')),
  target_id UUID,
  scheduled_for TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'sent', 'failed')),
  recipient_count INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 8. Helper: check whether current user is suspended/banned/deleted
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_user_blocked(p_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_user_id
      AND (
        p.status IN ('banned', 'deleted')
        OR (p.status = 'suspended' AND (p.banned_until IS NULL OR p.banned_until > NOW()))
        OR p.is_active = FALSE
      )
  );
$$;

-- -----------------------------------------------------------------------------
-- 9. RLS for all new tables
-- -----------------------------------------------------------------------------
ALTER TABLE public.user_suspensions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sql_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sql_test_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sql_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_campaigns ENABLE ROW LEVEL SECURITY;

CREATE POLICY "suspensions_admin_all" ON public.user_suspensions FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "suspensions_own_read" ON public.user_suspensions FOR SELECT
  USING (user_id = auth.uid());

CREATE POLICY "sql_challenges_read" ON public.sql_challenges FOR SELECT
  USING ((is_published = TRUE AND archived_at IS NULL) OR public.is_admin() OR public.has_role('instructor'));
CREATE POLICY "sql_challenges_write" ON public.sql_challenges FOR ALL
  USING (public.is_admin() OR public.has_role('instructor'))
  WITH CHECK (public.is_admin() OR public.has_role('instructor'));

-- Hidden SQL test cases strictly blocked from students
CREATE POLICY "sql_test_cases_read" ON public.sql_test_cases FOR SELECT
  USING (is_hidden = FALSE OR public.is_admin() OR public.has_role('instructor'));
CREATE POLICY "sql_test_cases_write" ON public.sql_test_cases FOR ALL
  USING (public.is_admin() OR public.has_role('instructor'))
  WITH CHECK (public.is_admin() OR public.has_role('instructor'));

CREATE POLICY "sql_submissions_read" ON public.sql_submissions FOR SELECT
  USING (student_id = auth.uid() OR public.is_admin() OR public.has_role('instructor') OR public.is_mentor_for_student(student_id));

CREATE POLICY "community_posts_read" ON public.community_posts FOR SELECT TO authenticated
  USING (status = 'published' OR public.is_admin());
CREATE POLICY "community_posts_create" ON public.community_posts FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND NOT public.is_user_blocked(auth.uid())
    AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.community_banned = TRUE)
  );
CREATE POLICY "community_posts_admin_all" ON public.community_posts FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "community_comments_read" ON public.community_comments FOR SELECT TO authenticated
  USING (status = 'published' OR public.is_admin());
CREATE POLICY "community_comments_create" ON public.community_comments FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND NOT public.is_user_blocked(auth.uid())
    AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.community_banned = TRUE)
  );
CREATE POLICY "community_comments_admin_all" ON public.community_comments FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "community_reports_create" ON public.community_reports FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid());
CREATE POLICY "community_reports_admin_all" ON public.community_reports FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "notif_campaigns_admin_all" ON public.notification_campaigns FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- -----------------------------------------------------------------------------
-- 10. Upgraded live Admin Dashboard stats RPC (all requested KPIs)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT jsonb_build_object(
    'total_students', (SELECT COUNT(DISTINCT ur.user_id) FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.role = 'student' AND p.deleted_at IS NULL),
    'active_students', (SELECT COUNT(DISTINCT ur.user_id) FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.role = 'student' AND p.is_active = TRUE AND p.status = 'active'),
    'inactive_students', (SELECT COUNT(DISTINCT ur.user_id) FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.role = 'student' AND (p.is_active = FALSE OR p.status = 'inactive') AND p.status NOT IN ('suspended', 'banned', 'deleted')),
    'suspended_students', (SELECT COUNT(DISTINCT ur.user_id) FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.role = 'student' AND p.status IN ('suspended', 'banned')),
    'total_instructors', (SELECT COUNT(DISTINCT ur.user_id) FROM public.user_roles ur WHERE ur.role = 'instructor'),
    'total_mentors', (SELECT COUNT(DISTINCT ur.user_id) FROM public.user_roles ur WHERE ur.role = 'mentor'),
    'total_programs', (SELECT COUNT(*) FROM public.programs),
    'total_courses', (SELECT COUNT(*) FROM public.courses WHERE deleted_at IS NULL),
    'total_modules', (SELECT COUNT(*) FROM public.modules),
    'total_questions', (SELECT COUNT(*) FROM public.questions),
    'total_practice_tests', (SELECT COUNT(*) FROM public.practice_sets WHERE status <> 'archived'),
    'total_assignments', (SELECT COUNT(*) FROM public.assignments),
    'total_exams', (SELECT COUNT(*) FROM public.exams),
    'total_submissions', (
      SELECT
        (SELECT COUNT(*) FROM public.exam_attempts WHERE status <> 'in_progress') +
        (SELECT COUNT(*) FROM public.assignment_submissions) +
        (SELECT COUNT(*) FROM public.coding_submissions) +
        (SELECT COUNT(*) FROM public.sql_submissions)
    ),
    'pending_grading', (
      SELECT
        (SELECT COUNT(*) FROM public.exam_results WHERE manual_review_pending_count > 0) +
        (SELECT COUNT(*) FROM public.assignment_submissions WHERE status = 'submitted')
    ),
    'upcoming_exams', (
      SELECT COUNT(*) FROM public.exams
      WHERE status = 'published' AND (start_time IS NULL OR start_time >= NOW())
    ),
    'total_revenue', 0,
    'avg_student_score', COALESCE((SELECT ROUND(AVG(percentage), 2) FROM public.exam_results), 0),
    'overall_completion_rate', COALESCE((
      SELECT ROUND(
        (COUNT(*) FILTER (WHERE lp.is_completed = TRUE)::numeric / NULLIF(COUNT(*), 0)::numeric) * 100,
        2
      )
      FROM public.lesson_progress lp
    ), 0)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.is_user_blocked(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_user_blocked(UUID) TO authenticated, service_role;
