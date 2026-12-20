import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { AdminMeetingsManager } from "@/components/forms/admin-meetings-manager";
import type { Course } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function AdminMeetingsPage() {
  const session = await requireRole(["super_admin", "admin", "instructor", "mentor"]);
  const supabase = createSupabaseServerClient();

  const [coursesRes, meetingsRes] = await Promise.all([
    supabase.from("courses").select("*").order("title"),
    supabase
      .from("meetings")
      .select("id, course_id, title, description, scheduled_start, scheduled_end, meeting_url, status")
      .order("scheduled_start", { ascending: false }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Live Meetings & Attendance</h2>
        <p className="text-sm text-muted-foreground">Schedule live classes, workshops, and mentor doubt sessions.</p>
      </div>
      <AdminMeetingsManager
        courses={(coursesRes.data ?? []) as Course[]}
        initialMeetings={
          (meetingsRes.data ?? []) as Array<{
            id: string;
            course_id: string | null;
            title: string;
            description: string | null;
            scheduled_start: string;
            scheduled_end: string;
            meeting_url: string;
            status: string;
          }>
        }
        hostId={session.userId}
      />
    </div>
  );
}
