create table if not exists public.axon_client_conversation_state (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  client_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  is_archived boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint axon_client_conversation_state_client_fk
    foreign key (client_id, agency_id)
    references public.axon_client_clients(id, agency_id) on delete cascade,
  constraint axon_client_conversation_state_unique unique (client_id, user_id)
);
create index if not exists axon_client_conversation_state_user_idx
  on public.axon_client_conversation_state(user_id, agency_id, is_archived);
alter table public.axon_client_conversation_state enable row level security;
drop policy if exists axc_conversation_state_select on public.axon_client_conversation_state;
create policy axc_conversation_state_select on public.axon_client_conversation_state
  for select to authenticated using (public.axon_client_is_member(agency_id));
drop policy if exists axc_conversation_state_insert on public.axon_client_conversation_state;
create policy axc_conversation_state_insert on public.axon_client_conversation_state
  for insert to authenticated with check (public.axon_client_is_member(agency_id) and user_id = auth.uid());
drop policy if exists axc_conversation_state_update on public.axon_client_conversation_state;
create policy axc_conversation_state_update on public.axon_client_conversation_state
  for update to authenticated using (public.axon_client_is_member(agency_id) and user_id = auth.uid())
  with check (public.axon_client_is_member(agency_id) and user_id = auth.uid());
