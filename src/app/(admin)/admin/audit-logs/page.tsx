import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AuditLogsPage() {
  await requireRole(["super_admin", "admin"]);
  const supabase = createSupabaseServerClient();

  const { data } = await supabase
    .from("audit_logs")
    .select(
      "id, action, entity_type, entity_id, previous_values, new_values, metadata, created_at, profiles(full_name, email)",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  const logs = (data ?? []) as unknown as Array<{
    id: string;
    action: string;
    entity_type: string;
    entity_id: string | null;
    previous_values: Record<string, unknown> | null;
    new_values: Record<string, unknown> | null;
    metadata: Record<string, unknown>;
    created_at: string;
    profiles: { full_name: string; email: string } | null;
  }>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Admin Activity & Audit Logs</h2>
        <p className="text-sm text-muted-foreground">
          Immutable log of bans, deletions, course edits, broadcasts, role changes, and settings updates (read-only by policy).
        </p>
      </div>
      <Card className="border-royal-100/80">
        <CardHeader><CardTitle>Recent Events ({logs.length})</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-border text-xs uppercase text-muted-foreground">
              <tr>
                <th className="py-3 pr-4">Timestamp</th>
                <th className="py-3 pr-4">Actor</th>
                <th className="py-3 pr-4">Action</th>
                <th className="py-3 pr-4">Entity</th>
                <th className="py-3">Changes (Prev → New)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-muted-foreground">
                    No audit log entries recorded yet.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="align-top">
                    <td className="py-3 pr-4 text-xs text-muted-foreground whitespace-nowrap">{formatDateTime(log.created_at)}</td>
                    <td className="py-3 pr-4 text-xs">{log.profiles?.full_name ?? "System"}</td>
                    <td className="py-3 pr-4 font-mono text-xs font-semibold text-royal-800">{log.action}</td>
                    <td className="py-3 pr-4 text-xs">{log.entity_type}</td>
                    <td className="py-3 font-mono text-[10px] text-muted-foreground">
                      {log.previous_values && <div><strong>prev:</strong> {JSON.stringify(log.previous_values)}</div>}
                      {log.new_values && <div><strong>new:</strong> {JSON.stringify(log.new_values)}</div>}
                      {!log.previous_values && !log.new_values && JSON.stringify(log.metadata)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
