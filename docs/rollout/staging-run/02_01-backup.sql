-- EXPECTED ON STAGING: PASS (8 x MATCH) — WRITES (backup schema only) — order 2/13
-- WRITES. Production backup before any inventory migration.
--
-- Run in the Supabase SQL Editor on the PRODUCTION project, with checkout
-- traffic paused (the final count comparison must be stable).
--
-- Supabase Free has no point-in-time recovery, so this is the only way back.
-- The copies go into a separate `backup` schema on purpose:
--   * PostgREST only exposes public/storage/graphql_public, so these tables are
--     not reachable from the anon key;
--   * RLS would NOT protect a copy created in `public` (new tables get the
--     Supabase default grants), which would expose customers and orders.
-- Do not move these tables to `public`.
--
-- Date suffix: 20261125 (2026-11-25). Re-run on a later day with a new suffix;
-- the plain CREATE TABLE (no IF NOT EXISTS) makes a same-day re-run fail loudly
-- instead of silently keeping a stale copy. Everything is in one transaction,
-- so a partial backup rolls back.
--
-- Drop after 14 days: docs/rollout/03-drop-backups.sql

begin;

create schema if not exists backup;
revoke all on schema backup from public, anon, authenticated;

create table backup.bak_20261125_products          as select * from public.products;
create table backup.bak_20261125_categories        as select * from public.categories;
create table backup.bak_20261125_orders            as select * from public.orders;
create table backup.bak_20261125_order_items       as select * from public.order_items;
create table backup.bak_20261125_payment_events    as select * from public.payment_events;
create table backup.bak_20261125_coupon_redemptions as select * from public.coupon_redemptions;
create table backup.bak_20261125_shipping_rates    as select * from public.shipping_rates;
create table backup.bak_20261125_settings          as select * from public.settings;

revoke all on all tables in schema backup from public, anon, authenticated;

commit;

-- Row counts, original vs copy. Every row must say MATCH.
select t.name as table_name, t.rows_now, b.rows_backup,
       case when t.rows_now = b.rows_backup then 'MATCH' else 'DRIFT' end as status
from (
  select 'products' as name, count(*) as rows_now from public.products
  union all select 'categories', count(*) from public.categories
  union all select 'orders', count(*) from public.orders
  union all select 'order_items', count(*) from public.order_items
  union all select 'payment_events', count(*) from public.payment_events
  union all select 'coupon_redemptions', count(*) from public.coupon_redemptions
  union all select 'shipping_rates', count(*) from public.shipping_rates
  union all select 'settings', count(*) from public.settings
) t
join (
  select 'products' as name, count(*) as rows_backup from backup.bak_20261125_products
  union all select 'categories', count(*) from backup.bak_20261125_categories
  union all select 'orders', count(*) from backup.bak_20261125_orders
  union all select 'order_items', count(*) from backup.bak_20261125_order_items
  union all select 'payment_events', count(*) from backup.bak_20261125_payment_events
  union all select 'coupon_redemptions', count(*) from backup.bak_20261125_coupon_redemptions
  union all select 'shipping_rates', count(*) from backup.bak_20261125_shipping_rates
  union all select 'settings', count(*) from backup.bak_20261125_settings
) b using (name)
order by t.name;
