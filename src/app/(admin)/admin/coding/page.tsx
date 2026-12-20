import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isCodeExecutionConfigured } from "@/lib/env";
import { Badge } from "@/components/ui/badge";
import {
  AdminCodingManager,
  type AdminCodingProblemRow,
} from "@/components/forms/admin-coding-manager";

export const dynamic = "force-dynamic";

export default async function AdminCodingPage() {
  await requireRole(["super_admin", "admin", "instructor"]);
  const supabase = createSupabaseServerClient();

  const { data } = await supabase
    .from("coding_problems")
    .select(
      "id, title, slug, description, input_format, output_format, constraints, sample_input, sample_output, explanation, difficulty, total_marks, supported_languages, tags, is_published, time_limit_seconds, memory_limit_kb, starter_code, coding_test_cases(id, input_data, expected_output, is_hidden, weight, sort_order)",
    )
    .order("created_at", { ascending: false });

  const problems = (data ?? []) as unknown as AdminCodingProblemRow[];
  const configured = isCodeExecutionConfigured();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-heading text-2xl font-bold text-royal-950">Coding Challenges & Test Cases</h2>
          <p className="text-sm text-muted-foreground">
            Hidden test cases are blocked from students via Supabase RLS and evaluated strictly server-side.
          </p>
        </div>
        <Badge variant={configured ? "success" : "warning"}>
          Judge0 Provider: {configured ? "Configured" : "Not Configured"}
        </Badge>
      </div>

      <AdminCodingManager initialProblems={problems} />
    </div>
  );
}
