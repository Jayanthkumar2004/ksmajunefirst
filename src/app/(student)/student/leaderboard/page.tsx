import { unstable_cache } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { StudentLeaderboardTabs } from "@/components/dashboard/student-leaderboard-tabs";
import type { LeaderboardEntry } from "@/types/domain";
import type { PersonalRankPayload } from "@/app/api/leaderboard/me/route";

export const dynamic = "force-dynamic";

const getCachedGlobalLeaderboard = unstable_cache(
  async (): Promise<LeaderboardEntry[]> => {
    const admin = createSupabaseAdminClient();
    const { data } = await admin.rpc("get_leaderboard", {
      p_scope: "global",
      p_limit: 50,
      p_offset: 0,
    });
    return (data ?? []) as LeaderboardEntry[];
  },
  ["global-leaderboard-v1"],
  { revalidate: 30 },
);

export default async function StudentLeaderboardPage() {
  const session = await requireRole(["super_admin", "admin", "student", "mentor"]);
  const admin = createSupabaseAdminClient();

  const [entries, myRankRes] = await Promise.all([
    getCachedGlobalLeaderboard(),
    admin.rpc("get_my_leaderboard_position", {
      p_user_id: session.userId,
      p_scope: "global",
    }),
  ]);

  let initialPersonalRank: PersonalRankPayload | null = null;
  if (!myRankRes.error && Array.isArray(myRankRes.data) && myRankRes.data[0]) {
    const r = myRankRes.data[0] as Record<string, unknown>;
    initialPersonalRank = {
      rank: Number(r.rank),
      student_id: String(r.student_id),
      full_name: String(r.full_name ?? "Student"),
      avatar_url: (r.avatar_url as string | null) ?? null,
      total_points: Number(r.total_points ?? 0),
      avg_exam_percentage: Number(r.avg_exam_percentage ?? 0),
      accepted_coding_count: Number(r.accepted_coding_count ?? 0),
      completed_assignments: Number(r.completed_assignments ?? 0),
      badge_count: Number(r.badge_count ?? 0),
      total_students: Number(r.total_students ?? 0),
      students_above: Number(r.students_above ?? 0),
      students_below: Number(r.students_below ?? 0),
    };
  } else {
    // Graceful fallback before 0021 is applied
    const mine = entries.find((e) => e.student_id === session.userId);
    if (mine) {
      initialPersonalRank = {
        ...mine,
        total_students: entries.length,
        students_above: Math.max(0, Number(mine.rank) - 1),
        students_below: Math.max(0, entries.length - Number(mine.rank)),
      };
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Leaderboard & Rankings</h2>
        <p className="text-sm text-muted-foreground">
          Global platform rankings, your personal rank, and test-wise company placement leaderboards.
        </p>
      </div>
      <StudentLeaderboardTabs
        entries={entries}
        currentUserId={session.userId}
        initialPersonalRank={initialPersonalRank}
      />
    </div>
  );
}
