import 'dotenv/config';
import { z } from 'zod';

/**
 * Every environment variable the server reads is declared here and validated
 * once at boot. If something is missing the process fails fast with a readable
 * message instead of throwing a random error on the first request.
 */
const booleanish = z
  .string()
  .default('true')
  .transform((value) => value === 'true' || value === '1' || value === 'TRUE');

/** Same idea, but off unless the variable is explicitly set to true. */
const booleanishFalse = z
  .string()
  .default('false')
  .transform((value) => value === 'true' || value === '1' || value === 'TRUE');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),

  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine((value) => value.startsWith('postgres://') || value.startsWith('postgresql://'), {
      message: 'DATABASE_URL must be a PostgreSQL connection string',
    }),

  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),

  // ── Auth / session ──────────────────────────────────────────────
  /** How long a staff login stays valid before it must be renewed. */
  SESSION_TTL_HOURS: z.coerce.number().int().positive().max(24 * 30).default(12),
  /**
   * Marks the session cookie `Secure`. Keep it true; set to false only for a
   * local http:// setup on a machine that refuses Secure cookies.
   * (localhost is treated as a trustworthy origin by Chrome/Firefox/Edge.)
   */
  COOKIE_SECURE: booleanish,
  /** Optional cookie domain for cross-subdomain deployments (e.g. ".restfood.app"). */
  COOKIE_DOMAIN: z.string().min(1).optional(),

  // ── Uploads ─────────────
  /** Absolute base URL the API is reachable at; used to build file URLs. */
  PUBLIC_API_URL: z.string().url().default('http://localhost:4000'),
  /** Where uploaded images are written (local storage driver). */
  UPLOAD_DIR: z.string().min(1).default('uploads'),
  /** Hard limit for a single image upload, in bytes. */
  UPLOAD_MAX_BYTES: z.coerce.number().int().positive().max(10 * 1024 * 1024).default(2 * 1024 * 1024),

  // ── Table QR ────────────────────────────────────────────────────
  /** Base URL the QR code points at. The server appends `?token=<qrToken>`. */
  PUBLIC_SCAN_URL: z.string().url().default('http://localhost:5173/scan'),
  /** How long a customer's scanned-table session stays valid. */
  GUEST_SESSION_TTL_HOURS: z.coerce.number().positive().max(24).default(3),
  /**
   * Allows POST /public/session/demo (open a session without a QR scan).
   * Always available outside production; set to true to enable it on a live
   * demo site where visitors have no printed table QR code.
   */
  DEMO_SESSION_ENABLED: booleanishFalse,

  // ── Rate limiting ───────────────────────────────────────────────
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  /** Login attempts allowed per window, per IP. */
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  /** New table sessions (QR scans) allowed per window, per IP. */
  GUEST_SESSION_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  /** Orders a customer may submit per window, per IP. */
  ORDER_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`);
  console.error(`Invalid environment configuration:\n${issues.join('\n')}`);
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;
