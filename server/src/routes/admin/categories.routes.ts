import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../prisma/db.js';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { slugify, uniqueSlug } from '../../lib/slug.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { csrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';

const idParam = z.object({ id: z.string().uuid() });

const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(60),
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes')
    .max(48)
    .optional(),
});

const updateCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(60).optional(),
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and dashes')
      .max(48)
      .optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

const reorderSchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(200),
});

export const adminCategoriesRouter = Router();

adminCategoriesRouter.use(authenticate, csrfProtection, requireRole('ADMIN'));

type CategoryRow = { id: string; name: string; slug: string; sortOrder: number; isActive: boolean };

function publicCategory(row: CategoryRow, itemCount?: number) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    ...(itemCount === undefined ? {} : { itemCount }),
  };
}

/** GET /api/v1/admin/categories — every category, hidden ones included. */
adminCategoriesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const categories = await db.orm.public.Category
      .orderBy((category) => category.sortOrder.asc())
      .include('items', (items) => items.where({ archivedAt: null }).count())
      .all();

    // `items` is only the live (non-archived) item count from the include above.
    res.json({
      success: true,
      data: categories.map((category) => publicCategory(category, Number(category.items ?? 0))),
    });
  }),
);

/** POST /api/v1/admin/categories */
adminCategoriesRouter.post(
  '/',
  validate({ body: createCategorySchema }),
  asyncHandler(async (req, res) => {
    const { name, slug } = req.body as z.infer<typeof createCategorySchema>;

    const existing = await db.orm.public.Category.all();
    const takenSlugs = new Set(existing.map((category) => category.slug));
    if (existing.some((category) => category.name.toLowerCase() === name.toLowerCase())) {
      throw AppError.conflict('A category with this name already exists');
    }

    const finalSlug = slug ? slug : uniqueSlug(slugify(name), takenSlugs);
    if (takenSlugs.has(finalSlug)) throw AppError.conflict('A category with this slug already exists');

    const nextSortOrder = existing.reduce((max, category) => Math.max(max, category.sortOrder), -1) + 1;

    const created = await db.orm.public.Category.create({
      name,
      slug: finalSlug,
      sortOrder: nextSortOrder,
    });

    res.status(201).json({ success: true, data: publicCategory(created, 0) });
  }),
);

/** PATCH /api/v1/admin/categories/:id — rename, re-slug, hide/show or move. */
adminCategoriesRouter.patch(
  '/:id',
  validate({ params: idParam, body: updateCategorySchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParam>;
    const patch = req.body as z.infer<typeof updateCategorySchema>;

    const target = await db.orm.public.Category.where({ id }).first();
    if (!target) throw AppError.notFound('Category not found');

    if (patch.name && patch.name.toLowerCase() !== target.name.toLowerCase()) {
      const clash = await db.orm.public.Category.where({ name: patch.name }).first();
      if (clash && clash.id !== id) throw AppError.conflict('A category with this name already exists');
    }
    if (patch.slug && patch.slug !== target.slug) {
      const clash = await db.orm.public.Category.where({ slug: patch.slug }).first();
      if (clash && clash.id !== id) throw AppError.conflict('A category with this slug already exists');
    }

    const updated = await db.orm.public.Category.where({ id }).updateFirst(patch);
    res.json({ success: true, data: publicCategory(updated ?? target) });
  }),
);

/**
 * POST /api/v1/admin/categories/reorder
 * Body: { ids: ["…", "…"] } — the array order becomes the new display order.
 */
adminCategoriesRouter.post(
  '/reorder',
  validate({ body: reorderSchema }),
  asyncHandler(async (req, res) => {
    const { ids } = req.body as z.infer<typeof reorderSchema>;

    const existing = await db.orm.public.Category.all();
    const known = new Set(existing.map((category) => category.id));

    const unknown = ids.filter((id) => !known.has(id));
    if (unknown.length > 0) throw AppError.badRequest(`Unknown category ids: ${unknown.join(', ')}`);
    if (new Set(ids).size !== ids.length) throw AppError.badRequest('Duplicate ids in the reorder request');

    await db.transaction(async (tx) => {
      for (const [index, id] of ids.entries()) {
        await tx.orm.public.Category.where({ id }).updateFirst({ sortOrder: index });
      }
    });

    const categories = await db.orm.public.Category
      .orderBy((category) => category.sortOrder.asc())
      .all();

    res.json({ success: true, data: categories.map((category) => publicCategory(category)) });
  }),
);
