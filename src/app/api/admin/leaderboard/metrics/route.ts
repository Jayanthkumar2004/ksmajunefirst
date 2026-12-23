import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isMissingSchemaError } from "@/lib/supabase/schema-compat";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const metricEnum = z.enum(["points", "avg_exam_percentage", "coding_solved"]);

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add_points"),
    studentId: z.string().uuid(),
    amount: z.number().int().min(1, "Enter a positive integer").max(100000),
    description: z.string().trim().max(240).optional(),
  }),
  z.object({
    action: z.literal("set_metric"),
    studentId: z.string().uuid(),
    metric: metricEnum,
    value: z.number().min(0),
    notes: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("reset_single"),
    studentId: z.string().uuid(),
    metric: metricEnum,
  }),
  z.object({
    action: z.literal("reset_all"),
    metric: metricEnum,
  }),
  z.object({
    action: z.literal("remove_override"),
    studentId: z.string().uuid(),
    metric: metricEnum,
  }),
  z.object({
    action: z.literal("delete_manual_point"),
    transactionId: z.string().uuid(),
  }),
]);

function metricColumn(metric: z.infer<typeof metricEnum>):
  | "points_override"
  | "avg_exam_percentage_override"
  | "coding_solved_override" {
  if (metric === "points") return "points_override";
  if (metric === "avg_exam_percentage") return "avg_exam_percentage_override";
  return "coding_solved_override";
}

function metricLabel(metric: z.infer<typeof metricEnum>): string {
  if (metric === "points") return "Points";
  if (metric === "avg_exam_percentage") return "Average Exam %";
  return "Coding Solved";
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Validation failed" },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  const payload = parsed.data;

  // ---------------------------------------------------------------------------
  // 1. Delete a manually added admin bonus points transaction
  // ---------------------------------------------------------------------------
  if (payload.action === "delete_manual_point") {
    const { data: tx } = await admin
      .from("point_transactions")
      .select("id, student_id, event_type, points, description")
      .eq("id", payload.transactionId)
      .maybeSingle();

    if (!tx) {
      return NextResponse.json({ error: "Point entry not found" }, { status: 404 });
    }
    if (tx.event_type !== "admin_bonus" && tx.event_type !== "admin_points_reset") {
      return NextResponse.json(
        { error: "Only manually added admin point entries or resets can be deleted." },
        { status: 400 },
      );
    }

    const { error: delErr } = await admin
      .from("point_transactions")
      .delete()
      .eq("id", payload.transactionId);

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 400 });
    }

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "LEADERBOARD_MANUAL_POINT_DELETED",
      entityType: "point_transactions",
      entityId: payload.transactionId,
      previousValues: tx,
    });

    return NextResponse.json({ ok: true, message: "Manual points entry deleted." });
  }

  // ---------------------------------------------------------------------------
  // 2. Add positive bonus points to an individual student
  // ---------------------------------------------------------------------------
  if (payload.action === "add_points") {
    const { data: student } = await admin
      .from("profiles")
      .select("id, full_name")
      .eq("id", payload.studentId)
      .maybeSingle();
    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const { data: inserted, error: insErr } = await admin
      .from("point_transactions")
      .insert({
        student_id: payload.studentId,
        event_type: "admin_bonus",
        points: payload.amount,
        idempotency_key: `admin_bonus:${payload.studentId}:${Date.now()}:${crypto.randomUUID().slice(0, 8)}`,
        reference_type: "admin_bonus",
        description: payload.description || "Manual bonus points added by admin",
      })
      .select("id, student_id, points, event_type, description, created_at")
      .single();

    if (insErr) {
      return NextResponse.json({ error: insErr.message }, { status: 400 });
    }

    // If student currently has a points override active, keep it synchronized by adding amount.
    const { data: lmo } = await admin
      .from("leaderboard_metric_overrides")
      .select("points_override")
      .eq("student_id", payload.studentId)
      .maybeSingle();

    if (lmo && lmo.points_override !== null && lmo.points_override !== undefined) {
      await admin
        .from("leaderboard_metric_overrides")
        .update({
          points_override: Number(lmo.points_override) + payload.amount,
          updated_by: auth.ctx.userId,
        })
        .eq("student_id", payload.studentId);
    }

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "LEADERBOARD_POINTS_ADDED",
      entityType: "point_transactions",
      entityId: payload.studentId,
      newValues: { amount: payload.amount, description: payload.description },
    });

    return NextResponse.json({
      ok: true,
      transaction: inserted,
      message: `Added +${payload.amount} points to ${student.full_name}.`,
    });
  }

  // ---------------------------------------------------------------------------
  // 3. Validate numeric constraints for set_metric
  // ---------------------------------------------------------------------------
  if (payload.action === "set_metric") {
    if (payload.metric === "points" && (!Number.isInteger(payload.value) || payload.value < 0)) {
      return NextResponse.json({ error: "Points must be a non-negative whole number." }, { status: 400 });
    }
    if (payload.metric === "avg_exam_percentage" && (payload.value < 0 || payload.value > 100)) {
      return NextResponse.json(
        { error: "Average Exam % must be between 0 and 100." },
        { status: 400 },
      );
    }
    if (
      payload.metric === "coding_solved" &&
      (!Number.isInteger(payload.value) || payload.value < 0)
    ) {
      return NextResponse.json(
        { error: "Coding Solved must be a non-negative whole number." },
        { status: 400 },
      );
    }

    const col = metricColumn(payload.metric);
    const rounded =
      payload.metric === "avg_exam_percentage"
        ? Number(payload.value.toFixed(2))
        : Math.round(payload.value);

    const { error } = await admin.from("leaderboard_metric_overrides").upsert(
      {
        student_id: payload.studentId,
        [col]: rounded,
        updated_by: auth.ctx.userId,
        notes: payload.notes || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "student_id" },
    );

    if (error) {
      if (isMissingSchemaError(error)) {
        return NextResponse.json(
          {
            error:
              "Run migration 0014_leaderboard_metric_overrides.sql in Supabase SQL Editor first.",
          },
          { status: 503 },
        );
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "LEADERBOARD_METRIC_SET",
      entityType: "leaderboard_metric_overrides",
      entityId: payload.studentId,
      newValues: { metric: payload.metric, value: rounded },
    });

    return NextResponse.json({
      ok: true,
      message: `${metricLabel(payload.metric)} updated to ${rounded}.`,
    });
  }

  // ---------------------------------------------------------------------------
  // 4. Reset single student's metric to 0 (independent, reversible)
  // ---------------------------------------------------------------------------
  if (payload.action === "reset_single") {
    const col = metricColumn(payload.metric);
    const { error } = await admin.from("leaderboard_metric_overrides").upsert(
      {
        student_id: payload.studentId,
        [col]: 0,
        updated_by: auth.ctx.userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "student_id" },
    );

    if (error) {
      if (isMissingSchemaError(error)) {
        return NextResponse.json(
          {
            error:
              "Run migration 0014_leaderboard_metric_overrides.sql in Supabase SQL Editor first.",
          },
          { status: 503 },
        );
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "LEADERBOARD_METRIC_RESET_SINGLE",
      entityType: "leaderboard_metric_overrides",
      entityId: payload.studentId,
      newValues: { metric: payload.metric, value: 0 },
    });

    return NextResponse.json({
      ok: true,
      message: `${metricLabel(payload.metric)} reset to 0.`,
    });
  }

  // ---------------------------------------------------------------------------
  // 5. Reset ALL active students for ONE SINGLE metric ONLY
  // ---------------------------------------------------------------------------
  if (payload.action === "reset_all") {
    const { data: roleRows, error: roleErr } = await admin
      .from("user_roles")
      .select("user_id")
      .eq("role", "student");
    if (roleErr) return NextResponse.json({ error: roleErr.message }, { status: 400 });

    const studentIds = ((roleRows ?? []) as Array<{ user_id: string }>).map((r) => r.user_id);
    if (studentIds.length === 0) {
      return NextResponse.json({ ok: true, resetCount: 0, message: "No students found." });
    }

    const col = metricColumn(payload.metric);
    const nowIso = new Date().toISOString();
    const upsertRows = studentIds.map((studentId) => ({
      student_id: studentId,
      [col]: 0,
      updated_by: auth.ctx.userId,
      updated_at: nowIso,
    }));

    const { error } = await admin
      .from("leaderboard_metric_overrides")
      .upsert(upsertRows, { onConflict: "student_id" });

    if (error) {
      if (isMissingSchemaError(error)) {
        return NextResponse.json(
          {
            error:
              "Run migration 0014_leaderboard_metric_overrides.sql in Supabase SQL Editor first.",
          },
          { status: 503 },
        );
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "LEADERBOARD_METRIC_RESET_ALL",
      entityType: "leaderboard_metric_overrides",
      entityId: null,
      newValues: { metric: payload.metric, value: 0, affected_students: studentIds.length },
    });

    return NextResponse.json({
      ok: true,
      resetCount: studentIds.length,
      message: `${metricLabel(payload.metric)} reset to 0 for ${studentIds.length} student(s).`,
    });
  }

  // ---------------------------------------------------------------------------
  // 6. Remove manual override -> immediately restores automatic calculation
  // ---------------------------------------------------------------------------
  if (payload.action === "remove_override") {
    const col = metricColumn(payload.metric);
    const { error } = await admin
      .from("leaderboard_metric_overrides")
      .update({
        [col]: null,
        updated_by: auth.ctx.userId,
        updated_at: new Date().toISOString(),
      })
      .eq("student_id", payload.studentId);

    if (error) {
      if (isMissingSchemaError(error)) {
        return NextResponse.json(
          {
            error:
              "Run migration 0014_leaderboard_metric_overrides.sql in Supabase SQL Editor first.",
          },
          { status: 503 },
        );
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "LEADERBOARD_OVERRIDE_REMOVED",
      entityType: "leaderboard_metric_overrides",
      entityId: payload.studentId,
      newValues: { metric: payload.metric, restored_to_auto: true },
    });

    return NextResponse.json({
      ok: true,
      message: `${metricLabel(payload.metric)} restored to automatic calculation.`,
    });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
