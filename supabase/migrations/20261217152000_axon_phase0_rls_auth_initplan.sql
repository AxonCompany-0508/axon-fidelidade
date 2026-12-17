begin;

alter policy axc_activities_insert on public.axon_client_activities
  with check (
    public.axon_client_is_member(agency_id)
    and author_user_id = (select auth.uid())
  );

alter policy axc_members_select on public.axon_client_agency_members
  using (
    user_id = (select auth.uid())
    or public.axon_client_is_member(agency_id)
  );

alter policy axc_campaigns_insert on public.axon_client_campaigns
  with check (
    public.axon_client_is_member(agency_id)
    and created_by = (select auth.uid())
  );

alter policy axc_clients_insert on public.axon_client_clients
  with check (
    public.axon_client_is_member(agency_id)
    and created_by = (select auth.uid())
  );

alter policy axc_conversation_state_insert on public.axon_client_conversation_state
  with check (
    public.axon_client_is_member(agency_id)
    and user_id = (select auth.uid())
  );

alter policy axc_conversation_state_update on public.axon_client_conversation_state
  using (
    public.axon_client_is_member(agency_id)
    and user_id = (select auth.uid())
  )
  with check (
    public.axon_client_is_member(agency_id)
    and user_id = (select auth.uid())
  );

alter policy axc_deliveries_insert on public.axon_client_deliveries
  with check (
    public.axon_client_is_member(agency_id)
    and submitted_by = (select auth.uid())
  );

commit;
