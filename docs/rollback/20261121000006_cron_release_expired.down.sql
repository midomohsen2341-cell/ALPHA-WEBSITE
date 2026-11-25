-- Rollback for 20261121000006_cron_release_expired.sql
--
-- Removes the schedule only. The migration created no table, no column, no
-- function and no data: `release_expired_reservations` belongs to
-- 20261120000001_inventory_core.sql and is rolled back by its own down file.
--
-- After this, expired online holds are freed only by a manual run of
-- `select public.release_expired_reservations(50);`. Safe to run twice.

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
