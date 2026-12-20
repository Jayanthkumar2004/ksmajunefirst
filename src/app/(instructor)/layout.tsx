import { requireRole } from "@/lib/auth/session";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { INSTRUCTOR_NAV } from "@/lib/navigation";

export default async function InstructorLayout({ children }: { children: React.ReactNode }) {
  const session = await requireRole(["super_admin", "admin", "instructor"]);
  return (
    <DashboardShell
      title="Instructor Workspace"
      roleLabel="Instructor"
      navItems={INSTRUCTOR_NAV}
      profile={session.profile}
      roles={session.roles}
    >
      {children}
    </DashboardShell>
  );
}
