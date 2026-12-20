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
