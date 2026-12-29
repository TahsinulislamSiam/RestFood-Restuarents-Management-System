import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Password and session helpers.
 *
 * Session cookies never contain a value we store: the database keeps only the
 * SHA-256 of the cookie token, so a database dump cannot be replayed as a login.
 */
const SESSION_TOKEN_BYTES = 32; // 43 base64url chars
const CSRF_TOKEN_BYTES = 24; // 32 base64url chars

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function generateSessionToken(): string {
  return randomBytes(SESSION_TOKEN_BYTES).toString('base64url');
}

export function generateCsrfToken(): string {
  return randomBytes(CSRF_TOKEN_BYTES).toString('base64url');
}

/** Length-safe, constant-time comparison of two hex digests. */
export function timingSafeEqualHex(a: string, b: string): boolean {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  if (left.length !== right.length || left.length === 0) return false;
  return timingSafeEqual(left, right);
}

/** Constant-time comparison of two plaintext secrets. */
export function safeEqual(a: string, b: string): boolean {
  return timingSafeEqualHex(sha256Hex(a), sha256Hex(b));
}
