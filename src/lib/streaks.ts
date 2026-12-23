const IST_DAY_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function toIstDayKey(input: string | Date | null | undefined): string | null {
  if (!input) return null;
  const d = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(d.getTime())) return null;
  return IST_DAY_FMT.format(d);
}

export function addUtcDays(dayKey: string, delta: number): string {
  const parts = dayKey.split("-");
  const y = Number(parts[0] ?? 1970);
  const m = Number(parts[1] ?? 1);
  const d = Number(parts[2] ?? 1);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

export interface StreakSummary {
  currentStreak: number;
  longestStreak: number;
  activeToday: boolean;
  lastActivityDate: string | null;
  activeDays: string[]; // sorted DESC
}

export function computeDailyStreaks(
  timestamps: Array<string | null | undefined>,
): StreakSummary {
  const daySet = new Set<string>();
  for (const ts of timestamps) {
    const key = toIstDayKey(ts);
    if (key) daySet.add(key);
  }
  if (daySet.size === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      activeToday: false,
      lastActivityDate: null,
      activeDays: [],
    };
  }

  const todayKey = toIstDayKey(new Date())!;
  const yesterdayKey = addUtcDays(todayKey, -1);
  const activeToday = daySet.has(todayKey);

  let currentStreak = 0;
  let cursor = activeToday ? todayKey : daySet.has(yesterdayKey) ? yesterdayKey : null;
  while (cursor && daySet.has(cursor)) {
    currentStreak += 1;
    cursor = addUtcDays(cursor, -1);
  }

  const sortedAsc = Array.from(daySet).sort();
  let longestStreak = 1;
  let run = 1;
  for (let i = 1; i < sortedAsc.length; i++) {
    const prev = sortedAsc[i - 1];
    const curr = sortedAsc[i];
    if (prev && curr && curr === addUtcDays(prev, 1)) {
      run += 1;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 1;
    }
  }

  const activeDays = [...sortedAsc].reverse();
  return {
    currentStreak,
    longestStreak,
    activeToday,
    lastActivityDate: activeDays[0] ?? null,
    activeDays,
  };
}
