import { requireRole } from "@/lib/auth/session";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ADMIN_NAV, INSTRUCTOR_NAV, MENTOR_NAV } from "@/lib/navigation";

export default async function AdminGroupLayout({ children }: { children: React.ReactNode }) {
  const session = await requireRole(["super_admin", "admin", "instructor", "mentor"]);
  const isAdmin = session.roles.includes("super_admin") || session.roles.includes("admin");
  const isInstructor = !isAdmin && session.roles.includes("instructor");

  const navItems = isAdmin ? ADMIN_NAV : isInstructor ? INSTRUCTOR_NAV : MENTOR_NAV;
  const roleLabel = session.roles.includes("super_admin")
    ? "Super Admin"
    : isAdmin
      ? "Admin Portal"
      : isInstructor
        ? "Instructor Portal"
        : "Mentor Portal";

  return (
    <DashboardShell
      title="Administration"
      roleLabel={roleLabel}
      navItems={navItems}
      profile={session.profile}
      roles={session.roles}
    >
      {children}
    </DashboardShell>
  );
}
