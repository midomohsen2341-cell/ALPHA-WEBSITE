-- EXPECTED ON STAGING: PASS (each order matches a shape in the header) — READ ONLY — order 13/13
-- READ-ONLY. Order-level detail for the first 24h after the flag is on.
--
-- Lists every order touched in the window with its movement counts, so a
-- suspicious order_number from 30-monitor-24h.sql can be read line by line.
-- Expected shapes:
--   COD, confirmed .... reserve 1, release 1, sale 1, stock_committed true
--   online, paid ...... reserve 1, release 1, sale 1, stock_committed true
--   online, abandoned . reserve 1, release 1 (after the 30-minute sweep)
--   late payment ...... reserve 1, release 1, sale 1 + a 'stock_confirmed_late:' line
--   manual review ..... payment_status paid, stock_committed false + a 'stock_commit_failed:' line
--
-- The webhook APPENDS each flag to orders.notes on its own line, so none of them
-- is at the start of the column. Both the WHERE clause below and the shapes
-- above match a flag on ANY line: '(^|\n)stock_' (Postgres regex, \n is a
-- newline). Do not go back to a leading-anchored LIKE '%' pattern — it silently
-- misses every flag appended after the first, and the counts then disagree with
-- the admin filter.

select o.order_number,
       o.status,
       o.payment_method,
       o.payment_status,
       o.stock_committed,
       o.notes,
       o.created_at,
       (select count(*) from public.stock_movements m
         where m.ref_type = 'order' and m.ref_id = o.id and m.type = 'reserve') as reserves,
       (select count(*) from public.stock_movements m
         where m.ref_type = 'order' and m.ref_id = o.id and m.type = 'release') as releases,
       (select count(*) from public.stock_movements m
         where m.ref_type = 'order' and m.ref_id = o.id and m.type = 'sale') as sales,
       (select count(*) from public.stock_movements m
         where m.ref_type = 'order' and m.ref_id = o.id and m.type = 'sale_return') as returns
  from public.orders o
 where o.created_at > now() - interval '24 hours'
    or o.notes ~ '(^|\n)stock_'
    or exists (select 1 from public.stock_movements m
                where m.ref_type = 'order' and m.ref_id = o.id
                  and m.created_at > now() - interval '24 hours')
 order by o.created_at desc;
