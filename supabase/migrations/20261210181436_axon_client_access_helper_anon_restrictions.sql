
revoke all on function public.axon_client_can_access_client(uuid, uuid) from public, anon;
grant execute on function public.axon_client_can_access_client(uuid, uuid) to authenticated, service_role;

revoke all on function public.axon_client_is_admin(uuid) from public, anon;
grant execute on function public.axon_client_is_admin(uuid) to authenticated, service_role;

revoke all on function public.axon_client_is_member(uuid) from public, anon;
grant execute on function public.axon_client_is_member(uuid) to authenticated, service_role;
