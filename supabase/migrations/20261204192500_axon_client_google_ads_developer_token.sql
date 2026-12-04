-- Google Ads requires a developer token in addition to OAuth credentials.
-- Keep the token in Vault and return it only through the existing service-role RPC.
create or replace function public.axon_client_ads_get_oauth_app_credentials(p_platform text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_secrets jsonb;
  v_prefix text;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Acesso negado';
  end if;
  if p_platform not in ('meta_ads', 'google_ads') then
    raise exception 'Plataforma inválida';
  end if;

  v_prefix := case when p_platform = 'meta_ads' then 'axon_ads_meta_' else 'axon_ads_google_' end;

  select pg_catalog.jsonb_object_agg(s.name, s.decrypted_secret)
    into v_secrets
  from vault.decrypted_secrets as s
  where s.name in (
    v_prefix || 'client_id',
    v_prefix || 'client_secret',
    'axon_ads_google_developer_token'
  );

  return pg_catalog.jsonb_build_object(
    'client_id', v_secrets ->> (v_prefix || 'client_id'),
    'client_secret', v_secrets ->> (v_prefix || 'client_secret'),
    'developer_token', v_secrets ->> 'axon_ads_google_developer_token'
  );
end;
$function$;
