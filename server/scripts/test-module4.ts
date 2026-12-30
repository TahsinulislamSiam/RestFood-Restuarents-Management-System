/**
 * Module 4 smoke test — run against a live server:
 *
 *   npm run server                  (in another terminal)
 *   npx tsx scripts/test-module4.ts
 *
 * Covers: QR token → private table session cookie, one session per phone,
 * old/disabled QR rejection, session derived from the cookie only, server-side
 * pricing (a tampered price is ignored), sold-out/hidden item rejection,
 * idempotent checkout, cross-session isolation, expiry, receptionist close.
 */
import { db } from '../src/prisma/db.js';

const BASE = process.env.API_BASE ?? 'http://localhost:4000/api/v1';
const SEED_PASSWORD = ['RestFood', '@123'].join('');

class Client {
  jar: Map<string, string> = new Map();
  csrf: string | null = null;

  private cookieHeader() {
    return [...this.jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  private absorb(res: Response) {
    for (const raw of res.headers.getSetCookie()) {
      const [pair] = raw.split(';');
      const index = pair.indexOf('=');
      const name = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (value === '') this.jar.delete(name);
      else this.jar.set(name, value);
    }
    this.csrf = this.jar.get('rf_csrf') ?? this.jar.get('rf_guest_csrf') ?? null;
  }

  async request(
    method: string,
    path: string,
    options: { body?: unknown; csrf?: boolean; headers?: Record<string, string> } = {},
  ) {
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    const cookie = this.cookieHeader();
    if (cookie) headers.Cookie = cookie;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.csrf !== false && this.csrf && method !== 'GET') headers['X-CSRF-Token'] = this.csrf;

    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    this.absorb(res);

    const type = res.headers.get('content-type') ?? '';
    const body = type.includes('json') ? await res.json() : await res.text();
    return { status: res.status, body: body as any, headers: res.headers };
  }

  get = (path: string) => this.request('GET', path);
  post = (path: string, body?: unknown, csrf = true) => this.request('POST', path, { body, csrf });
  patch = (path: string, body?: unknown) => this.request('PATCH', path, { body });
  del = (path: string) => this.request('DELETE', path);
}

let pass = 0;
let fail = 0;

function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`  PASS  ${label}`);
  } else {
    fail += 1;
    console.log(`  FAIL  ${label}`, detail === undefined ? '' : JSON.stringify(detail).slice(0, 260));
  }
}

async function signIn(email: string) {
  const client = new Client();
  const res = await client.request('POST', '/auth/login', {
    body: { email, password: SEED_PASSWORD },
    csrf: false,
  });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status}`);
  return client;
}

function cents(value: string): number {
  return Math.round(Number(value) * 100);
}

const createdOrderKeys: string[] = [];
const createdGuestTokens: string[] = [];

async function main() {
  const admin = await signIn('admin@restfood.local');
  const reception = await signIn('reception@restfood.local');
  const chef = await signIn('chef@restfood.local');

  const t1 = await db.orm.public.Table.where({ number: 'T1' }).first();
  const t2 = await db.orm.public.Table.where({ number: 'T2' }).first();
  const t3 = await db.orm.public.Table.where({ number: 'T3' }).first();
  if (!t1 || !t2 || !t3) throw new Error('Seeded tables T1/T2/T3 are missing — run `npm run seed`');

  // Make sure the tables we use are enabled.
  for (const table of [t1, t2, t3]) {
    if (!table.isActive) await admin.patch(`/admin/tables/${table.id}`, { isActive: true });
  }

  const guestA = new Client();
  const guestB = new Client();
  const guestC = new Client();

  console.log('\n1) QR scan → private table session');
  const noToken = await new Client().post('/public/session', { token: 'not-a-real-token-at-all-000000000000' });
  check('unknown QR token → 404', noToken.status === 404, noToken.body);

  const scanA = await guestA.post('/public/session', { token: t1.qrToken }, false);
  check('valid QR token → 201', scanA.status === 201, scanA.body);
  check('server returns the table number', scanA.body?.data?.tableNumber === 'T1', scanA.body?.data);

  const setCookies = scanA.headers.getSetCookie();
  const guestCookie = setCookies.find((raw) => raw.startsWith('rf_guest='));
  const csrfCookie = setCookies.find((raw) => raw.startsWith('rf_guest_csrf='));
  check('rf_guest cookie is set', Boolean(guestCookie));
  check('rf_guest is HttpOnly', /\bHttpOnly\b/i.test(guestCookie ?? ''), guestCookie);
  check('rf_guest is Secure', /\bSecure\b/i.test(guestCookie ?? ''), guestCookie);
  check('rf_guest is SameSite=Lax', /SameSite=Lax/i.test(guestCookie ?? ''), guestCookie);
  check('rf_guest_csrf cookie is readable (not HttpOnly)', Boolean(csrfCookie) && !/\bHttpOnly\b/i.test(csrfCookie ?? ''), csrfCookie);

  createdGuestTokens.push(guestA.jar.get('rf_guest') ?? '');

  const meA = await guestA.get('/public/session');
  check('GET /public/session → 200 from cookie only', meA.status === 200 && meA.body?.data?.tableNumber === 'T1', meA.body);

  const anonMe = await new Client().get('/public/session');
  check('no cookie → 401', anonMe.status === 401, anonMe.body);

  console.log('\n2) Old QR token and disabled table');
  const oldToken = t2.qrToken;
  await admin.post(`/admin/tables/${t2.id}/qr/regenerate`);
  const oldScan = await new Client().post('/public/session', { token: oldToken }, false);
  check('regenerated (old) QR token → 404', oldScan.status === 404, oldScan.body);

  await admin.patch(`/admin/tables/${t3.id}`, { isActive: false });
  const disabledScan = await new Client().post('/public/session', { token: t3.qrToken }, false);
  check('disabled table → 404', disabledScan.status === 404, disabledScan.body);
  await admin.patch(`/admin/tables/${t3.id}`, { isActive: true });

  console.log('\n3) Each phone gets its own session on the same table');
  const scanB = await guestB.post('/public/session', { token: t1.qrToken }, false);
  check('second phone on the same table → 201', scanB.status === 201, scanB.body);
  createdGuestTokens.push(guestB.jar.get('rf_guest') ?? '');
  check('the two phones hold different cookies', guestA.jar.get('rf_guest') !== guestB.jar.get('rf_guest'));

  const sessionA = await db.orm.public.TableSession.where({ guestToken: guestA.jar.get('rf_guest')! }).first();
  const sessionB = await db.orm.public.TableSession.where({ guestToken: guestB.jar.get('rf_guest')! }).first();
  check('two distinct TableSession rows at table T1', Boolean(sessionA) && Boolean(sessionB) && sessionA!.id !== sessionB!.id);

  console.log('\n4) Ordering — prices come from the server');
  const menu = await new Client().get('/public/menu');
  const flatItems = (menu.body?.data ?? []).flatMap((category: any) =>
    category.items.map((item: any) => ({ ...item, categoryId: category.id })),
  );
  const dish = flatItems.find((item: any) => item.isAvailable && item.name === 'Lassi');
  const dish2 = flatItems.find((item: any) => item.isAvailable && item.name === 'Lemon Iced Tea') ?? dish;
  const pick = dish ?? flatItems.find((item: any) => item.isAvailable);
  if (!pick) throw new Error('No available menu item to order');

  const keyA = 'm4-' + crypto.randomUUID();
  createdOrderKeys.push(keyA);

  const noCsrf = await guestA.request('POST', '/public/session/orders', {
    body: { items: [{ menuItemId: pick.id, quantity: 1 }], paymentMethod: 'CASH', idempotencyKey: keyA },
    csrf: false,
  });
  check('order without X-CSRF-Token → 403 CSRF_FAILED', noCsrf.status === 403 && noCsrf.body?.error?.code === 'CSRF_FAILED', noCsrf.body);

  const wrongCsrf = await guestA.request('POST', '/public/session/orders', {
    body: { items: [{ menuItemId: pick.id, quantity: 1 }], paymentMethod: 'CASH', idempotencyKey: keyA },
    csrf: false,
    headers: { 'X-CSRF-Token': 'definitely-wrong' },
  });
  check('order with a wrong X-CSRF-Token → 403 CSRF_FAILED', wrongCsrf.status === 403 && wrongCsrf.body?.error?.code === 'CSRF_FAILED', wrongCsrf.body);

  // The client tries to dictate prices: the server must ignore them all.
  const tampered = await guestA.post('/public/session/orders', {
    items: [{ menuItemId: pick.id, quantity: 2, price: '0.01', unitPrice: '0.01', lineTotal: '0.01' }],
    paymentMethod: 'CASH',
    subtotal: '0.02',
    serviceFee: '0.00',
    total: '0.02',
    idempotencyKey: keyA,
  });
  const expectedTotal = cents(pick.price) * 2;
  check('tampered order → 201', tampered.status === 201, tampered.body);
  check('tampered price is ignored — total uses the menu price', cents(tampered.body?.data?.total) === expectedTotal, {
    got: tampered.body?.data?.total,
    expected: pick.price + ' × 2',
  });
  check('tampered unitPrice is ignored', cents(tampered.body?.data?.items?.[0]?.unitPrice) === cents(pick.price), tampered.body?.data?.items?.[0]);
  check('new order starts as PENDING_PAYMENT (never reaches the kitchen)', tampered.body?.data?.status === 'PENDING_PAYMENT', tampered.body?.data?.status);
  check('payment attempt recorded as PENDING / CASH', tampered.body?.data?.paymentMethod === 'CASH' && tampered.body?.data?.paymentStatus === 'PENDING', tampered.body?.data);
  const orderAId = tampered.body?.data?.id;

  console.log('\n5) Idempotency — a retry does not create a second order');
  const retry = await guestA.post('/public/session/orders', {
    items: [{ menuItemId: pick.id, quantity: 2 }],
    paymentMethod: 'CASH',
    idempotencyKey: keyA,
  });
  check('same idempotency key → same order id', retry.status !== 201 && retry.body?.data?.id === orderAId, { status: retry.status, id: retry.body?.data?.id });

  const listA = await guestA.get('/public/session/orders');
  check('only one order exists for session A', listA.body?.data?.orders?.length === 1, listA.body?.data?.orders?.length);

  console.log('\n6) One session cannot read or change another session\'s order');
  const listB = await guestB.get('/public/session/orders');
  check('session B sees none of session A\'s orders', listB.body?.data?.orders?.length === 0, listB.body?.data?.orders);
  check('session B response has the right table number', listB.body?.data?.tableNumber === 'T1', listB.body?.data?.tableNumber);

  const steal = await guestB.post('/public/session/orders', {
    items: [{ menuItemId: pick.id, quantity: 1 }],
    paymentMethod: 'CASH',
    idempotencyKey: keyA,
  });
  check('session B reusing session A\'s idempotency key → 409', steal.status === 409, steal.body);

  // A body-supplied table/session id must be ignored — the cookie decides.
  const keyB = 'm4-' + crypto.randomUUID();
  createdOrderKeys.push(keyB);
  const spoof = await guestB.post('/public/session/orders', {
    items: [{ menuItemId: pick.id, quantity: 1 }],
    paymentMethod: 'ONLINE',
    tableId: t2.id,
    tableNumber: 'T2',
    sessionId: sessionA!.id,
    idempotencyKey: keyB,
  });
  check('order with a spoofed tableId/sessionId → 201', spoof.status === 201, spoof.body);
  const spoofSession = await db.orm.public.TableSession
    .where({ guestToken: guestB.jar.get('rf_guest')! })
    .first();
  const spoofRow = await db.orm.public.Order.where({ id: spoof.body?.data?.id }).first();
  check('spoofed order belongs to session B (cookie), not the sent ids', spoofRow?.sessionId === spoofSession?.id, spoofRow?.sessionId);
  check('session A still sees exactly one order', (await guestA.get('/public/session/orders')).body?.data?.orders?.length === 1);

  console.log('\n7) Sold-out and hidden items are rejected');
  await admin.patch(`/admin/menu-items/${pick.id}`, { isAvailable: false });
  const keySoldOut = 'm4-' + crypto.randomUUID();
  createdOrderKeys.push(keySoldOut);
  const soldOut = await guestA.post('/public/session/orders', {
    items: [{ menuItemId: pick.id, quantity: 1 }],
    paymentMethod: 'CASH',
    idempotencyKey: keySoldOut,
  });
  check('sold-out item → 409', soldOut.status === 409, soldOut.body);
  await admin.patch(`/admin/menu-items/${pick.id}`, { isAvailable: true });

  const hiddenCategoryId = pick.categoryId;
  await admin.patch(`/admin/categories/${hiddenCategoryId}`, { isActive: false });
  const keyHidden = 'm4-' + crypto.randomUUID();
  createdOrderKeys.push(keyHidden);
  const hidden = await guestA.post('/public/session/orders', {
    items: [{ menuItemId: pick.id, quantity: 1 }],
    paymentMethod: 'CASH',
    idempotencyKey: keyHidden,
  });
  check('item in a hidden category → 409', hidden.status === 409, hidden.body);
  await admin.patch(`/admin/categories/${hiddenCategoryId}`, { isActive: true });

  const keyEmpty = 'm4-' + crypto.randomUUID();
  const emptyOrder = await guestA.post('/public/session/orders', {
    items: [],
    paymentMethod: 'CASH',
    idempotencyKey: keyEmpty,
  });
  check('empty item list → 400 VALIDATION_ERROR', emptyOrder.status === 400 && emptyOrder.body?.error?.code === 'VALIDATION_ERROR', emptyOrder.body);

  check(
    'order endpoint is rate limited (RateLimit header present)',
    Boolean(tampered.headers.get('ratelimit') ?? tampered.headers.get('ratelimit-policy')),
    [...tampered.headers.entries()].filter(([key]) => key.toLowerCase().includes('ratelimit')),
  );

  console.log('\n8) Expiry');
  const scanC = await guestC.post('/public/session', { token: t1.qrToken }, false);
  createdGuestTokens.push(guestC.jar.get('rf_guest') ?? '');
  check('third phone opens its own session → 201', scanC.status === 201, scanC.body);
  await db.orm.public.TableSession
    .where({ guestToken: guestC.jar.get('rf_guest')! })
    .updateFirst({ expiresAt: new Date(Date.now() - 1000) });
  const expiredMe = await guestC.get('/public/session');
  check('expired session → 401', expiredMe.status === 401, expiredMe.body);

  console.log('\n9) Receptionist closes all sessions for a table');
  const chefClose = await chef.post(`/staff/tables/${t1.id}/close-sessions`);
  check('CHEF closing sessions → 403', chefClose.status === 403, chefClose.body);

  const tablesList = await reception.get('/staff/tables');
  const t1Row = tablesList.body?.data?.find((row: any) => row.id === t1.id);
  check('receptionist sees open session counts', tablesList.status === 200 && (t1Row?.openSessions ?? 0) >= 2, t1Row);

  const closed = await reception.post(`/staff/tables/${t1.id}/close-sessions`);
  check('RECEPTIONIST closes all T1 sessions → 200', closed.status === 200 && closed.body?.data?.closed >= 2, closed.body);

  const afterCloseA = await guestA.get('/public/session');
  check('session A no longer works after the table is closed', afterCloseA.status === 401, afterCloseA.body);
  const afterCloseOrders = await guestA.get('/public/session/orders');
  check('closed session cannot read its orders either', afterCloseOrders.status === 401, afterCloseOrders.body);

  // Tidy up the rows this test created.
  for (const key of createdOrderKeys) {
    const order = await db.orm.public.Order.where({ idempotencyKey: key }).first();
    if (order) {
      await db.orm.public.Payment.where({ orderId: order.id }).deleteAll();
      await db.orm.public.OrderItem.where({ orderId: order.id }).deleteAll();
      await db.orm.public.Order.where({ id: order.id }).deleteAll();
    }
  }
  for (const token of createdGuestTokens) {
    if (!token) continue;
    await db.orm.public.TableSession.where({ guestToken: token }).deleteAll();
  }

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error('\nTest run crashed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.close();
  });

export {};
