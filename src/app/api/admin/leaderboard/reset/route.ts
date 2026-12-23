import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import crypto from "crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireApiRoles, writeAuditLog } from "@/lib/services/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const resetSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("single"),
    studentId: z.string().uuid("Invalid student ID"),
    reason: z.string().trim().max(300).optional(),
  }),
  z.object({
    mode: z.literal("all"),
    reason: z.string().trim().max(300).optional(),
  }),
]);

export async function POST(request: NextRequest) {
  const auth = await requireApiRoles(["super_admin", "admin"]);
  if ("response" in auth) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid request payload" },
      { status: 400 },
    );
  }

  const admin = createSupabaseAdminClient();
  const payload = parsed.data;
  const resetBatchId = crypto.randomUUID().slice(0, 8);
  const reason = payload.reason || "Leaderboard points reset to 0 by admin";

  if (payload.mode === "single") {
    const { data: profile } = await admin
      .from("profiles")
      .select("id, full_name, email")
      .eq("id", payload.studentId)
      .maybeSingle();

    if (!profile) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const { data: txRows, error: txErr } = await admin
      .from("point_transactions")
      .select("points")
      .eq("student_id", payload.studentId);

    if (txErr) {
      return NextResponse.json({ error: txErr.message }, { status: 400 });
    }

    const currentTotal = ((txRows ?? []) as Array<{ points: number }>).reduce(
      (sum, row) => sum + (Number(row.points) || 0),
      0,
    );

    if (currentTotal === 0) {
      return NextResponse.json({
        ok: true,
        resetCount: 0,
        totalPointsCleared: 0,
        message: `${profile.full_name} already has 0 points.`,
      });
    }

    // Insert a single immutable offsetting ledger entry so:
    // 1. SUM(points) becomes exactly 0 immediately in get_leaderboard() & dashboards.
    // 2. Old idempotency keys stay intact, preventing old points from ever being re-awarded.
    // 3. No exams, coding submissions, assignments, badges, or progress records are deleted.
    const { error: insErr } = await admin.from("point_transactions").insert({
      student_id: payload.studentId,
      event_type: "admin_points_reset",
      points: -currentTotal,
      idempotency_key: `admin_reset:${payload.studentId}:${Date.now()}:${resetBatchId}`,
      reference_type: "admin_reset",
      description: reason,
    });

    if (insErr) {
      return NextResponse.json({ error: insErr.message }, { status: 400 });
    }

    await writeAuditLog({
      actorId: auth.ctx.userId,
      action: "LEADERBOARD_POINTS_RESET_SINGLE",
      entityType: "point_transactions",
      entityId: payload.studentId,
      previousValues: { student_name: profile.full_name, total_points: currentTotal },
      newValues: { total_points: 0, offset_points: -currentTotal, reason },
    });

    return NextResponse.json({
      ok: true,
      resetCount: 1,
      totalPointsCleared: currentTotal,
      message: `Reset ${profile.full_name}'s points from ${currentTotal} to 0.`,
    });
  }

  // Mode: "all" — reset every student whose current ledger sum is non-zero.
  const { data: allTx, error: allErr } = await admin
    .from("point_transactions")
    .select("student_id, points");

  if (allErr) {
    return NextResponse.json({ error: allErr.message }, { status: 400 });
  }

  const sums = new Map<string, number>();
  for (const row of (allTx ?? []) as Array<{ student_id: string; points: number }>) {
    sums.set(row.student_id, (sums.get(row.student_id) ?? 0) + (Number(row.points) || 0));
  }

  const nowTs = Date.now();
  const offsetRows: Array<{
    student_id: string;
    event_type: string;
    points: number;
    idempotency_key: string;
    reference_type: string;
    description: string;
  }> = [];
  let totalPointsCleared = 0;

  for (const [studentId, total] of Array.from(sums.entries())) {
    if (total !== 0) {
      offsetRows.push({
        student_id: studentId,
        event_type: "admin_points_reset",
        points: -total,
        idempotency_key: `admin_reset_all:${studentId}:${nowTs}:${resetBatchId}`,
        reference_type: "admin_reset",
        description: reason,
      });
      totalPointsCleared += total;
    }
  }

  if (offsetRows.length > 0) {
    const { error: bulkErr } = await admin.from("point_transactions").insert(offsetRows);
    if (bulkErr) {
      return NextResponse.json({ error: bulkErr.message }, { status: 400 });
    }
  }

  await writeAuditLog({
    actorId: auth.ctx.userId,
    action: "LEADERBOARD_POINTS_RESET_ALL",
    entityType: "point_transactions",
    entityId: null,
    previousValues: { affected_students: offsetRows.length, total_points_cleared: totalPointsCleared },
    newValues: { total_points: 0, reason },
  });

  return NextResponse.json({
    ok: true,
    resetCount: offsetRows.length,
    totalPointsCleared,
    message:
      offsetRows.length > 0
        ? `Reset leaderboard points to 0 for ${offsetRows.length} student(s).`
        : "All students already have 0 points.",
  });
}
