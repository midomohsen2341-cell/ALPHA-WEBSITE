-- 20260501000007_reviews_guest_insert.sql
--
-- PROPOSED, NOT APPLIED. Apply manually in the Supabase SQL Editor.
--
-- Why: the storefront review form accepts reviews from visitors who are not
-- signed in. The current policy (`reviews_insert_auth`) only allows a signed-in
-- user to insert a row for themselves, so the server action has to use the
-- service-role key to store a pending review.
--
-- With this policy the action can insert with the published anon key instead:
--   * anonymous visitors may insert only rows with `is_approved = false`
--     and `user_id is null`, so nothing becomes public without moderation;
--   * signed-in inserts keep their existing behaviour;
--   * reads are unchanged: `reviews_public_read_approved` still shows only
--     approved rows to the public.
--
-- After applying, remove `createAdminClient()` from
-- `src/lib/reviews/actions.ts` and insert with the user-scoped client.

drop policy if exists "reviews_insert_public_pending" on public.reviews;

create policy "reviews_insert_public_pending" on public.reviews
  for insert to anon
  with check (
    is_approved = false
    and user_id is null
    and rating between 1 and 5
    and char_length(coalesce(author_name, '')) between 2 and 80
    and char_length(coalesce(body, '')) between 10 and 2000
  );

-- Optional hardening: one pending review per product, name and hour, so a single
-- visitor cannot flood the moderation queue. Commented out because it needs a
-- generated column; enable only if you want the extra guard.
--
-- alter table public.reviews
--   add column if not exists pending_fingerprint text
--   generated always as (
--     case when is_approved then null
--          else md5(coalesce(author_name, '') || ':' || product_id::text || ':' || to_char(created_at, 'YYYYMMDDHH24'))
--     end
--   ) stored;
-- create unique index if not exists reviews_pending_fingerprint_key
--   on public.reviews (pending_fingerprint)
--   where pending_fingerprint is not null;
