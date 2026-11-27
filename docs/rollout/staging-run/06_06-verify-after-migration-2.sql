-- EXPECTED ON STAGING: rows 1, 3 and 7 FAIL by design (staging products were created after migration 2); rows 2, 4, 5 PASS; 8-9 INFO — READ ONLY — order 6/13
-- READ-ONLY. Verify 20261120000002_inventory_opening_balance.sql.
--
-- Migration 2 already raises if the cache and the ledger disagree; this file is
-- the independent re-read afterwards. Run it right after the migration, before
-- any deploy.

select n, check_name, expected, actual,
       case when expected = actual then 'PASS'
            when expected = 'INFO' then 'INFO'
            -- Rows 6 and 7 compare sums of numeric columns, and row 4 compares
            -- 0 against the sum of reserved: numeric keeps the column's scale,
            -- so '0' and '0.000' are the same number and must not FAIL as text.
            when expected ~ '^-?[0-9]+(\.[0-9]+)?$'
             and actual ~ '^-?[0-9]+(\.[0-9]+)?$'
             and expected::numeric = actual::numeric then 'PASS'
            else 'FAIL' end as status
from (
  values
  (1, 'opening_balance movements == products with stock > 0',
       (select count(*)::text from public.products where stock > 0),
       (select count(*)::text from public.stock_movements where type = 'opening_balance')),

  (2, 'stock_levels rows == products rows',
       (select count(*)::text from public.products),
       (select count(*)::text from public.stock_levels)),

  (3, 'products with stock > 0 and no opening movement',
       '0',
       (select count(*)::text
          from public.products p
         where p.stock > 0
           and not exists (select 1 from public.stock_movements m
                            where m.type = 'opening_balance' and m.product_id = p.id))),

  (4, 'total reserved across stock_levels',
       '0',
       (select coalesce(sum(reserved), 0)::text from public.stock_levels)),

  (5, 'products whose cache != floor(on_hand - reserved)',
       '0',
       (select count(*)::text
          from public.products p
          left join (select product_id, sum(on_hand) as on_hand, sum(reserved) as reserved
                       from public.stock_levels group by product_id) l
            on l.product_id = p.id
         where p.stock <> greatest(0, floor(coalesce(l.on_hand, 0) - coalesce(l.reserved, 0))))),

  (6, 'sum(products.stock) == ledger available total',
       (select coalesce(sum(stock), 0)::text from public.products),
       (select greatest(0, floor(coalesce(sum(on_hand - reserved), 0)))::text from public.stock_levels)),

  (7, 'sum(opening movements) == sum(on_hand)',
       (select coalesce(sum(on_hand), 0)::text from public.stock_levels),
       (select coalesce(sum(quantity), 0)::text from public.stock_movements where type = 'opening_balance')),

  (8, 'total cache (baseline from 00-verify-before-any.sql)',
       'INFO',
       (select coalesce(sum(stock), 0)::text from public.products)),

  (9, 'total ledger available',
       'INFO',
       (select coalesce(sum(on_hand - reserved), 0)::text from public.stock_levels))
) as t(n, check_name, expected, actual)
order by n;
