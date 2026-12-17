
alter table public.axon_client_campaigns
  add constraint axon_client_campaigns_id_client_agency_key
  unique (id, client_id, agency_id);

create table public.axon_client_performance_snapshots (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  client_id uuid not null,
  campaign_id uuid null,
  source text not null default 'manual'
    check (source in ('meta_ads', 'google_ads', 'manual', 'other')),
  period_start date not null,
  period_end date not null,
  spend numeric(14,2) not null default 0 check (spend >= 0),
  impressions bigint not null default 0 check (impressions >= 0),
  reach bigint not null default 0 check (reach >= 0),
  clicks bigint not null default 0 check (clicks >= 0),
  leads bigint not null default 0 check (leads >= 0),
  conversions bigint not null default 0 check (conversions >= 0),
  conversion_value numeric(14,2) null check (conversion_value is null or conversion_value >= 0),
  currency char(3) not null default 'BRL',
  notes text null,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint axon_client_performance_period_check check (period_start <= period_end),
  constraint axon_client_performance_client_fk
    foreign key (client_id, agency_id)
    references public.axon_client_clients(id, agency_id) on delete cascade,
  constraint axon_client_performance_campaign_fk
    foreign key (campaign_id, client_id, agency_id)
    references public.axon_client_campaigns(id, client_id, agency_id)
    on delete restrict
);

create index axon_client_performance_client_period_idx
  on public.axon_client_performance_snapshots(client_id, period_end desc);
create index axon_client_performance_agency_period_idx
  on public.axon_client_performance_snapshots(agency_id, period_end desc);

create table public.axon_client_goals (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  client_id uuid not null,
  name text not null check (char_length(trim(name)) between 2 and 160),
  metric_key text not null
    check (metric_key in ('leads', 'conversions', 'spend', 'clicks', 'impressions', 'revenue')),
  target_value numeric(14,2) not null check (target_value > 0),
  period_start date not null,
  period_end date not null,
  notes text null,
  is_active boolean not null default true,
  created_by uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint axon_client_goals_period_check check (period_start <= period_end),
  constraint axon_client_goals_client_fk
    foreign key (client_id, agency_id)
    references public.axon_client_clients(id, agency_id) on delete cascade
);

create index axon_client_goals_client_period_idx
  on public.axon_client_goals(client_id, is_active, period_start, period_end);

alter table public.axon_client_performance_snapshots enable row level security;
alter table public.axon_client_goals enable row level security;

revoke all on table public.axon_client_performance_snapshots from anon, public;
revoke all on table public.axon_client_goals from anon, public;
grant select, insert, update, delete on table public.axon_client_performance_snapshots to authenticated;
grant select, insert, update, delete on table public.axon_client_goals to authenticated;

drop policy if exists axon_client_performance_select on public.axon_client_performance_snapshots;
create policy axon_client_performance_select
  on public.axon_client_performance_snapshots
  for select to authenticated
  using (public.axon_client_is_member(agency_id) or public.axon_client_is_client(client_id, agency_id));

drop policy if exists axon_client_performance_insert on public.axon_client_performance_snapshots;
create policy axon_client_performance_insert
  on public.axon_client_performance_snapshots
  for insert to authenticated
  with check (
    public.axon_client_is_member(agency_id)
    and created_by = (select auth.uid())
  );

drop policy if exists axon_client_performance_update on public.axon_client_performance_snapshots;
create policy axon_client_performance_update
  on public.axon_client_performance_snapshots
  for update to authenticated
  using (public.axon_client_is_member(agency_id))
  with check (public.axon_client_is_member(agency_id));

drop policy if exists axon_client_performance_delete on public.axon_client_performance_snapshots;
create policy axon_client_performance_delete
  on public.axon_client_performance_snapshots
  for delete to authenticated
  using (public.axon_client_is_admin(agency_id));

drop policy if exists axon_client_goals_select on public.axon_client_goals;
create policy axon_client_goals_select
  on public.axon_client_goals
  for select to authenticated
  using (public.axon_client_is_member(agency_id) or public.axon_client_is_client(client_id, agency_id));

drop policy if exists axon_client_goals_insert on public.axon_client_goals;
create policy axon_client_goals_insert
  on public.axon_client_goals
  for insert to authenticated
  with check (
    public.axon_client_is_member(agency_id)
    and created_by = (select auth.uid())
  );

drop policy if exists axon_client_goals_update on public.axon_client_goals;
create policy axon_client_goals_update
  on public.axon_client_goals
  for update to authenticated
  using (public.axon_client_is_member(agency_id))
  with check (public.axon_client_is_member(agency_id));

drop policy if exists axon_client_goals_delete on public.axon_client_goals;
create policy axon_client_goals_delete
  on public.axon_client_goals
  for delete to authenticated
  using (public.axon_client_is_admin(agency_id));
