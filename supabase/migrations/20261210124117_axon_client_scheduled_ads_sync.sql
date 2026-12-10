
do $$
declare
  existing_job record;
begin
  for existing_job in
    select jobid from cron.job where jobname = 'axon-client-ads-auto-sync'
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;
end;
$$;

select cron.schedule(
  'axon-client-ads-auto-sync',
  '0 */6 * * *',
  $cron$
    select net.http_post(
      url := (
        select decrypted_secret
        from vault.decrypted_secrets
        where name = 'axon_client_ads_project_url'
      ) || '/functions/v1/axon-client-ads',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'axon_client_ads_publishable_key'
        ),
        'x-axon-cron-secret', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'axon_client_ads_cron_secret'
        )
      ),
      body := jsonb_build_object('action', 'scheduled_sync'),
      timeout_milliseconds := 600000
    ) as request_id;
  $cron$
);
