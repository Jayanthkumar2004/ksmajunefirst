import Link from "next/link";
import { ArrowRight, Code2, Layers } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { EmptyState } from "@/components/dashboard/empty-state";

export const dynamic = "force-dynamic";

interface PhaseRow {
  id: string;
  name: string;
  description: string | null;
  difficulty: string;
  sort_order: number;
}

interface ProblemSummary {
  id: string;
  phase_id: string | null;
}

export default async function StudentCodingPhasesPage() {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const [phasesRes, solvedRes, initialProbRes] = await Promise.all([
    supabase
      .from("coding_phases")
      .select("id, name, description, difficulty, sort_order")
      .eq("is_published", true)
      .eq("is_enabled", true)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("coding_submissions")
      .select("problem_id")
      .eq("student_id", session.userId)
      .eq("verdict", "accepted"),
    supabase
      .from("coding_problems")
      .select("id, phase_id")
      .eq("is_published", true)
      .eq("is_enabled", true)
      .is("deleted_at", null),
  ]);

  let probRes = initialProbRes;
  if (isMissingSchemaError(probRes.error)) {
    probRes = (await supabase
      .from("coding_problems")
      .select("id")
      .eq("is_published", true)) as typeof probRes;
  }

  const phases = (phasesRes.error ? [] : (phasesRes.data ?? [])) as PhaseRow[];
  const problems = ((probRes.data ?? []) as Array<{ id: string; phase_id?: string | null }>).map((p) => ({
    id: p.id,
    phase_id: p.phase_id ?? null,
  })) as ProblemSummary[];
  const solvedIds = new Set(
    ((solvedRes.data ?? []) as Array<{ problem_id: string }>).map((r) => r.problem_id),
  );

  // Count published/enabled questions & solved progress per phase (never listing questions directly here!)
  const countByPhase = new Map<string, { total: number; solved: number }>();
  let unassignedTotal = 0;
  let unassignedSolved = 0;
  const activePhaseIds = new Set(phases.map((p) => p.id));

  for (const p of problems) {
    const isSolved = solvedIds.has(p.id);
    if (p.phase_id && activePhaseIds.has(p.phase_id)) {
      const cur = countByPhase.get(p.phase_id) ?? { total: 0, solved: 0 };
      cur.total += 1;
      if (isSolved) cur.solved += 1;
      countByPhase.set(p.phase_id, cur);
    } else if (!p.phase_id) {
      unassignedTotal += 1;
      if (isSolved) unassignedSolved += 1;
    }
  }

  const cards = [
    ...phases.map((ph) => {
      const stats = countByPhase.get(ph.id) ?? { total: 0, solved: 0 };
      return {
        id: ph.id,
        href: `/student/coding/phases/${ph.id}`,
        name: ph.name,
        description: ph.description,
        difficulty: ph.difficulty,
        total: stats.total,
        solved: stats.solved,
      };
    }),
    ...(unassignedTotal > 0
      ? [
          {
            id: "general",
            href: "/student/coding/phases/general",
            name: "General Coding Challenges",
            description: "Published coding problems not yet assigned to a specific phase.",
            difficulty: "mixed",
            total: unassignedTotal,
            solved: unassignedSolved,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-foreground">Coding Practice</h2>
        <p className="text-sm text-muted-foreground">
          Select a coding phase to view and solve the challenges inside that track.
        </p>
      </div>

      {cards.length === 0 ? (
        <EmptyState
          title="No coding phases available yet"
          description="Published coding phases from your instructors will appear here."
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {cards.map((ph) => {
            const pct = ph.total > 0 ? Math.round((ph.solved / ph.total) * 100) : 0;
            return (
              <Card key={ph.id} className="flex flex-col border-border transition-colors hover:border-primary/40">
                <CardHeader className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-primary">
                      {ph.id === "general" ? (
                        <Code2 className="h-5 w-5" />
                      ) : (
                        <Layers className="h-5 w-5" />
                      )}
                    </span>
                    <Badge
                      variant={
                        ph.difficulty === "hard"
                          ? "destructive"
                          : ph.difficulty === "medium"
                            ? "warning"
                            : ph.difficulty === "easy"
                              ? "success"
                              : "secondary"
                      }
                      className="capitalize"
                    >
                      {ph.difficulty}
                    </Badge>
                  </div>
                  <CardTitle className="pt-1">{ph.name}</CardTitle>
                  {ph.description && (
                    <CardDescription className="line-clamp-2 text-xs">
                      {ph.description}
                    </CardDescription>
                  )}
                </CardHeader>
                <CardContent className="flex-1 space-y-2">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      {ph.total} {ph.total === 1 ? "question" : "questions"}
                    </span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {ph.solved}/{ph.total} solved ({pct}%)
                    </span>
                  </div>
                  <Progress value={pct} className="h-1.5" />
                </CardContent>
                <CardFooter>
                  <Button variant="royal" className="w-full" asChild>
                    <Link href={ph.href}>
                      Open Phase <ArrowRight className="h-4 w-4" />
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
