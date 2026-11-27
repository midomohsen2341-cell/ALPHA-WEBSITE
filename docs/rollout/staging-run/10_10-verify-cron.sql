-- EXPECTED ON STAGING: PASS, outcome C (rows 1-4 PASS, row 7 = 0) — READ ONLY — order 10/13
-- READ-ONLY. Verify 20261121000006_cron_release_expired.sql.
--
-- Run only AFTER that migration. Every row here reads `cron.job` /
-- `cron.job_run_details`, so if pg_cron is not installed on this project the
-- statement fails with "relation cron.job does not exist" — that failure is the
-- diagnosis (the extension is unavailable on the plan, or the migration was
-- never applied), not a bug in this file.
--
-- Expected: checks 1–4 PASS, check 7 "0". Rows 5, 6, 8, 9 and 10 are INFO
-- baselines (username, database, recent run counts, last run time, clock).
--
-- A brand-new job has no run history for up to 5 minutes; 8 and 9 report that
-- honestly ("never"). Re-run after ten minutes for the real cadence.

select n, check_name, expected, actual,
       case when expected = actual then 'PASS'
            when expected = 'INFO' then 'INFO'
            else 'FAIL' end as status
from (
  values
  (1, 'job release-expired-reservations exists',
       'true',
       (select (count(*) > 0)::text
          from cron.job where jobname = 'release-expired-reservations')),

  (2, 'job is active',
       'true',
       coalesce((select bool_and(active)::text
                   from cron.job where jobname = 'release-expired-reservations'), 'false')),

  (3, 'schedule is every 5 minutes',
       '*/5 * * * *',
       coalesce((select max(schedule)
                   from cron.job where jobname = 'release-expired-reservations'), 'n/a')),

  (4, 'command calls release_expired_reservations',
       'true',
       coalesce((select bool_and(position('release_expired_reservations' in command) > 0)::text
                   from cron.job where jobname = 'release-expired-reservations'), 'false')),

  (5, 'job runs as',
       'INFO',
       coalesce((select max(username)
                   from cron.job where jobname = 'release-expired-reservations'), 'n/a')),

  (6, 'job database',
       'INFO',
       coalesce((select max(database::text)
                   from cron.job where jobname = 'release-expired-reservations'), 'n/a')),

  (7, 'failed runs in the last hour',
       '0',
       (select count(*)::text
          from cron.job_run_details d
          join cron.job j on j.jobid = d.jobid
         where j.jobname = 'release-expired-reservations'
           and d.status = 'failed'
           and d.start_time > now() - interval '1 hour')),

  (8, 'runs in the last hour (succeeded / failed)',
       'INFO',
       (select count(*) filter (where d.status = 'succeeded')::text || ' / ' ||
               count(*) filter (where d.status = 'failed')::text
          from cron.job_run_details d
          join cron.job j on j.jobid = d.jobid
         where j.jobname = 'release-expired-reservations'
           and d.start_time > now() - interval '1 hour')),

  (9, 'last run started at',
       'INFO',
       coalesce((select max(d.start_time)::text
                   from cron.job_run_details d
                   join cron.job j on j.jobid = d.jobid
                  where j.jobname = 'release-expired-reservations'), 'never')),

  (10, 'database time now',
       'INFO',
       now()::text)
) as t(n, check_name, expected, actual)
order by n;
