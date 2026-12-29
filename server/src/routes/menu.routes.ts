import { Router } from 'express';
import { asyncHandler } from '../lib/errors.js';
import { db } from '../prisma/db.js';

export const menuRouter = Router();

/**
 * GET /api/v1/menu — public, read-only menu.
 * Customers scan a QR code and need the menu before they have any session,
 * so this endpoint never exposes staff or order data.
 */
menuRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const categories = await db.orm.public.Category
      .where({ isActive: true })
      .orderBy((category) => category.sortOrder.asc())
      .include('items', (items) =>
        items.where({ isAvailable: true }).orderBy((item) => item.sortOrder.asc()),
      )
      .all();

    res.json({ success: true, data: categories });
  }),
);
