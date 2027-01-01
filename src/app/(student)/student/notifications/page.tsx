import { requireRole } from "@/lib/auth/session";
import { StudentNotificationsInbox } from "@/components/dashboard/student-notifications-inbox";

export const dynamic = "force-dynamic";

export default async function StudentNotificationsPage() {
  await requireRole(["super_admin", "admin", "student", "instructor", "mentor"]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Notifications</h2>
        <p className="text-sm text-muted-foreground">
          Active announcements, exams, coding updates, and placement notices. Expired items are removed automatically.
        </p>
      </div>
      <StudentNotificationsInbox />
    </div>
  );
}
