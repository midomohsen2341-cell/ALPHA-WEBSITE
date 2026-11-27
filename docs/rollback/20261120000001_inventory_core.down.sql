-- ROLLBACK for 20261120000001_inventory_core.sql — do NOT run automatically.
--
-- Only valid while the application still writes through the old paths and the
-- ledger has never been used as the source of truth (i.e. before the
-- INVENTORY_LEDGER flag is turned on in production). Once movements are real,
-- rolling back loses history: restore from a branch/backup instead.
--
-- ⚠️ GRANTS AFTER A ROLLBACK. This file does not touch
-- `commit_order_stock(uuid)` or `increment_download_count(uuid)` (neither does
-- migration 1), so a plain ledger rollback leaves migration 7's and 8's locks in
-- place. What does undo them is any path that *recreates* those functions —
-- re-running `20260501000003_phase3_commerce.sql` or
-- `20260501000008_download_counters.sql`, restoring a backup taken before
-- 2026-11-27, or a schema restore — because a newly created function in
-- `public` gets Supabase's default EXECUTE grants for `anon` and
-- `authenticated` again (and `20260501000008` also grants them explicitly).
--
-- After ANY rollback or restore, check the grants before trusting the database:
-- rows 23–26 of docs/rollout/05-verify-after-migration-1.sql FAIL,
-- docs/rollout/09-grants-matrix.sql reads true for anon/authenticated, and the
-- GRANTS row of docs/rollout/20-reconcile-prod.sql FAILs. Re-apply
-- `20261127000007_lock_commit_order_stock.sql` and
-- `20261127000008_lock_increment_download_count.sql` in that case. Without them
-- the public anon key can move `products.stock` outside the ledger.
--
-- Drop the functions first so nothing can call them mid-rollback.

begin;

revoke all on function public.release_expired_reservations(int) from service_role;
revoke all on function public.adjust_stock(uuid, numeric, text, uuid, uuid) from service_role;
revoke all on function public.return_order_stock(uuid, text) from service_role;
revoke all on function public.release_order_stock(uuid, text) from service_role;
revoke all on function public.confirm_order_stock(uuid) from service_role;
revoke all on function public.reserve_order_stock(uuid) from service_role;
revoke all on function public.apply_stock_movement(uuid, stock_movement_type, numeric, uuid, numeric, text, uuid, text, uuid) from service_role;

drop function if exists public.release_expired_reservations(int);
drop function if exists public.adjust_stock(uuid, numeric, text, uuid, uuid);
drop function if exists public.return_order_stock(uuid, text);
drop function if exists public.release_order_stock(uuid, text);
drop function if exists public.confirm_order_stock(uuid);
drop function if exists public.reserve_order_stock(uuid);
drop function if exists public.apply_stock_movement(uuid, stock_movement_type, numeric, uuid, numeric, text, uuid, text, uuid);

drop trigger if exists stock_movements_no_update on public.stock_movements;
drop function if exists public.stock_movements_append_only();

-- Only drop the tables when the ledger holds nothing but opening balances.
do $$
begin
  if exists (
    select 1 from public.stock_movements where type <> 'opening_balance'
  ) then
    raise exception 'refusing to drop ledger: non-opening movements exist';
  end if;
end $$;

drop table if exists public.stock_movements;
drop table if exists public.stock_levels;

drop trigger if exists warehouses_keep_default on public.warehouses;
drop function if exists public.warehouses_guard_default();
drop trigger if exists set_warehouses_updated_at on public.warehouses;
drop table if exists public.warehouses;

alter table public.products drop constraint if exists products_fulfillment_mode_check;
alter table public.products drop column if exists fulfillment_mode;

drop type if exists stock_movement_type;

commit;
