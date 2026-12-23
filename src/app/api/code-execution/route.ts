import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { getCodeExecutionService } from "@/lib/services/code-execution";
import { isSupabaseAdminConfigured } from "@/lib/env";
import { checkRateLimit } from "@/lib/services/rate-limit";
import { syncStudentStreakInDb } from "@/lib/streaks-server";
import { codeRunSchema } from "@/lib/validations/schemas";
import type { ExecutionVerdict } from "@/types/domain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const limitPerMin = Number(process.env.CODE_EXECUTION_RATE_LIMIT_PER_MIN || 10);
  const rl = checkRateLimit(`code-exec:${user.id}`, limitPerMin, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait before running code again." },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = codeRunSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid request payload" },
      { status: 400 },
    );
  }

  const { problemId, language, sourceCode, customInput, mode, examAttemptId } = parsed.data;
  const executor = getCodeExecutionService();

  if (!executor.isConfigured()) {
    return NextResponse.json(
      {
        verdict: "provider_unconfigured" as ExecutionVerdict,
        message:
          "Code execution provider is not configured on this server. Set CODE_EXECUTION_PROVIDER and JUDGE0_BASE_URL (plus RapidAPI credentials if applicable) in .env.local.",
        passedTests: 0,
        totalTests: 0,
        scoreAwarded: 0,
        results: [],
      },
      { status: 503 },
    );
  }

  const hasAdminKey = isSupabaseAdminConfigured();

  // For Run mode, read published problem metadata using the authenticated user's RLS client
  // so Run Code works even if SUPABASE_SERVICE_ROLE_KEY hasn't been configured yet.
  const problemReader = hasAdminKey ? createSupabaseAdminClient() : supabase;
  let probRes = await problemReader
    .from("coding_problems")
    .select("id, title, supported_languages, time_limit_seconds, memory_limit_kb, total_marks, is_published, is_enabled, deleted_at, phase_id")
    .eq("id", problemId)
    .single();

  if (isMissingSchemaError(probRes.error)) {
    probRes = (await problemReader
      .from("coding_problems")
      .select("id, title, supported_languages, time_limit_seconds, memory_limit_kb, total_marks, is_published")
      .eq("id", problemId)
      .single()) as typeof probRes;
  }

  const problem = probRes.data as {
    id: string;
    title: string;
    supported_languages: string[];
    time_limit_seconds: number;
    memory_limit_kb: number;
    total_marks: number;
    is_published: boolean;
    is_enabled?: boolean;
    deleted_at?: string | null;
    phase_id?: string | null;
  } | null;
  const probErr = probRes.error;

  if (probErr || !problem || !problem.is_published || problem.is_enabled === false || problem.deleted_at) {
    return NextResponse.json(
      { error: probErr?.message || "Coding problem not found or unavailable" },
      { status: probErr?.code === "42501" ? 403 : 404 },
    );
  }

  if (problem.phase_id) {
    const { data: phase } = await problemReader
      .from("coding_phases")
      .select("is_enabled, is_published, deleted_at")
      .eq("id", problem.phase_id)
      .maybeSingle();
    if (phase && (!phase.is_enabled || !phase.is_published || phase.deleted_at)) {
      return NextResponse.json({ error: "This coding phase is currently unavailable." }, { status: 403 });
    }
  }

  if (!problem.supported_languages.includes(language)) {
    return NextResponse.json(
      { error: `Language '${language}' is not allowed for this problem.` },
      { status: 400 },
    );
  }

  if (mode === "run") {
    const result = await executor.execute({
      language,
      sourceCode,
      stdin: customInput ?? "",
      timeLimitSeconds: Number(problem.time_limit_seconds),
      memoryLimitKb: problem.memory_limit_kb,
    });
    return NextResponse.json({
      verdict: result.verdict,
      stdout: result.stdout,
      stderr: result.stderr,
      compileOutput: result.compileOutput,
      executionTimeMs: result.executionTimeMs,
      memoryKb: result.memoryKb,
      message: result.message,
    });
  }

  // Submit mode: requires SUPABASE_SERVICE_ROLE_KEY so hidden test cases NEVER touch browser RLS
  // and submissions/points are written authoritatively server-side.
  if (!hasAdminKey) {
    return NextResponse.json(
      {
        verdict: "provider_unconfigured" as ExecutionVerdict,
        message:
          "SUPABASE_SERVICE_ROLE_KEY is required in .env.local to evaluate hidden test cases and record graded submissions. Use 'Run Code' for custom input testing right now.",
        passedTests: 0,
        totalTests: 0,
        scoreAwarded: 0,
        results: [],
      },
      { status: 503 },
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: testCases } = await admin
    .from("coding_test_cases")
    .select("id, input_data, expected_output, is_hidden, weight, sort_order")
    .eq("problem_id", problemId)
    .order("sort_order");

  const cases = (testCases ?? []) as Array<{
    id: string;
    input_data: string;
    expected_output: string;
    is_hidden: boolean;
    weight: number;
  }>;

  if (cases.length === 0) {
    return NextResponse.json({ error: "No test cases configured for this problem." }, { status: 400 });
  }

  let passedTests = 0;
  let totalWeight = 0;
  let earnedWeight = 0;
  let overallVerdict: ExecutionVerdict = "accepted";
  let maxTimeMs = 0;
  let maxMemKb = 0;

  // Public feedback MUST NEVER expose hidden test inputs or expected outputs!
  const publicFeedback: Array<{
    index: number;
    isHidden: boolean;
    verdict: ExecutionVerdict;
    executionTimeMs: number | null;
    stdout?: string | null;
    expectedOutput?: string | null;
    stderr?: string | null;
    compileOutput?: string | null;
  }> = [];

  for (let i = 0; i < cases.length; i++) {
    const tc = cases[i]!;
    totalWeight += Number(tc.weight);

    const exec = await executor.execute({
      language,
      sourceCode,
      stdin: tc.input_data,
      expectedOutput: tc.expected_output,
      timeLimitSeconds: Number(problem.time_limit_seconds),
      memoryLimitKb: problem.memory_limit_kb,
    });

    if (exec.executionTimeMs && exec.executionTimeMs > maxTimeMs) maxTimeMs = exec.executionTimeMs;
    if (exec.memoryKb && exec.memoryKb > maxMemKb) maxMemKb = exec.memoryKb;

    const passed = exec.verdict === "accepted";
    if (passed) {
      passedTests += 1;
      earnedWeight += Number(tc.weight);
    } else if (overallVerdict === "accepted") {
      overallVerdict = exec.verdict;
    }

    publicFeedback.push({
      index: i + 1,
      isHidden: tc.is_hidden,
      verdict: exec.verdict,
      executionTimeMs: exec.executionTimeMs,
      ...(tc.is_hidden
        ? {}
        : {
            stdout: exec.stdout,
            expectedOutput: tc.expected_output,
            stderr: exec.stderr,
            compileOutput: exec.compileOutput,
          }),
    });

    if (exec.verdict === "compilation_error" || exec.verdict === "provider_unconfigured") {
      break;
    }
  }

  const scoreAwarded =
    totalWeight > 0 ? Number(((earnedWeight / totalWeight) * Number(problem.total_marks)).toFixed(2)) : 0;

  const { data: submission } = await admin
    .from("coding_submissions")
    .insert({
      problem_id: problemId,
      student_id: user.id,
      exam_attempt_id: examAttemptId ?? null,
      language,
      source_code: sourceCode,
      verdict: overallVerdict,
      passed_tests: passedTests,
      total_tests: cases.length,
      score_awarded: scoreAwarded,
      execution_time_ms: maxTimeMs || null,
      memory_kb: maxMemKb || null,
      public_feedback: publicFeedback,
    })
    .select("id")
    .single();

  if (overallVerdict === "accepted") {
    // Award immutable points once per solved problem using unique idempotency key.
    await admin.rpc("award_points", {
      p_student_id: user.id,
      p_event_type: "correct_coding",
      p_points: 25,
      p_idempotency_key: `coding_accepted:${user.id}:${problemId}`,
      p_reference_type: "coding_problem",
      p_reference_id: problemId,
      p_description: `Accepted solution for: ${problem.title}`,
    });
  }

  await syncStudentStreakInDb(admin, user.id);

  return NextResponse.json({
    submissionId: submission?.id ?? null,
    verdict: overallVerdict,
    passedTests,
    totalTests: cases.length,
    scoreAwarded,
    executionTimeMs: maxTimeMs || null,
    memoryKb: maxMemKb || null,
    results: publicFeedback,
  });
}
