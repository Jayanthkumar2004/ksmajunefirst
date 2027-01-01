import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AdminMeetingsManager, type MeetingRow } from "@/components/forms/admin-meetings-manager";
import type { Course } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function AdminMeetingsPage() {
  const session = await requireRole(["super_admin", "admin", "instructor", "mentor"]);
  const supabase = createSupabaseServerClient();

  const [coursesRes, meetingsRes] = await Promise.all([
    supabase.from("courses").select("id, title").order("title"),
    supabase
      .from("meetings")
      .select("id, course_id, title, description, scheduled_start, scheduled_end, meeting_url, materials_url, status")
      .order("scheduled_start", { ascending: false }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-foreground">Live Meetings &amp; Attendance</h2>
        <p className="text-sm text-muted-foreground">
          Schedule live classes, upload session banners/diagrams, edit details, and manage mentor doubt sessions.
        </p>
      </div>
      <AdminMeetingsManager
        courses={(coursesRes.data ?? []) as Course[]}
        initialMeetings={(meetingsRes.data ?? []) as MeetingRow[]}
        hostId={session.userId}
      />
    </div>
  );
}
