-- Owner-only internal prospecting CRM. This data is intentionally separate from client portal entities.
create table if not exists public.axon_internal_prospect_leads (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  company_name text not null check (char_length(trim(company_name)) between 1 and 180),
  contact_name text,
  phone text,
  whatsapp text,
  email text,
  website text,
  instagram text,
  city text,
  state text,
  segment text,
  source text not null default 'manual',
  source_place_id text,
  google_maps_url text,
  status text not null default 'new' check (status in ('new','contacted','awaiting_reply','follow_up','qualified','meeting','proposal','negotiation','won','lost')),
  temperature text not null default 'warm' check (temperature in ('cold','warm','hot')),
  service_interest text,
  estimated_value numeric(12,2) check (estimated_value is null or estimated_value >= 0),
  notes text,
  next_follow_up_at timestamptz,
  last_contact_at timestamptz,
  lost_reason text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);

create unique index if not exists axon_internal_prospect_leads_place_unique
  on public.axon_internal_prospect_leads (agency_id, source_place_id)
  where source_place_id is not null;
create index if not exists axon_internal_prospect_leads_agency_status_idx
  on public.axon_internal_prospect_leads (agency_id, status, updated_at desc);
create index if not exists axon_internal_prospect_leads_followup_idx
  on public.axon_internal_prospect_leads (agency_id, next_follow_up_at)
  where next_follow_up_at is not null;

create table if not exists public.axon_internal_prospect_activities (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  lead_id uuid not null references public.axon_internal_prospect_leads(id) on delete cascade,
  activity_type text not null check (activity_type in ('call','whatsapp','email','instagram','meeting','note','stage_change','other')),
  channel text,
  outcome text,
  notes text,
  occurred_at timestamptz not null default now(),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists axon_internal_prospect_activities_lead_idx
  on public.axon_internal_prospect_activities (agency_id, lead_id, occurred_at desc);

create table if not exists public.axon_internal_prospect_tasks (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  lead_id uuid references public.axon_internal_prospect_leads(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 240),
  due_at timestamptz not null,
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  completed_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists axon_internal_prospect_tasks_due_idx
  on public.axon_internal_prospect_tasks (agency_id, due_at)
  where completed_at is null;

create table if not exists public.axon_internal_prospect_searches (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  query text not null,
  city text not null,
  state text,
  segment text,
  provider text not null default 'google_places',
  result_count integer not null default 0 check (result_count >= 0),
  searched_by uuid not null references auth.users(id),
  searched_at timestamptz not null default now()
);
create index if not exists axon_internal_prospect_searches_recent_idx
  on public.axon_internal_prospect_searches (agency_id, searched_at desc);

alter table public.axon_internal_prospect_leads enable row level security;
alter table public.axon_internal_prospect_activities enable row level security;
alter table public.axon_internal_prospect_tasks enable row level security;
alter table public.axon_internal_prospect_searches enable row level security;

revoke all on public.axon_internal_prospect_leads, public.axon_internal_prospect_activities,
  public.axon_internal_prospect_tasks, public.axon_internal_prospect_searches from anon;
grant select, insert, update, delete on public.axon_internal_prospect_leads,
  public.axon_internal_prospect_activities, public.axon_internal_prospect_tasks,
  public.axon_internal_prospect_searches to authenticated;

create policy axon_internal_prospect_leads_owner_only
  on public.axon_internal_prospect_leads for all to authenticated
  using (public.axon_client_is_owner(agency_id))
  with check (public.axon_client_is_owner(agency_id));

create policy axon_internal_prospect_activities_owner_only
  on public.axon_internal_prospect_activities for all to authenticated
  using (public.axon_client_is_owner(agency_id))
  with check (
    public.axon_client_is_owner(agency_id)
    and exists (
      select 1 from public.axon_internal_prospect_leads l
      where l.id = lead_id and l.agency_id = agency_id
    )
  );

create policy axon_internal_prospect_tasks_owner_only
  on public.axon_internal_prospect_tasks for all to authenticated
  using (public.axon_client_is_owner(agency_id))
  with check (
    public.axon_client_is_owner(agency_id)
    and (lead_id is null or exists (
      select 1 from public.axon_internal_prospect_leads l
      where l.id = lead_id and l.agency_id = agency_id
    ))
  );

create policy axon_internal_prospect_searches_owner_only
  on public.axon_internal_prospect_searches for all to authenticated
  using (public.axon_client_is_owner(agency_id))
  with check (public.axon_client_is_owner(agency_id));

comment on table public.axon_internal_prospect_leads is 'Dados internos de prospecção da Axon; acesso exclusivo ao proprietário da agência.';
comment on table public.axon_internal_prospect_activities is 'Histórico interno de atividades comerciais da Axon; acesso exclusivo ao proprietário.';
comment on table public.axon_internal_prospect_tasks is 'Tarefas e follow-ups internos da Axon; acesso exclusivo ao proprietário.';
comment on table public.axon_internal_prospect_searches is 'Histórico de consultas de prospecção; não armazena cópias dos resultados do Google Places.';
