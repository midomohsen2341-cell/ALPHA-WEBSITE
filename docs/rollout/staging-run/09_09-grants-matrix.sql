-- EXPECTED ON STAGING: PASS (147 rows, no n/a for an existing object, except increment_download_count where 20260501000008 was never applied) — READ ONLY — order 9/13
-- READ-ONLY. Grants snapshot for every table and function the migrations touch.
--
-- Run this BEFORE migration 1 and save the output, then run it again after
-- migration 5 and diff the two results. The only rows allowed to change are the
-- new inventory objects (warehouses, stock_levels, stock_movements and the
-- seven ledger functions); products / orders / order_items / categories /
-- shipping_rates must keep exactly the privileges they had.
--
-- 147 rows: 10 tables × 3 roles × 4 privileges, plus 9 functions × 3 roles of
-- EXECUTE. The two non-ledger functions are the legacy `commit_order_stock`
-- (migration 7) and the optional `increment_download_count` (migration 8); both
-- must read false / false / true. `n/a` is only for an object that does not
-- exist — `increment_download_count` reports `n/a` on a database where
-- `20260501000008_download_counters.sql` was never applied.
--
-- Existing table grants on Supabase come from the platform's default
-- privileges (anon/authenticated get ALL on new public tables, RLS is what
-- limits rows), which is why this is measured rather than assumed.
--
-- pre-rollout: inventory objects and functions report 'n/a'.

with objects(tbl) as (
  values ('products'),('orders'),('order_items'),('categories'),
         ('payment_events'),('settings'),('shipping_rates'),
         ('warehouses'),('stock_levels'),('stock_movements')
),
roles(role_name) as (
  values ('anon'),('authenticated'),('service_role')
),
privs(priv) as (
  values ('SELECT'),('INSERT'),('UPDATE'),('DELETE')
),
table_matrix as (
  select o.tbl as object, r.role_name, p.priv as privilege,
         case when to_regclass('public.' || o.tbl) is null then 'n/a'
              else has_table_privilege(r.role_name::name, 'public.' || o.tbl, p.priv)::text
         end as granted
    from objects o cross join roles r cross join privs p
),
fn(object_name, signature) as (
  values
    ('apply_stock_movement',      'public.apply_stock_movement(uuid,public.stock_movement_type,numeric,uuid,numeric,text,uuid,text,uuid)'),
    ('reserve_order_stock',       'public.reserve_order_stock(uuid)'),
    ('confirm_order_stock',       'public.confirm_order_stock(uuid)'),
    ('release_order_stock',       'public.release_order_stock(uuid,text)'),
    ('return_order_stock',        'public.return_order_stock(uuid,text)'),
    ('adjust_stock',              'public.adjust_stock(uuid,numeric,text,uuid,uuid)'),
    ('release_expired_reservations', 'public.release_expired_reservations(int)'),
    ('commit_order_stock',        'public.commit_order_stock(uuid)'),
    ('increment_download_count',  'public.increment_download_count(uuid)')
),
fn_matrix as (
  select f.object_name as object, r.role_name, 'EXECUTE' as privilege,
         case when to_regprocedure(f.signature) is null then 'n/a'
              else has_function_privilege(r.role_name::name, f.signature, 'EXECUTE')::text
         end as granted
    from fn f cross join roles r
)
select object, role_name, privilege, granted from table_matrix
union all
select object, role_name, privilege, granted from fn_matrix
order by object, role_name, privilege;
