-- ============================================================================
-- NOT APPLIED. Review this file, then run it yourself in the Supabase SQL
-- Editor. Nothing here has been executed.
-- ============================================================================
--
-- WHY
-- Two products sit in the wrong SUBCATEGORY. The main category is correct, so
-- the products appear in the right category page, but they land in a filter
-- bucket that does not describe them, and the bucket that should hold them
-- reads as empty (the listing hides empty subcategory filters, so the owner
-- never sees the option at all).
--
--   1. access-control-reader  "Face Recognition Access Reader"
--        was  access-control / electric-locks   (a reader filed with door locks)
--        now  access-control / card-readers     ("Card and Face Readers")
--        Effect today: the "Card and Face Readers" filter is hidden and the
--        reader shows under "Electric Locks".
--
--   2. time-card-pack-50      "Time Card Pack (50 cards)"
--        was  attendance / pin                  (PIN/password terminals)
--        now  attendance / card                 ("Card Terminals")
--        Effect today: 50 physical cards are filed under PIN/password, and the
--        "Card Terminals" filter is hidden.
--
-- Both rows were found with scripts/catalog-audit-db.mjs (anon read,
-- assets-source/generated/catalog-check/db.json). Category and subcategory were
-- the only membership differences; every other row already matched the bundled
-- catalogue. src/data/products.ts was updated to the same values, so the code
-- and the database agree once this runs.
--
-- ROLLBACK: the two subcategory ids are resolved by slug below; to revert, set
-- access-control-reader back to 'electric-locks' and time-card-pack-50 back to
-- 'pin' with the same lookup pattern.
--
-- NOTE: this does not change prices, stock, images or visibility. The four draft
-- products are handled by hide-drafts.sql.

begin;

-- 1. Face Recognition Access Reader -> access-control / card-readers
update public.products p
set subcategory_id = (
  select child.id
  from public.categories child
  join public.categories parent on parent.id = child.parent_id
  where child.slug = 'card-readers' and parent.slug = 'access-control'
)
where p.slug = 'access-control-reader';

-- 2. Time Card Pack (50 cards) -> attendance / card
update public.products p
set subcategory_id = (
  select child.id
  from public.categories child
  join public.categories parent on parent.id = child.parent_id
  where child.slug = 'card' and parent.slug = 'attendance'
)
where p.slug = 'time-card-pack-50';

commit;

-- Verification 1: expect the two rows on their new subcategories.
select p.slug,
       parent.slug as category,
       child.slug  as subcategory
from public.products p
join public.categories child on child.id = p.subcategory_id
join public.categories parent on parent.id = child.parent_id
where p.slug in ('access-control-reader', 'time-card-pack-50')
order by p.slug;

-- Verification 2: every product must have a subcategory that belongs to its
-- category (expect 0 rows).
select p.slug,
       parent.slug as category,
       child.slug  as subcategory
from public.products p
join public.categories child on child.id = p.subcategory_id
join public.categories parent on parent.id = child.parent_id
where p.category_id <> parent.id;

-- Verification 3: published products per subcategory, to confirm no bucket is
-- empty by accident (expect card-readers = 1, card = 1 after hide-drafts.sql).
select parent.slug as category, child.slug as subcategory, count(p.id) as products
from public.categories child
join public.categories parent on parent.id = child.parent_id
left join public.products p on p.subcategory_id = child.id and p.status = 'published'
group by parent.slug, child.slug
order by parent.slug, child.slug;
