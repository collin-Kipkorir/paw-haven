# Paw Haven Pet Store

Online-only pet-supplies shop for California, USA: storefront, catalogue, cart and Stripe checkout, shipping and fulfilment, customer accounts, and an admin back office.

There is **no physical store, walk-in shopping, in-person checkout, POS, store pickup or customer collection**. Customers order and pay online, and every order is shipped or delivered.

The original requirements are in [Paw_Haven_Customized_Master_Development_Prompt.md](Paw_Haven_Customized_Master_Development_Prompt.md).

## Stack

- **Client:** React 18, Vite 6, TypeScript, Tailwind CSS 4, Lucide icons, React Router, TanStack Query, Recharts. Components follow a shadcn-style pattern (`client/src/components/ui.tsx`).
- **Server:** Node.js 24 (uses the built-in `node:sqlite` module), Express, TypeScript, Zod validation, JWT auth, `stripe` SDK, `nodemailer`, `pdfkit`.
- **Database:** SQLite file at `server/data/pawhaven.db` (created automatically). PostgreSQL / Firebase were not used because the project started empty and no database credentials were available. SQL is kept portable so a PostgreSQL move is possible later.

## Setup

Requirements: Node.js 24 or newer (the server uses `node:sqlite`).

```bash
npm run install:all      # install server and client dependencies
cp server/.env.example server/.env   # optional in development; fill in keys you have
npm run seed             # demo data, only runs when the database is empty
npm run dev:server       # API on http://localhost:3001
npm run dev:client       # web on http://localhost:3000 (proxies /api to 3001)
```

Production build:

```bash
npm run build            # builds server/dist and client/dist
NODE_ENV=production JWT_SECRET=<at-least-32-random-chars> npm run start --prefix server
```

The server serves `client/dist` when that folder exists, so one process can host the site and API.

Tests:

```bash
npm test                 # 13 integration tests against a temporary database
```

## Environment variables

See [server/.env.example](server/.env.example). Summary:

| Variable | Purpose |
| --- | --- |
| `JWT_SECRET` | Signs login tokens. Required (32+ chars) when `NODE_ENV=production`. |
| `APP_URL` | Public storefront URL for links, CORS, sitemap, Stripe return URLs. |
| `STRIPE_SECRET_KEY` | Enables online card checkout and payment verification. |
| `STRIPE_WEBHOOK_SECRET` | Verifies `POST /api/webhooks/stripe`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Sends account and order emails. |
| `DATABASE_PATH` | Optional SQLite file path. |

## Demo data and demo accounts

`npm run seed` fills an empty database only. It never resets or overwrites existing data.

Demo accounts (change or remove them before any real use):

| Role | Email | Password |
| --- | --- | --- |
| Admin | admin@pawhaven.example | Admin#PawHaven1 |
| Manager | manager@pawhaven.example | Manager#PawHaven1 |
| Employee | employee@pawhaven.example | Employee#PawHaven1 |
| Customer | customer@pawhaven.example | Customer#PawHaven1 |

Seeded content: 36 sample products, 3 sample suppliers, one fulfilment location, loyalty points on the demo customer, and one discount code `WELCOME10` (10% off orders of $35 or more).

**All seeded products, suppliers and content are demo data.** The footer shows the demo-data notice, controlled in Admin → Settings → Demo catalog notice. Product photos are AI-generated sample images in `client/public/images/`. Business email, phone, support hours and tax rates are intentionally empty until an administrator enters real, confirmed values.

## What is in the app

**Customer side**
- Home page, shop with search, filters, sorting and pagination, species and product-category pages, product detail with related items.
- Cart with guest cart id, discount code, automatic promotions, loyalty points redemption, shipping method, tax and totals.
- Checkout with home delivery or local delivery, order confirmation, guest order lookup with the order email.
- Accounts: profile, addresses, pets, orders, subscription reorder reminders, wishlist, reward points, return requests, support tickets, newsletter and notification preferences.
- Content pages: About, Contact, FAQ, Shipping, Returns, Privacy, Terms, Cookie preferences.

**Staff side: admin back office (`/admin`)**
- Dashboard with verified revenue (paid orders minus refunds) and separate unpaid/cancelled figures.
- Products, inventory movements and adjustments, suppliers, purchase orders and receiving.
- Orders, fulfillment status, tracking numbers (entered by staff), refunds (manager/admin).
- Customers, promotions and discount codes, reports with CSV and PDF export.
- Support tickets and return requests, employees and roles (admin), settings and tax rates (admin).

## Roles

| Role | Access |
| --- | --- |
| Customer | Own account, orders, pets, wishlist, returns, tickets. |
| Employee | Stock receiving, fulfillment updates, support replies, read-only catalog/inventory/orders. |
| Manager | Employee access plus product edits, purchase orders, stock adjustments, promotions, refunds, customers, reports, return status updates. |
| Admin | Full access including settings, tax rates, employees, supplier deletion, product archiving. |

Every permission is enforced on the server (`requireStaff`, `requireManager`, `requireAdmin`), not only in the UI.

## Payments, email and other integrations

| Integration | Status | Notes |
| --- | --- | --- |
| Stripe online card checkout | Code implemented, not verified with real keys | Requires `STRIPE_SECRET_KEY`. Without it, checkout returns a clear error and no order is marked paid. |
| Stripe webhooks | Code implemented, not verified end to end | Signature checked; replay protection through the `webhook_events` table. Requires `STRIPE_WEBHOOK_SECRET`. |
| Email (SMTP) | Code implemented, not verified with a real mail server | Without SMTP settings, emails are stored in `email_outbox` with status `queued` and not sent. |
| Carrier shipping rates and labels | Not implemented | Store-defined flat rates (home delivery, local delivery by ZIP prefix). Tracking numbers are entered by staff. |
| Cloud image storage and uploads | Not implemented | Admins enter image URLs (`https://...` or `/images/...`). |
| Tax calculation | Implemented, admin-managed | No rate is hardcoded. Tax is $0 with a visible note until a verified rate is added for the matching state, city or ZIP prefix. |
| Subscriptions | Reminder-based reorder only | No automatic charges. A due subscription sends a reminder and "Renew now" adds items to the cart for a normal paid checkout. |
| Analytics / error tracking | Not implemented | — |

## Security notes

- Passwords hashed with scrypt. Login uses a signed token (HS256, 7-day expiry, version counter to revoke sessions after role or password changes).
- Tokens are sent in the `Authorization` header from `localStorage`; no auth cookies, so cross-site request forgery through cookies does not apply.
- Security headers on all responses; HSTS in production.
- CORS restricted to `APP_URL` (and optional `CORS_ORIGIN`).
- In-memory rate limits on login, registration, password reset, checkout, support and other write routes.
- Prices, discounts, tax, stock and payment status are calculated and verified on the server. The browser never marks an order paid.
- There is no POS or pickup code path: the server rejects pickup as a delivery method and has no `/api/pos` routes.
- Stock is reserved for unpaid online orders for 30 minutes (configurable), then released.
- Audit log for staff actions.

## Known limitations

- SQLite is single-process storage. It fits one server process; move to PostgreSQL before running several API instances.
- Fresh installs receive the online-only schema. A database created by the earlier POS build keeps the old unused columns (`channel`, `cashier_id`, `tendered_cents`, `change_cents`, `manual_discount_cents`, `receipt_emailed_at`); no code writes or reads them. Rebuild a demo database with `rm server/data/pawhaven.db && npm run seed`.
- Rate limits are in memory and reset on restart.
- No automated frontend tests or end-to-end browser tests; server integration tests cover the main flows.
- Stripe, webhooks and SMTP are implemented from their official SDK/protocol but have not been run against live accounts in this environment.
#   p a w - h a v e n  
 