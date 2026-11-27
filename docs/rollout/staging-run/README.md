# Staging run — paste-and-run SQL files

One file per script, in the order to run them on the **staging** Supabase project.
Each file is a single paste-and-run unit: select all, copy, paste into the SQL
Editor, Run once. The editor only shows the **last** statement's result, so every
file here is written to end with its check.

Full expectations, PASS/FAIL columns and the go/no-go gate live in
[`../STAGING_DRY_RUN_RESULTS.md`](../STAGING_DRY_RUN_RESULTS.md). This folder is
only the order and the payload.

## Run order

| Order | File | From | R/W | Expected on staging |
| --- | --- | --- | --- | --- |
| 1 | `01_00-verify-before-any.sql` | `00-verify-before-any.sql` | READ | **FAIL by design** — rows 2, 3, 10 (the ledger objects already exist) |
| 2 | `02_01-backup.sql` | `01-backup.sql` | **WRITES** | 8 × `MATCH`. Fails loudly if a same-date `backup.*` table exists |
| 3 | `03_02-verify-backup.sql` | `02-verify-backup.sql` | READ | 8 rows, `rows_now = rows_backup` (no status column — judge by eye) |
| 4 | `04_04-verify-before-opening-balance.sql` | `04-verify-before-opening-balance.sql` | READ | **STOP by design** — rows 3, 4 (the opening balance already ran) |
| 5 | `05_05-verify-after-migration-1.sql` | `05-verify-after-migration-1.sql` | READ | rows 1–21 PASS; **row 22 FAIL by design** (asserts an empty ledger); rows 23–24 PASS **only after migration 7**, rows 25–26 **only after migration 8** |
| 6 | `06_06-verify-after-migration-2.sql` | `06-verify-after-migration-2.sql` | READ | **rows 1, 3, 7 FAIL by design** (staging products were created after migration 2); rows 2, 4, 5 PASS; 8–9 INFO |
| 7 | `07_07-verify-after-migration-3.sql` | `07-verify-after-migration-3.sql` | READ | rows 1–9 PASS, 10 INFO |
| 8 | `08_08-verify-after-migration-5.sql` | `08-verify-after-migration-5.sql` | READ | rows 1–6 PASS, 7–8 INFO |
| 9 | `09_09-grants-matrix.sql` | `09-grants-matrix.sql` | READ | 147 rows, no `n/a` for an object that exists (except `increment_download_count` on a database without `20260501000008`) |
| 10 | `10_10-verify-cron.sql` | `10-verify-cron.sql` | READ | **outcome C** — rows 1–4 PASS, row 7 `0` (the job was hand-scheduled on staging) |
| 11 | `11_20-reconcile-prod.sql` | `20-reconcile-prod.sql` | READ | `GRANTS commit_order_stock` PASS, no `DRIFT` rows, last row `TOTAL … PASS` |
| 12 | `12_30-monitor-24h.sql` | `30-monitor-24h.sql` | READ | every threshold row in range |
| 13 | `13_31-monitor-orders.sql` | `31-monitor-orders.sql` | READ | each order matches one shape from its header |

Stop at the first **unexpected** result. `FAIL by design` and `STOP by design`
are predicted rows, not failures.

## These files are generated — do not edit them

Every `.sql` file here is a copy of the same-named file in `docs/rollout/`, with
**exactly one line prepended**: the `-- EXPECTED ON STAGING: … — READ ONLY/WRITES
— order n/13` header. The body below that line is byte-identical to the source.

- Change the script in `docs/rollout/`, never here.
- If anything fails, fix the cause. Never edit a copy to make a check pass, and
  never re-run `20261120000001_inventory_core.sql` on an environment that already
  has migrations 3 and 5 (see the warning in `../STAGING_DRY_RUN_RESULTS.md`).
- A copy that drifts from its source is a bug in this folder: check with
  `tail -n +2 docs/rollout/staging-run/<file>.sql | diff - docs/rollout/<script>.sql`.

## Not included, on purpose

- `20261120000001_inventory_core.sql` — additive expand step, already applied
  everywhere this sheet runs; re-running it silently reverts migrations 3 and 5.
- `03-drop-backups.sql` — the 14-day cleanup; destructive and not part of the dry
  run.
- `optional-shipping-rates-template.sql` — a pricing decision, not a check.
- `20261127000007_lock_commit_order_stock.sql` and
  `20261127000008_lock_increment_download_count.sql` — grant-only migrations, run
  by hand from `supabase/migrations/` before `05`; see
  [`../STAGING_NEXT_STEPS.md`](../STAGING_NEXT_STEPS.md).
- `11-rehearse-opening-balance.sql` — the `begin; … rollback;` rehearsal of
  migration 2 against an isolated schema. Staging-only, run as an extra step
  before the go/no-go, and it returns no grid (PASS is "no error"), so it does
  not belong in this numbered paste-and-run sequence.

## Splitting

No script here produced more than one result set, so none needed an `_a` / `_b`
split. `02_01-backup.sql` contains `begin; … commit;` plus the count query: the
transaction is silent and the count is the last statement, so it is still one run
with one visible result. If a future script returns two grids, split it into
`NN_name_a.sql` / `NN_name_b.sql` rather than merging the results.
