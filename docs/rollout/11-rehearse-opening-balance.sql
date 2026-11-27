-- STAGING ONLY. Rehearse 20261120000002_inventory_opening_balance.sql.
--
-- Why this exists: on staging the ledger holds ~210 movements and **none** of
-- type 'opening_balance', so migration 2 has never run against the one state it
-- was written for — products with stock, an empty ledger. Nothing else covers
-- that path: `src/lib/inventory/ledger.test.ts` tests the TypeScript mirror of
-- `apply_stock_movement`, `commerce.test.ts`/`concurrency.test.ts` exercise the
-- reserve/confirm RPCs, `scripts/staging-e2e.mjs` never mentions an opening
-- balance, and `06-verify-after-migration-2.sql` reads the result of a run that
-- already happened. `06` rows 1, 3 and 7 FAIL by design precisely because this
-- path was never exercised here.
--
-- What it does: builds an isolated schema `ledger_rehearsal` holding empty
-- structural copies of `products`, `warehouses`, `stock_levels` and
-- `stock_movements`; seeds one MAIN warehouse and three products (stock 7, 3 and
-- 0); checks the empty-ledger precondition; runs migration 2's body against the
-- copies; then asserts the outcome per product, not just in total.
--
-- Nothing in `public` is touched: the copies carry structure only, and every
-- insert lands in `ledger_rehearsal`. The script is one transaction that ends in
-- `rollback;`, so the schema and all rows disappear. **Do not change the last
-- line to `commit;`** — that would create a stray schema, not damage data, but
-- it would also make the rehearsal look like an applied migration.
--
-- PASS = the script finishes without an error. The last NOTICE repeats the
-- numbers (`opening balance rehearsal ok: products=3 openings=2 cache=10
-- ledger=10 reserved=0`). Any failed assertion raises and aborts the whole
-- transaction, so a failed rehearsal also leaves nothing behind. There is no
-- result grid on purpose: the SQL Editor only shows the last statement, and the
-- last statement has to be `rollback`.
--
-- The DO block is migration 2's body with `public.` replaced by
-- `ledger_rehearsal.`. It is a copy, not an include: if migration 2 changes,
-- update this file in the same commit or the rehearsal drifts from what
-- production will run.
--
-- Never on production: the production run of migration 2 *is* the real test, and
-- this file's value there is zero.

begin;

drop schema if exists ledger_rehearsal cascade;
create schema ledger_rehearsal;

create table ledger_rehearsal.products        (like public.products        including all);
create table ledger_rehearsal.warehouses      (like public.warehouses      including all);
create table ledger_rehearsal.stock_levels    (like public.stock_levels    including all);
create table ledger_rehearsal.stock_movements (like public.stock_movements including all);

insert into ledger_rehearsal.warehouses (id, code, name, is_default, is_active)
values ('00000000-0000-0000-0000-0000000000a1', 'MAIN',
        '{"en":"Rehearsal MAIN"}'::jsonb, true, true);

-- Two stocked products and one empty one: the second proves the `stock > 0`
-- filter, not just that rows were inserted. The category id is a placeholder —
-- `like ... including all` does not copy foreign keys, so no category row is
-- needed in the rehearsal schema.
insert into ledger_rehearsal.products (id, category_id, slug, name, price, stock)
values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c0',
   'rehearsal-opening-a',    '{"en":"Rehearsal A"}'::jsonb,    10, 7),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000c0',
   'rehearsal-opening-b',    '{"en":"Rehearsal B"}'::jsonb,    10, 3),
  ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000c0',
   'rehearsal-opening-zero', '{"en":"Rehearsal zero"}'::jsonb, 10, 0);

-- Precondition: the same empty-ledger state 04-verify-before-opening-balance.sql
-- gates on (rows 3 and 4), which staging itself can no longer provide.
do $$
begin
  if (select count(*) from ledger_rehearsal.stock_movements) <> 0 then
    raise exception 'rehearsal_precondition_movements_not_empty:%',
      (select count(*) from ledger_rehearsal.stock_movements);
  end if;
  if (select count(*) from ledger_rehearsal.stock_levels) <> 0 then
    raise exception 'rehearsal_precondition_levels_not_empty:%',
      (select count(*) from ledger_rehearsal.stock_levels);
  end if;
  if (select count(*) from ledger_rehearsal.products where stock > 0) <> 2 then
    raise exception 'rehearsal_precondition_stocked_products:%',
      (select count(*) from ledger_rehearsal.products where stock > 0);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- The body of 20261120000002_inventory_opening_balance.sql, verbatim except for
-- the schema. Same steps, same order, same assertions, same exception names.
-- ---------------------------------------------------------------------------
do $$
declare
  v_warehouse uuid;
  v_bad int;
  v_cache numeric;
  v_ledger numeric;
  v_movements numeric;
begin
  select id into v_warehouse
    from ledger_rehearsal.warehouses
   where is_default and is_active
   order by created_at
   limit 1;

  if v_warehouse is null then
    raise exception 'opening_balance_no_default_warehouse';
  end if;

  -- 1) One opening movement per product, from the current cache.
  insert into ledger_rehearsal.stock_movements (warehouse_id, product_id, type, quantity, ref_type, reason)
  select v_warehouse,
         p.id,
         'opening_balance',
         p.stock,
         'opening_balance',
         'Opening balance from products.stock'
    from ledger_rehearsal.products p
   where p.stock > 0
     and not exists (
       select 1
         from ledger_rehearsal.stock_movements m
        where m.type = 'opening_balance'
          and m.product_id = p.id
          and m.warehouse_id = v_warehouse
     );

  -- 2) Mirror the cache into stock_levels.
  insert into ledger_rehearsal.stock_levels (warehouse_id, product_id, on_hand, reserved)
  select v_warehouse, p.id, p.stock, 0
    from ledger_rehearsal.products p
  on conflict (warehouse_id, product_id) do update
     set on_hand = excluded.on_hand,
         updated_at = now()
   where ledger_rehearsal.stock_levels.reserved = 0;

  -- 3) Assertions: any mismatch aborts the whole migration.
  select count(*)
    into v_bad
    from ledger_rehearsal.stock_levels
   where reserved <> 0;
  if v_bad > 0 then
    raise exception 'opening_balance_reserved_not_zero:%', v_bad;
  end if;

  select count(*)
    into v_bad
    from ledger_rehearsal.products p
   where p.stock <> greatest(0, floor(coalesce((
           select sum(sl.on_hand - sl.reserved)
             from ledger_rehearsal.stock_levels sl
            where sl.product_id = p.id
         ), 0)));
  if v_bad > 0 then
    raise exception 'opening_balance_cache_mismatch:%', v_bad;
  end if;

  select coalesce(sum(stock), 0) into v_cache from ledger_rehearsal.products;
  select coalesce(sum(on_hand - reserved), 0) into v_ledger from ledger_rehearsal.stock_levels;
  if v_cache <> v_ledger then
    raise exception 'opening_balance_totals_mismatch cache=% ledger=%', v_cache, v_ledger;
  end if;

  select coalesce(sum(quantity), 0)
    into v_movements
    from ledger_rehearsal.stock_movements
   where type = 'opening_balance'
     and warehouse_id = v_warehouse;
  if v_movements <> v_ledger then
    raise exception 'opening_balance_ledger_mismatch movements=% levels=%', v_movements, v_ledger;
  end if;

  raise notice 'migration 2 body ok: products=% cache=% ledger=%',
    (select count(*) from ledger_rehearsal.products), v_cache, v_ledger;
end $$;

-- ---------------------------------------------------------------------------
-- Assertions migration 2 does not make, which are the point of the rehearsal:
-- per product rather than in total, and covering the zero-stock case.
-- ---------------------------------------------------------------------------
do $$
declare
  v_warehouse uuid;
  v_bad int;
  v_cache numeric;
  v_ledger numeric;
  v_openings numeric;
  v_reserved numeric;
begin
  select id into v_warehouse
    from ledger_rehearsal.warehouses
   where is_default and is_active
   order by created_at
   limit 1;

  -- Exactly one opening movement per stocked product.
  select count(*)
    into v_bad
    from ledger_rehearsal.products p
   where p.stock > 0
     and (select count(*)
            from ledger_rehearsal.stock_movements m
           where m.type = 'opening_balance'
             and m.ref_type = 'opening_balance'
             and m.product_id = p.id
             and m.warehouse_id = v_warehouse) <> 1;
  if v_bad > 0 then
    raise exception 'rehearsal_opening_count_not_one:%', v_bad;
  end if;

  -- That movement's quantity is the cache it was copied from.
  select count(*)
    into v_bad
    from ledger_rehearsal.products p
    join ledger_rehearsal.stock_movements m
      on m.product_id = p.id
     and m.type = 'opening_balance'
     and m.warehouse_id = v_warehouse
   where m.quantity <> p.stock;
  if v_bad > 0 then
    raise exception 'rehearsal_opening_quantity_mismatch:%', v_bad;
  end if;

  -- A product with no stock gets no opening movement.
  select count(*)
    into v_bad
    from ledger_rehearsal.stock_movements m
    join ledger_rehearsal.products p on p.id = m.product_id
   where m.type = 'opening_balance'
     and p.stock = 0;
  if v_bad > 0 then
    raise exception 'rehearsal_opening_for_zero_stock:%', v_bad;
  end if;

  -- One level row per product, on_hand = cache, reserved = 0.
  select count(*)
    into v_bad
    from ledger_rehearsal.products p
    left join ledger_rehearsal.stock_levels sl
      on sl.product_id = p.id
     and sl.warehouse_id = v_warehouse
   where sl.product_id is null
      or sl.on_hand <> p.stock
      or sl.reserved <> 0;
  if v_bad > 0 then
    raise exception 'rehearsal_level_mismatch:%', v_bad;
  end if;

  -- Totals, the numbers 06 rows 6–9 read after the real run.
  select coalesce(sum(stock), 0) into v_cache from ledger_rehearsal.products;
  select coalesce(sum(on_hand - reserved), 0) into v_ledger from ledger_rehearsal.stock_levels;
  select coalesce(sum(quantity), 0) into v_openings
    from ledger_rehearsal.stock_movements
   where type = 'opening_balance';
  select coalesce(sum(reserved), 0) into v_reserved from ledger_rehearsal.stock_levels;

  if v_cache <> 10 or v_ledger <> 10 or v_openings <> 10 or v_reserved <> 0 then
    raise exception 'rehearsal_totals cache=% ledger=% openings=% reserved=%',
      v_cache, v_ledger, v_openings, v_reserved;
  end if;
  if (select count(*) from ledger_rehearsal.stock_movements) <> 2 then
    raise exception 'rehearsal_movement_count:%',
      (select count(*) from ledger_rehearsal.stock_movements);
  end if;

  raise notice 'opening balance rehearsal ok: products=% openings=% cache=% ledger=% reserved=%',
    (select count(*) from ledger_rehearsal.products), v_openings, v_cache, v_ledger, v_reserved;
end $$;

rollback;
