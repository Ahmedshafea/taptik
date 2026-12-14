# TapTik

TapTik is a multi-tenant SaaS for restaurants and cafés in Egypt and the Gulf. It gives each shop:

- a digital menu with a QR code per branch and per table;
- ordering at the table, for pickup or for delivery;
- an orders board, a cashier screen and table bills;
- reports;
- an optional loyalty add-on: stamps or points, Google Wallet passes and web push.

Arabic (RTL) is the default language, with English alongside. Each shop sees only its own data.

- **Production:** https://taptikapp.com (Vercel, region `fra1`)
- **Database:** Supabase Postgres
- **Repository:** `Ahmedshafea/menuos`

> **ملخص سريع بالعربي**
> - أي تعديل يترفع على فرع `next` بس، مش على `main`.
> - الاختبارات بتشتغل على GitHub. لو نجحت، `main` و`cloudflare` بيتنقلوا لنفس النسخة لوحدهم، وVercel بينشر `main`.
> - أي migration لقاعدة البيانات بيتطبق على الإنتاج **قبل** الرفع على `next`. البناء بيرفض يكمل لو فيه migration ناقص.
> - إدارة المنصة على `/admin-console`، ولها صفحة دخول خاصة على `/admin-console/login`.

---

## Contents

1. [Core features](#core-features)
2. [Technology stack](#technology-stack)
3. [Architecture](#architecture)
4. [Directory structure](#directory-structure)
5. [Local setup](#local-setup)
6. [Environment variables](#environment-variables)
7. [Database and migrations](#database-and-migrations)
8. [Commands](#commands)
9. [Testing](#testing)
10. [Deployment](#deployment)
11. [Scheduled jobs](#scheduled-jobs)
12. [Security](#security)
13. [Contributing](#contributing)

---

## Core features

| Area | What it does | Main code |
|---|---|---|
| Digital menu | Sections, items, sizes and add-ons, meals, offers, 10 design templates, a cover photo with a focus point, an installable app per shop | `src/app/m/[slug]`, `src/app/(app)/menu` |
| Ordering | Dine-in (signed table QR), pickup, delivery zones and fees, VAT/service, order offers, loyalty rewards at checkout, guest tracking page | `src/app/m/[slug]/order-actions.ts`, `src/lib/repo/orders.ts` |
| Staff screens | Orders board, cashier (scan card, stamp/points, redeem), table bills, floor view, bookings | `src/app/(app)/orders`, `cashier`, `bookings` |
| Loyalty (add-on) | Stamp or points programs, web card, Google Wallet pass, web push, win-back messages, balance expiry | `src/app/(app)/programs`, `src/lib/wallet`, `src/lib/push.ts` |
| Reports | Dashboard, activity log, alerts, daily digest email, CSV exports | `src/app/(app)/dashboard`, `reports`, `log`, `src/lib/digest.ts` |
| Billing | Plans with limits, 7-day trial, transfer or Paymob payment, reminders, grace period, suspension | `src/lib/billing` |
| Platform console | Shops, plans, payments, usage, product identity, legal texts, admins, audit log | `src/app/(app)/admin-console` |

## Technology stack

- **Framework:** Next.js 15.5 (App Router, server components and server actions). Next is pinned to an exact version; see [Architecture](#architecture).
- **UI:** React 19, Tailwind CSS 3, Radix primitives, lucide icons.
- **Translations:** next-intl, Arabic and English, in `src/i18n/messages/{ar,en}.json`.
- **Database:** Postgres 17 on Supabase, through `pg`. There is no ORM: SQL lives in `src/lib/repo/*`.
- **Storage:** Supabase Storage bucket `media`, with the `media_files` table as a fallback.
- **Email:** any SMTP account (Brevo, Gmail…) through nodemailer.
- **Payments:** Paymob (cards and wallets). Bank transfer and wallet transfer are confirmed by hand by the platform admin.
- **Loyalty passes:** Google Wallet REST API with RS256 JWT. Web push uses VAPID.
- **Monitoring:** Sentry, on the server and in the browser.
- **Tests:** Playwright end-to-end, against a real Postgres.
- **Hosting:**
  - Vercel (production).
  - Cloudflare Workers through OpenNext (secondary copy, branch `cloudflare`).

## Architecture

### Request flow

1. `src/middleware.ts` sends signed-out visitors of protected paths to `/login`, or to `/admin-console/login` for the console. It also sets a per-request CSP nonce.
2. Server components and actions call one guard from `src/lib/auth.ts`:
   - `requireApp`, `requireRole([...])` for shop screens;
   - `requirePlatformAdmin('any' | 'full')` for the console;
   - `appContextOrNull` for route handlers.
3. Sessions are TapTik's own: a random token in an httpOnly cookie, stored only as a hash in `sessions`. Two-step sign-in (TOTP) is optional.

### Tenant isolation (two walls)

1. **Application.** Every shop query filters on `merchant_id`. The value always comes from the signed-in staff row, never from a form.
2. **Postgres RLS.** Once a request knows its shop, `enterShopScope()` (in `src/lib/db.ts`) runs each query in a short transaction that sets `app.merchant_id`. The `app_all` policies (migrations 0020, 0021, 0046) then show only that shop's rows.

Some code has no shop: guest pages, scheduled jobs and the console. That code sets nothing and relies on wall 1.

The scope uses a Next internal module, so Next is pinned. The CI test "the shop scope is applied" (`/api/health/scope`) fails if an upgrade breaks it.

### Guest flows

Guests never sign in. They hold secrets instead:

- the card code (48 random characters) for the loyalty card;
- the order `tracking_token` for the order page;
- the signed table key `k` in a table's QR code (`src/lib/table-link.ts`). Only orders sent with that key join the order already open at the table.

Prices, delivery fees, offers and rewards are always recomputed on the server.

### Billing

- **Access states** (`AccessState` in `entitlements.ts`): `pending → trial → active → grace → blocked`. They are computed from the `subscriptions` row and its dates.
- **Defaults** (editable in the console):
  - 7-day trial and 7 grace days;
  - reminders 7, 3 and 1 days before the end, and on days 1, 4 and 7 after it.
- **A blocked shop** keeps console access so it can renew. Its menu is closed or stays visible, according to the console's after-grace setting.
- **Payment modes:**
  - Without full Paymob keys, payment is by transfer and the reminder email lists the transfer details.
  - With Paymob, a payment link is sent 3 days before the end, or a saved card is charged then. Reminders around it carry the link.
- **Code:** `src/lib/billing/service.ts` (`runRenewals`, `reminderStage`), `entitlements.ts` (what each plan allows).

### Vercel and Cloudflare

| | Vercel (production) | Cloudflare Workers |
|---|---|---|
| Branch | `main` | `cloudflare` (always equal to `main`) |
| Database | pooled `pg` (`DATABASE_URL`, port 6543), TLS checked against the Supabase CA | `HYPERDRIVE` binding (required); one connection per request |
| Images | re-encoded to WebP with `sharp` | stored as the browser shrank them (no `sharp`) |
| Client IP for rate limits | Vercel's forwarded headers | `CF-Connecting-IP` |
| Scheduled jobs | `vercel.json` crons | `.github/workflows/scheduled-jobs.yml`, after `CRON_BASE_URL` is set |
| Fonts for PDF posters | `assets/fonts` | `public/fonts` (same files, served as static assets) |

## Directory structure

```
src/
  app/
    (app)/            shop screens (dashboard, menu, orders, cashier, programs, staff, settings…)
      admin-console/  platform console (full / support admins)
    (auth)/           login, signup, onboarding, invites, password reset, console login
    m/[slug]/         public menu, ordering, order tracking, bookings
    card/[code]/      loyalty web card;  join/[slug]: join a program
    api/              route handlers: login, cron, Paymob webhook, media, push, wallet, guest JSON
    terms|privacy|refunds/  legal pages (texts in src/lib/legal-defaults.ts or the console)
  components/         shared UI (app shell, menu cover, order board, ui/ primitives)
  i18n/               next-intl setup and messages (ar.json, en.json)
  lib/
    db.ts             Postgres access, shop scope, transactions
    auth.ts           session and role guards
    repo/             SQL by area (orders, menu, cards, merchants, users, plans…)
    billing/          plans, entitlements, Paymob, renewals and reminders
    wallet/           Google Wallet passes and messages
    …                 offers, charges, digest, email, security, rate limits, uploads
db/postgres/          migrations NNNN_name.sql (applied in order, recorded in _migrations)
scripts/              migrate, seed, admin tools, cron callers
tests/e2e/            Playwright tests, DB helpers, global setup
.github/workflows/    e2e + promote, nightly backup, keep-alive, fallback scheduled jobs
```

## Local setup

Requirements: Node 22 LTS and Postgres 17 (local, Docker or a Supabase branch).

```bash
npm install
cp .env.example .env.local        # set DATABASE_URL and SETTINGS_ENCRYPTION_KEY at least

# the roles a Supabase database has (once, as the database owner)
psql "$OWNER_DATABASE_URL" -c "create role anon nologin; create role authenticated nologin; \
  create role authenticator nologin; create role menuos_app login password 'menuos_app';"

DATABASE_URL=$OWNER_DATABASE_URL npm run db:migrate
DATABASE_URL=$OWNER_DATABASE_URL npm run db:seed   # demo shop «مقهى الواحة»
npm run dev                                         # http://localhost:3000
```

The app itself should connect as `menuos_app`, as production does, so RLS applies.

**Demo accounts** (password `Demo@2026`):

| Account | Role |
|---|---|
| `owner@demo.local` | shop owner, and platform admin (console at `/admin-console/login`) |
| `manager@demo.local` | manager |
| `cashier@demo.local` | cashier (Malaz branch) |

The demo menu is at `/m/al-waha-malaz`.

## Environment variables

Every variable the code reads is listed and explained in [`.env.example`](.env.example). It groups them as required, recommended, optional, and local/test only.

The minimum is:

- `DATABASE_URL`
- `CRON_SECRET`
- `SETTINGS_ENCRYPTION_KEY`
- `NEXT_PUBLIC_APP_URL`

Provider keys can also be saved in the console (`/admin-console/settings`); secret ones are stored encrypted:

- SMTP;
- Google sign-in;
- Google Wallet;
- Paymob;
- bank and wallet transfer details.

## Database and migrations

- **Files.** Each change is a new file `db/postgres/NNNN_short_name.sql`, applied in order. Applied files are recorded in `_migrations`.
  - Make files idempotent where possible (`if not exists`).
  - Never edit an applied file.
- **Locally:** `npm run db:migrate`.
- **Production** (before the code that needs the change is pushed):
  1. Run the file on Supabase.
  2. Insert its name into `_migrations`.
  3. Push.

  `npm run build` runs `scripts/check-migrations.mjs` and stops a production build when a migration is missing.
- **New tables with `merchant_id`:**
  - enable RLS;
  - add the `app_all` policy for `menuos_app` in the `(select current_setting('app.merchant_id', true))` form;
  - see migrations 0020, 0021 and 0046.
- **Conventions** (carried over from the SQLite origins):
  - timestamps are ISO-8601 **text** (`2026-12-14T15:00:43.931Z`); write them from code with `new Date().toISOString()`;
  - flags are 0/1 integers;
  - money is `numeric`.
- **SQL placeholders.** SQL uses `?` placeholders, which `toPg()` turns into `$n`. Avoid jsonb `?` operators; use `jsonb_exists()` instead.
- **Backups.** `.github/workflows/db-backup.yml` takes a nightly encrypted dump, kept 30 days. Restore steps are in the file's header.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` / `dev:demo` | dev server (`dev:demo` seeds the demo shop first) |
| `npm run build` / `start` | migration check + production build / serve it |
| `npm run lint` / `typecheck` | ESLint / TypeScript |
| `npm run test:unit` | Vitest unit tests for pure logic (`tests/unit`) |
| `npm run test:e2e` | Playwright end-to-end tests (see [Testing](#testing)) |
| `npm run db:migrate` / `db:seed` / `db:check` | apply migrations / demo data / check all migrations are applied |
| `npm run admin:create` / `admin:grant -- email` | create a platform admin account / grant the role to an existing account |
| `npm run digest` / `billing` / `wallet:sync` | call the scheduled jobs on a running app (`APP_LOCAL_URL`) |
| `npm run cf:build` / `cf:preview` / `cf:deploy` | Cloudflare build / local preview / deploy |

## Testing

**Unit tests** (`tests/unit`, Vitest, `npm run test:unit`) cover the pure money and rule logic: service and VAT, order and quantity offers, guest audiences, reminder stages, the upgrade pro-rata, phone numbers, safe redirects and guest order matching. They need no database and run in about a second.

The e2e suite (`tests/e2e/NN-*.spec.ts`, one file per area, run in file order; shared steps in `helpers.ts`) runs against a production build and a real Postgres. It covers:

- sign-in and roles;
- isolation between two shops, and the RLS scope;
- menu, ordering, offers, table bills and loyalty;
- billing reminders, cron jobs, and more.

```bash
# app (connects as menuos_app); test-only switches as CI sets them
DATABASE_URL=postgresql://menuos_app:menuos_app@localhost:5432/<db> \
SETTINGS_ENCRYPTION_KEY=e2e-only-settings-encryption-key-0123456789 \
E2E_SCOPE_PROBE=1 ALLOW_LOCAL_CRON=1 \
GOOGLE_AUTH_URL=http://localhost:3999/auth GOOGLE_TOKEN_URL=http://localhost:3999/token \
VAPID_PUBLIC_KEY=… VAPID_PRIVATE_KEY=… \
npm run build && npm start

# tests (DATABASE_URL = owner role, for setup and checks)
DATABASE_URL=postgresql://postgres@localhost:5432/<db> \
APP_DATABASE_URL=postgresql://menuos_app:menuos_app@localhost:5432/<db> \
E2E_BASE_URL=http://localhost:3000 npx playwright test
```

CI runs the same steps in `.github/workflows/e2e.yml`: lint, types, unit tests, migrate, seed, build, start and e2e.

## Deployment

1. Push to **`next`** (never directly to `main`).
2. GitHub Actions runs the e2e workflow on that commit.
3. If it passes, the `promote` job fast-forwards `main` to the same commit and force-updates `cloudflare`.
4. Vercel deploys `main` to production.

If a test fails, production is untouched. If `main` has commits that `next` lacks, the promotion is refused; bring `next` up to date and push again.

Notes:

- GitHub branch protection needs a paid plan for private repositories. The rule "push to `next`" is therefore procedural: anything pushed to `main` directly deploys without tests.
- **Cloudflare:** `npm run cf:deploy` with the `HYPERDRIVE` binding in `wrangler.jsonc` and the secrets in the Cloudflare dashboard. For its scheduled jobs, see the next section.
- **Rollback:** promote the previous deployment in Vercel (Deployments → ⋯ → Promote), then revert on `next`.

## Scheduled jobs

| Path | Vercel schedule (UTC) | What it does |
|---|---|---|
| `/api/cron/digest-hourly/<0-23>` | every hour | daily digest at each shop's hour, win-back messages, retries of Wallet and push sends |
| `/api/cron/expiry` | 04:00 | loyalty balance expiry, clean-up of ended sessions and sign-in links |
| `/api/cron/billing` | 05:00 | renewals: payment links or card charges, reminders before and after the end |

All three need `Authorization: Bearer $CRON_SECRET`. For a host without cron (Cloudflare), set the repository variable `CRON_BASE_URL` and secret `CRON_SECRET`, and `.github/workflows/scheduled-jobs.yml` calls the same paths. Never do this while Vercel Cron also calls the same site.

## Security

- **Sessions:** httpOnly, Secure, SameSite=Lax cookie; stored as a hash; 30 days; sign-out is POST only. Changing a password ends the other sessions.
- **Sign-in:**
  - lockout per account after 5 wrong passwords, plus a slower per-IP counter;
  - optional TOTP with an attempt cap;
  - reset links last one hour and work once.
- **Platform console:** separate sign-in page; Google sign-in is refused there. Support admins cannot enter a shop as its owner.
- **Owners:** a shop always keeps at least one active owner. This is enforced in the data layer, under a per-shop lock.
- **Rate limits:** stored in Postgres, with an in-memory fallback, on every public action (orders, joins, waiter calls, resets, push, guest lookups).
- **Uploads:** only PNG, JPEG and WebP, content-sniffed, then re-encoded. Media are served with `nosniff` and a sandbox CSP.
- **Payments:** the Paymob webhook is verified by HMAC with a timing-safe compare; amount and currency are checked; it is idempotent through `webhook_events`.
- **Secrets:** platform secrets are encrypted at rest (AES-256-GCM, `SETTINGS_ENCRYPTION_KEY`). The UI shows only their last characters. Never commit `.env*`, `.dev.vars` or keys.
- **Headers:** a CSP with a nonce, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`.
- **Database:** Supabase Data API roles (`anon`, `authenticated`) have no table grants. The app uses the restricted `menuos_app` role under RLS.

## Contributing

- Branch from `next`, push to `next`; keep `main` for the promotion job.
- Schema changes: add a migration, apply it in production first, then push (see [Database and migrations](#database-and-migrations)).
- Every new screen or action calls a guard from `src/lib/auth.ts`. Every shop query names `merchant_id`.
- Add every user-facing text to both `ar.json` and `en.json`. CI does not check that the two files match; keep them in step yourself.
- Add or extend an e2e test for each behaviour change, and run `npm run lint`, `npx tsc --noEmit` and the suite before pushing.
- Comments explain *why*, not what.
- Commit messages: a short summary line, then the reasons. AI-assisted commits carry their `Co-Authored-By` trailer.
