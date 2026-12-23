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

export interface StoredStreakRow {
  current_streak: number;
  longest_streak: number;
  last_activity_date: string | null;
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

  // Streak is alive ONLY if active today or yesterday (IST).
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

/**
 * Combine live computed IST activity streak with an optional stored row (e.g. from
 * admin adjustment), properly expiring stale stored streaks whose last_activity_date
 * is older than yesterday in IST.
 */
export function resolveEffectiveStreak(
  computed: StreakSummary,
  stored: StoredStreakRow | null | undefined,
): {
  currentStreak: number;
  longestStreak: number;
  activeToday: boolean;
  lastActivityDate: string | null;
} {
  const todayKey = toIstDayKey(new Date())!;
  const yesterdayKey = addUtcDays(todayKey, -1);

  const storedAlive =
    Boolean(stored?.last_activity_date) &&
    (stored!.last_activity_date! === todayKey || stored!.last_activity_date! === yesterdayKey);

  const storedCurrent = storedAlive ? Math.max(0, stored?.current_streak ?? 0) : 0;
  const currentStreak = Math.max(computed.currentStreak, storedCurrent);
  const longestStreak = Math.max(
    computed.longestStreak,
    stored?.longest_streak ?? 0,
    currentStreak,
  );

  const activeToday =
    computed.activeToday || (stored?.last_activity_date === todayKey && (stored?.current_streak ?? 0) > 0);

  const lastActivityDate = [computed.lastActivityDate, stored?.last_activity_date ?? null]
    .filter((d): d is string => Boolean(d))
    .sort()
    .pop() ?? null;

  return { currentStreak, longestStreak, activeToday, lastActivityDate };
}
