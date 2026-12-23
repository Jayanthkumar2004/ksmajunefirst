import Link from "next/link";
import { ArrowRight, CheckCircle2, Code2, Layers } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/dashboard/empty-state";

export const dynamic = "force-dynamic";

interface StudentProblem {
  id: string;
  title: string;
  difficulty: string;
  total_marks: number;
  tags: string[];
  supported_languages: string[];
  phase_id?: string | null;
  sort_order?: number;
  is_enabled?: boolean;
}

interface StudentPhase {
  id: string;
  name: string;
  description: string | null;
  difficulty: string;
  sort_order: number;
}

export default async function StudentCodingPage() {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  let probRes = await supabase
    .from("coding_problems")
    .select("id, title, difficulty, total_marks, tags, supported_languages, phase_id, sort_order, is_enabled")
    .eq("is_published", true)
    .eq("is_enabled", true)
    .is("deleted_at", null)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (
    probRes.error &&
    /column .* (phase_id|sort_order|is_enabled|deleted_at)/i.test(probRes.error.message)
  ) {
    probRes = (await supabase
      .from("coding_problems")
      .select("id, title, difficulty, total_marks, tags, supported_languages")
      .eq("is_published", true)
      .order("created_at", { ascending: false })) as typeof probRes;
  }

  const [phasesRes, solvedRes] = await Promise.all([
    supabase
      .from("coding_phases")
      .select("id, name, description, difficulty, sort_order")
      .eq("is_published", true)
      .eq("is_enabled", true)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
    supabase
      .from("coding_submissions")
      .select("problem_id")
      .eq("student_id", session.userId)
      .eq("verdict", "accepted"),
  ]);

  const problems = (probRes.data ?? []) as StudentProblem[];
  const phases = (phasesRes.error ? [] : (phasesRes.data ?? [])) as StudentPhase[];
  const solvedIds = new Set(((solvedRes.data ?? []) as Array<{ problem_id: string }>).map((r) => r.problem_id));
  const activePhaseIds = new Set(phases.map((p) => p.id));

  // Hide questions whose phase is unpublished/disabled/deleted
  const visibleProblems = problems.filter((p) => !p.phase_id || phasesRes.error || activePhaseIds.has(p.phase_id));

  const renderProblemCard = (p: StudentProblem) => {
    const solved = solvedIds.has(p.id);
    return (
      <Card key={p.id} className="flex flex-col border-border">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Code2 className="h-5 w-5 text-primary" />
              {solved && (
                <Badge variant="success" className="gap-1 text-[10px]">
                  <CheckCircle2 className="h-3 w-3" /> Solved
                </Badge>
              )}
            </div>
            <Badge
              variant={p.difficulty === "hard" ? "destructive" : p.difficulty === "medium" ? "warning" : "success"}
              className="capitalize"
            >
              {p.difficulty}
            </Badge>
          </div>
          <CardTitle className="mt-2">{p.title}</CardTitle>
        </CardHeader>
        <CardContent className="flex-1 space-y-2 text-xs text-muted-foreground">
          <div>Marks: {p.total_marks} pts</div>
          <div className="flex flex-wrap gap-1">
            {p.supported_languages.map((lang) => (
              <Badge key={lang} variant="secondary" className="text-[10px] uppercase">
                {lang}
              </Badge>
            ))}
          </div>
          {p.tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {p.tags.map((t) => (
                <Badge key={t} variant="outline">{t}</Badge>
              ))}
            </div>
          )}
        </CardContent>
        <CardFooter>
          <Button variant="royal" className="w-full" asChild>
            <Link href={`/student/coding/${p.id}`}>
              {solved ? "Solve Again" : "Solve Problem"} <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </CardFooter>
      </Card>
    );
  };

  const unassignedProblems = visibleProblems.filter((p) => !p.phase_id || !activePhaseIds.has(p.phase_id));

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-foreground">Coding Practice &amp; Judge</h2>
        <p className="text-sm text-muted-foreground">
          Solve algorithmic challenges in Python, Java, C, C++, and JavaScript via an isolated sandbox.
        </p>
      </div>
      {visibleProblems.length === 0 ? (
        <EmptyState
          title="No coding problems published yet"
          description="Published challenges from your instructors will appear here."
        />
      ) : phases.length > 0 ? (
        <div className="space-y-7">
          {phases.map((ph) => {
            const phaseProblems = visibleProblems.filter((p) => p.phase_id === ph.id);
            if (phaseProblems.length === 0) return null;
            return (
              <section key={ph.id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                  <div className="space-y-0.5">
                    <h3 className="flex items-center gap-2 font-heading text-lg font-semibold text-foreground">
                      <Layers className="h-4 w-4 text-primary" /> {ph.name}
                    </h3>
                    {ph.description && (
                      <p className="text-xs text-muted-foreground">{ph.description}</p>
                    )}
                  </div>
                  <Badge variant="outline" className="capitalize">
                    {ph.difficulty} &middot; {phaseProblems.length} problem(s)
                  </Badge>
                </div>
                <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {phaseProblems.map(renderProblemCard)}
                </div>
              </section>
            );
          })}
          {unassignedProblems.length > 0 && (
            <section className="space-y-3">
              <h3 className="border-b border-border pb-2 font-heading text-lg font-semibold text-foreground">
                General Coding Challenges
              </h3>
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {unassignedProblems.map(renderProblemCard)}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {visibleProblems.map(renderProblemCard)}
        </div>
      )}
    </div>
  );
}
