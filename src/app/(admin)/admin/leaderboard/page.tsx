import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LeaderboardTable } from "@/components/dashboard/leaderboard-table";
import type { LeaderboardEntry } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function AdminLeaderboardPage() {
  await requireRole(["super_admin", "admin"]);
  const supabase = createSupabaseServerClient();

  const { data } = await supabase.rpc("get_leaderboard", {
    p_scope: "global",
    p_limit: 100,
    p_offset: 0,
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Platform Leaderboards</h2>
        <p className="text-sm text-muted-foreground">
          Monitor top performers, tie-breakers, and achievement badges across cohorts.
        </p>
      </div>
      <LeaderboardTable
        entries={(data ?? []) as LeaderboardEntry[]}
        scopeLabel="Global"
        adminResetEnabled
      />
    </div>
  );
}
