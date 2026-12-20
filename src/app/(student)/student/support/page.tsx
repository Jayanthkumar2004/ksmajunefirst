import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { SupportTicketForm } from "@/components/forms/student-profile-support";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function StudentSupportPage() {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const { data } = await supabase
    .from("support_tickets")
    .select("id, subject, category, status, resolution_note, created_at")
    .eq("student_id", session.userId)
    .order("created_at", { ascending: false });

  const tickets = (data ?? []) as Array<{
    id: string;
    subject: string;
    category: string;
    status: string;
    resolution_note: string | null;
    created_at: string;
  }>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Help & Doubts</h2>
        <p className="text-sm text-muted-foreground">Reach mentors and instructors anytime.</p>
      </div>
      <SupportTicketForm studentId={session.userId} />
      <Card className="max-w-2xl border-royal-100/80">
        <CardHeader><CardTitle className="text-base">Your Previous Tickets ({tickets.length})</CardTitle></CardHeader>
        <CardContent className="divide-y divide-border">
          {tickets.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">No tickets submitted yet.</p>
          ) : (
            tickets.map((t) => (
              <div key={t.id} className="space-y-1 py-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-royal-950">{t.subject}</span>
                  <Badge variant={t.status === "resolved" ? "success" : "warning"}>{t.status}</Badge>
                </div>
                <div className="text-xs text-muted-foreground">{t.category} · {formatDateTime(t.created_at)}</div>
                {t.resolution_note && (
                  <p className="rounded-md border border-success/25 bg-success/10 p-2 text-xs text-foreground">{t.resolution_note}</p>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
