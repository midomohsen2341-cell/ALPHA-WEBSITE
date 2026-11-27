-- EXPECTED ON STAGING: PASS (GRANTS row PASS, no DRIFT rows, TOTAL ... PASS) — READ ONLY — order 11/13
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
-- PASS = no DRIFT rows, the GRANTS row says PASS, and the TOTAL row says PASS.
-- Deviation of one unit on a product with a live hold is expected between the
-- reserve and the confirm; run this when the shop is quiet.
--
-- The GRANTS row is the one non-data check here: the legacy RPC
-- `commit_order_stock(uuid)` must not be executable by `anon` or
-- `authenticated` (20261127000007_lock_commit_order_stock.sql). Without it a
-- browser holding the public anon key can move `products.stock` directly, which
-- makes a clean cache-vs-ledger reconcile meaningless. It reports INFO when the
-- function does not exist, so this file still runs on a pre-0003 database.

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
  select 0 as sort,
         'GRANTS commit_order_stock (anon / authenticated / service_role)' as slug,
         null::numeric as cache,
         null::numeric as on_hand,
         null::numeric as reserved,
         null::numeric as expected_cache,
         null::numeric as warehouse_rows,
         case when to_regprocedure('public.commit_order_stock(uuid)') is null then 'INFO'
              when not has_function_privilege('anon', 'public.commit_order_stock(uuid)', 'EXECUTE')
               and not has_function_privilege('authenticated', 'public.commit_order_stock(uuid)', 'EXECUTE')
               and has_function_privilege('service_role', 'public.commit_order_stock(uuid)', 'EXECUTE')
              then 'PASS'
              else 'FAIL' end as status
  union all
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
