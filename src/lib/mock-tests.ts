import { z } from "zod";

export const MOCK_DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type MockDifficulty = (typeof MOCK_DIFFICULTIES)[number];

export const MOCK_STATUSES = ["draft", "published", "archived"] as const;
export type MockStatus = (typeof MOCK_STATUSES)[number];

export const MOCK_QUESTION_TYPES = [
  "single_mcq",
  "multi_mcq",
  "true_false",
  "fill_blank",
  "one_word",
  "short_answer",
  "long_answer",
  "code_output",
  "find_error",
  "coding",
  "sql",
] as const;

export const QUESTION_TYPE_LABELS: Record<string, string> = {
  single_mcq: "Single Choice MCQ",
  multi_mcq: "Multiple Choice MCQ",
  true_false: "True / False",
  fill_blank: "Fill in the Blanks",
  one_word: "One Word",
  short_answer: "Short Answer",
  long_answer: "Long Answer",
  match_following: "Match Following",
  code_output: "Output Prediction",
  find_error: "Find the Error",
  coding: "Coding Problem",
  sql: "SQL Query",
};

export interface MockTestCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface MockTestCompany {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logo_url: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface MockTestSection {
  id: string;
  mock_test_id: string;
  title: string;
  instructions: string | null;
  sort_order: number;
}

export interface MockTest {
  id: string;
  title: string;
  description: string | null;
  category_id: string | null;
  company_id?: string | null;
  company_name: string | null;
  difficulty: MockDifficulty;
  duration_minutes: number;
  total_marks: number;
  passing_percentage: number;
  negative_marking_enabled: boolean;
  default_negative_marks: number;
  instructions: string | null;
  max_attempts: number;
  start_date: string | null;
  end_date: string | null;
  status: MockStatus;
  is_enabled: boolean;
  password_protected?: boolean;
  fullscreen_enabled?: boolean;
  fullscreen_mandatory?: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  mock_test_categories?: { id: string; name: string; slug: string } | null;
  question_count?: number;
  coding_count?: number;
  attempt_count?: number;
}

export const MOCK_TEST_SAFE_SELECT =
  "id, title, description, category_id, company_id, company_name, difficulty, duration_minutes, total_marks, passing_percentage, negative_marking_enabled, default_negative_marks, instructions, max_attempts, start_date, end_date, status, is_enabled, password_protected, fullscreen_enabled, fullscreen_mandatory, deleted_at, created_at, updated_at, mock_test_categories(id, name, slug)";

export interface SafeMockQuestion {
  mock_test_question_id: string;
  section_id: string | null;
  section_title: string | null;
  question_id: string | null;
  coding_problem_id: string | null;
  marks: number;
  negative_marks: number;
  sort_order: number;
  kind: "question" | "coding";
  question_type: string;
  subject: string | null;
  topic: string | null;
  difficulty: string;
  prompt: string;
  code_snippet: string | null;
  options: Array<{ id: string; option_text: string; sort_order: number }>;
  // Coding problem public fields (NEVER includes hidden test cases!)
  coding_problem?: {
    id: string;
    title: string;
    description: string;
    input_format: string | null;
    output_format: string | null;
    constraints: string | null;
    sample_input: string | null;
    sample_output: string | null;
    explanation: string | null;
    difficulty: string;
    time_limit_seconds: number;
    memory_limit_kb: number;
    supported_languages: string[];
    starter_code: Record<string, string>;
    total_marks: number;
  } | null;
}

export const mockTestSchema = z.object({
  title: z.string().trim().min(2, "Test title is required").max(180),
  description: z.string().trim().max(3000).optional().nullable().or(z.literal("")),
  category_id: z.string().uuid().optional().nullable().or(z.literal("")),
  company_id: z.string().uuid().optional().nullable().or(z.literal("")),
  company_name: z.string().trim().max(120).optional().nullable().or(z.literal("")),
  difficulty: z.enum(MOCK_DIFFICULTIES).default("medium"),
  duration_minutes: z.coerce.number().int().min(1).max(360).default(60),
  passing_percentage: z.coerce.number().min(0).max(100).default(40),
  negative_marking_enabled: z.boolean().default(false),
  default_negative_marks: z.coerce.number().min(0).max(50).default(0),
  instructions: z.string().trim().max(5000).optional().nullable().or(z.literal("")),
  max_attempts: z.coerce.number().int().min(1).max(100).default(3),
  start_date: z.string().trim().optional().nullable().or(z.literal("")),
  end_date: z.string().trim().optional().nullable().or(z.literal("")),
  status: z.enum(MOCK_STATUSES).default("draft"),
  is_enabled: z.boolean().default(true),
  password_protected: z.boolean().default(false),
  access_password: z.string().max(120).optional().nullable().or(z.literal("")),
  fullscreen_enabled: z.boolean().default(false),
  fullscreen_mandatory: z.boolean().default(false),
});

export const companySchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional().nullable().or(z.literal("")),
  logo_url: z.string().trim().max(500).optional().nullable().or(z.literal("")),
  sort_order: z.coerce.number().int().min(0).max(999).default(0),
  is_active: z.boolean().default(true),
});

export const sectionSchema = z.object({
  title: z.string().trim().min(2).max(140),
  instructions: z.string().trim().max(2000).optional().nullable().or(z.literal("")),
  sort_order: z.coerce.number().int().min(0).max(999).default(0),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional().nullable().or(z.literal("")),
  sort_order: z.coerce.number().int().min(0).max(999).default(0),
  is_active: z.boolean().default(true),
});

export const mockQuestionCreateSchema = z.object({
  subject: z.string().trim().max(100).optional().nullable().or(z.literal("")),
  topic: z.string().trim().max(120).optional().nullable().or(z.literal("")),
  question_type: z.enum(MOCK_QUESTION_TYPES).default("single_mcq"),
  prompt: z.string().trim().min(3, "Question statement is required").max(8000),
  code_snippet: z.string().max(10000).optional().nullable().or(z.literal("")),
  difficulty: z.enum(MOCK_DIFFICULTIES).default("medium"),
  default_marks: z.coerce.number().positive().max(100).default(1),
  default_negative_marks: z.coerce.number().min(0).max(50).default(0),
  correct_answer_text: z.string().max(2000).optional().nullable().or(z.literal("")),
  explanation: z.string().max(4000).optional().nullable().or(z.literal("")),
  is_active: z.boolean().default(true),
  options: z
    .array(
      z.object({
        option_text: z.string().trim().min(1).max(1000),
        is_correct: z.boolean().default(false),
      }),
    )
    .default([]),
});

export function toIsoOrNull(val?: string | null): string | null {
  if (!val || !val.trim()) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
