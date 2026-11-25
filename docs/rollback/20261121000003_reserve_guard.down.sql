-- ROLLBACK for 20261121000003_reserve_guard.sql — do NOT run automatically.
--
-- Restores the four order wrappers exactly as they shipped in
-- 20261120000001_inventory_core.sql: one movement per order line, no guard
-- against a released reservation.
--
-- This puts the silent-no-op bug back (a second reserve after a release reports
-- `ok` without holding anything). Only run it when the flag is off and the
-- reservation path is known to be unused, or when the new functions themselves
-- are the problem and you need the previous behaviour while you investigate.
--
-- `stock_movements.created_by` is deliberately NOT dropped: it is additive, it
-- is part of the audit trail, and the down migration of 20261120000001 is the
-- only place that removes the table.
--
-- Run inside one session, after stopping checkout traffic.

begin;

create or replace function public.reserve_order_stock(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
begin
  select id into v_order from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'order_not_found');
  end if;

  for v_item in
    select product_id, quantity, product_slug
      from public.order_items
     where order_id = p_order_id
       and product_id is not null
     order by product_id
  loop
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
    select product_id, quantity, product_slug
      from public.order_items
     where order_id = p_order_id
       and product_id is not null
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

create or replace function public.release_order_stock(p_order_id uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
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
    select oi.product_id, oi.quantity
      from public.order_items oi
     where oi.order_id = p_order_id
       and oi.product_id is not null
       and exists (
         select 1 from public.stock_movements m
          where m.type = 'reserve' and m.ref_type = 'order'
            and m.ref_id = p_order_id and m.product_id = oi.product_id
       )
     order by oi.product_id
  loop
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
    select product_id, quantity
      from public.order_items
     where order_id = p_order_id
       and product_id is not null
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

commit;
