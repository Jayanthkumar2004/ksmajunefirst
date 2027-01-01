import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import {
  AdminLeaderboardManager,
  type ManualPointEntry,
  type StudentMetricRow,
} from "@/components/dashboard/admin-leaderboard-manager";
import type { LeaderboardEntry } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function AdminLeaderboardPage() {
  const session = await requireRole(["super_admin", "admin"]);
  const supabase = createSupabaseServerClient();

  const [
    lbRes,
    studentRolesRes,
    txRes,
    examResultsRes,
    codingSubsRes,
    assignSubsRes,
    badgesRes,
    overridesRes,
  ] = await Promise.all([
    supabase.rpc("get_leaderboard", {
      p_scope: "global",
      p_limit: 100,
      p_offset: 0,
    }),
    supabase.from("user_roles").select("user_id").eq("role", "student"),
    supabase
      .from("point_transactions")
      .select("id, student_id, event_type, points, description, created_at")
      .order("created_at", { ascending: false })
      .limit(2000),
    supabase.from("exam_results").select("student_id, percentage").eq("is_released", true),
    supabase.from("coding_submissions").select("student_id, problem_id").eq("verdict", "accepted"),
    supabase.from("assignment_submissions").select("student_id").eq("status", "approved"),
    supabase.from("student_achievements").select("student_id"),
    supabase
      .from("leaderboard_metric_overrides")
      .select("student_id, points_override, avg_exam_percentage_override, coding_solved_override"),
  ]);

  const migrationRequired = isMissingSchemaError(overridesRes.error);
  const studentIds = ((studentRolesRes.data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id);

  let studentRows: StudentMetricRow[] = [];
  if (studentIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name, avatar_url")
      .in("id", studentIds)
      .order("full_name", { ascending: true });

    const autoPoints = new Map<string, number>();
    for (const tx of (txRes.data ?? []) as Array<{ student_id: string; points: number }>) {
      autoPoints.set(tx.student_id, (autoPoints.get(tx.student_id) ?? 0) + (Number(tx.points) || 0));
    }

    const examSum = new Map<string, { total: number; count: number }>();
    for (const er of (examResultsRes.data ?? []) as Array<{ student_id: string; percentage: number }>) {
      const cur = examSum.get(er.student_id) ?? { total: 0, count: 0 };
      cur.total += Number(er.percentage) || 0;
      cur.count += 1;
      examSum.set(er.student_id, cur);
    }

    const codingSets = new Map<string, Set<string>>();
    for (const cs of (codingSubsRes.data ?? []) as Array<{ student_id: string; problem_id: string }>) {
      const set = codingSets.get(cs.student_id) ?? new Set<string>();
      set.add(cs.problem_id);
      codingSets.set(cs.student_id, set);
    }

    const assignCounts = new Map<string, number>();
    for (const a of (assignSubsRes.data ?? []) as Array<{ student_id: string }>) {
      assignCounts.set(a.student_id, (assignCounts.get(a.student_id) ?? 0) + 1);
    }

    const badgeCounts = new Map<string, number>();
    for (const b of (badgesRes.data ?? []) as Array<{ student_id: string }>) {
      badgeCounts.set(b.student_id, (badgeCounts.get(b.student_id) ?? 0) + 1);
    }

    const overrideMap = new Map<
      string,
      {
        points_override: number | null;
        avg_exam_percentage_override: number | null;
        coding_solved_override: number | null;
      }
    >();
    if (!overridesRes.error) {
      for (const ov of (overridesRes.data ?? []) as Array<{
        student_id: string;
        points_override: number | null;
        avg_exam_percentage_override: number | null;
        coding_solved_override: number | null;
      }>) {
        overrideMap.set(ov.student_id, ov);
      }
    }

    studentRows = ((profiles ?? []) as Array<{ id: string; full_name: string; avatar_url: string | null }>).map(
      (p) => {
        const es = examSum.get(p.id);
        const autoAvg = es && es.count > 0 ? Number((es.total / es.count).toFixed(2)) : 0;
        const ov = overrideMap.get(p.id);
        return {
          student_id: p.id,
          full_name: p.full_name,
          avatar_url: p.avatar_url,
          auto_points: autoPoints.get(p.id) ?? 0,
          auto_avg_exam_percentage: autoAvg,
          auto_coding_solved: codingSets.get(p.id)?.size ?? 0,
          points_override: ov?.points_override ?? null,
          avg_exam_percentage_override:
            ov?.avg_exam_percentage_override !== null && ov?.avg_exam_percentage_override !== undefined
              ? Number(ov.avg_exam_percentage_override)
              : null,
          coding_solved_override: ov?.coding_solved_override ?? null,
          completed_assignments: assignCounts.get(p.id) ?? 0,
          badge_count: badgeCounts.get(p.id) ?? 0,
        };
      },
    );
  }

  const manualPoints: ManualPointEntry[] = ((txRes.data ?? []) as ManualPointEntry[]).filter(
    (tx) => tx.event_type === "admin_bonus" || tx.event_type === "admin_points_reset",
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-foreground">Platform Leaderboards</h2>
        <p className="text-sm text-muted-foreground">
          Monitor global rankings and manage Points, Average Exam %, and Coding Solved independently.
        </p>
      </div>
      <AdminLeaderboardManager
        entries={(lbRes.data ?? []) as LeaderboardEntry[]}
        students={studentRows}
        manualPoints={manualPoints}
        migrationRequired={migrationRequired}
        currentUserId={session.userId}
      />
    </div>
  );
}
