import type { CookieOptions } from 'express';
import { env } from '../config/env.js';

/** Names of the two cookies used for staff authentication. */
export const SESSION_COOKIE = 'rf_session';
export const CSRF_COOKIE = 'rf_csrf';

export const SESSION_TTL_MS = env.SESSION_TTL_HOURS * 60 * 60 * 1000;

const baseOptions = (): CookieOptions => ({
  secure: env.COOKIE_SECURE,
  sameSite: 'lax',
  path: '/',
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
});

/**
 * The session cookie: httpOnly (JavaScript can never read it, so an XSS bug
 * cannot steal a login), Secure and SameSite=Lax.
 */
export function sessionCookieOptions(): CookieOptions {
  return { ...baseOptions(), httpOnly: true, maxAge: SESSION_TTL_MS };
}

/**
 * The CSRF cookie: deliberately readable by our own JavaScript so the SPA can
 * echo it back in the `X-CSRF-Token` header. It is useless on its own — the
 * server compares it with a hash stored inside the session row.
 */
export function csrfCookieOptions(): CookieOptions {
  return { ...baseOptions(), httpOnly: false, maxAge: SESSION_TTL_MS };
}

/** Options that must match when clearing a cookie. */
export function clearCookieOptions(): CookieOptions {
  return { ...baseOptions() };
}
