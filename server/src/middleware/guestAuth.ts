import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { db } from '../prisma/db.js';
import { AppError } from '../lib/errors.js';
import { sha256Hex, timingSafeEqualHex } from '../lib/crypto.js';
import { GUEST_CSRF_COOKIE, GUEST_SESSION_COOKIE } from '../lib/cookies.js';

export type GuestSession = {
  sessionId: string;
  tableId: string;
  tableNumber: string;
  openedAt: Date;
  expiresAt: Date;
  csrfHash: string | null;
};

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Resolves the customer's `rf_guest` cookie to a live TableSession.
 *
 * The table and session come from the cookie ONLY — nothing the browser sends
 * (a table number, a table id, a session id) can select or change them. A
 * session is rejected when it is missing, closed, expired, or when its table
 * has been disabled.
 */
export async function authenticateGuest(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.[GUEST_SESSION_COOKIE];
    if (!token || typeof token !== 'string') {
      throw AppError.unauthorized('Scan the QR code on your table to start an order');
    }

    const session = await db.orm.public.TableSession.where({ guestToken: token }).first();
    if (!session) {
      throw AppError.unauthorized('This table session is not valid. Please scan the QR code again');
    }
    if (session.status !== 'OPEN') {
      throw AppError.unauthorized('This table session has been closed. Scan the QR code again to start a new one');
    }
    if (!session.expiresAt || session.expiresAt.getTime() <= Date.now()) {
      throw AppError.unauthorized('This table session has expired. Please scan the QR code again');
    }

    const table = await db.orm.public.Table.where({ id: session.tableId }).first();
    if (!table || !table.isActive) {
      throw AppError.forbidden('This table is not available right now');
    }

    req.guest = {
      sessionId: session.id,
      tableId: table.id,
      tableNumber: table.number,
      openedAt: session.openedAt,
      expiresAt: session.expiresAt,
      csrfHash: session.csrfHash,
    };

    next();
  } catch (error) {
    next(error);
  }
}

/**
 * CSRF protection for cookie-authenticated customer requests.
 *
 * Same idea as the staff check: `X-CSRF-Token` must match the per-session hash
 * stored on the TableSession AND the readable `rf_guest_csrf` cookie. Safe
 * methods pass through.
 */
export function guestCsrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) return next();

  const guest = req.guest;
  if (!guest) return next(AppError.unauthorized('Scan the QR code on your table to start an order'));

  const headerToken = req.get('x-csrf-token');
  const cookieToken = req.cookies?.[GUEST_CSRF_COOKIE];

  if (!headerToken || !cookieToken) {
    return next(new AppError(403, 'CSRF_FAILED', 'CSRF token is missing'));
  }
  if (!guest.csrfHash) {
    return next(new AppError(403, 'CSRF_FAILED', 'CSRF token is invalid'));
  }

  const headerHash = sha256Hex(headerToken);
  if (!timingSafeEqualHex(headerHash, guest.csrfHash) || !timingSafeEqualHex(headerHash, sha256Hex(cookieToken))) {
    return next(new AppError(403, 'CSRF_FAILED', 'CSRF token is invalid'));
  }

  // Defence in depth: when a browser sends an Origin, it must be one we allow.
  const origin = req.get('origin');
  if (origin) {
    // The deployed frontend calling its own /api lives on the same host.
    let sameOrigin = false;
    try {
      sameOrigin = new URL(origin).host === req.get('host');
    } catch {
      sameOrigin = false;
    }
    if (!sameOrigin && !env.CORS_ORIGINS.includes('*') && !env.CORS_ORIGINS.includes(origin)) {
      return next(new AppError(403, 'CSRF_FAILED', 'Request origin is not allowed'));
    }
  }

  next();
}
