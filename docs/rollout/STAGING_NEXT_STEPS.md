# Staging next steps — owner runbook

One pass, top to bottom, on **staging** unless a step says production. Every step
below is a manual action in the Supabase SQL Editor or a terminal command; nothing
in this file has been executed by an agent, and no expected value here comes from
a live read except where it says "last read".

Related: [`STAGING_DRY_RUN_RESULTS.md`](./STAGING_DRY_RUN_RESULTS.md) (the full run
sheet and expectations), [`staging-run/README.md`](./staging-run/README.md) (the
paste-and-run copies), [`../PRODUCTION_ROLLOUT.md`](../PRODUCTION_ROLLOUT.md).

Current findings this runbook closes:

| # | Finding | Closed by |
| --- | --- | --- |
| 1 | `public.commit_order_stock(uuid)` is EXECUTE-granted to `anon`/`authenticated` on staging (production is locked) | step **b**, migration 7 |
| 2 | `public.increment_download_count(uuid)` is EXECUTE-granted to `anon`/`authenticated` on staging | step **b**, migration 8 |
| 3 | Migration 2 was never run against stocked products on an empty ledger | step **d**, the rehearsal |
| 4 | `06` row 4 compared `'0'` with `'0.000'` as text | already fixed in `06` (`::numeric` fallback) |
| 5 | Nothing in the harness proved anon *cannot execute* the RPCs | step **c**, the `rls` mode |

---

## a) All-functions ACL snapshot — staging and production, read-only

**Open:** the SQL Editor of one project at a time. Do this twice: once on the
staging project, once on the production project. It writes nothing.

**Paste:** the query below (this is the only script in this file that is not a
file in the repo — it is deliberately broader than
`09-grants-matrix.sql`, which only measures the nine functions the rollout
touches).

```sql
-- READ-ONLY. EXECUTE grants for every function in public, one row per signature.
select p.proname                                        as function_name,
       pg_get_function_identity_arguments(p.oid)        as args,
       p.prosecdef                                      as security_definer,
       has_function_privilege('anon',          p.oid, 'EXECUTE') as anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
       has_function_privilege('service_role',  p.oid, 'EXECUTE') as service_role,
       coalesce(array_to_string(p.proacl, ' '), '(no explicit acl: owner + PUBLIC)') as acl
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace
   and p.prokind = 'f'
 order by p.proname, args;
```

**Capture:** "Download CSV" from both projects, name them
`acl-staging-<date>.csv` and `acl-prod-<date>.csv`, and diff them.

**Expected result.** Every `security_definer = true` row must read
`anon = false, authenticated = false, service_role = true`, except the three
deliberate ones: `consume_coupon`, `check_rate_limit` and
`release_expired_reservations` — each has its own review item, and any of them
reading `anon = true` is the same class of finding as `commit_order_stock`.

Differences between the two files that are **expected** (they are migration
history, not drift):

- Functions that exist only on staging because a proposal was applied there and
  not yet in production — `increment_download_count`, and anything else from the
  `20260501xxxxxx` proposal series that production has not run.
- The seven ledger functions (`apply_stock_movement`, `reserve_order_stock`,
  `confirm_order_stock`, `release_order_stock`, `return_order_stock`,
  `adjust_stock`, `release_expired_reservations`) exist only on staging, because
  migration 1 has not run in production yet.
- `commit_order_stock`: production already reads `false / false / true` and
  staging reads `true / true / true` **until step b**.
- `increment_download_count`: same shape, until step b.

Everything else — a function both databases have, with different grants — is a
finding. Write it down before continuing; it changes what step **e** can certify.

**Stop condition.** Stop if any function both projects have differs in grants
beyond the two locks above. Do not "even them out": the older grant is the one
that needs a migration, not a manual `grant`.

---

## b) Apply migrations 7 and 8 on STAGING only

**Open:** staging project → SQL Editor. Check the project name in the
breadcrumb — production `commit_order_stock` is already locked and these files
are not for it.

**Paste, in this order, one Run each:**

1. `supabase/migrations/20261127000007_lock_commit_order_stock.sql`
   — four grant statements on `commit_order_stock(uuid)`.
   Expect: no result grid, no error. If it errors with
   `function public.commit_order_stock(uuid) does not exist`, stop: staging is
   not the database this sheet assumes.
2. `supabase/migrations/20261127000008_lock_increment_download_count.sql`
   — one guarded `do` block. Expect a NOTICE, either
   `increment_download_count(uuid) locked to service_role` or
   `… does not exist here … nothing to lock`. Both are success; the second one
   means `20260501000008_download_counters.sql` was never applied there.

**Then re-run these three, in this order** (paste the `staging-run/` copies, they
are the same bytes with a header):

| Paste | Expected |
| --- | --- |
| `docs/rollout/staging-run/05_05-verify-after-migration-1.sql` | rows 23–24 PASS (anon / authenticated `false`), rows 25–26 PASS. Rows 1–21 PASS; **row 22 FAIL by design** (it asserts an empty ledger) |
| `docs/rollout/staging-run/09_09-grants-matrix.sql` | 147 rows; the `commit_order_stock` and `increment_download_count` rows read `false / false / true` for anon / authenticated / service_role; no `n/a` except `increment_download_count` when the function is absent |
| `docs/rollout/staging-run/11_20-reconcile-prod.sql` | first row `GRANTS commit_order_stock (anon / authenticated / service_role) … PASS`, no `DRIFT` rows, last row `TOTAL (… products, 0 drifted) … PASS` |

**Stop condition.** Stop if row 23, 24, 25 or 26 of `05` is not PASS after both
migrations, or if the `20` GRANTS row still says FAIL. That means a grant is
coming from somewhere else (a re-applied `20260501000008`, a role membership, or
a default privilege on a role the matrix does not read) — record the `acl` column
from step **a** and stop rather than repeating the revoke by hand.

Do **not** run `docs/rollback/20261127000007_lock_commit_order_stock.down.sql` or
`…000008_…down.sql` at any point in this runbook. They re-open the grants.

---

## c) Harness modes `all` and `rls` on staging

**Open:** a terminal in the repo root, **with the staging env file present**
(`.env.staging.local`, which the script reads and which must contain
`STAGING_SUPABASE_URL`, `STAGING_SUPABASE_SERVICE_ROLE_KEY` and
`STAGING_SUPABASE_ANON_KEY`). The script refuses to run without
`STAGING_CONFIRM=alpha-staging` **in the process environment** and refuses if the
staging URL matches a production URL found in the other env files — that guard is
the reason the variable goes in front of the command, not into a file.

```bash
STAGING_CONFIRM=alpha-staging node scripts/staging-e2e.mjs all
STAGING_CONFIRM=alpha-staging node scripts/staging-e2e.mjs rls
```

**Expected result.**

- Each run ends with `RESULT n/n checks passed`, **no** `FAILED:` lines, and exit
  code `0` (`echo $?`).
- `rls` prints 13 checks: the categories sanity read, three table probes
  (`warehouses`, `stock_levels`, `stock_movements`) and nine RPC probes
  (`adjust_stock`, `reserve_order_stock`, `confirm_order_stock`,
  `release_order_stock`, `return_order_stock`, `release_expired_reservations`,
  `apply_stock_movement`, `commit_order_stock`, `increment_download_count`), each
  reading `denied: 42501 permission denied for function …`.
- `all` runs `preflight, g, seed, a, c, d, e, f, guard, h, i, k, legacy, rls`. It
  writes orders, holds and movements on staging **on purpose**; that is the data
  `30`/`31` later report on.

**Stop condition.** Stop and record if:

- the script prints `BLOCKED:` anything — exit code `3` means the probe never
  reached a permission decision (bad anon key, transport), and the run is **not**
  a pass;
- an `anon cannot execute …` check prints `FAIL` with `the call reached the
  function body: …` — that is finding #1/#2 still open on that function; go back
  to step **b** and read `09` before re-running;
- `all` aborts (`ABORTED: …`) — the message names the failing mode.

Do not run `l` (needs a running app and the staging-only HMAC secret) or
`j-setup` as part of this pass; `all` deliberately leaves both out.

---

## d) Rehearse migration 2's opening balance

**Open:** staging project → SQL Editor → New query.

**Paste:** [`11-rehearse-opening-balance.sql`](./11-rehearse-opening-balance.sql),
the whole file, comments included — starting at `begin;` and ending at
`rollback;`. It creates an isolated `ledger_rehearsal` schema, seeds 3 products
(stock 7, 3, 0), runs migration 2's body against the copies, asserts per product,
and rolls the whole thing back.

**RLS dialog:** if the editor asks whether to run with or without RLS
("This query contains …"), choose **Run without RLS**. The script needs to create
a schema and copy table definitions, and it rolls back in the same transaction —
Row Level Security would not protect anything here and can only make the
rehearsal fail for the wrong reason.

**Expected result.** No result grid (the editor only shows the last statement, and
that is `rollback`). Success is: **no error**, and the last NOTICE reads

```
opening balance rehearsal ok: products=3 openings=2 cache=10 ledger=10 reserved=0
```

**Failure.** A red error names the assertion — `rehearsal_opening_count_not_one`,
`rehearsal_opening_quantity_mismatch`, `rehearsal_opening_for_zero_stock`,
`rehearsal_level_mismatch`, `rehearsal_totals`, `rehearsal_movement_count`, or one
of migration 2's own `opening_balance_*` names. The transaction aborts, so nothing
is left behind either way.

**Post-run residue check** — one query; `rehearsal_schema` must be `0`:

```sql
select coalesce((select count(*)::text from information_schema.schemata
                  where schema_name = 'ledger_rehearsal'), '0') as rehearsal_schema,
       (select count(*) from public.stock_movements where type = 'opening_balance') as opening_balances,
       (select count(*) from public.stock_levels) as level_rows;
```

`rehearsal_schema` must be `0`. The other two columns are staging's real numbers
(no `opening_balance` movement exists there, which is finding #3) — record them,
they should not change because of the rehearsal.

**Stop condition.** Stop if `rehearsal_schema` is not `0` (a `commit;` slipped in,
or the run was interrupted mid-transaction — drop the schema by hand with
`drop schema if exists ledger_rehearsal cascade;` before anything else), or if the
rehearsal raised. A raised rehearsal is a real finding about migration 2: it
blocks production, and the fix is in the migration, not in the rehearsal.

---

## e) Fill the run sheet and decide go / no-go

**Open:** [`STAGING_DRY_RUN_RESULTS.md`](./STAGING_DRY_RUN_RESULTS.md).

1. Fill the **PASS/FAIL** and **Notes** columns for rows 1–14 with what you
   actually got, including the expected FAILs (`00` rows 2, 3, 10; `04` rows 3, 4;
   `05` row 22; `06` rows 1, 3, 7).
2. Record step **a**'s two CSVs, step **c**'s two `RESULT n/n` lines and step
   **d**'s line in the Notes of rows 5, 9 and 14.
3. Fill every row of the **Go / no-go** table at the bottom.

**GO** for the production window only if: `05`–`09` PASS apart from the expected
rows and `05` rows 23–26 are PASS; `20` has no DRIFT and its GRANTS row is PASS;
`10` reached Outcome C; the `rls` mode is 13/13 with no `BLOCKED`; and the
rehearsal completed with no error. **NO-GO** on any unexpected FAIL, any BLOCKED
probe, or a raised rehearsal.

**Stop condition.** Record the failing row verbatim and stop. Do not re-run a
migration to make a verification pass.

---

## f) Pre-push checklist

Run in the repo root, `feat/admin-mfa`. Every command must exit `0` (the secret
grep exits `1` when it finds nothing, which is the pass).

```bash
npm run typecheck
npx vitest run
npx eslint scripts/staging-e2e.mjs
node scripts/check-no-direct-stock-writes.mjs

# No secret may appear in anything this branch adds vs the ledger branch.
git diff origin/feat/inventory-ledger...HEAD \
  | grep -nEi 'eyJ[A-Za-z0-9_-]{10,}|service_role|sbp_[A-Za-z0-9]|sk_live|SUPABASE_[A-Z_]*KEY=|postgres(ql)?://|password=' \
  && echo 'STOP: secret-shaped string in the diff' || echo 'clean'

git status --short     # only:  M next-env.d.ts
git push -u origin feat/admin-mfa
```

Expected: typecheck clean; vitest `407 passed / 7 skipped` (the DB-backed suites
skip without a database); eslint clean; the stock-write guard prints
`PASS no direct stock-writes`; the grep prints `clean`; `git status` shows only
the modified `next-env.d.ts` (a generated Next.js file, never committed —
`git checkout -- next-env.d.ts` if you prefer a clean tree, it comes back on the
next dev run).

**Stop condition.** Do not push if the secret grep prints anything, if
`git status` shows a file you did not expect, or if a check fails. Push is the
last action, never a step to "see what happens".

---

## Do not

- ⛔ **Never re-run `20261120000001_inventory_core.sql` on staging** (or
  production). It does not error, but it `create or replace`s the four order
  wrappers and silently reverts migration 3 — recovery is migrations 3, 5, then
  `07` and `08`.
- ⛔ **Never run `03-drop-backups.sql`** as part of this pass: it destroys the
  `01` evidence.
- ⛔ **Never run `optional-shipping-rates-template.sql`** anywhere: it is a
  pricing decision, not a migration, and it overwrites staging prices.
- ⛔ **Never apply `20261121000004_shipping_rates_null_city.sql` to production**
  (or staging): pricing is undecided and it is excluded from the rollout.
- ⛔ **Never run the migrations-7/8 down scripts on production.** They re-grant
  EXECUTE to `anon`/`authenticated`, which is the hole itself.
- ⛔ Never edit a `docs/rollout/staging-run/` copy to make a check pass — fix the
  source in `docs/rollout/` and regenerate the copy.
- ⛔ Never run any of this against production "to check": every `WRITES` file in
  this runbook is one breadcrumb away from the wrong project.
