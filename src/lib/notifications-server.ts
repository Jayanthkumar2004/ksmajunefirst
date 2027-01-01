import type { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function resolveNotificationRecipients(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  targetScope: string,
  targetId: string | null | undefined,
  targetUserIds: string[] = [],
): Promise<string[]> {
  let ids: string[] = [];
  if (targetScope === "all") {
    const { data } = await admin.from("profiles").select("id").eq("is_active", true).is("deleted_at", null);
    ids = ((data ?? []) as Array<{ id: string }>).map((r) => r.id);
  } else if (targetScope === "course" && targetId) {
    const { data } = await admin.from("student_enrollments").select("student_id").eq("course_id", targetId);
    ids = ((data ?? []) as Array<{ student_id: string }>).map((r) => r.student_id);
  } else if (targetScope === "batch" && targetId) {
    const { data } = await admin.from("student_enrollments").select("student_id").eq("batch_id", targetId);
    ids = ((data ?? []) as Array<{ student_id: string }>).map((r) => r.student_id);
  } else if (targetScope === "user" && targetId) {
    ids = [targetId];
  } else if (targetScope === "selected_users") {
    ids = targetUserIds;
  } else if (targetScope === "admin_only") {
    const { data } = await admin.from("user_roles").select("user_id").in("role", ["super_admin", "admin"]);
    ids = ((data ?? []) as Array<{ user_id: string }>).map((r) => r.user_id);
  }
  return Array.from(new Set(ids));
}
