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
