import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, "Full name is required").max(100),
    email: z.string().trim().email("Enter a valid email address"),
    phone: z.string().trim().max(20).optional().or(z.literal("")),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .regex(/[A-Z]/, "Include at least one uppercase letter")
      .regex(/[0-9]/, "Include at least one number"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
});

export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .regex(/[A-Z]/, "Include at least one uppercase letter")
      .regex(/[0-9]/, "Include at least one number"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const courseSchema = z.object({
  programId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(140),
  slug: z.string().trim().min(2).max(140),
  description: z.string().trim().max(2000).optional(),
  durationDays: z.coerce.number().int().min(1).max(730),
  priceInr: z.coerce.number().min(0).max(500000),
  enrollmentCapacity: z.coerce.number().int().min(1).optional().nullable(),
  status: z.enum(["draft", "published", "archived"]),
});

export const moduleSchema = z.object({
  courseId: z.string().uuid(),
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().max(2000).optional(),
  learningObjectives: z.array(z.string().trim().min(1)).default([]),
  durationHours: z.coerce.number().min(0).max(500).optional().nullable(),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
  status: z.enum(["draft", "published", "archived"]),
});

export const lessonSchema = z.object({
  moduleId: z.string().uuid(),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).optional(),
  lessonType: z.enum(["video", "document", "article", "external"]),
  contentMarkdown: z.string().max(50000).optional(),
  videoUrl: z.string().url().optional().or(z.literal("")),
  externalUrl: z.string().url().optional().or(z.literal("")),
  durationMinutes: z.coerce.number().int().min(0).max(600).optional().nullable(),
  isRequired: z.boolean().default(true),
  status: z.enum(["draft", "published", "archived"]),
});

export const questionSchema = z.object({
  questionType: z.enum([
    "single_mcq",
    "multi_mcq",
    "true_false",
    "fill_blank",
    "one_word",
    "short_answer",
    "long_answer",
    "match_following",
    "code_output",
    "find_error",
    "coding",
    "sql",
  ]),
  prompt: z.string().trim().min(5, "Question prompt is required"),
  codeSnippet: z.string().optional(),
  difficulty: z.enum(["easy", "medium", "hard"]),
  defaultMarks: z.coerce.number().min(0.25).max(100),
  defaultNegativeMarks: z.coerce.number().min(0).max(50).default(0),
  explanation: z.string().optional(),
  correctAnswerText: z.string().optional(),
  moduleId: z.string().uuid().optional().nullable(),
  subject: z.string().trim().max(80).optional(),
  topic: z.string().trim().max(80).optional(),
  options: z
    .array(
      z.object({
        optionText: z.string().trim().min(1),
        isCorrect: z.boolean().default(false),
        matchGroup: z.string().optional(),
      }),
    )
    .optional(),
});

export const examSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(2000).optional(),
  instructions: z.string().trim().max(5000).optional(),
  examType: z.enum([
    "daily_test",
    "weekly_test",
    "module_test",
    "practice_test",
    "mock_test",
    "final_exam",
    "coding_assessment",
    "aptitude_test",
    "communication_assessment",
  ]),
  courseId: z.string().uuid(),
  moduleId: z.string().uuid().optional().nullable(),
  batchId: z.string().uuid().optional().nullable(),
  totalMarks: z.coerce.number().min(1).max(1000),
  passingMarks: z.coerce.number().min(0).max(1000),
  durationMinutes: z.coerce.number().int().min(1).max(480),
  startTime: z.string().optional().nullable(),
  endTime: z.string().optional().nullable(),
  randomizeQuestions: z.boolean().default(true),
  randomizeOptions: z.boolean().default(true),
  negativeMarkingEnabled: z.boolean().default(false),
  maxAttempts: z.coerce.number().int().min(1).max(20).default(1),
  showResultsImmediately: z.boolean().default(true),
  allowQuestionNavigation: z.boolean().default(true),
  allowAnswerReview: z.boolean().default(true),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
});

export const codeRunSchema = z.object({
  problemId: z.string().uuid(),
  language: z.enum(["python", "java", "c", "cpp", "javascript"]),
  sourceCode: z.string().min(1, "Code cannot be empty").max(50000, "Code size exceeds limit"),
  customInput: z.string().max(10000).optional(),
  mode: z.enum(["run", "submit"]),
  examAttemptId: z.string().uuid().optional().nullable(),
});

export const assignmentSchema = z.object({
  courseId: z.string().uuid(),
  moduleId: z.string().uuid().optional().nullable(),
  batchId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(3).max(160),
  instructions: z.string().trim().min(10).max(10000),
  dueDate: z.string().min(1, "Deadline is required"),
  maxMarks: z.coerce.number().min(1).max(500),
  allowText: z.boolean().default(true),
  allowFile: z.boolean().default(true),
  allowCoding: z.boolean().default(false),
  allowResubmission: z.boolean().default(true),
  allowLate: z.boolean().default(false),
  status: z.enum(["draft", "published", "archived"]).default("published"),
});

export const meetingSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(2000).optional(),
  courseId: z.string().uuid().optional().nullable(),
  batchId: z.string().uuid().optional().nullable(),
  scheduledStart: z.string().min(1),
  scheduledEnd: z.string().min(1),
  meetingUrl: z.string().url("Enter a valid meeting URL"),
});

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(20).optional().or(z.literal("")),
  bio: z.string().trim().max(600).optional().or(z.literal("")),
  learningGoals: z.string().trim().max(1000).optional().or(z.literal("")),
});
