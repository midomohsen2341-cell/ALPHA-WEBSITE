-- Phase 1 hardening — grants only. No table, column, row or function body is
-- touched; nothing here changes behaviour for a legitimate caller.
--
-- Finding: on staging, `public.commit_order_stock(uuid)` is EXECUTE-able by
-- `anon` and `authenticated` (docs/rollout/09-grants-matrix.sql), while every
-- other SECURITY DEFINER RPC in this schema is `service_role`-only.
--
-- That RPC is not read-only: with `security definer` and
-- `set search_path = public` it decrements `public.products.stock` for the
-- order's lines and sets `orders.stock_committed`. Anyone holding the public
-- anon key — every browser has it — could call it with any order id and move
-- stock, outside the ledger, without a payment and without a session.
--
-- Root cause, from the files: `20260501000003_phase3_commerce.sql` creates the
-- function with no revoke/grant at all, and Supabase's default privileges grant
-- EXECUTE on a new `public` function to `anon`, `authenticated` and
-- `service_role` directly (not through PUBLIC — that is why the header of
-- `20260501000005_harden_definer_grants.sql` says "REVOKE FROM PUBLIC alone is
-- not sufficient"). `20260501000005` is the only file that revokes it, and its
-- header records that it was written to be pasted by hand rather than applied
-- by the repo step. Staging's matrix reading TRUE/TRUE/TRUE is consistent with
-- that file never having run there; if it had, the matrix would already read
-- FALSE/FALSE/TRUE.
--
-- So this migration re-asserts the four statements instead of relying on
-- `20260501000005` being present in the applied set. Re-running is harmless:
-- privileges are not additive, and revoking an absent grant is a no-op.
--
-- Callers checked before drafting (all `service_role`, all server-side):
--   * src/lib/commerce/actions.ts — COD orders, `admin.rpc('commit_order_stock')`
--   * src/app/api/payments/paymob/webhook/route.ts — `INVENTORY_LEDGER` off path
--   * scripts/staging-e2e.mjs, scripts/verify-supabase.mjs — staging keys
--   * src/lib/commerce/commerce.test.ts — service key, skipped without a DB
-- No browser code and no user-session client calls it, so no legitimate path
-- loses access. `scripts/verify-supabase.mjs` already asserts this exact state
-- from the anon key and reports FAIL when it can execute.
--
-- This file needs the function to exist (`20260501000003`). On a database that
-- never applied it, these four statements error with "function does not exist"
-- — that is the correct report, not a statement to skip.
--
-- Rollback: docs/rollback/20261127000007_lock_commit_order_stock.down.sql

revoke all on function public.commit_order_stock(uuid) from public;
revoke all on function public.commit_order_stock(uuid) from anon;
revoke all on function public.commit_order_stock(uuid) from authenticated;
grant execute on function public.commit_order_stock(uuid) to service_role;

-- Verification (run after applying; expected false / false / true):
--
-- select has_function_privilege('anon',          'public.commit_order_stock(uuid)', 'EXECUTE') as anon_execute,          -- false
--        has_function_privilege('authenticated', 'public.commit_order_stock(uuid)', 'EXECUTE') as authenticated_execute, -- false
--        has_function_privilege('service_role',  'public.commit_order_stock(uuid)', 'EXECUTE') as service_role_execute;  -- true
--
-- The same two anon/authenticated assertions are rows 23–24 of
-- docs/rollout/05-verify-after-migration-1.sql, and the row for this function in
-- docs/rollout/09-grants-matrix.sql must read false / false / true.
