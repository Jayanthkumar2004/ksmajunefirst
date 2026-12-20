import Link from "next/link";
import { ArrowRight, Code2 } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/dashboard/empty-state";

export const dynamic = "force-dynamic";

export default async function StudentCodingPage() {
  await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  const { data } = await supabase
    .from("coding_problems")
    .select("id, title, difficulty, total_marks, tags, supported_languages")
    .eq("is_published", true)
    .order("created_at", { ascending: false });

  const problems = (data ?? []) as Array<{
    id: string;
    title: string;
    difficulty: string;
    total_marks: number;
    tags: string[];
    supported_languages: string[];
  }>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-heading text-2xl font-bold text-royal-950">Coding Practice & Judge</h2>
        <p className="text-sm text-muted-foreground">
          Solve algorithmic challenges in Python, Java, C, C++, and JavaScript via an isolated Judge0 sandbox.
        </p>
      </div>
      {problems.length === 0 ? (
        <EmptyState
          title="No coding problems published yet"
          description="Published challenges from your instructors will appear here."
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {problems.map((p) => (
            <Card key={p.id} className="flex flex-col border-royal-100/80">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <Code2 className="h-5 w-5 text-royal-600" />
                  <Badge variant={p.difficulty === "hard" ? "destructive" : p.difficulty === "medium" ? "warning" : "success"}>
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
                    Solve Problem <ArrowRight className="h-4 w-4" />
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
