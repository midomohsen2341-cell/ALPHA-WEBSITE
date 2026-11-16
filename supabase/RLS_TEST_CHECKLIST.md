# Phase 2 RLS Test Checklist (Supabase)

Run after applying migrations and seed with a real Supabase project.

## Setup
- [ ] Apply migrations in order: `20260501000000_initial_schema.sql`, `20260501000001_rls_policies.sql`, `20260501000002_storage_buckets.sql`.
- [ ] Run `npm run db:seed` with `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set.
- [ ] Create test users: a regular `customer`, and users/promoted profiles for `admin`, `editor`, `support` (set `profiles.role` via SQL as admin/service role).

## Public (anon) access
- [ ] `select * from brands where is_active=true` returns seeded brands.
- [ ] `select * from categories where is_active=true` returns main + sub categories.
- [ ] `select * from products where status='published'` returns seeded products.
- [ ] `select * from hero_slides where is_active=true` returns 3 slides.
- [ ] `select * from blog_posts where status='published'` returns posts.
- [ ] `select * from faqs where is_active=true` returns FAQs.
- [ ] `select * from pages where status='published'` returns legal/about pages.
- [ ] Anon **cannot** `insert/update/delete` products, categories, brands, posts, faqs, pages, settings.
- [ ] Anon **can** `insert` into `newsletter_subscribers` and `contact_messages` (public forms).

## Authenticated customer (own data)
- [ ] Customer can `select/insert/update/delete` only their `profiles` row (`id = auth.uid()`).
- [ ] Customer can CRUD only their `addresses` and `wishlist` rows.
- [ ] Customer can `insert` `reviews` (user_id = self) and can `select` only their own reviews or `is_approved=true` reviews.
- [ ] Customer **cannot** read other users’ profiles/addresses/wishlist/contact messages/newsletter rows.
- [ ] Customer **cannot** write to content tables (products/categories/blog/faqs/pages/settings/storage management) unless role permits.

## Staff roles
- [ ] `admin`/`editor` can manage content (products, categories, brands, hero, blog, faqs, downloads, pages, settings) per policies.
- [ ] `support` can read contact messages/newsletter (and limited operational data) only as defined by policies; verify no privilege escalation.
- [ ] `admin` can manage roles/profiles as defined (be careful: role changes should be restricted to admin/service role).

## Storage buckets
- [ ] Public read works for intended public buckets (product/brand/hero/blog/downloads assets) as configured.
- [ ] `avatars`: users can upload/update only their own path; public/users read per policy.
- [ ] Anon/users cannot write to restricted buckets (product-images, brand-logos, hero-slides, blog-covers, downloads) unless staff policy allows.

## Service role / seed
- [ ] Seed runs with `SUPABASE_SERVICE_ROLE_KEY` (bypasses RLS) and completes without policy errors.

## Notes
- Policies in `20260501000001_rls_policies.sql` are the source of truth; adjust this checklist if policy names/intent change.
- `contact_messages` and `newsletter_subscribers` inserts from website may use anon key; rate limiting is enforced in app code (`src/lib/form-actions.ts`, `src/lib/rate-limit.ts`).
