-- WRITES. OPTIONAL. Governorate shipping rates for production — option B of
-- docs/SHIPPING_DECISION.md.
--
-- This file is NOT a migration and must never be moved into supabase/migrations:
-- it encodes a business decision (prices), not a schema change.
--
-- When to run: AFTER 20261121000004_shipping_rates_null_city.sql has been applied
-- (that migration turns the governorate rows from city = '' into city = NULL, so
-- the app can finally see them). Running it before makes the UPDATE silently
-- match zero rows.
--
-- How to use: edit the numbers in the VALUES list, keep the order, paste the
-- whole statement into the Supabase SQL Editor and run it once. It is a single
-- statement on purpose (the editor only shows the last result).
--
-- The seeded values are pre-filled so the statement is valid as-is; replace them
-- with your final prices before running. Amounts are EGP, days are whole days.
-- `where s.city is null` limits the update to the governorate-level row — the
-- only row the app reads.

update public.shipping_rates as s
   set rate               = v.rate,
       estimated_days_min = v.days_min,
       estimated_days_max = v.days_max,
       updated_at         = now()
  from (values
    ('Cairo',          60, 1, 3),
    ('Giza',           60, 1, 3),
    ('Alexandria',     75, 2, 4),
    ('Qalyubia',       65, 1, 3),
    ('Dakahlia',       80, 2, 4),
    ('Sharqia',        80, 2, 4),
    ('Gharbia',        80, 2, 4),
    ('Monufia',        75, 2, 4),
    ('Beheira',        85, 2, 5),
    ('Kafr El Sheikh', 90, 2, 5),
    ('Damietta',       90, 2, 5),
    ('Port Said',      90, 2, 5),
    ('Ismailia',       85, 2, 4),
    ('Suez',           85, 2, 4),
    ('Faiyum',         80, 2, 4),
    ('Beni Suef',      85, 2, 5),
    ('Minya',          95, 3, 5),
    ('Asyut',         100, 3, 6),
    ('Sohag',         105, 3, 6),
    ('Qena',          110, 3, 6),
    ('Luxor',         115, 3, 6),
    ('Aswan',         120, 4, 7),
    ('Red Sea',       120, 4, 7),
    ('New Valley',    140, 5, 8),
    ('Matrouh',       130, 4, 7),
    ('North Sinai',   140, 5, 8),
    ('South Sinai',   140, 5, 8)
  ) as v(governorate, rate, days_min, days_max)
 where s.governorate = v.governorate
   and s.city is null;

-- After running, verify (READ-ONLY):
--
--   select governorate, rate, estimated_days_min, estimated_days_max, is_active
--     from public.shipping_rates
--    where city is null
--    order by governorate;
--
-- Expect 27 rows and no NULL rate. The UPDATE reports how many rows it changed:
-- if that is 0, migration 4 was not applied yet (the rows still hold city = '').
-- If it is fewer than 27, one or more governorate names above do not match the
-- table — compare against the SELECT before re-running.
--
-- Rollback: run the same statement with the previous numbers. Do not restore
-- city = '' (it would put the silent 85 EGP fallback back).
