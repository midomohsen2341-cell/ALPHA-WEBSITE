-- EXPECTED ON STAGING: PASS (every threshold row in range) — READ ONLY — order 12/13
-- READ-ONLY. First-24h monitoring after INVENTORY_LEDGER=1 is live.
--
-- Run every few hours during the first day, then once at the end of it.
-- Each row is a metric with its threshold. See docs/rollout/31-monitor-orders.sql
-- for the order-level detail behind the counts.
--
-- Thresholds (all must hold):
--   drift products ............ 0
--   live holds older than 30m . 0 for non-COD orders (run release_expired_reservations)
--   paid but not committed .... 0 after the webhook has run
--   duplicate reserves ........ 0
--
-- Note patterns. The webhook APPENDS a flag to orders.notes, one per line, so a
-- flag is rarely at the start of the column. Row 6 matches a substring anywhere
-- in the column with exactly the admin filter's semantics
-- (src/lib/admin/queries.ts: ilike '%manual_review:%' OR ilike
-- '%stock_commit_failed%'), so the Overview card, the orders list and this row
-- cannot disagree. Row 7 is one specific flag and is line-anchored
-- ('(^|\n)stock_confirmed_late:'), which still matches it on any line.

-- Migration 6 adds pg_cron. Row 11 reads cron.job / cron.job_run_details, so
-- this file needs pg_cron installed: on a project without it the whole query
-- errors. That is the diagnosis, and docs/rollout/10-verify-cron.sql isolates
-- the same checks in a smaller file.

with lvl as (
  select product_id, sum(on_hand) as on_hand, sum(reserved) as reserved
    from public.stock_levels
   group by product_id
),
cmp as (
  select p.id, p.slug, p.stock::numeric as cache,
         greatest(0, floor(coalesce(l.on_hand, 0) - coalesce(l.reserved, 0))) as expected_cache
    from public.products p
    left join lvl l on l.product_id = p.id
),
stale_holds as (
  select count(distinct o.id) as n
    from public.orders o
   where o.status = 'pending'
     and o.payment_status = 'pending'
     and o.payment_method::text <> 'cod'
     and o.stock_committed = false
     and o.created_at < now() - interval '30 minutes'
     and exists (select 1 from public.stock_movements m
                  where m.type = 'reserve' and m.ref_type = 'order' and m.ref_id = o.id)
     and not exists (select 1 from public.stock_movements m
                      where m.type = 'release' and m.ref_type = 'order' and m.ref_id = o.id)
),
dupes as (
  select count(*) as n
    from (select ref_id, product_id
            from public.stock_movements
           where type = 'reserve' and ref_type = 'order' and ref_id is not null
           group by ref_id, product_id
          having count(*) > 1) d
)
select metric, value, threshold from (
  select 1 as sort,
         'products with cache != ledger' as metric,
         (select count(*)::text from cmp where cache <> expected_cache) as value,
         '0' as threshold

  union all
  select 2, 'cache total vs ledger available total',
         (select sum(cache)::text from cmp) || ' / ' ||
         (select sum(expected_cache)::text from cmp),
         'equal'

  union all
  select 3, 'warehouse ' || w.code || ' on_hand / reserved',
         coalesce(sum(sl.on_hand), 0)::text || ' / ' || coalesce(sum(sl.reserved), 0)::text,
         'reserved <= on_hand'
    from public.warehouses w
    left join public.stock_levels sl on sl.warehouse_id = w.id
   group by w.code

  union all
  select 4, 'live online holds older than 30 minutes',
         (select n::text from stale_holds), '0'

  union all
  select 5, 'paid orders with stock_committed = false (last 24h)',
         (select count(*)::text from public.orders
           where payment_status = 'paid' and stock_committed = false
             and created_at > now() - interval '24 hours'),
         '0'

  union all
  select 6, 'orders flagged manual_review (last 24h)',
         (select count(*)::text from public.orders
           where (notes ilike '%manual_review:%'
                  or notes ilike '%stock_commit_failed%')
             and created_at > now() - interval '24 hours'),
         '0 — investigate any hit'

  union all
  select 7, 'late confirmations without a live hold (last 24h)',
         (select count(*)::text from public.orders
           where notes ~ '(^|\n)stock_confirmed_late:'
             and created_at > now() - interval '24 hours'),
         '0 — investigate any hit'

  union all
  select 8, 'duplicate reserve rows per (order, product)',
         (select n::text from dupes), '0'

  union all
  select 9, 'movements in the last 24h by type',
         coalesce((select string_agg(type::text || '=' || n, ', ' order by type::text)
                     from (select type, count(*) as n
                             from public.stock_movements
                            where created_at > now() - interval '24 hours'
                            group by type) s), 'none'),
         'reserve, release, sale present'

  union all
  select 10, 'oldest live hold age (minutes, non-COD pending)',
         coalesce((select round(extract(epoch from now() - min(o.created_at)) / 60)::text
                     from public.orders o
                    where o.status = 'pending' and o.payment_status = 'pending'
                      and o.payment_method::text <> 'cod' and o.stock_committed = false
                      and exists (select 1 from public.stock_movements m
                                   where m.type = 'reserve' and m.ref_type = 'order' and m.ref_id = o.id)
                      and not exists (select 1 from public.stock_movements m
                                       where m.type = 'release' and m.ref_type = 'order' and m.ref_id = o.id)),
                  '0'),
         '< 30'

  union all
  select 11, 'cron release-expired-reservations (active / failed runs 24h)',
         coalesce((select (count(*) > 0)::text
                     from cron.job where jobname = 'release-expired-reservations'), 'false')
         || ' / ' ||
         (select count(*)::text
            from cron.job_run_details d
            join cron.job j on j.jobid = d.jobid
           where j.jobname = 'release-expired-reservations'
             and d.status = 'failed'
             and d.start_time > now() - interval '24 hours'),
         'true / 0'
) t
order by sort;
