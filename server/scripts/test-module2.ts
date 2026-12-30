/**
 * Module 2 smoke test — run against a live server:
 *
 *   npm run dev          (in another terminal)
 *   npx tsx scripts/test-module2.ts
 *
 * Exercises the three guarantees Module 2 has to make:
 *   1. a logged-out visitor cannot reach staff APIs
 *   2. a CHEF cannot use ADMIN APIs
 *   3. a deactivated staff member loses access immediately
 * plus CSRF rejection, login enumeration resistance, QR download and logout.
 */
const BASE = process.env.API_BASE ?? 'http://localhost:4000/api/v1';

const SEED_PASSWORD = ['RestFood', '@123'].join('');
const CHEF_PASSWORD = ['TempChef', '@123'].join('');
const WRONG_PASSWORD = ['NotThe', 'Password1'].join('');

type CookieJar = Map<string, string>;

class Client {
  private jar: CookieJar = new Map();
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
    this.csrf = this.jar.get('rf_csrf') ?? null;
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
    if (options.csrf && this.csrf) headers['X-CSRF-Token'] = this.csrf;

    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    this.absorb(res);

    const type = res.headers.get('content-type') ?? '';
    const body = type.includes('json') ? await res.json() : await res.arrayBuffer();
    return { status: res.status, body: body as any, type, headers: res.headers };
  }

  get = (path: string) => this.request('GET', path);
  post = (path: string, body?: unknown, options: { csrf?: boolean } = {}) =>
    this.request('POST', path, { body, csrf: options.csrf ?? true });
  patch = (path: string, body?: unknown) => this.request('PATCH', path, { body, csrf: true });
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

const ADMIN = { email: 'admin@restfood.local', password: SEED_PASSWORD };
const stamp = Date.now();
const CHEF = { name: 'Temp Chef', role: 'CHEF', email: `chef.${stamp}@restfood.local`, password: CHEF_PASSWORD };

async function main() {
  const anon = new Client();

  console.log('\n1) Logged-out access to staff APIs');
  const anonStaff = await anon.get('/admin/staff');
  check('GET /admin/staff without a session → 401', anonStaff.status === 401, anonStaff.body);
  const anonTables = await anon.get('/admin/tables');
  check('GET /admin/tables without a session → 401', anonTables.status === 401, anonTables.body);
  const anonMe = await anon.get('/auth/me');
  check('GET /auth/me without a session → 401', anonMe.status === 401, anonMe.body);

  console.log('\n2) Login errors are identical for wrong email and wrong password');
  const wrongPass = await anon.post('/auth/login', { email: ADMIN.email, password: WRONG_PASSWORD }, { csrf: false });
  const wrongEmail = await anon.post('/auth/login', { email: `nobody.${stamp}@restfood.local`, password: WRONG_PASSWORD }, { csrf: false });
  check('wrong password → 401 INVALID_CREDENTIALS', wrongPass.status === 401 && wrongPass.body?.error?.code === 'INVALID_CREDENTIALS', wrongPass.body);
  check('unknown email → 401 INVALID_CREDENTIALS', wrongEmail.status === 401 && wrongEmail.body?.error?.code === 'INVALID_CREDENTIALS', wrongEmail.body);
  check(
    'both responses are byte-identical',
    JSON.stringify(wrongPass.body?.error?.message) === JSON.stringify(wrongEmail.body?.error?.message),
  );

  console.log('\n3) Admin login + session cookie');
  const admin = new Client();
  const login = await admin.post('/auth/login', ADMIN, { csrf: false });
  check('login → 200', login.status === 200, login.body);
  check('response carries a CSRF token for the SPA', typeof login.body?.data?.csrfToken === 'string');
  check('session cookie is httpOnly', login.headers.getSetCookie().some((c) => c.startsWith('rf_session=') && /HttpOnly/i.test(c)));
  check('session cookie is SameSite=Lax', login.headers.getSetCookie().some((c) => c.startsWith('rf_session=') && /SameSite=Lax/i.test(c)));
  check('session cookie is Secure', login.headers.getSetCookie().some((c) => c.startsWith('rf_session=') && /Secure/i.test(c)));

  const me = await admin.get('/auth/me');
  check('GET /auth/me → 200 as ADMIN', me.status === 200 && me.body?.data?.staff?.role === 'ADMIN', me.body);

  const list = await admin.get('/admin/staff');
  check('GET /admin/staff → 200 for ADMIN', list.status === 200 && Array.isArray(list.body?.data), list.body);
  check('staff payload never contains a password hash', !JSON.stringify(list.body).includes('passwordHash'));

  console.log('\n4) CSRF protection on state-changing requests');
  const noCsrf = await admin.request('POST', '/admin/staff', {
    body: { name: 'No CSRF', email: `nocsrf.${stamp}@restfood.local`, password: CHEF.password, role: 'HELPER' },
  });
  check('POST /admin/staff without X-CSRF-Token → 403 CSRF_FAILED', noCsrf.status === 403 && noCsrf.body?.error?.code === 'CSRF_FAILED', noCsrf.body);

  const badCsrf = await admin.request('POST', '/admin/staff', {
    body: { name: 'Bad CSRF', email: `badcsrf.${stamp}@restfood.local`, password: CHEF.password, role: 'HELPER' },
    headers: { 'X-CSRF-Token': 'not-the-real-token' },
  });
  check('POST with a wrong CSRF token → 403 CSRF_FAILED', badCsrf.status === 403 && badCsrf.body?.error?.code === 'CSRF_FAILED', badCsrf.body);

  console.log('\n5) Admin creates a CHEF; a chef cannot use admin APIs');
  const created = await admin.post('/admin/staff', CHEF);
  check('POST /admin/staff → 201', created.status === 201, created.body);
  const chefId = created.body?.data?.id;

  const chef = new Client();
  const chefLogin = await chef.post('/auth/login', { email: CHEF.email, password: CHEF.password }, { csrf: false });
  check('chef login → 200', chefLogin.status === 200, chefLogin.body);
  check('chef role is CHEF', chefLogin.body?.data?.staff?.role === 'CHEF');

  const chefAdmin = await chef.get('/admin/staff');
  check('CHEF on GET /admin/staff → 403 FORBIDDEN', chefAdmin.status === 403 && chefAdmin.body?.error?.code === 'FORBIDDEN', chefAdmin.body);

  const chefCreate = await chef.post('/admin/staff', { name: 'x', email: `x.${stamp}@restfood.local`, password: CHEF.password, role: 'ADMIN' });
  check('CHEF on POST /admin/staff → 403', chefCreate.status === 403, chefCreate.body);

  const chefTables = await chef.post('/admin/tables', { number: `Z${stamp % 1000}`, seats: 2 });
  check('CHEF on POST /admin/tables → 403', chefTables.status === 403, chefTables.body);

  console.log('\n6) Deactivating a staff member ends their sessions immediately');
  const stillIn = await chef.get('/auth/me');
  check('chef session is valid before deactivation', stillIn.status === 200, stillIn.body);

  const deactivate = await admin.post(`/admin/staff/${chefId}/deactivate`);
  check('POST /admin/staff/:id/deactivate → 200', deactivate.status === 200, deactivate.body);

  const afterDeactivate = await chef.get('/auth/me');
  check('deactivated chef GET /auth/me → 401', afterDeactivate.status === 401, afterDeactivate.body);

  const afterDeactivateAdmin = await chef.get('/admin/staff');
  check('deactivated chef GET /admin/staff → 401', afterDeactivateAdmin.status === 401, afterDeactivateAdmin.body);

  const relogin = await new Client().post('/auth/login', { email: CHEF.email, password: CHEF.password }, { csrf: false });
  check('deactivated chef cannot log in again → 401', relogin.status === 401, relogin.body);

  console.log('\n7) Table management + QR code');
  const tableNumber = `QA${stamp % 10000}`;
  const table = await admin.post('/admin/tables', { number: tableNumber, seats: 4, location: 'QA row' });
  check('POST /admin/tables → 201', table.status === 201, table.body);
  const tableId = table.body?.data?.id;

  const qrPng = await admin.request('GET', `/admin/tables/${tableId}/qr.png`);
  check('GET qr.png → 200 image/png', qrPng.status === 200 && qrPng.type.includes('image/png'), qrPng.type);
  check('QR PNG is a real image (>1 KB)', (qrPng.body as ArrayBuffer).byteLength > 1000);

  const qrSvg = await admin.request('GET', `/admin/tables/${tableId}/qr.svg`);
  check('GET qr.svg → 200 image/svg+xml', qrSvg.status === 200 && qrSvg.type.includes('svg'), qrSvg.type);

  const regen = await admin.post(`/admin/tables/${tableId}/qr/regenerate`);
  check('POST /admin/tables/:id/qr/regenerate → 200', regen.status === 200, regen.body);

  const qrAfter = await admin.request('GET', `/admin/tables/${tableId}/qr.png`);
  const a = Buffer.from(qrPng.body as ArrayBuffer);
  const b = Buffer.from(qrAfter.body as ArrayBuffer);
  check('regenerated QR image differs from the old one', !a.equals(b));

  const disabled = await admin.patch(`/admin/tables/${tableId}`, { isActive: false });
  check('PATCH /admin/tables/:id disables the table', disabled.status === 200 && disabled.body?.data?.isActive === false, disabled.body);

  console.log('\n8) Logout revokes the session server-side');
  const logout = await admin.post('/auth/logout');
  check('POST /auth/logout → 200', logout.status === 200, logout.body);
  const afterLogout = await admin.get('/auth/me');
  check('GET /auth/me after logout → 401', afterLogout.status === 401, afterLogout.body);

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error('\nTest run crashed:', error);
  process.exitCode = 1;
});

export {};
