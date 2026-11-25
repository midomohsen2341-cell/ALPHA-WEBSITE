-- Phase 1 — schedule the expired-hold sweep with pg_cron.
--
-- Applied BY HAND in the Supabase SQL Editor, after
-- 20261120000001_inventory_core.sql (which owns
-- `release_expired_reservations`). The job lives in the database's `cron`
-- schema, not in `public`, so it is NOT created by a restore and must be
-- re-created on EVERY environment (staging, production) by running this file.
--
-- Requirements, in the order they can bite:
--   * pg_cron must be available on the Supabase plan. It is created below with
--     `create extension if not exists`; on Supabase the extension is
--     allowlisted and this succeeds from the SQL Editor as the project owner.
--   * The job runs as `postgres` (the role that scheduled it), i.e. with
--     superuser rights. `release_expired_reservations` is SECURITY DEFINER and
--     service_role-only, so the scheduled call still executes as its owner and
--     does not need an extra grant.
--   * Every 5 minutes, so an abandoned online hold is freed 30–35 minutes after
--     checkout with no manual call. COD orders are skipped inside the function
--     and are never touched by this sweep.
--
-- Re-running the file is safe and is also how the schedule is changed: the
-- existing job of the same name is unscheduled first, so there is never a
-- second copy running in parallel.
--
-- Rollback: docs/rollback/20261121000006_cron_release_expired.down.sql
-- Verify:   docs/rollout/10-verify-cron.sql

create extension if not exists pg_cron with schema pg_catalog;

-- `cron.schedule()` with an existing jobname adds a second job instead of
-- replacing it, so the old one is removed by id first. `cron.unschedule` takes
-- the id, not the name, which is why this loops over `cron.job`.
do $$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select jobid
      from cron.job
     where jobname = 'release-expired-reservations'
  loop
    perform cron.unschedule(v_job_id);
  end loop;
end;
$$;

-- No arguments on purpose: `p_limit` has a default of 50, so one run sweeps at
-- most 50 orders and the next run picks up anything left over.
select cron.schedule(
  'release-expired-reservations',
  '*/5 * * * *',
  $$select public.release_expired_reservations();$$
);
