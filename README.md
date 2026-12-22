# Brew Haven

Brew Haven is a full-stack cafe ordering and management platform. Guests scan a table QR code, order without an account, pay online or at the counter, and follow their order live. Staff manage the kitchen queue and counter sales. Admins manage the menu, tables, payments, reports, coupons, staff accounts and cafe settings.

## Stack

| Layer | Technology |
|---|---|
| Web client | React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, React Router, Lucide, Recharts |
| API | Node.js, Express, TypeScript, Socket.IO |
| Database | PostgreSQL, Prisma ORM |
| Auth | HTTP-only session cookie, JWT, bcrypt, role-based access control |
| Payments | Razorpay Checkout, server-side signature check, webhook verification, development sandbox simulator |
| Images | Cloudinary when configured, otherwise local uploads folder |
| QR codes | `qrcode` (PNG and SVG download) |

## Feature summary

### Customer

- QR table detection with `/order?table=5`, plus a manual table picker.
- Dine-In or Parcel ordering.
- Menu search, category tabs, sorting, bestseller and in-stock filters.
- Item customisation: size, add-ons, sugar, ice, notes and quantity with a live price.
- Cart with live server quote, coupons and a bill summary.
- Checkout with optional name and phone. Parcel orders require a phone number and online payment.
- Pay online (demo simulator or Razorpay) or pay at the counter for dine-in.
- Order tracking page with a live timeline, secure tracking token and clear payment status.
- Socket.IO updates on the tracking page without a reload.

### Staff

- Live order queue with filters (Active, New, Preparing, Ready, Dine-In, Parcel, Completed).
- New-order notifications with a sound chime and a mute switch.
- Order cards show items, customisations, notes, table, payment status and elapsed time.
- Status flow: New → Preparing → Ready → Served (dine-in) or Collected (parcel).
- Counter payment recording and "mark paid".
- Stock screen with instant availability toggles that update the guest menu.
- Counter POS with customisable items, dine-in table selection, order notes, paid-now option and server totals.

### Admin

- Dashboard with revenue, order counts, average order value and charts.
- Order list with status, payment and order-type filters, plus an order detail dialog.
- Menu CRUD with image upload, sizes, add-ons, stock, bestseller and category settings.
- Category CRUD, activation and ordering.
- Table CRUD with QR preview, download and print.
- Payments list with online attempts and counter settlements.
- Reports for daily, weekly and monthly views, with CSV export.
- Staff account creation, role changes, activation and password reset.
- Coupon CRUD with limits and validity windows.
- Cafe settings and integration status.

## Architecture

```text
client (React/Vite) ──HTTP /api──> server (Express) ──Prisma──> PostgreSQL
        │                                │
        └────── Socket.IO ───────────────┘
              public menu / order rooms / staff room
```

- Public pages use `/api/public/*`. Staff and admin pages use authenticated routes.
- The server computes all prices, discounts, GST, packaging and totals in paise. The client shows a quote but cannot set the final amount.
- Order creation uses a serialisable transaction, a PostgreSQL sequence for order numbers and an idempotency key.
- Online orders stay `PENDING_PAYMENT` and hidden from staff until a verified payment confirms them.
- Counter orders become `NEW` immediately. Pay-at-counter orders stay `UNPAID` until staff records the payment.
- Auth uses a JWT in an HTTP-only, SameSite=Lax cookie. The user is checked against the database on each request. Role changes and password resets bump a token version and disconnect active sockets.
- Socket rooms:
  - `menu`: public menu availability changes.
  - `staff`: authenticated staff and admins only.
  - `order:<token>`: a customer who proves the tracking token.
- Payment security:
  - Razorpay Checkout signature is checked on the server.
  - Webhook signatures are checked with HMAC-SHA256 over the raw request body.
  - Amounts and currency are checked before an order is released to the kitchen.
- The demo payment simulator is available only outside production and only when Razorpay keys are absent (or `PAYMENT_DEMO_MODE=true`).

## Folder structure

```text
brew-haven/
├─ client/
│  ├─ src/
│  │  ├─ components/         UI, customer, admin and shared components
│  │  ├─ context/            Auth, cart, settings and toast providers
│  │  ├─ hooks/              useQuote and other hooks
│  │  ├─ lib/                API client, formatting, sound, socket client
│  │  ├─ pages/              Customer, login, admin and staff pages
│  │  ├─ App.tsx             Routes and role guards
│  │  └─ main.tsx            React root and providers
│  └─ index.html
├─ server/
│  ├─ prisma/
│  │  ├─ schema.prisma       Data model
│  │  ├─ seed.ts             Demo data: menu, tables, coupons, staff, 560 orders
│  │  └─ migrations/         Initial PostgreSQL migration
│  ├─ src/
│  │  ├─ lib/                Pricing, orders, auth, payments, sockets, settings
│  │  ├─ middleware/         Auth, RBAC, error handling, origin checks
│  │  ├─ routes/             Public, auth, admin, staff and webhook routes
│  │  ├─ app.ts              Express app
│  │  └─ index.ts            HTTP server and Socket.IO startup
│  ├─ uploads/               Local image fallback (created on first upload)
│  └─ package.json
├─ scripts/
│  └─ dev-db.mjs             Local embedded PostgreSQL for development
├─ .env.example
├─ package.json              npm workspaces and root scripts
└─ README.md
```

## Requirements

- Node.js 20 or newer.
- npm 10 or newer.
- PostgreSQL 15+ for production. Local development uses the bundled embedded PostgreSQL helper, so no separate PostgreSQL install is needed.

## Local setup

```bash
# 1. Install dependencies
npm install

# 2. Create your local environment file
cp .env.example .env
# Set JWT_SECRET to a long random value (32+ characters).

# 3. Start the local database, apply the migration and seed demo data
npm run setup

# 4. Start the API and web app together
npm run dev
```

Open:

- Customer app: http://localhost:5173/order?table=5
- Admin dashboard: http://localhost:5173/admin
- Staff dashboard: http://localhost:5173/staff
- Login page: http://localhost:5173/login
- API health check: http://localhost:4000/api/health

The web app proxies `/api` and `/socket.io` to the API on port 4000. Table QR codes point to `PUBLIC_APP_URL` (`http://localhost:5173` in the example).

### Demo accounts

The seed creates these accounts, using the values in `.env`:

| Role | Email | Password |
|---|---|---|
| Admin | `admin@brewhaven.cafe` | `Admin@1234` |
| Staff | `staff@brewhaven.cafe` | `Staff@1234` |

The login page shows "fill" buttons for these accounts only on `localhost` and `127.0.0.1`.

### Local database commands

```bash
npm run db:start    # start embedded PostgreSQL on 127.0.0.1:5433
npm run db:status   # check the database
npm run db:stop     # stop the embedded database
npm run db:migrate  # apply Prisma migrations
npm run db:seed     # seed demo data (safe to run again)
npm run db:generate # regenerate Prisma Client
```

The local database files live in `.pgdata/` and are ignored by Git. Production must use a real PostgreSQL server and set `DATABASE_URL`; do not run `npm run db:start` there.

## Environment variables

Copy `.env.example` to `.env`. The file is ignored by Git.

| Variable | Required | Purpose |
|---|---|---|
| `NODE_ENV` | No | `development`, `test` or `production`. Default `development`. |
| `PORT` | No | API port. Default `4000`. |
| `PUBLIC_APP_URL` | Production | Public web URL. Used for table QR codes and allowed origins. |
| `CLIENT_ORIGINS` | No | Extra allowed origins, comma separated. |
| `DATABASE_URL` | Yes | PostgreSQL connection string. |
| `JWT_SECRET` | Yes | Session signing secret. At least 32 characters. |
| `SESSION_COOKIE_NAME` | No | Cookie name. Default `brew_session`. |
| `SESSION_TTL_HOURS` | No | Session lifetime. Default `12`. |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | No | Seed admin account. |
| `STAFF_NAME`, `STAFF_EMAIL`, `STAFF_PASSWORD` | No | Seed staff account. |
| `RAZORPAY_KEY_ID` | Online payments | Razorpay key ID (`rzp_test_...` or `rzp_live_...`). |
| `RAZORPAY_KEY_SECRET` | Online payments | Razorpay key secret. Server only. |
| `RAZORPAY_WEBHOOK_SECRET` | Webhooks | Secret used to verify webhook signatures. |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | No | Enable Cloudinary image uploads. Without all three, uploads use the local folder. |
| `PAYMENT_DEMO_MODE` | No | Set `true` to allow the sandbox simulator outside production. Set `false` in production. |

`JWT_SECRET` must be long and random. Example: `openssl rand -hex 32`.

## Payments

### Development sandbox (no Razorpay account)

Leave `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` empty. Keep `PAYMENT_DEMO_MODE=true` and `NODE_ENV=development`.

The payment page shows a sandbox notice and two actions:

- **Pay (Sandbox)**: simulates a successful payment. The server marks the order paid and releases it to the kitchen.
- **Simulate a failed payment**: records a failed attempt and keeps the order unconfirmed.

The simulator is disabled in production.

### Razorpay

1. Create an account at https://dashboard.razorpay.com/.
2. Create API keys and put them in `.env`:
   - `RAZORPAY_KEY_ID`
   - `RAZORPAY_KEY_SECRET`
3. Create a webhook:
   - URL: `https://<your-api-host>/api/webhooks/razorpay`
   - Example for a reverse proxy on the same domain: `https://cafe.example.com/api/webhooks/razorpay`
   - Events: `payment.captured`, `payment.failed`
   - Put the webhook secret in `RAZORPAY_WEBHOOK_SECRET`.
4. Restart the API. The admin Settings page shows the current payment mode and whether the webhook secret is configured.
5. Set `PAYMENT_DEMO_MODE=false` in production.

The server verifies the Checkout signature, fetches the payment from Razorpay, checks the amount and currency, and only then releases the order. The webhook is a second path for confirmation if the browser closes. Duplicate events are handled.

The webhook needs a public HTTPS URL. For local Razorpay testing, use a tunnel such as ngrok pointed at port 4000.

## Images

Without Cloudinary credentials, admin uploads are saved in `server/uploads/` and served from `/uploads/...`.

With all three Cloudinary variables set, uploads go to the `brew-haven/menu` folder in Cloudinary. Use Cloudinary or a persistent volume in production; an ephemeral container disk loses local uploads after a restart.

## Commands

```bash
npm run dev         # API + web development servers
npm run build       # build server and client
npm start           # start the built API
npm run typecheck   # TypeScript checks for both workspaces
npm run setup       # generate client, start DB, migrate and seed
```

Build output:

- Server: `server/dist/`
- Client: `client/dist/`

## Production notes

1. Use a managed PostgreSQL database and set `DATABASE_URL`.
2. Set `NODE_ENV=production`, a strong `JWT_SECRET`, and `PUBLIC_APP_URL`.
3. Set `PAYMENT_DEMO_MODE=false`.
4. Run the migration: `npm run db:migrate`.
5. Build: `npm run build`.
6. Start the API: `npm start`.
7. Serve `client/dist/` from a static host or reverse proxy.
8. Proxy `/api` and `/socket.io` to the API, and keep WebSocket upgrade headers.
9. Use HTTPS. The session cookie is HTTP-only and SameSite=Lax. Set `Secure` at the reverse proxy/HTTPS layer.
10. Set `CLIENT_ORIGINS` if the web app and API have different origins.
11. Keep `server/uploads` on a persistent volume if you do not use Cloudinary.
12. Restrict direct public access to the database and keep API secrets on the server.

### Render deployment

The repository includes a `render.yaml` Blueprint for the API service. When creating the
Blueprint, provide `DATABASE_URL`, `PUBLIC_APP_URL`, and `CLIENT_ORIGINS`. Render generates
a valid `JWT_SECRET` automatically.

For an existing Render service, set `JWT_SECRET` manually in the service's Environment tab.
The value must be at least 32 characters and should be a random value, not the variable name
or a placeholder.

## Security and data rules

- Zod validates request bodies, query strings and route params.
- Passwords are hashed with bcrypt; login has rate limits.
- RBAC guards admin and staff routes. Admin pages are ADMIN-only; staff pages allow ADMIN and STAFF.
- The origin of state-changing requests is checked.
- Prices, discounts and totals are recalculated on the server.
- Coupon use is checked and incremented inside the order transaction.
- Order creation is protected by idempotency keys and serialisable transactions.
- Tracking tokens are random and checked before a socket joins an order room.
- Staff sockets only enter the `staff` room after cookie authentication.
- Public order serialisation hides internal fields.
- Uploads accept images only and have a file size limit.
- Do not commit `.env` or local uploads containing guest data.

## API overview

| Group | Base path | Access |
|---|---|---|
| Settings, tables, menu, quote, orders, payment attempts | `/api/public` | Public |
| Login, logout, current session | `/api/auth` | Public / cookie |
| Menu, categories, tables, orders, payments, reports, staff, coupons, settings, upload | `/api/admin` | ADMIN |
| Order status, mark paid, stock, POS, menu list | `/api/staff` | ADMIN or STAFF |
| Razorpay webhook | `/api/webhooks/razorpay` | Razorpay signature |

Health check: `GET /api/health`.

## Seed data

`npm run db:seed` creates or updates:

- 2 roles and 2 demo accounts.
- 9 menu categories and 39 menu items.
- 12 tables.
- 3 coupons: `WELCOME10`, `BREW50`, `SWEET20`.
- Cafe settings.
- 560 sample orders across 90 days, including a few active orders for the staff demo.

The seed skips sample orders if orders already exist. It does not delete real orders.

## Known limitations

- The sandbox payment simulator is for development only. Razorpay live payments require your own keys and webhook endpoint.
- No email or SMS notifications are sent. Parcel updates are shown on the tracking page and staff can see the phone number.
- Local image uploads need a persistent disk in production.
- The app does not include a public customer account system by design.
- The initial migration and seed target a fresh local database. For an existing production database, review the migration before applying it.
