import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ModulesManager } from "@/components/forms/modules-manager";
import type { Course, LessonItem, ModuleItem } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function AdminModulesPage() {
  await requireRole(["super_admin", "admin", "instructor"]);
  const supabase = createSupabaseServerClient();

  const [coursesRes, modulesRes, lessonsRes] = await Promise.all([
    supabase.from("courses").select("*").order("title"),
    supabase.from("modules").select("*").order("sort_order"),
    supabase.from("lessons").select("*").order("sort_order"),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Modules & Learning Content</h2>
        <p className="text-sm text-muted-foreground">
          Organize modules, reorder curriculum, publish lessons, and upload PDFs/materials to Supabase Storage.
        </p>
      </div>
      <ModulesManager
        courses={(coursesRes.data ?? []) as Course[]}
        initialModules={(modulesRes.data ?? []) as ModuleItem[]}
        initialLessons={(lessonsRes.data ?? []) as LessonItem[]}
      />
    </div>
  );
}
