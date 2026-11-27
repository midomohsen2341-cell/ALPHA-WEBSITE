# Staging dry run — results sheet

Fill the **Actual** and **Pass/Fail** columns while running each script on the
**staging** project, one Supabase SQL Editor run each. Then paste the completed
sheet back for review.

Rules: run in the order below, capture the output verbatim (the SQL Editor only
shows the last statement per run), and stop at the first unexpected FAIL.

Expected values come from each file's own header. Staging already has the
inventory migrations applied, which is exactly why **`00` and `04` must FAIL** —
they describe a database *before* the ledger exists. A PASS on those two means
the script is not testing what it claims.

| # | Script | Expected on staging | Actual | Pass/Fail |
| --- | --- | --- | --- | --- |
| 1 | `01-backup.sql` (**WRITES**) | Creates `backup.bak_<date>_*` copies, then prints per-table `MATCH` counts. Fails if a `backup` table from an earlier run already exists — re-date or drop it intentionally, do not force | | |
| 2 | `02-verify-backup.sql` | Every count `MATCH`, every comparison `PASS` | | |
| 3 | `05-verify-after-migration-1.sql` | All gate rows `PASS` (inventory core installed: tables, 7 functions, enum, `products.fulfillment_mode`) | | |
| 4 | `06-verify-after-migration-2.sql` | All `PASS`; cache total equals ledger `on_hand` total (staging last read 38 / 38) | | |
| 5 | `07-verify-after-migration-3.sql` | All `PASS`; released-reservation guard and per-product aggregation both present in the installed function bodies | | |
| 6 | `08-verify-after-migration-5.sql` | All `PASS`; late-confirm function decides before writing and reports `late_confirm` | | |
| 7 | `09-grants-matrix.sql` | Same rows as the pre-migration snapshot, **except** the new inventory objects (warehouses, `stock_levels`, `stock_movements`, 7 functions). Diff the two outputs | | |
| 8 | `10-verify-cron.sql` | `PASS` on job existence, `active`, schedule and 0 failed runs; `INFO` on the remaining rows. Re-run after ~10 minutes to see run counts accumulate. Fails outright with "relation cron.job does not exist" if pg_cron is unavailable — that failure is the answer | | |
| 9 | `20-reconcile-prod.sql` | No `DRIFT` rows, `cache total == ledger available total`, final row `TOTAL … PASS` (staging last read 38 / 38) | | |
| 10 | `30-monitor-24h.sql` | Every threshold row within range: drift 0, cache == ledger, `reserved <= on_hand` everywhere, holds older than 30 min 0, paid-but-not-committed 0, `manual_review` 0, late confirmations 0, duplicate reserves 0, oldest live hold < 30 min | | |

## Must FAIL by design

| # | Script | Expected on staging | Actual | Pass/Fail |
| --- | --- | --- | --- | --- |
| — | `00-verify-before-any.sql` | **EXPECTED TO FAIL** — `warehouses`, `stock_levels`, `stock_movements` and the ledger functions already exist here, so the "object absent" rows fail. Only the grant rows and the shipping-rate `INFO` rows carry information | | |
| — | `04-verify-before-opening-balance.sql` | **EXPECTED TO FAIL** — the opening balance is already applied, so "no ledger movements yet" is false. Read the shape of the output, do not act on it | | |

## Notes to record alongside the sheet

1. **`10` is the only script that answers the pg_cron/plan question** before
   production. Record the exact output, and whether `cron.job` exists at all.
2. **`01` is the only WRITES script in this list.** It copies, it does not
   modify; the drop (`03`) is deliberately not part of this run.
3. Save the `09` output as a file: it is the baseline the production `09` will be
   diffed against.
4. Any FAIL on 05–08 means the installed object does not match its migration —
   do not continue to the next migration or to a deploy.
5. The staging database state at preparation time (2026-11-27): migrations
   1–3 + 5 applied, 6 scheduled; `00`/`04` therefore fail as described.
