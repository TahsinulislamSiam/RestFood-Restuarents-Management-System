import { Router } from 'express';
import { authLimiter } from '../middleware/rateLimit.js';
import { authRouter } from './auth.routes.js';
import { adminStaffRouter } from './admin/staff.routes.js';
import { adminTablesRouter } from './admin/tables.routes.js';
import { healthRouter } from './health.routes.js';
import { menuRouter } from './menu.routes.js';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);

// Public, customer-facing reads. The tighter limiter guards QR token probing.
apiRouter.use('/menu', authLimiter, menuRouter);

// Staff authentication (login has its own, stricter limiter inside the router).
apiRouter.use('/auth', authRouter);

// Admin-only management APIs — role checked on the server for every request.
apiRouter.use('/admin/staff', adminStaffRouter);
apiRouter.use('/admin/tables', adminTablesRouter);
