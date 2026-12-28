# Pharmacy Catalog

A B2B/B2C (wholesale) multi-vendor pharmacy shop. `ADMIN` runs the platform, `SUPPLIER` owns products and fulfils
orders, `CUSTOMER` browses the catalog and checks out (one order for the customer, split between suppliers).

The repository is a **pnpm workspace** with two packages:

| Package | Stack | Role |
|---|---|---|
| [`app-nest`](./app-nest) | NestJS 12 · Prisma 7 (`@prisma/adapter-pg`) · PostgreSQL · JWT | REST API |
| [`app-vite`](./app-vite) | Vite 8 · React 19 · TypeScript · Tailwind CSS v4 · shadcn/ui | Web client (SPA) |

---

## Table of contents

- [Quick start](#quick-start)
- [Architecture overview](#architecture-overview)
- [Backend — `app-nest`](#backend--app-nest)
- [Frontend — `app-vite`](#frontend--app-vite)
- [Roles & access](#roles--access)
- [Business rules](#business-rules)
- [Scripts](#scripts)
- [ToDo / Future plans](#todo--future-plans)

---

## Quick start

### Prerequisites

- **Node.js ≥ 20**, **pnpm ≥ 12**
- **PostgreSQL** — provided centrally by the WSL Docker server as `local-postgres`
  (`localhost:5432`, `postgres` / `root`). Check with `dstatus`; start with `dstart postgres`.

### Install & run

```bash
pnpm install

# Backend env — copy and adjust
cp app-nest/.env.example app-nest/.env

# Database: create schema, apply migrations, seed demo data
pnpm db:migrate      # prisma migrate dev  (app-nest)
pnpm db:seed         # prisma db seed

# Run both dev servers in parallel
pnpm dev
#   API  → http://localhost:3000/api      (health check: GET /api/health)
#   Web  → http://localhost:3001
```

`pnpm build` type-checks and builds both packages. CI ([`.github/workflows/ci.yml`](./.github/workflows/ci.yml))
runs two jobs on every push / PR: `build` + `typecheck` + `lint`, and the backend unit + e2e
tests against a `postgres:16` service, followed by a migration drift check. Dependabot
([`.github/dependabot.yml`](./.github/dependabot.yml)) opens weekly dependency and action updates.

### Demo accounts

Seeded by `pnpm db:seed`. **Password for all accounts: `11111111`.**

| Login | Role | Notes |
|---|---|---|
| `admin` | ADMIN | Platform Admin |
| `supplier1` | SUPPLIER | Nordic Pharma Distribution |
| `supplier2` | SUPPLIER | MediSource Wholesale |
| `customer1` | CUSTOMER | Downtown Pharmacy LLC (has sample orders) |
| `customer2` | CUSTOMER | Green Valley Drugstore |
| `customer3` | CUSTOMER | **Left unapproved** — approve it from **Admin → Users** to demo the flow |

> The seed also creates 6 categories, 6 manufacturers, 24 products, 3 news posts and 2 sample
> orders. It is idempotent (upsert / count-guarded), so it is safe to re-run.

---

## Architecture overview

```
┌─────────────────┐        /api  (proxied in dev)        ┌──────────────────┐
│   app-vite      │ ──────────────────────────────────►  │    app-nest      │
│  React 19 SPA   │        /uploads                      │  NestJS REST API │
│  localhost:3001 │ ◄──────────────────────────────────  │  localhost:3000  │
└─────────────────┘  JSON · Bearer JWT · refresh cookie  └────────┬─────────┘
                                                                  │ Prisma 7
                                                                  │ @prisma/adapter-pg
                                                          ┌───────▼─────────┐
                                                          │   PostgreSQL    │
                                                          │ pharmacy_catalog│
                                                          └─────────────────┘
```

- **Auth**: short-lived access JWT (HS256, `15m`) sent as `Authorization: Bearer <token>` and
  held **in memory only** by the SPA. A long-lived refresh token lives in an **httpOnly,
  `SameSite=Lax` cookie** scoped to `/api/auth` and is backed by a `Session` row per login
  (`POST /auth/refresh` rotates the token in place, `POST /auth/logout` deletes the row). The
  access token carries the session id (`sid`), so revoking a session (logout, "sign out other
  devices", or a password change) invalidates its access tokens immediately. `POST /auth/login`
  and `register` are rate-limited to 10 req/min per IP (`THROTTLE_LIMIT`); `POST /auth/refresh`,
  which runs on every page load, has its own limit of 60 req/min (`REFRESH_THROTTLE_LIMIT`).
- **API base path**: `/api`. Uploaded files are served from `/uploads`.
- In development the Vite dev server proxies `/api` and `/uploads` to the API. In production a
  reverse proxy is expected to route both to `app-nest` (or set `VITE_API_URL` /
  `VITE_ASSETS_URL` to an absolute origin with CORS configured).
- **Cart** is 100 % client-side (`zustand` + `localStorage`). Checkout creates one
  `Purchase` for the customer and groups the cart by `product.ownerId` → **one `Order` per
  supplier** inside it.

---

## Backend — `app-nest`

NestJS 12 REST API. See [`app-nest/`](./app-nest).

### Stack

- **NestJS 12** (`@nestjs/platform-express`), global `ValidationPipe`
  (`whitelist` + `forbidNonWhitelisted` + `transform`).
- **Prisma 7** with the **`@prisma/adapter-pg`** driver adapter (`pg` pool).
  - Prisma 7 removed `url` from `schema.prisma`. The connection string lives in
    [`app-nest/prisma.config.ts`](./app-nest/prisma.config.ts) for the CLI (migrate / seed) and
    is passed to `PrismaClient` via `new PrismaPg(process.env.DATABASE_URL)` at runtime
    ([`src/prisma/prisma.service.ts`](./app-nest/src/prisma/prisma.service.ts)).
  - `prisma migrate reset` is blocked by Prisma's AI-agent guard — use `migrate dev` /
    `migrate deploy` / `db seed`.
- **Auth**: `passport-jwt` + `@nestjs/jwt` (`JwtModule.registerAsync` + `ConfigService`),
  `bcryptjs` for password hashing.
- **File uploads**: `multer` v2, disk storage, 2 MB limit, PNG/JPEG/WEBP only
  ([`src/common/upload.ts`](./app-nest/src/common/upload.ts)). Files go to `products/` inside `UPLOADS_DIR`.
- **Static files**: `@nestjs/serve-static` serves `UPLOADS_DIR` at `/uploads`.

### Guards & decorators

Two global guards (registered in [`app.module.ts`](./app-nest/src/app.module.ts) as `APP_GUARD`):

- `JwtAuthGuard` — every route requires a valid JWT unless annotated `@Public()`.
- `RolesGuard` — enforces `@Roles(Role.ADMIN, ...)` on routes / controllers.
- `@CurrentUser()` — injects the authenticated `AuthUser` (`{ id, role, ... }`).

### Data model ([`prisma/schema.prisma`](./app-nest/prisma/schema.prisma))

`User` · `Session` · `Category` · `Manufacturer` · `Product` · `Purchase` · `Order` · `OrderItem` · `Post`

- Enums: `Role` (`ADMIN` / `SUPPLIER` / `CUSTOMER`), `OrderStatus`
  (`PENDING` → `PROCESSING` → `SHIPPED` → `DELIVERED`, or `CANCELLED`),
  `PaymentStatus` (`UNPAID` / `PENDING` / `PAID` / `DECLINED`).
- `Product.archived` = soft delete (order history keeps referencing archived products).
- `User.approved` — customer self-signups wait for admin approval; `User.banned` blocks login.
- `Purchase` is what a customer places and pays for: it holds the payment status, the note and
  one `Order` per supplier. `Purchase.code` = `ORD-NNNNN` (zero-padded purchase id).
- `Order.refundedAt` marks an order cancelled after its purchase was paid; `Order.paidOutAt` marks
  one the company has paid its supplier for.
- `Order.code` = `SSS-NNNNN` (zero-padded supplier id + zero-padded order id).
- `Product.price`, `Order.totalPrice`, `OrderItem.price/totalPrice` are `Decimal(10,2)` —
  they serialize to **strings** over JSON; the frontend coerces with `Number(...)`.
- Every model is `@@map`-ped to a **snake_case, plural table name** (`users`, `order_items`, …);
  Prisma Client access still uses the model name (`prisma.orderItem`).

### API surface (all under `/api`)

| Module | Endpoints | Access |
|---|---|---|
| `auth` | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` | public / self |
| `users` | `PATCH /users/me`, `POST /users/me/password`, `GET /users/me/sessions`, `DELETE /users/me/sessions/:id`, `DELETE /users/me/sessions`, `GET /users`, `GET /users/:id`, `POST /users`, `PATCH /users/:id`, `PATCH /users/:id/approve`, `PATCH /users/:id/ban`, `DELETE /users/:id` | `me*` = self · rest = ADMIN |
| `categories` | `GET` · `POST` / `PATCH /:id` / `DELETE /:id` | read: any · write: ADMIN |
| `manufacturers` | `GET` · `POST` / `PATCH /:id` / `DELETE /:id` | read: any · write: ADMIN |
| `products` | `GET` (list, filtered + paginated), `GET /:id`, `POST`, `PATCH /:id`, `DELETE /:id`, `POST /:id/cover` (multipart) | list/detail scoped by role · write: ADMIN + SUPPLIER (own) |
| `orders` | `POST /orders/checkout`, `GET`, `GET /:id`, `POST /:id/pay` (pays the whole purchase, CUSTOMER), `PATCH /:id/status`, `PATCH /:id/payment-status` (whole purchase, ADMIN), `DELETE /:id` | scoped by role (see below) |
| `purchases` | `GET`, `GET /:id`, `POST /:id/pay` (demo payment), `GET /:id/invoice` (PDF) | CUSTOMER (own) · invoice: also ADMIN |
| `payouts` | `GET`, `GET /summary` · `POST /orders/:id/pay`, `POST /orders/:id/undo`, `POST /suppliers/:id/pay` | read: ADMIN + SUPPLIER (own) · write: ADMIN |
| `posts` | `GET`, `GET /:id` · `POST` / `PATCH /:id` / `DELETE /:id` | read: any · write: ADMIN |
| `stats` | `GET /stats/overview` (dashboard aggregates), `GET /stats/sales?period=30d\|12w\|12m\|year\|all` (sales statistics) | ADMIN + SUPPLIER (own scope) |
| `health` | `GET /health` | public |

**Role scoping**: `SUPPLIER` sees only their own products / orders / stats; `CUSTOMER` sees
only non-archived products and their own orders; `ADMIN` sees everything. Product and order
responses for a `CUSTOMER` carry no supplier fields (`owner`, `ownerId`, `supplier`,
`supplierId`); a `SUPPLIER` is not told that an order is part of a larger purchase.

### Environment ([`app-nest/.env.example`](./app-nest/.env.example))

| Var | Example / default | Notes |
|---|---|---|
| `PORT` | `3000` | API port (NestFactory falls back to `3000` if unset) |
| `HOST` | *(all interfaces)* | listen address, for example `127.0.0.1` behind a reverse proxy |
| `UPLOADS_DIR` | `uploads` | directory for uploaded files, relative to the API's working directory unless absolute |
| `CORS_ORIGIN` | `http://localhost:3001` | comma-separated allowed origins |
| `DATABASE_URL` | `postgresql://postgres:root@localhost:5432/pharmacy_catalog?schema=public` | read by `prisma.config.ts` (CLI) and the adapter (runtime) |
| `JWT_SECRET` | *(required in production)* | HS256 signing secret — resolved via `ConfigService`. In production the app **refuses to boot** while it is empty or still the placeholder. |
| `JWT_EXPIRES_IN` | `15m` | access-token lifetime |
| `JWT_REFRESH_EXPIRES_IN` | `30d` | refresh-token / session lifetime |
| `MIN_ORDER_TOTAL` | `0` | minimum total (USD) of each supplier's part, enforced at checkout; `0` disables it. |
| `COMPANY_NAME`, `COMPANY_ADDRESS`, `COMPANY_TAX_ID`, `COMPANY_EMAIL` | *(fictional company)* | seller details printed on invoices |
| `THROTTLE_TTL` | `60000` | rate-limit window for `/api/auth`, in milliseconds |
| `THROTTLE_LIMIT` | `10` | login + register requests per window per IP |
| `REFRESH_THROTTLE_LIMIT` | `60` | session refresh requests per window per IP |

### Scripts (`app-nest`)

```
pnpm --filter ./app-nest dev          # nest start --watch
pnpm --filter ./app-nest build        # nest build → dist/
pnpm --filter ./app-nest start:prod   # node dist/main.js
pnpm --filter ./app-nest lint         # eslint (lint:fix to autofix)
pnpm --filter ./app-nest typecheck    # tsc --noEmit
pnpm --filter ./app-nest test         # Jest unit tests (src/**/*.spec.ts)
pnpm --filter ./app-nest test:e2e     # Supertest e2e against DATABASE_URL from .env.test
pnpm --filter ./app-nest exec prisma migrate dev
pnpm --filter ./app-nest exec prisma db seed
```

---

## Frontend — `app-vite`

Vite + React SPA. See [`app-vite/`](./app-vite).

### Stack

- **React 19** + **react-router-dom 7** ([`src/App.tsx`](./app-vite/src/App.tsx)).
- **Vite 8** — dev server on port **3001** (`VITE_DEV_PORT`), proxies `/api` + `/uploads` to
  `VITE_DEV_API_PROXY` (default `http://localhost:3000`).
- **Tailwind CSS v4** (CSS-first: `@import 'tailwindcss'`, `@theme inline`, no
  `tailwind.config.js`) via `@tailwindcss/postcss`.
- **shadcn/ui** primitives (Radix UI) in [`src/components/ui/`](./app-vite/src/components/ui).
- **@tanstack/react-query** for server state ([`src/lib/queries.ts`](./app-vite/src/lib/queries.ts)),
  **axios** client with an in-memory access token; a 401 triggers one token refresh and a
  retry, then a redirect to `/login` ([`src/lib/api.ts`](./app-vite/src/lib/api.ts)).
- Every page is lazy-loaded; `PageBoundary` shows a loading state and a reload prompt when a
  page chunk fails. React, React Router and TanStack Query ship in a separate `vendor` chunk.
- **zustand** + `localStorage` for the cart ([`src/lib/cart.ts`](./app-vite/src/lib/cart.ts)).
- **sonner** for toasts, **lucide-react** icons.

### Structure

```
src/
  App.tsx                 route table (ProtectedRoute + role gates)
  context/auth.tsx        auth context — login/logout, current user, token
  components/
    layouts/              ShopLayout (customer) · AdminLayout (admin/supplier)
    ui/                   shadcn primitives
    ProtectedRoute.tsx    role-based route guard + cross-area redirect
    PageBoundary.tsx      Suspense + error boundary for lazy pages
  lib/                    api client, react-query hooks, cart store, types, formatters
  pages/
    auth/                 LoginPage · RegisterPage
    shop/                 Catalog · Cart · Checkout · ShopOrders · ShopProfile · News · NewsItem
    admin/                Dashboard · AdminProducts · ProductForm · Categories · Manufacturers ·
                          AdminOrders · Payouts · Statistics · Users · AdminNews ·
                          AdminProfile
```

### Routing

- `/` + children → `ShopLayout`, gated to `CUSTOMER`.
- `/admin` + children → `AdminLayout`, gated to `ADMIN` + `SUPPLIER`; `categories`,
  `manufacturers`, `users`, `news` are additionally gated to `ADMIN` only.
- Any unknown path redirects to `/`. Accessing the wrong area redirects to the user's home.

### Environment ([`app-vite/.env.example`](./app-vite/.env.example))

Only `VITE_`-prefixed vars reach the bundle, and they are **inlined at build time** — rebuild
after changing them. All are optional:

| Var | Default | Notes |
|---|---|---|
| `VITE_API_URL` | `/api` | absolute URL only when the API is on a different origin |
| `VITE_ASSETS_URL` | `/uploads` | uploaded-asset base URL |
| `VITE_DEV_PORT` | `3001` | dev-only `vite dev` port; keep it in the API's `CORS_ORIGIN` |
| `VITE_DEV_API_PROXY` | `http://localhost:3000` | dev-only proxy target for `/api` + `/uploads` |

### Scripts (`app-vite`)

```
pnpm --filter ./app-vite dev          # vite dev server (:3001)
pnpm --filter ./app-vite build        # tsc -b && vite build → dist/
pnpm --filter ./app-vite preview      # serve the production build
pnpm --filter ./app-vite lint
pnpm --filter ./app-vite typecheck    # tsc -b
```

---

## Roles & access

| Role | Area | Can see / do |
|---|---|---|
| `CUSTOMER` | Storefront (`/`) | Catalog, cart, checkout, own orders and their demo payment, profile, news. Never sees which supplier sells a product. Self-registration held until an admin approves the account. |
| `SUPPLIER` | Admin panel (`/admin`) | Dashboard (own scope), own products (CRUD + cover upload), orders placed against them, own payouts (read-only), own sales statistics, own profile. |
| `ADMIN` | Admin panel (`/admin`) | Everything: all products / orders / payouts / users, categories, manufacturers, news, platform dashboard, sales statistics by supplier and customer. |

---

## Business rules

- **Checkout splits one cart into one order per supplier** (`Order.code` = `SSS-NNNNN`).
  Duplicate cart lines are merged; archived / missing products are rejected.
- **The customer sees one order** (`Purchase.code` = `ORD-NNNNN`) with one payment. Each supplier's
  part is a numbered shipment with its own status, cancellation and delivery confirmation.
- **Stock** is decremented at checkout (inside a `$transaction`, never below zero) and
  **restored when an order is cancelled**. Reopening a cancelled order takes the stock again.
- **Role-gated order state machine**
  ([`app-nest/src/orders/order-status.ts`](./app-nest/src/orders/order-status.ts)):
  - **Admin** — any transition.
  - **Supplier** (own orders) — `PENDING → PROCESSING → SHIPPED`, or `CANCELLED` while not shipped.
  - **Customer** (own orders) — `PENDING → CANCELLED`, `SHIPPED → DELIVERED`.
- **Payment status** (`UNPAID` / `PENDING` / `PAID` / `DECLINED`) belongs to the whole purchase
  and is set manually by an admin; suppliers only see it. A customer can also pay an `UNPAID` or
  `DECLINED` purchase that still has a shipment to deliver: this is a **demo payment** that marks
  the purchase `PAID` without a payment gateway, card details or a charge.
- **Refunds** are recorded, not paid out: cancelling an order of a paid purchase sets its
  `refundedAt`. An order cancelled before the payment is not covered by it and cannot be reopened
  while the purchase is paid.
- **Invoices**: the company issues one PDF invoice per purchase (`INV-NNNNN`, numbered after the
  order) that never mentions suppliers. It is generated on request and shows the current payment
  state; orders cancelled after the payment are listed as refunded.
- **Payouts**: the customer pays the company, and the company owes each supplier the full total of
  their order from the moment the purchase is `PAID` until the payout is recorded. No money is
  transferred. An admin pays one order or everything due to a supplier; the latter is refused when
  the amount has changed since it was shown. An order that is paid out cannot be cancelled, deleted
  or set back to unpaid until its payout is undone.
- **Sales statistics** count paid orders that are not cancelled, by the date they were placed (UTC).
  Only the breakdown by status includes every order of the period. A supplier gets figures for
  their own orders, without suppliers or customers.
- `MIN_ORDER_TOTAL` (per-supplier order total) is enforced at checkout when `> 0`.

---

## Scripts

Root (`package.json`) — run across the whole workspace:

| Script | Does |
|---|---|
| `pnpm dev` | both dev servers in parallel |
| `pnpm build` | `pnpm -r build` (type-check + build both) |
| `pnpm lint` / `pnpm typecheck` / `pnpm format` | across both packages |
| `pnpm db:migrate` | `prisma migrate dev` (app-nest) |
| `pnpm db:seed` | `prisma db seed` |
| `pnpm db:reset` | `prisma migrate reset` — **blocked by Prisma's agent guard**; drop/recreate the DB manually instead |
| `pnpm start:api` / `pnpm start:web` | one side only |

> Workspace packages are named `@onetodone/pharmacy-catalog-{js,nest,vite}-app`, which differ
> from their folder names — all scripts use **path filters** (`--filter ./app-nest`).

---

## ToDo / Future plans

### Auth & security

- [ ] Password-reset flow (needs transactional email).
- [ ] Shared rate-limit store (Redis) for more than one API instance.

### Backend

- [ ] Request logging, slow-query logging and secret masking in logs.
- [ ] **Avatar upload for users** — the `imageUpload('avatars')` helper exists in
      [`common/upload.ts`](./app-nest/src/common/upload.ts) but no endpoint is wired; the
      `User.avatar` column is unused.
- [ ] Product images: only a single `cover` is supported; no gallery, no cleanup of replaced
      or orphaned files on disk.
- [ ] Pagination is offset-based everywhere; add cursor pagination for large catalogs.
- [ ] No **restore** UI/endpoint for archived products; no hard-delete path.
- [ ] OpenAPI / Swagger document generation (`@nestjs/swagger`).
- [ ] Move `MIN_ORDER_TOTAL` / other business config into the DB so admins can change it.
- [ ] Readiness probe with a DB connectivity check beyond `GET /api/health`.

### Frontend

- [ ] Frontend tests (component tests or Playwright).
- [ ] Optimistic updates / error handling around mutations.
- [ ] Accessibility pass (focus traps, ARIA on custom widgets, keyboard nav on tables).
- [ ] i18n (the app is English-only).
- [ ] Empty / loading / error states are minimal on several admin tables.
- [ ] Cart lives only in `localStorage` — no server-side cart, lost across devices.

### Features

- [ ] Payment gateway integration (customer payment is a demo stub).
- [ ] Order-level ticketing / customer ↔ supplier messaging.
- [ ] Transactional email (order confirmations, status changes).
- [ ] Packing slips, barcode generation.
- [ ] Platform settings screen, scheduled jobs (cron).
- [ ] Staff sub-users (delegated accounts under a supplier / customer).

### Ops / deployment

- [ ] Dockerfiles + a deployment `docker-compose` for the two apps (infra Postgres is
      managed centrally, app containers are not defined).
- [ ] Production migration strategy (`prisma migrate deploy` in a release step).
