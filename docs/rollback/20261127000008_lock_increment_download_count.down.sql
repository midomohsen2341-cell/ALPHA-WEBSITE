-- Rollback for 20261127000008_lock_increment_download_count.sql
--
-- ⛔ NEVER RUN ON PRODUCTION. Like the migration-7 down script, this one restores
-- a hole rather than fixing anything: it re-grants EXECUTE to `anon` and
-- `authenticated`, which is what `20260501000008_download_counters.sql` grants
-- on a fresh database. With the public anon key, anyone can then inflate
-- `downloads.download_count` for any active download, without limit and without
-- a visitor. There is no feature in this app that needs that grant.
--
-- Only reason to run it at all: a caller you control calls the RPC with a
-- browser session (PostgREST as `authenticated`) and breaks with "permission
-- denied for function". The fix is that caller using the service-role client
-- (`createAdminClient()`, as `src/lib/downloads/register.ts` does), not this
-- file.
--
-- No table, column, row or function body is touched. Re-applying the migration
-- after this file restores the lock.
--
-- Guarded like the migration: a database without the function (20260501000008
-- never applied) gets a notice, not an error.

do $$
begin
  if to_regprocedure('public.increment_download_count(uuid)') is null then
    raise notice 'increment_download_count(uuid) does not exist here, nothing to re-grant';
  else
    execute 'grant execute on function public.increment_download_count(uuid) to anon';
    execute 'grant execute on function public.increment_download_count(uuid) to authenticated';
    execute 'grant execute on function public.increment_download_count(uuid) to service_role';
    raise warning 'increment_download_count(uuid) is anon-executable again — this re-opens the counter-inflation hole';
  end if;
end $$;
