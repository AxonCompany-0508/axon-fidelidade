
alter table public.axon_client_ad_campaign_links
  drop constraint if exists axon_client_ad_campaign_links_campaign_fk;
alter table public.axon_client_ad_campaign_links
  add constraint axon_client_ad_campaign_links_campaign_fk
  foreign key (campaign_id, client_id, agency_id)
  references public.axon_client_campaigns(id, client_id, agency_id)
  on delete no action;

alter table public.axon_client_ad_daily_metrics
  drop constraint if exists axon_client_ad_daily_metrics_campaign_link_fk;
alter table public.axon_client_ad_daily_metrics
  add constraint axon_client_ad_daily_metrics_campaign_link_fk
  foreign key (campaign_link_id, agency_id, client_id)
  references public.axon_client_ad_campaign_links(id, agency_id, client_id)
  on delete no action;
