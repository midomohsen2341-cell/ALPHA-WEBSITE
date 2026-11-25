-- Phase 1 hardening — create or replace only; migrations 1, 2 and 3 are untouched.
--
-- A payment can land after its 30-minute hold was already released: the hold
-- expired, the customer cancelled, or a failed-payment webhook ran first. The
-- money is real, so the sale is legitimate — but `confirm_order_stock` from
-- migration 20261121000003 still released the (now absent) hold before selling,
-- which raised `insufficient_reserved` and dropped the sale.
--
-- Two legitimate late-payment outcomes:
--
--   * free stock covers the order  -> sell it, and return `late_confirm: true`
--     so the webhook can audit the fact that the hold was gone;
--   * free stock does not cover it -> refuse with `insufficient_stock` and write
--     NO movement, so the paid order is visible for manual review instead of
--     overselling or silently vanishing.
--
-- "Free stock" is the level of the same warehouse `apply_stock_movement` sells
-- from (the default warehouse): on_hand - reserved. Both decisions are made for
-- every product before the first movement is written, so a partially covered
-- multi-line order writes nothing at all.
--
-- Rollback: docs/rollback/20261121000005_late_confirm.down.sql

create or replace function public.confirm_order_stock(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_item record;
  v_last text;
  v_late boolean := false;
  v_warehouse uuid;
  v_on_hand numeric;
  v_reserved numeric;
begin
  select id, stock_committed into v_order
    from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'order_not_found');
  end if;
  if v_order.stock_committed then
    return jsonb_build_object('ok', true, 'idempotent', true);
  end if;

  select id into v_warehouse
    from public.warehouses
   where is_default and is_active
   order by created_at
   limit 1;

  -- Pass 1: decide every line and validate late confirmations. Nothing is
  -- written until the whole order is known to be sellable.
  for v_item in
    select product_id, sum(quantity)::numeric as quantity
      from public.order_items
     where order_id = p_order_id
       and product_id is not null
     group by product_id
     order by product_id
  loop
    select m.type into v_last
      from public.stock_movements m
     where m.ref_type = 'order'
       and m.ref_id = p_order_id
       and m.product_id = v_item.product_id
       and m.type in ('reserve', 'release', 'sale')
     order by m.created_at desc, m.id desc
     limit 1;

    -- Already sold for this product (a partly applied order, or a replay that
    -- lost the `stock_committed` race).
    if v_last = 'sale' then
      continue;
    end if;

    -- A live hold is the ordinary path: release it, then sell.
    if v_last = 'reserve' then
      continue;
    end if;

    -- No live hold (`release` or `none`): late payment. Sell only free stock.
    v_late := true;
    v_on_hand := 0;
    v_reserved := 0;
    if v_warehouse is not null then
      select coalesce(sum(sl.on_hand), 0), coalesce(sum(sl.reserved), 0)
        into v_on_hand, v_reserved
        from public.stock_levels sl
       where sl.warehouse_id = v_warehouse
         and sl.product_id = v_item.product_id;
    end if;

    if (v_on_hand - v_reserved) < v_item.quantity then
      return jsonb_build_object(
        'ok', false,
        'error', 'insufficient_stock',
        'late_confirm', true,
        'product_id', v_item.product_id
      );
    end if;
  end loop;

  -- Pass 2: apply. `sale` is guarded by `apply_stock_movement` itself.
  for v_item in
    select product_id, sum(quantity)::numeric as quantity
      from public.order_items
     where order_id = p_order_id
       and product_id is not null
     group by product_id
     order by product_id
  loop
    select m.type into v_last
      from public.stock_movements m
     where m.ref_type = 'order'
       and m.ref_id = p_order_id
       and m.product_id = v_item.product_id
       and m.type in ('reserve', 'release', 'sale')
     order by m.created_at desc, m.id desc
     limit 1;

    if v_last = 'sale' then
      continue;
    end if;

    if v_last = 'reserve' then
      perform public.apply_stock_movement(
        v_item.product_id, 'release', v_item.quantity, null, null,
        'order', p_order_id, 'Reservation released on confirmation', null
      );
    end if;

    perform public.apply_stock_movement(
      v_item.product_id, 'sale', v_item.quantity, null, null,
      'order', p_order_id,
      case when v_late then 'Order confirmed without a live reservation (late payment)'
           else 'Order confirmed' end,
      null
    );
  end loop;

  update public.orders
     set stock_committed = true, updated_at = now()
   where id = p_order_id;

  return jsonb_build_object('ok', true, 'idempotent', false, 'late_confirm', v_late);
exception when others then
  return jsonb_build_object('ok', false, 'error', SQLERRM, 'late_confirm', v_late);
end;
$$;
