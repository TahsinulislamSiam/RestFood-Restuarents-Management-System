/**
 * Module 3 smoke test — run against a live server:
 *
 *   npm run server                  (in another terminal)
 *   npx tsx scripts/test-module3.ts
 *
 * Covers: category + menu CRUD and reordering (admin only), price validation,
 * the sold-out toggle for reception/chef, archive-instead-of-delete, public
 * read-only menu fields, restaurant info, and unsafe file upload rejection.
 */
const BASE = process.env.API_BASE ?? 'http://localhost:4000/api/v1';
const SEED_PASSWORD = ['RestFood', '@123'].join('');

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
    options: { body?: unknown; form?: FormData; csrf?: boolean; headers?: Record<string, string> } = {},
  ) {
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    const cookie = this.cookieHeader();
    if (cookie) headers.Cookie = cookie;
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.csrf !== false && this.csrf && method !== 'GET') headers['X-CSRF-Token'] = this.csrf;

    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: options.form ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
    });
    this.absorb(res);

    const type = res.headers.get('content-type') ?? '';
    const body = type.includes('json') ? await res.json() : await res.arrayBuffer();
    return { status: res.status, body: body as any, type, headers: res.headers };
  }

  get = (path: string) => this.request('GET', path);
  post = (path: string, body?: unknown) => this.request('POST', path, { body });
  patch = (path: string, body?: unknown) => this.request('PATCH', path, { body });
  put = (path: string, body?: unknown) => this.request('PUT', path, { body });
  del = (path: string) => this.request('DELETE', path);
  upload = (path: string, form: FormData) => this.request('POST', path, { form });
}

let pass = 0;
let fail = 0;

function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) {
    pass += 1;
    console.log(`  PASS  ${label}`);
  } else {
    fail += 1;
    console.log(`  FAIL  ${label}`, detail === undefined ? '' : JSON.stringify(detail).slice(0, 240));
  }
}

async function signIn(email: string) {
  const client = new Client();
  const res = await client.request('POST', '/auth/login', { body: { email, password: SEED_PASSWORD }, csrf: false });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status}`);
  return client;
}

/** 1×1 transparent PNG — a genuinely valid bitmap, used for the accept path. */
const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

function imageForm(buffer: Buffer, filename: string, type: string) {
  const form = new FormData();
  const bytes = new Uint8Array(buffer);
  form.append('image', new Blob([bytes], { type }), filename);
  return form;
}

async function main() {
  const admin = await signIn('admin@restfood.local');
  const reception = await signIn('reception@restfood.local');
  const chef = await signIn('chef@restfood.local');
  const helper = await signIn('helper@restfood.local');
  const anon = new Client();

  const stamp = String(Date.now()).slice(-6);
  let categoryId = '';
  let itemId = '';

  console.log('\n1) Categories — admin only');
  const noAuth = await anon.post('/admin/categories', { name: `Anon ${stamp}` });
  check('anonymous POST /admin/categories → 401', noAuth.status === 401, noAuth.body);

  const receptionCreate = await reception.post('/admin/categories', { name: `Rec ${stamp}` });
  check('RECEPTIONIST POST /admin/categories → 403', receptionCreate.status === 403, receptionCreate.body);

  const chefCreate = await chef.post('/admin/categories', { name: `Chef ${stamp}` });
  check('CHEF POST /admin/categories → 403', chefCreate.status === 403, chefCreate.body);

  const createdCategory = await admin.post('/admin/categories', { name: `Test Category ${stamp}` });
  check('ADMIN POST /admin/categories → 201', createdCategory.status === 201, createdCategory.body);
  categoryId = createdCategory.body?.data?.id;

  const duplicate = await admin.post('/admin/categories', { name: `Test Category ${stamp}` });
  check('duplicate category name → 409', duplicate.status === 409, duplicate.body);

  const hide = await admin.patch(`/admin/categories/${categoryId}`, { isActive: false });
  check('PATCH category isActive:false → 200', hide.status === 200 && hide.body?.data?.isActive === false, hide.body);

  await admin.patch(`/admin/categories/${categoryId}`, { isActive: true });

  console.log('\n2) Menu items — validation and creation');
  const item = await admin.post('/admin/menu-items', {
    name: `Test Dish ${stamp}`,
    description: 'Created by the Module 3 test',
    price: '199.50',
    categoryId,
  });
  check('ADMIN POST /admin/menu-items → 201', item.status === 201, item.body);
  check('price is stored with two decimals', item.body?.data?.price === '199.50', item.body?.data?.price);
  itemId = item.body?.data?.id;

  const badPrices = [
    { label: '-5', price: '-5' },
    { label: '0', price: '0' },
    { label: '12.345', price: '12.345' },
    { label: 'abc', price: 'abc' },
    { label: '999999999999', price: '999999999999' },
    { label: '1e5', price: '1e5' },
  ];

  for (const bad of badPrices) {
    const res = await admin.post('/admin/menu-items', {
      name: `Bad price ${bad.label}`,
      price: bad.price,
      categoryId,
    });
    check(`price ${bad.label} → 400 VALIDATION_ERROR`, res.status === 400 && res.body?.error?.code === 'VALIDATION_ERROR', res.body);
  }

  const unknownCategory = await admin.post('/admin/menu-items', {
    name: 'Orphan',
    price: '100',
    categoryId: '00000000-0000-4000-8000-000000000000',
  });
  check('unknown categoryId → 400', unknownCategory.status === 400, unknownCategory.body);

  const kitchenCreate = await chef.post('/admin/menu-items', { name: 'x', price: '10', categoryId });
  check('CHEF POST /admin/menu-items → 403', kitchenCreate.status === 403, kitchenCreate.body);

  const priceUpdate = await admin.patch(`/admin/menu-items/${itemId}`, { price: 250 });
  check('PATCH price as a number → normalised to "250.00"', priceUpdate.status === 200 && priceUpdate.body?.data?.price === '250.00', priceUpdate.body);

  console.log('\n3) Sold-out toggle — reception and kitchen');
  const helperToggle = await helper.patch(`/staff/menu-items/${itemId}/availability`, { isAvailable: false });
  check('HELPER toggling availability → 403', helperToggle.status === 403, helperToggle.body);

  const anonToggle = await anon.patch(`/staff/menu-items/${itemId}/availability`, { isAvailable: false });
  check('anonymous toggling availability → 401', anonToggle.status === 401, anonToggle.body);

  const chefToggle = await chef.patch(`/staff/menu-items/${itemId}/availability`, { isAvailable: false });
  check('CHEF marks item sold out → 200', chefToggle.status === 200 && chefToggle.body?.data?.isAvailable === false, chefToggle.body);

  const publicAfterSoldOut = await anon.get('/public/menu');
  const publicItem = publicAfterSoldOut.body?.data
    ?.flatMap((category: any) => category.items)
    ?.find((row: any) => row.id === itemId);
  check('public menu reports the item as sold out', publicItem?.isAvailable === false, publicItem);

  const receptionToggle = await reception.patch(`/staff/menu-items/${itemId}/availability`, { isAvailable: true });
  check('RECEPTIONIST marks it available again → 200', receptionToggle.status === 200 && receptionToggle.body?.data?.isAvailable === true, receptionToggle.body);

  const staffList = await reception.get('/staff/menu-items');
  check('staff menu list reachable by receptionist', staffList.status === 200 && Array.isArray(staffList.body?.data), staffList.body);

  console.log('\n4) Public menu returns only customer fields');
  const publicMenu = await anon.get('/public/menu');
  const category = publicMenu.body?.data?.[0];
  const firstItem = category?.items?.[0];
  const allowedCategoryKeys = ['id', 'name', 'slug', 'items'];
  const allowedItemKeys = ['id', 'name', 'description', 'price', 'imageUrl', 'isAvailable'];
  check('public menu → 200', publicMenu.status === 200, publicMenu.body);
  check('category exposes only customer fields', Object.keys(category ?? {}).every((key) => allowedCategoryKeys.includes(key)), Object.keys(category ?? {}));
  check('item exposes only customer fields', Object.keys(firstItem ?? {}).every((key) => allowedItemKeys.includes(key)), Object.keys(firstItem ?? {}));
  check('no password or archive fields leak', !JSON.stringify(publicMenu.body).includes('archivedAt') && !JSON.stringify(publicMenu.body).includes('passwordHash'));

  console.log('\n5) Archive instead of delete');
  const unusedItem = await admin.post('/admin/menu-items', { name: `Unused ${stamp}`, price: '50', categoryId });
  const unusedId = unusedItem.body?.data?.id;
  const deleteUnused = await admin.del(`/admin/menu-items/${unusedId}`);
  check('item never ordered is really deleted', deleteUnused.status === 200 && deleteUnused.body?.data?.deleted === true, deleteUnused.body);

  // Kacchi Biryani is part of the seeded demo order from Module 1.
  const allItems = await admin.get('/admin/menu-items');
  const ordered = allItems.body?.data?.find((row: any) => row.name === 'Kacchi Biryani');
  check('seeded ordered item is present', Boolean(ordered), allItems.body?.data?.length);

  const deleteOrdered = await admin.del(`/admin/menu-items/${ordered.id}`);
  check('ordered item is archived, not deleted', deleteOrdered.status === 200 && deleteOrdered.body?.data?.archived === true && deleteOrdered.body?.data?.deleted === false, deleteOrdered.body);

  const archivedList = await admin.get('/admin/menu-items?includeArchived=1');
  const archivedRow = archivedList.body?.data?.find((row: any) => row.id === ordered.id);
  check('archived item still exists with archivedAt set', Boolean(archivedRow?.archivedAt), archivedRow);

  const afterArchiveMenu = await anon.get('/public/menu');
  const stillPublic = afterArchiveMenu.body?.data?.flatMap((c: any) => c.items).find((i: any) => i.id === ordered.id);
  check('archived item disappears from the public menu', stillPublic === undefined);

  const restore = await admin.post(`/admin/menu-items/${ordered.id}/restore`);
  check('POST restore brings it back', restore.status === 200 && restore.body?.data?.archivedAt === null, restore.body);

  console.log('\n6) Secure image upload');
  const svgBody = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

  const svgUpload = await admin.upload('/admin/uploads/image', imageForm(svgBody, 'x.svg', 'image/svg+xml'));
  check('SVG with image/svg+xml → 415', svgUpload.status === 415, svgUpload.body);

  const svgDisguised = await admin.upload('/admin/uploads/image', imageForm(svgBody, 'x.png', 'image/png'));
  check('SVG renamed to .png (fake mimetype) → 415', svgDisguised.status === 415, svgDisguised.body);

  const textDisguised = await admin.upload('/admin/uploads/image', imageForm(Buffer.from('hello, not an image'), 'note.png', 'image/png'));
  check('plain text renamed to .png → 415', textDisguised.status === 415, textDisguised.body);

  const pngUpload = await admin.upload('/admin/uploads/image', imageForm(PNG_1x1, 'pixel.png', 'image/png'));
  check('real PNG → 201', pngUpload.status === 201 && typeof pngUpload.body?.data?.url === 'string', pngUpload.body);
  check('stored name is server-generated', /\/uploads\/menu\/[0-9a-f-]{36}\.png$/.test(pngUpload.body?.data?.url ?? ''), pngUpload.body?.data?.url);

  const fetched = await fetch(pngUpload.body?.data?.url);
  check('uploaded image is served back', fetched.status === 200 && (fetched.headers.get('content-type') ?? '').includes('image/png'), fetched.status);

  const huge = Buffer.concat([PNG_1x1, Buffer.alloc(3 * 1024 * 1024)]);
  const tooBig = await admin.upload('/admin/uploads/image', imageForm(huge, 'big.png', 'image/png'));
  check('3 MB upload → 413 PAYLOAD_TOO_LARGE', tooBig.status === 413 && tooBig.body?.error?.code === 'PAYLOAD_TOO_LARGE', tooBig.body);

  const chefUpload = await chef.upload('/admin/uploads/image', imageForm(PNG_1x1, 'pixel.png', 'image/png'));
  check('CHEF upload → 403', chefUpload.status === 403, chefUpload.body);

  console.log('\n7) Restaurant information');
  const info = await admin.patch('/admin/restaurant', {
    name: `RestFood Test ${stamp}`,
    about: 'Serving fresh local food',
    phone: '+8801700000000',
    openingHours: 'Every day 10:00 - 23:00',
    socialLinks: { facebook: 'https://facebook.com/restfood', website: 'https://restfood.example' },
  });
  check('ADMIN PATCH /admin/restaurant → 200', info.status === 200 && info.body?.data?.name === `RestFood Test ${stamp}`, info.body);

  const publicInfo = await anon.get('/public/restaurant');
  check('public restaurant endpoint reflects the change', publicInfo.body?.data?.name === `RestFood Test ${stamp}`, publicInfo.body?.data?.name);

  const badPhone = await admin.patch('/admin/restaurant', { phone: 'call us' });
  check('invalid phone → 400', badPhone.status === 400, badPhone.body);

  const badSocial = await admin.patch('/admin/restaurant', { socialLinks: { facebook: 'not-a-url' } });
  check('social link that is not a URL → 400', badSocial.status === 400, badSocial.body);

  const chefRestaurant = await chef.patch('/admin/restaurant', { name: 'Hacked' });
  check('CHEF PATCH /admin/restaurant → 403', chefRestaurant.status === 403, chefRestaurant.body);

  console.log('\n8) Category reorder');
  const reorder = await admin.post('/admin/categories/reorder', { ids: [categoryId] });
  check('POST reorder → 200 and sortOrder 0', reorder.status === 200 && reorder.body?.data?.some((c: any) => c.id === categoryId && c.sortOrder === 0), reorder.body);

  const badReorder = await admin.post('/admin/categories/reorder', { ids: ['00000000-0000-4000-8000-000000000000'] });
  check('reorder with unknown id → 400', badReorder.status === 400, badReorder.body);

  const adminCategories = await admin.get('/admin/categories');
  const listedCategory = adminCategories.body?.data?.find((row: any) => row.id === categoryId);
  check(
    'GET /admin/categories exposes itemCount and no internal timestamps',
    listedCategory?.itemCount === 1 &&
      !('createdAt' in (listedCategory ?? {})) &&
      !('updatedAt' in (listedCategory ?? {})),
    listedCategory,
  );

  // Tidy up the rows this test created. Categories have no delete endpoint, so
  // the test category is hidden and moved to the end of the list instead.
  await admin.del(`/admin/menu-items/${itemId}`).catch(() => undefined);
  await admin.patch(`/admin/categories/${categoryId}`, { isActive: false }).catch(() => undefined);

  console.log(`\n${pass} passed, ${fail} failed`);
  if (fail > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error('\nTest run crashed:', error);
  process.exitCode = 1;
});

export {};
