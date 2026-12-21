create table if not exists public.axon_ai_knowledge_sources (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  client_id uuid null,
  title text not null check (char_length(btrim(title)) between 2 and 180),
  category text not null default 'general' check (category in ('briefing','offer','audience','strategy','campaign','report','meeting','process','general')),
  source_type text not null default 'document' check (source_type in ('document','note')),
  content_text text not null check (char_length(content_text) between 1 and 250000),
  status text not null default 'active' check (status in ('active','archived')),
  verification_status text not null default 'unverified' check (verification_status in ('unverified','verified')),
  source_date date,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata)='object'),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint axon_ai_knowledge_sources_id_agency_key unique (id,agency_id),
  constraint axon_ai_knowledge_sources_client_agency_fk foreign key (client_id,agency_id) references public.axon_client_clients(id,agency_id) on delete cascade
);

create table if not exists public.axon_ai_knowledge_chunks (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null,
  agency_id uuid not null,
  client_id uuid,
  chunk_index integer not null check (chunk_index >= 0),
  content text not null check (char_length(content) between 1 and 5000),
  search_vector tsvector generated always as (to_tsvector('portuguese'::regconfig, coalesce(content,''))) stored,
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata)='object'),
  created_at timestamptz not null default now(),
  constraint axon_ai_knowledge_chunks_source_index_key unique (source_id,chunk_index),
  constraint axon_ai_knowledge_chunks_source_agency_fk foreign key (source_id,agency_id) references public.axon_ai_knowledge_sources(id,agency_id) on delete cascade,
  constraint axon_ai_knowledge_chunks_client_agency_fk foreign key (client_id,agency_id) references public.axon_client_clients(id,agency_id) on delete cascade
);

create table if not exists public.axon_ai_client_profiles (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  client_id uuid not null,
  profile jsonb not null default '{}'::jsonb check (jsonb_typeof(profile)='object'),
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint axon_ai_client_profiles_agency_client_key unique (agency_id,client_id),
  constraint axon_ai_client_profiles_client_agency_fk foreign key (client_id,agency_id) references public.axon_client_clients(id,agency_id) on delete cascade
);

create table if not exists public.axon_ai_learning_events (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  client_id uuid,
  event_type text not null default 'insight' check (event_type in ('insight','hypothesis','experiment','outcome')),
  title text not null check (char_length(btrim(title)) between 2 and 180),
  observation text not null check (char_length(btrim(observation)) between 3 and 8000),
  evidence text check (evidence is null or char_length(evidence) <= 8000),
  outcome text check (outcome is null or char_length(outcome) <= 8000),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint axon_ai_learning_events_id_agency_key unique (id,agency_id),
  constraint axon_ai_learning_events_client_agency_fk foreign key (client_id,agency_id) references public.axon_client_clients(id,agency_id) on delete cascade,
  constraint axon_ai_learning_events_approval_check check ((status='approved' and approved_by is not null and approved_at is not null) or status <> 'approved')
);

create index if not exists axon_ai_knowledge_chunks_search_idx on public.axon_ai_knowledge_chunks using gin(search_vector);
create index if not exists axon_ai_knowledge_chunks_agency_client_idx on public.axon_ai_knowledge_chunks(agency_id,client_id);
create index if not exists axon_ai_knowledge_sources_agency_status_idx on public.axon_ai_knowledge_sources(agency_id,status,created_at desc);
create index if not exists axon_ai_learning_events_agency_status_idx on public.axon_ai_learning_events(agency_id,status,created_at desc);

alter table public.axon_ai_knowledge_sources enable row level security;
alter table public.axon_ai_knowledge_chunks enable row level security;
alter table public.axon_ai_client_profiles enable row level security;
alter table public.axon_ai_learning_events enable row level security;

drop policy if exists axon_ai_knowledge_sources_member_select on public.axon_ai_knowledge_sources;
create policy axon_ai_knowledge_sources_member_select on public.axon_ai_knowledge_sources for select to authenticated using (public.axon_client_is_member(agency_id));
drop policy if exists axon_ai_knowledge_sources_member_insert on public.axon_ai_knowledge_sources;
create policy axon_ai_knowledge_sources_member_insert on public.axon_ai_knowledge_sources for insert to authenticated with check (public.axon_client_is_member(agency_id));
drop policy if exists axon_ai_knowledge_sources_member_update on public.axon_ai_knowledge_sources;
create policy axon_ai_knowledge_sources_member_update on public.axon_ai_knowledge_sources for update to authenticated using (public.axon_client_is_member(agency_id)) with check (public.axon_client_is_member(agency_id));
drop policy if exists axon_ai_knowledge_sources_member_delete on public.axon_ai_knowledge_sources;
create policy axon_ai_knowledge_sources_member_delete on public.axon_ai_knowledge_sources for delete to authenticated using (public.axon_client_is_member(agency_id));

drop policy if exists axon_ai_knowledge_chunks_member_select on public.axon_ai_knowledge_chunks;
create policy axon_ai_knowledge_chunks_member_select on public.axon_ai_knowledge_chunks for select to authenticated using (public.axon_client_is_member(agency_id));
drop policy if exists axon_ai_knowledge_chunks_member_insert on public.axon_ai_knowledge_chunks;
create policy axon_ai_knowledge_chunks_member_insert on public.axon_ai_knowledge_chunks for insert to authenticated with check (public.axon_client_is_member(agency_id));
drop policy if exists axon_ai_knowledge_chunks_member_delete on public.axon_ai_knowledge_chunks;
create policy axon_ai_knowledge_chunks_member_delete on public.axon_ai_knowledge_chunks for delete to authenticated using (public.axon_client_is_member(agency_id));

drop policy if exists axon_ai_client_profiles_member_select on public.axon_ai_client_profiles;
create policy axon_ai_client_profiles_member_select on public.axon_ai_client_profiles for select to authenticated using (public.axon_client_is_member(agency_id));
drop policy if exists axon_ai_client_profiles_member_insert on public.axon_ai_client_profiles;
create policy axon_ai_client_profiles_member_insert on public.axon_ai_client_profiles for insert to authenticated with check (public.axon_client_is_member(agency_id));
drop policy if exists axon_ai_client_profiles_member_update on public.axon_ai_client_profiles;
create policy axon_ai_client_profiles_member_update on public.axon_ai_client_profiles for update to authenticated using (public.axon_client_is_member(agency_id)) with check (public.axon_client_is_member(agency_id));

drop policy if exists axon_ai_learning_events_member_select on public.axon_ai_learning_events;
create policy axon_ai_learning_events_member_select on public.axon_ai_learning_events for select to authenticated using (public.axon_client_is_member(agency_id));
drop policy if exists axon_ai_learning_events_member_insert on public.axon_ai_learning_events;
create policy axon_ai_learning_events_member_insert on public.axon_ai_learning_events for insert to authenticated with check (public.axon_client_is_member(agency_id));
drop policy if exists axon_ai_learning_events_member_update on public.axon_ai_learning_events;
create policy axon_ai_learning_events_member_update on public.axon_ai_learning_events for update to authenticated using (public.axon_client_is_member(agency_id)) with check (public.axon_client_is_member(agency_id));

grant select, insert, update, delete on public.axon_ai_knowledge_sources to authenticated;
grant select, insert, delete on public.axon_ai_knowledge_chunks to authenticated;
grant select, insert, update on public.axon_ai_client_profiles to authenticated;
grant select, insert, update on public.axon_ai_learning_events to authenticated;
