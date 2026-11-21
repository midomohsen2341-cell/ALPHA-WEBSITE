-- ROLLBACK for 20261120000002_inventory_opening_balance.sql — do NOT run automatically.
--
-- Removes the opening rows only. `products.stock` is untouched (it was the
-- source, not the target), so the storefront keeps the same numbers.
-- Refuses when later movements exist, because deleting opening balances would
-- make the ledger disagree with the cache from then on.

begin;

do $$
begin
  if exists (
    select 1 from public.stock_movements where type <> 'opening_balance'
  ) then
    raise exception 'refusing to delete opening balances: later movements exist';
  end if;
end $$;

alter table public.stock_movements disable trigger stock_movements_no_update;

delete from public.stock_movements where type = 'opening_balance';

update public.stock_levels
   set on_hand = 0,
       reserved = 0,
       updated_at = now();

alter table public.stock_movements enable trigger stock_movements_no_update;

commit;
