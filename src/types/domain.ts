export type UserRole = "super_admin" | "admin" | "instructor" | "mentor" | "student";

export type ContentStatus = "draft" | "published" | "archived";

export type QuestionType =
  | "single_mcq"
  | "multi_mcq"
  | "true_false"
  | "fill_blank"
  | "one_word"
  | "short_answer"
  | "long_answer"
  | "match_following"
  | "code_output"
  | "find_error"
  | "coding"
  | "sql";

export type DifficultyLevel = "easy" | "medium" | "hard";

export type ExamType =
  | "daily_test"
  | "weekly_test"
  | "module_test"
  | "practice_test"
  | "mock_test"
  | "final_exam"
  | "coding_assessment"
  | "aptitude_test"
  | "communication_assessment";

export type ExamAttemptStatus = "in_progress" | "submitted" | "auto_submitted" | "graded";

export type ResponsePaletteStatus =
  | "not_visited"
  | "answered"
  | "not_answered"
  | "marked_review"
  | "answered_marked_review";

export type CodingLanguage = "python" | "java" | "c" | "cpp" | "javascript";

export type ExecutionVerdict =
  | "pending"
  | "processing"
  | "accepted"
  | "wrong_answer"
  | "compilation_error"
  | "runtime_error"
  | "time_limit_exceeded"
  | "memory_limit_exceeded"
  | "provider_unconfigured"
  | "internal_error";

export type AssignmentSubmissionType = "text" | "file" | "coding";

export type AssignmentGradeStatus = "pending" | "approved" | "returned" | "rejected";

export type NotificationType =
  | "course_published"
  | "lesson_uploaded"
  | "new_assignment"
  | "assignment_reminder"
  | "new_exam"
  | "exam_reminder"
  | "result_published"
  | "mentor_feedback"
  | "new_meeting"
  | "achievement_unlocked"
  | "leaderboard_update";

export type LeaderboardScope =
  | "global"
  | "course"
  | "batch"
  | "weekly"
  | "monthly"
  | "coding"
  | "aptitude"
  | "practice";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
  bio: string | null;
  learning_goals: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Program {
  id: string;
  slug: string;
  title: string;
  tier: "free" | "premium";
  tagline: string | null;
  description: string | null;
  duration_days: number;
  price_inr: number;
  highlights: string[];
  is_published: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Course {
  id: string;
  program_id: string | null;
  title: string;
  slug: string;
  description: string | null;
  thumbnail_url: string | null;
  duration_days: number;
  price_inr: number;
  enrollment_capacity: number | null;
  status: ContentStatus;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ModuleItem {
  id: string;
  course_id: string;
  title: string;
  description: string | null;
  learning_objectives: string[];
  start_date: string | null;
  end_date: string | null;
  duration_hours: number | null;
  sort_order: number;
  status: ContentStatus;
  created_at: string;
  updated_at: string;
}

export interface LessonItem {
  id: string;
  module_id: string;
  title: string;
  description: string | null;
  lesson_type: "video" | "document" | "article" | "external";
  content_markdown: string | null;
  video_url: string | null;
  external_url: string | null;
  duration_minutes: number | null;
  is_required: boolean;
  sort_order: number;
  status: ContentStatus;
  created_at: string;
  updated_at: string;
}

export interface AdminDashboardStats {
  total_students: number;
  active_students: number;
  inactive_students: number;
  suspended_students?: number;
  total_instructors: number;
  total_mentors: number;
  total_programs?: number;
  total_courses: number;
  total_modules: number;
  total_questions?: number;
  total_practice_tests?: number;
  total_assignments: number;
  total_exams: number;
  total_submissions: number;
  pending_grading?: number;
  upcoming_exams?: number;
  total_revenue?: number;
  avg_student_score: number;
  overall_completion_rate: number;
}

export interface StudentDashboardStats {
  enrolled_courses: number;
  completed_modules: number;
  pending_modules: number;
  overall_progress: number;
  total_assignments: number;
  completed_assignments: number;
  avg_exam_score: number;
  coding_problems_solved: number;
  current_streak: number;
  longest_streak: number;
  total_points: number;
  leaderboard_rank: number | null;
}

export interface LeaderboardEntry {
  rank: number;
  student_id: string;
  full_name: string;
  avatar_url: string | null;
  total_points: number;
  avg_exam_percentage: number;
  accepted_coding_count: number;
  completed_assignments: number;
  badge_count: number;
}

export interface SafeExamQuestion {
  exam_question_id: string;
  question_id: string;
  section_id: string | null;
  sort_order: number;
  marks: number;
  negative_marks: number;
  question_type: QuestionType;
  prompt: string;
  code_snippet: string | null;
  difficulty: DifficultyLevel;
  options: Array<{
    id: string;
    option_text: string;
    sort_order: number;
    match_group?: string | null;
  }>;
}
