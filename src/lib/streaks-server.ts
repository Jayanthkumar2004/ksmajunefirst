import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { computeDailyStreaks } from "@/lib/streaks";

/**
 * Recompute a student's accurate IST daily streak from all completed learning activities
 * and persist it into `public.student_streaks` so every RPC/dashboard stays synchronized.
 */
export async function syncStudentStreakInDb(
  admin: SupabaseClient,
  studentId: string,
): Promise<void> {
  try {
    const [examRes, practiceRes, codingRes, sqlRes, assignRes, lessonRes] = await Promise.all([
      admin.from("exam_attempts").select("started_at, submitted_at").eq("student_id", studentId).limit(300),
      admin.from("practice_attempts").select("started_at, completed_at").eq("student_id", studentId).limit(300),
      admin.from("coding_submissions").select("submitted_at").eq("student_id", studentId).limit(300),
      admin.from("sql_submissions").select("submitted_at").eq("student_id", studentId).limit(300),
      admin.from("assignment_submissions").select("submitted_at").eq("student_id", studentId).limit(300),
      admin
        .from("lesson_progress")
        .select("completed_at")
        .eq("student_id", studentId)
        .eq("is_completed", true)
        .limit(300),
    ]);

    const timestamps: Array<string | null | undefined> = [];
    for (const r of (examRes.data ?? []) as Array<{ started_at: string; submitted_at: string | null }>) {
      timestamps.push(r.submitted_at ?? r.started_at);
    }
    for (const r of (practiceRes.data ?? []) as Array<{ started_at: string; completed_at: string | null }>) {
      timestamps.push(r.completed_at ?? r.started_at);
    }
    for (const r of (codingRes.data ?? []) as Array<{ submitted_at: string }>) {
      timestamps.push(r.submitted_at);
    }
    for (const r of (sqlRes.data ?? []) as Array<{ submitted_at: string }>) {
      timestamps.push(r.submitted_at);
    }
    for (const r of (assignRes.data ?? []) as Array<{ submitted_at: string }>) {
      timestamps.push(r.submitted_at);
    }
    for (const r of (lessonRes.data ?? []) as Array<{ completed_at: string | null }>) {
      if (r.completed_at) timestamps.push(r.completed_at);
    }

    const summary = computeDailyStreaks(timestamps);
    await admin.from("student_streaks").upsert(
      {
        student_id: studentId,
        current_streak: summary.currentStreak,
        longest_streak: summary.longestStreak,
        last_activity_date: summary.lastActivityDate,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "student_id" },
    );
  } catch (err) {
    console.error("Streak sync failed:", err);
  }
}
