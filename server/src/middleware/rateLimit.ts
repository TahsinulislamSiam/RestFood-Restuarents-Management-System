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
