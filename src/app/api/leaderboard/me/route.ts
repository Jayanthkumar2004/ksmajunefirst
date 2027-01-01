import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles } from "@/lib/services/audit";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface PersonalRankPayload {
  rank: number;
  student_id: string;
  full_name: string;
  avatar_url: string | null;
  total_points: number;
  avg_exam_percentage: number;
  accepted_coding_count: number;
  completed_assignments: number;
  badge_count: number;
  total_students: number;
  students_above: number;
  students_below: number;
}

/**
 * Returns the logged-in student's exact Global Leaderboard position,
 * even if ranked outside Top 10 (#11, #25, #50, etc.).
 * Reuses the exact get_leaderboard() scoring & tie-breaker rules.
 */
export async function GET(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin", "student", "mentor", "instructor"]);
  if ("response" in auth) return auth.response;

  const scope = new URL(request.url).searchParams.get("scope") || "global";
  const admin = createSupabaseAdminClient();

  const rpcRes = await admin.rpc("get_my_leaderboard_position", {
    p_user_id: auth.ctx.userId,
    p_scope: scope,
  });

  if (!rpcRes.error && Array.isArray(rpcRes.data)) {
    const row = rpcRes.data[0] as Record<string, unknown> | undefined;
    if (!row) {
      return NextResponse.json({ position: null });
    }
    const position: PersonalRankPayload = {
      rank: Number(row.rank),
      student_id: String(row.student_id),
      full_name: String(row.full_name ?? "Student"),
      avatar_url: (row.avatar_url as string | null) ?? null,
      total_points: Number(row.total_points ?? 0),
      avg_exam_percentage: Number(row.avg_exam_percentage ?? 0),
      accepted_coding_count: Number(row.accepted_coding_count ?? 0),
      completed_assignments: Number(row.completed_assignments ?? 0),
      badge_count: Number(row.badge_count ?? 0),
      total_students: Number(row.total_students ?? 0),
      students_above: Number(row.students_above ?? 0),
      students_below: Number(row.students_below ?? 0),
    };
    return NextResponse.json({ position });
  }

  // Graceful fallback if 0021 hasn't been applied yet (reuses existing get_leaderboard)
  if (rpcRes.error && !isMissingSchemaError(rpcRes.error)) {
    return NextResponse.json({ error: rpcRes.error.message }, { status: 400 });
  }

  const lbRes = await admin.rpc("get_leaderboard", {
    p_scope: scope,
    p_limit: 500,
    p_offset: 0,
  });
  const rows = ((lbRes.data ?? []) as Array<Record<string, unknown>>);
  const mine = rows.find((r) => String(r.student_id) === auth.ctx.userId);
  if (!mine) {
    return NextResponse.json({ position: null });
  }
  const rank = Number(mine.rank);
  const totalStudents = rows.length;
  return NextResponse.json({
    position: {
      rank,
      student_id: String(mine.student_id),
      full_name: String(mine.full_name ?? "Student"),
      avatar_url: (mine.avatar_url as string | null) ?? null,
      total_points: Number(mine.total_points ?? 0),
      avg_exam_percentage: Number(mine.avg_exam_percentage ?? 0),
      accepted_coding_count: Number(mine.accepted_coding_count ?? 0),
      completed_assignments: Number(mine.completed_assignments ?? 0),
      badge_count: Number(mine.badge_count ?? 0),
      total_students: totalStudents,
      students_above: Math.max(0, rank - 1),
      students_below: Math.max(0, totalStudents - rank),
    } satisfies PersonalRankPayload,
  });
}
