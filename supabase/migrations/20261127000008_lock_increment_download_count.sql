-- Phase 1 hardening — grants only. No table, column, row or function body is
-- touched; nothing here changes behaviour for a legitimate caller.
--
-- Finding: on staging, `public.increment_download_count(uuid)` is
-- EXECUTE-granted to `anon` and `authenticated`
-- (`20260501000008_download_counters.sql` grants it explicitly), and it is
-- `security definer` with `set search_path = public`.
--
-- That grant is not needed. The only caller in this repo is
-- `src/lib/downloads/register.ts`, which builds the service-role client
-- (`createAdminClient()`) and calls the RPC from a server action. No browser
-- code calls it, and `public.downloads` has no UPDATE grant for `anon` or
-- `authenticated`, so this function is the *only* public write path to
-- `downloads.download_count`.
--
-- What the open grant allows, with the anon key every browser already has:
-- calling `increment_download_count('<any active download id>')` in a loop. The
-- function only ever adds one per call, so it cannot be used to corrupt or
-- delete anything — but it inflates a public metric without limit, bypassing
-- the per-visitor dedupe and `check_rate_limit` gate in `register.ts` (those
-- live in the app, not in the function). A download counter that any visitor
-- can set is not a measurement.
--
-- So: same lock as `20261127000007_lock_commit_order_stock.sql`, one function.
--
-- Guarded, unlike migration 7: `20260501000008_download_counters.sql` is marked
-- "C6 PROPOSAL — NOT APPLIED", so a database may legitimately have no such
-- function. There the migration reports it and does nothing; it does not error,
-- because an absent counter is not a stock-safety problem. Re-running is
-- harmless either way.
--
-- Ordering: if `20260501000008` is applied *after* this file, it re-grants
-- `anon` and `authenticated` — apply this file again (or the `05` rows 25–26
-- check below FAILs). Verification:
--
-- select to_regprocedure('public.increment_download_count(uuid)') is not null as present,
--        has_function_privilege('anon',          'public.increment_download_count(uuid)', 'EXECUTE') as anon_execute,          -- false
--        has_function_privilege('authenticated', 'public.increment_download_count(uuid)', 'EXECUTE') as authenticated_execute, -- false
--        has_function_privilege('service_role',  'public.increment_download_count(uuid)', 'EXECUTE') as service_role_execute;  -- true
--
-- The same two anon/authenticated assertions are rows 25–26 of
-- docs/rollout/05-verify-after-migration-1.sql, and the row for this function
-- in docs/rollout/09-grants-matrix.sql must read false / false / true.
--
-- Rollback: docs/rollback/20261127000008_lock_increment_download_count.down.sql

do $$
begin
  if to_regprocedure('public.increment_download_count(uuid)') is null then
    raise notice 'increment_download_count(uuid) does not exist here — 20260501000008_download_counters.sql was never applied, nothing to lock';
  else
    execute 'revoke all on function public.increment_download_count(uuid) from public';
    execute 'revoke all on function public.increment_download_count(uuid) from anon';
    execute 'revoke all on function public.increment_download_count(uuid) from authenticated';
    execute 'grant execute on function public.increment_download_count(uuid) to service_role';
    raise notice 'increment_download_count(uuid) locked to service_role';
  end if;
end $$;
