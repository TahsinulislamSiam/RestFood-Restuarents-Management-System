import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../prisma/db.js';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { csrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';
import { publicStaff } from '../auth.routes.js';

const BCRYPT_ROUNDS = 12;

const roleSchema = z.enum(['ADMIN', 'RECEPTIONIST', 'CHEF', 'HELPER']);

const passField = z.string().min(8, 'Use at least 8 characters').max(200);
const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(255),
  password: passField,
  role: roleSchema,
});

const updateStaffSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    role: roleSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

const idParam = z.object({ id: z.string().uuid() });

export const adminStaffRouter = Router();

// Every route below: authenticated staff + CSRF check + ADMIN role only.
adminStaffRouter.use(authenticate, csrfProtection, requireRole('ADMIN'));

/** GET /api/v1/admin/staff */
adminStaffRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const staff = await db.orm.public.Staff
      .orderBy((member) => member.createdAt.asc())
      .all();

    res.json({ success: true, data: staff.map(publicStaff) });
  }),
);

/** POST /api/v1/admin/staff — create a staff account (no public sign-up exists). */
adminStaffRouter.post(
  '/',
  validate({ body: createStaffSchema }),
  asyncHandler(async (req, res) => {
    const { name, email, password, role } = req.body as z.infer<typeof createStaffSchema>;

    const existing = await db.orm.public.Staff.where({ email }).first();
    if (existing) throw AppError.conflict('A staff member with this email already exists');

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const created = await db.orm.public.Staff.create({ name, email, passwordHash, role });

    res.status(201).json({ success: true, data: publicStaff(created) });
  }),
);

/**
 * PATCH /api/v1/admin/staff/:id
 * Deactivating (`isActive: false`) ends every session that staff member holds.
 */
adminStaffRouter.patch(
  '/:id',
  validate({ params: idParam, body: updateStaffSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParam>;
    const patch = req.body as z.infer<typeof updateStaffSchema>;

    const target = await db.orm.public.Staff.where({ id }).first();
    if (!target) throw AppError.notFound('Staff member not found');

    if (id === req.staff!.id && patch.isActive === false) {
      throw AppError.badRequest('You cannot deactivate your own account');
    }

    const losingAdmin =
      target.role === 'ADMIN' && target.isActive && (patch.role !== undefined && patch.role !== 'ADMIN') || false;

    const deactivatingAdmin = target.role === 'ADMIN' && target.isActive && patch.isActive === false;

    if (losingAdmin || deactivatingAdmin) {
      const activeAdmins = await db.orm.public.Staff
        .where({ role: 'ADMIN', isActive: true })
        .all();
      if (activeAdmins.length <= 1) {
        throw AppError.conflict('At least one active admin must remain');
      }
    }

    const updated = await db.transaction(async (tx) => {
      const row = await tx.orm.public.Staff.where({ id }).updateFirst(patch);

      if (patch.isActive === false) {
        await tx.orm.public.StaffSession
          .where({ staffId: id })
          .updateAll({ revokedAt: new Date() });
      }

      return row;
    });

    res.json({ success: true, data: updated ? publicStaff(updated) : publicStaff(target) });
  }),
);

/** POST /api/v1/admin/staff/:id/deactivate — convenience wrapper that ends sessions. */
adminStaffRouter.post(
  '/:id/deactivate',
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParam>;

    const target = await db.orm.public.Staff.where({ id }).first();
    if (!target) throw AppError.notFound('Staff member not found');
    if (id === req.staff!.id) throw AppError.badRequest('You cannot deactivate your own account');

    if (target.role === 'ADMIN') {
      const activeAdmins = await db.orm.public.Staff.where({ role: 'ADMIN', isActive: true }).all();
      if (activeAdmins.length <= 1) throw AppError.conflict('At least one active admin must remain');
    }

    await db.transaction(async (tx) => {
      await tx.orm.public.Staff.where({ id }).updateFirst({ isActive: false });
      await tx.orm.public.StaffSession.where({ staffId: id }).updateAll({ revokedAt: new Date() });
    });

    res.json({ success: true, data: { id, isActive: false } });
  }),
);
