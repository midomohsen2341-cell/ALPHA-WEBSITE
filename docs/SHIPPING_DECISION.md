# Shipping rates — decision pack

Prepared 2026-11-27 on `feat/admin-mfa`. Read-only preparation: no SQL was run
anywhere, production was not accessed, no price was changed. Where a number
comes from production it is marked **unverified**.

---

## 1. How a shipping quote is produced today

`getShippingQuote` — `src/lib/commerce/actions.ts:55-83`:

1. the governorate must exist in `EGYPT_GOVERNORATES` (`src/data/egypt-locations.ts`), else `invalid_governorate` (`:56`);
2. defaults are **85 EGP, 2–5 days, free threshold 5000** (`:57-60`);
3. the free-shipping threshold is overridden by `settings.commerce.freeShippingThreshold` when present (`:64-66`);
4. the rate is looked up in `shipping_rates` with
   `.eq('governorate', …).is('city', null).eq('is_active', true).maybeSingle()` (`:67-73`);
5. free shipping is applied on **subtotal** ≥ threshold (`:81`, rule in
   `src/lib/commerce/pricing.ts:1-3`).

The seed (`supabase/migrations/20260501000003_phase3_commerce.sql:277-284`)
inserts the 27 governorate rows with `city = ''` — an empty **string**, not
NULL. Step 4 asks for `city is null`, so on a database shaped exactly like the
seed **no row ever matches** and every governorate quotes the 85 EGP fallback.

Production state: **unverified** (no production access). The code path above and
the seed's `city = ''` are what make the fallback the expected behaviour, and
`20261121000004_shipping_rates_null_city.sql` documents exactly that.

## 2. The 27 governorates

"Seeded rate" is what the INSERT stores (dead today). "Today" is the fallback
every governorate currently quotes; "after 4" is what option A would charge.
Δ is the change a customer would see.

| # | Governorate | Seeded rate | Days | Today (unverified) | After 4 | Δ vs today |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Cairo | 60 | 1–3 | 85 | 60 | −25 |
| 2 | Giza | 60 | 1–3 | 85 | 60 | −25 |
| 3 | Alexandria | 75 | 2–4 | 85 | 75 | −10 |
| 4 | Qalyubia | 65 | 1–3 | 85 | 65 | −20 |
| 5 | Dakahlia | 80 | 2–4 | 85 | 80 | −5 |
| 6 | Sharqia | 80 | 2–4 | 85 | 80 | −5 |
| 7 | Gharbia | 80 | 2–4 | 85 | 80 | −5 |
| 8 | Monufia | 75 | 2–4 | 85 | 75 | −10 |
| 9 | Beheira | 85 | 2–5 | 85 | 85 | 0 |
| 10 | Kafr El Sheikh | 90 | 2–5 | 85 | 90 | +5 |
| 11 | Damietta | 90 | 2–5 | 85 | 90 | +5 |
| 12 | Port Said | 90 | 2–5 | 85 | 90 | +5 |
| 13 | Ismailia | 85 | 2–4 | 85 | 85 | 0 |
| 14 | Suez | 85 | 2–4 | 85 | 85 | 0 |
| 15 | Faiyum | 80 | 2–4 | 85 | 80 | −5 |
| 16 | Beni Suef | 85 | 2–5 | 85 | 85 | 0 |
| 17 | Minya | 95 | 3–5 | 85 | 95 | +10 |
| 18 | Asyut | 100 | 3–6 | 85 | 100 | +15 |
| 19 | Sohag | 105 | 3–6 | 85 | 105 | +20 |
| 20 | Qena | 110 | 3–6 | 85 | 110 | +25 |
| 21 | Luxor | 115 | 3–6 | 85 | 115 | +30 |
| 22 | Aswan | 120 | 4–7 | 85 | 120 | +35 |
| 23 | Red Sea | 120 | 4–7 | 85 | 120 | +35 |
| 24 | New Valley | 140 | 5–8 | 85 | 140 | +55 |
| 25 | Matrouh | 130 | 4–7 | 85 | 130 | +45 |
| 26 | North Sinai | 140 | 5–8 | 85 | 140 | +55 |
| 27 | South Sinai | 140 | 5–8 | 85 | 140 | +55 |

Reading the shape of it: 15 governorates get **cheaper** (Cairo/Giza by 25),
three stay at 85, and nine at the far end of the country get **more expensive**,
by up to 55 EGP. The seeded geography is plausible but coarse: everything is one
zone per governorate, and the days are optimistic for the Delta in peak season.

## 3. Free-shipping threshold

- Stored in `settings.commerce.freeShippingThreshold`; the app's own fallback is
  **5000 EGP** (`actions.ts:60`), and the seed writes 5000
  (`20260501000003_phase3_commerce.sql:286-289`). Production value: **unverified**.
- Rule (`pricing.ts:1-3`): `subtotal >= threshold ? 0 : rate` — the comparison is
  on subtotal **before** shipping and after discounts, and it is `>=`, so exactly
  5000 ships free.
- **A threshold of 0 makes every order ship free** (any subtotal ≥ 0). The admin
  form accepts 0. Changing the threshold is independent of migration 4 and takes
  effect immediately for new quotes.

## 4. Options and their consequences

### A — apply `20261121000004_shipping_rates_null_city.sql`, keep the seeded rates

- The migration rewrites `city=''` to NULL, deletes duplicate governorate-level
  rows (cheapest kept), adds a partial unique index and a CHECK that refuses a
  blank city.
- **Effect:** the 27 seeded rates become live. Customers pay the "After 4" column.
  Nothing else changes; no redeploy is needed because reads are live.
- Revenue: cheaper for most of the Delta and Cairo, dearer for Upper Egypt and
  the border governorates. Whether the seeded rates cover your actual courier
  cost is **unverified** — that is the real question, not the code.

### B — apply the migration, then load your own rates

- Same mechanics as A, plus `docs/rollout/optional-shipping-rates-template.sql`
  (one UPDATE, keyed by governorate) with your final prices.
- **Effect:** whatever you type becomes live at once. The template and the
  migration should be run close together — between them, the seeded rates are
  briefly live.
- Safest version: run the migration, immediately run the filled template, then
  spot-check three governorates in checkout.

### C — keep the flat 85 (do not apply migration 4)

- **Effect:** no customer-visible change. But the 27 seeded rows stay invisible
  (`city=''` never matches), so `/admin/shipping` shows 27 rates that **nobody is
  charged**. An operator editing "Cairo 60" there changes nothing — a support
  trap, and the reason this decision should be made rather than deferred.
- Price changes per governorate remain impossible; every city ships at 85.
- The CHECK and the unique index stay unapplied, so blank/duplicate governorate
  rows can still be created later by SQL.

| | A (migration only) | B (migration + your rates) | C (flat 85) |
| --- | --- | --- | --- |
| What customers pay | seeded table | your table | 85 everywhere |
| Admin page truthful | yes | yes | **no** (27 dead rows) |
| Work needed | one migration | migration + one UPDATE | none |
| Courier-cost risk | unknown until checked against real invoices | controlled by you | known: 85 for Aswan too |
| Reversible | yes (one UPDATE per row) | yes (re-run template) | n/a |

## 5. Risks of changing prices mid-flight

1. **Orders already placed are safe.** `orders` stores its own `shipping_cost`
   and `total`; a rate change never rewrites an existing order.
2. **Open checkouts change under the customer.** The quote is fetched per
   governorate selection, so a customer who picked Aswan at 85 and submits after
   your change is charged 120 — and sees a different total than the page showed.
   Do the change when traffic is low, and check the checkout total afterwards.
3. **Free shipping interacts with the change.** Raising a rate does not move the
   threshold, but a customer near 5000 may now see shipping on an order that used
   to clear it.
4. **COD exposure.** For cash-on-delivery the shipping fee is collected at the
   door; a fee above what the courier charges is margin, below is a loss.
5. **Rollback is a data edit, not a deploy.** There is no down migration for 4 by
   design; reverting a price means a new `UPDATE`. Reverting the migration itself
   (back to `city=''`) would restore the silent 85 fallback — do not.
6. **Re-running the old seed after 4 now fails.** `20260501000003`'s INSERT
   writes `city=''`, which the new CHECK refuses. It is applied history, so this
   only matters if someone replays it on a fresh database out of order.

## 6. Verified by code reading: the admin form cannot write `city = ''`

- The form posts `id, rate, minDays, maxDays, isActive, locale`
  (`src/app/[locale]/admin/(dashboard)/shipping/page.tsx`, the `ActionForm`
  per row).
- The schema accepts exactly those — **no `city`**
  (`src/lib/admin/actions.ts:594-601`).
- The action's UPDATE payload is
  `{ rate, estimated_days_min, estimated_days_max, is_active }` filtered by
  `id` (`src/lib/admin/actions.ts:613-621`). It never inserts, never changes
  `governorate`, never touches `city`.
- Therefore the CHECK
  `shipping_rates_city_not_blank check (city is null or btrim(city) <> '')`
  cannot be violated by the admin path: an UPDATE that does not mention a column
  cannot make it fail.

Can the migration break it? Nope, and here is why in order:

1. The file is one transaction: normalize `''` → NULL, delete duplicates, then
   add the index and the CHECK. `ALTER TABLE … ADD CONSTRAINT` validates existing
   rows, and by then none can be blank.
2. The only other writer of this table is the seed in `20260501000003`, which is
   applied history and runs before 4 on a fresh database.
3. Edge case that would fail: someone re-running that seed INSERT **after** 4
   (`city=''` → CHECK violation) or another script writing `' '` between the
   UPDATE and the constraint. Both are prevented by the transaction and by the
   fact that nothing else writes the table. **No application code writes `city`.**

One more thing migration 4 fixes: `unique (governorate, city)` does not treat
NULLs as equal, so duplicate governorate-level rows were possible; with two rows
`.maybeSingle()` returns an error and the quote silently fell back to 85. The
partial unique index `shipping_rates_one_default_per_gov` makes that impossible.

## 7. What this pack does not verify

- The production values of `settings.commerce.freeShippingThreshold` and the 27
  rows themselves (no production access). Run the read-only query below first.
- Whether production already holds duplicate or blank-city rows — the same query
  answers it.
- Whether the seeded rates match real courier invoices.
- Whether any city-level row exists (the app only ever reads the
  governorate-level one).

```sql
-- READ-ONLY. Run on production before deciding. Shows what the app can see.
select governorate,
       count(*) filter (where city is null)            as governorate_rows,
       count(*) filter (where city is not null)        as city_rows,
       count(*) filter (where btrim(coalesce(city,'')) = '') as blank_city_rows,
       min(rate) filter (where city is null)           as rate_min,
       max(rate) filter (where city is null)           as rate_max,
       min(estimated_days_min) filter (where city is null) as days_min,
       max(estimated_days_max) filter (where city is null) as days_max
  from public.shipping_rates
 group by governorate
 order by governorate;
```

```sql
-- READ-ONLY. The threshold the app would use for new quotes.
select key, value
  from public.settings
 where key = 'commerce';
```

Interpretation: if `governorate_rows = 0` for every governorate and
`blank_city_rows` is 27, customers are paying the 85 fallback today.
