begin;

-- These legacy profile RPCs use the old single-column clients.user_id model.
-- The active multi-company portal uses axon_client_client_memberships instead.
-- Keep these procedures available only to trusted server-side maintenance.
revoke all on function public.axon_client_get_my_profile()
  from public, anon, authenticated;
grant execute on function public.axon_client_get_my_profile()
  to service_role;

revoke all on function public.axon_client_update_my_profile(jsonb)
  from public, anon, authenticated;
grant execute on function public.axon_client_update_my_profile(jsonb)
  to service_role;

-- Public loyalty pages need anonymous access, not authenticated-session access.
-- The customer registration UI uses the non-persistent public Supabase client.
revoke all on function public.loja_publica(text)
  from public, authenticated;
grant execute on function public.loja_publica(text)
  to anon, service_role;

revoke all on function public.cartao_cliente(text)
  from public, authenticated;
grant execute on function public.cartao_cliente(text)
  to anon, service_role;

revoke all on function public.cadastrar_cliente(text, text, text, date, boolean, text)
  from public, authenticated;
grant execute on function public.cadastrar_cliente(text, text, text, date, boolean, text)
  to anon, service_role;

commit;
