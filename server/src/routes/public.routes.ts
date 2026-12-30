import { Router } from 'express';
import { asyncHandler } from '../lib/errors.js';
import { db } from '../prisma/db.js';
import { env } from '../config/env.js';

export const publicRouter = Router();

/**
 * GET /api/v1/public/menu
 *
 * Customer-facing menu: only active categories, only non-archived items, and only
 * the fields a customer needs. Internal data (category flags, sort orders,
 * archive timestamps, stock notes) never leaves the server.
 */
export const publicMenuHandler = asyncHandler(async (_req, res) => {
  const [categories, items] = await Promise.all([
      db.orm.public.Category.where({ isActive: true }).all(),
      db.orm.public.MenuItem.where({ archivedAt: null }).all(),
    ]);

    const orderedCategories = categories.sort((a, b) => a.sortOrder - b.sortOrder);

    const menu = orderedCategories.map((category) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      items: items
        .filter((item) => item.categoryId === category.id)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((item) => ({
          id: item.id,
          name: item.name,
          description: item.description,
          price: item.price,
          imageUrl: item.imageUrl,
          isAvailable: item.isAvailable,
        })),
    }));

  res.json({ success: true, data: menu });
});

publicRouter.get('/menu', publicMenuHandler);

/**
 * GET /api/v1/public/restaurant — the restaurant information panel.
 */
publicRouter.get(
  '/restaurant',
  asyncHandler(async (_req, res) => {
    const info = await db.orm.public.RestaurantInfo.first();

    res.json({
      success: true,
      data: {
        name: info?.name ?? 'RestFood',
        logoUrl: info?.logoUrl ?? null,
        about: info?.about ?? null,
        address: info?.address ?? null,
        phone: info?.phone ?? null,
        openingHours: info?.openingHours ?? null,
        socialLinks: (info?.socialLinks as Record<string, string> | null) ?? null,
        // Where the customer app lives, so the page can show "scan a table QR".
        appUrl: env.PUBLIC_SCAN_URL.replace(/\/scan$/, ''),
      },
    });
  }),
);
