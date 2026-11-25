-- Shipping rates: governorate-level rows must store `city = null`, not ''.
--
-- Root cause. 20260501000003_phase3_commerce.sql seeds the 27 governorate
-- defaults with `city = ''` (empty string), while every reader asks for the
-- governorate-level row with `city is null`:
--
--   src/lib/commerce/actions.ts  getShippingQuote()  -> .is('city', null)
--   scripts/staging-e2e.mjs      shippingFor()       -> .is('city', null)
--
-- An empty string is not NULL, so no row matched and `getShippingQuote` fell
-- back to 85 EGP for every governorate, silently.
--
-- Two smaller traps in the same place, fixed here as well:
--   * `unique (governorate, city)` does not compare NULLs as equal, so nothing
--     stops a second governorate-level row. `.maybeSingle()` then fails with
--     "multiple rows" and the quote falls back to 85 again.
--   * A blank city can be re-inserted at any time; a CHECK constraint now
--     refuses it.
--
-- This is a data repair, so there is no down migration: restoring the blank
-- strings would only put the silent fallback back. The 20260501000003 INSERT is
-- left untouched (it is applied history); on a fresh database this migration
-- runs right after it and normalises the rows it just created.

begin;

-- 1. '' and ' ' mean "the governorate default" -> NULL.
update public.shipping_rates
   set city = null,
       updated_at = now()
 where city is not null
   and btrim(city) = '';

-- 2. Keep one governorate-level row per governorate: the cheapest, then the
--    oldest, so the survivor is deterministic when two rows collide.
delete from public.shipping_rates s
 where s.city is null
   and exists (
     select 1
       from public.shipping_rates k
      where k.governorate = s.governorate
        and k.city is null
        and (k.rate, k.created_at, k.id) < (s.rate, s.created_at, s.id)
   );

-- 3. Make the invariant enforceable.
create unique index if not exists shipping_rates_one_default_per_gov
  on public.shipping_rates (governorate)
  where city is null;

alter table public.shipping_rates
  drop constraint if exists shipping_rates_city_not_blank;
alter table public.shipping_rates
  add constraint shipping_rates_city_not_blank
  check (city is null or btrim(city) <> '');

commit;
