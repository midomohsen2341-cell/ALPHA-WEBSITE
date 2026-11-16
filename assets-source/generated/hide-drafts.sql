-- ============================================================================
-- NOT APPLIED. Review this file, then run it yourself in the Supabase SQL
-- Editor (project -> SQL Editor -> paste -> Run). Nothing here has been run.
-- ============================================================================
--
-- WHY
-- These four products are `status: 'draft'` in src/data/products.ts and have no
-- photos on disk, yet their database rows are `published`, so the public read
-- policy exposes them to the storefront's data layer.
--
-- Evidence (read through the anon key on 2026-11-16, script:
-- scripts/catalog-audit-db.mjs, report: assets-source/generated/catalog-check/
-- db.json):
--   * public.products holds 25 rows, all 25 readable by anon, all `published`.
--   * Each of the four rows points at /products/<slug>/N.jpg, but the image scan
--     (src/data/image-manifest.json) confirms 0 files exist in those folders, so
--     the storefront's photo guard rejects them as well as the draft list.
--   * No row is hidden by RLS today: `status = 'published'` matches every row.
--
-- VISIBILITY COLUMN (confirmed from supabase/migrations)
--   table   public.products
--   column  status
--   type    public.content_status  (enum: 'draft' | 'published' | 'archived')
--   default 'published'
--   public read policy "products_public_read": `status = 'published' or
--   public.can_manage_content()`
--   There is no is_active / published / visible flag on public.products, and no
--   sort_order column either.
--
-- EFFECT
-- Draft rows stop being readable through the anon key, so they leave listings,
-- category counts, search, related rows, offers, the wishlist and the sitemap,
-- and their direct URLs 404. The code side already hides them, so the storefront
-- is correct before and after this runs; the SQL makes the database agree.
--
-- ROLLBACK: set the four rows back to 'published' (the trailing comment on each
-- statement records the current value).

begin;

update public.products set status = 'draft' where slug = 'wifi-dome-camera-4mp';   -- was 'published'
update public.products set status = 'draft' where slug = 'rfid-door-access-kit';   -- was 'published'
update public.products set status = 'draft' where slug = 'two-way-radio-8ch';      -- was 'published'
update public.products set status = 'draft' where slug = 'electric-lock-magnetic'; -- was 'published'

commit;

-- Verification 1: expect 4 rows, every one 'draft'.
select slug, status
from public.products
where slug in (
  'wifi-dome-camera-4mp',
  'rfid-door-access-kit',
  'two-way-radio-8ch',
  'electric-lock-magnetic'
)
order by slug;

-- Verification 2: expect 0.
select count(*) as still_published
from public.products
where status = 'published'
  and slug in (
    'wifi-dome-camera-4mp',
    'rfid-door-access-kit',
    'two-way-radio-8ch',
    'electric-lock-magnetic'
  );

-- Verification 3: expect 21 published products (25 - 4), matching the
-- storefront's visible count.
select count(*) as published_total from public.products where status = 'published';
