import { Router } from 'express';
import { authLimiter } from '../middleware/rateLimit.js';
import { healthRouter } from './health.routes.js';
import { menuRouter } from './menu.routes.js';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);

// Public, customer-facing reads. The tighter limiter guards QR token probing.
apiRouter.use('/menu', authLimiter, menuRouter);
