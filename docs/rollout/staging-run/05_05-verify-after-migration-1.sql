-- EXPECTED ON STAGING: PASS rows 1-21, FAIL by design on row 22 (asserts an empty ledger), rows 23-26 PASS only after migrations 7 and 8 — READ ONLY — order 5/13
-- READ-ONLY. Verify 20261120000001_inventory_core.sql after applying it.
--
-- One statement, because the SQL Editor only shows the last result.
-- Every gate row must say PASS before moving to migration 2.
--
-- Rows 23–24 are not migration 1's: they assert the grant lock on the legacy
-- `commit_order_stock` (20261127000007_lock_commit_order_stock.sql), which is
-- applied before this script. Before that lock they FAIL, because Supabase's
-- default privileges leave the SECURITY DEFINER RPC executable by `anon` and
-- `authenticated`; that FAIL is the finding, not a broken script.
--
-- Rows 25–26 are migration 8's
-- (`20261127000008_lock_increment_download_count.sql`): the same assertion for the
-- optional download-counter RPC. They read `false` on a database where
-- `20260501000008_download_counters.sql` was never applied — anon cannot execute
-- a function that does not exist — so the row is a real permission answer either
-- way, not a skip.

select n, check_name, expected, actual,
       case when expected = actual then 'PASS'
            when expected = 'INFO' then 'INFO'
            else 'FAIL' end as status
from (
  values
  (1,  'inventory tables exist (warehouses, stock_levels, stock_movements)',
       '3',
       (select count(*)::text
          from (values ('warehouses'),('stock_levels'),('stock_movements')) v(t)
         where to_regclass('public.' || v.t) is not null)),

  (2,  'warehouse rows',
       '1',
       (select count(*)::text from public.warehouses)),

  (3,  'MAIN is the default warehouse',
       '1',
       (select count(*)::text from public.warehouses where code = 'MAIN' and is_default)),

  (4,  'enum stock_movement_type labels',
       '8',
       (select count(*)::text from pg_enum where enumtypid = 'public.stock_movement_type'::regtype)),

  (5,  'products.fulfillment_mode exists',
       '1',
       (select count(*)::text from information_schema.columns
         where table_schema = 'public' and table_name = 'products'
           and column_name = 'fulfillment_mode' and is_nullable = 'NO')),

  (6,  'check constraint products_fulfillment_mode_check',
       '1',
       (select count(*)::text from pg_constraint
         where conname = 'products_fulfillment_mode_check' and conrelid = 'public.products'::regclass)),

  (7,  'unique partial index stock_movements_idempotent',
       '1',
       (select count(*)::text
          from pg_index i join pg_class c on c.oid = i.indexrelid
         where c.relname = 'stock_movements_idempotent' and i.indisunique)),

  (8,  'trigger stock_movements_no_update (append-only)',
       '1',
       (select count(*)::text from pg_trigger
         where tgname = 'stock_movements_no_update' and not tgisinternal)),

  (9,  'row level security enabled on the three tables',
       '3',
       (select count(*)::text from pg_class
         where relnamespace = 'public'::regnamespace
           and relname in ('warehouses','stock_levels','stock_movements')
           and relrowsecurity)),

  (10, 'staff SELECT policies',
       '3',
       (select count(*)::text from pg_policies
         where schemaname = 'public'
           and tablename in ('warehouses','stock_levels','stock_movements')
           and cmd = 'SELECT')),

  (11, 'anon has NO select on stock_movements',
       'false',
       has_table_privilege('anon', 'public.stock_movements', 'SELECT')::text),

  (12, 'authenticated has select on stock_movements',
       'true',
       has_table_privilege('authenticated', 'public.stock_movements', 'SELECT')::text),

  (13, 'authenticated has NO insert on stock_movements',
       'false',
       has_table_privilege('authenticated', 'public.stock_movements', 'INSERT')::text),

  (14, 'authenticated has NO insert on stock_levels',
       'false',
       has_table_privilege('authenticated', 'public.stock_levels', 'INSERT')::text),

  (15, 'service_role can read stock_movements',
       'true',
       has_table_privilege('service_role', 'public.stock_movements', 'SELECT')::text),

  (16, 'ledger functions present (distinct names)',
       '7',
       (select count(distinct proname)::text from pg_proc
         where pronamespace = 'public'::regnamespace
           and proname in ('apply_stock_movement','reserve_order_stock','confirm_order_stock',
                           'release_order_stock','return_order_stock','adjust_stock',
                           'release_expired_reservations'))),

  (17, 'anon CANNOT execute apply_stock_movement',
       'false',
       has_function_privilege('anon',
         'public.apply_stock_movement(uuid,public.stock_movement_type,numeric,uuid,numeric,text,uuid,text,uuid)',
         'EXECUTE')::text),

  (18, 'authenticated CANNOT execute apply_stock_movement',
       'false',
       has_function_privilege('authenticated',
         'public.apply_stock_movement(uuid,public.stock_movement_type,numeric,uuid,numeric,text,uuid,text,uuid)',
         'EXECUTE')::text),

  (19, 'service_role CAN execute apply_stock_movement',
       'true',
       has_function_privilege('service_role',
         'public.apply_stock_movement(uuid,public.stock_movement_type,numeric,uuid,numeric,text,uuid,text,uuid)',
         'EXECUTE')::text),

  (20, 'anon CANNOT execute release_expired_reservations',
       'false',
       has_function_privilege('anon', 'public.release_expired_reservations(int)', 'EXECUTE')::text),

  (21, 'service_role CAN execute adjust_stock',
       'true',
       has_function_privilege('service_role',
         'public.adjust_stock(uuid,numeric,text,uuid,uuid)', 'EXECUTE')::text),

  (22, 'stock_movements rows',
       '0',
       (select count(*)::text from public.stock_movements)),

  (23, 'anon CANNOT execute commit_order_stock (migration 7)',
       'false',
       has_function_privilege('anon', 'public.commit_order_stock(uuid)', 'EXECUTE')::text),

  (24, 'authenticated CANNOT execute commit_order_stock (migration 7)',
       'false',
       has_function_privilege('authenticated', 'public.commit_order_stock(uuid)', 'EXECUTE')::text),

  (25, 'anon CANNOT execute increment_download_count (migration 8)',
       'false',
       case when to_regprocedure('public.increment_download_count(uuid)') is null then 'false'
            else has_function_privilege('anon', 'public.increment_download_count(uuid)', 'EXECUTE')::text
       end),

  (26, 'authenticated CANNOT execute increment_download_count (migration 8)',
       'false',
       case when to_regprocedure('public.increment_download_count(uuid)') is null then 'false'
            else has_function_privilege('authenticated', 'public.increment_download_count(uuid)', 'EXECUTE')::text
       end)
) as t(n, check_name, expected, actual)
order by n;
