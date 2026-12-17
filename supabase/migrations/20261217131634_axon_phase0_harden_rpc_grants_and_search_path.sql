begin;

-- Axon RPCs require an authenticated identity. Removing PUBLIC execution also
-- prevents the anon role from inheriting EXECUTE through PostgreSQL's defaults.
revoke all on function public.axon_client_create_agency(text) from public, anon;
grant execute on function public.axon_client_create_agency(text) to authenticated, service_role;

revoke all on function public.axon_client_get_my_profile() from public, anon;
grant execute on function public.axon_client_get_my_profile() to authenticated, service_role;

revoke all on function public.axon_client_is_owner(uuid) from public, anon;
grant execute on function public.axon_client_is_owner(uuid) to authenticated, service_role;

revoke all on function public.axon_client_review_delivery(uuid, text, text) from public, anon;
grant execute on function public.axon_client_review_delivery(uuid, text, text) to authenticated, service_role;

revoke all on function public.axon_client_update_my_profile(jsonb) from public, anon;
grant execute on function public.axon_client_update_my_profile(jsonb) to authenticated, service_role;

-- Pin search_path for legacy utility functions flagged by Supabase advisors.
-- Their SQL bodies and behavior remain unchanged.
alter function public.gerar_token(integer) set search_path = pg_catalog;
alter function public.unaccent_simples(text) set search_path = pg_catalog;

commit;
