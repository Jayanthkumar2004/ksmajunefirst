-- =============================================================================
-- KS-MA-JUNE-FIRST – COMPLETE CONSOLIDATED SUPABASE SQL SCRIPT
-- Includes migrations 0001 through 0009 + development seed.sql
-- Paste this entire file into Supabase Dashboard -> SQL Editor -> Run
-- =============================================================================

-- >>>>>> BEGIN: 0001_identity_and_org.sql <<<<<<
-- =============================================================================
-- 0001_identity_and_org.sql
-- Identity, RBAC roles, batches, enrollments, settings, audit logs, tickets
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Custom enums
CREATE TYPE public.user_role AS ENUM (
  'super_admin',
  'admin',
  'instructor',
  'mentor',
  'student'
);

CREATE TYPE public.content_status AS ENUM (
  'draft',
  'published',
  'archived'
);

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Optional multi-tenant organization anchor
CREATE TABLE public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  logo_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- User profiles (1:1 with auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT,
  avatar_url TEXT,
  bio TEXT,
  learning_goals TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_profiles_email ON public.profiles(email);
CREATE INDEX idx_profiles_is_active ON public.profiles(is_active);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Separate role assignments table (never trust client-editable profile columns)
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.user_role NOT NULL,
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, role)
);

CREATE INDEX idx_user_roles_user_id ON public.user_roles(user_id);
CREATE INDEX idx_user_roles_role ON public.user_roles(role);

-- Platform settings (single-row / keyed config)
CREATE TABLE public.platform_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  description TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.platform_settings (key, value, description) VALUES
  ('branding', '{"platformName":"KS-MA-JUNE-FIRST","tagline":"Learn Practical Skills. Build Real Projects. Become Future Ready.","primaryColor":"#6D28D9","publicAccent":"#1B5E3F"}'::jsonb, 'Platform branding configuration'),
  ('points_rules', '{"correct_mcq":10,"correct_coding":25,"assignment_completion":20,"exam_completion":10,"daily_streak":5,"module_completion":30}'::jsonb, 'Configurable points awarded per activity'),
  ('weak_area_thresholds', '{"min_attempts":3,"weak_accuracy_percent":60}'::jsonb, 'Minimum attempts and accuracy threshold for weak area flagging'),
  ('leaderboard_privacy', '{"show_avatars":true,"show_scores":true,"allow_public_view":false}'::jsonb, 'Controls what students can see on leaderboards'),
  ('exam_defaults', '{"duration_minutes":60,"max_attempts":1,"randomize_questions":true,"randomize_options":true}'::jsonb, 'Default exam creation settings')
ON CONFLICT (key) DO NOTHING;

-- Immutable audit log
CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_logs_actor ON public.audit_logs(actor_id, created_at DESC);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);

-- Support / Help & Doubts tickets
CREATE TABLE public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_to UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  subject TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  resolution_note TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_support_tickets_student ON public.support_tickets(student_id);
CREATE INDEX idx_support_tickets_status ON public.support_tickets(status);

CREATE TRIGGER trg_support_tickets_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Auto-create profile and default 'student' role when a user registers via Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name TEXT;
BEGIN
  v_full_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''),
    split_part(COALESCE(NEW.email, 'Student'), '@', 1)
  );

  INSERT INTO public.profiles (id, email, full_name, phone)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, NEW.id::text || '@no-email.local'),
    v_full_name,
    NULLIF(TRIM(NEW.raw_user_meta_data->>'phone'), '')
  )
  ON CONFLICT (id) DO NOTHING;

  -- Always assign least-privilege 'student' role on self-registration.
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'student')
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


-- >>>>>> BEGIN: 0002_courses_and_content.sql <<<<<<
-- =============================================================================
-- 0002_courses_and_content.sql
-- Programs, courses, batches, enrollments, assignments, modules, lessons, CMS
-- =============================================================================

CREATE TABLE public.programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('free', 'premium')),
  tagline TEXT,
  description TEXT,
  duration_days INTEGER NOT NULL DEFAULT 90 CHECK (duration_days > 0),
  price_inr NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (price_inr >= 0),
  highlights JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_programs_updated_at
  BEFORE UPDATE ON public.programs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.courses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID REFERENCES public.programs(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  thumbnail_url TEXT,
  duration_days INTEGER NOT NULL DEFAULT 90 CHECK (duration_days > 0),
  price_inr NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (price_inr >= 0),
  enrollment_capacity INTEGER CHECK (enrollment_capacity IS NULL OR enrollment_capacity > 0),
  status public.content_status NOT NULL DEFAULT 'draft',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_courses_program ON public.courses(program_id);
CREATE INDEX idx_courses_status ON public.courses(status);

CREATE TRIGGER trg_courses_updated_at
  BEFORE UPDATE ON public.courses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  start_date DATE NOT NULL,
  end_date DATE,
  capacity INTEGER CHECK (capacity IS NULL OR capacity > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('upcoming', 'active', 'completed', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_batches_course ON public.batches(course_id);

CREATE TRIGGER trg_batches_updated_at
  BEFORE UPDATE ON public.batches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.student_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'paused', 'dropped')),
  enrolled_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, course_id)
);

CREATE INDEX idx_enrollments_student ON public.student_enrollments(student_id);
CREATE INDEX idx_enrollments_course ON public.student_enrollments(course_id);
CREATE INDEX idx_enrollments_batch ON public.student_enrollments(batch_id);

CREATE TRIGGER trg_enrollments_updated_at
  BEFORE UPDATE ON public.student_enrollments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.instructor_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  instructor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (instructor_id, course_id, batch_id)
);

CREATE INDEX idx_instructor_assign_instructor ON public.instructor_assignments(instructor_id);
CREATE INDEX idx_instructor_assign_course ON public.instructor_assignments(course_id);

CREATE TABLE public.mentor_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  mentor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
  notes TEXT,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (mentor_id, student_id)
);

CREATE INDEX idx_mentor_assign_mentor ON public.mentor_assignments(mentor_id);
CREATE INDEX idx_mentor_assign_student ON public.mentor_assignments(student_id);

CREATE TABLE public.modules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  learning_objectives JSONB NOT NULL DEFAULT '[]'::jsonb,
  start_date DATE,
  end_date DATE,
  duration_hours NUMERIC(6, 2) CHECK (duration_hours IS NULL OR duration_hours >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  status public.content_status NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_modules_course_order ON public.modules(course_id, sort_order);

CREATE TRIGGER trg_modules_updated_at
  BEFORE UPDATE ON public.modules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.lessons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id UUID NOT NULL REFERENCES public.modules(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  lesson_type TEXT NOT NULL CHECK (lesson_type IN ('video', 'document', 'article', 'external')),
  content_markdown TEXT,
  video_url TEXT,
  external_url TEXT,
  duration_minutes INTEGER CHECK (duration_minutes IS NULL OR duration_minutes >= 0),
  is_required BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  status public.content_status NOT NULL DEFAULT 'draft',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_lessons_module_order ON public.lessons(module_id, sort_order);

CREATE TRIGGER trg_lessons_updated_at
  BEFORE UPDATE ON public.lessons
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.lesson_resources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  resource_type TEXT NOT NULL CHECK (resource_type IN ('pdf', 'ppt', 'image', 'notes', 'video', 'link', 'other')),
  storage_bucket TEXT,
  storage_path TEXT,
  external_url TEXT,
  mime_type TEXT,
  file_size_bytes BIGINT,
  uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_lesson_resources_lesson ON public.lesson_resources(lesson_id);

CREATE TABLE public.lesson_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  watched_seconds INTEGER NOT NULL DEFAULT 0 CHECK (watched_seconds >= 0),
  completed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, lesson_id)
);

CREATE INDEX idx_lesson_progress_student ON public.lesson_progress(student_id);
CREATE INDEX idx_lesson_progress_lesson ON public.lesson_progress(lesson_id);

CREATE TRIGGER trg_lesson_progress_updated_at
  BEFORE UPDATE ON public.lesson_progress
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- >>>>>> BEGIN: 0003_question_bank_and_exams.sql <<<<<<
-- =============================================================================
-- 0003_question_bank_and_exams.sql
-- Question bank, all 12 question types, exams, attempts, responses, grading
-- =============================================================================

CREATE TYPE public.question_type AS ENUM (
  'single_mcq',
  'multi_mcq',
  'true_false',
  'fill_blank',
  'one_word',
  'short_answer',
  'long_answer',
  'match_following',
  'code_output',
  'find_error',
  'coding',
  'sql'
);

CREATE TYPE public.difficulty_level AS ENUM ('easy', 'medium', 'hard');

CREATE TYPE public.exam_type AS ENUM (
  'daily_test',
  'weekly_test',
  'module_test',
  'practice_test',
  'mock_test',
  'final_exam',
  'coding_assessment',
  'aptitude_test',
  'communication_assessment'
);

CREATE TYPE public.exam_attempt_status AS ENUM (
  'in_progress',
  'submitted',
  'auto_submitted',
  'graded'
);

CREATE TABLE public.question_bank_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id UUID REFERENCES public.question_bank_categories(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.question_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID REFERENCES public.question_bank_categories(id) ON DELETE SET NULL,
  module_id UUID REFERENCES public.modules(id) ON DELETE SET NULL,
  subject TEXT,
  topic TEXT,
  question_type public.question_type NOT NULL,
  prompt TEXT NOT NULL,
  code_snippet TEXT,
  difficulty public.difficulty_level NOT NULL DEFAULT 'medium',
  default_marks NUMERIC(6, 2) NOT NULL DEFAULT 1 CHECK (default_marks > 0),
  default_negative_marks NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (default_negative_marks >= 0),
  -- Sensitive answer key fields: restricted by RLS to staff only
  correct_answer_text TEXT,
  correct_answer_json JSONB,
  explanation TEXT,
  grading_rubric TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_questions_type_diff ON public.questions(question_type, difficulty);
CREATE INDEX idx_questions_topic ON public.questions(subject, topic);
CREATE INDEX idx_questions_module ON public.questions(module_id);

CREATE TRIGGER trg_questions_updated_at
  BEFORE UPDATE ON public.questions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.question_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  option_text TEXT NOT NULL,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  match_group TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_question_options_question ON public.question_options(question_id, sort_order);

CREATE TABLE public.question_tag_links (
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL REFERENCES public.question_tags(id) ON DELETE CASCADE,
  PRIMARY KEY (question_id, tag_id)
);

CREATE TABLE public.exams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  module_id UUID REFERENCES public.modules(id) ON DELETE SET NULL,
  batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  instructions TEXT,
  exam_type public.exam_type NOT NULL DEFAULT 'module_test',
  total_marks NUMERIC(8, 2) NOT NULL DEFAULT 100 CHECK (total_marks > 0),
  passing_marks NUMERIC(8, 2) NOT NULL DEFAULT 40 CHECK (passing_marks >= 0),
  duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (duration_minutes > 0),
  start_time TIMESTAMPTZ,
  end_time TIMESTAMPTZ,
  randomize_questions BOOLEAN NOT NULL DEFAULT TRUE,
  randomize_options BOOLEAN NOT NULL DEFAULT TRUE,
  negative_marking_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  max_attempts INTEGER NOT NULL DEFAULT 1 CHECK (max_attempts > 0),
  show_results_immediately BOOLEAN NOT NULL DEFAULT TRUE,
  allow_question_navigation BOOLEAN NOT NULL DEFAULT TRUE,
  allow_answer_review BOOLEAN NOT NULL DEFAULT TRUE,
  status public.content_status NOT NULL DEFAULT 'draft',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (passing_marks <= total_marks),
  CHECK (end_time IS NULL OR start_time IS NULL OR end_time > start_time)
);

CREATE INDEX idx_exams_course ON public.exams(course_id);
CREATE INDEX idx_exams_status_window ON public.exams(status, start_time, end_time);

CREATE TRIGGER trg_exams_updated_at
  BEFORE UPDATE ON public.exams
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.exam_sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  instructions TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_exam_sections_exam ON public.exam_sections(exam_id, sort_order);

CREATE TABLE public.exam_questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  section_id UUID REFERENCES public.exam_sections(id) ON DELETE SET NULL,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE RESTRICT,
  marks NUMERIC(6, 2) NOT NULL DEFAULT 1 CHECK (marks > 0),
  negative_marks NUMERIC(6, 2) NOT NULL DEFAULT 0 CHECK (negative_marks >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (exam_id, question_id)
);

CREATE INDEX idx_exam_questions_exam ON public.exam_questions(exam_id, sort_order);

CREATE TABLE public.exam_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
  status public.exam_attempt_status NOT NULL DEFAULT 'in_progress',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  submitted_at TIMESTAMPTZ,
  question_order JSONB NOT NULL DEFAULT '[]'::jsonb,
  random_seed TEXT NOT NULL DEFAULT encode(gen_random_bytes(8), 'hex'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (exam_id, student_id, attempt_number)
);

CREATE INDEX idx_exam_attempts_student ON public.exam_attempts(student_id, exam_id);
CREATE INDEX idx_exam_attempts_status ON public.exam_attempts(status, expires_at);

CREATE TRIGGER trg_exam_attempts_updated_at
  BEFORE UPDATE ON public.exam_attempts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.exam_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES public.exam_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  selected_option_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  answer_text TEXT,
  answer_json JSONB,
  palette_status TEXT NOT NULL DEFAULT 'not_visited' CHECK (
    palette_status IN (
      'not_visited',
      'answered',
      'not_answered',
      'marked_review',
      'answered_marked_review'
    )
  ),
  is_marked_for_review BOOLEAN NOT NULL DEFAULT FALSE,
  time_spent_seconds INTEGER NOT NULL DEFAULT 0 CHECK (time_spent_seconds >= 0),
  is_correct BOOLEAN,
  marks_awarded NUMERIC(6, 2),
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (attempt_id, question_id)
);

CREATE INDEX idx_exam_responses_attempt ON public.exam_responses(attempt_id);

CREATE TABLE public.exam_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL UNIQUE REFERENCES public.exam_attempts(id) ON DELETE CASCADE,
  exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  total_marks NUMERIC(8, 2) NOT NULL DEFAULT 0,
  marks_obtained NUMERIC(8, 2) NOT NULL DEFAULT 0,
  percentage NUMERIC(6, 2) NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  incorrect_count INTEGER NOT NULL DEFAULT 0,
  unanswered_count INTEGER NOT NULL DEFAULT 0,
  manual_review_pending_count INTEGER NOT NULL DEFAULT 0,
  time_taken_seconds INTEGER NOT NULL DEFAULT 0,
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  is_released BOOLEAN NOT NULL DEFAULT FALSE,
  released_at TIMESTAMPTZ,
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_exam_results_student ON public.exam_results(student_id, calculated_at DESC);
CREATE INDEX idx_exam_results_exam ON public.exam_results(exam_id, percentage DESC);

CREATE TRIGGER trg_exam_results_updated_at
  BEFORE UPDATE ON public.exam_results
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.manual_grading (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  response_id UUID NOT NULL UNIQUE REFERENCES public.exam_responses(id) ON DELETE CASCADE,
  graded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  marks_awarded NUMERIC(6, 2) NOT NULL CHECK (marks_awarded >= 0),
  feedback TEXT,
  graded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_manual_grading_updated_at
  BEFORE UPDATE ON public.manual_grading
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- >>>>>> BEGIN: 0004_coding_and_assignments.sql <<<<<<
-- =============================================================================
-- 0004_coding_and_assignments.sql
-- Coding challenges, hidden test cases, submissions, execution jobs, assignments
-- =============================================================================

CREATE TABLE public.coding_problems (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID UNIQUE REFERENCES public.questions(id) ON DELETE SET NULL,
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  module_id UUID REFERENCES public.modules(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  input_format TEXT,
  output_format TEXT,
  constraints TEXT,
  sample_input TEXT,
  sample_output TEXT,
  explanation TEXT,
  difficulty public.difficulty_level NOT NULL DEFAULT 'easy',
  time_limit_seconds NUMERIC(4, 2) NOT NULL DEFAULT 2.0 CHECK (time_limit_seconds > 0 AND time_limit_seconds <= 10),
  memory_limit_kb INTEGER NOT NULL DEFAULT 131072 CHECK (memory_limit_kb >= 16384 AND memory_limit_kb <= 524288),
  supported_languages TEXT[] NOT NULL DEFAULT ARRAY['python', 'java', 'c', 'cpp', 'javascript'],
  starter_code JSONB NOT NULL DEFAULT '{}'::jsonb,
  total_marks NUMERIC(6, 2) NOT NULL DEFAULT 25 CHECK (total_marks > 0),
  tags TEXT[] NOT NULL DEFAULT '{}'::text[],
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_coding_problems_published ON public.coding_problems(is_published, difficulty);

CREATE TRIGGER trg_coding_problems_updated_at
  BEFORE UPDATE ON public.coding_problems
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Private hidden test cases MUST NEVER be readable by students via RLS.
CREATE TABLE public.coding_test_cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  problem_id UUID NOT NULL REFERENCES public.coding_problems(id) ON DELETE CASCADE,
  input_data TEXT NOT NULL DEFAULT '',
  expected_output TEXT NOT NULL,
  is_hidden BOOLEAN NOT NULL DEFAULT TRUE,
  weight NUMERIC(5, 2) NOT NULL DEFAULT 1 CHECK (weight > 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_coding_test_cases_problem ON public.coding_test_cases(problem_id, is_hidden, sort_order);

CREATE TABLE public.coding_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  problem_id UUID NOT NULL REFERENCES public.coding_problems(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  exam_attempt_id UUID REFERENCES public.exam_attempts(id) ON DELETE SET NULL,
  language TEXT NOT NULL CHECK (language IN ('python', 'java', 'c', 'cpp', 'javascript')),
  source_code TEXT NOT NULL,
  verdict TEXT NOT NULL CHECK (
    verdict IN (
      'pending',
      'processing',
      'accepted',
      'wrong_answer',
      'compilation_error',
      'runtime_error',
      'time_limit_exceeded',
      'memory_limit_exceeded',
      'provider_unconfigured',
      'internal_error'
    )
  ),
  passed_tests INTEGER NOT NULL DEFAULT 0,
  total_tests INTEGER NOT NULL DEFAULT 0,
  score_awarded NUMERIC(6, 2) NOT NULL DEFAULT 0,
  execution_time_ms INTEGER,
  memory_kb INTEGER,
  public_feedback JSONB NOT NULL DEFAULT '[]'::jsonb,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_coding_submissions_student_problem ON public.coding_submissions(student_id, problem_id, submitted_at DESC);
CREATE INDEX idx_coding_submissions_verdict ON public.coding_submissions(verdict);

CREATE TABLE public.code_execution_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID REFERENCES public.coding_submissions(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL UNIQUE,
  provider_name TEXT NOT NULL,
  provider_token TEXT,
  status TEXT NOT NULL DEFAULT 'queued',
  error_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

-- Assignments
CREATE TABLE public.assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  module_id UUID REFERENCES public.modules(id) ON DELETE SET NULL,
  batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  instructions TEXT NOT NULL,
  due_date TIMESTAMPTZ NOT NULL,
  max_marks NUMERIC(6, 2) NOT NULL DEFAULT 100 CHECK (max_marks > 0),
  allow_text BOOLEAN NOT NULL DEFAULT TRUE,
  allow_file BOOLEAN NOT NULL DEFAULT TRUE,
  allow_coding BOOLEAN NOT NULL DEFAULT FALSE,
  allow_resubmission BOOLEAN NOT NULL DEFAULT TRUE,
  allow_late BOOLEAN NOT NULL DEFAULT FALSE,
  status public.content_status NOT NULL DEFAULT 'published',
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_assignments_course_due ON public.assignments(course_id, due_date);

CREATE TRIGGER trg_assignments_updated_at
  BEFORE UPDATE ON public.assignments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.assignment_resources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  mime_type TEXT,
  file_size_bytes BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.assignment_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempt_number INTEGER NOT NULL DEFAULT 1 CHECK (attempt_number > 0),
  submission_type TEXT NOT NULL CHECK (submission_type IN ('text', 'file', 'coding')),
  text_content TEXT,
  file_storage_path TEXT,
  file_name TEXT,
  coding_language TEXT,
  coding_source TEXT,
  is_late BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'under_review', 'approved', 'returned', 'rejected')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (assignment_id, student_id, attempt_number)
);

CREATE INDEX idx_assignment_subs_assignment ON public.assignment_submissions(assignment_id);
CREATE INDEX idx_assignment_subs_student ON public.assignment_submissions(student_id);

CREATE TRIGGER trg_assignment_subs_updated_at
  BEFORE UPDATE ON public.assignment_submissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.assignment_grades (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submission_id UUID NOT NULL UNIQUE REFERENCES public.assignment_submissions(id) ON DELETE CASCADE,
  graded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  marks_awarded NUMERIC(6, 2) NOT NULL CHECK (marks_awarded >= 0),
  feedback TEXT,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'returned', 'rejected')),
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  graded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_assignment_grades_updated_at
  BEFORE UPDATE ON public.assignment_grades
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- >>>>>> BEGIN: 0005_practice_gamification_meetings.sql <<<<<<
-- =============================================================================
-- 0005_practice_gamification_meetings.sql
-- Practice sets, topic performance, points ledger, leaderboards, badges,
-- streaks, live meetings, attendance, notifications
-- =============================================================================

CREATE TABLE public.practice_sets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  description TEXT,
  difficulty public.difficulty_level NOT NULL DEFAULT 'easy',
  is_daily_challenge BOOLEAN NOT NULL DEFAULT FALSE,
  challenge_date DATE,
  time_limit_minutes INTEGER,
  question_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_practice_sets_category ON public.practice_sets(category, difficulty);

CREATE TABLE public.practice_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  practice_set_id UUID REFERENCES public.practice_sets(id) ON DELETE SET NULL,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  difficulty public.difficulty_level,
  is_timed BOOLEAN NOT NULL DEFAULT FALSE,
  total_questions INTEGER NOT NULL DEFAULT 0,
  correct_count INTEGER NOT NULL DEFAULT 0,
  accuracy_percent NUMERIC(6, 2) NOT NULL DEFAULT 0,
  time_taken_seconds INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX idx_practice_attempts_student ON public.practice_attempts(student_id, started_at DESC);

CREATE TABLE public.practice_responses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id UUID NOT NULL REFERENCES public.practice_attempts(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
  selected_option_ids UUID[] NOT NULL DEFAULT '{}'::uuid[],
  answer_text TEXT,
  is_correct BOOLEAN NOT NULL DEFAULT FALSE,
  answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (attempt_id, question_id)
);

-- Aggregated weak-area / topic performance per student
CREATE TABLE public.student_topic_performance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT 'General',
  total_attempts INTEGER NOT NULL DEFAULT 0,
  correct_attempts INTEGER NOT NULL DEFAULT 0,
  accuracy_percent NUMERIC(6, 2) NOT NULL DEFAULT 0,
  last_attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, subject, topic)
);

CREATE INDEX idx_topic_perf_student ON public.student_topic_performance(student_id);
CREATE INDEX idx_topic_perf_topic ON public.student_topic_performance(topic, accuracy_percent);

-- Immutable points transaction ledger (prevents duplicate awards & manipulation)
CREATE TABLE public.point_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  points INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  reference_type TEXT,
  reference_id UUID,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_point_tx_student_created ON public.point_transactions(student_id, created_at DESC);
CREATE INDEX idx_point_tx_event ON public.point_transactions(event_type);

-- Optional periodic leaderboard snapshots
CREATE TABLE public.leaderboard_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope TEXT NOT NULL CHECK (
    scope IN ('global', 'course', 'batch', 'weekly', 'monthly', 'coding', 'aptitude', 'practice')
  ),
  scope_id UUID,
  period_label TEXT NOT NULL,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rank INTEGER NOT NULL,
  total_points INTEGER NOT NULL DEFAULT 0,
  avg_exam_percentage NUMERIC(6, 2) NOT NULL DEFAULT 0,
  accepted_coding_count INTEGER NOT NULL DEFAULT 0,
  snapshot_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_leaderboard_snapshots_lookup ON public.leaderboard_snapshots(scope, scope_id, period_label, rank);

-- Badges & achievements
CREATE TABLE public.achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  icon_name TEXT NOT NULL DEFAULT 'award',
  badge_color TEXT NOT NULL DEFAULT '#6D28D9',
  criteria_type TEXT NOT NULL,
  criteria_value INTEGER NOT NULL DEFAULT 1,
  points_bonus INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.achievements (slug, title, description, icon_name, badge_color, criteria_type, criteria_value, points_bonus) VALUES
  ('first-exam-completed', 'First Exam Completed', 'Successfully completed your very first online examination.', 'clipboard-check', '#6D28D9', 'exams_completed', 1, 15),
  ('perfect-exam-score', '100% Exam Score', 'Scored a perfect 100% on an examination.', 'trophy', '#F59E0B', 'perfect_score', 1, 50),
  ('streak-7-days', '7-Day Learning Streak', 'Learned consistently for 7 consecutive days.', 'flame', '#EF4444', 'streak_days', 7, 25),
  ('streak-30-days', '30-Day Learning Streak', 'Maintained an extraordinary 30-day learning streak.', 'flame', '#DC2626', 'streak_days', 30, 100),
  ('first-coding-solved', 'First Coding Challenge Solved', 'Earned an Accepted verdict on your first coding challenge.', 'code-2', '#10B981', 'coding_solved', 1, 20),
  ('coding-50-solved', '50 Coding Problems Solved', 'Solved 50 coding problems with Accepted verdicts.', 'terminal', '#059669', 'coding_solved', 50, 150),
  ('module-master', 'Module Master', 'Completed all required lessons in a module.', 'book-open-check', '#2563EB', 'modules_completed', 1, 30),
  ('assignment-champion', 'Assignment Champion', 'Had 5 assignments approved by instructors.', 'file-check-2', '#7C3AED', 'assignments_approved', 5, 40),
  ('top-10-student', 'Top 10 Student', 'Ranked among the top 10 learners on the global leaderboard.', 'crown', '#D97706', 'top_rank', 10, 50),
  ('consistent-learner', 'Consistent Learner', 'Completed 10 practice sessions.', 'sparkles', '#4F46E5', 'practice_completed', 10, 25)
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE public.student_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  achievement_id UUID NOT NULL REFERENCES public.achievements(id) ON DELETE CASCADE,
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, achievement_id)
);

CREATE TABLE public.student_streaks (
  student_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  current_streak INTEGER NOT NULL DEFAULT 0,
  longest_streak INTEGER NOT NULL DEFAULT 0,
  last_activity_date DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Live meetings & verified attendance
CREATE TABLE public.meetings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id UUID REFERENCES public.courses(id) ON DELETE SET NULL,
  batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
  host_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  scheduled_start TIMESTAMPTZ NOT NULL,
  scheduled_end TIMESTAMPTZ NOT NULL,
  meeting_url TEXT NOT NULL,
  materials_url TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'live', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (scheduled_end > scheduled_start)
);

CREATE INDEX idx_meetings_start ON public.meetings(scheduled_start);
CREATE INDEX idx_meetings_course ON public.meetings(course_id);

CREATE TRIGGER trg_meetings_updated_at
  BEFORE UPDATE ON public.meetings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.meeting_attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id UUID NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'absent' CHECK (status IN ('present', 'late', 'excused', 'absent')),
  verification_method TEXT NOT NULL DEFAULT 'host_marked' CHECK (verification_method IN ('host_marked', 'check_in_code', 'provider_webhook')),
  marked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes TEXT,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (meeting_id, student_id)
);

-- Notifications (Realtime enabled)
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  action_url TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);

CREATE TABLE public.notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  exam_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  assignment_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  meeting_reminders BOOLEAN NOT NULL DEFAULT TRUE,
  leaderboard_updates BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable Supabase Realtime on notifications
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;


-- >>>>>> BEGIN: 0006_functions_and_rls.sql <<<<<<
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


-- >>>>>> BEGIN: 0007_storage_buckets.sql <<<<<<
-- =============================================================================
-- 0007_storage_buckets.sql
-- Storage buckets, MIME/size restrictions, and RLS storage policies
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('profile-images', 'profile-images', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('course-thumbnails', 'course-thumbnails', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('learning-materials', 'learning-materials', FALSE, 52428800, ARRAY['application/pdf', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'image/jpeg', 'image/png', 'image/webp', 'text/plain', 'text/markdown']),
  ('assignment-files', 'assignment-files', FALSE, 26214400, ARRAY['application/pdf', 'application/zip', 'text/plain', 'image/jpeg', 'image/png', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('submission-files', 'submission-files', FALSE, 26214400, ARRAY['application/pdf', 'application/zip', 'text/plain', 'image/jpeg', 'image/png', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('certificates', 'certificates', FALSE, 10485760, ARRAY['application/pdf', 'image/png'])
ON CONFLICT (id) DO NOTHING;

-- Profile images: public read, user uploads into their own folder {uid}/...
CREATE POLICY "profile_images_public_read" ON storage.objects FOR SELECT
  USING (bucket_id = 'profile-images');
CREATE POLICY "profile_images_owner_write" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'profile-images' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "profile_images_owner_update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'profile-images' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Course thumbnails: public read, admin/instructor write
CREATE POLICY "course_thumbs_public_read" ON storage.objects FOR SELECT
  USING (bucket_id = 'course-thumbnails');
CREATE POLICY "course_thumbs_staff_write" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'course-thumbnails' AND (public.is_admin() OR public.has_role('instructor')))
  WITH CHECK (bucket_id = 'course-thumbnails' AND (public.is_admin() OR public.has_role('instructor')));

-- Learning materials: authenticated read (use signed URLs in app), staff write
CREATE POLICY "learning_materials_auth_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'learning-materials');
CREATE POLICY "learning_materials_staff_write" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'learning-materials' AND (public.is_admin() OR public.has_role('instructor')))
  WITH CHECK (bucket_id = 'learning-materials' AND (public.is_admin() OR public.has_role('instructor')));

-- Assignment reference files
CREATE POLICY "assignment_files_auth_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'assignment-files');
CREATE POLICY "assignment_files_staff_write" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'assignment-files' AND (public.is_admin() OR public.has_role('instructor')))
  WITH CHECK (bucket_id = 'assignment-files' AND (public.is_admin() OR public.has_role('instructor')));

-- Student submission files: owner folder {uid}/... + staff read
CREATE POLICY "submission_files_owner_or_staff_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'submission-files' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_staff()));
CREATE POLICY "submission_files_owner_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'submission-files' AND (storage.foldername(name))[1] = auth.uid()::text);

-- Certificates: owner folder {uid}/... + admin write
CREATE POLICY "certificates_owner_or_admin_read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'certificates' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin()));
CREATE POLICY "certificates_admin_write" ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'certificates' AND public.is_admin())
  WITH CHECK (bucket_id = 'certificates' AND public.is_admin());


-- >>>>>> BEGIN: 0008_rpc_grants.sql <<<<<<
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


-- >>>>>> BEGIN: 0009_admin_crud_upgrade.sql <<<<<<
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


-- >>>>>> BEGIN: seed.sql (Programs, Courses, Modules, Lessons, Sample Qs, Exam, Coding, Assignment) <<<<<<
-- =============================================================================
-- supabase/seed.sql  (DEVELOPMENT ONLY â€“ clearly labeled demo data)
-- Contains NO hardcoded user passwords. Run scripts/seed-demo-users.mjs
-- to create the 1 Super Admin, 2 Admins, 5 Instructors, 3 Mentors, and 30 Students.
-- =============================================================================

-- Default Organization
INSERT INTO public.organizations (id, name, slug)
VALUES ('11111111-1111-1111-1111-111111111111', 'KS-MA-JUNE-FIRST Academy', 'ks-ma-june-first')
ON CONFLICT (slug) DO NOTHING;

-- Three Main Learning Programs (dynamically loaded on the public landing page)
INSERT INTO public.programs (id, organization_id, slug, title, tier, tagline, description, duration_days, price_inr, highlights, is_published, sort_order)
VALUES
  (
    '22222222-2222-2222-2222-222222222201',
    '11111111-1111-1111-1111-111111111111',
    'foundation-level',
    'FOUNDATION LEVEL',
    'free',
    'Build strong fundamentals in aptitude, communication, Python, DSA, and AI.',
    'A structured 90-day free foundation track designed to take complete beginners to confident problem solvers.',
    90,
    0,
    '["Aptitude and Reasoning","Communication Skills","Python Fundamentals","Introduction to DSA","AI Fundamentals"]'::jsonb,
    TRUE,
    1
  ),
  (
    '22222222-2222-2222-2222-222222222202',
    '11111111-1111-1111-1111-111111111111',
    'intermediate-level',
    'INTERMEDIATE LEVEL',
    'premium',
    'Move from theory to real-world mini projects, databases, APIs, and Git.',
    'A hands-on 90-day engineering track focused on industry frameworks, database design, collaboration, and case studies.',
    90,
    14999,
    '["Hands-on Development","Real-World Mini Projects","Tools and Frameworks","Database and API Connectivity","Git and Collaboration","Industry Case Studies"]'::jsonb,
    TRUE,
    2
  ),
  (
    '22222222-2222-2222-2222-222222222203',
    '11111111-1111-1111-1111-111111111111',
    'advanced-level',
    'ADVANCED LEVEL',
    'premium',
    'Master system design, full-stack architecture, GenAI, cloud, and capstones.',
    'An intensive 90-day production track preparing learners for senior roles and entrepreneurial product launches.',
    90,
    29999,
    '["Advanced System Design","Full Stack Development","AI/ML and Generative AI","Microservices","Cloud and DevOps","Capstone Projects"]'::jsonb,
    TRUE,
    3
  )
ON CONFLICT (slug) DO NOTHING;

-- Courses mapped to programs
INSERT INTO public.courses (id, program_id, title, slug, description, duration_days, price_inr, enrollment_capacity, status)
VALUES
  ('33333333-3333-3333-3333-333333333301', '22222222-2222-2222-2222-222222222201', 'Foundation Core Track (90 Days)', 'foundation-core-track', 'Aptitude, communication, Python programming, DSA basics, and AI fundamentals.', 90, 0, 500, 'published'),
  ('33333333-3333-3333-3333-333333333302', '22222222-2222-2222-2222-222222222202', 'Applied Engineering & Projects', 'applied-engineering-projects', 'Full development workflows, APIs, SQL/Postgres, Git, and real case studies.', 90, 14999, 200, 'published'),
  ('33333333-3333-3333-3333-333333333303', '22222222-2222-2222-2222-222222222203', 'System Design, Full Stack & GenAI', 'system-design-fullstack-genai', 'Distributed systems, microservices, DevOps, AI/ML, and capstone deployment.', 90, 29999, 120, 'published')
ON CONFLICT (slug) DO NOTHING;

-- Modules for Foundation Core Track
INSERT INTO public.modules (id, course_id, title, description, learning_objectives, duration_hours, sort_order, status)
VALUES
  ('44444444-4444-4444-4444-444444444401', '33333333-3333-3333-3333-333333333301', 'Aptitude and Reasoning', 'Master quantitative aptitude, logical puzzles, and analytical reasoning.', '["Solve ratio & percentage problems","Crack seating & syllogism puzzles","Improve test speed"]'::jsonb, 20, 1, 'published'),
  ('44444444-4444-4444-4444-444444444402', '33333333-3333-3333-3333-333333333301', 'Communication Skills', 'Structured verbal, written, and technical presentation skills.', '["Write crisp technical emails","Present project demos clearly","Ace behavioral interviews"]'::jsonb, 15, 2, 'published'),
  ('44444444-4444-4444-4444-444444444403', '33333333-3333-3333-3333-333333333301', 'Python Fundamentals', 'Variables, control flow, nested conditionals, loops, functions, and OOP.', '["Write clean Python scripts","Debug nested if-else logic","Build CLI mini-apps"]'::jsonb, 30, 3, 'published'),
  ('44444444-4444-4444-4444-444444444404', '33333333-3333-3333-3333-333333333301', 'Introduction to DSA', 'Arrays, strings, hashing, recursion, and time complexity.', '["Analyze Big-O complexity","Solve array/string challenges","Understand recursion"]'::jsonb, 28, 4, 'published'),
  ('44444444-4444-4444-4444-444444444405', '33333333-3333-3333-3333-333333333301', 'AI Fundamentals', 'Core concepts of machine learning, LLMs, prompting, and AI ethics.', '["Explain supervised vs unsupervised ML","Write effective prompts","Evaluate AI outputs responsibly"]'::jsonb, 18, 5, 'published')
ON CONFLICT (id) DO NOTHING;

-- Sample Lessons for Python Fundamentals
INSERT INTO public.lessons (id, module_id, title, description, lesson_type, content_markdown, duration_minutes, is_required, sort_order, status)
VALUES
  ('55555555-5555-5555-5555-555555555501', '44444444-4444-4444-4444-444444444403', 'Python Setup & First Script', 'Installing Python 3, variables, data types, and I/O.', 'article', '# Welcome to Python\n\nLearn how to store values in variables, inspect types with `type()`, and format output using f-strings.', 25, TRUE, 1, 'published'),
  ('55555555-5555-5555-5555-555555555502', '44444444-4444-4444-4444-444444444403', 'Nested If-Else & Branching Logic', 'Avoiding common pitfalls in compound conditional logic.', 'video', 'Watch the walkthrough and practice 5 branching exercises.', 35, TRUE, 2, 'published'),
  ('55555555-5555-5555-5555-555555555503', '44444444-4444-4444-4444-444444444403', 'Loops, Lists & Comprehensions', 'For/while loops, slicing, and expressive list comprehensions.', 'article', '# Iteration in Python\n\nPractice iterating with `enumerate()`, `zip()`, and list comprehensions for clean, readable code.', 40, TRUE, 3, 'published')
ON CONFLICT (id) DO NOTHING;

-- Sample Batch
INSERT INTO public.batches (id, course_id, name, code, start_date, end_date, capacity, status)
VALUES ('66666666-6666-6666-6666-666666666601', '33333333-3333-3333-3333-333333333301', 'June First Cohort 2026', 'KS-MA-JUN26-A', CURRENT_DATE - INTERVAL '14 days', CURRENT_DATE + INTERVAL '76 days', 100, 'active')
ON CONFLICT (code) DO NOTHING;

-- Question Bank Categories & Sample Questions
INSERT INTO public.question_bank_categories (id, name, slug, description)
VALUES
  ('77777777-7777-7777-7777-777777777701', 'Python Programming', 'python-programming', 'Core Python syntax, control flow, and data structures'),
  ('77777777-7777-7777-7777-777777777702', 'Logical Reasoning', 'logical-reasoning', 'Analytical and deductive reasoning problems'),
  ('77777777-7777-7777-7777-777777777703', 'Data Structures', 'data-structures', 'Arrays, strings, hashing, and complexity')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.questions (id, category_id, module_id, subject, topic, question_type, prompt, code_snippet, difficulty, default_marks, default_negative_marks, explanation, is_active)
VALUES
  ('88888888-8888-8888-8888-888888888801', '77777777-7777-7777-7777-777777777701', '44444444-4444-4444-4444-444444444403', 'Python', 'Nested If-Else', 'code_output', 'What will be printed by the following Python snippet?', E'x = 12\nif x > 10:\n    if x % 3 == 0:\n        print("A")\n    else:\n        print("B")\nelse:\n    print("C")', 'easy', 2, 0.5, 'x is 12 (> 10) and 12 % 3 == 0, so it prints A.', TRUE),
  ('88888888-8888-8888-8888-888888888802', '77777777-7777-7777-7777-777777777703', '44444444-4444-4444-4444-444444444404', 'DSA', 'Arrays Basics', 'single_mcq', 'What is the average time complexity of accessing an element by index in an array?', NULL, 'easy', 2, 0.5, 'Arrays support constant-time O(1) random access via contiguous memory addressing.', TRUE),
  ('88888888-8888-8888-8888-888888888803', '77777777-7777-7777-7777-777777777702', '44444444-4444-4444-4444-444444444401', 'Aptitude', 'Logical Reasoning', 'true_false', 'If all A are B, and all B are C, then it logically follows that all A are C.', NULL, 'easy', 1, 0, 'Transitivity of universal affirmative statements guarantees all A are C.', TRUE),
  ('88888888-8888-8888-8888-888888888804', '77777777-7777-7777-7777-777777777701', '44444444-4444-4444-4444-444444444403', 'Python', 'Python Fundamentals', 'multi_mcq', 'Which of the following data types are IMMUTABLE in Python? (Select all that apply)', NULL, 'medium', 4, 1, 'tuple and str are immutable; list and dict are mutable.', TRUE),
  ('88888888-8888-8888-8888-888888888805', '77777777-7777-7777-7777-777777777701', '44444444-4444-4444-4444-444444444403', 'Python', 'Python Fundamentals', 'short_answer', 'Explain in 2â€“3 sentences the difference between a Python list and a tuple, and when you would prefer a tuple.', NULL, 'medium', 5, 0, 'Lists are mutable sequences suited for dynamic data; tuples are immutable, hashable (when elements are hashable), and ideal for fixed records or dict keys.', TRUE)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.question_options (id, question_id, option_text, is_correct, sort_order) VALUES
  ('88888888-0001-0000-0000-000000000001', '88888888-8888-8888-8888-888888888801', 'A', TRUE, 1),
  ('88888888-0001-0000-0000-000000000002', '88888888-8888-8888-8888-888888888801', 'B', FALSE, 2),
  ('88888888-0001-0000-0000-000000000003', '88888888-8888-8888-8888-888888888801', 'C', FALSE, 3),
  ('88888888-0001-0000-0000-000000000004', '88888888-8888-8888-8888-888888888801', 'Error', FALSE, 4),
  ('88888888-0002-0000-0000-000000000001', '88888888-8888-8888-8888-888888888802', 'O(1)', TRUE, 1),
  ('88888888-0002-0000-0000-000000000002', '88888888-8888-8888-8888-888888888802', 'O(log n)', FALSE, 2),
  ('88888888-0002-0000-0000-000000000003', '88888888-8888-8888-8888-888888888802', 'O(n)', FALSE, 3),
  ('88888888-0002-0000-0000-000000000004', '88888888-8888-8888-8888-888888888802', 'O(n log n)', FALSE, 4),
  ('88888888-0003-0000-0000-000000000001', '88888888-8888-8888-8888-888888888803', 'True', TRUE, 1),
  ('88888888-0003-0000-0000-000000000002', '88888888-8888-8888-8888-888888888803', 'False', FALSE, 2),
  ('88888888-0004-0000-0000-000000000001', '88888888-8888-8888-8888-888888888804', 'tuple', TRUE, 1),
  ('88888888-0004-0000-0000-000000000002', '88888888-8888-8888-8888-888888888804', 'str', TRUE, 2),
  ('88888888-0004-0000-0000-000000000003', '88888888-8888-8888-8888-888888888804', 'list', FALSE, 3),
  ('88888888-0004-0000-0000-000000000004', '88888888-8888-8888-8888-888888888804', 'dict', FALSE, 4)
ON CONFLICT (id) DO NOTHING;

-- Sample Published Exam
INSERT INTO public.exams (id, course_id, module_id, batch_id, title, description, instructions, exam_type, total_marks, passing_marks, duration_minutes, randomize_questions, randomize_options, negative_marking_enabled, max_attempts, show_results_immediately, status)
VALUES (
  '99999999-9999-9999-9999-999999999901',
  '33333333-3333-3333-3333-333333333301',
  '44444444-4444-4444-4444-444444444403',
  '66666666-6666-6666-6666-666666666601',
  'Weekly Assessment â€“ Python & Reasoning Basics',
  'Timed diagnostic covering nested conditionals, arrays, and logical reasoning.',
  'Read each question carefully. Answers autosave automatically. Do not refresh unnecessarily; your timer runs on the server.',
  'weekly_test',
  9,
  5,
  20,
  TRUE,
  TRUE,
  TRUE,
  2,
  TRUE,
  'published'
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.exam_questions (exam_id, question_id, marks, negative_marks, sort_order) VALUES
  ('99999999-9999-9999-9999-999999999901', '88888888-8888-8888-8888-888888888801', 2, 0.5, 1),
  ('99999999-9999-9999-9999-999999999901', '88888888-8888-8888-8888-888888888802', 2, 0.5, 2),
  ('99999999-9999-9999-9999-999999999901', '88888888-8888-8888-8888-888888888803', 1, 0, 3),
  ('99999999-9999-9999-9999-999999999901', '88888888-8888-8888-8888-888888888804', 4, 1, 4)
ON CONFLICT (exam_id, question_id) DO NOTHING;

-- Sample Coding Problem with Public + Hidden Test Cases
INSERT INTO public.coding_problems (id, course_id, module_id, title, slug, description, input_format, output_format, constraints, sample_input, sample_output, explanation, difficulty, total_marks, tags, starter_code, is_published)
VALUES (
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01',
  '33333333-3333-3333-3333-333333333301',
  '44444444-4444-4444-4444-444444444404',
  'Sum of Even Numbers in Array',
  'sum-of-even-numbers',
  'Given an integer N followed by N space-separated integers, output the sum of all even integers.',
  'First line: integer N. Second line: N space-separated integers.',
  'A single integer representing the sum of even values.',
  '1 <= N <= 10^5, -10^6 <= A[i] <= 10^6',
  E'5\n1 2 3 4 5',
  '6',
  'The even numbers are 2 and 4; their sum is 6.',
  'easy',
  25,
  ARRAY['arrays', 'loops', 'python'],
  '{
    "python": "n = int(input().strip())\narr = list(map(int, input().split()))\n# Write your solution\n",
    "javascript": "const fs = require(\"fs\");\nconst tokens = fs.readFileSync(0, \"utf8\").trim().split(/\\s+/).map(Number);\n// Write your solution\n",
    "cpp": "#include <iostream>\nusing namespace std;\nint main() {\n  // Write your solution\n  return 0;\n}\n",
    "c": "#include <stdio.h>\nint main() {\n  // Write your solution\n  return 0;\n}\n",
    "java": "import java.util.*;\npublic class Main {\n  public static void main(String[] args) {\n    // Write your solution\n  }\n}\n"
  }'::jsonb,
  TRUE
) ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.coding_test_cases (id, problem_id, input_data, expected_output, is_hidden, weight, sort_order) VALUES
  ('bbbbbbbb-0001-0000-0000-000000000001', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', E'5\n1 2 3 4 5\n', '6', FALSE, 1, 1),
  ('bbbbbbbb-0001-0000-0000-000000000002', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', E'4\n1 3 5 7\n', '0', TRUE, 2, 2),
  ('bbbbbbbb-0001-0000-0000-000000000003', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01', E'6\n-4 2 0 10 -1 3\n', '8', TRUE, 2, 3)
ON CONFLICT (id) DO NOTHING;

-- Sample Assignment
INSERT INTO public.assignments (id, course_id, module_id, batch_id, title, instructions, due_date, max_marks, allow_text, allow_file, allow_coding, status)
VALUES (
  'cccccccc-cccc-cccc-cccc-cccccccccc01',
  '33333333-3333-3333-3333-333333333301',
  '44444444-4444-4444-4444-444444444403',
  '66666666-6666-6666-6666-666666666601',
  'Python Mini-Project: Student Grade Calculator',
  'Build a command-line grade calculator in Python that accepts marks for 5 subjects, validates inputs (0â€“100), handles edge cases using nested conditionals, and prints total, percentage, and letter grade. Submit either your code or a PDF report.',
  NOW() + INTERVAL '7 days',
  50,
  TRUE,
  TRUE,
  TRUE,
  'published'
) ON CONFLICT (id) DO NOTHING;

-- Sample Practice Set
INSERT INTO public.practice_sets (id, title, slug, category, description, difficulty, is_daily_challenge, challenge_date, time_limit_minutes, question_ids, is_published)
VALUES (
  'dddddddd-dddd-dddd-dddd-dddddddddd01',
  'Daily Warmup: Python & Logic Sprint',
  'daily-python-logic-sprint',
  'Python',
  'A quick 10-minute practice set to keep your streak alive.',
  'easy',
  TRUE,
  CURRENT_DATE,
  10,
  ARRAY[
    '88888888-8888-8888-8888-888888888801'::uuid,
    '88888888-8888-8888-8888-888888888802'::uuid,
    '88888888-8888-8888-8888-888888888803'::uuid
  ],
  TRUE
) ON CONFLICT (slug) DO NOTHING;


-- >>>>>> BEGIN: 0010_table_grants.sql <<<<<<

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

