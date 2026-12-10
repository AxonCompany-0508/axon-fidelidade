
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if not exists (select 1 from vault.secrets where name = 'axon_client_ads_project_url') then
    perform vault.create_secret(
      'https://yeziacunsnvelzewualv.supabase.co',
      'axon_client_ads_project_url',
      'Axon Client Ads sync endpoint base URL'
    );
  end if;

  if not exists (select 1 from vault.secrets where name = 'axon_client_ads_publishable_key') then
    perform vault.create_secret(
      'sb_publishable_nPRkoQ4b8kYY4Ohv16-u-w_bULSbaNt',
      'axon_client_ads_publishable_key',
      'Publishable key used by the scheduled Axon ads sync request'
    );
  end if;

  if not exists (select 1 from vault.secrets where name = 'axon_client_ads_cron_secret') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'axon_client_ads_cron_secret',
      'Private shared secret for scheduled Axon ads synchronization'
    );
  end if;
end;
$$;

create or replace function public.axon_client_ads_get_cron_secret()
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_secret text;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Acesso negado';
  end if;

  select s.decrypted_secret
    into v_secret
  from vault.decrypted_secrets as s
  where s.name = 'axon_client_ads_cron_secret';

  if v_secret is null then
    raise exception 'Segredo de sincronização agendada não configurado';
  end if;

  return v_secret;
end;
$function$;

revoke all on function public.axon_client_ads_get_cron_secret() from public, anon, authenticated;
grant execute on function public.axon_client_ads_get_cron_secret() to service_role;

create or replace function public.axon_client_get_performance_sync_status(
  p_client_id uuid,
  p_agency_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_account_count integer := 0;
  v_pending_count integer := 0;
  v_error_count integer := 0;
  v_last_synced_at timestamptz;
  v_last_run_status text;
  v_last_run_at timestamptz;
  v_status text;
begin
  if auth.uid() is null
     or not public.axon_client_is_client(p_client_id, p_agency_id) then
    raise exception 'Acesso negado';
  end if;

  select
    count(*)::integer,
    count(*) filter (where a.last_synced_at is null)::integer,
    count(*) filter (where a.status = 'error')::integer,
    min(a.last_synced_at)
  into v_account_count, v_pending_count, v_error_count, v_last_synced_at
  from public.axon_client_ad_accounts as a
  where a.client_id = p_client_id
    and a.agency_id = p_agency_id;

  select r.status, coalesce(r.finished_at, r.started_at, r.created_at)
    into v_last_run_status, v_last_run_at
  from public.axon_client_ad_sync_runs as r
  where r.client_id = p_client_id
    and r.agency_id = p_agency_id
  order by r.created_at desc
  limit 1;

  v_status := case
    when v_account_count = 0 then 'not_connected'
    when v_error_count > 0 then 'attention'
    when v_pending_count > 0 then 'pending'
    else 'connected'
  end;

  return jsonb_build_object(
    'status', v_status,
    'account_count', v_account_count,
    'pending_count', v_pending_count,
    'error_count', v_error_count,
    'last_synced_at', v_last_synced_at,
    'last_run_status', v_last_run_status,
    'last_run_at', v_last_run_at,
    'sync_interval_hours', 6
  );
end;
$function$;

revoke all on function public.axon_client_get_performance_sync_status(uuid, uuid) from public, anon;
grant execute on function public.axon_client_get_performance_sync_status(uuid, uuid) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'axon_client_performance_snapshots'
    ) then
      alter publication supabase_realtime add table public.axon_client_performance_snapshots;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'axon_client_campaigns'
    ) then
      alter publication supabase_realtime add table public.axon_client_campaigns;
    end if;
  end if;
end;
$$;
