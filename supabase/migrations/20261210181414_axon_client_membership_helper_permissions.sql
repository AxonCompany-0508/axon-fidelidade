
revoke all on function public.axon_client_is_client(uuid, uuid) from public, anon;
grant execute on function public.axon_client_is_client(uuid, uuid) to authenticated, service_role;

revoke all on function public.axon_client_can_access_agency(uuid) from public, anon;
grant execute on function public.axon_client_can_access_agency(uuid) to authenticated, service_role;

revoke all on function public.axon_client_consume_portal_invite(text, uuid) from public, anon, authenticated;
grant execute on function public.axon_client_consume_portal_invite(text, uuid) to service_role;
