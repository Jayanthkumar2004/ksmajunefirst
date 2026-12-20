import Link from "next/link";
import { BookOpen, ClipboardList, Database, FileText } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { StatCard } from "@/components/dashboard/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default async function InstructorDashboardPage() {
  const session = await requireRole(["super_admin", "admin", "instructor"]);
  const supabase = createSupabaseServerClient();

  const [assignRes, examsRes, pendingSubsRes, qbRes] = await Promise.all([
    supabase
      .from("instructor_assignments")
      .select("course_id, courses(id, title, status)")
      .eq("instructor_id", session.userId),
    supabase.from("exams").select("id", { count: "exact", head: true }),
    supabase
      .from("assignment_submissions")
      .select("id", { count: "exact", head: true })
      .eq("status", "submitted"),
    supabase.from("questions").select("id", { count: "exact", head: true }),
  ]);

  const courses = (assignRes.data ?? []) as unknown as Array<{
    courses: { id: string; title: string; status: string } | null;
  }>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-heading text-2xl font-bold text-royal-950">
            Welcome, {session.profile.full_name}
          </h2>
          <p className="text-sm text-muted-foreground">
            Manage modules, question bank, exams, and pending subjective reviews.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/admin/question-bank">Question Bank</Link>
          </Button>
          <Button variant="royal" size="sm" asChild>
            <Link href="/admin/exams">Manage Exams</Link>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Assigned Courses" value={courses.length} icon={<BookOpen className="h-5 w-5" />} accent="purple" />
        <StatCard label="Question Bank" value={qbRes.count ?? 0} icon={<Database className="h-5 w-5" />} accent="blue" />
        <StatCard label="Total Exams" value={examsRes.count ?? 0} icon={<FileText className="h-5 w-5" />} accent="green" />
        <StatCard label="Pending Reviews" value={pendingSubsRes.count ?? 0} icon={<ClipboardList className="h-5 w-5" />} accent="amber" />
      </div>

      <Card className="border-royal-100/80">
        <CardHeader>
          <CardTitle>Your Assigned Courses</CardTitle>
        </CardHeader>
        <CardContent>
          {courses.length === 0 ? (
            <p className="text-sm text-muted-foreground">No courses assigned yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {courses.map((c, idx) => (
                <li key={c.courses?.id ?? idx} className="flex items-center justify-between py-3 text-sm">
                  <span className="font-medium text-royal-950">{c.courses?.title ?? "Course"}</span>
                  <Button variant="ghost" size="sm" asChild>
                    <Link href="/admin/modules">Manage Modules</Link>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
