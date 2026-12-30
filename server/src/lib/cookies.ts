import type { CookieOptions } from 'express';
import { env } from '../config/env.js';

/** Names of the two cookies used for staff authentication. */
export const SESSION_COOKIE = 'rf_session';
export const CSRF_COOKIE = 'rf_csrf';

/** Names of the two cookies used for a customer's table session. */
export const GUEST_SESSION_COOKIE = 'rf_guest';
export const GUEST_CSRF_COOKIE = 'rf_guest_csrf';

export const SESSION_TTL_MS = env.SESSION_TTL_HOURS * 60 * 60 * 1000;
export const GUEST_SESSION_TTL_MS = Math.round(env.GUEST_SESSION_TTL_HOURS * 60 * 60 * 1000);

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

/**
 * Customer session cookie: httpOnly + Secure + SameSite=Lax. The browser sends
 * it on every call, and the server derives the table and session from it alone.
 */
export function guestSessionCookieOptions(): CookieOptions {
  return { ...baseOptions(), httpOnly: true, maxAge: GUEST_SESSION_TTL_MS };
}

/** Customer CSRF cookie: readable by our own JS so it can be echoed back. */
export function guestCsrfCookieOptions(): CookieOptions {
  return { ...baseOptions(), httpOnly: false, maxAge: GUEST_SESSION_TTL_MS };
}

/** Options that must match when clearing a cookie. */
export function clearCookieOptions(): CookieOptions {
  return { ...baseOptions() };
}
