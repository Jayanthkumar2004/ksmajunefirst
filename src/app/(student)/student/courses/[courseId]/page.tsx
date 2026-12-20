import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CoursePlayerClient } from "@/components/dashboard/course-player-client";
import type { LessonItem, ModuleItem } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function StudentCourseDetailPage({ params }: { params: { courseId: string } }) {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const { data: course } = await supabase
    .from("courses")
    .select("id, title, description")
    .eq("id", params.courseId)
    .single();
  if (!course) notFound();

  const { data: modulesData } = await supabase
    .from("modules")
    .select("*")
    .eq("course_id", params.courseId)
    .eq("status", "published")
    .order("sort_order");

  const modules = (modulesData ?? []) as ModuleItem[];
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

  const progressRes =
    lessons.length > 0
      ? await supabase
          .from("lesson_progress")
          .select("lesson_id")
          .eq("student_id", session.userId)
          .eq("is_completed", true)
          .in("lesson_id", lessons.map((l) => l.id))
      : { data: [] };

  const completedIds = ((progressRes.data ?? []) as Array<{ lesson_id: string }>).map(
    (p) => p.lesson_id,
  );

  return (
    <div className="space-y-6">
      <Link href="/student/courses" className="inline-flex items-center gap-1.5 text-sm font-medium text-royal-700 hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to My Courses
      </Link>
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">{course.title}</h2>
        <p className="text-sm text-muted-foreground">{course.description}</p>
      </div>
      <CoursePlayerClient
        studentId={session.userId}
        modules={modules}
        lessons={lessons}
        initialCompletedIds={completedIds}
      />
    </div>
  );
}
