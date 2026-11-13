-- Phase 2: Storage buckets and policies

-- Create buckets (idempotent)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('product-images', 'product-images', true, 5242880, array['image/jpeg','image/png','image/webp','image/avif']),
  ('brand-logos', 'brand-logos', true, 2097152, array['image/jpeg','image/png','image/webp','image/svg+xml']),
  ('hero-slides', 'hero-slides', true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('blog-covers', 'blog-covers', true, 5242880, array['image/jpeg','image/png','image/webp']),
  ('downloads', 'downloads', true, 52428800, array['application/pdf','application/zip','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('avatars', 'avatars', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage policies: public read for public buckets; staff manage content buckets; users manage own avatars
-- Note: storage.objects RLS is separate from public tables.

drop policy if exists "public_read_product_images" on storage.objects;
create policy "public_read_product_images" on storage.objects
  for select using (bucket_id in ('product-images','brand-logos','hero-slides','blog-covers','downloads'));

drop policy if exists "staff_manage_product_images" on storage.objects;
create policy "staff_manage_product_images" on storage.objects
  for all using (
    bucket_id in ('product-images','brand-logos','hero-slides','blog-covers','downloads')
    and public.can_manage_content()
  ) with check (
    bucket_id in ('product-images','brand-logos','hero-slides','blog-covers','downloads')
    and public.can_manage_content()
  );

drop policy if exists "public_read_avatars" on storage.objects;
create policy "public_read_avatars" on storage.objects
  for select using (bucket_id = 'avatars');

drop policy if exists "users_manage_own_avatars" on storage.objects;
create policy "users_manage_own_avatars" on storage.objects
  for all using (
    bucket_id = 'avatars'
    and (auth.uid()::text = (storage.foldername(name))[1] or public.is_admin())
  ) with check (
    bucket_id = 'avatars'
    and (auth.uid()::text = (storage.foldername(name))[1] or public.is_admin())
  );
