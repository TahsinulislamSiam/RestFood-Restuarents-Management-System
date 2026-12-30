import { Router } from 'express';
import { authLimiter } from '../middleware/rateLimit.js';
import { adminCategoriesRouter } from './admin/categories.routes.js';
import { adminMenuItemsRouter } from './admin/menu-items.routes.js';
import { adminRestaurantRouter } from './admin/restaurant.routes.js';
import { adminStaffRouter } from './admin/staff.routes.js';
import { adminTablesRouter } from './admin/tables.routes.js';
import { adminUploadsRouter } from './admin/uploads.routes.js';
import { authRouter } from './auth.routes.js';
import { healthRouter } from './health.routes.js';
import { menuRouter } from './menu.routes.js';
import { publicRouter } from './public.routes.js';
import { staffRouter } from './staff.routes.js';

export const apiRouter = Router();

apiRouter.use('/health', healthRouter);

// Public, customer-facing reads. The tighter limiter guards QR token probing.
apiRouter.use('/public', authLimiter, publicRouter);
apiRouter.use('/menu', authLimiter, menuRouter);

// Staff authentication (login has its own, stricter limiter inside the router).
apiRouter.use('/auth', authRouter);

// Shared staff endpoints (reception + kitchen toggles).
apiRouter.use('/staff', staffRouter);

// Admin-only management APIs — role checked on the server for every request.
apiRouter.use('/admin/staff', adminStaffRouter);
apiRouter.use('/admin/tables', adminTablesRouter);
apiRouter.use('/admin/categories', adminCategoriesRouter);
apiRouter.use('/admin/menu-items', adminMenuItemsRouter);
apiRouter.use('/admin/restaurant', adminRestaurantRouter);
apiRouter.use('/admin/uploads', adminUploadsRouter);
