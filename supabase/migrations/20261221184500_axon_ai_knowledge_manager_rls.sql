
-- Restrict all direct writes to knowledge records to agency managers.
-- Agency members retain read access through the existing SELECT policies.

drop policy if exists axon_ai_knowledge_sources_member_insert on public.axon_ai_knowledge_sources;
drop policy if exists axon_ai_knowledge_sources_member_update on public.axon_ai_knowledge_sources;
drop policy if exists axon_ai_knowledge_sources_member_delete on public.axon_ai_knowledge_sources;
create policy axon_ai_knowledge_sources_manager_insert on public.axon_ai_knowledge_sources
  for insert to authenticated with check (exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = axon_ai_knowledge_sources.agency_id
      and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager')
  ));
create policy axon_ai_knowledge_sources_manager_update on public.axon_ai_knowledge_sources
  for update to authenticated
  using (exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = axon_ai_knowledge_sources.agency_id
      and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager')
  ))
  with check (exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = axon_ai_knowledge_sources.agency_id
      and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager')
  ));
create policy axon_ai_knowledge_sources_manager_delete on public.axon_ai_knowledge_sources
  for delete to authenticated using (exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = axon_ai_knowledge_sources.agency_id
      and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager')
  ));

drop policy if exists axon_ai_knowledge_chunks_member_insert on public.axon_ai_knowledge_chunks;
drop policy if exists axon_ai_knowledge_chunks_member_delete on public.axon_ai_knowledge_chunks;
create policy axon_ai_knowledge_chunks_manager_insert on public.axon_ai_knowledge_chunks
  for insert to authenticated with check (exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = axon_ai_knowledge_chunks.agency_id
      and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager')
  ));
create policy axon_ai_knowledge_chunks_manager_delete on public.axon_ai_knowledge_chunks
  for delete to authenticated using (exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = axon_ai_knowledge_chunks.agency_id
      and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager')
  ));

drop policy if exists axon_ai_client_profiles_member_insert on public.axon_ai_client_profiles;
drop policy if exists axon_ai_client_profiles_member_update on public.axon_ai_client_profiles;
create policy axon_ai_client_profiles_manager_insert on public.axon_ai_client_profiles
  for insert to authenticated with check (exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = axon_ai_client_profiles.agency_id
      and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager')
  ));
create policy axon_ai_client_profiles_manager_update on public.axon_ai_client_profiles
  for update to authenticated
  using (exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = axon_ai_client_profiles.agency_id
      and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager')
  ))
  with check (exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = axon_ai_client_profiles.agency_id
      and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager')
  ));

drop policy if exists axon_ai_learning_events_member_insert on public.axon_ai_learning_events;
drop policy if exists axon_ai_learning_events_member_update on public.axon_ai_learning_events;
create policy axon_ai_learning_events_manager_insert on public.axon_ai_learning_events
  for insert to authenticated with check (exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = axon_ai_learning_events.agency_id
      and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager')
  ));
create policy axon_ai_learning_events_manager_update on public.axon_ai_learning_events
  for update to authenticated
  using (exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = axon_ai_learning_events.agency_id
      and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager')
  ))
  with check (exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = axon_ai_learning_events.agency_id
      and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager')
  ));
