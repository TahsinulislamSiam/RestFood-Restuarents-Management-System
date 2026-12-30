import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

const jsonLimitResponse = {
  success: false as const,
  error: { code: 'RATE_LIMITED', message: 'Too many requests, please try again later.' },
};

/** Global limiter: applies to every /api route. */
export const apiLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: jsonLimitResponse,
});

/** Tighter limiter for auth / QR scanning endpoints (brute-force protection). */
export const authLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: jsonLimitResponse,
});

/**
 * Login limiter: counts only *failed* attempts per IP (successful logins are
 * skipped), so a busy reception desk is never locked out while brute force is.
 */
/** QR scan → table session creation. Stops a script from opening sessions in bulk. */
export const guestSessionLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.GUEST_SESSION_RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many session requests. Please try again later.',
    },
  },
});

/** Customer checkout. Stops a script from flooding the kitchen queue with draft orders. */
export const orderLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.ORDER_RATE_LIMIT_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many orders in a short time. Please try again later.',
    },
  },
});

export const loginLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  limit: env.LOGIN_RATE_LIMIT_MAX,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many failed login attempts. Please try again later.',
    },
  },
});
