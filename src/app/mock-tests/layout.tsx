import { requireRole } from "@/lib/auth/session";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { STUDENT_NAV } from "@/lib/navigation";

export default async function MockTestsLayout({ children }: { children: React.ReactNode }) {
  const session = await requireRole(["super_admin", "admin", "student"]);
  return (
    <DashboardShell
      title="Mock Test Center"
      roleLabel="Student"
      navItems={STUDENT_NAV}
      profile={session.profile}
      roles={session.roles}
    >
      {children}
    </DashboardShell>
  );
}
