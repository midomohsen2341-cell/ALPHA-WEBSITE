# PR #3 — staging validation for the inventory ledger (description section)

Paste this into the PR body, below the existing summary. Target:
`feat/admin-mfa` → `feat/inventory-ledger`.

## What this PR adds

Staging validation for the phase-1 inventory ledger, plus two grant-only
hardening migrations and the checks that keep them from silently regressing.
Docs and SQL only: no application behaviour changes, no `.env` reads, no database
was touched while writing this.

### Migrations (both grant-only, both applied by hand)

- `supabase/migrations/20261127000007_lock_commit_order_stock.sql` — revokes
  `EXECUTE` on the legacy `public.commit_order_stock(uuid)` from `PUBLIC`, `anon`
  and `authenticated`, and grants it to `service_role`.
  *Why:* staging's grants matrix reads `true / true / true`. That RPC is
  `security definer`, sets `search_path = public`, and decrements
  `products.stock` — with the public anon key a browser could move stock for any
  order id, outside the ledger, without a payment. `20260501000003` creates the
  function with no grant statements at all and relies on Supabase's default
  privileges; `20260501000005_harden_definer_grants.sql` says in its own header
  that it is meant to be pasted by hand. This migration re-asserts the four
  statements instead of trusting that file to have run.
- `supabase/migrations/20261127000008_lock_increment_download_count.sql` — the
  same lock for the optional `increment_download_count(uuid)`, guarded with
  `to_regprocedure` so a database without `20260501000008_download_counters.sql`
  gets a notice instead of an error.
  *Why:* `20260501000008` grants `anon` and `authenticated` explicitly, but the
  only caller is the service-role client in `src/lib/downloads/register.ts`. The
  function only ever adds one, so the abuse is not data loss — it is an unbounded
  public write path to a public metric that bypasses the per-visitor dedupe and
  `check_rate_limit` gate in the app. If a browser really needed it, the safer
  shape is a server route that does the dedupe and calls the RPC with the
  service-role key; nothing in the app does that today.

Both have rollback drafts in `docs/rollback/`, and both down scripts are marked
**never run on production** — they restore the hole, not a fix.

### Checks added or changed

- `docs/rollout/05-verify-after-migration-1.sql` — rows 23–24 assert anon and
  authenticated cannot execute `commit_order_stock`; rows 25–26 do the same for
  `increment_download_count` (they read `false` on a database where the counter
  function does not exist, because anon cannot execute a function that is absent).
- `docs/rollout/09-grants-matrix.sql` — now 147 rows, and includes
  `increment_download_count` next to `commit_order_stock`.
- `docs/rollout/20-reconcile-prod.sql` — unchanged in shape, but read with `05`
  as the third place the `commit_order_stock` lock shows up, so a restore that
  re-grants it is caught from three directions.
- `docs/rollout/06-verify-after-migration-2.sql` — row 4 compared `'0'` with
  `'0.000'` as text and reported FAIL when both sides were zero; the status CASE
  now falls back to a `::numeric` comparison for numeric-looking values (rows 4,
  6 and 7).
- `docs/rollback/20261120000001_inventory_core.down.sql` — documents that any
  path which recreates the two functions (re-running `20260501000003` /
  `20260501000008`, a backup or schema restore) brings Supabase's default grants
  back, so migrations 7 and 8 must be re-applied after a rollback or restore, and
  `05` rows 23–26 / `09` / the `20` GRANTS row are what catch it.
- `scripts/staging-e2e.mjs`, `rls` mode — anon-key RPC probes for all seven
  ledger functions plus `commit_order_stock` and `increment_download_count`. A
  denial (`42501` / "permission denied") is a PASS, an auth or transport failure
  is BLOCKED (exit code 3, never a pass), and a business error from inside the
  function is a FAIL — because that error can only exist if anon was allowed in.
  Every argument is null, so even a leaked grant writes nothing. The mode keeps
  the script's existing environment guard: `.env.staging.local` only, plus
  `STAGING_CONFIRM=alpha-staging` in the process environment.

### Migration 2 rehearsal

`docs/rollout/11-rehearse-opening-balance.sql` — staging can no longer reproduce
the state migration 2 was written for (products with stock, empty ledger: staging
holds ~210 movements and no `opening_balance`), and nothing in `src/`, `scripts/`
or the harness covers it. The rehearsal builds an isolated `ledger_rehearsal`
schema of empty structural copies, seeds one `MAIN` warehouse and three products
(stock 7, 3, 0), runs migration 2's body against the copies, asserts per product
(one opening movement per stocked product, quantity = `products.stock`, one level
row with `on_hand = stock` and `reserved = 0`, nothing for the zero-stock
product), and rolls the whole transaction back. PASS is "no error" plus the
closing NOTICE, because the editor only shows the last statement and that
statement has to be `rollback`.

### Docs

- `docs/rollout/STAGING_NEXT_STEPS.md` — the owner's runbook: ACL snapshot on
  both projects, migrations 7 and 8 on staging, re-run `05` / `09` / `20`, harness
  modes `all` and `rls`, the rehearsal and its residue check, the run sheet and
  go/no-go, then the pre-push checklist. Includes the "do not" list.
- `docs/rollout/STAGING_DRY_RUN_RESULTS.md` — migration 8 in the state table and
  the re-run matrix, rows 5 and 9 updated for rows 25–26 and 147 rows, the
  rollback/restore row in the "never run" table, known gap 8 rewritten.
- `docs/rollout/staging-run/` — `05` and `09` copies regenerated, byte-identical
  apart from the one-line header (verified with `tail -n +2 … | diff - …`).
- `docs/PRODUCTION_ROLLOUT.md` — migration 8 in scope, §3 grants expectations and
  the ordered table.

## What is still unverified

Stated plainly, because none of it could be checked without a database:

- **Nothing here has been executed.** No migration was applied, no RPC was
  called, no SQL ran. Every staging expectation is derived from the repo and the
  reported state, not from a live read.
- Migration 7 and 8 are **not applied anywhere** — staging still reads
  `true / true / true` for both functions until the owner runs them.
- The `000005`-never-applied inference (the root cause of the open grants) is an
  inference from staging's matrix output and that file's header, not an observed
  fact.
- `09`'s "147 rows" is arithmetic from the query (10 tables × 3 roles × 4
  privileges + 9 functions × 3 roles), not a counted result.
- The rehearsal has **not** been run; its `like … including all` seeding and its
  isolated-schema approach are reasoned, not observed. Only the production run of
  migration 2 exercises the real tables, and that run remains the authority.
- The harness `rls` mode's expected `13/13` assumes a valid
  `STAGING_SUPABASE_ANON_KEY`; with the grant still open it should FAIL, which is
  the point, but that has not been observed either.
- Local checks (typecheck, vitest, eslint, the direct-stock-write guard) pass;
  the DB-backed suites skip without a database.

## How to review

1. `05` rows 23–26 and `09`'s two non-ledger function rows — the lock is the
   whole point of migrations 7 and 8.
2. `scripts/staging-e2e.mjs` `rls` mode — that a business error is a FAIL, and
   that auth/transport stays BLOCKED.
3. `11-rehearse-opening-balance.sql` — that it ends in `rollback;` and touches
   nothing in `public`.
4. `STAGING_NEXT_STEPS.md` — that the order matches what the owner will do.
