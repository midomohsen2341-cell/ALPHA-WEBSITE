# Production rollout — inventory ledger

Production runbook for `feat/inventory-ledger`. Prepared 2026-11-25.
Everything in `docs/rollout/` is intended to be **run by hand in the Supabase SQL
Editor** (and the Vercel dashboard); nothing here was executed against
production, no SQL was run from the agent, and no source file was changed.

| | |
| --- | --- |
| Code branch | `feat/inventory-ledger` (base) + `feat/admin-mfa` (its descendant, adds the staff MFA gate). `origin/master` is `269cfbd`. Neither branch is pushed or merged — §1.6 |
| Migrations in scope | `20261120000001_inventory_core`, `20261120000002_inventory_opening_balance`, `20261121000003_reserve_guard`, `20261121000005_late_confirm`, `20261121000006_cron_release_expired`, `20261127000007_lock_commit_order_stock`, `20261127000008_lock_increment_download_count` |
| Migration out of scope | `20261121000004_shipping_rates_null_city` — applies only under shipping option A or B (`docs/SHIPPING_DECISION.md`) |
| Shipping decision | `docs/SHIPPING_DECISION.md` — 27 governorate rates, the 85 EGP fallback, and options A/B/C |
| Paymob verification | `docs/PAYMOB_TEST_PLAN.md` — test-mode setup, HMAC status, scenarios with read-only SQL |
| Staging dry run | `docs/rollout/STAGING_DRY_RUN_RESULTS.md` — fill in and return before touching production |
| Feature flag | `INVENTORY_LEDGER` — only the literal `1` enables it (`src/lib/inventory/flag.ts`) |
| Production stack | Vercel Pro + Next.js 16, Supabase Postgres (Free: **no PITR**) |

Legend: **READ-ONLY** = SELECTs only, safe to run on production.
**WRITES** = changes production data or objects; run only in the stated step.

---

## 1. Preconditions checklist

Confirm every row before touching production. A single FAIL is a no-go.

| # | Precondition | How to confirm | State at preparation time |
| --- | --- | --- | --- |
| 1.1 | Staging suite green on this branch | staging run log | ✅ `scripts/staging-e2e.mjs all` **127/127 PASS**, exit 0 (after deleting the generated `.next` cache) |
| 1.2 | Staging reconcile clean | `node scripts/inventory-reconcile.mjs` | ✅ PASS — `cache total: 38  ledger available total: 38` |
| 1.3 | Inventory unit/integration tests | `RUN_STAGING_CHECKS=1 npx vitest run src/lib/inventory` | ✅ 51 tests / 3 files, **0 failed, 0 skipped** |
| 1.4 | Full ledger scenario (Scenario L) on staging | staging harness, scenario L | ✅ **20/20 PASS**, exit 0 — wrong signature 401, valid webhook 200, duplicate event absorbed, failed payment released the hold |
| 1.5 | No leftover test holds on staging | `release` mode of the staging harness | ✅ `reserved = 0`, port 4890 free afterwards |
| 1.6 | Code merged to `main` and deployed from `main` | `git log --oneline origin/master..HEAD`, PR state in GitHub | ⛔ **NOT merged** — 21 commits ahead, branch not pushed. Merge the PR first; production must run a `main` build, not a branch preview |
| 1.7 | Flag defaults to off | `src/lib/inventory/flag.ts` returns true only for `'1'`; unset env ⇒ legacy path | ✅ in code. ⚠️ `INVENTORY_LEDGER` is **not** in `.env.example` nor in the `docs/DEPLOYMENT.md` variable table — add it in Vercel by hand (value `0` or unset for the first deploy) |
| 1.8 | Category-icon fallback fix included | `fix/category-icon-fallback` (`328016a`) — unknown category slugs no longer crash the storefront | ⚠️ branch exists locally, **not merged, not pushed**. Production `products` rows with slugs outside the 10 known keys will 500 on the product/category page without it. Merge it before/with this rollout |
| 1.9 | Paymob live test planned | §6: one real card payment at the minimum amount + refund, live keys, done by the owner | ⏳ planned, not run |
| 1.10 | Shipping decision recorded (`docs/SHIPPING_DECISION.md`) | `20261121000004_shipping_rates_null_city.sql` is **not** in the apply list (§4) unless option A or B was chosen; option C keeps it out deliberately. All three options are honest choices; leaving it undecided is not | ⚠️ Accepted consequence: governorate-level quotes keep falling back to **85 EGP** for every governorate (the rows still hold `city = ''`, and every reader asks for `city is null`). Fix the prices decision first, then ship 4 separately |
| 1.11 | Admin shipping form cannot re-introduce a blank city | `updateShippingRateAction` (`src/lib/admin/actions.ts`) updates only `rate`, `estimated_days_min`, `estimated_days_max`, `is_active` — it never writes `city` | ✅ verified in code. The form can neither create a governorate row nor write `''`; blank/duplicate rows can only come from SQL. Count them with check 16–17 of `00-verify-before-any.sql` |
| 1.12 | Backup taken and verified | §2 | ⏳ to run |
| 1.13 | Read-only preconditions all PASS | §3 (`00`, `09`) | ⏳ to run |
| 1.14 | Expired-hold sweep is scheduled | `supabase/migrations/20261121000006_cron_release_expired.sql` schedules `release_expired_reservations()` every 5 minutes with pg_cron (§4, step 5) | ✅ **Resolved by migration 6** — no manual RPC run is needed once the job exists; `vercel.json` still declares no `crons`, which no longer matters. Two conditions remain: pg_cron must be available on the plan, and the job must be re-created by hand in **every** environment (it lives in the database, not in `public`). Confirm with `10-verify-cron.sql` |
| 1.15 | Maintenance window agreed | Opening balance must run with checkout paused; migrations 1+2 are applied minutes apart | ⏳ |
| 1.16 | Rollback owner + backup location known | §7 | ⏳ |
| 1.17 | First production staff admin ready, TOTP enrolled right after deploy 1 | §6.0 | ⏳ to run |

---

## 2. Backup (Supabase Free has no PITR)

**WRITES.** File: `docs/rollout/01-backup.sql`. Run it with checkout paused; the
script's last statement compares live and copied row counts and every row must
say `MATCH`.

It backs up `products`, `categories`, `orders`, `order_items`,
`payment_events`, `coupon_redemptions`, `shipping_rates` and `settings` into the
`backup` schema with the date suffix `20261125`:

```sql
backup.bak_20261125_products
backup.bak_20261125_categories
backup.bak_20261125_orders
backup.bak_20261125_order_items
backup.bak_20261125_payment_events
backup.bak_20261125_coupon_redemptions
backup.bak_20261125_shipping_rates
backup.bak_20261125_settings
```

Why the `backup` schema and not `public`: PostgREST exposes `public`, and a new
table there gets Supabase's default grants, so an order copy in `public` would
be readable with the anon key. `backup` is not exposed, and the script also
revokes it from `public`/`anon`/`authenticated`. Do not move these tables.

Sequence:

1. **READ-ONLY** — size first (Free plan limit is 500 MB; the copies roughly
   duplicate these tables):
   `select pg_size_pretty(pg_database_size(current_database()));`
2. **WRITES** — run `01-backup.sql` (one transaction, plain `CREATE TABLE`, so a
   same-day re-run fails loudly instead of keeping a stale copy).
3. **READ-ONLY** — `02-verify-backup.sql` on any later day, and once more right
   before dropping.
4. **WRITES (after 14 days)** — `03-drop-backups.sql`. Irreversible; from then
   the only copy of the pre-rollout rows is gone.

If `sum(products.stock)` from `00-verify-before-any.sql` is ever needed for a
manual restore, it is recorded as check 14 there and again in check 8 of
`06-verify-after-migration-2.sql`.

---

## 3. Read-only production checks — BEFORE applying anything

**READ-ONLY.** Two files, both safe:

1. `docs/rollout/00-verify-before-any.sql` — one result set, one checklist row
   per check. Gates: 7 base tables present, **inventory objects absent**,
   `products.fulfillment_mode` absent, `set_updated_at` / `can_manage_content`
   present, the `orders`/`order_items` columns the RPCs read, `products.stock`
   and `order_items.quantity` are `integer`, `stock_movement_type` absent,
   0 products with `stock < 0` or null, 0 default warehouses.
   `INFO` rows to write down: product count, `sum(products.stock)`, DB size, and
   the shipping_rates blank-city / duplicate-governorate counts (the migration-4
   backlog, not a gate here).
2. `docs/rollout/09-grants-matrix.sql` — grants for `anon`, `authenticated`,
   `service_role` on the seven existing tables plus the inventory tables and all
   nine functions (147 rows). **Save this output before migration 1**: after
   migration 5 the only allowed differences are the new inventory objects, plus
   the two grant locks below, whose expected end state is:
   - `anon`: no privilege at all on `warehouses`, `stock_levels`,
     `stock_movements`; cannot execute any ledger function.
   - `authenticated`: `SELECT` only on the three tables (RLS limits rows to
     `can_manage_content()`), no `INSERT/UPDATE/DELETE`, cannot execute any
     ledger function.
   - `service_role`: full table access and `EXECUTE` on all seven ledger
     functions, plus `commit_order_stock`.
   - `anon` and `authenticated`: **no** `EXECUTE` on `commit_order_stock`
     either. It is `SECURITY DEFINER` and moves `products.stock`, so migration 7
     re-asserts the revoke rather than trusting `20260501000005` to have been
     pasted; `05` rows 23–24 and the `20` GRANTS row are the gate.
   - `anon` and `authenticated`: **no** `EXECUTE` on `increment_download_count`
     either (migration 8). `20260501000008_download_counters.sql` grants it to
     both explicitly, but the only caller is the service-role client in
     `src/lib/downloads/register.ts`; with the anon key anyone could inflate
     `downloads.download_count` for any active download. `05` rows 25–26 are the
     gate, and that `09` row reads `false / false / true` (or `n/a` if
     `20260501000008` was never applied — then there is nothing to lock).

The opening-balance precondition — *no non-opening rows in `stock_movements`* —
cannot be checked before migration 1 because the table does not exist yet. It is
the gate **between 1 and 2**: `docs/rollout/04-verify-before-opening-balance.sql`
(0 movements, 0 level rows, exactly one default warehouse `MAIN`, no order
created in the last 15 minutes).

Stop on any FAIL or STOP row. Do not "fix" a precondition with an edit to
`products.stock`; a wrong number is corrected later with an `adjustment`
movement and a reason.

---

## 4. Ordered migrations — apply by hand, one per SQL Editor run

Run them **in this order and skip 4**. Each migration is applied as its own
session, and each has exactly one verification file that returns a single
checklist (the SQL Editor only shows the last statement's result, so every
verification file is written as one statement).

| # | Migration file (repo) | Step | Verification (READ-ONLY) | Expected |
| --- | --- | --- | --- | --- |
| 1 | `supabase/migrations/20261120000001_inventory_core.sql` | **WRITES** — additive: warehouses + `MAIN`, enum, `stock_levels`, `stock_movements`, `products.fulfillment_mode`, 7 RPCs, RLS/grants | `docs/rollout/05-verify-after-migration-1.sql` | all PASS (26 checks; 23–26 need migrations 7 and 8 first); `stock_movements` still empty |
| 2 | `supabase/migrations/20261120000002_inventory_opening_balance.sql` | **WRITES** — in the maintenance window, immediately after 1, checkout paused. Gate first: `04-verify-before-opening-balance.sql`. The migration raises on any mismatch and rolls back | `docs/rollout/06-verify-after-migration-2.sql` | all PASS; cache == ledger per product and in total; `reserved = 0` |
| 3 | `supabase/migrations/20261121000003_reserve_guard.sql` | **WRITES** — `create or replace` of the four order wrappers only; no data | `docs/rollout/07-verify-after-migration-3.sql` | all PASS; `reservation_already_released` and `group by product_id` present in the installed bodies |
| — | ~~`20261121000004_shipping_rates_null_city.sql`~~ | **EXCLUDED** — pricing decision pending (§1.10). Do not apply | — | — |
| 4 (migration 5) | `supabase/migrations/20261121000005_late_confirm.sql` | **WRITES** — `create or replace` of `confirm_order_stock` only | `docs/rollout/08-verify-after-migration-5.sql` | all PASS; `late_confirm`, `v_late`, `insufficient_stock`, `stock_levels` present |
| 5 (migration 6) | `supabase/migrations/20261121000006_cron_release_expired.sql` | **WRITES** — `create extension if not exists pg_cron`, unschedules any old job of the same name, then `cron.schedule('release-expired-reservations', '*/5 * * * *', …)`. No table, no column, no function, no data | `docs/rollout/10-verify-cron.sql` (`10`) | all PASS; job exists and is active, schedule `*/5 * * * *`, command calls `release_expired_reservations`, 0 failed runs in the last hour |
| 6 (migration 7) | `supabase/migrations/20261127000007_lock_commit_order_stock.sql` | **WRITES (grants only)** — four statements on `commit_order_stock(uuid)`: revoke from `public`, `anon`, `authenticated`; grant `service_role`. No body, table, column or row. Apply it **before** `05`, which asserts the result | `05` rows 23–24, then `09` (`commit_order_stock` row) and the `20` GRANTS row | rows 23–24 PASS; `09` reads `false / false / true`; `20` GRANTS row PASS. Rollback: `docs/rollback/20261127000007_lock_commit_order_stock.down.sql` — ⛔ never on production |
| 7 (migration 8) | `supabase/migrations/20261127000008_lock_increment_download_count.sql` | **WRITES (grants only)** — one `do` block: the same four grants on `increment_download_count(uuid)`, skipped with a notice when the function is absent (`20260501000008` is a proposal, not a given). No body, table, column or row. Apply it **before** `05` | `05` rows 25–26, then the `increment_download_count` row of `09` | rows 25–26 PASS; `09` reads `false / false / true` (or `n/a` where the function does not exist). Rollback: `docs/rollback/20261127000008_lock_increment_download_count.down.sql` — ⛔ never on production |

Notes that matter while applying:

- The SQL Editor does not wrap a file in a transaction for you. Migration 4
  (`shipping_rates`) has an explicit `begin;`/`commit;`; migrations 1, 2, 3 and 5
  are a single statement each (`do $$ … $$` or a series of `create or replace`)
  and are atomic per statement; migration 6 is three statements (`create
  extension`, a `do` block that unschedules the old job, then `cron.schedule`),
  and the SQL Editor shows only the last one — run `10` afterwards to confirm all
  three landed. Migration 7 is four independent grant statements: if one is
  rejected (for example the function is absent), the other three may already be
  in effect, so re-run `05` rows 23–26 and `09` to read the real state. Migration
  8 is one guarded `do` block, so it either applies or reports that the function
  is absent. Migration 1 is several statements: if one fails,
  re-running the file is safe (`if not exists` / `create or replace` / idempotent
  seed), and `05` tells you where it stopped.
- Between migration 1 and migration 2 the app must stay on the legacy path
  (`INVENTORY_LEDGER` unset). Migration 1 does not touch `commit_order_stock`.
- Migration 2 inserts one `opening_balance` movement per product with
  `stock > 0`. Products at 0 get a level row of 0 and no movement — that is
  expected and `06` check 1 accounts for it.
- Migration 6 is the only step that is **per database, not per repository**:
  the job is a row in that database's `cron` schema. A Supabase restore, a new
  branch database or the staging project starts without it, so run the file
  again there. Re-running it is safe — it unschedules the old job first, so the
  schedule is replaced rather than duplicated.
- Migration 6 is also the only step that can fail for a **plan** reason:
  `create extension if not exists pg_cron` must be permitted on the project. If
  it is refused, stop and keep `INVENTORY_LEDGER=0` — without the sweep,
  abandoned online holds never free themselves.
- Do **not** run `docs/rollback/*.down.sql` as part of the apply. They are for
  §7 only, and two of them refuse to run once real movements exist.

---

## 5. Production reconcile

**READ-ONLY.** `docs/rollout/20-reconcile-prod.sql`.

`scripts/inventory-reconcile.mjs` reads `.env.staging.local` only and is
staging-only by design, so the production equivalent is SQL. It mirrors the
script exactly: `expected cache = greatest(0, floor(sum(on_hand - reserved)))`,
missing level row ⇒ expected 0, and it prints only the drifted products plus a
`TOTAL` row (`PASS`/`FAIL`).

Run it three times: right after migration 2, right after the first deploy with
the flag off, and again after the first real order with the flag on. Expected:
no `DRIFT` rows, `cache total == ledger available total`, `TOTAL … PASS`.
A one-unit difference for one product between reserve and confirm is normal;
run it when the shop is quiet.

Repair path if it ever drifts: an `adjustment` movement with a reason from
`/admin/inventory` — never `update products.stock`.

---

## 6. Deploy sequence

Two deploys, one flag change between them. `INVENTORY_LEDGER` is read at runtime
by server code, and Vercel applies env changes only on a new deployment — so the
flag change is followed by a mandatory redeploy.

§6.0 comes before both: once the new code is live there is no usable `/admin`
until a staff account has enrolled a second factor.

### 6.0 First staff admin + TOTP — before anything else is enabled

The MFA gate changes the backoffice's availability, not just its security. Every
`/admin` route is behind `getStaffAccess()` (`src/lib/auth/staff-check.ts`): the
gate requires `aal2`, so a password-only session is redirected to
`/admin/mfa/enroll` (no verified factor yet) or `/admin/mfa/verify` (factor
enrolled, session not stepped up) and **reaches no other admin route** — there is
no page, action or export that bypasses it. The storefront is unaffected.

Consequence: a production database with no staff row, or a staff row with no
enrolled factor, has **no usable backoffice**, and the deploy cannot be verified
from inside it. Prepare the account, then enroll immediately.

Order relative to everything else:

1. **Before deploy 1 — prepare the account (data, not deploy).** In Supabase Auth,
   create the person's account (or confirm they exist) and set
   `profiles.role = 'admin'`. The repository's `scripts/admin-bootstrap.mjs`
   (`npm run admin:promote`) does the role part; it is a local CLI, not a route,
   so it does not need the app to be deployed. Confirm `profiles` has no email
   column — the identity lives in `auth.users`, the role in `profiles`.
2. **Deploy 1** (§6.1) — code only, `INVENTORY_LEDGER` unset or `0`.
3. **Immediately after deploy 1 — enroll.** Sign in as that admin. The gate sends
   you to `/admin/mfa/enroll`; scan the QR with an authenticator app, enter the
   code, and confirm you land on `/admin`. This is the first moment the
   backoffice works in production. Do it before inviting anyone else and before
   any further flag change.
4. **Add the second admin the same way, the same day.** Create/promote their own
   account (never share one), have them sign in and enroll **their own**
   authenticator. Two enrolled admins is the minimum: one lost phone must never
   be the difference between a working backoffice and none.
5. **Only then continue** with the rest of this runbook (deploy 2, flag on, any
   further enablement).

If step 3 fails — the code is not rejecting, the QR does not render, the code is
not accepted — do **not** relax the gate and do not add a bypass: roll back the
deploy (§7, first method) and fix it on staging. The storefront keeps working
while `/admin` is unreachable.

Break-glass for a lost authenticator (factor removal from the dashboard, or SQL
if the dashboard is unavailable, and why no code path may skip the second
factor): `docs/ADMIN_SURFACE.md` §8, "Break-glass: a staff member loses their
authenticator". Read it before the rollout, not during one.

### 6.1 Deploy 1 — code only, ledger OFF

1. Merge the PRs (§1.6, §1.8), deploy `main` to production with
   `INVENTORY_LEDGER` **unset or `0`**.
2. Confirm the new code is live and the flag is off: place a test order and check
   that `stock_movements` gains **no rows** (the legacy `commit_order_stock`
   still decrements `products.stock` and sets `orders.stock_committed`).
3. Smoke the surfaces: `/`, a product page, add-to-cart, checkout page,
   `/admin/inventory`, `/admin/products`, order confirmation page. Expected: no
   behaviour change at all versus today.

### 6.2 Deploy 2 — flag ON

1. Vercel → Project → Settings → Environment Variables → Production:
   `INVENTORY_LEDGER=1`. **Redeploy.** (Do not paste the value in chat or in a
   file that is committed; it is not a secret, but it must live in Vercel.)
2. Smoke test A — **one real COD order, 1 unit** of a product with stock ≥ 2,
   then cancel it.
   Expected in `stock_movements` for that order (3 rows, this order only):
   | type | quantity | reason |
   | --- | --- | --- |
   | `reserve` | 1 | `Order reservation` |
   | `release` | 1 | `Reservation released on confirmation` |
   | `sale` | 1 | `Order confirmed` |

   Expected in `stock_levels`: `reserved` ends at 0, `on_hand` down by 1,
   `products.stock` down by 1 (one decrement, not two), `orders.stock_committed
   = true`, status `confirmed`, `order_status_history` has `COD order placed`.
   Then cancel it from `/admin/orders` **with a reason in the note field**:
   COD is committed at placement, so the cancel is now a return, not a release.
   Expected: a **fourth** row `sale_return` of 1 with your note as the reason,
   status `cancelled`, `on_hand` and `products.stock` back to the pre-order
   value, `reserved` still 0, and the form reports *"Order cancelled and the
   stock was returned"*. The note is mandatory here — an empty note is refused
   with *"A reason is required for this change"* and nothing is written.
   Repeat the save: the unique `(type, ref_id, product_id)` index absorbs it, so
   it is a no-op and a second `sale_return` must not appear.
   Negative case, same session: mark another order `shipped`, then cancel it.
   Expected: status changes, **no** movement, and the amber warning *"Stock was
   NOT returned…"*. Units of a shipped/delivered order come back only through
   **Refund** with a reason, after inspection.
3. Smoke test B — **one real Paymob payment** (live keys, minimum amount) plus a
   refund.
   Expected: `reserve` at checkout, then `release` + `sale` on the success
   webhook, `payment_status = 'paid'`, `stock_committed = true`, order
   `confirmed`, `payment_events` has one row for the transaction. A duplicate
   webhook adds nothing (unique `(provider, event_key)` and the idempotent
   movement index).
   Then refund from `/admin/orders` **with a reason**: expected one
   `sale_return` row of the same quantity, `on_hand` and `products.stock` back to
   the pre-order value. A refund without a reason is refused.
   If the refund is processed only at Paymob and not in the admin, **no stock
   movement is written** — the return is manual by design. The callback now
   stores `transaction:<tx>:refunded` and flags the order
   `manual_review:paymob_refund`, it does not confirm anything. Record which one
   you did.
   Negative check, same order: re-deliver a signed callback with an altered
   `amount_cents` (and, separately, `currency`). Expected: no confirm, no stock
   movement, `payment_status` unchanged, `notes='manual_review:amount_mismatch …'`
   or `manual_review:currency_mismatch …`, HTTP 200.
4. Smoke test C — **abandoned online payment**: start a card checkout, do not
   pay. Expected `reserve` only, `reserved` +1, `products.stock` −1. Run
   wait for the pg_cron job from §4 step 5 — it runs every 5 minutes, so the
   hold is gone 30–35 minutes after checkout **with no manual call**: one
   `release`, `reserved` back to 0, stock back. Do not run the RPC by hand for
   this test; that is the thing being tested. COD orders are excluded on purpose
   and must still be untouched.
   If nothing happened 10 minutes after the hold should have expired, run
   `10-verify-cron.sql` (job active? failed runs? last run time?), fix the job,
   and only then use `select * from public.release_expired_reservations(50);`
   as a one-off fallback.
   Staging evidence for the function itself is Scenario J of
   `scripts/staging-e2e.mjs`: a card hold backdated to 31 minutes is released by
   the sweep, the COD order created in the same run is not. That scenario still
   **invokes the RPC by hand** — the unattended cron run is what the staging dry
   run (§9) proves.
5. After each smoke: run `20-reconcile-prod.sql` and `30-monitor-24h.sql`.

### 6.3 What "wrong" looks like

- Two `sale` rows for one order, or `stock` down by 2 for a 1-unit order.
- A `release` row for a COD order at confirmation time only (no sale) — means
  `confirm_order_stock` did not run, order stuck `pending`.
- `reserved` never returning to 0 for an abandoned card order after the sweep.
- `payment_status = 'paid'` with `notes like 'stock_commit_failed:%'` — paid but
  unsellable, needs manual review (§8).

---

## 7. Rollback

Fastest and always first: **flag off + redeploy**.

1. Vercel → `INVENTORY_LEDGER=0` → **Redeploy**. The app is back on the legacy
   `commit_order_stock` path within one deployment. The migrations stay in place;
   they are additive and harmless. Verify with a test order: no new
   `stock_movements` rows. Optional and independent: unschedule the cron job
   (row 0 below) if the sweep itself needs to stop; leaving it scheduled while
   the flag is off only writes `release` movements the legacy code ignores.
2. Only if the data/functions themselves must go, run the down files in this
   order (each is the reverse of its migration), all **WRITES** and all
   destructive to the audit trail:

   | Order | File | What it does | What is lost / when it refuses |
   | --- | --- | --- | --- |
   | 0 | `docs/rollback/20261121000006_cron_release_expired.down.sql` | unschedules the `release-expired-reservations` cron job; nothing else | The automatic sweep. Expired online holds stay reserved until someone runs the RPC by hand. No data lost |
   | 1 | `docs/rollback/20261121000005_late_confirm.down.sql` | restores `confirm_order_stock` from migration 3 | Late-confirm behaviour. A payment arriving after its hold was released raises `insufficient_reserved` again instead of selling free stock. No data lost |
   | 2 | `docs/rollback/20261121000003_reserve_guard.down.sql` | restores the four wrappers from migration 1 | The released-reservation guard and per-product aggregation. The silent-`ok` bug and the "second line of the same product is not held" bug come back. No data lost, but new orders can be wrong |
   | 3 | `docs/rollback/20261120000002_inventory_opening_balance.down.sql` | deletes every `opening_balance` movement and zeroes `stock_levels` | The baseline of the ledger. **Refuses** if any non-opening movement exists. `products.stock` is untouched |
   | 4 | `docs/rollback/20261120000001_inventory_core.down.sql` | drops the 7 RPCs, the append-only trigger, `stock_movements`, `stock_levels`, `warehouses`, `products.fulfillment_mode` and the enum | **All ledger history.** Refuses if any non-opening movement exists. Only valid before the ledger is the source of truth |

   Steps 3 and 4 are mutually blocking with real data: once a single `sale` or
   `reserve` exists, `02`'s down refuses (opening balances cannot be deleted
   without breaking the totals) and `01`'s down refuses (the tables cannot be
   dropped). At that point the honest options are: flag off and keep the
   ledger as a read-only record, or restore the §2 backup into a new database.
3. Never "repair" a rollback by editing `products.stock` or deleting rows from
   `stock_movements`. The append-only trigger blocks the latter anyway.

---

## 8. Go / no-go and first-24h monitoring

### 8.1 Go / no-go

| Gate | Pass condition | No-go action |
| --- | --- | --- |
| Staging evidence | 127/127 harness, reconcile PASS, 51/51 tests, Scenario L 20/20, `reserved = 0` | fix and re-run staging |
| Merge state | PR merged to `main`; deploy built from `main` | merge first; no branch builds in production |
| Category fallback | `fix/category-icon-fallback` merged (unknown slugs cannot 500 the storefront) | merge before the rollout |
| Flag default | `INVENTORY_LEDGER` unset/`0` on the first deploy; set to `1` only in deploy 2 | fix Vercel config |
| Backup | `01` ran, all counts `MATCH`, `02` readable | take the backup again |
| Preconditions | `00` all PASS, `04` all PASS, `09` saved | stop; investigate the FAIL |
| Migrations | `05`, `06`, `07`, `08` all PASS | stop at the failing migration; do not continue to deploy |
| COD cancel | cancelling a confirmed, unshipped COD order with a reason writes one `sale_return`, restores `on_hand`/cache to the pre-order value, and a second save adds nothing; a shipped order shows the "stock NOT returned" warning and moves nothing | keep the flag at 0; tell the team that cancelling now needs a reason and what it does |
| Reconcile | `20` `TOTAL … PASS` | stop; no deploy |
| Staff admin + TOTP | §6.0 done: one admin enrolled and inside `/admin`, a second admin enrolled the same day, break-glass path read | no backoffice in production; do not enable the flag or onboard staff until it passes |
| Staging dry run | `docs/rollout/STAGING_DRY_RUN_RESULTS.md` filled in, `00` and `04` failing as designed, all others PASS | re-run on staging before production |
| Paymob test-mode callback | `docs/PAYMOB_TEST_PLAN.md` §6 scenarios 1, 2, 3 and 6–10 recorded on staging: signed callback accepted, bad HMAC 401, duplicate absorbed, late payment sold, and an amount mismatch, a currency mismatch, a void and a pending success each **not** confirmed but flagged `manual_review:` | keep the flag at 0; do not go live on Paymob |
| Paymob refund callback | scenario 5: a refund at Paymob only leaves `payment_status` and stock untouched and writes `notes='manual_review:paymob_refund …'`; the return is then done in `/admin/orders` with a reason | keep the flag at 0 |
| Paymob live test | one real payment + refund observed with the expected movements | keep the flag at 0 |
| Shipping decision | an option (A, B or C) recorded in `docs/SHIPPING_DECISION.md`; migration 4 applied only under A/B, never under C | decide before the window; never apply 4 unannounced |
| Cron sweep | `10-verify-cron.sql` returns PASS for existence, `active`, schedule and 0 failed runs | apply migration 6; keep the flag at 0 until the job exists |
| Rollback | owner named, backup path known, §7 read | no-go |

### 8.2 Monitoring (all READ-ONLY)

- `docs/rollout/30-monitor-24h.sql` — metrics with thresholds, run every ~4h on
  day one: drift products (0), cache vs ledger totals (equal), per-warehouse
  `on_hand / reserved` (`reserved <= on_hand`), online holds older than 30 min
  (0), paid-but-not-committed (0), `manual_review` orders (0), late confirmations
  (0), duplicate reserves per order/product (0), movements by type, oldest live
  hold age (< 30 min).
- `docs/rollout/10-verify-cron.sql` — the sweep itself: job exists, is active,
  schedule, command text, and failed runs in the last hour. Run it once right
  after migration 6, again ten minutes later (to see runs accumulating), and
  whenever `30` row 11 looks wrong.
- `docs/rollout/31-monitor-orders.sql` — the order-level detail for anything the
  metrics flag, with `reserve`/`release`/`sale`/`sale_return` counts per order.
  `30` row 11 (added with migration 6) is the 24h cron summary: active job and
  failed-run count, so the two files agree.
- `docs/rollout/20-reconcile-prod.sql` — the cache-vs-ledger reconcile, at the
  start and end of the window.

Escalation: any `manual_review` or `stock_confirmed_late` order means money
arrived without a hold. A `manual_review:` note can also mean a Paymob callback
was **refused**: `paymob_refund`, `paymob_void`, `paymob_capture`,
`paymob_authorization`, `paymob_pending`, `amount_mismatch`,
`currency_mismatch` or `ambiguous_order_ref`. Those orders are not paid and not
shipped until a human compares the callback with the order. The sale is already honoured (or deliberately refused
with `insufficient_stock` and **no** movement); decide manually whether to
source the units, refund, or add a `purchase_receipt`/`adjustment`. Any drift in
`20` is fixed with an `adjustment` + reason, never with an edit.

---

## 9. Staging dry run — rehearse the scripts before production

None of the SQL in `docs/rollout/` has been executed against a real database by
the author of this package; the files are structurally checked only (balanced
quotes/parentheses, one statement per verification file). Run every script on the **staging** project first, one SQL Editor run each, in this order.
Record each run in `docs/rollout/STAGING_DRY_RUN_RESULTS.md` (it lists the
expected result per file) and return the sheet before touching production. Staging
already has migrations 1–3 and 5 applied, which is exactly why `00` and `04` must
fail there — those two files describe a database *before* the ledger exists.

| # | Script | Expected on staging |
| --- | --- | --- |
| 1 | `01-backup.sql` | **WRITES** — creates the `backup.bak_<date>_*` copies, then prints per-table `MATCH` counts and the cache-vs-ledger drift counts. Staging is small, so it is fast; if the `backup` schema already has tables from an earlier run, `create table … as select` fails — drop or re-date them intentionally |
| 2 | `02-verify-backup.sql` | every count `MATCH`, every comparison `PASS` |
| 3 | `00-verify-before-any.sql` | **EXPECTED TO FAIL** — `warehouses`, `stock_levels`, `stock_movements` and the ledger functions already exist on staging, so the "object absent" rows fail. Only the grant rows and the shipping-rate `INFO` rows mean anything here |
| 4 | `04-verify-before-opening-balance.sql` | **EXPECTED TO FAIL** — the opening balance was already applied, so the "no ledger movements yet" precondition is false. Read it once to see the shape of the output; do not act on it |
| 5 | `supabase/migrations/20261121000006_cron_release_expired.sql` | **WRITES — do not run it on staging.** The staging cron job was scheduled **by hand** in the SQL Editor, not by applying this file, so the file has never run there and re-applying it would only unschedule and recreate a job that is already working. The file is what *production* must run (once); staging is where its effect is *verified*, by `10` |
| 6 | `05`, `06`, `07`, `08` | all PASS — they check the installed state, not a transition. `06` passes because staging's cache already equals its ledger. One exception: `05` row 22 asserts an *empty* `stock_movements` (true only between migrations 1 and 2), so it reads FAIL on staging by design — the other 21 rows are the result |
| 7 | `10-verify-cron.sql` | **Outcome C is the expected result on staging** (the job is already live, hand-scheduled): rows 1–4 PASS and row 7 is `0`, `INFO` on the rest; re-run after 10 minutes to see run counts accumulate |
| 8 | `09-grants-matrix.sql` | same rows as the snapshot you saved before step 1, except the ledger objects |
| 9 | `20-reconcile-prod.sql` | `TOTAL … PASS`, no `DRIFT` rows (staging last read 38 / 38) |
| 10 | `30-monitor-24h.sql` | every threshold row within range; row 11 shows the cron job active with 0 failed runs |
| 11 | `03-drop-backups.sql` | **WRITES** — last, and only if the staging backup is not worth keeping |

Then prove the sweep on staging without touching the SQL Editor: place one
`paymob_card` order and one COD order, set the card order's `created_at` back 31
minutes, and **wait** — do not call the RPC. Within 5 minutes the card hold must
be released (one `release` row, `reserved` back to 0) and the COD order must be
untouched. `scripts/staging-e2e.mjs j-setup` / `j-verify` does the same check but
calls the RPC itself, so it does not prove the schedule.

---

## 10. Assumptions I could not verify from the repository

1. **Merge / PR state.** No GitHub write access from here: `feat/inventory-ledger`
   is ahead of `origin/master` (`f6a2f76`), and neither it nor
   `fix/category-icon-fallback` (`328016a`) is pushed or merged. §1.6 and §1.8
   are therefore blockers, not confirmations. Note also that the repository's
   default branch is `main`, which shares no history with `master` — see the
   branch/CI note in the package's handover report before opening a PR.
2. **Production data.** No access to the production database: every expected
   value above is either an invariant (`0`, `1`, `false`) or an `INFO` baseline
   to record from `00`/`09`. Real product counts, stock totals and grant rows are
   unknown until those two run.
3. **Production grants.** The matrix assumes Supabase's default privileges
   (`anon`/`authenticated` get table privileges, RLS restricts rows). `09` is the
   measurement; compare before/after rather than trusting this assumption.
4. **Paymob live behaviour.** The refund path is a Paymob-side operation; the app
   writes `sale_return` only through `return_order_stock` (admin refund with a
   reason). Whether the owner's live account refunds via dashboard or API was not
   verified.
5. **Scheduler.** Migration 6 replaces the old "no scheduler" blocker, but three
   things about it are unverified from here: whether pg_cron is available on the
   project's Supabase plan; whether the scheduled connection is allowed on that
   project (Supabase runs pg_cron in the `postgres` database, which is the one
   these tables live in); and whether the *unattended* run works — that is only
   proven by waiting on staging (§9), never by calling the RPC by hand. The job
   is database state, so it does not travel with a restore or a new environment.
6. **`INVENTORY_LEDGER` documentation.** Added to `.env.example` and to the
   `docs/DEPLOYMENT.md` table by this package. The value itself is still set in
   Vercel by hand (§6.2) — no environment has been changed from here.
7. **Shipping pricing.** The 85 EGP fallback is what
   `src/lib/commerce/actions.ts` `getShippingQuote` does when no
   `city is null` row matches; the intended governorate prices were not verified
   against production data.
8. **Timing.** The backup suffix is `20261125`. If the rollout happens on another
   day, change the suffix in `01`, `02` and `03` (and every `bak_20261125_*`
   reference) before running anything.
9. **Paymob HMAC and callback handling.** The 20-field order, the SHA-512 hex
   digest and the boolean/nesting handling in `src/lib/payments/paymob.ts` were
   checked against Paymob's published worked example and reproduce its
   concatenated string byte for byte; `paymob.test.ts` now pins that string
   (`docs/PAYMOB_TEST_PLAN.md` §2). Amount/currency mismatch, refund, void,
   capture, pending, ambiguous order references, duplicate delivery and late
   confirmation are covered by `src/lib/payments/paymob-webhook.test.ts` against
   an in-memory port. What is **not** verified: a real delivery with a real
   secret, whether the owner's account sends a callback for refunds, and the
   partial-refund case (a second partial refund re-delivers the same parent
   transaction, so it collapses into the one `refunded` review row).
10. **Shipping prices after migration 4.** The seeded rates become live the moment
    the migration commits. Whether they cover real courier costs is unknown from
    the repository; `docs/SHIPPING_DECISION.md` §2 and §7 cover that, including the
    read-only query that shows what production currently quotes.
