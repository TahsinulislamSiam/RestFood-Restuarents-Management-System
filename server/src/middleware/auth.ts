import type { NextFunction, Request, Response } from 'express';
import { db } from '../prisma/db.js';
import { AppError } from '../lib/errors.js';
import { sha256Hex } from '../lib/crypto.js';
import { SESSION_COOKIE } from '../lib/cookies.js';

export type StaffRole = 'ADMIN' | 'RECEPTIONIST' | 'CHEF' | 'HELPER';

export type AuthStaff = {
  id: string;
  name: string;
  email: string;
  role: StaffRole;
  isActive: boolean;
};

export type AuthSession = {
  id: string;
  staffId: string;
  expiresAt: Date;
  csrfHash: string;
};

/**
 * Resolves the httpOnly session cookie to a live session and an active staff
 * member. Every protected route runs this first — roles are never trusted from
 * the client.
 *
 * Rejects with 401 when the cookie is missing/unknown, the session was revoked,
 * the session expired, or the account was deactivated.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[SESSION_COOKIE];
    if (!token || typeof token !== 'string') {
      throw AppError.unauthorized('Authentication required');
    }

    const session = await db.orm.public.StaffSession
      .where({ tokenHash: sha256Hex(token) })
      .first();

    if (!session) throw AppError.unauthorized('Authentication required');
    if (session.revokedAt) throw AppError.unauthorized('Session has been revoked');
    if (session.expiresAt.getTime() <= Date.now()) throw AppError.unauthorized('Session has expired');

    const staff = await db.orm.public.Staff.where({ id: session.staffId }).first();

    if (!staff || !staff.isActive) {
      // Deactivated while logged in: kill the session immediately.
      await db.orm.public.StaffSession
        .where({ id: session.id })
        .updateFirst({ revokedAt: new Date() })
        .catch(() => undefined);
      throw AppError.unauthorized('This account is no longer active');
    }

    req.staff = {
      id: staff.id,
      name: staff.name,
      email: staff.email,
      role: staff.role as StaffRole,
      isActive: staff.isActive,
    };
    req.authSession = {
      id: session.id,
      staffId: staff.id,
      expiresAt: session.expiresAt,
      csrfHash: session.csrfHash,
    };

    // Touch `lastUsedAt` at most once a minute so the write is not per-request.
    const lastUsed = session.lastUsedAt?.getTime() ?? 0;
    if (Date.now() - lastUsed > 60_000) {
      db.orm.public.StaffSession
        .where({ id: session.id })
        .updateFirst({ lastUsedAt: new Date() })
        .catch(() => undefined);
    }

    next();
  } catch (error) {
    next(error);
  }
}

/** Role gate. Mount after `authenticate`; roles are checked on the server only. */
export function requireRole(...roles: StaffRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.staff) return next(AppError.unauthorized('Authentication required'));
    if (!roles.includes(req.staff.role)) {
      return next(AppError.forbidden('Your role is not allowed to perform this action'));
    }
    next();
  };
}
