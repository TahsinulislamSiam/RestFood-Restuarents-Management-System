import { Router } from 'express';
import { adminCategoriesRouter } from './admin/categories.routes.js';
import { adminMenuItemsRouter } from './admin/menu-items.routes.js';
import { adminRestaurantRouter } from './admin/restaurant.routes.js';
import { adminStaffRouter } from './admin/staff.routes.js';
import { adminTablesRouter } from './admin/tables.routes.js';
import { adminUploadsRouter } from './admin/uploads.routes.js';
import { authRouter } from './auth.routes.js';
import { customerRouter } from './customer.routes.js';
import { healthRouter } from './health.routes.js';
import { menuRouter } from './menu.routes.js';
import { publicRouter } from './public.routes.js';
import { staffRouter } from './staff.routes.js';


export const apiRouter = Router();

apiRouter.use('/health', healthRouter);

// Customer table sessions + ordering (cookie-based, CSRF-protected per session).
// Mounted before /public so its routes use their own rate limiters.
apiRouter.use('/public/session', customerRouter);

// Public, customer-facing reads (menu + restaurant info). These are plain
// reads with no secret in them — the global apiLimiter is enough. The tighter
// authLimiter is reserved for routes that accept a secret (QR scan / session).
apiRouter.use('/public', publicRouter);
apiRouter.use('/menu', menuRouter);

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
