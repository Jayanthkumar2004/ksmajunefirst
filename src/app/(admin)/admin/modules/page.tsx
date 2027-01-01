import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ModulesManager,
  type CourseMeetingRow,
  type LessonResourceRow,
} from "@/components/forms/modules-manager";
import type { Course, LessonItem, ModuleItem } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function AdminModulesPage({
  searchParams,
}: {
  searchParams?: { courseId?: string };
}) {
  const session = await requireRole(["super_admin", "admin", "instructor"]);
  const supabase = createSupabaseServerClient();

  const [coursesRes, modulesRes, lessonsRes, resourcesRes, meetingsRes] = await Promise.all([
    supabase
      .from("courses")
      .select("id, program_id, title, slug, description, thumbnail_url, duration_days, price_inr, enrollment_capacity, status, created_by, created_at, updated_at")
      .order("title"),
    supabase
      .from("modules")
      .select("id, course_id, title, description, learning_objectives, start_date, end_date, duration_hours, sort_order, status, created_at, updated_at")
      .order("sort_order"),
    supabase
      .from("lessons")
      .select("id, module_id, title, description, lesson_type, content_markdown, video_url, external_url, duration_minutes, is_required, sort_order, status, created_at, updated_at")
      .order("sort_order"),
    supabase
      .from("lesson_resources")
      .select("id, lesson_id, title, resource_type, storage_bucket, storage_path, external_url, mime_type, file_size_bytes, created_at")
      .order("created_at", { ascending: false }),
    supabase
      .from("meetings")
      .select("id, course_id, title, description, scheduled_start, scheduled_end, meeting_url, status")
      .order("scheduled_start", { ascending: false }),
  ]);

  const rawResources = (resourcesRes.data ?? []) as Array<Omit<LessonResourceRow, "signed_url">>;
  const storagePaths = Array.from(
    new Set(
      rawResources
        .filter((r) => r.storage_bucket === "learning-materials" && r.storage_path)
        .map((r) => r.storage_path as string),
    ),
  );

  const signedUrlMap = new Map<string, string>();
  if (storagePaths.length > 0) {
    const { data: signedList } = await supabase.storage
      .from("learning-materials")
      .createSignedUrls(storagePaths, 3600);
    for (const item of signedList ?? []) {
      if (item.path && item.signedUrl) {
        signedUrlMap.set(item.path, item.signedUrl);
      }
    }
  }

  const resources: LessonResourceRow[] = rawResources.map((r) => ({
    ...r,
    signed_url: r.storage_path ? signedUrlMap.get(r.storage_path) ?? null : null,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-foreground">Modules &amp; Course Content</h2>
        <p className="text-sm text-muted-foreground">
          Full CRUD for modules, YouTube videos, PDF/PPT/DOC files, live meetings, recorded sessions, and text notes.
        </p>
      </div>
      <ModulesManager
        courses={(coursesRes.data ?? []) as Course[]}
        initialModules={(modulesRes.data ?? []) as ModuleItem[]}
        initialLessons={(lessonsRes.data ?? []) as LessonItem[]}
        initialResources={resources}
        initialMeetings={(meetingsRes.data ?? []) as CourseMeetingRow[]}
        initialCourseId={searchParams?.courseId}
        hostId={session.userId}
      />
    </div>
  );
}
