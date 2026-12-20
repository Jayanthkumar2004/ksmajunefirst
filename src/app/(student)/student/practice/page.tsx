import Link from "next/link";
import { ListChecks, Timer } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

const PRACTICE_CATEGORIES = [
  "Aptitude",
  "Logical Reasoning",
  "Quantitative Ability",
  "Verbal Ability",
  "Communication",
  "Python",
  "Java",
  "C Programming",
  "C++",
  "Data Structures",
  "Algorithms",
  "SQL",
  "HTML/CSS",
  "JavaScript",
  "Full Stack",
  "AI and ML",
];

export default async function StudentPracticePage() {
  await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const { data } = await supabase
    .from("practice_sets")
    .select("id, title, category, description, difficulty, is_daily_challenge, time_limit_minutes, question_ids")
    .eq("is_published", true)
    .order("is_daily_challenge", { ascending: false });

  const sets = (data ?? []) as Array<{
    id: string;
    title: string;
    category: string;
    description: string | null;
    difficulty: string;
    is_daily_challenge: boolean;
    time_limit_minutes: number | null;
    question_ids: string[] | null;
  }>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Practice Center</h2>
        <p className="text-sm text-muted-foreground">
          Topic-wise drills, daily challenges, and coding practice sprints.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {PRACTICE_CATEGORIES.map((cat) => (
          <Badge key={cat} variant="outline" className="bg-surface px-3 py-1 text-xs">
            {cat}
          </Badge>
        ))}
      </div>

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {sets.map((s) => (
          <Card key={s.id} className="flex flex-col border-royal-100/80">
            <CardHeader>
              <div className="flex items-center justify-between">
                <Badge variant={s.is_daily_challenge ? "default" : "secondary"}>
                  {s.is_daily_challenge ? "Daily Challenge" : s.category}
                </Badge>
                <Badge variant="outline" className="capitalize">{s.difficulty}</Badge>
              </div>
              <CardTitle className="mt-2">{s.title}</CardTitle>
              <CardDescription>{s.description}</CardDescription>
            </CardHeader>
            <CardContent className="flex-1 space-y-1 text-xs text-muted-foreground">
              <div>
                {s.time_limit_minutes ? (
                  <span className="flex items-center gap-1"><Timer className="h-3.5 w-3.5" /> {s.time_limit_minutes} min timed</span>
                ) : (
                  "Untimed practice"
                )}
              </div>
              <div>{(s.question_ids ?? []).length} question(s)</div>
            </CardContent>
            <CardFooter>
              <Button variant="royal" className="w-full" asChild>
                <Link href={`/student/practice/${s.id}`}>
                  <ListChecks className="h-4 w-4" /> Start Practice
                </Link>
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  );
}
