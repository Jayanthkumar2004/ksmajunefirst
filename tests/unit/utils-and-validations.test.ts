import { describe, expect, it } from "vitest";
import { buildCsv, escapeCsvCell, getPaginationRange, safeSlug } from "@/lib/utils";
import { hasPermission } from "@/lib/permissions/rbac";
import { checkRateLimit } from "@/lib/services/rate-limit";
import { codeRunSchema, examSchema, registerSchema } from "@/lib/validations/schemas";

describe("CSV export safety", () => {
  it("neutralizes formula injection characters", () => {
    expect(escapeCsvCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell("+1+1")).toBe("'+1+1");
    expect(escapeCsvCell("-2")).toBe("'-2");
    expect(escapeCsvCell("@cmd")).toBe("'@cmd");
  });

  it("quotes commas and escapes double quotes", () => {
    expect(escapeCsvCell('Hello, "World"')).toBe('"Hello, ""World"""');
    const csv = buildCsv(["Name", "Note"], [["Aarav", "Line, 1"]]);
    expect(csv).toBe('Name,Note\r\nAarav,"Line, 1"');
  });
});

describe("Pagination and slug helpers", () => {
  it("computes clamped Supabase range bounds", () => {
    expect(getPaginationRange(1, 20)).toEqual({ from: 0, to: 19 });
    expect(getPaginationRange(3, 10)).toEqual({ from: 20, to: 29 });
    expect(getPaginationRange(0, 500)).toEqual({ from: 0, to: 99 });
  });

  it("creates clean URL slugs", () => {
    expect(safeSlug("Python & DSA Basics 2026!")).toBe("python-dsa-basics-2026");
  });
});

describe("RBAC permissions matrix", () => {
  it("denies admin privileges to students", () => {
    expect(hasPermission(["student"], "manage_exams")).toBe(false);
    expect(hasPermission(["student"], "view_audit_logs")).toBe(false);
    expect(hasPermission(["student"], "take_exams")).toBe(true);
  });

  it("restricts audit logs and admin management to super_admin", () => {
    expect(hasPermission(["admin"], "view_audit_logs")).toBe(false);
    expect(hasPermission(["admin"], "manage_admins")).toBe(false);
    expect(hasPermission(["super_admin"], "view_audit_logs")).toBe(true);
    expect(hasPermission(["super_admin"], "manage_admins")).toBe(true);
  });

  it("grants instructors course/exam capabilities without platform settings", () => {
    expect(hasPermission(["instructor"], "manage_exams")).toBe(true);
    expect(hasPermission(["instructor"], "manage_platform_settings")).toBe(false);
  });
});

describe("Validation schemas", () => {
  it("enforces strong registration passwords and confirmation match", () => {
    const ok = registerSchema.safeParse({
      fullName: "Aarav Sharma",
      email: "aarav@example.com",
      password: "Password1",
      confirmPassword: "Password1",
    });
    expect(ok.success).toBe(true);

    const mismatch = registerSchema.safeParse({
      fullName: "Aarav Sharma",
      email: "aarav@example.com",
      password: "Password1",
      confirmPassword: "Password2",
    });
    expect(mismatch.success).toBe(false);
  });

  it("validates allowed coding languages and rejects unsupported ones", () => {
    const bad = codeRunSchema.safeParse({
      problemId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaa01",
      language: "bash",
      sourceCode: "echo hi",
      mode: "run",
    });
    expect(bad.success).toBe(false);
  });

  it("validates exam configuration bounds", () => {
    const ok = examSchema.safeParse({
      title: "Weekly Test",
      examType: "weekly_test",
      courseId: "33333333-3333-3333-3333-333333333301",
      totalMarks: 50,
      passingMarks: 20,
      durationMinutes: 45,
    });
    expect(ok.success).toBe(true);
  });
});

describe("Rate limiter", () => {
  it("blocks requests exceeding the configured window limit", () => {
    const key = `test-rl-${Date.now()}`;
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(false);
  });
});
