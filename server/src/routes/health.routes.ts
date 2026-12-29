import { Router } from 'express';
import { asyncHandler } from '../lib/errors.js';
import { db } from '../prisma/db.js';

export const healthRouter = Router();

/** GET /api/v1/health — liveness + database reachability. */
healthRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    let database: 'up' | 'down' = 'up';
    let detail: string | undefined;

    try {
      await db.orm.public.Category.select('id').limit(1).all();
    } catch (error) {
      database = 'down';
      detail = error instanceof Error ? error.message : 'unknown database error';
    }

    res.status(database === 'up' ? 200 : 503).json({
      success: database === 'up',
      data: {
        service: 'restfood-api',
        status: database === 'up' ? 'ok' : 'degraded',
        database,
        ...(detail ? { detail } : {}),
        timestamp: new Date().toISOString(),
      },
    });
  }),
);
