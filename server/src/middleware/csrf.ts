import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../lib/errors.js';
import { sha256Hex, timingSafeEqualHex } from '../lib/crypto.js';
import { CSRF_COOKIE } from '../lib/cookies.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF protection for cookie-authenticated requests.
 *
 * Cookie auth is sent automatically by the browser, so a state-changing request
 * must prove it came from our own page. Two checks, both required:
 *
 *  1. `X-CSRF-Token` header must match the per-session CSRF hash stored when the
 *     session was created (a cross-site attacker can neither read the cookie nor
 *     guess that secret).
 *  2. That same header must equal the `rf_csrf` cookie (double-submit), which
 *     must be readable by our page only.
 *
 * Mount after `authenticate`; safe methods pass straight through.
 */
export function csrfProtection(req: Request, _res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) return next();

  const session = req.authSession;
  if (!session) return next(AppError.unauthorized('Authentication required'));

  const headerToken = req.get('x-csrf-token');
  const cookieToken = req.cookies?.[CSRF_COOKIE];

  if (!headerToken || !cookieToken) {
    return next(new AppError(403, 'CSRF_FAILED', 'CSRF token is missing'));
  }

  const headerHash = sha256Hex(headerToken);
  if (!timingSafeEqualHex(headerHash, session.csrfHash) || !timingSafeEqualHex(headerHash, sha256Hex(cookieToken))) {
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
