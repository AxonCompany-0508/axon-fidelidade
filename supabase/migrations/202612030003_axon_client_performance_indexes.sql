
create index if not exists axon_client_performance_client_agency_fk_idx
  on public.axon_client_performance_snapshots(client_id, agency_id);
create index if not exists axon_client_performance_campaign_fk_idx
  on public.axon_client_performance_snapshots(campaign_id, client_id, agency_id);
create index if not exists axon_client_performance_created_by_fk_idx
  on public.axon_client_performance_snapshots(created_by);
create index if not exists axon_client_goals_client_agency_fk_idx
  on public.axon_client_goals(client_id, agency_id);
create index if not exists axon_client_goals_agency_fk_idx
  on public.axon_client_goals(agency_id);
create index if not exists axon_client_goals_created_by_fk_idx
  on public.axon_client_goals(created_by);
create unique index if not exists axon_client_performance_account_period_uidx
  on public.axon_client_performance_snapshots(agency_id, client_id, source, period_start, period_end)
  where campaign_id is null;
create unique index if not exists axon_client_performance_campaign_period_uidx
  on public.axon_client_performance_snapshots(agency_id, client_id, campaign_id, source, period_start, period_end)
  where campaign_id is not null;
