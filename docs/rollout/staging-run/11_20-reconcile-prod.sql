-- EXPECTED ON STAGING: PASS (no DRIFT rows, TOTAL ... PASS) — READ ONLY — order 11/13
-- READ-ONLY. Production reconcile: products.stock (cache) vs the ledger.
--
-- scripts/inventory-reconcile.mjs is staging-only by design (it reads
-- .env.staging.local and refuses otherwise), so this is the production
-- equivalent. Same rule as the script: expected cache =
-- greatest(0, floor(sum(on_hand - reserved))), and a product with no level row
-- has an expected cache of 0.
--
-- It only reports. A repair is an `adjustment` movement with a reason made by
-- an admin from /admin/inventory — never an edit of products.stock.
--
-- PASS = the last row says PASS and no DRIFT rows above it.
-- Deviation of one unit on a product with a live hold is expected between the
-- reserve and the confirm; run this when the shop is quiet.

with lvl as (
  select product_id,
         sum(on_hand) as on_hand,
         sum(reserved) as reserved,
         count(*) as warehouse_rows
    from public.stock_levels
   group by product_id
),
cmp as (
  select p.slug,
         p.stock::numeric as cache,
         coalesce(l.on_hand, 0) as on_hand,
         coalesce(l.reserved, 0) as reserved,
         greatest(0, floor(coalesce(l.on_hand, 0) - coalesce(l.reserved, 0))) as expected_cache,
         coalesce(l.warehouse_rows, 0)::numeric as warehouse_rows
    from public.products p
    left join lvl l on l.product_id = p.id
)
select * from (
  select 1 as sort,
         slug,
         cache,
         on_hand,
         reserved,
         expected_cache,
         warehouse_rows,
         'DRIFT' as status
    from cmp
   where cache <> expected_cache
  union all
  select 2,
         'TOTAL (' || count(*) || ' products, '
                   || count(*) filter (where cache <> expected_cache) || ' drifted)',
         sum(cache),
         sum(on_hand),
         sum(reserved),
         sum(expected_cache),
         sum(warehouse_rows),
         case when count(*) filter (where cache <> expected_cache) = 0
              then 'PASS' else 'FAIL' end
    from cmp
) t
order by sort, slug;
