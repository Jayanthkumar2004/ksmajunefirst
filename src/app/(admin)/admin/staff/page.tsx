import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { StaffManager, type StaffRow } from "@/components/forms/staff-manager";

export const dynamic = "force-dynamic";

export default async function AdminStaffPage() {
  const session = await requireRole(["super_admin", "admin"]);
  const isSuperAdmin = session.roles.includes("super_admin");
  const supabase = createSupabaseServerClient();

  const [rolesRes, coursesRes] = await Promise.all([
    supabase
      .from("user_roles")
      .select("role, profiles(id, full_name, email, avatar_url, is_active, status, created_at)")
      .in("role", ["super_admin", "admin", "instructor", "mentor"]),
    supabase.from("courses").select("id, title").order("title"),
  ]);

  const raw = (rolesRes.data ?? []) as unknown as Array<{
    role: string;
    profiles: {
      id: string;
      full_name: string;
      email: string;
      avatar_url: string | null;
      is_active: boolean;
      status?: string;
      created_at: string;
    } | null;
  }>;

  const staff: StaffRow[] = raw
    .filter((r) => r.profiles)
    .map((r) => ({
      id: r.profiles!.id,
      full_name: r.profiles!.full_name,
      email: r.profiles!.email,
      avatar_url: r.profiles!.avatar_url,
      role: r.role,
      is_active: r.profiles!.is_active,
      status: r.profiles!.status ?? (r.profiles!.is_active ? "active" : "inactive"),
      created_at: r.profiles!.created_at,
    }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Instructors, Mentors & Admins (CRUD)</h2>
        <p className="text-sm text-muted-foreground">
          Create, assign, suspend/restore, and manage staff roles with full server-side audit logging.
        </p>
      </div>
      <StaffManager
        initialStaff={staff}
        courses={(coursesRes.data ?? []) as Array<{ id: string; title: string }>}
        isSuperAdmin={isSuperAdmin}
      />
    </div>
  );
}
