-- Phase 1 opening balance (EXPAND step) — design only, not applied by the agent.
--
-- Copies the current `products.stock` into the ledger as one `opening_balance`
-- movement per product, upserts `stock_levels`, then refuses to commit unless
-- the cache and the ledger agree exactly.
--
-- Safe to re-run: a product that already has an opening_balance row is skipped,
-- and a level row with a live reservation is never overwritten (the assertion
-- then fails so a human looks at it instead of silently changing stock).
--
-- Apply on staging in a maintenance window (orders paused) right after
-- 20261120000001_inventory_core.sql.
-- Rollback: docs/rollback/20261120000002_inventory_opening_balance.down.sql

do $$
declare
  v_warehouse uuid;
  v_bad int;
  v_cache numeric;
  v_ledger numeric;
  v_movements numeric;
begin
  select id into v_warehouse
    from public.warehouses
   where is_default and is_active
   order by created_at
   limit 1;

  if v_warehouse is null then
    raise exception 'opening_balance_no_default_warehouse';
  end if;

  -- 1) One opening movement per product, from the current cache.
  insert into public.stock_movements (warehouse_id, product_id, type, quantity, ref_type, reason)
  select v_warehouse,
         p.id,
         'opening_balance',
         p.stock,
         'opening_balance',
         'Opening balance from products.stock'
    from public.products p
   where p.stock > 0
     and not exists (
       select 1
         from public.stock_movements m
        where m.type = 'opening_balance'
          and m.product_id = p.id
          and m.warehouse_id = v_warehouse
     );

  -- 2) Mirror the cache into stock_levels.
  insert into public.stock_levels (warehouse_id, product_id, on_hand, reserved)
  select v_warehouse, p.id, p.stock, 0
    from public.products p
  on conflict (warehouse_id, product_id) do update
     set on_hand = excluded.on_hand,
         updated_at = now()
   where public.stock_levels.reserved = 0;

  -- 3) Assertions: any mismatch aborts the whole migration.
  select count(*)
    into v_bad
    from public.stock_levels
   where reserved <> 0;
  if v_bad > 0 then
    raise exception 'opening_balance_reserved_not_zero:%', v_bad;
  end if;

  select count(*)
    into v_bad
    from public.products p
   where p.stock <> greatest(0, floor(coalesce((
           select sum(sl.on_hand - sl.reserved)
             from public.stock_levels sl
            where sl.product_id = p.id
         ), 0)));
  if v_bad > 0 then
    raise exception 'opening_balance_cache_mismatch:%', v_bad;
  end if;

  select coalesce(sum(stock), 0) into v_cache from public.products;
  select coalesce(sum(on_hand - reserved), 0) into v_ledger from public.stock_levels;
  if v_cache <> v_ledger then
    raise exception 'opening_balance_totals_mismatch cache=% ledger=%', v_cache, v_ledger;
  end if;

  select coalesce(sum(quantity), 0)
    into v_movements
    from public.stock_movements
   where type = 'opening_balance'
     and warehouse_id = v_warehouse;
  if v_movements <> v_ledger then
    raise exception 'opening_balance_ledger_mismatch movements=% levels=%', v_movements, v_ledger;
  end if;

  raise notice 'opening balance ok: products=% cache=% ledger=%',
    (select count(*) from public.products), v_cache, v_ledger;
end $$;
