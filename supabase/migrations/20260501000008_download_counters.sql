-- C6 PROPOSAL — NOT APPLIED. The owner runs this manually in the Supabase SQL Editor.
--
-- Adds a download counter to public.downloads and a SECURITY DEFINER function
-- that can only ever add one to an active row. The site works without this
-- migration: no number is displayed and counting is skipped silently.
--
-- The public role never gets UPDATE on public.downloads, so a visitor cannot set
-- the counter to an arbitrary value; the only write path is this function.

alter table public.downloads
  add column if not exists download_count bigint not null default 0;

comment on column public.downloads.download_count is
  'Incremented only through public.increment_download_count(uuid).';

create or replace function public.increment_download_count(p_download_id uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  new_count bigint;
begin
  update public.downloads
     set download_count = download_count + 1
   where id = p_download_id
     and is_active = true
  returning download_count into new_count;

  return coalesce(new_count, 0);
end;
$$;

revoke all on function public.increment_download_count(uuid) from public;
grant execute on function public.increment_download_count(uuid) to anon, authenticated;

-- Optional, for admin reports: quick sum of all counted downloads.
-- select coalesce(sum(download_count), 0) from public.downloads;
