-- ROLLBACK for 20261120000001_inventory_core.sql — do NOT run automatically.
--
-- Only valid while the application still writes through the old paths and the
-- ledger has never been used as the source of truth (i.e. before the
-- INVENTORY_LEDGER flag is turned on in production). Once movements are real,
-- rolling back loses history: restore from a branch/backup instead.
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
