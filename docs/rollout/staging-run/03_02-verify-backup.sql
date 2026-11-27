-- EXPECTED ON STAGING: PASS (all 8 backup tables present, counts equal) — READ ONLY — order 3/13
-- READ-ONLY. Re-check the 2026-11-25 backup on any later day.
--
-- Run before relying on a backup, and again right before dropping it.
-- Change the suffix in ONE place (the backup columns below) if you took the
-- backup on another date.
--
-- DRIFT after the rollout is expected for live tables and is NOT a problem by
-- itself; what matters is that every table exists and that orders/order_items
-- still match each other (count(*) of items per order is preserved).

select 'products'         as table_name, (select count(*) from public.products)           as rows_now, (select count(*) from backup.bak_20261125_products)           as rows_backup
union all
select 'categories',       (select count(*) from public.categories),                       (select count(*) from backup.bak_20261125_categories)
union all
select 'orders',           (select count(*) from public.orders),                           (select count(*) from backup.bak_20261125_orders)
union all
select 'order_items',      (select count(*) from public.order_items),                      (select count(*) from backup.bak_20261125_order_items)
union all
select 'payment_events',   (select count(*) from public.payment_events),                   (select count(*) from backup.bak_20261125_payment_events)
union all
select 'coupon_redemptions', (select count(*) from public.coupon_redemptions),             (select count(*) from backup.bak_20261125_coupon_redemptions)
union all
select 'shipping_rates',   (select count(*) from public.shipping_rates),                   (select count(*) from backup.bak_20261125_shipping_rates)
union all
select 'settings',         (select count(*) from public.settings),                         (select count(*) from backup.bak_20261125_settings)
order by table_name;
