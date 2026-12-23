import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isCodeExecutionConfigured } from "@/lib/env";
import { computeDailyStreaks, toIstDayKey } from "@/lib/streaks";
import { Badge } from "@/components/ui/badge";
import {
  AdminCodingManager,
  type AdminCodingPhaseRow,
  type AdminCodingProblemRow,
  type AdminStudentCodingProgressRow,
} from "@/components/forms/admin-coding-manager";

export const dynamic = "force-dynamic";

export default async function AdminCodingPage() {
  const session = await requireRole(["super_admin", "admin", "instructor"]);
  const isAdmin = session.roles.includes("super_admin") || session.roles.includes("admin");
  const isSuperAdmin = session.roles.includes("super_admin");
  const supabase = createSupabaseServerClient();

  // Fetch coding problems (gracefully handle pre-migration 0011 schema).
  let probRes = await supabase
    .from("coding_problems")
    .select(
      "id, title, slug, description, input_format, output_format, constraints, sample_input, sample_output, explanation, difficulty, total_marks, supported_languages, tags, is_published, is_enabled, phase_id, sort_order, deleted_at, time_limit_seconds, memory_limit_kb, starter_code, coding_test_cases(id, input_data, expected_output, is_hidden, weight, sort_order)",
    )
    .is("deleted_at", null)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  let migrationRequired = false;
  if (
    probRes.error &&
    /column .* (is_enabled|phase_id|sort_order|deleted_at)/i.test(probRes.error.message)
  ) {
    migrationRequired = true;
    probRes = (await supabase
      .from("coding_problems")
      .select(
        "id, title, slug, description, input_format, output_format, constraints, sample_input, sample_output, explanation, difficulty, total_marks, supported_languages, tags, is_published, time_limit_seconds, memory_limit_kb, starter_code, coding_test_cases(id, input_data, expected_output, is_hidden, weight, sort_order)",
      )
      .order("created_at", { ascending: false })) as typeof probRes;
  }

  const [
    phasesRes,
    studentRolesRes,
    allSubsRes,
    examActsRes,
    practiceActsRes,
    assignActsRes,
    lessonActsRes,
    storedStreaksRes,
  ] = await Promise.all([
    supabase
      .from("coding_phases")
      .select("id, name, slug, description, difficulty, sort_order, is_enabled, is_published, created_at")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase.from("user_roles").select("user_id").eq("role", "student"),
    supabase
      .from("coding_submissions")
      .select("student_id, problem_id, verdict, submitted_at")
      .order("submitted_at", { ascending: false })
      .limit(1000),
    supabase.from("exam_attempts").select("student_id, started_at, submitted_at").limit(1000),
    supabase.from("practice_attempts").select("student_id, started_at, completed_at").limit(1000),
    supabase.from("assignment_submissions").select("student_id, submitted_at").limit(1000),
    supabase.from("lesson_progress").select("student_id, updated_at, completed_at").limit(1000),
    supabase.from("student_streaks").select("student_id, current_streak, longest_streak, last_activity_date"),
  ]);

  if (phasesRes.error && (phasesRes.error.code === "PGRST205" || phasesRes.error.message.includes("coding_phases"))) {
    migrationRequired = true;
  }

  const problems = ((probRes.data ?? []) as unknown as AdminCodingProblemRow[]).map((p, idx) => ({
    ...p,
    phase_id: p.phase_id ?? null,
    sort_order: typeof p.sort_order === "number" ? p.sort_order : idx + 1,
    is_enabled: p.is_enabled !== false,
  }));

  const phases = (phasesRes.error ? [] : (phasesRes.data ?? [])) as AdminCodingPhaseRow[];
  const totalPublishedProblems = problems.filter((p) => p.is_published && p.is_enabled !== false).length;

  const studentIds = ((studentRolesRes.data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id);
  let studentProgress: AdminStudentCodingProgressRow[] = [];

  if (studentIds.length > 0) {
    const { data: profilesData } = await supabase
      .from("profiles")
      .select("id, full_name, email, avatar_url, status")
      .in("id", studentIds)
      .order("full_name", { ascending: true });

    const solvedByStudent = new Map<string, Set<string>>();
    const subCountByStudent = new Map<string, number>();
    const timestampsByStudent = new Map<string, Array<string | null | undefined>>();
    const activeDaysByStudent = new Map<string, Set<string>>();

    const addActivity = (uid: string, ts: string | null | undefined) => {
      if (!ts) return;
      const arr = timestampsByStudent.get(uid) ?? [];
      arr.push(ts);
      timestampsByStudent.set(uid, arr);
      const day = toIstDayKey(ts);
      if (day) {
        const dset = activeDaysByStudent.get(uid) ?? new Set<string>();
        dset.add(day);
        activeDaysByStudent.set(uid, dset);
      }
    };

    for (const s of (allSubsRes.data ?? []) as Array<{
      student_id: string;
      problem_id: string;
      verdict: string;
      submitted_at: string;
    }>) {
      subCountByStudent.set(s.student_id, (subCountByStudent.get(s.student_id) ?? 0) + 1);
      addActivity(s.student_id, s.submitted_at);
      if (s.verdict === "accepted") {
        const set = solvedByStudent.get(s.student_id) ?? new Set<string>();
        set.add(s.problem_id);
        solvedByStudent.set(s.student_id, set);
      }
    }
    for (const r of (examActsRes.data ?? []) as Array<{ student_id: string; started_at: string; submitted_at: string | null }>) {
      addActivity(r.student_id, r.submitted_at ?? r.started_at);
    }
    for (const r of (practiceActsRes.data ?? []) as Array<{ student_id: string; started_at: string; completed_at: string | null }>) {
      addActivity(r.student_id, r.completed_at ?? r.started_at);
    }
    for (const r of (assignActsRes.data ?? []) as Array<{ student_id: string; submitted_at: string }>) {
      addActivity(r.student_id, r.submitted_at);
    }
    for (const r of (lessonActsRes.data ?? []) as Array<{ student_id: string; updated_at: string; completed_at: string | null }>) {
      addActivity(r.student_id, r.completed_at ?? r.updated_at);
    }

    const storedStreakMap = new Map<string, { current_streak: number; longest_streak: number; last_activity_date: string | null }>();
    for (const st of (storedStreaksRes.data ?? []) as Array<{
      student_id: string;
      current_streak: number;
      longest_streak: number;
      last_activity_date: string | null;
    }>) {
      storedStreakMap.set(st.student_id, st);
    }

    studentProgress = ((profilesData ?? []) as Array<{
      id: string;
      full_name: string;
      email: string;
      avatar_url: string | null;
      status: string;
    }>).map((p) => {
      const solvedCount = solvedByStudent.get(p.id)?.size ?? 0;
      const unsolvedCount = Math.max(0, totalPublishedProblems - solvedCount);
      const completionPercent =
        totalPublishedProblems > 0 ? Math.round((solvedCount / totalPublishedProblems) * 100) : 0;
      const computed = computeDailyStreaks(timestampsByStudent.get(p.id) ?? []);
      const stored = storedStreakMap.get(p.id);
      return {
        student_id: p.id,
        full_name: p.full_name,
        email: p.email,
        avatar_url: p.avatar_url,
        status: p.status ?? "active",
        solved_count: solvedCount,
        unsolved_count: unsolvedCount,
        total_problems: totalPublishedProblems,
        completion_percent: completionPercent,
        submission_count: subCountByStudent.get(p.id) ?? 0,
        current_streak: stored ? Math.max(stored.current_streak, computed.currentStreak) : computed.currentStreak,
        longest_streak: stored ? Math.max(stored.longest_streak, computed.longestStreak) : computed.longestStreak,
        active_today: computed.activeToday,
        last_activity_date: computed.lastActivityDate ?? stored?.last_activity_date ?? null,
        active_days: Array.from(activeDaysByStudent.get(p.id) ?? []),
      };
    });
  }

  const configured = isCodeExecutionConfigured();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-heading text-2xl font-bold text-foreground">
            Coding Management
          </h2>
          <p className="text-sm text-muted-foreground">
            Manage unlimited coding phases, questions, ordering, student coding progress, and daily streaks.
          </p>
        </div>
        <Badge variant={configured ? "success" : "warning"}>
          Code Runner: {configured ? "Configured" : "Not Configured"}
        </Badge>
      </div>

      <AdminCodingManager
        initialProblems={problems}
        initialPhases={phases}
        initialStudentProgress={studentProgress}
        migrationRequired={migrationRequired}
        canAdmin={isAdmin}
        isSuperAdmin={isSuperAdmin}
      />
    </div>
  );
}
