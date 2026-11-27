-- EXPECTED ON STAGING: PASS (rows 1-6 PASS, 7-8 INFO) — READ ONLY — order 8/13
-- READ-ONLY. Verify 20261121000005_late_confirm.sql.
--
-- The function must now decide the whole order before writing anything: a
-- payment that lands after its hold was released is either sold from free
-- stock (late_confirm = true) or refused with insufficient_stock, writing no
-- movement at all.

select n, check_name, expected, actual,
       case when expected = actual then 'PASS'
            when expected = 'INFO' then 'INFO'
            else 'FAIL' end as status
from (
  values
  (1, 'confirm_order_stock reports late_confirm',
       'true',
       (position('late_confirm' in
                 pg_get_functiondef('public.confirm_order_stock(uuid)'::regprocedure)) > 0)::text),

  (2, 'confirm_order_stock has the late-payment flag',
       'true',
       (position('v_late' in
                 pg_get_functiondef('public.confirm_order_stock(uuid)'::regprocedure)) > 0)::text),

  (3, 'confirm_order_stock refuses uncovered late payments',
       'true',
       (position('insufficient_stock' in
                 pg_get_functiondef('public.confirm_order_stock(uuid)'::regprocedure)) > 0)::text),

  (4, 'confirm_order_stock reads stock_levels (free-stock decision)',
       'true',
       (position('stock_levels' in
                 pg_get_functiondef('public.confirm_order_stock(uuid)'::regprocedure)) > 0)::text),

  (5, 'service_role can still execute confirm_order_stock',
       'true',
       has_function_privilege('service_role', 'public.confirm_order_stock(uuid)', 'EXECUTE')::text),

  (6, 'anon still cannot execute confirm_order_stock',
       'false',
       has_function_privilege('anon', 'public.confirm_order_stock(uuid)', 'EXECUTE')::text),

  (7, 'stock_movements rows (unchanged by this migration)',
       'INFO',
       (select count(*)::text from public.stock_movements)),

  (8, 'orders with stock_committed = true (unchanged by this migration)',
       'INFO',
       (select count(*)::text from public.orders where stock_committed))
) as t(n, check_name, expected, actual)
order by n;
