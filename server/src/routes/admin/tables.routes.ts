import { Router } from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { db } from '../../prisma/db.js';
import { env } from '../../config/env.js';
import { AppError, asyncHandler } from '../../lib/errors.js';
import { generateQrToken } from '../../lib/tokens.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { csrfProtection } from '../../middleware/csrf.js';
import { validate } from '../../middleware/validate.js';

const idParam = z.object({ id: z.string().uuid() });

const createTableSchema = z.object({
  number: z.string().trim().min(1).max(20),
  seats: z.coerce.number().int().min(1).max(50).default(4),
  location: z.string().trim().max(60).optional(),
});

const updateTableSchema = z
  .object({
    number: z.string().trim().min(1).max(20).optional(),
    seats: z.coerce.number().int().min(1).max(50).optional(),
    location: z.string().trim().max(60).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

const qrQuerySchema = z.object({
  download: z.enum(['1', 'true']).optional(),
});

export const adminTablesRouter = Router();

adminTablesRouter.use(authenticate, csrfProtection, requireRole('ADMIN'));

/**
 * The URL printed on a table's QR code.
 * It carries ONLY the random token — never the table number or the row id — so
 * a photo of one table's code tells an attacker nothing about the others.
 */
function scanUrlFor(token: string): string {
  const base = new URL(env.PUBLIC_SCAN_URL);
  base.searchParams.set('token', token);
  return base.toString();
}

type TableRow = {
  id: string;
  number: string;
  seats: number;
  location: string | null;
  qrToken: string;
  isActive: boolean;
};

function publicTable(table: TableRow) {
  return {
    id: table.id,
    number: table.number,
    seats: table.seats,
    location: table.location,
    isActive: table.isActive,
    // Convenience for the admin UI: the token itself stays out of the payload,
    // the image endpoints below serve the QR code that embeds it.
    qrImageUrl: `/api/v1/admin/tables/${table.id}/qr.png`,
  };
}

/** GET /api/v1/admin/tables */
adminTablesRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const tables = await db.orm.public.Table
      .orderBy((table) => table.number.asc())
      .all();

    res.json({ success: true, data: tables.map(publicTable) });
  }),
);

/** POST /api/v1/admin/tables — a fresh random QR token is generated with the table. */
adminTablesRouter.post(
  '/',
  validate({ body: createTableSchema }),
  asyncHandler(async (req, res) => {
    const { number, seats, location } = req.body as z.infer<typeof createTableSchema>;

    const existing = await db.orm.public.Table.where({ number }).first();
    if (existing) throw AppError.conflict(`Table ${number} already exists`);

    const created = await db.orm.public.Table.create({
      number,
      seats,
      location: location ?? null,
      qrToken: generateQrToken(),
    });
    res.status(201).json({ success: true, data: publicTable(created) });
  }),
);

/** PATCH /api/v1/admin/tables/:id — rename, resize, move or disable. */
adminTablesRouter.patch(
  '/:id',
  validate({ params: idParam, body: updateTableSchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParam>;
    const patch = req.body as z.infer<typeof updateTableSchema>;

    const target = await db.orm.public.Table.where({ id }).first();
    if (!target) throw AppError.notFound('Table not found');

    if (patch.number && patch.number !== target.number) {
      const clash = await db.orm.public.Table.where({ number: patch.number }).first();
      if (clash) throw AppError.conflict(`Table ${patch.number} already exists`);
    }

    const updated = await db.orm.public.Table.where({ id }).updateFirst(patch);

    res.json({ success: true, data: publicTable(updated ?? target) });
  }),
);

/**
 * POST /api/v1/admin/tables/:id/qr/regenerate
 * Replaces the token: the previously printed QR code stops working immediately,
 * because the old token no longer matches any row.
 */
adminTablesRouter.post(
  '/:id/qr/regenerate',
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParam>;

    const target = await db.orm.public.Table.where({ id }).first();
    if (!target) throw AppError.notFound('Table not found');

    const updated = await db.orm.public.Table
      .where({ id })
      .updateFirst({ qrToken: generateQrToken() });

    res.json({ success: true, data: publicTable(updated ?? target) });
  }),
);

/** GET /api/v1/admin/tables/:id/qr.png — QR image for preview or download. */
adminTablesRouter.get(
  '/:id/qr.png',
  validate({ params: idParam, query: qrQuerySchema }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParam>;
    const { download } = (req.validatedQuery ?? {}) as z.infer<typeof qrQuerySchema>;

    const table = await db.orm.public.Table.where({ id }).first();
    if (!table) throw AppError.notFound('Table not found');

    const png = await QRCode.toBuffer(scanUrlFor(table.qrToken), {
      type: 'png',
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 640,
    });

    const filename = `table-${table.number.replace(/[^a-z0-9_-]/gi, '')}-qr.png`;
    if (download) res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.type('image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.send(png);
  }),
);

/** GET /api/v1/admin/tables/:id/qr.svg — vector version, ideal for printing. */
adminTablesRouter.get(
  '/:id/qr.svg',
  validate({ params: idParam }),
  asyncHandler(async (req, res) => {
    const { id } = req.params as z.infer<typeof idParam>;

    const table = await db.orm.public.Table.where({ id }).first();
    if (!table) throw AppError.notFound('Table not found');

    const svg = await QRCode.toString(scanUrlFor(table.qrToken), {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 2,
    });

    res.type('image/svg+xml');
    res.setHeader('Cache-Control', 'no-store');
    res.send(svg);
  }),
);
