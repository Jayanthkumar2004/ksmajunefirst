-- =============================================================================
-- 0006_functions_and_rls.sql
-- Authorization helpers, RLS policies for EVERY table, atomic RPCs
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Security-definer authorization helpers (safe search_path)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.has_role(p_role public.user_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = p_role
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role IN ('super_admin', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role IN ('super_admin', 'admin', 'instructor', 'mentor')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_instructor_for_course(p_course_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_admin() OR EXISTS (
    SELECT 1 FROM public.instructor_assignments
    WHERE instructor_id = auth.uid() AND course_id = p_course_id
  );
$$;

CREATE OR REPLACE FUNCTION public.is_mentor_for_student(p_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_admin() OR EXISTS (
    SELECT 1 FROM public.mentor_assignments
    WHERE mentor_id = auth.uid() AND student_id = p_student_id
  );
$$;

CREATE OR REPLACE FUNCTION public.is_enrolled_in_course(p_course_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.student_enrollments
    WHERE student_id = auth.uid() AND course_id = p_course_id AND status IN ('active', 'completed')
  );
$$;

-- -----------------------------------------------------------------------------
-- 2. Enable RLS on every public table
-- -----------------------------------------------------------------------------
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.instructor_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mentor_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_bank_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.question_tag_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manual_grading ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coding_problems ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coding_test_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coding_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.code_execution_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_topic_performance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.point_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leaderboard_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_streaks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 3. RLS Policies
-- -----------------------------------------------------------------------------

-- Organizations
CREATE POLICY "org_read_authenticated" ON public.organizations FOR SELECT TO authenticated USING (true);
CREATE POLICY "org_admin_all" ON public.organizations FOR ALL USING (public.has_role('super_admin')) WITH CHECK (public.has_role('super_admin'));

-- Profiles
CREATE POLICY "profiles_read_own_or_staff" ON public.profiles FOR SELECT
  USING (id = auth.uid() OR public.is_admin() OR public.is_mentor_for_student(id) OR public.has_role('instructor'));
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE
  USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY "profiles_admin_all" ON public.profiles FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- User roles (only super_admin can mutate roles; users can read their own roles)
CREATE POLICY "user_roles_read_own_or_admin" ON public.user_roles FOR SELECT
  USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "user_roles_super_admin_write" ON public.user_roles FOR ALL
  USING (public.has_role('super_admin')) WITH CHECK (public.has_role('super_admin'));

-- Platform settings
CREATE POLICY "settings_read_public" ON public.platform_settings FOR SELECT USING (key IN ('branding', 'leaderboard_privacy'));
CREATE POLICY "settings_read_auth" ON public.platform_settings FOR SELECT TO authenticated USING (public.is_staff());
CREATE POLICY "settings_super_admin_write" ON public.platform_settings FOR ALL
  USING (public.has_role('super_admin')) WITH CHECK (public.has_role('super_admin'));

-- Audit logs (super_admin read, server writes via service role or RPC)
CREATE POLICY "audit_read_super_admin" ON public.audit_logs FOR SELECT USING (public.has_role('super_admin'));
CREATE POLICY "audit_insert_admin" ON public.audit_logs FOR INSERT WITH CHECK (public.is_staff());

-- Support tickets
CREATE POLICY "tickets_own" ON public.support_tickets FOR ALL
  USING (student_id = auth.uid()) WITH CHECK (student_id = auth.uid());
CREATE POLICY "tickets_staff_all" ON public.support_tickets FOR ALL
  USING (public.is_staff()) WITH CHECK (public.is_staff());

-- Programs (public read published)
CREATE POLICY "programs_public_read" ON public.programs FOR SELECT USING (is_published = TRUE OR public.is_staff());
CREATE POLICY "programs_admin_write" ON public.programs FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Courses (public read published metadata; staff write)
CREATE POLICY "courses_public_read" ON public.courses FOR SELECT USING (status = 'published' OR public.is_staff());
CREATE POLICY "courses_admin_write" ON public.courses FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Batches
CREATE POLICY "batches_read" ON public.batches FOR SELECT TO authenticated
  USING (public.is_staff() OR public.is_enrolled_in_course(course_id));
CREATE POLICY "batches_admin_write" ON public.batches FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Enrollments
CREATE POLICY "enrollments_read" ON public.student_enrollments FOR SELECT
  USING (student_id = auth.uid() OR public.is_admin() OR public.is_instructor_for_course(course_id) OR public.is_mentor_for_student(student_id));
CREATE POLICY "enrollments_admin_write" ON public.student_enrollments FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Instructor & Mentor assignments
CREATE POLICY "inst_assign_read" ON public.instructor_assignments FOR SELECT TO authenticated
  USING (instructor_id = auth.uid() OR public.is_admin());
CREATE POLICY "inst_assign_admin_write" ON public.instructor_assignments FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "mentor_assign_read" ON public.mentor_assignments FOR SELECT TO authenticated
  USING (mentor_id = auth.uid() OR student_id = auth.uid() OR public.is_admin());
CREATE POLICY "mentor_assign_admin_write" ON public.mentor_assignments FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Modules, Lessons, Resources
CREATE POLICY "modules_read" ON public.modules FOR SELECT
  USING (
    public.is_instructor_for_course(course_id)
    OR (status = 'published' AND public.is_enrolled_in_course(course_id))
  );
CREATE POLICY "modules_staff_write" ON public.modules FOR ALL
  USING (public.is_instructor_for_course(course_id)) WITH CHECK (public.is_instructor_for_course(course_id));

CREATE POLICY "lessons_read" ON public.lessons FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.modules m
      WHERE m.id = lessons.module_id
        AND (
          public.is_instructor_for_course(m.course_id)
          OR (lessons.status = 'published' AND m.status = 'published' AND public.is_enrolled_in_course(m.course_id))
        )
    )
  );
CREATE POLICY "lessons_staff_write" ON public.lessons FOR ALL
  USING (
    EXISTS (SELECT 1 FROM public.modules m WHERE m.id = lessons.module_id AND public.is_instructor_for_course(m.course_id))
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.modules m WHERE m.id = lessons.module_id AND public.is_instructor_for_course(m.course_id))
  );

CREATE POLICY "lesson_resources_read" ON public.lesson_resources FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.lessons l JOIN public.modules m ON m.id = l.module_id
      WHERE l.id = lesson_resources.lesson_id
        AND (public.is_instructor_for_course(m.course_id) OR public.is_enrolled_in_course(m.course_id))
    )
  );
CREATE POLICY "lesson_resources_write" ON public.lesson_resources FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.lessons l JOIN public.modules m ON m.id = l.module_id
      WHERE l.id = lesson_resources.lesson_id AND public.is_instructor_for_course(m.course_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.lessons l JOIN public.modules m ON m.id = l.module_id
      WHERE l.id = lesson_resources.lesson_id AND public.is_instructor_for_course(m.course_id)
    )
  );

CREATE POLICY "lesson_progress_own" ON public.lesson_progress FOR ALL
  USING (student_id = auth.uid()) WITH CHECK (student_id = auth.uid());
CREATE POLICY "lesson_progress_staff_read" ON public.lesson_progress FOR SELECT
  USING (public.is_admin() OR public.has_role('instructor') OR public.is_mentor_for_student(student_id));

-- Question bank (NEVER expose answer keys to students directly via RLS!)
CREATE POLICY "qb_cats_read" ON public.question_bank_categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "qb_cats_staff_write" ON public.question_bank_categories FOR ALL
  USING (public.is_admin() OR public.has_role('instructor')) WITH CHECK (public.is_admin() OR public.has_role('instructor'));

CREATE POLICY "qtags_read" ON public.question_tags FOR SELECT TO authenticated USING (true);
CREATE POLICY "qtags_staff_write" ON public.question_tags FOR ALL
  USING (public.is_admin() OR public.has_role('instructor')) WITH CHECK (public.is_admin() OR public.has_role('instructor'));

CREATE POLICY "questions_staff_all" ON public.questions FOR ALL
  USING (public.is_admin() OR public.has_role('instructor'))
  WITH CHECK (public.is_admin() OR public.has_role('instructor'));

CREATE POLICY "qoptions_staff_all" ON public.question_options FOR ALL
  USING (public.is_admin() OR public.has_role('instructor'))
  WITH CHECK (public.is_admin() OR public.has_role('instructor'));

CREATE POLICY "qtag_links_staff_all" ON public.question_tag_links FOR ALL
  USING (public.is_admin() OR public.has_role('instructor'))
  WITH CHECK (public.is_admin() OR public.has_role('instructor'));

-- Exams
CREATE POLICY "exams_read" ON public.exams FOR SELECT
  USING (
    public.is_instructor_for_course(course_id)
    OR (status = 'published' AND public.is_enrolled_in_course(course_id))
  );
CREATE POLICY "exams_staff_write" ON public.exams FOR ALL
  USING (public.is_instructor_for_course(course_id)) WITH CHECK (public.is_instructor_for_course(course_id));

CREATE POLICY "exam_sections_read" ON public.exam_sections FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.exams e WHERE e.id = exam_sections.exam_id AND (public.is_instructor_for_course(e.course_id) OR (e.status = 'published' AND public.is_enrolled_in_course(e.course_id)))));
CREATE POLICY "exam_sections_write" ON public.exam_sections FOR ALL
  USING (EXISTS (SELECT 1 FROM public.exams e WHERE e.id = exam_sections.exam_id AND public.is_instructor_for_course(e.course_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.exams e WHERE e.id = exam_sections.exam_id AND public.is_instructor_for_course(e.course_id)));

CREATE POLICY "exam_questions_staff_all" ON public.exam_questions FOR ALL
  USING (EXISTS (SELECT 1 FROM public.exams e WHERE e.id = exam_questions.exam_id AND public.is_instructor_for_course(e.course_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.exams e WHERE e.id = exam_questions.exam_id AND public.is_instructor_for_course(e.course_id)));

-- Exam attempts: students read their own; creation/submission go through secure RPCs
CREATE POLICY "attempts_read" ON public.exam_attempts FOR SELECT
  USING (student_id = auth.uid() OR public.is_admin() OR public.has_role('instructor') OR public.is_mentor_for_student(student_id));
CREATE POLICY "attempts_staff_all" ON public.exam_attempts FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Exam responses: students can autosave while attempt is in_progress & not expired
CREATE POLICY "responses_read" ON public.exam_responses FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.exam_attempts a
      WHERE a.id = exam_responses.attempt_id
        AND (a.student_id = auth.uid() OR public.is_admin() OR public.has_role('instructor'))
    )
  );
CREATE POLICY "responses_student_upsert" ON public.exam_responses FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.exam_attempts a
      WHERE a.id = exam_responses.attempt_id
        AND a.student_id = auth.uid()
        AND a.status = 'in_progress'
        AND a.expires_at > NOW()
    )
  );
CREATE POLICY "responses_student_update" ON public.exam_responses FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.exam_attempts a
      WHERE a.id = exam_responses.attempt_id
        AND a.student_id = auth.uid()
        AND a.status = 'in_progress'
        AND a.expires_at > NOW()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.exam_attempts a
      WHERE a.id = exam_responses.attempt_id
        AND a.student_id = auth.uid()
        AND a.status = 'in_progress'
        AND a.expires_at > NOW()
    )
  );

-- Exam results: students see ONLY released results; staff see all authorized
CREATE POLICY "results_read" ON public.exam_results FOR SELECT
  USING (
    (student_id = auth.uid() AND is_released = TRUE)
    OR public.is_admin()
    OR public.has_role('instructor')
    OR public.is_mentor_for_student(student_id)
  );
CREATE POLICY "results_admin_write" ON public.exam_results FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "manual_grading_staff" ON public.manual_grading FOR ALL
  USING (public.is_admin() OR public.has_role('instructor'))
  WITH CHECK (public.is_admin() OR public.has_role('instructor'));

-- Coding
CREATE POLICY "coding_problems_read" ON public.coding_problems FOR SELECT
  USING (is_published = TRUE OR public.is_admin() OR public.has_role('instructor'));
CREATE POLICY "coding_problems_write" ON public.coding_problems FOR ALL
  USING (public.is_admin() OR public.has_role('instructor'))
  WITH CHECK (public.is_admin() OR public.has_role('instructor'));

-- Hidden test cases strictly inaccessible to students!
CREATE POLICY "coding_test_cases_public_read" ON public.coding_test_cases FOR SELECT
  USING (is_hidden = FALSE OR public.is_admin() OR public.has_role('instructor'));
CREATE POLICY "coding_test_cases_staff_write" ON public.coding_test_cases FOR ALL
  USING (public.is_admin() OR public.has_role('instructor'))
  WITH CHECK (public.is_admin() OR public.has_role('instructor'));

CREATE POLICY "coding_submissions_read" ON public.coding_submissions FOR SELECT
  USING (student_id = auth.uid() OR public.is_admin() OR public.has_role('instructor') OR public.is_mentor_for_student(student_id));
-- Inserts go exclusively through server API route using service role after Judge0 evaluation
CREATE POLICY "coding_jobs_staff" ON public.code_execution_jobs FOR SELECT
  USING (public.is_admin());

-- Assignments
CREATE POLICY "assignments_read" ON public.assignments FOR SELECT
  USING (public.is_instructor_for_course(course_id) OR (status = 'published' AND public.is_enrolled_in_course(course_id)));
CREATE POLICY "assignments_write" ON public.assignments FOR ALL
  USING (public.is_instructor_for_course(course_id)) WITH CHECK (public.is_instructor_for_course(course_id));

CREATE POLICY "assignment_resources_read" ON public.assignment_resources FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.assignments a WHERE a.id = assignment_resources.assignment_id AND (public.is_instructor_for_course(a.course_id) OR public.is_enrolled_in_course(a.course_id))));
CREATE POLICY "assignment_resources_write" ON public.assignment_resources FOR ALL
  USING (EXISTS (SELECT 1 FROM public.assignments a WHERE a.id = assignment_resources.assignment_id AND public.is_instructor_for_course(a.course_id)))
  WITH CHECK (EXISTS (SELECT 1 FROM public.assignments a WHERE a.id = assignment_resources.assignment_id AND public.is_instructor_for_course(a.course_id)));

CREATE POLICY "assignment_subs_read" ON public.assignment_submissions FOR SELECT
  USING (student_id = auth.uid() OR public.is_admin() OR public.has_role('instructor') OR public.is_mentor_for_student(student_id));
CREATE POLICY "assignment_subs_student_insert" ON public.assignment_submissions FOR INSERT
  WITH CHECK (student_id = auth.uid());

CREATE POLICY "assignment_grades_read" ON public.assignment_grades FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.assignment_submissions s
      WHERE s.id = assignment_grades.submission_id
        AND ((s.student_id = auth.uid() AND assignment_grades.is_published = TRUE) OR public.is_admin() OR public.has_role('instructor'))
    )
  );
CREATE POLICY "assignment_grades_staff_write" ON public.assignment_grades FOR ALL
  USING (public.is_admin() OR public.has_role('instructor'))
  WITH CHECK (public.is_admin() OR public.has_role('instructor'));

-- Practice, Topic performance, Points, Leaderboards, Achievements, Streaks
CREATE POLICY "practice_sets_read" ON public.practice_sets FOR SELECT TO authenticated
  USING (is_published = TRUE OR public.is_admin() OR public.has_role('instructor'));
CREATE POLICY "practice_sets_write" ON public.practice_sets FOR ALL
  USING (public.is_admin() OR public.has_role('instructor')) WITH CHECK (public.is_admin() OR public.has_role('instructor'));

CREATE POLICY "practice_attempts_own" ON public.practice_attempts FOR ALL
  USING (student_id = auth.uid()) WITH CHECK (student_id = auth.uid());
CREATE POLICY "practice_attempts_staff_read" ON public.practice_attempts FOR SELECT
  USING (public.is_staff());

CREATE POLICY "practice_responses_own" ON public.practice_responses FOR ALL
  USING (EXISTS (SELECT 1 FROM public.practice_attempts a WHERE a.id = practice_responses.attempt_id AND a.student_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.practice_attempts a WHERE a.id = practice_responses.attempt_id AND a.student_id = auth.uid()));

CREATE POLICY "topic_perf_read" ON public.student_topic_performance FOR SELECT
  USING (student_id = auth.uid() OR public.is_admin() OR public.has_role('instructor') OR public.is_mentor_for_student(student_id));

CREATE POLICY "point_tx_read" ON public.point_transactions FOR SELECT
  USING (student_id = auth.uid() OR public.is_admin());

CREATE POLICY "leaderboard_snapshots_read" ON public.leaderboard_snapshots FOR SELECT TO authenticated USING (true);

CREATE POLICY "achievements_read" ON public.achievements FOR SELECT TO authenticated USING (true);
CREATE POLICY "student_achievements_read" ON public.student_achievements FOR SELECT TO authenticated
  USING (student_id = auth.uid() OR public.is_staff());

CREATE POLICY "streaks_read" ON public.student_streaks FOR SELECT
  USING (student_id = auth.uid() OR public.is_staff());

-- Meetings & Attendance
CREATE POLICY "meetings_read" ON public.meetings FOR SELECT TO authenticated
  USING (
    public.is_staff()
    OR course_id IS NULL
    OR public.is_enrolled_in_course(course_id)
  );
CREATE POLICY "meetings_staff_write" ON public.meetings FOR ALL
  USING (public.is_admin() OR public.has_role('instructor') OR public.has_role('mentor'))
  WITH CHECK (public.is_admin() OR public.has_role('instructor') OR public.has_role('mentor'));

CREATE POLICY "attendance_read" ON public.meeting_attendance FOR SELECT
  USING (student_id = auth.uid() OR public.is_staff());
CREATE POLICY "attendance_staff_write" ON public.meeting_attendance FOR ALL
  USING (public.is_admin() OR public.has_role('instructor') OR public.has_role('mentor'))
  WITH CHECK (public.is_admin() OR public.has_role('instructor') OR public.has_role('mentor'));

-- Notifications
CREATE POLICY "notifications_own" ON public.notifications FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "notifications_update_own" ON public.notifications FOR UPDATE
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "notifications_staff_insert" ON public.notifications FOR INSERT WITH CHECK (public.is_staff());

CREATE POLICY "notif_prefs_own" ON public.notification_preferences FOR ALL
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 4. Atomic Server-Side RPC Functions
-- -----------------------------------------------------------------------------

-- Start an exam attempt safely (enforces window, enrollment, max attempts, server timer)
CREATE OR REPLACE FUNCTION public.start_exam_attempt(p_exam_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_exam public.exams%ROWTYPE;
  v_existing public.exam_attempts%ROWTYPE;
  v_attempt_count INTEGER;
  v_question_order JSONB;
  v_new_attempt public.exam_attempts%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT * INTO v_exam FROM public.exams WHERE id = p_exam_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Exam not found';
  END IF;

  IF v_exam.status <> 'published' THEN
    RAISE EXCEPTION 'Exam is not published';
  END IF;

  IF NOT public.is_enrolled_in_course(v_exam.course_id) AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'You are not enrolled in this course';
  END IF;

  IF v_exam.start_time IS NOT NULL AND NOW() < v_exam.start_time THEN
    RAISE EXCEPTION 'Exam has not started yet';
  END IF;

  IF v_exam.end_time IS NOT NULL AND NOW() > v_exam.end_time THEN
    RAISE EXCEPTION 'Exam window has ended';
  END IF;

  -- Resume active attempt if still valid
  SELECT * INTO v_existing
  FROM public.exam_attempts
  WHERE exam_id = p_exam_id AND student_id = v_user_id AND status = 'in_progress'
  ORDER BY attempt_number DESC
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.expires_at > NOW() THEN
      RETURN to_jsonb(v_existing);
    ELSE
      PERFORM public.submit_exam_attempt(v_existing.id, TRUE);
    END IF;
  END IF;

  SELECT COUNT(*) INTO v_attempt_count
  FROM public.exam_attempts
  WHERE exam_id = p_exam_id AND student_id = v_user_id;

  IF v_attempt_count >= v_exam.max_attempts THEN
    RAISE EXCEPTION 'Maximum attempt limit reached (%)', v_exam.max_attempts;
  END IF;

  IF v_exam.randomize_questions THEN
    SELECT COALESCE(jsonb_agg(eq.question_id ORDER BY random()), '[]'::jsonb)
    INTO v_question_order
    FROM public.exam_questions eq
    WHERE eq.exam_id = p_exam_id;
  ELSE
    SELECT COALESCE(jsonb_agg(eq.question_id ORDER BY eq.sort_order), '[]'::jsonb)
    INTO v_question_order
    FROM public.exam_questions eq
    WHERE eq.exam_id = p_exam_id;
  END IF;

  INSERT INTO public.exam_attempts (
    exam_id,
    student_id,
    attempt_number,
    status,
    started_at,
    expires_at,
    question_order
  ) VALUES (
    p_exam_id,
    v_user_id,
    v_attempt_count + 1,
    'in_progress',
    NOW(),
    LEAST(
      NOW() + make_interval(mins => v_exam.duration_minutes),
      COALESCE(v_exam.end_time, NOW() + make_interval(mins => v_exam.duration_minutes))
    ),
    v_question_order
  ) RETURNING * INTO v_new_attempt;

  RETURN to_jsonb(v_new_attempt);
END;
$$;

-- Safe student question fetcher (NEVER returns is_correct or correct_answer_*!)
CREATE OR REPLACE FUNCTION public.get_attempt_questions(p_attempt_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_attempt public.exam_attempts%ROWTYPE;
  v_exam public.exams%ROWTYPE;
  v_result JSONB;
BEGIN
  SELECT * INTO v_attempt FROM public.exam_attempts WHERE id = p_attempt_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt not found';
  END IF;
  IF v_attempt.student_id <> v_user_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_exam FROM public.exams WHERE id = v_attempt.exam_id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'exam_question_id', eq.id,
        'question_id', q.id,
        'section_id', eq.section_id,
        'sort_order', ord.idx,
        'marks', eq.marks,
        'negative_marks', CASE WHEN v_exam.negative_marking_enabled THEN eq.negative_marks ELSE 0 END,
        'question_type', q.question_type,
        'prompt', q.prompt,
        'code_snippet', q.code_snippet,
        'difficulty', q.difficulty,
        'options', (
          SELECT COALESCE(
            jsonb_agg(
              jsonb_build_object(
                'id', qo.id,
                'option_text', qo.option_text,
                'sort_order', qo.sort_order,
                'match_group', qo.match_group
              ) ORDER BY CASE WHEN v_exam.randomize_options THEN hashtext(qo.id::text || v_attempt.random_seed) ELSE qo.sort_order END
            ),
            '[]'::jsonb
          )
          FROM public.question_options qo
          WHERE qo.question_id = q.id
        )
      ) ORDER BY ord.idx
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM jsonb_array_elements_text(v_attempt.question_order) WITH ORDINALITY AS ord(qid, idx)
  JOIN public.exam_questions eq ON eq.exam_id = v_attempt.exam_id AND eq.question_id = ord.qid::uuid
  JOIN public.questions q ON q.id = eq.question_id;

  RETURN v_result;
END;
$$;

-- Immutable point ledger helper
CREATE OR REPLACE FUNCTION public.award_points(
  p_student_id UUID,
  p_event_type TEXT,
  p_points INTEGER,
  p_idempotency_key TEXT,
  p_reference_type TEXT DEFAULT NULL,
  p_reference_id UUID DEFAULT NULL,
  p_description TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_points = 0 THEN RETURN; END IF;
  INSERT INTO public.point_transactions (
    student_id, event_type, points, idempotency_key, reference_type, reference_id, description
  ) VALUES (
    p_student_id, p_event_type, p_points, p_idempotency_key, p_reference_type, p_reference_id, p_description
  ) ON CONFLICT (idempotency_key) DO NOTHING;
END;
$$;

-- Atomic & idempotent exam submission + objective auto-grading
CREATE OR REPLACE FUNCTION public.submit_exam_attempt(
  p_attempt_id UUID,
  p_auto_submitted BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_attempt public.exam_attempts%ROWTYPE;
  v_exam public.exams%ROWTYPE;
  v_eq RECORD;
  v_resp public.exam_responses%ROWTYPE;
  v_correct_ids UUID[];
  v_selected_ids UUID[];
  v_total_marks NUMERIC(8,2) := 0;
  v_obtained NUMERIC(8,2) := 0;
  v_correct_cnt INTEGER := 0;
  v_incorrect_cnt INTEGER := 0;
  v_unanswered_cnt INTEGER := 0;
  v_pending_manual INTEGER := 0;
  v_percentage NUMERIC(6,2) := 0;
  v_time_taken INTEGER := 0;
  v_is_correct BOOLEAN;
  v_marks NUMERIC(6,2);
  v_result public.exam_results%ROWTYPE;
BEGIN
  SELECT * INTO v_attempt FROM public.exam_attempts WHERE id = p_attempt_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Attempt not found';
  END IF;

  IF v_user_id IS NOT NULL AND v_attempt.student_id <> v_user_id AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  -- Idempotency: return existing result if already submitted
  IF v_attempt.status IN ('submitted', 'auto_submitted', 'graded') THEN
    SELECT * INTO v_result FROM public.exam_results WHERE attempt_id = p_attempt_id;
    RETURN to_jsonb(v_result);
  END IF;

  SELECT * INTO v_exam FROM public.exams WHERE id = v_attempt.exam_id;

  FOR v_eq IN
    SELECT eq.*, q.question_type, q.correct_answer_text, q.subject, q.topic
    FROM public.exam_questions eq
    JOIN public.questions q ON q.id = eq.question_id
    WHERE eq.exam_id = v_exam.id
  LOOP
    v_total_marks := v_total_marks + v_eq.marks;
    SELECT * INTO v_resp
    FROM public.exam_responses
    WHERE attempt_id = p_attempt_id AND question_id = v_eq.question_id;

    v_is_correct := NULL;
    v_marks := 0;

    IF NOT FOUND OR (COALESCE(array_length(v_resp.selected_option_ids, 1), 0) = 0 AND NULLIF(TRIM(COALESCE(v_resp.answer_text, '')), '') IS NULL AND v_resp.answer_json IS NULL) THEN
      v_unanswered_cnt := v_unanswered_cnt + 1;
    ELSIF v_eq.question_type IN ('single_mcq', 'true_false', 'code_output', 'find_error') THEN
      SELECT COALESCE(array_agg(id ORDER BY id), '{}'::uuid[]) INTO v_correct_ids
      FROM public.question_options WHERE question_id = v_eq.question_id AND is_correct = TRUE;
      SELECT COALESCE(array_agg(x ORDER BY x), '{}'::uuid[]) INTO v_selected_ids
      FROM unnest(v_resp.selected_option_ids) AS x;

      IF array_length(v_correct_ids, 1) > 0 AND v_selected_ids = v_correct_ids THEN
        v_is_correct := TRUE;
        v_marks := v_eq.marks;
        v_correct_cnt := v_correct_cnt + 1;
      ELSE
        v_is_correct := FALSE;
        v_marks := CASE WHEN v_exam.negative_marking_enabled THEN -v_eq.negative_marks ELSE 0 END;
        v_incorrect_cnt := v_incorrect_cnt + 1;
      END IF;
    ELSIF v_eq.question_type = 'multi_mcq' THEN
      SELECT COALESCE(array_agg(id ORDER BY id), '{}'::uuid[]) INTO v_correct_ids
      FROM public.question_options WHERE question_id = v_eq.question_id AND is_correct = TRUE;
      SELECT COALESCE(array_agg(x ORDER BY x), '{}'::uuid[]) INTO v_selected_ids
      FROM unnest(v_resp.selected_option_ids) AS x;

      IF v_selected_ids = v_correct_ids AND array_length(v_correct_ids, 1) > 0 THEN
        v_is_correct := TRUE;
        v_marks := v_eq.marks;
        v_correct_cnt := v_correct_cnt + 1;
      ELSE
        v_is_correct := FALSE;
        v_marks := CASE WHEN v_exam.negative_marking_enabled THEN -v_eq.negative_marks ELSE 0 END;
        v_incorrect_cnt := v_incorrect_cnt + 1;
      END IF;
    ELSIF v_eq.question_type IN ('fill_blank', 'one_word') THEN
      IF LOWER(TRIM(COALESCE(v_resp.answer_text, ''))) = LOWER(TRIM(COALESCE(v_eq.correct_answer_text, ''))) AND NULLIF(TRIM(COALESCE(v_eq.correct_answer_text, '')), '') IS NOT NULL THEN
        v_is_correct := TRUE;
        v_marks := v_eq.marks;
        v_correct_cnt := v_correct_cnt + 1;
      ELSE
        v_is_correct := FALSE;
        v_marks := CASE WHEN v_exam.negative_marking_enabled THEN -v_eq.negative_marks ELSE 0 END;
        v_incorrect_cnt := v_incorrect_cnt + 1;
      END IF;
    ELSE
      -- Short/long/match/coding/sql require manual grading or dedicated judge result
      v_pending_manual := v_pending_manual + 1;
    END IF;

    IF v_resp.id IS NOT NULL THEN
      UPDATE public.exam_responses
      SET is_correct = v_is_correct, marks_awarded = v_marks
      WHERE id = v_resp.id;

      -- Update weak-area topic stats when objectively graded
      IF v_is_correct IS NOT NULL AND v_eq.topic IS NOT NULL THEN
        INSERT INTO public.student_topic_performance (student_id, subject, topic, total_attempts, correct_attempts, accuracy_percent, last_attempted_at)
        VALUES (
          v_attempt.student_id,
          COALESCE(v_eq.subject, 'General'),
          v_eq.topic,
          1,
          CASE WHEN v_is_correct THEN 1 ELSE 0 END,
          CASE WHEN v_is_correct THEN 100 ELSE 0 END,
          NOW()
        )
        ON CONFLICT (student_id, subject, topic) DO UPDATE SET
          total_attempts = student_topic_performance.total_attempts + 1,
          correct_attempts = student_topic_performance.correct_attempts + CASE WHEN v_is_correct THEN 1 ELSE 0 END,
          accuracy_percent = ROUND(((student_topic_performance.correct_attempts + CASE WHEN v_is_correct THEN 1 ELSE 0 END)::numeric / (student_topic_performance.total_attempts + 1)::numeric) * 100, 2),
          last_attempted_at = NOW();
      END IF;
    END IF;

    v_obtained := v_obtained + v_marks;
  END LOOP;

  v_obtained := GREATEST(0, v_obtained);
  v_percentage := CASE WHEN v_total_marks > 0 THEN ROUND((v_obtained / v_total_marks) * 100, 2) ELSE 0 END;
  v_time_taken := GREATEST(0, EXTRACT(EPOCH FROM (NOW() - v_attempt.started_at))::integer);

  UPDATE public.exam_attempts
  SET status = CASE
      WHEN p_auto_submitted OR NOW() >= v_attempt.expires_at THEN 'auto_submitted'::public.exam_attempt_status
      WHEN v_pending_manual = 0 THEN 'graded'::public.exam_attempt_status
      ELSE 'submitted'::public.exam_attempt_status
    END,
    submitted_at = NOW()
  WHERE id = p_attempt_id;

  INSERT INTO public.exam_results (
    attempt_id, exam_id, student_id, total_marks, marks_obtained, percentage,
    correct_count, incorrect_count, unanswered_count, manual_review_pending_count,
    time_taken_seconds, passed, is_released, released_at
  ) VALUES (
    p_attempt_id, v_exam.id, v_attempt.student_id, v_total_marks, v_obtained, v_percentage,
    v_correct_cnt, v_incorrect_cnt, v_unanswered_cnt, v_pending_manual,
    v_time_taken, v_obtained >= v_exam.passing_marks,
    (v_exam.show_results_immediately AND v_pending_manual = 0),
    CASE WHEN (v_exam.show_results_immediately AND v_pending_manual = 0) THEN NOW() ELSE NULL END
  )
  ON CONFLICT (attempt_id) DO UPDATE SET
    marks_obtained = EXCLUDED.marks_obtained,
    percentage = EXCLUDED.percentage,
    updated_at = NOW()
  RETURNING * INTO v_result;

  -- Award immutable points for completing exam
  PERFORM public.award_points(
    v_attempt.student_id,
    'exam_completion',
    10,
    'exam_completion:' || p_attempt_id::text,
    'exam_attempt',
    p_attempt_id,
    'Completed exam: ' || v_exam.title
  );

  IF v_correct_cnt > 0 THEN
    PERFORM public.award_points(
      v_attempt.student_id,
      'correct_mcq',
      v_correct_cnt * 10,
      'exam_correct:' || p_attempt_id::text,
      'exam_attempt',
      p_attempt_id,
      'Correct answers in: ' || v_exam.title
    );
  END IF;

  RETURN to_jsonb(v_result);
END;
$$;

-- Leaderboard with documented tie-breakers:
-- 1. total_points DESC, 2. avg_exam_percentage DESC, 3. accepted_coding_count DESC, 4. earlier last_point_at ASC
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
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY
        COALESCE(pts.total_points, 0) DESC,
        COALESCE(exam_agg.avg_pct, 0) DESC,
        COALESCE(coding_agg.accepted_cnt, 0) DESC,
        COALESCE(pts.last_point_at, NOW()) ASC
    ) AS rank,
    es.id AS student_id,
    es.full_name,
    es.avatar_url,
    COALESCE(pts.total_points, 0)::bigint AS total_points,
    COALESCE(exam_agg.avg_pct, 0) AS avg_exam_percentage,
    COALESCE(coding_agg.accepted_cnt, 0)::bigint AS accepted_coding_count,
    COALESCE(assign_agg.done_cnt, 0)::bigint AS completed_assignments,
    COALESCE(badge_agg.cnt, 0)::bigint AS badge_count
  FROM eligible_students es
  LEFT JOIN pts ON pts.student_id = es.id
  LEFT JOIN exam_agg ON exam_agg.student_id = es.id
  LEFT JOIN coding_agg ON coding_agg.student_id = es.id
  LEFT JOIN assign_agg ON assign_agg.student_id = es.id
  LEFT JOIN badge_agg ON badge_agg.student_id = es.id
  ORDER BY rank
  LIMIT LEAST(100, GREATEST(1, p_limit))
  OFFSET GREATEST(0, p_offset);
$$;

-- Live Admin Dashboard stats (zero hardcoded numbers)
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
    'total_students', (SELECT COUNT(DISTINCT ur.user_id) FROM public.user_roles ur WHERE ur.role = 'student'),
    'active_students', (SELECT COUNT(DISTINCT ur.user_id) FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.role = 'student' AND p.is_active = TRUE),
    'inactive_students', (SELECT COUNT(DISTINCT ur.user_id) FROM public.user_roles ur JOIN public.profiles p ON p.id = ur.user_id WHERE ur.role = 'student' AND p.is_active = FALSE),
    'total_instructors', (SELECT COUNT(DISTINCT ur.user_id) FROM public.user_roles ur WHERE ur.role = 'instructor'),
    'total_mentors', (SELECT COUNT(DISTINCT ur.user_id) FROM public.user_roles ur WHERE ur.role = 'mentor'),
    'total_courses', (SELECT COUNT(*) FROM public.courses),
    'total_modules', (SELECT COUNT(*) FROM public.modules),
    'total_assignments', (SELECT COUNT(*) FROM public.assignments),
    'total_exams', (SELECT COUNT(*) FROM public.exams),
    'total_submissions', (SELECT (SELECT COUNT(*) FROM public.exam_attempts WHERE status <> 'in_progress') + (SELECT COUNT(*) FROM public.assignment_submissions) + (SELECT COUNT(*) FROM public.coding_submissions)),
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

-- Live Student Dashboard stats
CREATE OR REPLACE FUNCTION public.get_student_dashboard_stats()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_enrolled INTEGER;
  v_total_lessons INTEGER;
  v_completed_lessons INTEGER;
  v_total_modules INTEGER;
  v_completed_modules INTEGER;
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT COUNT(*) INTO v_enrolled
  FROM public.student_enrollments
  WHERE student_id = v_uid AND status IN ('active', 'completed');

  SELECT COUNT(l.id), COUNT(l.id) FILTER (WHERE lp.is_completed = TRUE)
  INTO v_total_lessons, v_completed_lessons
  FROM public.student_enrollments se
  JOIN public.modules m ON m.course_id = se.course_id AND m.status = 'published'
  JOIN public.lessons l ON l.module_id = m.id AND l.status = 'published' AND l.is_required = TRUE
  LEFT JOIN public.lesson_progress lp ON lp.lesson_id = l.id AND lp.student_id = v_uid
  WHERE se.student_id = v_uid AND se.status IN ('active', 'completed');

  SELECT COUNT(DISTINCT m.id) INTO v_total_modules
  FROM public.student_enrollments se
  JOIN public.modules m ON m.course_id = se.course_id AND m.status = 'published'
  WHERE se.student_id = v_uid AND se.status IN ('active', 'completed');

  SELECT COUNT(*) INTO v_completed_modules
  FROM (
    SELECT m.id
    FROM public.student_enrollments se
    JOIN public.modules m ON m.course_id = se.course_id AND m.status = 'published'
    JOIN public.lessons l ON l.module_id = m.id AND l.status = 'published' AND l.is_required = TRUE
    LEFT JOIN public.lesson_progress lp ON lp.lesson_id = l.id AND lp.student_id = v_uid
    WHERE se.student_id = v_uid AND se.status IN ('active', 'completed')
    GROUP BY m.id
    HAVING COUNT(l.id) > 0 AND COUNT(l.id) = COUNT(l.id) FILTER (WHERE lp.is_completed = TRUE)
  ) cm;

  SELECT jsonb_build_object(
    'enrolled_courses', v_enrolled,
    'completed_modules', v_completed_modules,
    'pending_modules', GREATEST(0, v_total_modules - v_completed_modules),
    'overall_progress', CASE WHEN v_total_lessons > 0 THEN ROUND((v_completed_lessons::numeric / v_total_lessons::numeric) * 100, 1) ELSE 0 END,
    'total_assignments', (SELECT COUNT(*) FROM public.assignments a JOIN public.student_enrollments se ON se.course_id = a.course_id WHERE se.student_id = v_uid AND a.status = 'published'),
    'completed_assignments', (SELECT COUNT(DISTINCT assignment_id) FROM public.assignment_submissions WHERE student_id = v_uid),
    'avg_exam_score', COALESCE((SELECT ROUND(AVG(percentage), 1) FROM public.exam_results WHERE student_id = v_uid AND is_released = TRUE), 0),
    'coding_problems_solved', (SELECT COUNT(DISTINCT problem_id) FROM public.coding_submissions WHERE student_id = v_uid AND verdict = 'accepted'),
    'current_streak', COALESCE((SELECT current_streak FROM public.student_streaks WHERE student_id = v_uid), 0),
    'longest_streak', COALESCE((SELECT longest_streak FROM public.student_streaks WHERE student_id = v_uid), 0),
    'total_points', COALESCE((SELECT SUM(points) FROM public.point_transactions WHERE student_id = v_uid), 0),
    'leaderboard_rank', (SELECT rank FROM public.get_leaderboard('global', NULL, 500, 0) WHERE student_id = v_uid LIMIT 1)
  ) INTO v_result;

  RETURN v_result;
END;
$$;
