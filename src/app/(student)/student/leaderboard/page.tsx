import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LeaderboardTable } from "@/components/dashboard/leaderboard-table";
import type { LeaderboardEntry } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function StudentLeaderboardPage() {
  await requireRole(["super_admin", "admin", "student", "mentor"]);
  const supabase = createSupabaseServerClient();

  const { data } = await supabase.rpc("get_leaderboard", {
    p_scope: "global",
    p_limit: 50,
    p_offset: 0,
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Leaderboard & Rankings</h2>
        <p className="text-sm text-muted-foreground">
          Server-computed rankings powered by the immutable points ledger.
        </p>
      </div>
      <LeaderboardTable entries={(data ?? []) as LeaderboardEntry[]} scopeLabel="Global" />
    </div>
  );
}
