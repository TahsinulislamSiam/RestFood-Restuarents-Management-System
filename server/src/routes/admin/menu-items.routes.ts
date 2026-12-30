import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../prisma/db.js';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { moneySchema } from '../../lib/validation.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { csrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';

const idParam = z.object({ id: z.string().uuid() });

const listQuerySchema = z.object({
  categoryId: z.string().uuid().optional(),
  includeArchived: z.enum(['1', 'true']).optional(),
});

const createMenuItemSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(400).optional(),
  price: moneySchema,
  categoryId: z.string().uuid(),
  imageUrl: z.string().url().max(500).optional(),
  isAvailable: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
});

const updateMenuItemSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(400).nullable().optional(),
    price: moneySchema.optional(),
    categoryId: z.string().uuid().optional(),
    imageUrl: z.string().url().max(500).nullable().optional(),
    isAvailable: z.boolean().optional(),
    sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

export const adminMenuItemsRouter = Router();

adminMenuItemsRouter.use(authenticate, csrfProtection, requireRole('ADMIN'));

type ItemRow = {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  price: string;
  imageUrl: string | null;
  isAvailable: boolean;
  sortOrder: number;
  archivedAt: Date | null;
};

function publicItem(item: ItemRow) {
  return {
    id: item.id,
    categoryId: item.categoryId,
    name: item.name,
    description: item.description,
    price: item.price,
    imageUrl: item.imageUrl,
    isAvailable: item.isAvailable,
    sortOrder: item.sortOrder,
    archivedAt: item.archivedAt,
  };
}

/** GET /api/v1/admin/menu-items?categoryId=&includeArchived=1 */
adminMenuItemsRouter.get(
  '/',
  validate({ query: listQuerySchema }),
  asyncHandler(async (req, res) => {
    const query = (req.validatedQuery ?? {}) as z.infer<typeof listQuerySchema>;

    let items = await db.orm.public.MenuItem
      .orderBy((item) => item.sortOrder.asc())
      .all();

    if (query.categoryId) items = items.filter((item) => item.categoryId === query.categoryId);
    if (!query.includeArchived) items = items.filter((item) => item.archivedAt === null);

    res.json({ success: true, data: items.map(publicItem) });
  }),
);

/** POST /api/v1/admin/menu-items */
adminMenuItemsRouter.post(
  '/',
  validate({ body: createMenuItemSchema }),
  asyncHandler(async (req, res) => {
    const input = req.body as z.infer<typeof createMenuItemSchema>;

    const category = await db.orm.public.Category.where({ id: input.categoryId }).first();
    if (!category) throw AppError.badRequest('Category does not exist');

    const created = await db.orm.public.MenuItem.create({
      categoryId: input.categoryId,
      name: input.name,
      description: input.description ?? null,
      price: input.price,
      imageUrl: input.imageUrl ?? null,
      isAvailable: input.isAvailable ?? true,
      sortOrder: input.sortOrder ?? 0,
    });

    res.status(201).json({ success: true, data: publicItem(created) });
  }),
);

/** PATCH /api/v1/admin/menu-items/:id */
adminMenuItemsRouter.patch(
  '/:id',
  validate({ params: idParam, body: updateMenuItemSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParam>;
    const patch = req.body as z.infer<typeof updateMenuItemSchema>;

    const target = await db.orm.public.MenuItem.where({ id }).first();
    if (!target) throw AppError.notFound('Menu item not found');

    if (patch.categoryId) {
      const category = await db.orm.public.Category.where({ id: patch.categoryId }).first();
      if (!category) throw AppError.badRequest('Category does not exist');
    }

    const updated = await db.orm.public.MenuItem.where({ id }).updateFirst(patch);
    res.json({ success: true, data: publicItem(updated ?? target) });
  }),
);

/**
 * DELETE /api/v1/admin/menu-items/:id
 *
 * An item that was ever ordered is archived instead of deleted, so old bills and
 * kitchen history keep pointing at a real row. Never-ordered items are removed.
 */
adminMenuItemsRouter.delete(
  '/:id',
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParam>;

    const target = await db.orm.public.MenuItem.where({ id }).first();
    if (!target) throw AppError.notFound('Menu item not found');

    const usedInOrders = await db.orm.public.OrderItem.where({ menuItemId: id }).first();

    if (usedInOrders) {
      await db.orm.public.MenuItem.where({ id }).updateFirst({ archivedAt: new Date(), isAvailable: false });
      res.json({
        success: true,
        data: { id, archived: true, deleted: false },
        message: 'Item appears in past orders, so it was archived instead of deleted.',
      });
      return;
    }

    await db.orm.public.MenuItem.where({ id }).deleteAll();
    res.json({ success: true, data: { id, archived: false, deleted: true } });
  }),
);

/** POST /api/v1/admin/menu-items/:id/restore — brings an archived item back. */
adminMenuItemsRouter.post(
  '/:id/restore',
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParam>;

    const target = await db.orm.public.MenuItem.where({ id }).first();
    if (!target) throw AppError.notFound('Menu item not found');

    const updated = await db.orm.public.MenuItem
      .where({ id })
      .updateFirst({ archivedAt: null, isAvailable: true });

    res.json({ success: true, data: publicItem(updated ?? target) });
  }),
);
