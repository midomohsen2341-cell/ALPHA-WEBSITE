-- EXPECTED ON STAGING: PASS (rows 1-9 PASS, row 10 INFO) — READ ONLY — order 7/13
-- READ-ONLY. Verify 20261121000003_reserve_guard.sql.
--
-- Checks the two fixes are really in the installed function bodies:
--   * a released reservation is refused instead of reporting a silent `ok`;
--   * each wrapper aggregates per product, so a two-line order holds/returns
--     the full quantity.

select n, check_name, expected, actual,
       case when expected = actual then 'PASS'
            when expected = 'INFO' then 'INFO'
            else 'FAIL' end as status
from (
  values
  (1, 'stock_movements.created_by column',
       '1',
       (select count(*)::text from information_schema.columns
         where table_schema = 'public' and table_name = 'stock_movements'
           and column_name = 'created_by')),

  (2, 'reserve_order_stock refuses a released hold',
       'true',
       (position('reservation_already_released' in
                 pg_get_functiondef('public.reserve_order_stock(uuid)'::regprocedure)) > 0)::text),

  (3, 'reserve_order_stock aggregates per product',
       'true',
       (position('group by product_id' in
                 pg_get_functiondef('public.reserve_order_stock(uuid)'::regprocedure)) > 0)::text),

  (4, 'reserve_order_stock refuses an already committed order',
       'true',
       (position('already_committed' in
                 pg_get_functiondef('public.reserve_order_stock(uuid)'::regprocedure)) > 0)::text),

  (5, 'release_order_stock skips anything whose last event is not a reserve',
       'true',
       (position('v_last <> ''reserve''' in
                 pg_get_functiondef('public.release_order_stock(uuid,text)'::regprocedure)) > 0)::text),

  (6, 'confirm_order_stock aggregates per product',
       'true',
       (position('group by product_id' in
                 pg_get_functiondef('public.confirm_order_stock(uuid)'::regprocedure)) > 0)::text),

  (7, 'return_order_stock aggregates per product',
       'true',
       (position('group by product_id' in
                 pg_get_functiondef('public.return_order_stock(uuid,text)'::regprocedure)) > 0)::text),

  (8, 'service_role can still execute reserve_order_stock',
       'true',
       has_function_privilege('service_role', 'public.reserve_order_stock(uuid)', 'EXECUTE')::text),

  (9, 'anon still cannot execute reserve_order_stock',
       'false',
       has_function_privilege('anon', 'public.reserve_order_stock(uuid)', 'EXECUTE')::text),

  (10, 'stock_movements rows (unchanged by this migration)',
       'INFO',
       (select count(*)::text from public.stock_movements))
) as t(n, check_name, expected, actual)
order by n;
