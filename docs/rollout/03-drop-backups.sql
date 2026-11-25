-- WRITES. Drops the 2026-11-25 production backup.
--
-- Run ONLY after the ledger has been live for the agreed window (14 days) and
-- docs/rollout/02-verify-backup.sql has been read one last time.
-- Deleting these tables is irreversible; after this the only copy of the
-- pre-rollout rows is gone.
--
-- The `backup` schema is left in place (it is not exposed through PostgREST),
-- so the next backup can reuse it.

drop table if exists backup.bak_20261125_products;
drop table if exists backup.bak_20261125_categories;
drop table if exists backup.bak_20261125_orders;
drop table if exists backup.bak_20261125_order_items;
drop table if exists backup.bak_20261125_payment_events;
drop table if exists backup.bak_20261125_coupon_redemptions;
drop table if exists backup.bak_20261125_shipping_rates;
drop table if exists backup.bak_20261125_settings;

-- What is left (should be empty for this date).
select table_name
  from information_schema.tables
 where table_schema = 'backup'
   and table_name like 'bak_20261125_%'
 order by table_name;
