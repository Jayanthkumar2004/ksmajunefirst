import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireRole } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { isCodeExecutionConfigured } from "@/lib/env";
import { CodingWorkspace } from "@/components/coding/coding-workspace";
import type { CodingLanguage } from "@/types/domain";

export const dynamic = "force-dynamic";

export default async function SolveCodingProblemPage({ params }: { params: { problemId: string } }) {
  const session = await requireRole(["super_admin", "admin", "student"]);
  const supabase = createSupabaseServerClient();

  let probRes = await supabase
    .from("coding_problems")
    .select(
      "id, title, description, input_format, output_format, constraints, sample_input, sample_output, explanation, difficulty, total_marks, supported_languages, starter_code, is_published, is_enabled, deleted_at, phase_id",
    )
    .eq("id", params.problemId)
    .single();

  if (isMissingSchemaError(probRes.error)) {
    probRes = (await supabase
      .from("coding_problems")
      .select(
        "id, title, description, input_format, output_format, constraints, sample_input, sample_output, explanation, difficulty, total_marks, supported_languages, starter_code, is_published",
      )
      .eq("id", params.problemId)
      .single()) as typeof probRes;
  }

  const histRes = await supabase
    .from("coding_submissions")
    .select("id, language, verdict, passed_tests, total_tests, score_awarded, submitted_at")
    .eq("problem_id", params.problemId)
    .eq("student_id", session.userId)
    .order("submitted_at", { ascending: false })
    .limit(10);

  const probData = probRes.data as {
    is_published?: boolean;
    is_enabled?: boolean;
    deleted_at?: string | null;
    phase_id?: string | null;
  } | null;

  if (!probData || probData.is_published === false || probData.is_enabled === false || probData.deleted_at) {
    notFound();
  }

  if (probData.phase_id) {
    const { data: phase } = await supabase
      .from("coding_phases")
      .select("is_enabled, is_published, deleted_at")
      .eq("id", probData.phase_id)
      .maybeSingle();
    if (phase && (!phase.is_enabled || !phase.is_published || phase.deleted_at)) {
      notFound();
    }
  }

  const backHref = probData.phase_id
    ? `/student/coding/phases/${probData.phase_id}`
    : "/student/coding/phases/general";

  return (
    <div className="space-y-4">
      <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Phase Questions
      </Link>
      <CodingWorkspace
        problem={
          probRes.data as {
            id: string;
            title: string;
            description: string;
            input_format: string | null;
            output_format: string | null;
            constraints: string | null;
            sample_input: string | null;
            sample_output: string | null;
            explanation: string | null;
            difficulty: string;
            total_marks: number;
            supported_languages: CodingLanguage[];
            starter_code: Record<string, string>;
          }
        }
        providerConfigured={isCodeExecutionConfigured()}
        initialHistory={(histRes.data ?? []) as Array<{
          id: string;
          language: string;
          verdict: string;
          passed_tests: number;
          total_tests: number;
          score_awarded: number;
          submitted_at: string;
        }>}
      />
    </div>
  );
}
