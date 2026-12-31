import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { db } from '../prisma/db.js';
import { AppError, asyncHandler } from '../lib/errors.js';
import { generateCsrfToken, sha256Hex } from '../lib/crypto.js';
import { generateGuestToken, generateOrderCode } from '../lib/tokens.js';
import {
  GUEST_CSRF_COOKIE,
  GUEST_SESSION_COOKIE,
  GUEST_SESSION_TTL_MS,
  guestCsrfCookieOptions,
  guestSessionCookieOptions,
} from '../lib/cookies.js';
import { authenticateGuest, guestCsrfProtection } from '../middleware/guestAuth.js';
import { guestSessionLimiter, orderLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';

/**
 * Customer-facing table session + ordering API.
 *
 * Mounted at /api/v1/public/session. The browser never sends a table or session
 * id: everything below is derived from the httpOnly `rf_guest` cookie.
 */
export const customerRouter = Router();

const createSessionSchema = z.object({
  token: z.string().trim().min(8).max(200),
});

const orderLineSchema = z.object({
  menuItemId: z.string().uuid(),
  quantity: z.coerce.number().int().min(1).max(50),
  note: z.string().trim().max(200).optional(),
});

const createOrderSchema = z.object({
  items: z.array(orderLineSchema).min(1).max(50),
  paymentMethod: z.enum(['ONLINE', 'CASH', 'BKASH', 'NAGAD', 'DBBL_CARD']),
  note: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(8).max(100),
});

/** '199.50' -> 19950. All arithmetic happens in integer cents. */
function toCents(value: string): number {
  const parts = value.split('.');
  const whole = parts[0] ?? '0';
  const fraction = parts[1] ?? '';
  return Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
}

/** 19950 -> '199.50' */
function centsToMoney(cents: number): string {
  const whole = Math.floor(cents / 100);
  const rest = String(cents % 100).padStart(2, '0');
  return whole + '.' + rest;
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';
}

/** The order shape the customer app renders — only what a guest may see. */
async function orderPayload(orderId: string) {
  const order = await db.orm.public.Order.where({ id: orderId }).first();
  if (!order) throw AppError.notFound('Order not found');

  const [items, payments] = await Promise.all([
    db.orm.public.OrderItem.where({ orderId }).all(),
    db.orm.public.Payment.where({ orderId }).all(),
  ]);
  const payment = payments.length > 0 ? payments[payments.length - 1] : null;

  return {
    id: order.id,
    code: order.code,
    status: order.status,
    subtotal: order.subtotal,
    serviceFee: order.serviceFee,
    total: order.total,
    note: order.note,
    createdAt: order.createdAt,
    paidAt: order.paidAt,
    paymentMethod: payment ? payment.method : null,
    paymentStatus: payment ? payment.status : null,
    items: items.map((item) => ({
      id: item.id,
      menuItemId: item.menuItemId,
      name: item.nameSnapshot,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      lineTotal: item.lineTotal,
      note: item.note,
    })),
  };
}

/**
 * POST /api/v1/public/session
 *
 * Body: { token } — the random token printed on the table's QR code.
 *
 * Creates a private TableSession, puts its random guest token in an httpOnly
 * cookie and returns the table number so the app can replace the URL. A table
 * that is disabled, or an old token that was regenerated, no longer matches a
 * row and is rejected with 404.
 */
customerRouter.post(
  '/',
  guestSessionLimiter,
  validate({ body: createSessionSchema }),
  asyncHandler(async (req, res) => {
    const { token } = req.body as z.infer<typeof createSessionSchema>;

    const table = await db.orm.public.Table.where({ qrToken: token }).first();
    if (!table || !table.isActive) {
      throw AppError.notFound('This QR code is not valid. Please ask a member of staff for help.');
    }

    const guestSecret = generateGuestToken();
    const csrfSecret = generateCsrfToken();

    const session = await db.orm.public.TableSession.create({
      tableId: table.id,
      guestToken: guestSecret,
      csrfHash: sha256Hex(csrfSecret),
      expiresAt: new Date(Date.now() + GUEST_SESSION_TTL_MS),
    });

    res.cookie(GUEST_SESSION_COOKIE, guestSecret, guestSessionCookieOptions());
    res.cookie(GUEST_CSRF_COOKIE, csrfSecret, guestCsrfCookieOptions());

    res.status(201).json({
      success: true,
      data: {
        tableNumber: table.number,
        openedAt: session.openedAt,
        expiresAt: session.expiresAt,
      },
    });
  }),
);

/**
 * POST /api/v1/public/session/demo
 *
 * Helper for demos: opens a normal table session at the first active table
 * without needing the QR code, so the ordering + payment flow can be tried on a
 * desktop. Available outside production, or in production when
 * DEMO_SESSION_ENABLED=true.
 */
customerRouter.post(
  '/demo',
  guestSessionLimiter,
  asyncHandler(async (_req, res) => {
    if (env.NODE_ENV === 'production' && !env.DEMO_SESSION_ENABLED) {
      throw AppError.notFound('Not found');
    }

    const tables = await db.orm.public.Table.orderBy((table) => table.number.asc()).all();
    const table = tables.find((row) => row.isActive);
    if (!table) throw AppError.notFound('No active table to open a session at');

    const guestSecret = generateGuestToken();
    const csrfSecret = generateCsrfToken();

    const session = await db.orm.public.TableSession.create({
      tableId: table.id,
      guestToken: guestSecret,
      csrfHash: sha256Hex(csrfSecret),
      expiresAt: new Date(Date.now() + GUEST_SESSION_TTL_MS),
    });

    res.cookie(GUEST_SESSION_COOKIE, guestSecret, guestSessionCookieOptions());
    res.cookie(GUEST_CSRF_COOKIE, csrfSecret, guestCsrfCookieOptions());

    res.status(201).json({
      success: true,
      data: {
        tableNumber: table.number,
        openedAt: session.openedAt,
        expiresAt: session.expiresAt,
      },
    });
  }),
);

/** GET /api/v1/public/session — where am I, from the cookie only. */
customerRouter.get(
  '/',
  authenticateGuest,
  asyncHandler(async (req, res) => {
    const guest = req.guest!;
    res.json({
      success: true,
      data: {
        tableNumber: guest.tableNumber,
        openedAt: guest.openedAt,
        expiresAt: guest.expiresAt,
      },
    });
  }),
);

/** GET /api/v1/public/session/orders — only this session's own orders. */
customerRouter.get(
  '/orders',
  authenticateGuest,
  asyncHandler(async (req, res) => {
    const guest = req.guest!;

    const orders = await db.orm.public.Order
      .where({ sessionId: guest.sessionId })
      .orderBy((order) => order.createdAt.desc())
      .all();

    const payloads = [];
    for (const order of orders) payloads.push(await orderPayload(order.id));

    res.json({
      success: true,
      data: {
        tableNumber: guest.tableNumber,
        sessionExpiresAt: guest.expiresAt,
        orders: payloads,
      },
    });
  }),
);

/**
 * POST /api/v1/public/session/orders
 *
 * Body: { items: [{ menuItemId, quantity, note? }], paymentMethod, note?,
 *         idempotencyKey }
 *
 * The browser sends ids and quantities only — every price is read from the
 * database here. Sold-out, archived or hidden items are rejected. A repeated
 * idempotency key returns the order that was already created.
 */
customerRouter.post(
  '/orders',
  orderLimiter,
  authenticateGuest,
  guestCsrfProtection,
  validate({ body: createOrderSchema }),
  asyncHandler(async (req, res) => {
    const guest = req.guest!;
    const input = req.body as z.infer<typeof createOrderSchema>;

    // 1. A retry (double click, network retry) returns the original order.
    const existing = await db.orm.public.Order
      .where({ idempotencyKey: input.idempotencyKey })
      .first();
    if (existing) {
      if (existing.sessionId !== guest.sessionId) {
        throw AppError.conflict('This request key has already been used');
      }
      res.json({ success: true, data: await orderPayload(existing.id) });
      return;
    }

    // 2. Price every line from the database, never from the request body.
    const [menuItems, categories] = await Promise.all([
      db.orm.public.MenuItem.where({ archivedAt: null }).all(),
      db.orm.public.Category.all(),
    ]);
    const itemById = new Map(menuItems.map((item) => [item.id, item]));
    const categoryById = new Map(categories.map((category) => [category.id, category]));

    const lines = input.items.map((line) => {
      const item = itemById.get(line.menuItemId);
      if (!item) {
        throw new AppError(409, 'CONFLICT', 'One of your items is no longer on the menu. Please refresh and try again.');
      }
      const category = categoryById.get(item.categoryId);
      if (!category || !category.isActive) {
        throw new AppError(409, 'CONFLICT', item.name + ' is not available right now.');
      }
      if (!item.isAvailable) {
        throw new AppError(409, 'CONFLICT', item.name + ' is sold out.');
      }

      const unitCents = toCents(item.price);
      const lineCents = unitCents * line.quantity;
      return {
        item,
        quantity: line.quantity,
        note: line.note ?? null,
        unitPrice: centsToMoney(unitCents),
        lineTotal: centsToMoney(lineCents),
        lineCents,
      };
    });

    const subtotalCents = lines.reduce((sum, line) => sum + line.lineCents, 0);
    if (subtotalCents <= 0) throw AppError.badRequest('The order is empty');

    const subtotal = centsToMoney(subtotalCents);
    const total = subtotal;

    // 3. Short human ticket code, checked for collisions before insert.
    let code = generateOrderCode();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const clash = await db.orm.public.Order.where({ code }).first();
      if (!clash) break;
      code = generateOrderCode();
    }

    let orderId: string;
    try {
      orderId = await db.transaction(async (tx) => {
        const order = await tx.orm.public.Order.create({
          code,
          sessionId: guest.sessionId,
          // Money has not been received yet: the kitchen queue never sees this.
          status: 'PENDING_PAYMENT',
          subtotal,
          serviceFee: '0.00',
          total,
          note: input.note ?? null,
          idempotencyKey: input.idempotencyKey,
        });

        for (const line of lines) {
          await tx.orm.public.OrderItem.create({
            orderId: order.id,
            menuItemId: line.item.id,
            nameSnapshot: line.item.name,
            unitPrice: line.unitPrice,
            quantity: line.quantity,
            lineTotal: line.lineTotal,
            note: line.note,
          });
        }

        await tx.orm.public.Payment.create({
          orderId: order.id,
          amount: total,
          method: input.paymentMethod,
          status: 'PENDING',
        });

        return order.id;
      });
    } catch (error) {
      // Two clicks racing with the same key: return the order that won.
      if (isUniqueViolation(error)) {
        const winner = await db.orm.public.Order
          .where({ idempotencyKey: input.idempotencyKey })
          .first();
        if (winner && winner.sessionId === guest.sessionId) {
          res.json({ success: true, data: await orderPayload(winner.id) });
          return;
        }
        if (winner) throw AppError.conflict('This request key has already been used');
      }
      throw error;
    }

    res.status(201).json({ success: true, data: await orderPayload(orderId) });
  }),
);

/** Payment methods the customer app can settle online. */
const ONLINE_PAY_METHODS = new Set(['BKASH', 'NAGAD', 'DBBL_CARD', 'ONLINE']);

/**
 * POST /api/v1/public/session/orders/:id/pay
 *
 * Demo gateway: for a mobile-banking or card order it approves the payment and
 * moves the order from PENDING_PAYMENT to PAID (which is what unlocks the
 * kitchen). Cash orders are settled by staff and cannot be paid here.
 *
 * Only the session that owns the order can pay it.
 */
customerRouter.post(
  '/orders/:id/pay',
  orderLimiter,
  authenticateGuest,
  guestCsrfProtection,
  validate({ params: z.object({ id: z.string().uuid() }) }),
  asyncHandler(async (req, res) => {
    const guest = req.guest!;
    const { id } = req.params as { id: string };

    const order = await db.orm.public.Order.where({ id }).first();
    if (!order || order.sessionId !== guest.sessionId) {
      throw AppError.notFound('Order not found');
    }
    if (order.status !== 'PENDING_PAYMENT') {
      throw AppError.conflict('This order is not awaiting payment');
    }

    const payments = await db.orm.public.Payment.where({ orderId: id }).all();
    const payment = payments.length > 0 ? payments[payments.length - 1] : null;
    if (!payment) throw AppError.notFound('No payment record for this order');
    if (!ONLINE_PAY_METHODS.has(payment.method)) {
      throw AppError.badRequest('Cash orders are paid to a staff member, not online');
    }
    if (payment.status === 'PAID') throw AppError.conflict('This order is already paid');

    const paidAt = new Date();
    await db.transaction(async (tx) => {
      await tx.orm.public.Payment.where({ id: payment.id }).updateFirst({
        status: 'PAID',
        paidAt,
        // Demo transaction id — replace with the real gateway id in Module 5.
        gatewayTransactionId: 'DEMO-' + payment.method + '-' + crypto.randomUUID().slice(0, 8),
      });
      // Payment is in: the ticket now goes straight to the kitchen.
      await tx.orm.public.Order
        .where({ id })
        .updateFirst({ status: 'SENT_TO_KITCHEN', paidAt, sentToKitchenAt: paidAt });
    });

    res.json({ success: true, data: await orderPayload(id) });
  }),
);
