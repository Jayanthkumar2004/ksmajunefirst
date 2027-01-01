export const NOTIFICATION_TYPES = [
  "announcement",
  "exam",
  "mock_test",
  "coding_practice",
  "assignment",
  "important_notice",
  "result",
  "placement",
  "maintenance",
] as const;

export type SmartNotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_TYPE_LABELS: Record<string, string> = {
  announcement: "General Announcement",
  exam: "Exam Notification",
  mock_test: "Mock Test Notification",
  coding_practice: "Coding Practice",
  assignment: "Assignment",
  important_notice: "Important Notice",
  result: "Result Announcement",
  placement: "Placement Update",
  maintenance: "Maintenance Notice",
};

export const NOTIFICATION_PRIORITIES = ["normal", "important", "urgent"] as const;
export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number];

export const PRIORITY_LABELS: Record<NotificationPriority, string> = {
  normal: "Normal",
  important: "Important",
  urgent: "Urgent",
};

export const EXPIRY_PRESETS = [
  { key: "24h", label: "24 Hours (Default)", hours: 24 },
  { key: "2d", label: "2 Days", hours: 48 },
  { key: "3d", label: "3 Days", hours: 72 },
  { key: "5d", label: "5 Days", hours: 120 },
  { key: "7d", label: "7 Days", hours: 168 },
  { key: "15d", label: "15 Days", hours: 360 },
  { key: "30d", label: "30 Days", hours: 720 },
  { key: "custom", label: "Custom Duration", hours: 0 },
] as const;

export type ExpiryPresetKey = (typeof EXPIRY_PRESETS)[number]["key"];

export const TARGET_SCOPES = [
  "all",
  "course",
  "batch",
  "user",
  "selected_users",
  "admin_only",
] as const;
export type NotificationTargetScope = (typeof TARGET_SCOPES)[number];

export function computeExpiryHours(
  preset: ExpiryPresetKey,
  customDays?: number,
  customHours?: number,
): number {
  const match = EXPIRY_PRESETS.find((p) => p.key === preset);
  if (match && match.hours > 0) return match.hours;
  const total = Math.floor(Math.max(0, Number(customDays || 0)) * 24 + Math.max(0, Number(customHours || 0)));
  return total;
}

export function computeExpiresAtIso(baseIso: string, durationHours: number): string {
  const base = new Date(baseIso);
  const safeHours = Math.max(1, Math.min(8760, Math.floor(durationHours)));
  return new Date(base.getTime() + safeHours * 3600 * 1000).toISOString();
}

export function formatRemainingDuration(expiresAtIso: string | null | undefined): string {
  if (!expiresAtIso) return "No expiry";
  const diffMs = new Date(expiresAtIso).getTime() - Date.now();
  if (diffMs <= 0) return "Expired";
  const totalMins = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}
