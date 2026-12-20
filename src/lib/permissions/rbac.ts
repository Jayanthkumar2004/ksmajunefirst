import type { UserRole } from "@/types/domain";

export type Permission =
  | "manage_platform_settings"
  | "manage_admins"
  | "manage_users"
  | "manage_programs"
  | "manage_courses"
  | "manage_modules"
  | "upload_content"
  | "manage_question_bank"
  | "manage_exams"
  | "grade_subjective"
  | "publish_results"
  | "manage_coding_problems"
  | "manage_assignments"
  | "schedule_meetings"
  | "view_audit_logs"
  | "view_all_reports"
  | "monitor_assigned_students"
  | "take_exams"
  | "submit_assignments";

const MATRIX: Record<UserRole, Permission[]> = {
  super_admin: [
    "manage_platform_settings",
    "manage_admins",
    "manage_users",
    "manage_programs",
    "manage_courses",
    "manage_modules",
    "upload_content",
    "manage_question_bank",
    "manage_exams",
    "grade_subjective",
    "publish_results",
    "manage_coding_problems",
    "manage_assignments",
    "schedule_meetings",
    "view_audit_logs",
    "view_all_reports",
    "monitor_assigned_students",
  ],
  admin: [
    "manage_users",
    "manage_programs",
    "manage_courses",
    "manage_modules",
    "upload_content",
    "manage_question_bank",
    "manage_exams",
    "grade_subjective",
    "publish_results",
    "manage_coding_problems",
    "manage_assignments",
    "schedule_meetings",
    "view_all_reports",
    "monitor_assigned_students",
  ],
  instructor: [
    "manage_modules",
    "upload_content",
    "manage_question_bank",
    "manage_exams",
    "grade_subjective",
    "manage_coding_problems",
    "manage_assignments",
    "schedule_meetings",
    "monitor_assigned_students",
  ],
  mentor: ["monitor_assigned_students", "schedule_meetings"],
  student: ["take_exams", "submit_assignments"],
};

export function hasPermission(roles: UserRole[], permission: Permission): boolean {
  return roles.some((role) => MATRIX[role]?.includes(permission) ?? false);
}

export function isStaffRole(roles: UserRole[]): boolean {
  return roles.some((r) => ["super_admin", "admin", "instructor", "mentor"].includes(r));
}
