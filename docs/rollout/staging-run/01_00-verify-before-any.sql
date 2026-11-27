-- EXPECTED ON STAGING: FAIL by design (rows 2, 3, 10) — READ ONLY — order 1/13
-- READ-ONLY. Production preconditions before any inventory migration.
--
-- Run in the Supabase SQL Editor on the PRODUCTION project.
-- This file is a single statement on purpose: the SQL Editor only shows the
-- result of the last statement, so one statement = one complete checklist.
--
-- expected = the value that must hold before applying migration 1.
-- 'INFO' rows are baselines to write down, not pass/fail gates.

select n, check_name, expected, actual,
       case when expected = actual then 'PASS'
            when expected = 'INFO' then 'INFO'
            else 'FAIL' end as status
from (
  values
  (1,  'base tables present (products, categories, orders, order_items, payment_events, settings, shipping_rates)',
       '7',
       (select count(*)::text
          from (values ('products'),('categories'),('orders'),('order_items'),
                       ('payment_events'),('settings'),('shipping_rates')) v(t)
         where to_regclass('public.' || v.t) is not null)),

  (2,  'inventory objects absent (warehouses, stock_levels, stock_movements)',
       '0',
       (select count(*)::text
          from (values ('warehouses'),('stock_levels'),('stock_movements')) v(t)
         where to_regclass('public.' || v.t) is not null)),

  (3,  'products.fulfillment_mode absent (added by migration 1)',
       '0',
       (select count(*)::text from information_schema.columns
         where table_schema = 'public' and table_name = 'products'
           and column_name = 'fulfillment_mode')),

  (4,  'function public.set_updated_at() present (migration 1 reuses it)',
       '1',
       (select count(*)::text from pg_proc
         where pronamespace = 'public'::regnamespace and proname = 'set_updated_at')),

  (5,  'function public.can_manage_content() present (migration 1 policies)',
       '1',
       (select count(*)::text from pg_proc
         where pronamespace = 'public'::regnamespace and proname = 'can_manage_content')),

  (6,  'orders columns present (stock_committed, cancel_requested, notes)',
       '3',
       (select count(*)::text from information_schema.columns
         where table_schema = 'public' and table_name = 'orders'
           and column_name in ('stock_committed','cancel_requested','notes'))),

  (7,  'order_items.product_id present (ledger references it)',
       '1',
       (select count(*)::text from information_schema.columns
         where table_schema = 'public' and table_name = 'order_items'
           and column_name = 'product_id')),

  (8,  'products.stock is integer',
       '1',
       (select count(*)::text from information_schema.columns
         where table_schema = 'public' and table_name = 'products'
           and column_name = 'stock' and data_type = 'integer')),

  (9,  'order_items.quantity is integer',
       '1',
       (select count(*)::text from information_schema.columns
         where table_schema = 'public' and table_name = 'order_items'
           and column_name = 'quantity' and data_type = 'integer')),

  (10, 'type stock_movement_type absent (created by migration 1)',
       '0',
       (select count(*)::text from pg_type
         where typname = 'stock_movement_type' and typnamespace = 'public'::regnamespace)),

  (11, 'products with stock < 0',
       '0',
       (select count(*)::text from public.products where stock < 0)),

  (12, 'products with stock null',
       '0',
       (select count(*)::text from public.products where stock is null)),

  (13, 'products count (baseline)',
       'INFO',
       (select count(*)::text from public.products)),

  (14, 'sum(products.stock) (baseline for the post-apply reconcile)',
       'INFO',
       (select coalesce(sum(stock), 0)::text from public.products)),

  (15, 'database size (Free plan: backups below must fit the 500 MB limit)',
       'INFO',
       pg_size_pretty(pg_database_size(current_database()))),

  (16, 'shipping_rates rows with a blank (not null) city — migration 4 territory',
       'INFO',
       (select count(*)::text from public.shipping_rates
         where city is not null and btrim(city) = '')),

  (17, 'shipping_rates duplicate governorate-level rows (city is null) — migration 4 territory',
       'INFO',
       (select coalesce(sum(n - 1), 0)::text
          from (select governorate, count(*) as n
                  from public.shipping_rates
                 where city is null
                 group by governorate) d)),

  (18, 'shipping_rates governorate-level rows (city is null)',
       'INFO',
       (select count(*)::text from public.shipping_rates where city is null))
) as t(n, check_name, expected, actual)
order by n;
