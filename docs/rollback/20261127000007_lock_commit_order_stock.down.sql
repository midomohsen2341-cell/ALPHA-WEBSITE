-- Rollback for 20261127000007_lock_commit_order_stock.sql
--
-- ⛔ NEVER RUN ON PRODUCTION. There is no production caller that needs this
-- grant: the only callers of `commit_order_stock` are server-side service-role
-- code (`src/lib/commerce/actions.ts`, the Paymob webhook route) and the staging
-- scripts. Running it there would hand every holder of the public anon key the
-- ability to decrement `products.stock` for any order, outside the ledger and
-- without a payment — the exact defect migration 7 was written to close. If a
-- production caller reports "permission denied for function", fix the caller
-- (use the service-role client); do not run this file.
--
-- Restores the privilege state that existed before the lock: EXECUTE for
-- `anon` and `authenticated`, which is what Supabase's default privileges grant
-- on a function created in `public`. `service_role` keeps its grant.
--
-- This re-opens the exact hole the migration closes: with the anon key, anyone
-- can call `commit_order_stock(order_id)` and decrement `products.stock`
-- outside the ledger. Use it only if a caller you control authenticates as
-- `anon`/`authenticated` and breaks with "permission denied for function" —
-- and prefer fixing that caller to use the service-role client.
--
-- `PUBLIC` is not re-granted: nothing ever granted EXECUTE to it explicitly
-- (the grants came from Supabase's default privileges to the three roles), so
-- there is no PUBLIC grant to restore.
--
-- No table, column, row or function body is touched. Re-applying the migration
-- after this file is safe.

grant execute on function public.commit_order_stock(uuid) to anon;
grant execute on function public.commit_order_stock(uuid) to authenticated;
grant execute on function public.commit_order_stock(uuid) to service_role;
