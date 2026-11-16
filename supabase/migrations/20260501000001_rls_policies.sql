-- Phase 2: RLS policies
-- Public read of published content; users own their data; role-based staff access.

-- Helper: get current user's role from profiles (security definer to avoid RLS recursion)
create or replace function public.current_user_role()
returns user_role
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'editor', 'support')
  );
$$;

create or replace function public.can_manage_content()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('admin', 'editor')
  );
$$;

-- Enable RLS
alter table public.profiles enable row level security;
alter table public.brands enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.reviews enable row level security;
alter table public.hero_slides enable row level security;
alter table public.blog_posts enable row level security;
alter table public.faqs enable row level security;
alter table public.downloads enable row level security;
alter table public.settings enable row level security;
alter table public.pages enable row level security;
alter table public.newsletter_subscribers enable row level security;
alter table public.contact_messages enable row level security;
alter table public.addresses enable row level security;
alter table public.wishlist enable row level security;

-- PROFILES
drop policy if exists "profiles_select_own_or_staff" on public.profiles;
create policy "profiles_select_own_or_staff" on public.profiles
  for select using (auth.uid() = id or public.is_staff());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id)
  with check (
    auth.uid() = id
    and (role = (select role from public.profiles p where p.id = auth.uid()) or public.is_admin())
  );

drop policy if exists "profiles_insert_service_or_self" on public.profiles;
create policy "profiles_insert_service_or_self" on public.profiles
  for insert with check (auth.uid() = id or public.is_admin());

-- BRANDS (public read active; content managers write)
drop policy if exists "brands_public_read" on public.brands;
create policy "brands_public_read" on public.brands
  for select using (is_active = true or public.can_manage_content());

drop policy if exists "brands_manage" on public.brands;
create policy "brands_manage" on public.brands
  for all using (public.can_manage_content()) with check (public.can_manage_content());

-- CATEGORIES
drop policy if exists "categories_public_read" on public.categories;
create policy "categories_public_read" on public.categories
  for select using (is_active = true or public.can_manage_content());

drop policy if exists "categories_manage" on public.categories;
create policy "categories_manage" on public.categories
  for all using (public.can_manage_content()) with check (public.can_manage_content());

-- PRODUCTS
drop policy if exists "products_public_read" on public.products;
create policy "products_public_read" on public.products
  for select using (status = 'published' or public.can_manage_content());

drop policy if exists "products_manage" on public.products;
create policy "products_manage" on public.products
  for all using (public.can_manage_content()) with check (public.can_manage_content());

-- REVIEWS
drop policy if exists "reviews_public_read_approved" on public.reviews;
create policy "reviews_public_read_approved" on public.reviews
  for select using (is_approved = true or user_id = auth.uid() or public.is_staff());

drop policy if exists "reviews_insert_auth" on public.reviews;
create policy "reviews_insert_auth" on public.reviews
  for insert to authenticated
  with check (user_id = auth.uid() and is_approved = false);

drop policy if exists "reviews_update_own_or_staff" on public.reviews;
create policy "reviews_update_own_or_staff" on public.reviews
  for update using (user_id = auth.uid() or public.is_staff())
  with check (user_id = auth.uid() or public.is_staff());

drop policy if exists "reviews_delete_own_or_staff" on public.reviews;
create policy "reviews_delete_own_or_staff" on public.reviews
  for delete using (user_id = auth.uid() or public.is_staff());

-- HERO SLIDES
drop policy if exists "hero_public_read" on public.hero_slides;
create policy "hero_public_read" on public.hero_slides
  for select using (is_active = true or public.can_manage_content());

drop policy if exists "hero_manage" on public.hero_slides;
create policy "hero_manage" on public.hero_slides
  for all using (public.can_manage_content()) with check (public.can_manage_content());

-- BLOG POSTS
drop policy if exists "blog_public_read" on public.blog_posts;
create policy "blog_public_read" on public.blog_posts
  for select using (status = 'published' or public.can_manage_content());

drop policy if exists "blog_manage" on public.blog_posts;
create policy "blog_manage" on public.blog_posts
  for all using (public.can_manage_content()) with check (public.can_manage_content());

-- FAQS
drop policy if exists "faqs_public_read" on public.faqs;
create policy "faqs_public_read" on public.faqs
  for select using (is_active = true or public.can_manage_content());

drop policy if exists "faqs_manage" on public.faqs;
create policy "faqs_manage" on public.faqs
  for all using (public.can_manage_content()) with check (public.can_manage_content());

-- DOWNLOADS
drop policy if exists "downloads_public_read" on public.downloads;
create policy "downloads_public_read" on public.downloads
  for select using (is_active = true or public.can_manage_content());

drop policy if exists "downloads_manage" on public.downloads;
create policy "downloads_manage" on public.downloads
  for all using (public.can_manage_content()) with check (public.can_manage_content());

-- SETTINGS (public read; admin write)
drop policy if exists "settings_public_read" on public.settings;
create policy "settings_public_read" on public.settings
  for select using (true);

drop policy if exists "settings_admin_write" on public.settings;
create policy "settings_admin_write" on public.settings
  for all using (public.is_admin()) with check (public.is_admin());

-- PAGES
drop policy if exists "pages_public_read" on public.pages;
create policy "pages_public_read" on public.pages
  for select using (status = 'published' or public.can_manage_content());

drop policy if exists "pages_manage" on public.pages;
create policy "pages_manage" on public.pages
  for all using (public.can_manage_content()) with check (public.can_manage_content());

-- NEWSLETTER (public insert to subscribe; staff read/manage)
drop policy if exists "newsletter_insert_public" on public.newsletter_subscribers;
create policy "newsletter_insert_public" on public.newsletter_subscribers
  for insert with check (true);

drop policy if exists "newsletter_select_staff" on public.newsletter_subscribers;
create policy "newsletter_select_staff" on public.newsletter_subscribers
  for select using (public.is_staff());

drop policy if exists "newsletter_update_staff" on public.newsletter_subscribers;
create policy "newsletter_update_staff" on public.newsletter_subscribers
  for update using (public.is_staff()) with check (public.is_staff());

-- CONTACT MESSAGES (public insert; staff read/manage)
drop policy if exists "contact_insert_public" on public.contact_messages;
create policy "contact_insert_public" on public.contact_messages
  for insert with check (true);

drop policy if exists "contact_select_staff" on public.contact_messages;
create policy "contact_select_staff" on public.contact_messages
  for select using (public.is_staff());

drop policy if exists "contact_update_staff" on public.contact_messages;
create policy "contact_update_staff" on public.contact_messages
  for update using (public.is_staff()) with check (public.is_staff());

-- ADDRESSES (users own their rows)
drop policy if exists "addresses_own" on public.addresses;
create policy "addresses_own" on public.addresses
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "addresses_staff_read" on public.addresses;
create policy "addresses_staff_read" on public.addresses
  for select using (public.is_staff());

-- WISHLIST (users own their rows)
drop policy if exists "wishlist_own" on public.wishlist;
create policy "wishlist_own" on public.wishlist
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
