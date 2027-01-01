import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";
import { mockQuestionCreateSchema } from "@/lib/mock-tests";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bulkActionSchema = z.object({
  action: z.enum(["publish", "archive", "delete"]),
  ids: z.array(z.string().uuid()).min(1),
});

const bulkImportSchema = z.object({
  importQuestions: z.array(mockQuestionCreateSchema).min(1).max(200),
});

export async function GET(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim().slice(0, 120);
  const type = searchParams.get("type") || "all";
  const difficulty = searchParams.get("difficulty") || "all";
  const subject = (searchParams.get("subject") || "").trim();
  const includeInactive = searchParams.get("includeInactive") === "1";

  const admin = createSupabaseAdminClient();
  let query = admin
    .from("questions")
    .select(
      "id, subject, topic, question_type, prompt, code_snippet, difficulty, default_marks, default_negative_marks, correct_answer_text, explanation, is_active, created_at, question_options(id, option_text, is_correct, sort_order)",
      { count: "exact" },
    )
    .order("created_at", { ascending: false });

  if (!includeInactive) query = query.eq("is_active", true);
  if (type !== "all") query = query.eq("question_type", type);
  if (difficulty !== "all") query = query.eq("difficulty", difficulty);
  if (subject) query = query.ilike("subject", `%${subject}%`);
  if (q) query = query.ilike("prompt", `%${q.replace(/[%,()]/g, " ")}%`);

  const [qRes, codingRes] = await Promise.all([
    query.limit(200),
    admin
      .from("coding_problems")
      .select("id, title, difficulty, total_marks, supported_languages, is_published, tags")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  if (qRes.error) {
    return NextResponse.json({ error: qRes.error.message }, { status: 400 });
  }

  return NextResponse.json({
    questions: qRes.data ?? [],
    total: qRes.count ?? 0,
    codingProblems: codingRes.error ? [] : (codingRes.data ?? []),
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const raw = await request.json().catch(() => null);
  const admin = createSupabaseAdminClient();

  // Bulk JSON / CSV-parsed import with duplicate prompt check
  const imp = bulkImportSchema.safeParse(raw);
  if (imp.success) {
    const { data: existingRows } = await admin.from("questions").select("prompt").limit(1000);
    const seen = new Set(
      ((existingRows ?? []) as Array<{ prompt: string }>).map((r) => r.prompt.trim().toLowerCase()),
    );

    let imported = 0;
    let skippedDuplicates = 0;
    for (const q of imp.data.importQuestions) {
      const key = q.prompt.trim().toLowerCase();
      if (seen.has(key)) {
        skippedDuplicates += 1;
        continue;
      }
      const { data: created, error } = await admin
        .from("questions")
        .insert({
          subject: q.subject || null,
          topic: q.topic || null,
          question_type: q.question_type,
          prompt: q.prompt,
          code_snippet: q.code_snippet || null,
          difficulty: q.difficulty,
          default_marks: q.default_marks,
          default_negative_marks: q.default_negative_marks,
          correct_answer_text: q.correct_answer_text || null,
          explanation: q.explanation || null,
          is_active: q.is_active,
          created_by: auth.ctx.userId,
        })
        .select("id")
        .single();

      if (error || !created) continue;
      if (q.options.length > 0) {
        await admin.from("question_options").insert(
          q.options.map((opt, idx) => ({
            question_id: (created as { id: string }).id,
            option_text: opt.option_text,
            is_correct: opt.is_correct,
            sort_order: idx,
          })),
        );
      }
      seen.add(key);
      imported += 1;
    }

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "question.bulk_import",
      entityType: "question",
      metadata: { imported, skippedDuplicates },
    });

    return NextResponse.json({ imported, skippedDuplicates }, { status: 201 });
  }

  // Single question create
  const parsed = mockQuestionCreateSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const d = parsed.data;
  const { data: created, error } = await admin
    .from("questions")
    .insert({
      subject: d.subject || null,
      topic: d.topic || null,
      question_type: d.question_type,
      prompt: d.prompt,
      code_snippet: d.code_snippet || null,
      difficulty: d.difficulty,
      default_marks: d.default_marks,
      default_negative_marks: d.default_negative_marks,
      correct_answer_text: d.correct_answer_text || null,
      explanation: d.explanation || null,
      is_active: d.is_active,
      created_by: auth.ctx.userId,
    })
    .select("id, subject, topic, question_type, prompt, difficulty, default_marks, default_negative_marks, is_active, created_at")
    .single();

  if (error || !created) {
    return NextResponse.json({ error: error?.message || "Could not create question" }, { status: 400 });
  }

  if (d.options.length > 0) {
    await admin.from("question_options").insert(
      d.options.map((opt, idx) => ({
        question_id: (created as { id: string }).id,
        option_text: opt.option_text,
        is_correct: opt.is_correct,
        sort_order: idx,
      })),
    );
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "question.create",
    entityType: "question",
    entityId: (created as { id: string }).id,
    newValues: { subject: d.subject, question_type: d.question_type, difficulty: d.difficulty },
  });

  return NextResponse.json({ question: created }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  const parsed = bulkActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid bulk action payload" }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const isActive = parsed.data.action === "publish";
  const { error } = await admin
    .from("questions")
    .update({ is_active: isActive })
    .in("id", parsed.data.ids);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: `question.bulk_${parsed.data.action}`,
    entityType: "question",
    metadata: { count: parsed.data.ids.length },
  });

  return NextResponse.json({ ok: true, updated: parsed.data.ids.length });
}
