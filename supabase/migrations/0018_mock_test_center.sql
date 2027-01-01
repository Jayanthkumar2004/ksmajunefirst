-- =============================================================================
-- 0018_mock_test_center.sql
-- Complete Mock Test Center & Coding Round Examination System.
-- Reuses existing public.questions, public.question_options,
-- public.coding_problems, public.coding_test_cases, public.coding_submissions,
-- and public.audit_logs tables. Never deletes or alters existing records.
-- =============================================================================

-- 1. Configurable Mock Test Categories (all 17 seeded idempotently)
CREATE TABLE IF NOT EXISTS public.mock_test_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.mock_test_categories (name, slug, description, sort_order) VALUES
  ('Aptitude', 'aptitude', 'Numerical, verbal, and general aptitude assessments.', 1),
  ('Logical Reasoning', 'logical-reasoning', 'Analytical puzzles, series, seating, and deduction.', 2),
  ('Quantitative Aptitude', 'quantitative-aptitude', 'Percentages, ratios, probability, time & work.', 3),
  ('Java', 'java', 'Core Java, collections, multithreading, and JVM.', 4),
  ('Python', 'python', 'Python fundamentals, data structures, and scripting.', 5),
  ('C Programming', 'c-programming', 'Pointers, memory, arrays, and C fundamentals.', 6),
  ('C++', 'cpp', 'STL, OOP, memory management, and modern C++.', 7),
  ('SQL', 'sql', 'Queries, joins, aggregations, window functions, and indexes.', 8),
  ('DBMS', 'dbms', 'Normalization, ACID, transactions, and ER modeling.', 9),
  ('Operating Systems', 'operating-systems', 'Processes, scheduling, deadlocks, and memory.', 10),
  ('Computer Networks', 'computer-networks', 'OSI, TCP/IP, HTTP, DNS, and routing protocols.', 11),
  ('OOPs', 'oops', 'Encapsulation, inheritance, polymorphism, and design.', 12),
  ('Software Testing', 'software-testing', 'Unit, integration, black-box, and QA methodologies.', 13),
  ('Technical MCQs', 'technical-mcqs', 'Mixed computer science and engineering MCQs.', 14),
  ('Coding Rounds', 'coding-rounds', 'Hands-on timed programming problems evaluated in sandbox.', 15),
  ('Company-Specific Tests', 'company-specific-tests', 'Curated placement mocks modeled on company patterns.', 16),
  ('Mixed Mock Tests', 'mixed-mock-tests', 'Full placement mock combining aptitude, CS, and coding.', 17)
ON CONFLICT (slug) DO NOTHING;

-- 2. Mock Tests
CREATE TABLE IF NOT EXISTS public.mock_tests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
  description TEXT,
  category_id UUID REFERENCES public.mock_test_categories(id) ON DELETE SET NULL,
  company_name TEXT,
  difficulty TEXT NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard')),
  duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (duration_minutes > 0 AND duration_minutes <= 360),
  total_marks NUMERIC(8, 2) NOT NULL DEFAULT 0 CHECK (total_marks >= 0),
  passing_percentage NUMERIC(5, 2) NOT NULL DEFAULT 40 CHECK (passing_percentage >= 0 AND passing_percentage <= 100),
  negative_marking_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  default_negative_marks NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (default_negative_marks >= 0),
  instructions TEXT,
  max_attempts INTEGER NOT NULL DEFAULT 3 CHECK (max_attempts > 0 AND max_attempts <= 100),
  start_date TIMESTAMPTZ,
  end_date TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  deleted_at TIMESTAMPTZ,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date > start_date)
);

CREATE INDEX IF NOT EXISTS idx_mock_tests_public ON public.mock_tests (status, is_enabled, deleted_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mock_tests_category ON public.mock_tests (category_id);
CREATE INDEX IF NOT EXISTS idx_mock_tests_company ON public.mock_tests (company_name) WHERE company_name IS NOT NULL;

DROP TRIGGER IF EXISTS trg_mock_tests_updated_at ON public.mock_tests;
CREATE TRIGGER trg_mock_tests_updated_at
  BEFORE UPDATE ON public.mock_tests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Sections inside a Mock Test
CREATE TABLE IF NOT EXISTS public.mock_test_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mock_test_id UUID NOT NULL REFERENCES public.mock_tests(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  instructions TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mock_test_sections_test ON public.mock_test_sections (mock_test_id, sort_order);

-- 4. Questions / Coding Problems linked to a Mock Test
CREATE TABLE IF NOT EXISTS public.mock_test_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mock_test_id UUID NOT NULL REFERENCES public.mock_tests(id) ON DELETE CASCADE,
  section_id UUID REFERENCES public.mock_test_sections(id) ON DELETE SET NULL,
  question_id UUID REFERENCES public.questions(id) ON DELETE CASCADE,
  coding_problem_id UUID REFERENCES public.coding_problems(id) ON DELETE CASCADE,
  marks NUMERIC(6, 2) NOT NULL DEFAULT 1 CHECK (marks > 0),
  negative_marks NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (negative_marks >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (question_id IS NOT NULL OR coding_problem_id IS NOT NULL),
  UNIQUE (mock_test_id, question_id),
  UNIQUE (mock_test_id, coding_problem_id)
);

CREATE INDEX IF NOT EXISTS idx_mtq_test_order ON public.mock_test_questions (mock_test_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_mtq_question ON public.mock_test_questions (question_id) WHERE question_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_mtq_coding ON public.mock_test_questions (coding_problem_id) WHERE coding_problem_id IS NOT NULL;

-- Automatic total_marks recalculation trigger
CREATE OR REPLACE FUNCTION public.recalculate_mock_test_total_marks()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_test_id UUID;
BEGIN
  v_test_id := COALESCE(NEW.mock_test_id, OLD.mock_test_id);
  UPDATE public.mock_tests
  SET total_marks = COALESCE((
    SELECT SUM(marks)
    FROM public.mock_test_questions
    WHERE mock_test_id = v_test_id
  ), 0)
  WHERE id = v_test_id;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_mock_test_total_marks ON public.mock_test_questions;
CREATE TRIGGER trg_sync_mock_test_total_marks
  AFTER INSERT OR UPDATE OF marks, mock_test_id OR DELETE
  ON public.mock_test_questions
  FOR EACH ROW EXECUTE FUNCTION public.recalculate_mock_test_total_marks();

-- 5. Student Mock Test Attempts
CREATE TABLE IF NOT EXISTS public.mock_test_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mock_test_id UUID NOT NULL REFERENCES public.mock_tests(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'auto_submitted', 'graded')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ,
  total_marks NUMERIC(8, 2) NOT NULL DEFAULT 0,
  marks_obtained NUMERIC(8, 2) NOT NULL DEFAULT 0,
  percentage NUMERIC(6, 2) NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  incorrect_count INTEGER NOT NULL DEFAULT 0,
  unanswered_count INTEGER NOT NULL DEFAULT 0,
  accuracy_percent NUMERIC(6, 2) NOT NULL DEFAULT 0,
  time_taken_seconds INTEGER NOT NULL DEFAULT 0,
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  coding_passed_tests INTEGER NOT NULL DEFAULT 0,
  coding_total_tests INTEGER NOT NULL DEFAULT 0,
  coding_marks_obtained NUMERIC(8, 2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mta_student_test ON public.mock_test_attempts (student_id, mock_test_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mta_test_status ON public.mock_test_attempts (mock_test_id, status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_mta_student_recent ON public.mock_test_attempts (student_id, started_at DESC);

-- 6. Student Answers per Mock Test Question
CREATE TABLE IF NOT EXISTS public.mock_test_answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES public.mock_test_attempts(id) ON DELETE CASCADE,
  mock_test_question_id UUID NOT NULL REFERENCES public.mock_test_questions(id) ON DELETE CASCADE,
  question_id UUID REFERENCES public.questions(id) ON DELETE SET NULL,
  coding_problem_id UUID REFERENCES public.coding_problems(id) ON DELETE SET NULL,
  selected_option_ids UUID[] NOT NULL DEFAULT '{}'::UUID[],
  answer_text TEXT,
  coding_submission_id UUID REFERENCES public.coding_submissions(id) ON DELETE SET NULL,
  code_language TEXT,
  is_marked_for_review BOOLEAN NOT NULL DEFAULT FALSE,
  is_visited BOOLEAN NOT NULL DEFAULT TRUE,
  palette_status TEXT NOT NULL DEFAULT 'not_visited' CHECK (
    palette_status IN ('not_visited', 'not_answered', 'answered', 'marked_review', 'answered_marked_review')
  ),
  is_correct BOOLEAN,
  marks_awarded NUMERIC(6, 2) NOT NULL DEFAULT 0,
  time_spent_seconds INTEGER NOT NULL DEFAULT 0,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (attempt_id, mock_test_question_id)
);

CREATE INDEX IF NOT EXISTS idx_mt_answers_attempt ON public.mock_test_answers (attempt_id);

-- =============================================================================
-- Row Level Security (Enabled on EVERY new table)
-- =============================================================================
ALTER TABLE public.mock_test_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mock_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mock_test_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mock_test_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mock_test_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mock_test_answers ENABLE ROW LEVEL SECURITY;

-- Categories: everyone authenticated can read active categories; admins manage all
DROP POLICY IF EXISTS "mt_categories_admin_all" ON public.mock_test_categories;
CREATE POLICY "mt_categories_admin_all" ON public.mock_test_categories FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "mt_categories_read" ON public.mock_test_categories;
CREATE POLICY "mt_categories_read" ON public.mock_test_categories FOR SELECT
  TO authenticated USING (is_active = TRUE);

-- Mock Tests: students read only published, enabled, non-deleted tests; admins full access
DROP POLICY IF EXISTS "mock_tests_admin_all" ON public.mock_tests;
CREATE POLICY "mock_tests_admin_all" ON public.mock_tests FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "mock_tests_student_read" ON public.mock_tests;
CREATE POLICY "mock_tests_student_read" ON public.mock_tests FOR SELECT
  TO authenticated
  USING (status = 'published' AND is_enabled = TRUE AND deleted_at IS NULL);

-- Sections & Question Links: visible only if parent mock test is visible
DROP POLICY IF EXISTS "mt_sections_admin_all" ON public.mock_test_sections;
CREATE POLICY "mt_sections_admin_all" ON public.mock_test_sections FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "mt_sections_student_read" ON public.mock_test_sections;
CREATE POLICY "mt_sections_student_read" ON public.mock_test_sections FOR SELECT
  TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.mock_tests mt
    WHERE mt.id = mock_test_id AND mt.status = 'published' AND mt.is_enabled = TRUE AND mt.deleted_at IS NULL
  ));

DROP POLICY IF EXISTS "mt_questions_admin_all" ON public.mock_test_questions;
CREATE POLICY "mt_questions_admin_all" ON public.mock_test_questions FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "mt_questions_student_read" ON public.mock_test_questions;
CREATE POLICY "mt_questions_student_read" ON public.mock_test_questions FOR SELECT
  TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.mock_tests mt
    WHERE mt.id = mock_test_id AND mt.status = 'published' AND mt.is_enabled = TRUE AND mt.deleted_at IS NULL
  ));

-- Attempts: students read/insert/update strictly their own; admins read/manage all
DROP POLICY IF EXISTS "mta_admin_all" ON public.mock_test_attempts;
CREATE POLICY "mta_admin_all" ON public.mock_test_attempts FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "mta_student_own" ON public.mock_test_attempts;
CREATE POLICY "mta_student_own" ON public.mock_test_attempts FOR SELECT
  TO authenticated USING (student_id = auth.uid());

DROP POLICY IF EXISTS "mta_student_insert" ON public.mock_test_attempts;
CREATE POLICY "mta_student_insert" ON public.mock_test_attempts FOR INSERT
  TO authenticated WITH CHECK (student_id = auth.uid());

-- Answers: students access strictly answers belonging to their own attempts
DROP POLICY IF EXISTS "mt_answers_admin_all" ON public.mock_test_answers;
CREATE POLICY "mt_answers_admin_all" ON public.mock_test_answers FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "mt_answers_student_own_read" ON public.mock_test_answers;
CREATE POLICY "mt_answers_student_own_read" ON public.mock_test_answers FOR SELECT
  TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.mock_test_attempts a
    WHERE a.id = attempt_id AND a.student_id = auth.uid()
  ));

DROP POLICY IF EXISTS "mt_answers_student_own_write" ON public.mock_test_answers;
CREATE POLICY "mt_answers_student_own_write" ON public.mock_test_answers FOR INSERT
  TO authenticated
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.mock_test_attempts a
    WHERE a.id = attempt_id AND a.student_id = auth.uid() AND a.status = 'in_progress'
  ));

DROP POLICY IF EXISTS "mt_answers_student_own_update" ON public.mock_test_answers;
CREATE POLICY "mt_answers_student_own_update" ON public.mock_test_answers FOR UPDATE
  TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.mock_test_attempts a
    WHERE a.id = attempt_id AND a.student_id = auth.uid() AND a.status = 'in_progress'
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.mock_test_attempts a
    WHERE a.id = attempt_id AND a.student_id = auth.uid() AND a.status = 'in_progress'
  ));

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.mock_test_categories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.mock_tests TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.mock_test_sections TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.mock_test_questions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.mock_test_attempts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.mock_test_answers TO authenticated;

GRANT ALL ON TABLE public.mock_test_categories TO service_role;
GRANT ALL ON TABLE public.mock_tests TO service_role;
GRANT ALL ON TABLE public.mock_test_sections TO service_role;
GRANT ALL ON TABLE public.mock_test_questions TO service_role;
GRANT ALL ON TABLE public.mock_test_attempts TO service_role;
GRANT ALL ON TABLE public.mock_test_answers TO service_role;

NOTIFY pgrst, 'reload schema';
