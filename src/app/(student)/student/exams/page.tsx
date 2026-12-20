import Link from "next/link";
import { ArrowRight, Clock, FileText } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/dashboard/empty-state";

export const dynamic = "force-dynamic";

export default async function StudentExamsPage() {
  await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const { data } = await supabase
    .from("exams")
    .select("id, title, description, exam_type, total_marks, passing_marks, duration_minutes, max_attempts, negative_marking_enabled")
    .eq("status", "published")
    .order("created_at", { ascending: false });

  const exams = (data ?? []) as Array<{
    id: string;
    title: string;
    description: string | null;
    exam_type: string;
    total_marks: number;
    passing_marks: number;
    duration_minutes: number;
    max_attempts: number;
    negative_marking_enabled: boolean;
  }>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Online Examinations</h2>
        <p className="text-sm text-muted-foreground">
          Server-timed assessments with autosave and automatic objective grading.
        </p>
      </div>

      {exams.length === 0 ? (
        <EmptyState
          title="No published exams yet"
          description="Published exams for your enrolled courses will appear here."
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {exams.map((exam) => (
            <Card key={exam.id} className="flex flex-col border-royal-100/80">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Badge variant="secondary" className="capitalize">{exam.exam_type.replace(/_/g, " ")}</Badge>
                  {exam.negative_marking_enabled && <Badge variant="warning">Negative Marking</Badge>}
                </div>
                <CardTitle className="mt-2">{exam.title}</CardTitle>
                <CardDescription>{exam.description || "Read instructions carefully before starting."}</CardDescription>
              </CardHeader>
              <CardContent className="flex-1 space-y-1.5 text-xs text-muted-foreground">
                <div className="flex items-center gap-1.5"><Clock className="h-3.5 w-3.5" /> Duration: {exam.duration_minutes} minutes</div>
                <div className="flex items-center gap-1.5"><FileText className="h-3.5 w-3.5" /> Marks: {exam.total_marks} (Pass: {exam.passing_marks})</div>
                <div>Max attempts: {exam.max_attempts}</div>
              </CardContent>
              <CardFooter>
                <Button variant="royal" className="w-full" asChild>
                  <Link href={`/student/exams/${exam.id}`}>
                    Start / Resume Exam <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
