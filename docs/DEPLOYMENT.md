# Deployment

Vercel (Pro), Next.js 16 (App Router), Supabase (Postgres + Storage + Auth).
This document is the single place that answers three questions: which
environment variables exist and where they belong, what `vercel.json` does, and
what must be true before and after a deploy.

Sources for every Vercel claim are listed at the end; nothing here comes from
memory where the docs could be checked.

---

## 1. Environment variables

### How to read the table

- **Required** — the app refuses to do its job without it (a check or a runtime
  guard fails loudly). **Optional** — the feature degrades gracefully when it is
  missing.
- **Public** — the name starts with `NEXT_PUBLIC_`, so Next.js **inlines the
  value into the JavaScript bundle at build time**. **Server** — read only in
  server code, never shipped to the browser.
- **Build** — needed while `next build` runs (prerendering, metadata, sitemap).
  **Runtime** — read per request by a route handler, server action or server
  component.

| Variable | Required | Scope | Build | Runtime | Production | Preview | Development |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | yes | public | yes | yes | `https://<real domain>`, no trailing slash | deployment URL of the preview (or a staging domain) | `http://localhost:4886` |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | public | yes | yes | production Supabase project | staging project (see the open decision below) | local `.env.local` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | public | yes | yes | production anon key | staging anon key | local `.env.local` |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | server | no | yes | production service role | **never the production key** (staging key or unset) | local `.env.local` |
| `ORDER_TOKEN_SECRET` | yes | server | no | yes | new 32-byte random value (`openssl rand -hex 32`) | its own value, different from production | dev value, 32+ chars |
| `APP_SURFACE` | no | server | no | yes | empty / `public` | empty / `public` | empty |
| `ADMIN_HOST` | no | server | no | yes | unset (or the admin host, on the backoffice project) | unset | unset |
| `INVENTORY_LEDGER` | no | server | no | yes | `0` (or unset) until the ledger rollout reaches deploy 2, then `1` — see `docs/PRODUCTION_ROLLOUT.md` §6.2. Read at runtime, but Vercel applies env changes only on a **new deployment**, so every change in either direction needs a redeploy; setting it back to `0` is the first rollback step (§7) | leave unset / `0` (the staging database has the ledger objects after the dry run, but the flag off keeps staging on the legacy path unless you are testing the ledger) | unset, or `1` against a local database with `supabase/migrations` applied |
| `RESEND_API_KEY` | no | server | no | yes | production key | test key or unset (emails are skipped) | optional |
| `EMAIL_FROM` | no | server | no | yes | `Alpha Solutions <orders@alpha-eg.com>` | any placeholder sender | optional |
| `ADMIN_ORDER_EMAIL` | no | server | no | yes | orders inbox | a test inbox | optional |
| `PAYMOB_API_KEY` | no | server | no | yes | live key | **test key only** | optional |
| `PAYMOB_HMAC_SECRET` | no | server | no | yes | live HMAC secret | **test HMAC secret only** | optional |
| `PAYMOB_CARD_INTEGRATION_ID` | no | server | no | yes | live integration id | test integration id | optional |
| `PAYMOB_MEEZA_INTEGRATION_ID` | no | server | no | yes | live integration id | test integration id | optional |
| `PAYMOB_WALLET_INTEGRATION_ID` | no | server | no | yes | live integration id | test integration id | optional |
| `PAYMOB_IFRAME_ID` | no | server | no | yes | live iframe id | test iframe id | optional |
| `SHOW_SAMPLE_PRODUCTS` | no | server | no | yes | ignored (production always hides sample rows) | `1` to preview withheld rows | `1` to see them |
| `DESIGN_PREVIEW` | no | server | no | yes | `1` only during a design review, otherwise unset | `1` allowed | `1` allowed |
| `NODE_ENV` | — | server | yes | yes | managed by Next/Vercel | managed | managed |
| `RUN_DB_CHECKS` | no | server (tests) | no | yes | — | — | `1` to enable DB integration tests |
| `AUDIT_BASE` | no | local script | no | no | — | — | base URL for the audit scripts (default `http://localhost:4886`) |
| `VERIFY_BASE` | no | local script | no | no | — | — | base URL for `npm run verify` (default `http://localhost:4887`) |
| `PLAYWRIGHT_CHROMIUM` | no | local script | no | no | — | — | explicit Chromium path if the bundled one is missing |
| `NEXT_PUBLIC_ENV_FILE` | no | local script | no | no | — | — | file `env:check` reads instead of `.env.local` |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | no | server | no | no | **not implemented** | **not implemented** | **not implemented** |

`UPSTASH_*` appears in `.env.example` as an optional rate-limit backend, but no
code reads it (`grep -r UPSTASH src scripts` returns nothing). Setting it today
changes nothing; either implement it or drop it from the example file.

### Two rules that matter more than the table

1. **`NEXT_PUBLIC_*` values are frozen into the build.** Next.js replaces
   `process.env.NEXT_PUBLIC_X` with the literal string during `next build`, so
   the value is baked into the client JS and the prerendered HTML. Editing the
   variable in the Vercel dashboard does **nothing** to an existing deployment:
   you must redeploy for it to take effect. This applies to
   `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL` and
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`. It is also why pointing Preview at a staging
   Supabase project takes a fresh Preview deployment, not just a variable edit.

2. **No secret is ever named `NEXT_PUBLIC_*`.** There is no
   `NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY`, no `NEXT_PUBLIC_PAYMOB_*` and no
   `NEXT_PUBLIC_ORDER_TOKEN_SECRET`, in `.env.example` or anywhere in `src/`.
   Three independent guards keep it that way:
   - `npm run env:check` fails if `SUPABASE_SERVICE_ROLE_KEY` is also defined
     under a `NEXT_PUBLIC_` name, and fails on misspelled key names such as
     `ORDER_TOKEN_SERCET`.
   - `npm run check:leaks` scans `.next/static` for the secret **names** and
     fails if any `"use client"` module reaches a `server-only` or
     service-role-touching module.
   - `src/lib/supabase/admin.ts` imports `server-only`, so a client component
     importing it fails the build instead of shipping.

### Preview environment: what must not be there

A Preview deployment is reachable by anyone with the URL and (by default) is not
protected. Treat its environment as **public**:

- Do **not** put the production `SUPABASE_SERVICE_ROLE_KEY` in Preview. That key
  bypasses RLS: a preview that leaks it hands over the live database.
- Do **not** put live Paymob keys in Preview. A live key plus the live callback
  URL can move real money from a test checkout.
- Do **not** reuse the production `ORDER_TOKEN_SECRET`; preview order links
  should never verify against production.

**Open decision (needs the owner):** create a second Supabase project for
Preview/staging and point `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` at it in the
Preview environment. Until that exists, the minimum acceptable compromise is to
leave the service-role key **unset** in Preview (admin/export/email features then
fail closed) and use only the anon key against production, which is what RLS
already allows anonymous visitors to do. This decision is recorded here, not
decided silently.

---

## 2. `vercel.json`

The file is deliberately three lines. Everything else the app needs already
lives in `next.config.ts` (security headers, the report-only CSP, the legacy
policy redirects, image `remotePatterns`) or is detected by the Next.js preset,
and duplicating it in two places is how the two copies drift apart.

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "regions": ["fra1"]
}
```

Line by line:

- `"$schema"` — gives the editor validation and autocomplete for `vercel.json`.
  It has no effect at deploy time.
- `"regions": ["fra1"]` — runs Vercel Functions in **Frankfurt (`fra1`,
  `eu-central-1`)** instead of the default `iad1` (Washington, D.C.). This is a
  latency decision, not a security one: pick the region closest to the Supabase
  project, and note that Supabase's region is chosen at project creation. If the
  database lives in another region, change this value to the matching code —
  `cdg1` (Paris), `dub1` (Dublin), `lhr1` (London), `arn1` (Stockholm) and the
  rest of the list in Vercel's region table. On Pro a single region is enough;
  **multiple regions are allowed on Pro and Enterprise** and the array can hold
  more than one, at the cost of running the function in each.

What is intentionally **not** in the file:

- `headers` / `redirects` — already returned by `next.config.ts`; `next.config`
  is the source of truth and its redirects are compiled into the build.
- `buildCommand` / `framework` / `outputDirectory` — the Next.js preset sets
  these correctly; overriding them is a way to break upgrades.
- `crons` — nothing in the repo needs a schedule: orders, email and Paymob
  state change in response to webhooks and user actions, not on a timer.
- `functions.maxDuration` — the only long-ish route is the Paymob webhook
  (`src/app/api/payments/paymob/webhook/route.ts`), which does a handful of
  Supabase round trips (idempotency insert, order lookup, RPC, updates) and
  sends the confirmation email without awaiting it. That is well inside the
  platform default; adding a larger `maxDuration` would only hide a slow query.
  Revisit this only if the webhook starts timing out in logs.

`Root Directory`, `Build Command` and `Node.js Version` are project settings,
set in the dashboard (see the checklist below), not in this file.

---

## 3. Continuous integration

`.github/workflows/ci.yml` runs on every push to `master` and on every pull
request, with `permissions: contents: read` and no repository secrets:

1. `npm ci` (with the npm cache)
2. `npm run typecheck` — `tsc --noEmit`
3. `npm run lint` — `eslint .`
4. `npm run test` — `vitest run`
5. `npm run build`
6. `npm run check:leaks` — scans the fresh `.next/static`

Node is pinned to **24** in three places that must agree: `engines.node` in
`package.json` (`24.x`), `.nvmrc` (`24`), and `node-version` in the workflow.
Next.js 16 requires Node.js **20.9 or newer**; Vercel offers 22.x, 24.x and 26.x
as majors only.

The build step receives **one** placeholder variable, `NEXT_PUBLIC_SITE_URL`.
The Supabase variables are deliberately left unset: `src/lib/data/catalog.ts`
and the other query modules fall back to the bundled catalogue when Supabase is
not configured (`getSupabase()` returns `null`, `getProducts()` returns
`visibleProducts(mockProducts)`), so `next build` succeeds without a database and
without network calls to a fake project. That fallback is what makes a
secretless CI possible; it also means CI proves the *fallback* path, not the
live database shape.

---

## 4. Before the first deploy

In this order:

1. **Create the Vercel project from the GitHub repo** (owner does this in the
   dashboard: *Add New → Project → Import Git Repository*). One project for the
   storefront; the admin project is a separate decision (see
   `docs/ADMIN_SURFACE.md`).
2. **Set environment variables for Production only** at first. Leave Preview
   and Development empty until there is a staging Supabase project, so a preview
   can never reach production data with an elevated key.
3. **Generate a fresh `ORDER_TOKEN_SECRET`**: `openssl rand -hex 32`. Never
   reuse the value from `.env.local`, and never paste it into a commit, an issue
   or a chat. With the variable missing or shorter than 32 characters, the order
   links module throws in production rather than signing with a fallback.
4. **Set `NEXT_PUBLIC_SITE_URL` to the real domain** (`https://alpha-eg.com`,
   no trailing slash). This value is baked into the build: set it before the
   first build, and redeploy after any change.
5. **Change the Paymob callback URL** in the Paymob dashboard to the public
   domain (`https://<domain>/api/payments/paymob/webhook`) and keep the account
   in test mode until a full test order has passed.
6. **Project settings**: Root Directory = repository root, Build Command = the
   detected `next build`, Node.js Version = 24.x. Add `fra1` awareness: the
   region comes from `vercel.json`, so nothing to click.
7. **Enable Deployment Protection for Preview** (Vercel Authentication, which is
   included on every plan) so preview URLs are not public. Standard Protection
   covers previews and leaves the production domain open, which is what a
   storefront wants.
8. **Check after deploy** with the list in the next section.

### The pre-deploy gate

```bash
npm run predeploy
```

`predeploy` runs two checks and stops on the first failure:

- `npm run env:check:host` — validates the variables **of the current host
  process** (`node scripts/env-check.mjs --host`), not `.env.local`. This is the
  difference that matters: on a deploy host the values arrive from the platform,
  so validating a stale local file would pass while production is broken. Every
  variable is reported as PRESENT/MISSING only — never a value. It fails when
  `ORDER_TOKEN_SECRET` is missing, shorter than 32 characters, or the old
  `dev-change-me` placeholder.
- `npm run check:leaks` — the client-bundle leak scan described above (needs a
  build to exist).

CI does not run `predeploy` and needs no secrets for it; the gate is for the
machine that publishes.

---

## 5. After deploy

Check, in the browser:

1. `/sitemap.xml` — 200, `application/xml`, absolute URLs on the real domain,
   no `/admin` entries.
2. `/robots.txt` — 200, points at the sitemap, and does not disallow the
   storefront.
3. `/en` and `/ar` — both render, RTL intact on `/ar`, no console errors.
4. `/en/admin` — on the storefront deployment this must be **404** (the surface
   guard); on the admin deployment it must redirect to the login instead. A
   storefront that serves the admin shell is a misconfigured `APP_SURFACE`.
5. Response headers — `Content-Security-Policy-Report-Only`,
   `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`,
   `Referrer-Policy` and `Permissions-Policy` are present and there is no
   `X-Powered-By`.
6. A test order end to end (cash on delivery first, then a Paymob test card), the
   invoice PDF route, and the confirmation email.
7. The Paymob webhook **in test mode**: send a test transaction, confirm the
   order moves to paid/confirmed exactly once (the idempotency key makes the
   second delivery a no-op), and that an invalid HMAC is rejected with 401.

---

## Sources

- Regions and region codes (incl. `fra1` = Frankfurt): <https://vercel.com/docs/regions>
- `regions` in `vercel.json`, multi-region on Pro/Enterprise:
  <https://vercel.com/docs/functions/configuring-functions/region> and
  <https://vercel.com/docs/project-configuration/vercel-json>
- Supported Node.js majors on Vercel (22.x / 24.x / 26.x, `engines.node`
  override): <https://vercel.com/docs/functions/runtimes/node-js/node-js-versions>
- Next.js 16 minimum Node.js (20.9):
  <https://nextjs.org/docs/app/getting-started/installation>
- Deployment Protection methods and scopes:
  <https://vercel.com/docs/deployment-protection> and
  <https://vercel.com/docs/deployment-protection/usage-and-pricing>
