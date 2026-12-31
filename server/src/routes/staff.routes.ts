import { Router } from 'express';
import { z } from 'zod';
import { db } from '../prisma/db.js';
import { AppError, asyncHandler } from '../lib/errors.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { csrfProtection } from '../middleware/csrf.js';
import { validate } from '../middleware/validate.js';

const availabilityBody = z.object({ isAvailable: z.boolean() });
const idParam = z.object({ id: z.string().uuid() });
const tableIdParam = z.object({ id: z.string().uuid() });

export const staffRouter = Router();

/**
 * Staff-facing menu endpoints. Reception and the kitchen both need to flip an
 * item between "available" and "sold out" while service is running.
 */
staffRouter.use(authenticate, csrfProtection, requireRole('ADMIN', 'RECEPTIONIST', 'CHEF'));

/** GET /api/v1/staff/menu-items — flat list with the category name, for the toggle screens. */
staffRouter.get(
  '/menu-items',
  asyncHandler(async (_req, res) => {
    const [categories, items] = await Promise.all([
      db.orm.public.Category.all(),
      db.orm.public.MenuItem.where({ archivedAt: null }).orderBy((item) => item.sortOrder.asc()).all(),
    ]);

    const categoryById = new Map(categories.map((category) => [category.id, category]));

    res.json({
      success: true,
      data: items
        .map((item) => {
          const category = categoryById.get(item.categoryId);
          return {
            id: item.id,
            name: item.name,
            price: item.price,
            imageUrl: item.imageUrl,
            isAvailable: item.isAvailable,
            categoryId: item.categoryId,
            categoryName: category?.name ?? 'Uncategorised',
            categoryIsActive: category?.isActive ?? false,
            categorySortOrder: category?.sortOrder ?? 0,
            sortOrder: item.sortOrder,
          };
        })
        .sort((a, b) => a.categorySortOrder - b.categorySortOrder || a.sortOrder - b.sortOrder),
    });
  }),
);

/**
 * PATCH /api/v1/staff/menu-items/:id/availability
 * Body: { isAvailable: false } → marks the item sold out for every customer.
 */
staffRouter.patch(
  '/menu-items/:id/availability',
  validate({ params: idParam, body: availabilityBody }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParam>;
    const { isAvailable } = req.body as z.infer<typeof availabilityBody>;

    const target = await db.orm.public.MenuItem.where({ id }).first();
    if (!target) throw AppError.notFound('Menu item not found');
    if (target.archivedAt) throw AppError.badRequest('This item is archived and cannot be changed');

    const updated = await db.orm.public.MenuItem.where({ id }).updateFirst({ isAvailable });

    res.json({
      success: true,
      data: {
        id,
        isAvailable: updated?.isAvailable ?? isAvailable,
        updatedBy: req.staff?.name ?? null,
      },
    });
  }),
);

/**
 * GET /api/v1/staff/tables — tables with how many customer sessions are open,
 * so reception can see who is still seated (ADMIN + RECEPTIONIST only).
 */
staffRouter.get(
  '/tables',
  requireRole('ADMIN', 'RECEPTIONIST'),
  asyncHandler(async (_req, res) => {
    const [tables, openSessions] = await Promise.all([
      db.orm.public.Table.orderBy((table) => table.number.asc()).all(),
      db.orm.public.TableSession.where({ status: 'OPEN' }).all(),
    ]);

    const openByTable = new Map<string, number>();
    for (const session of openSessions) {
      openByTable.set(session.tableId, (openByTable.get(session.tableId) ?? 0) + 1);
    }

    res.json({
      success: true,
      data: tables.map((table) => ({
        id: table.id,
        number: table.number,
        seats: table.seats,
        location: table.location,
        isActive: table.isActive,
        openSessions: openByTable.get(table.id) ?? 0,
      })),
    });
  }),
);

/**
 * POST /api/v1/staff/tables/:id/close-sessions
 * Closes every OPEN customer session at this table — the guests' cookies stop
 * working immediately. ADMIN + RECEPTIONIST only.
 */
staffRouter.post(
  '/tables/:id/close-sessions',
  requireRole('ADMIN', 'RECEPTIONIST'),
  validate({ params: tableIdParam }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof tableIdParam>;

    const table = await db.orm.public.Table.where({ id }).first();
    if (!table) throw AppError.notFound('Table not found');

    const openSessions = await db.orm.public.TableSession
      .where({ tableId: id, status: 'OPEN' })
      .all();

    if (openSessions.length > 0) {
      const closedAt = new Date();
      await db.transaction(async (tx) => {
        for (const session of openSessions) {
          await tx.orm.public.TableSession
            .where({ id: session.id })
            .updateFirst({ status: 'CLOSED', closedAt });
        }
      });
    }

    res.json({ success: true, data: { tableId: id, closed: openSessions.length } });
  }),
);

// ─────────────────────────────────────────────────────────────
// Kitchen queue — only orders that have been paid for appear here.
// ─────────────────────────────────────────────────────────────

/** GET /api/v1/staff/orders — paid tickets waiting in the kitchen (ADMIN + CHEF). */
staffRouter.get(
  '/orders',
  requireRole('ADMIN', 'CHEF'),
  asyncHandler(async (_req, res) => {
    const orders = await db.orm.public.Order
      .where({ status: 'SENT_TO_KITCHEN' })
      .orderBy((order) => order.sentToKitchenAt.asc())
      .all();

    const [sessions, tables] = await Promise.all([
      db.orm.public.TableSession.all(),
      db.orm.public.Table.all(),
    ]);
    const sessionById = new Map(sessions.map((session) => [session.id, session]));
    const tableById = new Map(tables.map((table) => [table.id, table]));

    const payload = [];
    for (const order of orders) {
      const items = await db.orm.public.OrderItem.where({ orderId: order.id }).all();
      const session = sessionById.get(order.sessionId);
      const table = session ? tableById.get(session.tableId) : undefined;

      payload.push({
        id: order.id,
        code: order.code,
        status: order.status,
        tableNumber: table ? table.number : null,
        note: order.note,
        sentToKitchenAt: order.sentToKitchenAt,
        createdAt: order.createdAt,
        items: items.map((item) => ({
          id: item.id,
          name: item.nameSnapshot,
          quantity: item.quantity,
          note: item.note,
        })),
      });
    }

    res.json({ success: true, data: payload });
  }),
);

/** POST /api/v1/staff/orders/:id/ready — chef marks a ticket as prepared (ADMIN + CHEF). */
staffRouter.post(
  '/orders/:id/ready',
  requireRole('ADMIN', 'CHEF'),
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParam>;

    const order = await db.orm.public.Order.where({ id }).first();
    if (!order) throw AppError.notFound('Order not found');
    if (order.status !== 'SENT_TO_KITCHEN') {
      throw AppError.conflict('This order is not in the kitchen queue');
    }

    const updated = await db.orm.public.Order
      .where({ id })
      .updateFirst({ status: 'READY', readyAt: new Date(), markedReadyBy: req.staff!.id });

    res.json({
      success: true,
      data: { id, code: order.code, status: 'READY', readyAt: updated?.readyAt ?? null },
    });
  }),
);
