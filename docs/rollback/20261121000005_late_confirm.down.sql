-- Rollback for 20261121000005_late_confirm.sql
--
-- Puts `confirm_order_stock` back to the version from
-- 20261121000003_reserve_guard.sql: a released reservation is released again
-- (and therefore refused) instead of being sold as a late confirmation.
-- No data or column is touched.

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
