-- READ-ONLY. Order-level detail for the first 24h after the flag is on.
--
-- Lists every order touched in the window with its movement counts, so a
-- suspicious order_number from 30-monitor-24h.sql can be read line by line.
-- Expected shapes:
--   COD, confirmed .... reserve 1, release 1, sale 1, stock_committed true
--   online, paid ...... reserve 1, release 1, sale 1, stock_committed true
--   online, abandoned . reserve 1, release 1 (after the 30-minute sweep)
--   late payment ...... reserve 1, release 1, sale 1 + notes stock_confirmed_late:%
--   manual review ..... payment_status paid, stock_committed false, notes stock_commit_failed:%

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
    or o.notes like 'stock\_%' escape '\'
    or exists (select 1 from public.stock_movements m
                where m.ref_type = 'order' and m.ref_id = o.id
                  and m.created_at > now() - interval '24 hours')
 order by o.created_at desc;
