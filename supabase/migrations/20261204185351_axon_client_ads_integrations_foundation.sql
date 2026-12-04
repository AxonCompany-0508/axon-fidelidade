
-- Foundation for centralized Meta Ads and Google Ads integrations.
-- Additive only: keeps existing campaigns and manual performance snapshots intact.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

create table if not exists private.axon_client_ad_connections (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  platform text not null check (platform in ('meta_ads', 'google_ads')),
  external_manager_account_id text,
  connection_label text,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'expired', 'revoked', 'error')),
  access_token_secret_id uuid,
  refresh_token_secret_id uuid,
  access_token_expires_at timestamptz,
  granted_scopes text[] not null default '{}',
  last_verified_at timestamptz,
  last_error_code text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists axon_client_ad_connections_agency_platform_idx
  on private.axon_client_ad_connections (agency_id, platform, status);

create unique index if not exists axon_client_ad_connections_manager_unique
  on private.axon_client_ad_connections (agency_id, platform, external_manager_account_id)
  where external_manager_account_id is not null;

create table if not exists private.axon_client_ad_oauth_states (
  state_hash text primary key,
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  platform text not null check (platform in ('meta_ads', 'google_ads')),
  initiated_by uuid not null references auth.users(id) on delete cascade,
  redirect_uri text not null,
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists axon_client_ad_oauth_states_expiry_idx
  on private.axon_client_ad_oauth_states (expires_at);

revoke all on all tables in schema private from public, anon, authenticated;
grant all on all tables in schema private to service_role;

create table if not exists public.axon_client_ad_accounts (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  client_id uuid not null,
  connection_id uuid references private.axon_client_ad_connections(id) on delete set null,
  platform text not null check (platform in ('meta_ads', 'google_ads')),
  external_account_id text not null,
  external_account_name text,
  external_manager_account_id text,
  account_currency char(3) not null default 'BRL',
  account_timezone text,
  status text not null default 'pending'
    check (status in ('pending', 'active', 'paused', 'error', 'revoked')),
  last_synced_at timestamptz,
  last_sync_error_code text,
  last_sync_error_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint axon_client_ad_accounts_client_agency_fk
    foreign key (client_id, agency_id)
    references public.axon_client_clients(id, agency_id) on delete cascade,
  constraint axon_client_ad_accounts_id_agency_client_key
    unique (id, agency_id, client_id),
  constraint axon_client_ad_accounts_agency_platform_external_key
    unique (agency_id, platform, external_account_id)
);

create index if not exists axon_client_ad_accounts_client_idx
  on public.axon_client_ad_accounts (agency_id, client_id, platform);

create table if not exists public.axon_client_ad_campaign_links (
  id uuid primary key default gen_random_uuid(),
  ad_account_id uuid not null,
  agency_id uuid not null,
  client_id uuid not null,
  campaign_id uuid,
  external_campaign_id text not null,
  external_campaign_name text not null,
  external_status text,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint axon_client_ad_campaign_links_account_fk
    foreign key (ad_account_id, agency_id, client_id)
    references public.axon_client_ad_accounts(id, agency_id, client_id) on delete cascade,
  constraint axon_client_ad_campaign_links_campaign_fk
    foreign key (campaign_id, client_id, agency_id)
    references public.axon_client_campaigns(id, client_id, agency_id) on delete set null,
  constraint axon_client_ad_campaign_links_external_unique
    unique (ad_account_id, external_campaign_id),
  constraint axon_client_ad_campaign_links_id_agency_client_key
    unique (id, agency_id, client_id)
);

create index if not exists axon_client_ad_campaign_links_campaign_idx
  on public.axon_client_ad_campaign_links (campaign_id)
  where campaign_id is not null;

create table if not exists public.axon_client_ad_daily_metrics (
  id uuid primary key default gen_random_uuid(),
  ad_account_id uuid not null,
  agency_id uuid not null,
  client_id uuid not null,
  campaign_link_id uuid,
  external_campaign_id text not null,
  metric_date date not null,
  spend numeric(14,2) not null default 0 check (spend >= 0),
  impressions bigint not null default 0 check (impressions >= 0),
  reach bigint not null default 0 check (reach >= 0),
  clicks bigint not null default 0 check (clicks >= 0),
  leads bigint not null default 0 check (leads >= 0),
  conversions bigint not null default 0 check (conversions >= 0),
  conversion_value numeric(14,2) check (conversion_value is null or conversion_value >= 0),
  ctr numeric(12,6),
  cpc numeric(14,6),
  cpm numeric(14,6),
  currency char(3) not null default 'BRL',
  action_breakdown jsonb not null default '{}'::jsonb,
  synced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint axon_client_ad_daily_metrics_account_fk
    foreign key (ad_account_id, agency_id, client_id)
    references public.axon_client_ad_accounts(id, agency_id, client_id) on delete cascade,
  constraint axon_client_ad_daily_metrics_campaign_link_fk
    foreign key (campaign_link_id, agency_id, client_id)
    references public.axon_client_ad_campaign_links(id, agency_id, client_id) on delete set null,
  constraint axon_client_ad_daily_metrics_unique
    unique (ad_account_id, external_campaign_id, metric_date)
);

create index if not exists axon_client_ad_daily_metrics_client_date_idx
  on public.axon_client_ad_daily_metrics (agency_id, client_id, metric_date desc);

create index if not exists axon_client_ad_daily_metrics_campaign_date_idx
  on public.axon_client_ad_daily_metrics (campaign_link_id, metric_date desc)
  where campaign_link_id is not null;

create table if not exists public.axon_client_ad_sync_runs (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  client_id uuid not null,
  ad_account_id uuid,
  platform text not null check (platform in ('meta_ads', 'google_ads')),
  sync_kind text not null default 'incremental'
    check (sync_kind in ('initial_backfill', 'incremental', 'manual_retry')),
  period_start date,
  period_end date,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'success', 'partial', 'failed')),
  campaigns_seen integer not null default 0 check (campaigns_seen >= 0),
  rows_upserted integer not null default 0 check (rows_upserted >= 0),
  error_code text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  constraint axon_client_ad_sync_runs_client_agency_fk
    foreign key (client_id, agency_id)
    references public.axon_client_clients(id, agency_id) on delete cascade,
  constraint axon_client_ad_sync_runs_account_fk
    foreign key (ad_account_id, agency_id, client_id)
    references public.axon_client_ad_accounts(id, agency_id, client_id) on delete cascade,
  constraint axon_client_ad_sync_runs_period_check
    check (period_start is null or period_end is null or period_start <= period_end)
);

create index if not exists axon_client_ad_sync_runs_agency_recent_idx
  on public.axon_client_ad_sync_runs (agency_id, created_at desc);

create index if not exists axon_client_ad_sync_runs_account_recent_idx
  on public.axon_client_ad_sync_runs (ad_account_id, created_at desc)
  where ad_account_id is not null;

alter table public.axon_client_ad_accounts enable row level security;
alter table public.axon_client_ad_campaign_links enable row level security;
alter table public.axon_client_ad_daily_metrics enable row level security;
alter table public.axon_client_ad_sync_runs enable row level security;

revoke all on public.axon_client_ad_accounts from public, anon;
revoke all on public.axon_client_ad_campaign_links from public, anon;
revoke all on public.axon_client_ad_daily_metrics from public, anon;
revoke all on public.axon_client_ad_sync_runs from public, anon;

grant select, insert, update, delete on public.axon_client_ad_accounts to authenticated;
grant select, insert, update, delete on public.axon_client_ad_campaign_links to authenticated;
grant select on public.axon_client_ad_daily_metrics to authenticated;
grant select on public.axon_client_ad_sync_runs to authenticated;

grant all on public.axon_client_ad_accounts to service_role;
grant all on public.axon_client_ad_campaign_links to service_role;
grant all on public.axon_client_ad_daily_metrics to service_role;
grant all on public.axon_client_ad_sync_runs to service_role;

drop policy if exists axon_client_ad_accounts_select on public.axon_client_ad_accounts;
create policy axon_client_ad_accounts_select
  on public.axon_client_ad_accounts for select to authenticated
  using (public.axon_client_is_member(agency_id));

drop policy if exists axon_client_ad_accounts_insert on public.axon_client_ad_accounts;
create policy axon_client_ad_accounts_insert
  on public.axon_client_ad_accounts for insert to authenticated
  with check (public.axon_client_is_admin(agency_id));

drop policy if exists axon_client_ad_accounts_update on public.axon_client_ad_accounts;
create policy axon_client_ad_accounts_update
  on public.axon_client_ad_accounts for update to authenticated
  using (public.axon_client_is_admin(agency_id))
  with check (public.axon_client_is_admin(agency_id));

drop policy if exists axon_client_ad_accounts_delete on public.axon_client_ad_accounts;
create policy axon_client_ad_accounts_delete
  on public.axon_client_ad_accounts for delete to authenticated
  using (public.axon_client_is_admin(agency_id));

drop policy if exists axon_client_ad_campaign_links_select on public.axon_client_ad_campaign_links;
create policy axon_client_ad_campaign_links_select
  on public.axon_client_ad_campaign_links for select to authenticated
  using (public.axon_client_is_member(agency_id));

drop policy if exists axon_client_ad_campaign_links_insert on public.axon_client_ad_campaign_links;
create policy axon_client_ad_campaign_links_insert
  on public.axon_client_ad_campaign_links for insert to authenticated
  with check (public.axon_client_is_admin(agency_id));

drop policy if exists axon_client_ad_campaign_links_update on public.axon_client_ad_campaign_links;
create policy axon_client_ad_campaign_links_update
  on public.axon_client_ad_campaign_links for update to authenticated
  using (public.axon_client_is_admin(agency_id))
  with check (public.axon_client_is_admin(agency_id));

drop policy if exists axon_client_ad_campaign_links_delete on public.axon_client_ad_campaign_links;
create policy axon_client_ad_campaign_links_delete
  on public.axon_client_ad_campaign_links for delete to authenticated
  using (public.axon_client_is_admin(agency_id));

drop policy if exists axon_client_ad_daily_metrics_select on public.axon_client_ad_daily_metrics;
create policy axon_client_ad_daily_metrics_select
  on public.axon_client_ad_daily_metrics for select to authenticated
  using (public.axon_client_can_access_client(client_id, agency_id));

drop policy if exists axon_client_ad_sync_runs_select on public.axon_client_ad_sync_runs;
create policy axon_client_ad_sync_runs_select
  on public.axon_client_ad_sync_runs for select to authenticated
  using (public.axon_client_is_member(agency_id));

comment on schema private is
  'Non-exposed Axon integration secrets metadata and OAuth state. Access is service_role only.';
comment on table public.axon_client_ad_daily_metrics is
  'Daily normalized advertising metrics. Written only by trusted server-side sync jobs.';
comment on table private.axon_client_ad_connections is
  'Server-side connection metadata. Raw provider tokens must be held in Supabase Vault, never in public tables.';
comment on table private.axon_client_ad_oauth_states is
  'Short-lived, single-use OAuth state hashes to prevent CSRF and replay.';
