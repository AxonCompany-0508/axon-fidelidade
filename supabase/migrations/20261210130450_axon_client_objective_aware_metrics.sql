
-- Objective-aware advertising metrics.
-- Keep the original campaign and daily performance fields for backwards compatibility,
-- and add normalized fields for the primary result of each campaign objective.

alter table public.axon_client_campaigns
  add column if not exists metric_profile_override text,
  add column if not exists metric_profile text not null default 'other',
  add column if not exists optimization_goal text,
  add column if not exists destination_type text;

alter table public.axon_client_campaigns
  drop constraint if exists axon_client_campaigns_metric_profile_override_check;
alter table public.axon_client_campaigns
  add constraint axon_client_campaigns_metric_profile_override_check
  check (metric_profile_override is null or metric_profile_override in
    ('followers','engagement','messages','leads','traffic','sales','awareness','video','other'));

alter table public.axon_client_ad_campaign_links
  add column if not exists objective text,
  add column if not exists optimization_goals text[] not null default '{}',
  add column if not exists destination_types text[] not null default '{}',
  add column if not exists metric_profile text not null default 'other';

alter table public.axon_client_ad_daily_metrics
  add column if not exists objective text,
  add column if not exists optimization_goal text,
  add column if not exists metric_profile text not null default 'other',
  add column if not exists primary_result_type text,
  add column if not exists primary_result_value numeric(14,2) not null default 0,
  add column if not exists cost_per_result numeric(14,4),
  add column if not exists instagram_profile_follows bigint not null default 0,
  add column if not exists instagram_profile_visits bigint not null default 0,
  add column if not exists post_engagements bigint not null default 0,
  add column if not exists messaging_conversations bigint not null default 0,
  add column if not exists website_leads bigint not null default 0,
  add column if not exists landing_page_views bigint not null default 0,
  add column if not exists video_views bigint not null default 0,
  add column if not exists link_clicks bigint not null default 0,
  add column if not exists frequency numeric(12,4),
  add column if not exists result_breakdown jsonb not null default '{}'::jsonb;

alter table public.axon_client_performance_snapshots
  add column if not exists metric_profile text not null default 'other',
  add column if not exists objective text,
  add column if not exists optimization_goal text,
  add column if not exists primary_result_type text,
  add column if not exists primary_result_value numeric(14,2) not null default 0,
  add column if not exists cost_per_result numeric(14,4),
  add column if not exists instagram_profile_follows bigint not null default 0,
  add column if not exists instagram_profile_visits bigint not null default 0,
  add column if not exists post_engagements bigint not null default 0,
  add column if not exists messaging_conversations bigint not null default 0,
  add column if not exists website_leads bigint not null default 0,
  add column if not exists landing_page_views bigint not null default 0,
  add column if not exists video_views bigint not null default 0,
  add column if not exists link_clicks bigint not null default 0,
  add column if not exists frequency numeric(12,4),
  add column if not exists result_breakdown jsonb not null default '{}'::jsonb;

comment on column public.axon_client_campaigns.metric_profile_override is
  'Agency-selected reporting profile. NULL means infer automatically from provider objective/optimization goal.';
comment on column public.axon_client_performance_snapshots.metric_profile is
  'Objective-specific reporting profile used to interpret primary results without mixing unlike outcomes.';
comment on column public.axon_client_performance_snapshots.result_breakdown is
  'Normalized, auditable action metrics returned by the ad platform for this campaign and day.';

alter table public.axon_client_goals
  drop constraint if exists axon_client_goals_metric_key_check;
alter table public.axon_client_goals
  add constraint axon_client_goals_metric_key_check
  check (metric_key = any (array[
    'leads','conversions','spend','clicks','impressions','revenue',
    'followers','profile_visits','engagements','conversations','purchases',
    'video_views','landing_page_views','reach'
  ]::text[]));

create index if not exists axon_client_performance_profile_client_period_idx
  on public.axon_client_performance_snapshots(client_id, metric_profile, period_end desc);
create index if not exists axon_client_campaigns_profile_client_idx
  on public.axon_client_campaigns(client_id, metric_profile);
