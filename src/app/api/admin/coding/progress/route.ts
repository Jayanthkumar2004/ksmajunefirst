import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import { computeDailyStreaks, resolveEffectiveStreak, toIstDayKey, type StoredStreakRow } from "@/lib/streaks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const postActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("reset_coding_progress"),
    studentId: z.string().uuid(),
    reason: z.string().trim().min(3, "Reason is required").max(500),
  }),
  z.object({
    action: z.literal("adjust_streak"),
    studentId: z.string().uuid(),
    currentStreak: z.number().int().min(0).max(3650),
    longestStreak: z.number().int().min(0).max(3650),
    reason: z.string().trim().min(3, "Audit reason is required").max(500),
  }),
]);

export async function GET(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin", "instructor", "mentor"]);
  if ("response" in auth) return auth.response;

  const studentId = new URL(request.url).searchParams.get("studentId");
  const dateFilter = new URL(request.url).searchParams.get("date"); // YYYY-MM-DD (IST)
  const admin = createSupabaseAdminClient();

  if (studentId) {
    const [
      profileRes,
      subsRes,
      examActsRes,
      practiceActsRes,
      assignActsRes,
      lessonActsRes,
      sqlActsRes,
      streakRowRes,
      problemsRes,
    ] = await Promise.all([
      admin.from("profiles").select("id, full_name, email, avatar_url, status").eq("id", studentId).single(),
      admin
        .from("coding_submissions")
        .select("id, problem_id, language, verdict, passed_tests, total_tests, score_awarded, execution_time_ms, submitted_at, coding_problems(title, difficulty)")
        .eq("student_id", studentId)
        .order("submitted_at", { ascending: false })
        .limit(100),
      admin.from("exam_attempts").select("started_at, submitted_at").eq("student_id", studentId).limit(300),
      admin.from("practice_attempts").select("started_at, completed_at").eq("student_id", studentId).limit(300),
      admin.from("assignment_submissions").select("submitted_at").eq("student_id", studentId).limit(300),
      admin
        .from("lesson_progress")
        .select("completed_at")
        .eq("student_id", studentId)
        .eq("is_completed", true)
        .limit(300),
      admin.from("sql_submissions").select("submitted_at").eq("student_id", studentId).limit(300),
      admin.from("student_streaks").select("current_streak, longest_streak, last_activity_date").eq("student_id", studentId).maybeSingle(),
      admin.from("coding_problems").select("id, title, difficulty, is_published"),
    ]);

    if (!profileRes.data) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const subs = (subsRes.data ?? []) as unknown as Array<{
      id: string;
      problem_id: string;
      language: string;
      verdict: string;
      passed_tests: number;
      total_tests: number;
      score_awarded: number;
      execution_time_ms: number | null;
      submitted_at: string;
      coding_problems: { title: string; difficulty: string } | null;
    }>;

    const activityItems: Array<{ type: string; timestamp: string; day: string }> = [];
    const pushAct = (type: string, ts: string | null | undefined) => {
      const day = toIstDayKey(ts);
      if (ts && day) activityItems.push({ type, timestamp: ts, day });
    };

    for (const s of subs) pushAct("Coding Submission", s.submitted_at);
    for (const e of (examActsRes.data ?? []) as Array<{ started_at: string; submitted_at: string | null }>) {
      pushAct("Exam Attempt", e.submitted_at ?? e.started_at);
    }
    for (const p of (practiceActsRes.data ?? []) as Array<{ started_at: string; completed_at: string | null }>) {
      pushAct("Practice Test", p.completed_at ?? p.started_at);
    }
    for (const a of (assignActsRes.data ?? []) as Array<{ submitted_at: string }>) {
      pushAct("Assignment Submission", a.submitted_at);
    }
    for (const l of (lessonActsRes.data ?? []) as Array<{ completed_at: string | null }>) {
      if (l.completed_at) pushAct("Lesson Completed", l.completed_at);
    }
    for (const sq of (sqlActsRes.data ?? []) as Array<{ submitted_at: string }>) {
      pushAct("SQL Submission", sq.submitted_at);
    }

    activityItems.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    const filteredActivity = dateFilter
      ? activityItems.filter((item) => item.day === dateFilter)
      : activityItems.slice(0, 60);

    const streakComputed = computeDailyStreaks(activityItems.map((a) => a.timestamp));
    const storedStreak = streakRowRes.data as StoredStreakRow | null;
    const effective = resolveEffectiveStreak(streakComputed, storedStreak);
    const totalProblems = ((problemsRes.data ?? []) as Array<{ is_published: boolean }>).filter((p) => p.is_published).length;
    const solvedSet = new Set(subs.filter((s) => s.verdict === "accepted").map((s) => s.problem_id));

    return NextResponse.json({
      student: profileRes.data,
      coding: {
        solvedCount: solvedSet.size,
        unsolvedCount: Math.max(0, totalProblems - solvedSet.size),
        totalPublishedProblems: totalProblems,
        completionPercent: totalProblems > 0 ? Math.round((solvedSet.size / totalProblems) * 100) : 0,
        submissions: subs,
      },
      streak: {
        currentStreak: effective.currentStreak,
        longestStreak: effective.longestStreak,
        computedCurrent: streakComputed.currentStreak,
        computedLongest: streakComputed.longestStreak,
        storedCurrent: storedStreak?.current_streak ?? null,
        storedLongest: storedStreak?.longest_streak ?? null,
        activeToday: effective.activeToday,
        lastActivityDate: effective.lastActivityDate,
      },
      activity: filteredActivity,
    });
  }

  return NextResponse.json({ error: "studentId query parameter is required" }, { status: 400 });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = postActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  const payload = parsed.data;

  if (payload.action === "reset_coding_progress") {
    const { data: student } = await admin
      .from("profiles")
      .select("id, full_name, email")
      .eq("id", payload.studentId)
      .single();
    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const { count: beforeCount } = await admin
      .from("coding_submissions")
      .select("id", { count: "exact", head: true })
      .eq("student_id", payload.studentId);

    const { error: delErr } = await admin
      .from("coding_submissions")
      .delete()
      .eq("student_id", payload.studentId);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 400 });
    }

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "STUDENT_CODING_PROGRESS_RESET",
      entityType: "coding_submissions",
      entityId: payload.studentId,
      previousValues: { submission_count: beforeCount ?? 0, student_email: student.email },
      newValues: { submission_count: 0, reason: payload.reason },
    });

    return NextResponse.json({ ok: true, deletedSubmissions: beforeCount ?? 0 });
  }

  if (payload.action === "adjust_streak") {
    const { data: prev } = await admin
      .from("student_streaks")
      .select("*")
      .eq("student_id", payload.studentId)
      .maybeSingle();

    const nextLongest = Math.max(payload.longestStreak, payload.currentStreak);
    const { error } = await admin.from("student_streaks").upsert(
      {
        student_id: payload.studentId,
        current_streak: payload.currentStreak,
        longest_streak: nextLongest,
        last_activity_date: toIstDayKey(new Date()),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "student_id" },
    );
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "STUDENT_STREAK_ADJUSTED",
      entityType: "student_streaks",
      entityId: payload.studentId,
      previousValues: prev ?? null,
      newValues: {
        current_streak: payload.currentStreak,
        longest_streak: nextLongest,
        reason: payload.reason,
      },
    });

    return NextResponse.json({ ok: true, currentStreak: payload.currentStreak, longestStreak: nextLongest });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
