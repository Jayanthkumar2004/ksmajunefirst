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
