import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AdminExamsManager } from "@/components/exams/admin-exams-manager";
import type { Course, ExamType } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function AdminExamsPage() {
  await requireRole(["super_admin", "admin", "instructor"]);
  const supabase = createSupabaseServerClient();

  const [coursesRes, questionsRes, examsRes] = await Promise.all([
    supabase.from("courses").select("id, title").order("title"),
    supabase
      .from("questions")
      .select("id, prompt, question_type, default_marks, default_negative_marks, difficulty")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("exams")
      .select("id, title, exam_type, total_marks, passing_marks, duration_minutes, max_attempts, status, course_id")
      .order("created_at", { ascending: false }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Examinations & Tests</h2>
        <p className="text-sm text-muted-foreground">
          Configure timed exams with randomization, negative marking, attempt limits, and automated objective evaluation.
        </p>
      </div>
      <AdminExamsManager
        courses={(coursesRes.data ?? []) as Course[]}
        questions={
          (questionsRes.data ?? []) as Array<{
            id: string;
            prompt: string;
            question_type: string;
            default_marks: number;
            default_negative_marks: number;
            difficulty: string;
          }>
        }
        initialExams={
          (examsRes.data ?? []) as Array<{
            id: string;
            title: string;
            exam_type: ExamType;
            total_marks: number;
            passing_marks: number;
            duration_minutes: number;
            max_attempts: number;
            status: string;
            course_id: string;
          }>
        }
      />
    </div>
  );
}
