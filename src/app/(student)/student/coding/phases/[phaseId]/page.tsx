import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, Code2, Layers } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/dashboard/empty-state";

export const dynamic = "force-dynamic";

interface PhaseQuestion {
  id: string;
  title: string;
  difficulty: string;
  total_marks: number;
  tags: string[];
  supported_languages: string[];
}

export default async function StudentCodingPhaseDetailPage({
  params,
}: {
  params: { phaseId: string };
}) {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();
  const isGeneral = params.phaseId === "general";

  let phaseTitle = "General Coding Challenges";
  let phaseDescription: string | null = "Published coding challenges not yet assigned to a specific phase.";
  let phaseDifficulty = "mixed";

  if (!isGeneral) {
    // Strictly validate phase exists, is published, enabled, and not deleted.
    const { data: phase, error: phaseErr } = await supabase
      .from("coding_phases")
      .select("id, name, description, difficulty, is_published, is_enabled, deleted_at")
      .eq("id", params.phaseId)
      .maybeSingle();

    if (
      phaseErr ||
      !phase ||
      !phase.is_published ||
      !phase.is_enabled ||
      phase.deleted_at
    ) {
      notFound();
    }

    phaseTitle = phase.name;
    phaseDescription = phase.description;
    phaseDifficulty = phase.difficulty;
  }

  let probQuery = supabase
    .from("coding_problems")
    .select("id, title, difficulty, total_marks, tags, supported_languages")
    .eq("is_published", true)
    .eq("is_enabled", true)
    .is("deleted_at", null)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  probQuery = isGeneral ? probQuery.is("phase_id", null) : probQuery.eq("phase_id", params.phaseId);

  let probRes = await probQuery;
  if (isMissingSchemaError(probRes.error) && isGeneral) {
    probRes = (await supabase
      .from("coding_problems")
      .select("id, title, difficulty, total_marks, tags, supported_languages")
      .eq("is_published", true)
      .order("created_at", { ascending: false })) as typeof probRes;
  }

  const { data: solvedData } = await supabase
    .from("coding_submissions")
    .select("problem_id")
    .eq("student_id", session.userId)
    .eq("verdict", "accepted");

  const problems = (probRes.data ?? []) as PhaseQuestion[];
  const solvedIds = new Set(
    ((solvedData ?? []) as Array<{ problem_id: string }>).map((r) => r.problem_id),
  );
  const solvedCount = problems.filter((p) => solvedIds.has(p.id)).length;

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          href="/student/coding"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Coding Phases
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div className="space-y-1">
            <h2 className="flex items-center gap-2 font-heading text-2xl font-bold text-foreground">
              {isGeneral ? (
                <Code2 className="h-5 w-5 text-primary" />
              ) : (
                <Layers className="h-5 w-5 text-primary" />
              )}
              {phaseTitle}
            </h2>
            {phaseDescription && (
              <p className="text-sm text-muted-foreground">{phaseDescription}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={
                phaseDifficulty === "hard"
                  ? "destructive"
                  : phaseDifficulty === "medium"
                    ? "warning"
                    : phaseDifficulty === "easy"
                      ? "success"
                      : "secondary"
              }
              className="capitalize"
            >
              {phaseDifficulty}
            </Badge>
            <Badge variant="outline" className="tabular-nums">
              {solvedCount}/{problems.length} solved
            </Badge>
          </div>
        </div>
      </div>

      {problems.length === 0 ? (
        <EmptyState
          title="No coding questions available in this phase yet"
          description="Published and enabled questions added to this phase by your instructors will appear here."
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {problems.map((p, idx) => {
            const solved = solvedIds.has(p.id);
            return (
              <Card key={p.id} className="flex flex-col border-border">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="tabular-nums">#{idx + 1}</Badge>
                      {solved && (
                        <Badge variant="success" className="gap-1 text-[10px]">
                          <CheckCircle2 className="h-3 w-3" /> Solved
                        </Badge>
                      )}
                    </div>
                    <Badge
                      variant={
                        p.difficulty === "hard"
                          ? "destructive"
                          : p.difficulty === "medium"
                            ? "warning"
                            : "success"
                      }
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
          })}
        </div>
      )}
    </div>
  );
}
