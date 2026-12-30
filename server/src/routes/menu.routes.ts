import { Router } from 'express';
import { publicMenuHandler } from './public.routes.js';

export const menuRouter = Router();

/**
 * GET /api/v1/menu — kept as a stable alias of /api/v1/public/menu from Module 1.
 * Same customer-safe payload, same rate limiter.
 */
menuRouter.get('/', publicMenuHandler);
