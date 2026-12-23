import "server-only";
import crypto from "crypto";

const SCRYPT_KEYLEN = 64;

/**
 * Hash an assignment access password with a per-assignment random salt using scrypt.
 * Format: `scrypt:<saltHex>:<derivedHex>`
 */
export function hashAssignmentPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plainPassword, salt, SCRYPT_KEYLEN).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

/**
 * Verify a candidate password against a stored `scrypt:<saltHex>:<derivedHex>` hash
 * using constant-time comparison.
 */
export function verifyAssignmentPassword(plainPassword: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.startsWith("scrypt:")) return false;
  const parts = storedHash.split(":");
  const salt = parts[1];
  const expectedHex = parts[2];
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(plainPassword, salt, SCRYPT_KEYLEN);
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function getCookieSecret(): string {
  return (
    process.env.ASSIGNMENT_UNLOCK_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "ks-ma-june-first-fallback-secret"
  );
}

/**
 * Create a signed unlock token tied to a specific userId, assignmentId, and password hash version.
 * Changing or disabling the password immediately invalidates old unlock cookies!
 */
export function signUnlockToken(userId: string, assignmentId: string, passwordHash: string): string {
  const version = crypto.createHash("sha256").update(passwordHash).digest("hex").slice(0, 12);
  const expiresAt = Date.now() + 6 * 60 * 60 * 1000; // 6 hours
  const payload = `${userId}.${assignmentId}.${version}.${expiresAt}`;
  const sig = crypto.createHmac("sha256", getCookieSecret()).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export function verifyUnlockToken(
  token: string | undefined,
  userId: string,
  assignmentId: string,
  passwordHash: string | null | undefined,
): boolean {
  if (!token || !passwordHash) return false;
  const parts = token.split(".");
  if (parts.length !== 5) return false;
  const [tokUser, tokAssign, tokVersion, tokExp, tokSig] = parts;
  if (!tokUser || !tokAssign || !tokVersion || !tokExp || !tokSig) return false;
  if (tokUser !== userId || tokAssign !== assignmentId) return false;
  if (Number(tokExp) < Date.now()) return false;

  const expectedVersion = crypto.createHash("sha256").update(passwordHash).digest("hex").slice(0, 12);
  if (tokVersion !== expectedVersion) return false;

  const payload = `${tokUser}.${tokAssign}.${tokVersion}.${tokExp}`;
  const expectedSig = crypto.createHmac("sha256", getCookieSecret()).update(payload).digest("hex");
  try {
    const a = Buffer.from(tokSig, "hex");
    const b = Buffer.from(expectedSig, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function getUnlockCookieName(assignmentId: string): string {
  return `ksma_au_${assignmentId.replace(/-/g, "").slice(0, 16)}`;
}
