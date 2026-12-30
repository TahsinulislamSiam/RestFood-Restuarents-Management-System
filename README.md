# RestFood — Module 1 (Foundation)

QR-based restaurant ordering system with no waiters. **Module 1 only**: project
structure, database schema, security groundwork, Express hardening, migration and seed.

```
RestFood/
├── client/                 React 19 + Vite 8 + Tailwind 4 (TypeScript)
│   ├── src/App.tsx         API/DB status probe + seeded menu
│   └── vite.config.ts      /api proxy → http://localhost:4000
├── server/                 Express 5 + Zod 4 + Prisma ORM 8 (PostgreSQL)
│   ├── src/config/env.ts   Zod-validated environment (fail fast at boot)
│   ├── src/lib/            AppError, asyncHandler, CSPRNG token helpers
│   ├── src/middleware/     error handler, Zod validate(), rate limiters
│   ├── src/routes/         health, public menu
│   ├── src/prisma/         contract.prisma (schema) + emitted contract
│   ├── migrations/         generated migration (SQL DDL, checked in)
│   ├── scripts/seed.ts     idempotent seed
│   └── prisma.config.ts    Prisma 8 CLI config
└── docker-compose.yml      Postgres 18 for local dev
```

Versions (current stable at time of writing): Express 5.3, Zod 4.6, Prisma ORM 8.0
(`@prisma/orm-postgres`), Vite 8.4, React 19.3, Tailwind 4.3, Node 24.

---

## 1. Schema relationships

```
Staff ──(audit: sentToKitchenBy / markedReadyBy / deliveredBy / collectedBy)──┐
                                                                              │
Table 1───N TableSession 1───N Order 1───N OrderItem N───1 MenuItem N───1 Category
  │                               │  │
  │                               │  └──1..N Payment (ONLINE via SSLCommerz | CASH by helper)
  └────────1───N Feedback ────────┘  (nullable link to a specific order)
```

* **Table → TableSession → Order.** An order never points at "table 3"; it points at
  one *visit* at table 3. A new session means a new bill, even at the same table.
  Closing a session does not delete history (`onDelete: Restrict`).
* **Category → MenuItem → OrderItem.** `OrderItem` stores `nameSnapshot`, `unitPrice`
  and `lineTotal`, so re-pricing or renaming a menu item never rewrites an old bill.
* **Order → Payment.** An order can have several payment attempts (a failed online
  attempt then a successful one or cash), but only a `PAID` payment unlocks the kitchen.
* **Feedback** attaches to the session (and the table), optionally to one order, and is
  constrained to a 1–5 rating by a database `CHECK`.
* **Staff** is only referenced for accountability: who sent the ticket, who marked it
  ready, who delivered it, who took the cash.

### Order status flow

```
PENDING_PAYMENT ──payment PAID──▶ PAID ──receptionist──▶ SENT_TO_KITCHEN
        │                                                        │
        │ cancelled                                              ▼
        └──────────────────────────────▶ CANCELLED            READY ──helper──▶ DELIVERED ──▶ COMPLETED
```

* `PENDING_PAYMENT` — order exists, money not received. Never visible to the kitchen.
* `PAID` — money received (online callback or helper cash confirmation). Sits in the
  reception queue.
* `SENT_TO_KITCHEN` — receptionist pushed it to the chef; `sentToKitchenAt/By` stamped.
* `READY` — chef finished; `readyAt/By` stamped.
* `DELIVERED` — helper handed it to the table; `deliveredAt/By` stamped.
* `COMPLETED` — session settled/closed. `CANCELLED` is reachable from any pre-kitchen state.
* `paidAt` is the only timestamp the kitchen queue ever filters on (see the
  `@@index([status, paidAt])`), which enforces "only paid orders reach the kitchen".

---

## 2. Commands

### Start Postgres (optional — skip if you already run one)

```bash
cd "D:/Project+automation/RestFood"
docker compose up -d db          # polls on localhost:5432, db=restfood_dev
```

### Shortcuts from the project root

`package.json` at the root forwards every command, so you do not have to `cd`:

```bash
npm run server                   # = server  → npm run dev
npm run client                   # = client  → npm run dev
npm run db:migrate               # = server  → apply migrations
npm run seed
npm run db:verify
npm run contract:emit
```

### Server (from `server/`)

```bash
cd server
cp .env.example .env             # then set DATABASE_URL
npm install

npm run contract:emit            # regenerate contract.json / contract.d.ts after schema edits
npm run db:migrate               # apply migrations/app/* (creates every table)
npm run seed                     # staff, tables (with QR tokens), menu, one paid demo order
npx tsx scripts/fetch-food-images.ts   # downloads a real photo for every seeded dish → uploads/menu/
npm run dev                      # http://localhost:4000
```

Iterating on the schema later:

```bash
npm run contract:emit
npm run migration:plan -- --name add_something
npm run db:migrate
npm run db:verify                # confirms DB == contract
```

Fresh empty database? `npm run db:init` applies the contract in one shot.

### Client

```bash
cd client
npm install
npm run dev                      # http://localhost:5173
```

---

## 3. How to test Module 1

```bash
# 1. liveness + database reachability
curl http://localhost:4000/api/v1/health
# → {"success":true,"data":{"status":"ok","database":"up",...}}

# 2. public menu (seeded, categories with nested items)
curl http://localhost:4000/api/v1/menu

# 3. unknown route → 404 through the central error handler
curl -i http://localhost:4000/api/v1/nope

# 4. malformed JSON → 400 BAD_REQUEST (not a 500)
curl -i -X POST http://localhost:4000/api/v1/menu -H "Content-Type: application/json" -d '{bad'

# 5. CORS allow-list
curl -i -H "Origin: http://evil.example" http://localhost:4000/api/v1/health   # → 403
curl -i -H "Origin: http://localhost:5173" http://localhost:4000/api/v1/health # → 200

# 6. rate limiting appears in the response headers
curl -D - -o /dev/null http://localhost:4000/api/v1/health | grep -i ratelimit
```

Then open **http://localhost:5173**: the page shows `database: up` and the seeded menu.

Database checks worth running (`psql "$DATABASE_URL"`):

```sql
\dt                                   -- Staff, Table, TableSession, Category, MenuItem,
                                      -- Order, OrderItem, Payment, Feedback
SELECT number, length("qrToken") FROM "Table";        -- 43 chars, unique per table
SELECT conname FROM pg_constraint WHERE contype = 'c'; -- enum + rating CHECK constraints
```

### What was verified in this session

| Check | Result |
|---|---|
| `prisma contract emit` | passes (contract.json + contract.d.ts generated) |
| `migration plan --from @empty --name init` | generated `migrations/app/20261229T1339_init` |
| `tsc --noEmit` (server) | 0 errors |
| `npm start` (server boots, no DB) | listening; health returns `database: down` (503) |
| 404 / 400 malformed JSON / 403 CORS / helmet headers / rate-limit headers | confirmed by curl |
| `npm run build` (client) | built successfully |

**Not verified:** the migration was never applied and the seed never ran, because this
machine has no PostgreSQL server or Docker installed. Run `db:migrate` + `seed` once a
database is reachable and they should both succeed.

---

## Security decisions taken in Module 1

| Requirement | Implementation |
|---|---|
| Non-guessable IDs | Every PK is `Uuid` generated with `@onCreate(uuid(7))` — random, not sequential. |
| Table QR token | `Table.qrToken` is `@unique`, generated from 32 bytes of `crypto.randomBytes` (43-char base64url), stored separately from `id` so it can be regenerated/reprinted without touching history. |
| Session-scoped orders | `Order.sessionId` is a required FK to `TableSession`; there is no `tableId` on an order, so table numbers cannot be used to read someone else's order. |
| Session access | `TableSession.guestToken` is a random per-visit secret handed to the browser after scanning. |
| Price integrity | `OrderItem.unitPrice`/`lineTotal` (Decimal(10,2), read as exact strings) snapshot the price at order time. |
| Money | `Decimal(as: string, precision: 10, scale: 2)` — exact numeric columns, no floats anywhere. |
| Env validation | `src/config/env.ts` parses `process.env` with Zod at boot and exits on invalid config. |
| Request validation | `validate({ body, query, params })` Zod middleware; failures return `400 VALIDATION_ERROR` with per-field issues. |
| Central errors | `src/middleware/error.ts` is the only error formatter; DB constraint errors map to 409/400, unknown ones to 500 without leaking details. |
| Transport hardening | Helmet (CSP `default-src 'none'`), strict CORS allow-list, `x-powered-by` disabled, JSON body capped at 100 kB, compression. |
| Abuse protection | Global limiter (300 req / 15 min) plus a tighter limiter (20 req / 15 min) on public QR/menu routes. |

All secrets live in `server/.env` (gitignored); `.env.example` documents the keys.

---

# Module 2 — Staff auth, roles, tables & QR

## What exists now

**Backend**

| Endpoint | Who | Purpose |
|---|---|---|
| `POST /api/v1/auth/login` | public (rate limited) | Sign in; sets the session + CSRF cookies |
| `GET /api/v1/auth/me` | any staff | Who am I (restores the session after a refresh) |
| `POST /api/v1/auth/logout` | any staff | Revokes the session row, clears cookies |
| `GET/POST /api/v1/admin/staff` | ADMIN | List / create staff (no public sign-up) |
| `PATCH /api/v1/admin/staff/:id` | ADMIN | Rename, change role, reactivate |
| `POST /api/v1/admin/staff/:id/deactivate` | ADMIN | Deactivate **and revoke every session** |
| `GET/POST /api/v1/admin/tables` | ADMIN | List / create tables |
| `PATCH /api/v1/admin/tables/:id` | ADMIN | Rename, resize, move, disable |
| `POST /api/v1/admin/tables/:id/qr/regenerate` | ADMIN | New token → old printed QR stops working |
| `GET /api/v1/admin/tables/:id/qr.png` / `qr.svg` | ADMIN | Preview / download the QR image |

**How the session works**

* Login creates a `StaffSession` row. The cookie `rf_session` holds a random 32-byte
  token; the database stores only its SHA-256 (`tokenHash`), so a database leak cannot
  be replayed as a login.
* Cookie flags: `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, expiry = `SESSION_TTL_HOURS`.
* Revocation: `revokedAt` is set on logout, on admin deactivation, and automatically when
  a request arrives for a deactivated account. Expiry is checked on every request.
* CSRF: `rf_csrf` (readable by our JS) is echoed in `X-CSRF-Token` on every
  POST/PATCH/DELETE and compared with the hash stored inside the session. Safe methods
  (GET) pass through. Origin is also verified when present.
* Passwords: bcrypt, cost 12. A wrong email and a wrong password return the **same**
  401 `INVALID_CREDENTIALS` message (and a dummy hash compare keeps timing equal).
* Login attempts: 10 failed attempts per 15 min per IP (`LOGIN_RATE_LIMIT_MAX`);
  successful logins are not counted.

**Frontend** (React Router)

| Route | Screen |
|---|---|
| `/login` | Staff sign-in |
| `/admin` | Admin overview (staff + table counts) |
| `/admin/staff` | Create staff, change role, deactivate/reactivate |
| `/admin/tables` | Create table, QR preview, download PNG/SVG, regenerate, disable |
| `/reception`, `/kitchen`, `/helper` | Role dashboards (placeholders until Modules 3/5/6) |

Guards: `ProtectedRoute` renders nothing but a spinner/redirect until `/auth/me`
confirms the session, and the server re-checks the role on every API call.

## Commands

```bash
npm run contract:emit           # already applied in this module
npm run db:migrate              # already applied (staff_sessions migration)
npm run server                  # API on :4000
npm run client                  # UI  on :5173

# Module 2 smoke test (server must be running)
npx --prefix server tsx server/scripts/test-module2.ts
# or: npm run test:module2
```

### Seeded staff logins (dev only — sign in at http://localhost:5173/login)

| Email | Password | Role |
|---|---|---|
| `admin@restfood.local` | `RestFood@123` | Admin |
| `reception@restfood.local` | `RestFood@123` | Receptionist |
| `chef@restfood.local` | `RestFood@123` | Chef |
| `helper@restfood.local` | `RestFood@123` | Helper |

> Created by `npm run seed`. Customers never sign in — they only scan the table QR code.
> `npm run seed` is idempotent and resets these passwords back to `RestFood@123`.

## Module 2 verification results

`server/scripts/test-module2.ts` prints **36 passed, 0 failed**, including:

* logged-out → `GET /admin/staff` **401**, `GET /admin/tables` **401**, `GET /auth/me` **401**
* wrong password and unknown email return **identical** `401 INVALID_CREDENTIALS`
* session cookie is `HttpOnly`, `Secure`, `SameSite=Lax`
* `POST /admin/staff` without / with a wrong `X-CSRF-Token` → **403 CSRF_FAILED**
* CHEF → `GET /admin/staff` **403 FORBIDDEN**, `POST /admin/staff` **403**, `POST /admin/tables` **403**
* deactivated chef: existing cookie → **401** on `/auth/me` and `/admin/staff`, and login → **401**
* QR png/svg download works; regenerating produces a different image
* logout → next `/auth/me` is **401**

---

# Module 3 — Menu, categories, restaurant info & uploads

## Backend

| Endpoint | Who | Purpose |
|---|---|---|
| `GET/POST /api/v1/admin/categories` | ADMIN | List (incl. hidden) / create |
| `PATCH /api/v1/admin/categories/:id` | ADMIN | Rename, re-slug, hide/show |
| `POST /api/v1/admin/categories/reorder` | ADMIN | `{ ids: [...] }` sets display order |
| `GET/POST /api/v1/admin/menu-items` | ADMIN | List (`?categoryId=`, `?includeArchived=1`) / create |
| `PATCH /api/v1/admin/menu-items/:id` | ADMIN | Name, description, price, image, category, availability |
| `DELETE /api/v1/admin/menu-items/:id` | ADMIN | **Archives** if the item appears in any order, deletes only never-ordered items |
| `POST /api/v1/admin/menu-items/:id/restore` | ADMIN | Bring an archived item back |
| `POST /api/v1/admin/uploads/image` | ADMIN | Multipart `image` → `{ key, url }` |
| `GET/PATCH /api/v1/admin/restaurant` | ADMIN | Read / edit name, about, address, phone, hours, social links |
| `POST /api/v1/admin/restaurant/logo` | ADMIN | Multipart `image` → sets the logo |
| `GET /api/v1/staff/menu-items` | ADMIN, RECEPTIONIST, CHEF | Flat list for the sold-out board |
| `PATCH /api/v1/staff/menu-items/:id/availability` | ADMIN, RECEPTIONIST, CHEF | Toggle sold out / available |
| `GET /api/v1/public/menu` | public | Customer menu — only customer fields |
| `GET /api/v1/public/restaurant` | public | Restaurant information |
| `GET /api/v1/menu` | public | Module 1 alias of `/public/menu` |

### Upload rules
* `multer` memory storage, 1 file, field name `image`, max **2 MB** (`UPLOAD_MAX_BYTES`).
* The MIME type is checked first, then the **real bytes** (magic numbers) — a PNG
  header or a real JPEG/WebP only. SVG and any text/HTML payload is rejected with
  `415 UNSUPPORTED_MEDIA_TYPE`, even when renamed to `.png` with a fake MIME type.
* Stored name: `uploads/<folder>/<uuid>.<ext>` — the client's filename is never used,
  so uploads cannot overwrite files or choose their own path.
* All file access goes through `StorageService` (`server/src/services/storage.service.ts`).
  Swap `LocalStorageService` for an S3/R2 implementation later; routes stay unchanged.
* Files are served from `/uploads` with `X-Content-Type-Options: nosniff` and a 7-day cache.

### Schema change (migration `20261229T1430_menu_and_restaurant_info`)
* `MenuItem.archivedAt` (+ index) — soft delete.
* New `RestaurantInfo` singleton row (name, logoUrl, about, address, phone,
  openingHours, socialLinks JSON).

## Frontend

| Route | Screen |
|---|---|
| `/` | Public restaurant page: info, hours, socials + menu with search and category chips |
| `/admin/categories` | Create, rename, hide/show, reorder (▲▼) |
| `/admin/menu` | Create/edit items, image upload, sold-out flag, archive/restore |
| `/admin/restaurant` | Name, logo, about, address, phone, hours, social links |
| `/reception`, `/kitchen` | Sold-out board (one-tap toggle per item) |

Every screen has loading, empty and error states (`components/States.tsx`).

## Commands

```bash
npm run contract:emit      # already applied
npm run db:migrate         # already applied (menu_and_restaurant_info)
npm run server
npm run client
npm run test:module3       # 48 assertions, server must be running
```

## Module 3 verification — 48 passed, 0 failed

* **Role permissions** — anon → 401; RECEPTIONIST and CHEF cannot create categories,
  items, upload files or edit restaurant info (403); HELPER cannot toggle availability (403);
  reception and chef can toggle availability (200).
* **Invalid prices** — `-5`, `0`, `12.345`, `abc`, `999999999999`, `1e5` all return
  `400 VALIDATION_ERROR`; `"199.50"` is stored as-is and `250` normalises to `"250.00"`.
* **Unsafe uploads** — SVG (`image/svg+xml`) → 415; SVG renamed `.png` → 415; plain text
  renamed `.png` → 415; 3 MB file → 413; real PNG → 201 with a UUID filename and served back.
* Archive instead of delete: an item used in the seeded demo order is archived
  (`archivedAt` set), disappears from the public menu, and can be restored; an unused
  item is deleted outright.
* Public menu exposes only `id`, `name`, `slug`, `items[]` and per item `id`, `name`,
  `description`, `price`, `imageUrl`, `isAvailable`.

---

# Module 4 — Customer table session, cart & ordering

## Schema change (migration `20261230T1853_guest_sessions_and_idempotency`)

* `TableSession.expiresAt` — a session is only valid until this moment.
* `TableSession.csrfHash` — SHA-256 of the double-submit CSRF token issued with the session.
* `Order.idempotencyKey` (`@unique`) — a retried checkout returns the same order.

## Customer session

1. The QR code opens `/scan?token=…`. `ScanPage` reads the token once, scrubs it from the
   address bar immediately, and `POST /api/v1/public/session` with `{ token }`.
2. The server looks up the table by `qrToken`. A **disabled table** or an **old (regenerated)
   token** matches no row → `404`. A valid scan creates a `TableSession` with a random
   `guestToken`, stores its SHA-256 `csrfHash`, sets `expiresAt` (`GUEST_SESSION_TTL_HOURS`,
   default 3), and sets:
   * `rf_guest` — `HttpOnly`, `Secure`, `SameSite=Lax` (the customer session)
   * `rf_guest_csrf` — readable by our JS, echoed in `X-CSRF-Token`
3. Every request after that derives the session **and the table from the cookie only**
   (`authenticateGuest`). A table id / table number / session id sent by the browser is
   ignored — the body schemas drop unknown keys.
4. Each phone gets its own `TableSession` (two guests at one table have two separate bills).
   `GET /public/session/orders` returns only that session's orders.
5. Sessions expire (`expiresAt`) and can be closed by reception
   (`POST /staff/tables/:id/close-sessions`), which makes every cookie for that table fail
   with 401.

## Endpoints (Module 4)

| Endpoint | Who | Purpose |
|---|---|---|
| `POST /api/v1/public/session` | public, rate limited | QR token → private session cookie |
| `GET /api/v1/public/session` | guest cookie | table number + session expiry |
| `GET /api/v1/public/session/orders` | guest cookie | only this session's orders |
| `POST /api/v1/public/session/orders` | guest cookie + CSRF | create order (idempotent) |
| `GET /api/v1/staff/tables` | ADMIN, RECEPTIONIST | tables with open-session counts |
| `POST /api/v1/staff/tables/:id/close-sessions` | ADMIN, RECEPTIONIST | close every open session at a table |

### Ordering rules

* The browser sends **only** `menuItemId`, `quantity`, optional `note`, `paymentMethod`,
  optional order `note` and an `idempotencyKey`. All prices are read from the database and
  totals are computed in integer cents.
* Sold-out items, archived items and items in a hidden category → `409 CONFLICT`.
* Orders start as `PENDING_PAYMENT` with a `Payment` row in `PENDING`, so they never reach
  the kitchen queue. The kitchen flow (and online payment) is Module 5.
* A repeated `idempotencyKey` returns the original order (same id, 200); a different session
  reusing someone else's key → `409`.
* Rate limits: `GUEST_SESSION_RATE_LIMIT_MAX` (default 30) for session creation,
  `ORDER_RATE_LIMIT_MAX` (default 20) for orders; per-session CSRF required on POST.

## Frontend

| Route | Screen |
|---|---|
| `/scan` | QR landing: exchanges the token, scrubs the URL, redirects to `/order` |
| `/order` | mobile-first menu: search, category chips, add/remove, quantity, note per item, checkout sheet (Online / Cash) |
| `/order/status` | table number + this session's orders with live statuses |
| `/reception` | sold-out board **and** the new "Table sessions" panel (close all sessions for a table) |

## Commands

```bash
npm run contract:emit      # already applied
npm run db:migrate         # already applied (guest_sessions_and_idempotency)
npm run server
npm run client
npm run test:module4       # 41 assertions, server must be running
```

## Module 4 verification — 41 passed, 0 failed

* Session cookies: `rf_guest` is `HttpOnly` + `Secure` + `SameSite=Lax`; `rf_guest_csrf`
  is readable; `GET /public/session` with no cookie → 401.
* **Old QR token fails**: after `POST /admin/tables/:id/qr/regenerate`, the old token →
  404. Disabled table → 404.
* Two phones scanning the same table get two distinct `TableSession` rows.
* **Price tampering is ignored**: an order sending `price: "0.01"`, `unitPrice: "0.01"`,
  `total: "0.02"` is stored with the real menu price × quantity; status is `PENDING_PAYMENT`.
* **Cross-session isolation**: session B sees zero orders for session A; reusing A's
  idempotency key → 409; a spoofed `tableId` / `sessionId` in the body is ignored and the
  order lands in the cookie's own session.
* Idempotency: the same key twice → one order, same id.
* Sold-out item → 409, item in a hidden category → 409, empty item list → 400.
* Expired session → 401; receptionist `close-sessions` → CHEF 403, RECEPTIONIST 200, and
  both of A's endpoints return 401 afterwards.

---

# Payment options (bKash / Nagad / DBBL card / hand cash)

Migration `20261230T1947_payment_methods` adds `BKASH`, `NAGAD` and `DBBL_CARD` to the
`PaymentMethod` enum (alongside the existing `ONLINE` and `CASH`).

## Customer flow

1. On `/order` every dish has an **Add to cart** button. Chosen dishes collect in the cart
   (sticky bar → **Review order** sheet).
2. The checkout sheet lists four payment methods: **bKash**, **Nagad**, **DBBL card** and
   **Hand cash**.
3. **Place order** creates the order as `PENDING_PAYMENT` (kitchen never sees it yet):
   * **Hand cash** → straight to `/order/status`; the order stays awaiting payment until a
     staff member collects the cash.
   * **bKash / Nagad / DBBL card** → `/order/pay/:orderId` payment screen → **Pay ৳…** calls
     `POST /api/v1/public/session/orders/:id/pay`, which marks the payment + order `PAID`
     (and stamps `paidAt`) → `/order/status` shows **Paid — waiting for the kitchen**.
4. A pending online order also shows a **Pay now** button on `/order/status`, so payment can
   be completed later.

> The `/pay` endpoint is a **demo gateway**: it approves immediately with a
> `DEMO-<METHOD>-…` transaction id. Swap in real bKash / Nagad / DBBL gateway credentials
> later; the order + payment records are already modelled for it.

## API

| Endpoint | Who | Purpose |
|---|---|---|
| `POST /api/v1/public/session/orders` | guest cookie + CSRF | body `paymentMethod`: `BKASH` / `NAGAD` / `DBBL_CARD` / `CASH` |
| `POST /api/v1/public/session/orders/:id/pay` | guest cookie + CSRF | settle an online order → `PAID` (cash orders rejected 400; another session's order → 404) |
