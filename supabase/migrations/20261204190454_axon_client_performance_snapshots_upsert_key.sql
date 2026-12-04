
create unique index if not exists axon_client_performance_snapshots_upsert_uidx
on public.axon_client_performance_snapshots
  (agency_id, client_id, campaign_id, source, period_start, period_end)
nulls not distinct;
