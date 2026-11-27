-- EXPECTED ON STAGING: STOP by design (rows 3, 4) — READ ONLY — order 4/13
-- READ-ONLY. Gate between migration 1 (core) and migration 2 (opening balance).
--
-- Migration 2 copies products.stock into the ledger and aborts if the ledger
-- already holds any non-opening movement, or if a level row carries a
-- reservation. Run this immediately after migration 1, with checkout paused,
-- and only continue when every gate row says PASS.

select n, check_name, expected, actual,
       case when expected = actual then 'PASS'
            when expected = 'INFO' then 'INFO'
            else 'STOP' end as status
from (
  values
  (1, 'default warehouses (MAIN must be the only one)',
       '1',
       (select count(*)::text from public.warehouses where is_default and is_active)),

  (2, 'warehouse rows',
       '1',
       (select count(*)::text from public.warehouses)),

  (3, 'stock_movements rows (opening balance has not run yet)',
       '0',
       (select count(*)::text from public.stock_movements)),

  (4, 'stock_levels rows (opening balance has not run yet)',
       '0',
       (select count(*)::text from public.stock_levels)),

  (5, 'products with stock > 0 (each will get one opening movement)',
       'INFO',
       (select count(*)::text from public.products where stock > 0)),

  (6, 'sum(products.stock) (must equal the ledger total migration 2 asserts)',
       'INFO',
       (select coalesce(sum(stock), 0)::text from public.products)),

  (7, 'orders created in the last 15 minutes (0 means checkout is really paused)',
       '0',
       (select count(*)::text from public.orders where created_at > now() - interval '15 minutes')),

  (8, 'pending online orders holding nothing yet (informational)',
       'INFO',
       (select count(*)::text from public.orders
         where status = 'pending' and payment_status = 'pending'
           and payment_method::text <> 'cod'))
) as t(n, check_name, expected, actual)
order by n;
