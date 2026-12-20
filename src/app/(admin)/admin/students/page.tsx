import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { StudentsManager, type StudentRow } from "@/components/tables/students-manager";

export const dynamic = "force-dynamic";

export default async function AdminStudentsPage() {
  const session = await requireRole(["super_admin", "admin", "instructor", "mentor"]);
  const canManage = session.roles.includes("super_admin") || session.roles.includes("admin");
  const isSuperAdmin = session.roles.includes("super_admin");
  const supabase = createSupabaseServerClient();

  const [roleRowsRes, coursesRes, batchesRes, mentorRolesRes] = await Promise.all([
    supabase.from("user_roles").select("user_id").eq("role", "student"),
    supabase.from("courses").select("id, title").order("title"),
    supabase.from("batches").select("id, name").order("name"),
    supabase.from("user_roles").select("user_id, profiles(id, full_name)").eq("role", "mentor"),
  ]);

  const studentIds = ((roleRowsRes.data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id);

  let students: StudentRow[] = [];
  if (studentIds.length > 0) {
    const [profilesRes, enrollRes] = await Promise.all([
      supabase
        .from("profiles")
        .select(
          "id, full_name, email, phone, avatar_url, bio, learning_goals, is_active, status, suspension_reason, banned_until, community_banned, created_at",
        )
        .in("id", studentIds)
        .order("created_at", { ascending: false }),
      supabase
        .from("student_enrollments")
        .select("student_id, courses(title)")
        .in("student_id", studentIds),
    ]);

    const courseMap = new Map<string, string[]>();
    for (const e of (enrollRes.data ?? []) as unknown as Array<{
      student_id: string;
      courses: { title: string } | null;
    }>) {
      if (e.courses?.title) {
        const list = courseMap.get(e.student_id) ?? [];
        list.push(e.courses.title);
        courseMap.set(e.student_id, list);
      }
    }

    students = ((profilesRes.data ?? []) as Array<Omit<StudentRow, "courses">>).map((p) => ({
      ...p,
      status: p.status ?? (p.is_active ? "active" : "inactive"),
      courses: courseMap.get(p.id) ?? [],
    }));
  }

  const courses = ((coursesRes.data ?? []) as Array<{ id: string; title: string }>).map((c) => ({
    id: c.id,
    label: c.title,
  }));
  const batches = ((batchesRes.data ?? []) as Array<{ id: string; name: string }>).map((b) => ({
    id: b.id,
    label: b.name,
  }));
  const mentors = (
    (mentorRolesRes.data ?? []) as unknown as Array<{ profiles: { id: string; full_name: string } | null }>
  )
    .filter((m) => m.profiles)
    .map((m) => ({ id: m.profiles!.id, label: m.profiles!.full_name }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Student Management (Full CRUD)</h2>
        <p className="text-sm text-muted-foreground">
          Create student accounts, edit profiles, enroll courses/batches, assign mentors, ban/unban, soft/hard delete, reset passwords, and export CSV.
        </p>
      </div>
      <StudentsManager
        initialStudents={students}
        courses={courses}
        batches={batches}
        mentors={mentors}
        canManage={canManage}
        isSuperAdmin={isSuperAdmin}
      />
    </div>
  );
}
