import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { AppError } from '../lib/errors.js';

/** 404 fallback for unknown routes. */
export function notFoundHandler(req: Request, _res: Response, next: NextFunction) {
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl} not found`));
}

type ErrorBody = {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    stack?: string;
  };
};

/**
 * Central error handler — the only place that formats an error response.
 * Known errors keep their status; anything else becomes a 500 and is logged.
 */
export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Something went wrong';
  let details: unknown;

  if (error instanceof AppError) {
    status = error.status;
    code = error.code;
    message = error.message;
    details = error.details;
  } else if (error instanceof ZodError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'Request validation failed';
    details = error.issues.map((issue) => ({
      path: issue.path.join('.') || '(root)',
      message: issue.message,
    }));
  } else if (isBodyParserError(error)) {
    status = 400;
    code = 'BAD_REQUEST';
    message = 'Malformed JSON body';
  } else if (isPgError(error)) {
    // PostgreSQL driver errors (unique violation, foreign key, check constraint…)
    status = pgErrorStatus(error.code);
    code = pgErrorCode(error.code);
    message = pgErrorMessage(error, code);
  }

  if (status >= 500) {
    console.error('[error]', error);
  }

  const body: ErrorBody = {
    success: false,
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
      ...(env.NODE_ENV === 'development' && error instanceof Error ? { stack: error.stack } : {}),
    },
  };

  res.status(status).json(body);
}

type PgError = { code: string; message: string; detail?: string; constraint?: string };

/** body-parser tags its failures with a `type`, e.g. `entity.parse.failed`. */
function isBodyParserError(error: unknown): boolean {
  return (
    error instanceof SyntaxError &&
    typeof (error as { type?: string }).type === 'string' &&
    (error as { type?: string }).type === 'entity.parse.failed'
  );
}

function isPgError(error: unknown): error is PgError {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof (error as PgError).code === 'string' &&
    /^[0-9A-Z]{5}$/.test((error as PgError).code)
  );
}

function pgErrorStatus(code: string): number {
  if (code === '23505' || code === '23503' || code === '23514') return 409;
  if (code === '23502') return 400;
  return 500;
}

function pgErrorCode(code: string): string {
  if (code === '23505') return 'CONFLICT';
  if (code === '23503' || code === '23514' || code === '23502') return 'BAD_REQUEST';
  return 'INTERNAL_ERROR';
}

function pgErrorMessage(error: PgError, code: string): string {
  if (code === 'CONFLICT') return 'A record with these values already exists';
  if (code === 'BAD_REQUEST') return error.detail ?? 'The request violates a data constraint';
  return 'Database error';
}
