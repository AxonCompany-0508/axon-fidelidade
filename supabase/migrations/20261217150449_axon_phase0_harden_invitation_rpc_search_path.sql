begin;

-- Both functions run as SECURITY DEFINER and reference application objects
-- with explicit schemas. An empty search_path prevents object shadowing.
alter function public.axon_client_claim_my_invitation()
  set search_path = '';
alter function public.axon_client_consume_portal_invite(text, uuid)
  set search_path = '';

-- Keep the exact intended execution model for portal invitation flows.
revoke all on function public.axon_client_claim_my_invitation()
  from public, anon;
grant execute on function public.axon_client_claim_my_invitation()
  to authenticated, service_role;

revoke all on function public.axon_client_consume_portal_invite(text, uuid)
  from public, anon, authenticated;
grant execute on function public.axon_client_consume_portal_invite(text, uuid)
  to service_role;

commit;
