import { requireRole } from "@/lib/auth/session";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { MENTOR_NAV } from "@/lib/navigation";

export default async function MentorLayout({ children }: { children: React.ReactNode }) {
  const session = await requireRole(["super_admin", "admin", "mentor"]);
  return (
    <DashboardShell
      title="Mentor Portal"
      roleLabel="Mentor"
      navItems={MENTOR_NAV}
      profile={session.profile}
      roles={session.roles}
    >
      {children}
    </DashboardShell>
  );
}
