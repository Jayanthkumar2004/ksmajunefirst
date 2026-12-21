import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  CoursePlayerClient,
  type StudentCourseMeeting,
  type StudentLessonResource,
} from "@/components/dashboard/course-player-client";
import type { LessonItem, ModuleItem } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function StudentCourseDetailPage({ params }: { params: { courseId: string } }) {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const [courseRes, modulesRes, meetingsRes] = await Promise.all([
    supabase
      .from("courses")
      .select("id, title, description")
      .eq("id", params.courseId)
      .single(),
    supabase
      .from("modules")
      .select("*")
      .eq("course_id", params.courseId)
      .eq("status", "published")
      .order("sort_order"),
    supabase
      .from("meetings")
      .select("id, title, description, scheduled_start, scheduled_end, meeting_url, materials_url, status")
      .eq("course_id", params.courseId)
      .neq("status", "cancelled")
      .order("scheduled_start", { ascending: false })
      .limit(20),
  ]);

  const course = courseRes.data;
  if (!course) notFound();

  const modules = (modulesRes.data ?? []) as ModuleItem[];
  const moduleIds = modules.map((m) => m.id);

  const lessonsRes =
    moduleIds.length > 0
      ? await supabase
          .from("lessons")
          .select("*")
          .in("module_id", moduleIds)
          .eq("status", "published")
          .order("sort_order")
      : { data: [] };
  const lessons = (lessonsRes.data ?? []) as LessonItem[];
  const lessonIds = lessons.map((l) => l.id);

  const [progressRes, resourcesRes] =
    lessonIds.length > 0
      ? await Promise.all([
          supabase
            .from("lesson_progress")
            .select("lesson_id")
            .eq("student_id", session.userId)
            .eq("is_completed", true)
            .in("lesson_id", lessonIds),
          supabase
            .from("lesson_resources")
            .select("id, lesson_id, title, resource_type, storage_bucket, storage_path, external_url, mime_type, file_size_bytes")
            .in("lesson_id", lessonIds)
            .order("created_at", { ascending: false }),
        ])
      : [{ data: [] }, { data: [] }];

  const completedIds = ((progressRes.data ?? []) as Array<{ lesson_id: string }>).map(
    (p) => p.lesson_id,
  );

  const rawResources = (resourcesRes.data ?? []) as Array<Omit<StudentLessonResource, "signed_url">>;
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

  const resources: StudentLessonResource[] = rawResources.map((r) => ({
    ...r,
    signed_url: r.storage_path ? signedUrlMap.get(r.storage_path) ?? null : null,
  }));

  return (
    <div className="space-y-6">
      <Link href="/student/courses" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to My Courses
      </Link>
      <div>
        <h2 className="font-heading text-2xl font-bold text-foreground">{course.title}</h2>
        <p className="text-sm text-muted-foreground">{course.description}</p>
      </div>
      <CoursePlayerClient
        studentId={session.userId}
        modules={modules}
        lessons={lessons}
        resources={resources}
        meetings={(meetingsRes.data ?? []) as StudentCourseMeeting[]}
        initialCompletedIds={completedIds}
      />
    </div>
  );
}
