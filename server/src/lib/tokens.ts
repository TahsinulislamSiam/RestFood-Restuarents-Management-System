import { randomBytes, randomInt, randomUUID } from 'node:crypto';

/**
 * Non-guessable identifiers used across RestFood.
 *
 * - `generateQrToken()`   → the secret printed on a table's QR code. 256 bits of
 *                           CSPRNG entropy, so it cannot be enumerated and can be
 *                           regenerated (reprinted) without touching the table id.
 * - `generateGuestToken()`→ handed to a customer's browser once they open a
 *                           TableSession, so a visitor cannot read another table.
 * - `generateOrderCode()` → short human ticket number shown in the kitchen.
 */
const QR_TOKEN_BYTES = 32; // 43 base64url characters
const GUEST_TOKEN_BYTES = 24; // 32 base64url characters

export function generateQrToken(): string {
  return randomBytes(QR_TOKEN_BYTES).toString('base64url');
}

export function generateGuestToken(): string {
  return randomBytes(GUEST_TOKEN_BYTES).toString('base64url');
}

export function generateOrderCode(prefix = 'RF'): string {
  return `${prefix}-${randomInt(0, 1_000_000).toString().padStart(6, '0')}`;
}

/** Convenience for scripts/tests that need a v4 UUID outside Prisma code. */
export const generateUuid = (): string => randomUUID();
