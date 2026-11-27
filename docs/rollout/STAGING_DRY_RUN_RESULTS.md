# Staging dry run — run sheet

Follow this **top to bottom, in the Supabase SQL Editor of the STAGING project**,
one script per run. Fill the **PASS/FAIL** and **Notes** columns as you go, then
paste the finished sheet back for review.

Nothing here is run by an agent: no script in this file has been executed against
any database at the time of writing, and none of the expected values below come
from a live read except where marked "last read".

> ⛔ **Never re-run `20261120000001_inventory_core.sql` on any environment that
> already has migrations 3 and 5** (staging and production both qualify). It will
> not error — `create table if not exists`, `drop trigger if exists` and
> `on conflict do nothing` make it survivable — but it ends with `create or
> replace function` for `reserve_order_stock`, `confirm_order_stock`,
> `release_order_stock` and `return_order_stock`. That silently puts the original
> bodies back: the `reservation_already_released` guard, the per-product
> aggregation and the late-payment decision all disappear, with no error and no
> trace. Recovery is `20261121000003` then `20261121000005`, then `07` and `08`
> again. Verification scripts failing is never a reason to re-run a migration.

## How to run one script

1. Open the staging project → SQL Editor → New query.
2. Paste the **whole** file, comments included, and press Run once.
3. The editor only shows the result of the **last** statement — every file in
   `docs/rollout/` is a single statement on purpose, so one run = one complete
   checklist. Nothing is split across runs.
4. Capture the grid: "Download CSV" and name it `<script>-staging.csv`. The
   `09` output is a baseline file you will diff later; keep it.
5. Record every row whose `status` column is not `PASS`/`INFO` in the Notes
   column below, verbatim (`check_name` + `actual`).
6. Stop at the first **unexpected** FAIL. An EXPECTED FAIL is a row this sheet
   predicts; an unexpected FAIL means the staging database does not match its
   migrations and nothing after it can be trusted.

The SQL Editor runs as the project owner (`postgres`), not as `anon` or
`authenticated`. That is why the `has_table_privilege` / `has_function_privilege`
rows in `05`, `07`, `08` and `09` measure the real grants rather than what your
RLS role happens to see.

## Staging state this sheet assumes

Taken from `docs/rollout/STAGING_DRY_RUN_RESULTS.md` (earlier version),
`docs/PRODUCTION_ROLLOUT.md` §9 and the migration headers, on 2026-11-27:

| Migration | File | State on staging | Consequence for this sheet |
| --- | --- | --- | --- |
| 1 | `20261120000001_inventory_core.sql` | applied | `00` rows 2, 3, 10 FAIL by design |
| 2 | `20261120000002_inventory_opening_balance.sql` | applied | `04` rows 3, 4 STOP by design; `05` row 22 FAIL by design; `06` rows 1, 3, 7 FAIL by design (products created after it ran) |
| 3 | `20261121000003_reserve_guard.sql` | applied | `07` rows 1–9 PASS |
| 4 | `20261121000004_shipping_rates_null_city.sql` | **not required** | out of scope; pricing decision pending. Only `00` rows 16–18 read it, and only as INFO |
| 5 | `20261121000005_late_confirm.sql` | applied | `08` rows 1–6 PASS |
| 6 | `20261121000006_cron_release_expired.sql` | **job live, file never applied** | the `release-expired-reservations` job was scheduled **by hand** in the SQL Editor, not by running the migration file. That is why staging has the job without the file in its applied list, and why this sheet does not ask you to apply it. Script `10` should therefore land on **Outcome C** — see below |
| 7 | `20261127000007_lock_commit_order_stock.sql` | **not applied** (new) | grant-only: revokes EXECUTE on the legacy `commit_order_stock(uuid)` from `public`, `anon` and `authenticated`, grants `service_role`. Staging's `09` reading of `true / true / true` is the finding it closes. **Apply it before script `05`** — rows 23–24 of `05` and the `GRANTS` row of `20` assert it, and `09` then reads `false / false / true` |
| 8 | `20261127000008_lock_increment_download_count.sql` | **not applied** (new) | grant-only, guarded: same lock for the optional download-counter RPC `increment_download_count(uuid)` (only `src/lib/downloads/register.ts` calls it, with the service-role client). A database without `20260501000008_download_counters.sql` gets a notice instead of an error. **Apply together with migration 7, before `05`** — rows 25–26 of `05` assert it, and the `09` row must read `false / false / true` |

Cache total equals ledger available total on staging; last read **38 / 38**
(`06` rows 8–9 and `20`'s TOTAL). That 38 is a baseline, not an assertion: if
staging has moved since, the two sides must still be **equal to each other**, and
the sheet is still PASS.

## Run order and expected results

| # | Script | R/W | What it does | Expected on staging | PASS/FAIL | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `00-verify-before-any.sql` | READ | Pre-migration preconditions: 7 base tables, ledger objects *absent*, `products.fulfillment_mode` absent, column types, negative/NULL stock, plus INFO baselines (product count, `sum(stock)`, DB size, shipping-rate Oddities) | **EXPECTED FAIL** — rows **2, 3, 10** FAIL (warehouses/stock_levels/stock_movements, `fulfillment_mode` and the enum all already exist). Rows 1, 4–9, 11, 12 PASS. Rows 13–18 INFO | | |
| 2 | `01-backup.sql` | **WRITES** | Copies 8 public tables (`products`, `categories`, `orders`, `order_items`, `payment_events`, `coupon_redemptions`, `shipping_rates`, `settings`) into `backup.bak_20261125_*`, revokes access, then prints original vs copy row counts | 8 rows, every one `MATCH`. Fails loudly (and rolls back) if `backup.bak_20261125_*` already exists from an earlier run — that is the script working as designed, not a bug | | |
| 3 | `02-verify-backup.sql` | READ | Re-reads the same 8 counts next to the backup counts | 8 rows, `rows_now = rows_backup` for each. This file prints **no** status column: PASS is that decision, made by eye. Small drift on live tables is expected and is *not* a failure (its header says so); what matters is that all 8 backup tables exist | | |
| 4 | `04-verify-before-opening-balance.sql` | READ | Gate between migration 1 and 2: one default warehouse, empty ledger, checkout paused | **EXPECTED FAIL** — rows **3 and 4** say `STOP` (note: this file says `STOP`, not `FAIL`) because the opening balance already ran. Rows 1, 2, 7 PASS; 5, 6, 8 INFO. Read the shape, do not act on it | | |
| 5 | `05-verify-after-migration-1.sql` | READ | Post-migration-1 object checks: 3 tables, MAIN default warehouse, 8 enum labels, `fulfillment_mode`, check constraint, idempotent index, append-only trigger, RLS, 3 staff SELECT policies, grants, 7 ledger functions, no anon/authenticated EXECUTE, plus the `commit_order_stock` lock (rows 23–24) and the `increment_download_count` lock (rows 25–26) | Rows **1–21 PASS**; **row 22 FAIL by design** — it asserts `stock_movements` is empty (the moment right after migration 1), and staging already holds opening-balance rows; **rows 23–26 PASS once migrations 7 and 8 are applied**. Before them they FAIL, which is the leak, not a scripting error — apply `20261127000007_lock_commit_order_stock.sql` and `20261127000008_lock_increment_download_count.sql`, then re-run. Rows 25–26 read `false` on a database without `20260501000008` (anon cannot execute a function that does not exist). Read row 22 as INFO and treat the rest as the real result | | |
| 6 | `06-verify-after-migration-2.sql` | READ | Opening-balance integrity: one opening movement per stocked product, one level row per product, `reserved = 0`, cache = `floor(on_hand - reserved)` per product, totals agree | **Rows 1, 3 and 7 FAIL by design** on staging; rows 2, 4, 5 PASS; 8–9 INFO showing cache total = ledger total (38 / 38 last read). Rows 1, 3 and 7 all look for a `type = 'opening_balance'` movement, and staging products were created **after** migration 2 ran: they carry `stock > 0` but got no opening movement, so the two counts differ and the sums disagree. Rows 2 and 5 still PASS because those products were created through the app, so their level rows and movements exist — just not as `opening_balance`. **On production rows 1, 3 and 7 are the real test of migration 2** and must all PASS there, because the window runs with the catalog frozen and every stocked product receives its opening balance exactly once. Row 4 fails if any `reserved <> 0` is left over from the harness — release the holds (`scripts/staging-e2e.mjs release`) and re-run before judging | | |
| 7 | `07-verify-after-migration-3.sql` | READ | Proves the two guard fixes are inside the *installed* function bodies, not just in git: `reservation_already_released`, `already_committed`, `group by product_id` in all four wrappers, `created_by` column, grants | Rows **1–9 PASS**, row 10 INFO (`stock_movements` row count). Any FAIL here means the deployed functions are older than migration 3 | | |
| 8 | `08-verify-after-migration-5.sql` | READ | Proves the late-payment decision is installed: `late_confirm`, `v_late`, `insufficient_stock`, reads `stock_levels`, grants | Rows **1–6 PASS**, rows 7–8 INFO (movement count, committed orders). FAIL means `confirm_order_stock` is still the migration-3 body | | |
| 9 | `09-grants-matrix.sql` | READ | 147-row privilege snapshot: 10 tables × 3 roles × 4 privileges, plus 9 functions × 3 roles EXECUTE | The query runs and **no row for an existing public object says `n/a`** (147 rows; `n/a` is only valid for an object that does not exist, which on a database without `20260501000008` includes `increment_download_count`). The `commit_order_stock` and `increment_download_count` EXECUTE rows must read **`false / false / true`** for anon / authenticated / service_role once migrations 7 and 8 are applied; `true / true / true` is the anon-executable RPC finding, not a scripting error. Save the CSV — it is the file production `09` gets diffed against. **Purpose is reduced on staging:** the "before migration 1" snapshot can no longer be taken here, so this run only proves the query and records staging's current grants | | |
| 10 | `10-verify-cron.sql` | READ | Reads `cron.job` / `cron.job_run_details`: job exists, active, `*/5 * * * *`, command calls `release_expired_reservations`, failed runs | **Outcome C** — rows 1–4 PASS, row 7 `0`; rows 5, 6, 8, 9, 10 INFO. The job was hand-scheduled, so it may have hours of history already: 8/9 should show real run counts, not `never`. A or B instead means staging is not what the rest of this sheet assumes — see below | | |
| 11 | `20-reconcile-prod.sql` | READ | Per-product cache vs ledger reconcile (`greatest(0, floor(on_hand - reserved))`), a `GRANTS` row for `commit_order_stock` first, DRIFT rows next, TOTAL row last. Read-only: it repairs nothing | The `GRANTS commit_order_stock …` row says `PASS` (anon and authenticated cannot execute it, service_role can), no `DRIFT` rows, final row `TOTAL (… products, 0 drifted) … PASS`, cache total = ledger available total (38 / 38 last read). One unit of deviation on a product with a live hold is expected between reserve and confirm — run it when staging is quiet. The filename says `prod`; the SQL is environment-agnostic and is the staging check too | | |
| 12 | `30-monitor-24h.sql` | READ | 11 first-24h thresholds: per-product drift, cache vs ledger totals, per-warehouse `reserved <= on_hand`, stale holds, paid-but-uncommitted, `manual_review` flags, late confirmations, duplicate reserves, movement mix, oldest hold age, cron status | Rows 1, 4, 5, 8 = `0`; row 2 `equal`; row 3 `reserved <= on_hand` for every warehouse; rows 6, 7 = `0 — investigate any hit`; row 10 `< 30`; row 11 `true / 0`; row 9 lists `reserve, release, sale`. **Needs pg_cron** (row 11); staging has it, so this should run. Row 6 now counts any line of `notes` with the admin filter's exact semantics, and rows 7 / `31` match a flag on any line — see the note on patterns | | |
| 13 | `31-monitor-orders.sql` | READ | Order-level detail behind the counts: one row per order touched in 24h (or carrying a `stock_*` note), with reserve/release/sale/sale_return counts | Rows appear for every recent order and each matches the shapes in the file header: COD or paid online confirmed → 1/1/1 + `stock_committed`; abandoned online after the sweep → 1/1/0; late → 1/1/1 + `stock_confirmed_late:%`; manual review → paid, not committed, `stock_commit_failed:%`. **No threshold**: this is the file you read after a bad number in `30` | | |
| 14 | `11-rehearse-opening-balance.sql` | **WRITES then ROLLS BACK** | **Extra step, run last, before the go/no-go.** Rehearses migration 2's data path, which staging never exercised: an isolated `ledger_rehearsal` schema with empty structural copies of the four tables, 1 MAIN warehouse, 3 products (stock 7, 3, 0), an empty-ledger precondition, migration 2's body run against the copies, then per-product assertions — one `opening_balance` per stocked product, quantity = `products.stock`, one level row with `on_hand = stock` and `reserved = 0`, no movement for the zero-stock product, totals equal. Entirely one transaction ending in `rollback;` | **PASS = the script completes with no error**; the last NOTICE reads `opening balance rehearsal ok: products=3 openings=2 cache=10 ledger=10 reserved=0`. There is no result grid — the SQL Editor only shows the last statement, and the last statement must be `rollback`. A red error names the failed assertion (`rehearsal_level_mismatch:1`, `opening_balance_cache_mismatch:1`, …), and the transaction is aborted so nothing is left behind either way | This is the only place the "products with stock, empty ledger" state exists on staging (the ledger holds ~210 movements, none `opening_balance`). It does not replace the production run: the copy is retyped, not an include |

Rows 1–13 are the dry run in order. Row 14 is the extra rehearsal that runs
before the go/no-go; it is the only file here that writes and rolls back in the
same statement batch. See **"Rehearsing migration 2"** below.

Not in this run: `03-drop-backups.sql` (drops the backup) and
`optional-shipping-rates-template.sql` (prices). See **"Never run on staging"**.

### `10-verify-cron.sql` — expected outcome on staging: C

`cron.job` lives in the `cron` schema, so this is the only script that answers the
pg_cron/plan question before production. On staging the job was created **by
hand** in the SQL Editor rather than by applying
`20261121000006_cron_release_expired.sql`, so **C is the expected result** and
A or B is a finding, not a variant. Record which one you actually got:

- **Outcome A — not expected on staging: the statement errors with `relation "cron.job" does not exist`.**
  pg_cron is unavailable on this project. That error *is* the answer, not a bug in
  the file. Consequence: migration 6 cannot be applied here, the 30-minute sweep
  has no scheduler, and production will inherit the same gap → **NO-GO** on
  production until the plan/extension is sorted or an alternative scheduler is
  chosen.
- **Outcome B — not expected on staging: the query runs, rows 1–4 report `false` / `n/a` / `false`.**
  pg_cron exists but the job does not. Apply
  `supabase/migrations/20261121000006_cron_release_expired.sql` on staging, then
  re-run `10` and wait ~10 minutes for run history before filling the sheet.
- **Outcome C — EXPECTED on staging: rows 1–4 PASS.** The job is live. It was
  hand-scheduled, so this does **not** prove that
  `20261121000006_cron_release_expired.sql` is correct — only that a job with the
  right name, schedule and command exists. Production still runs the file, and its
  `10` is the first real test of it. Leave the job running and re-run `10` after
  ten minutes to watch runs accumulate: the sweep is proven by waiting (a
  backdated card order releases within 5 minutes), never by calling the RPC by
  hand.

### Rehearsing migration 2 — `11-rehearse-opening-balance.sql` (row 14)

Migration 2 (`20261120000002_inventory_opening_balance.sql`) was written for one
state: products with stock and an empty ledger. Staging passed that state before
the ledger was seeded, so it cannot reproduce it now — which is why `06` rows 1,
3 and 7 fail here and why this rehearsal exists. It is the only step in this
sheet that writes and then rolls back in the same batch.

- **Scope.** An isolated `ledger_rehearsal` schema with empty structural copies
  of `products`, `warehouses`, `stock_levels` and `stock_movements`
  (`like … including all`: constraints, indexes and defaults, no rows, no
  foreign keys). One `MAIN` warehouse and three products: stock **7**, **3** and
  **0**. Nothing in `public` is read as data or written.
- **Sequence.** Empty-ledger precondition → migration 2's body with the schema
  substituted (same inserts, same upsert guarded by `reserved = 0`, same four
  assertions and exception names) → per-product assertions the migration itself
  does not make → `rollback;`.
- **PASS** = no error. The closing NOTICE reads
  `opening balance rehearsal ok: products=3 openings=2 cache=10 ledger=10 reserved=0`.
  There is no result grid: the SQL Editor shows only the last statement, and the
  last statement must be `rollback`.
- **FAIL** = a red error naming the assertion — `rehearsal_opening_count_not_one`,
  `rehearsal_opening_quantity_mismatch`, `rehearsal_opening_for_zero_stock`,
  `rehearsal_level_mismatch`, `rehearsal_totals`, `rehearsal_movement_count`, or
  one of migration 2's own `opening_balance_*` names. The transaction is aborted
  by the raise, so a failed rehearsal leaves nothing behind either.
- **What it does not prove.** The body is a copy, not an include, and the tables
  are copies without foreign keys or triggers. It proves the logic and the SQL
  shapes; only the production run proves the migration against the real schema.
  If migration 2 changes, update this file in the same commit.
- **Never on production.** There the real migration with the real cache is the
  test; the rehearsal would only add risk.

## Re-running an already-applied migration on staging

You should not need to. If a check fails and you are tempted to re-apply a
migration file, this is what actually happens — several are *not* the no-op they
look like.

| Migration | Re-run on staging | Detail |
| --- | --- | --- |
| `20261120000001_inventory_core.sql` | **NO ERROR BUT NOT A NO-OP — do not re-run** | `create table/index if not exists`, `drop trigger if exists`, `on conflict do nothing` and the `duplicate_object` catch make it survivable, but it also does `create or replace function` for `reserve_order_stock`, `confirm_order_stock`, `release_order_stock` and `return_order_stock`. Re-running it **reverts those four bodies to the pre-0003 versions** (no `reservation_already_released` guard, no per-product aggregation), silently undoing migration 3. `07` would then FAIL. Recover with `20261121000003` + `20261121000005`. |
| `20261120000002_inventory_opening_balance.sql` | **No-op when nothing is reserved; ERROR otherwise** | Skips products that already have an `opening_balance` movement, and only overwrites `stock_levels` rows whose `reserved = 0`. Then it asserts; any leftover hold raises `opening_balance_reserved_not_zero:<n>` and rolls the whole block back. On a clean staging it changes nothing and commits. |
| `20261121000003_reserve_guard.sql` | **Safe no-op** | `add column if not exists` + four `create or replace function` with identical bodies. |
| `20261121000004_shipping_rates_null_city.sql` | **Safe no-op (converges)** | The `update` finds no blank city, the `delete` finds no duplicate, `create unique index if not exists` and `drop constraint if exists` + re-add succeed. Not required by this sheet. |
| `20261121000005_late_confirm.sql` | **Safe no-op** | One `create or replace function`. |
| `20261121000006_cron_release_expired.sql` | **Idempotent by design** | `create extension if not exists`, unschedules any job with that name, then schedules one. Re-running is also how the schedule is changed; there is never a second copy. |
| `20261127000007_lock_commit_order_stock.sql` | **Safe no-op** | Four grant statements on an existing function. Privileges are not additive, so a re-run re-asserts the same state, revokes nothing extra, and needs no recovery step. Errors here if `20260501000003` was never applied — that is the correct report. |
| `20261127000008_lock_increment_download_count.sql` | **Safe no-op** | One guarded `do` block: the same four grants inside `execute`, skipped with a notice when the function is absent. Re-run it after any re-application of `20260501000008`, which grants `anon`/`authenticated` again. |

If a *verification* script fails, fix the cause (usually: run the missing
migration, or release staging's leftover holds) — do not "fix" it by re-running
migration 1.

## Never run on staging — and what is never safe on production

Two different dangers; they point in opposite directions.

| Script | On **staging** | On **production** |
| --- | --- | --- |
| `03-drop-backups.sql` | ⛔ **Not part of this run.** Harmless here (`drop table if exists`, nothing to drop) but it destroys the `01` evidence you just collected | ⛔ **WRITES, irreversible.** Only after the ledger has been live for the agreed 14-day window and `02` has been read one last time. Deleting these tables removes the only copy of pre-rollout rows |
| `optional-shipping-rates-template.sql` | ⛔ **Never.** It overwrites staging prices and encodes a business decision that is not staging's to make | ⛔ **Never** as part of this rollout: not a migration, must stay out of `supabase/migrations`, and only valid after `20261121000004` with the owner's final numbers |
| `01-backup.sql` | ⚠️ **Writes on staging on purpose** (this run uses it to prove the statement parses and the 8-table list is complete). It leaves 8 `backup.bak_20261125_*` tables behind, because `03` is not in this run. Drop them intentionally later or leave them | ✅ **Mandatory, first, with checkout traffic paused.** This is the only way back on a plan without point-in-time recovery |
| `20261120000001_inventory_core.sql` | ⛔ **Never re-run** (reverts migration 3's function bodies) | ⛔ **Never re-run** (same reason, on production data) |
| any rollback / restore (`docs/rollback/*.down.sql`, a backup restore) | ✅ Only on staging, and only deliberately | ⛔ **The grant-lock down scripts must never run there.** `20261127000007_…down.sql` and `20261127000008_…down.sql` re-grant EXECUTE to `anon`/`authenticated`, which hands the public browser key the ability to move `products.stock` / inflate download counts. After any restore, re-apply migrations 7 and 8 and confirm `05` rows 23–26, `09` and the `20` GRANTS row |
| `20261120000002_inventory_opening_balance.sql` | ⛔ Never re-run while any hold is live | ⛔ **Never re-run after go-live** — it rewrites `stock_levels.on_hand` from `products.stock`. Apply once, in the maintenance window |
| `20-reconcile-prod.sql` | ✅ Safe and expected here (read-only) | ✅ Safe (read-only). It reports; a repair is an `adjustment` with a reason from `/admin/inventory`, never an edit of `products.stock` |
| `30` / `31` | ✅ Safe (read-only) | ✅ Safe (read-only) |

Also never on staging: running these against the **production** project by habit.
Check the project name in the editor's breadcrumb before every Run — `01`, and
every `WRITES` script above, is one click from the wrong database.

## Known gaps in what this sheet can certify

1. **Nothing here is behavioural.** `05`–`09` read the catalog and function text;
   they do not place an order. The reserve/confirm/release behaviour is proved by
   `scripts/staging-e2e.mjs` and Scenario L, not by SQL. A green `05`–`09` means
   "the objects are installed", not "checkout is correct".
2. **The monitor patterns match a flag on any line, but that agreement is a
   convention.** The webhook appends each flag to `orders.notes` on its own line.
   Row 6 of `30` now uses the admin filter's exact semantics — `ilike
   '%manual_review:%'` or `ilike '%stock_commit_failed%'` — so the Overview card,
   the orders list and the monitor cannot disagree; row 7 uses
   `'(^|\n)stock_confirmed_late:'` and `31` uses `'(^|\n)stock_'`, which match the
   same lines on any row. Two limits: the line anchor assumes the append separator
   stays `\n` (a `', '` join would hide every appended flag from the regexes), and
   nothing here runs the regexes against real rows. Check them by comparing row
   6's count with the Overview card once staging has flagged orders.
3. **Staging is not clean.** The harness, Scenario L and Paymob test-mode runs
   leave orders, holds and movements behind. Rows 5, 6, 7 and 10 of `30` and every
   row of `31` reflect that data; a non-zero there is only meaningful next to the
   order numbers in `31`.
4. **`06` rows 1, 3 and 7, `06` row 4 (`reserved = 0`) and `05` row 22
   (`stock_movements` empty)** are point-in-time assertions. They are the intended
   result in the window they were written for and an expected FAIL/STOP on
   staging — rows 1, 3 and 7 only because staging products were created after
   migration 2 ran. Do not "fix" the database to make them pass, and do not treat
   their staging result as evidence about migration 2: **on production those three
   rows are the real test**, taken in the maintenance window before any new
   product exists.
5. **`09`'s staging half is weakened.** It was written to be run before migration 1
   and again after migration 5 on the *same* database. Staging passed that point
   weeks ago, so this run yields one snapshot, not a diff. The real before/after
   diff must be taken on production.
6. **`01` on staging tests the statement, not the backup.** Staging's rows are
   disposable; the production `01` is the one whose `MATCH` counts matter, and it
   must run with checkout paused or the comparison is unstable.
7. **Migration 2 has never run against its own target state on staging.** The
   staging ledger holds ~210 movements and **none** of type `opening_balance`,
   so "products with stock + an empty ledger" — the only state migration 2 was
   written for — has not been exercised there, and nothing in `src/`,
   `scripts/` or the harness covers it (`ledger.test.ts` tests the TypeScript
   mirror; `06` rows 1, 3 and 7 fail for this very reason).
   `11-rehearse-opening-balance.sql` fills that gap in a rolled-back schema copy.
   It proves the *logic*, not the applied migration: production still runs the
   real file against the real tables, and that run remains the authority.
8. **`09` covers nine functions, and two of them are not ledger functions.** The
   matrix reads `commit_order_stock` (migration 7) and
   `increment_download_count` (migration 8), so both anon-executable grants are
   visible; it does **not** read `consume_coupon` or `check_rate_limit`, which
   `20260501000005_harden_definer_grants.sql` locks in the same session and
   which are equally `SECURITY DEFINER`. If that file never ran here, those two
   are open as well. `05` rows 23–26 and the `20` GRANTS row assert only the two
   migrations-7/8 functions; extend the matrix before treating the grants
   picture as complete.

## Go / no-go

Fill this in after the last script.

| Condition | Result |
| --- | --- |
| `00` and `04` failed exactly as predicted (and only as predicted) | |
| `01` printed 8 `MATCH` rows; `02` ran with all 8 backup tables present | |
| `05`–`09` PASS apart from the expected rows called out above (`05` rows 23–26 PASS after migrations 7 and 8) | |
| `10` reached Outcome C (job active, 0 failed runs) | |
| `20` has no `DRIFT` rows, its `GRANTS` row is `PASS`, and it ends `TOTAL … PASS` | |
| `11` rehearsal completed with no error (migration 2's logic run against stocked products on an empty ledger) | |
| `30` rows 1, 2, 3, 4, 5, 8 within threshold; rows 6, 7, 10 at 0 / `< 30` | |
| `31` shows only the expected movement shapes | |

**GO** for the production window only if every row above holds and `10` reached
Outcome C. **NO-GO** if any of `05`–`09` fails unexpectedly, if `20` shows DRIFT,
if `10` reached Outcome A (no pg_cron), or if `01`/`02` did not produce 8 matching
tables — in those cases record the failing row verbatim and stop; the next script
cannot tell you anything new.
