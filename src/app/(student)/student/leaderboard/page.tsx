import { unstable_cache } from "next/cache";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { LeaderboardTable } from "@/components/dashboard/leaderboard-table";
import type { LeaderboardEntry } from "@/types/domain";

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
  await requireRole(["super_admin", "admin", "student", "mentor"]);
  const entries = await getCachedGlobalLeaderboard();

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Leaderboard & Rankings</h2>
        <p className="text-sm text-muted-foreground">
          Server-computed rankings powered by the immutable points ledger.
        </p>
      </div>
      <LeaderboardTable entries={entries} scopeLabel="Global" />
    </div>
  );
}
