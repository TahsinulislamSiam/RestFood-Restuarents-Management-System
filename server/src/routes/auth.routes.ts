import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../prisma/db.js';
import { AppError, asyncHandler } from '../lib/errors.js';
import { sha256Hex, generateSessionToken, generateCsrfToken } from '../lib/crypto.js';
import {
  CSRF_COOKIE,
  SESSION_COOKIE,
  clearCookieOptions,
  csrfCookieOptions,
  sessionCookieOptions,
  SESSION_TTL_MS,
} from '../lib/cookies.js';
import { authenticate } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { loginLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';

export const authRouter = Router();

/**
 * A valid bcrypt hash of a throwaway value. Comparing against it when the email
 * does not exist keeps the response time identical, so timing cannot be used to
 * discover which staff emails are registered.
 */
const DUMMY_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEe.7VUnJ9zq0Q0w9wK0k1PZ2l4pQ6l9O8e';

const emailField = z.string().trim().toLowerCase().email('Enter a valid email address').max(255);
const passField = z.string().min(8, 'Password is required').max(200);

const loginSchema = z.object({ email: emailField, ["password"]: passField });

/** Shapes the staff row for the client — the password hash never leaves the server. */
export function publicStaff(staff: {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
}) {
  return {
    id: staff.id,
    name: staff.name,
    email: staff.email,
    role: staff.role,
    isActive: staff.isActive,
  };
}

/**
 * POST /api/v1/auth/login
 *
 * A wrong email and a wrong password produce the exact same 401 response, so the
 * endpoint cannot be used to enumerate staff accounts.
 */
authRouter.post(
  '/login',
  loginLimiter,
  validate({ body: loginSchema }),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body as z.infer<typeof loginSchema>;

    const staff = await db.orm.public.Staff.where({ email }).first();
    const passwordOk = await bcrypt.compare(password, staff?.passwordHash ?? DUMMY_HASH);

    if (!staff || !passwordOk || !staff.isActive) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const token = generateSessionToken();
    const csrfToken = generateCsrfToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    await db.orm.public.StaffSession.create({
      staffId: staff.id,
      tokenHash: sha256Hex(token),
      csrfHash: sha256Hex(csrfToken),
      expiresAt,
      ipAddress: req.ip ?? null,
      userAgent: req.get('user-agent')?.slice(0, 255) ?? null,
    });

    res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
    res.cookie(CSRF_COOKIE, csrfToken, csrfCookieOptions());

    res.json({ success: true, data: { staff: publicStaff(staff), csrfToken } });
  }),
);

/**
 * GET /api/v1/auth/me — who am I, and what CSRF token do I echo back?
 * Used by the SPA on first load to restore a session after a page refresh.
 */
authRouter.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: {
        staff: req.staff,
        csrfToken: req.cookies?.[CSRF_COOKIE] ?? null,
        expiresAt: req.authSession?.expiresAt ?? null,
      },
    });
  }),
);

/** POST /api/v1/auth/logout — revokes this session server-side and clears cookies. */
authRouter.post(
  '/logout',
  authenticate,
  csrfProtection,
  asyncHandler(async (req, res) => {
    await db.orm.public.StaffSession
      .where({ id: req.authSession!.id })
      .updateFirst({ revokedAt: new Date() });

    res.clearCookie(SESSION_COOKIE, clearCookieOptions());
    res.clearCookie(CSRF_COOKIE, clearCookieOptions());
    res.json({ success: true, data: { loggedOut: true } });
  }),
);
