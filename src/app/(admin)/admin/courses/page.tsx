import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CoursesManager } from "@/components/forms/courses-manager";
import type { Course, Program } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function AdminCoursesPage() {
  await requireRole(["super_admin", "admin"]);
  const supabase = createSupabaseServerClient();

  const [coursesRes, programsRes] = await Promise.all([
    supabase
      .from("courses")
      .select("id, program_id, title, slug, description, thumbnail_url, duration_days, price_inr, enrollment_capacity, status, created_by, created_at, updated_at")
      .order("created_at", { ascending: false }),
    supabase
      .from("programs")
      .select("id, slug, title, tier, tagline, description, duration_days, price_inr, highlights, is_published, sort_order, created_at, updated_at")
      .order("sort_order", { ascending: true }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Programs & Courses</h2>
        <p className="text-sm text-muted-foreground">
          Create courses, link them to learning programs, configure pricing, and publish/archive tracks.
        </p>
      </div>
      <CoursesManager
        initialCourses={(coursesRes.data ?? []) as Course[]}
        programs={(programsRes.data ?? []) as Program[]}
      />
    </div>
  );
}
