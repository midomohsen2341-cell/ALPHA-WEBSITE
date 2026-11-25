-- Phase 1 hardening — create or replace only; migrations 1 and 2 are untouched.
--
-- Two defects found by the staging E2E run (2026-11-21):
--
--  1. `reserve_order_stock` reported `ok` after a reservation had already been
--     released. The replayed `reserve` hit the idempotency index
--     `(type, ref_id, product_id)` in `apply_stock_movement`, which returned the
--     OLD movement id without reserving anything. The caller then believed the
--     units were held, and `confirm_order_stock` could sell stock it did not
--     hold. A released reservation is now a hard error
--     (`reservation_already_released`), and a committed order refuses to be
--     reserved again (`already_committed`).
--
--  2. Every order wrapper looped over `order_items` line by line. The same
--     product twice in one order therefore produced one `reserve` for the first
--     line and a silent idempotent no-op for the second, so only part of the
--     order was held. Each wrapper now aggregates `sum(quantity)` per
--     `product_id` first (the same key the idempotency index uses).
--
-- `stock_movements.created_by` already exists (migration 20261120000001) and is
-- already passed by `adjustStock` / `updateStockAction` / the CSV import; the
-- `add column if not exists` below only makes this file safe to run on a
-- database where that column was applied by an older revision.
--
-- Apply on staging after 20261120000002.
-- Rollback: docs/rollback/20261121000003_reserve_guard.down.sql

alter table public.stock_movements
  add column if not exists created_by uuid references auth.users(id) on delete set null;

/* -------------------------------------------------------------------------- */
/* 1. Reserve: one movement per product, refuse a released reservation        */
/* -------------------------------------------------------------------------- */

create or replace function public.reserve_order_stock(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
  v_last text;
begin
  select id, stock_committed into v_order
    from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'order_not_found');
  end if;
  if v_order.stock_committed then
    return jsonb_build_object('ok', false, 'error', 'already_committed');
  end if;

  for v_item in
    select product_id, sum(quantity)::numeric as quantity
      from public.order_items
     where order_id = p_order_id
       and product_id is not null
     group by product_id
     order by product_id
  loop
    -- The last reservation event for this (order, product). `apply_stock_movement`
    -- would answer a replay with the old movement id and change nothing, which is
    -- exactly the silent `ok` this guard removes.
    select m.type into v_last
      from public.stock_movements m
     where m.ref_type = 'order'
       and m.ref_id = p_order_id
       and m.product_id = v_item.product_id
       and m.type in ('reserve', 'release', 'sale')
     order by m.created_at desc, m.id desc
     limit 1;

    if v_last = 'release' then
      return jsonb_build_object(
        'ok', false,
        'error', 'reservation_already_released',
        'product_id', v_item.product_id
      );
    end if;
    if v_last = 'sale' then
      return jsonb_build_object(
        'ok', false,
        'error', 'already_committed',
        'product_id', v_item.product_id
      );
    end if;

    perform public.apply_stock_movement(
      v_item.product_id, 'reserve', v_item.quantity, null, null,
      'order', p_order_id, 'Order reservation', null
    );
  end loop;

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', SQLERRM);
end;
$$;

/* -------------------------------------------------------------------------- */
/* 2. Confirm: same aggregation, so a 2-line order releases what it reserved  */
/* -------------------------------------------------------------------------- */

create or replace function public.confirm_order_stock(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
  v_reserved boolean;
begin
  select id, stock_committed into v_order
    from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'order_not_found');
  end if;
  if v_order.stock_committed then
    return jsonb_build_object('ok', true, 'idempotent', true);
  end if;

  for v_item in
    select product_id, sum(quantity)::numeric as quantity
      from public.order_items
     where order_id = p_order_id
       and product_id is not null
     group by product_id
     order by product_id
  loop
    select exists (
      select 1 from public.stock_movements
       where type = 'reserve' and ref_type = 'order' and ref_id = p_order_id
         and product_id = v_item.product_id
    ) into v_reserved;

    if v_reserved then
      perform public.apply_stock_movement(
        v_item.product_id, 'release', v_item.quantity, null, null,
        'order', p_order_id, 'Reservation released on confirmation', null
      );
    end if;

    perform public.apply_stock_movement(
      v_item.product_id, 'sale', v_item.quantity, null, null,
      'order', p_order_id, 'Order confirmed', null
    );
  end loop;

  update public.orders
     set stock_committed = true, updated_at = now()
   where id = p_order_id;

  return jsonb_build_object('ok', true, 'idempotent', false);
exception when others then
  return jsonb_build_object('ok', false, 'error', SQLERRM);
end;
$$;

/* -------------------------------------------------------------------------- */
/* 3. Release: aggregate, and stay a no-op when it already ran                */
/* -------------------------------------------------------------------------- */

create or replace function public.release_order_stock(p_order_id uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
  v_last text;
begin
  select id, stock_committed into v_order
    from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'order_not_found');
  end if;
  if v_order.stock_committed then
    return jsonb_build_object('ok', false, 'error', 'already_committed');
  end if;

  for v_item in
    select oi.product_id, sum(oi.quantity)::numeric as quantity
      from public.order_items oi
     where oi.order_id = p_order_id
       and oi.product_id is not null
       and exists (
         select 1 from public.stock_movements m
          where m.type = 'reserve' and m.ref_type = 'order'
            and m.ref_id = p_order_id and m.product_id = oi.product_id
       )
     group by oi.product_id
     order by oi.product_id
  loop
    select m.type into v_last
      from public.stock_movements m
     where m.ref_type = 'order'
       and m.ref_id = p_order_id
       and m.product_id = v_item.product_id
       and m.type in ('reserve', 'release', 'sale')
     order by m.created_at desc, m.id desc
     limit 1;

    -- A second cancel must not raise `insufficient_reserved`.
    if v_last is null or v_last <> 'reserve' then
      continue;
    end if;

    perform public.apply_stock_movement(
      v_item.product_id, 'release', v_item.quantity, null, null,
      'order', p_order_id, coalesce(nullif(trim(p_reason), ''), 'Reservation released'), null
    );
  end loop;

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', SQLERRM);
end;
$$;

/* -------------------------------------------------------------------------- */
/* 4. Return: aggregate as well, so two lines are returned once               */
/* -------------------------------------------------------------------------- */

create or replace function public.return_order_stock(p_order_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then
    return jsonb_build_object('ok', false, 'error', 'reason_required');
  end if;

  select id, stock_committed into v_order
    from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'order_not_found');
  end if;
  if not v_order.stock_committed then
    return jsonb_build_object('ok', false, 'error', 'not_committed');
  end if;

  for v_item in
    select product_id, sum(quantity)::numeric as quantity
      from public.order_items
     where order_id = p_order_id
       and product_id is not null
     group by product_id
     order by product_id
  loop
    perform public.apply_stock_movement(
      v_item.product_id, 'sale_return', v_item.quantity, null, null,
      'order', p_order_id, trim(p_reason), null
    );
  end loop;

  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'error', SQLERRM);
end;
$$;
