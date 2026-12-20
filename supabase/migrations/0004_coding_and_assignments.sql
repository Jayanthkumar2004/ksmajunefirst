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
