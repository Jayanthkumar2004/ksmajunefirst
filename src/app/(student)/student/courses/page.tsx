import Link from "next/link";
import { ArrowRight, BookOpen } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/dashboard/empty-state";

export const dynamic = "force-dynamic";

export default async function StudentCoursesPage() {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const { data } = await supabase
    .from("student_enrollments")
    .select("status, enrolled_at, courses(id, title, description, duration_days, status)")
    .eq("student_id", session.userId);

  const enrollments = (data ?? []) as unknown as Array<{
    status: string;
    courses: { id: string; title: string; description: string | null; duration_days: number } | null;
  }>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">My Courses</h2>
        <p className="text-sm text-muted-foreground">Continue your enrolled learning tracks and modules.</p>
      </div>

      {enrollments.length === 0 ? (
        <EmptyState
          title="No enrolled courses yet"
          description="Once an admin enrolls you in a batch, your structured modules, videos, and exams will appear here."
        />
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {enrollments.map((enr, idx) =>
            enr.courses ? (
              <Card key={enr.courses.id ?? idx} className="flex flex-col border-royal-100/80">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-royal-100 text-royal-700">
                      <BookOpen className="h-5 w-5" />
                    </span>
                    <Badge variant="success" className="capitalize">{enr.status}</Badge>
                  </div>
                  <CardTitle className="mt-3">{enr.courses.title}</CardTitle>
                  <CardDescription>{enr.courses.description || "Structured curriculum track"}</CardDescription>
                </CardHeader>
                <CardContent className="flex-1 text-xs text-muted-foreground">
                  Duration: {enr.courses.duration_days} days
                </CardContent>
                <CardFooter>
                  <Button variant="royal" className="w-full" asChild>
                    <Link href={`/student/courses/${enr.courses.id}`}>
                      Continue Learning <ArrowRight className="h-4 w-4" />
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}
