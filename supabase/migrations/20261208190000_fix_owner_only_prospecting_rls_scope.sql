-- Qualify outer-row references explicitly; prevents lead agency checks from collapsing to l.agency_id = l.agency_id.
drop policy if exists axon_internal_prospect_activities_owner_only on public.axon_internal_prospect_activities;
create policy axon_internal_prospect_activities_owner_only
on public.axon_internal_prospect_activities
for all to authenticated
using (public.axon_client_is_owner(axon_internal_prospect_activities.agency_id))
with check (
  public.axon_client_is_owner(axon_internal_prospect_activities.agency_id)
  and exists (
    select 1 from public.axon_internal_prospect_leads l
    where l.id = axon_internal_prospect_activities.lead_id
      and l.agency_id = axon_internal_prospect_activities.agency_id
  )
);

drop policy if exists axon_internal_prospect_tasks_owner_only on public.axon_internal_prospect_tasks;
create policy axon_internal_prospect_tasks_owner_only
on public.axon_internal_prospect_tasks
for all to authenticated
using (public.axon_client_is_owner(axon_internal_prospect_tasks.agency_id))
with check (
  public.axon_client_is_owner(axon_internal_prospect_tasks.agency_id)
  and (
    axon_internal_prospect_tasks.lead_id is null
    or exists (
      select 1 from public.axon_internal_prospect_leads l
      where l.id = axon_internal_prospect_tasks.lead_id
        and l.agency_id = axon_internal_prospect_tasks.agency_id
    )
  )
);