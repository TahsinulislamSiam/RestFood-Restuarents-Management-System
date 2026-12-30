import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../prisma/db.js';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { csrfProtection } from '../../middleware/csrf.js';
import { storeImageUpload, uploadImage } from '../../middleware/upload.js';
import { validate } from '../../middleware/validate.js';

const updateRestaurantSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    logoUrl: z.string().url().max(500).nullable().optional(),
    about: z.string().trim().max(2000).nullable().optional(),
    address: z.string().trim().max(300).nullable().optional(),
    phone: z
      .string()
      .trim()
      .regex(/^[+0-9()\s-]{6,20}$/, 'Enter a valid phone number')
      .nullable()
      .optional(),
    openingHours: z.string().trim().max(300).nullable().optional(),
    socialLinks: z.record(z.string().max(24), z.string().url().max(300)).nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

export const adminRestaurantRouter = Router();

adminRestaurantRouter.use(authenticate, csrfProtection, requireRole('ADMIN'));

type RestaurantRow = {
  id: string;
  name: string;
  logoUrl: string | null;
  about: string | null;
  address: string | null;
  phone: string | null;
  openingHours: string | null;
  socialLinks: unknown;
};

function publicRestaurant(row: RestaurantRow) {
  return {
    id: row.id,
    name: row.name,
    logoUrl: row.logoUrl,
    about: row.about,
    address: row.address,
    phone: row.phone,
    openingHours: row.openingHours,
    socialLinks: row.socialLinks,
  };
}

/** Reads the single settings row, creating it with defaults the first time. */
export async function getRestaurantRow(): Promise<RestaurantRow> {
  const existing = await db.orm.public.RestaurantInfo.first();
  if (existing) return existing;
  return db.orm.public.RestaurantInfo.create({ name: 'RestFood' });
}

/** GET /api/v1/admin/restaurant */
adminRestaurantRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    res.json({ success: true, data: publicRestaurant(await getRestaurantRow()) });
  }),
);

/** PATCH /api/v1/admin/restaurant */
adminRestaurantRouter.patch(
  '/',
  validate({ body: updateRestaurantSchema }),
  asyncHandler(async (req, res) => {
    const patch = req.body as z.infer<typeof updateRestaurantSchema>;
    const row = await getRestaurantRow();

    const updated = await db.orm.public.RestaurantInfo
      .where({ id: row.id })
      .updateFirst(patch as never);

    res.json({ success: true, data: publicRestaurant(updated ?? row) });
  }),
);

/** POST /api/v1/admin/restaurant/logo (multipart, field `image`) */
adminRestaurantRouter.post(
  '/logo',
  uploadImage,
  asyncHandler(async (req, res) => {
    const stored = await storeImageUpload(req, 'branding');
    const row = await getRestaurantRow();

    const updated = await db.orm.public.RestaurantInfo
      .where({ id: row.id })
      .updateFirst({ logoUrl: stored.url });

    if (!updated) throw AppError.notFound('Restaurant settings not found');

    res.status(201).json({ success: true, data: publicRestaurant(updated) });
  }),
);
