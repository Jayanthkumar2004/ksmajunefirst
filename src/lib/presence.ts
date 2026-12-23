export const PRESENCE_HEARTBEAT_INTERVAL_MS = 45_000; // 45s heartbeat while active
export const PRESENCE_ONLINE_TIMEOUT_MS = 180_000; // 3m grace window for brief network drops

export interface PresenceRecord {
  user_id: string;
  is_online: boolean;
  last_seen_at: string;
}

/**
 * Determine whether a user is currently online using both the persisted flag
 * and a server-checked timeout window so temporary network blips don't mark them offline.
 */
export function isUserOnlineNow(
  isOnline: boolean | null | undefined,
  lastSeenAt: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!isOnline || !lastSeenAt) return false;
  const ts = new Date(lastSeenAt).getTime();
  if (Number.isNaN(ts)) return false;
  return nowMs - ts <= PRESENCE_ONLINE_TIMEOUT_MS;
}
