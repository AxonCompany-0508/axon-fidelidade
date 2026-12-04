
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
  where s.name in (v_prefix || 'client_id', v_prefix || 'client_secret');

  return pg_catalog.jsonb_build_object(
    'client_id', v_secrets ->> (v_prefix || 'client_id'),
    'client_secret', v_secrets ->> (v_prefix || 'client_secret')
  );
end;
$function$;

create or replace function public.axon_client_ads_create_oauth_state(
  p_state_hash text,
  p_agency_id uuid,
  p_platform text,
  p_initiated_by uuid,
  p_redirect_uri text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Acesso negado';
  end if;
  if p_platform not in ('meta_ads', 'google_ads') then
    raise exception 'Plataforma inválida';
  end if;
  if p_state_hash is null or length(p_state_hash) <> 64 then
    raise exception 'Estado OAuth inválido';
  end if;
  if p_redirect_uri is null or p_redirect_uri not like 'https://%/functions/v1/axon-client-ads/callback' then
    raise exception 'URI de retorno inválida';
  end if;

  insert into private.axon_client_ad_oauth_states
    (state_hash, agency_id, platform, initiated_by, redirect_uri)
  values
    (p_state_hash, p_agency_id, p_platform, p_initiated_by, p_redirect_uri);
end;
$function$;

create or replace function public.axon_client_ads_consume_oauth_state(p_state_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_state record;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Acesso negado';
  end if;

  update private.axon_client_ad_oauth_states
  set consumed_at = now()
  where state_hash = p_state_hash
    and consumed_at is null
    and expires_at > now()
  returning agency_id, platform, initiated_by, redirect_uri
    into v_state;

  if not found then
    return null;
  end if;

  return pg_catalog.jsonb_build_object(
    'agency_id', v_state.agency_id,
    'platform', v_state.platform,
    'initiated_by', v_state.initiated_by,
    'redirect_uri', v_state.redirect_uri
  );
end;
$function$;

create or replace function public.axon_client_ads_save_connection(
  p_agency_id uuid,
  p_platform text,
  p_external_manager_account_id text,
  p_connection_label text,
  p_access_token text,
  p_refresh_token text,
  p_access_token_expires_at timestamptz,
  p_granted_scopes text[],
  p_created_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_connection_id uuid;
  v_access_name text;
  v_refresh_name text;
  v_access_secret_id uuid;
  v_refresh_secret_id uuid;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Acesso negado';
  end if;
  if p_platform not in ('meta_ads', 'google_ads') then
    raise exception 'Plataforma inválida';
  end if;
  if p_external_manager_account_id is null or length(trim(p_external_manager_account_id)) = 0 then
    raise exception 'Identificador da conta gerenciadora obrigatório';
  end if;
  if p_access_token is null or length(p_access_token) = 0 then
    raise exception 'Token de acesso vazio';
  end if;

  insert into private.axon_client_ad_connections (
    agency_id, platform, external_manager_account_id, connection_label,
    status, access_token_expires_at, granted_scopes, created_by,
    last_verified_at, updated_at
  ) values (
    p_agency_id, p_platform, trim(p_external_manager_account_id), p_connection_label,
    'active', p_access_token_expires_at, coalesce(p_granted_scopes, '{}'), p_created_by,
    now(), now()
  )
  on conflict (agency_id, platform, external_manager_account_id)
    where external_manager_account_id is not null
  do update set
    connection_label = excluded.connection_label,
    status = 'active',
    access_token_expires_at = excluded.access_token_expires_at,
    granted_scopes = excluded.granted_scopes,
    last_error_code = null,
    last_verified_at = now(),
    updated_at = now()
  returning id into v_connection_id;

  v_access_name := 'axon_ads_connection_' || replace(v_connection_id::text, '-', '') || '_access';
  v_refresh_name := 'axon_ads_connection_' || replace(v_connection_id::text, '-', '') || '_refresh';

  v_access_secret_id := public.axon_client_ads_vault_put(v_access_name, p_access_token, 'Axon Ads connection access token');
  if p_refresh_token is not null and length(p_refresh_token) > 0 then
    v_refresh_secret_id := public.axon_client_ads_vault_put(v_refresh_name, p_refresh_token, 'Axon Ads connection refresh token');
  else
    select refresh_token_secret_id into v_refresh_secret_id
    from private.axon_client_ad_connections
    where id = v_connection_id;
  end if;

  update private.axon_client_ad_connections
  set access_token_secret_id = v_access_secret_id,
      refresh_token_secret_id = v_refresh_secret_id,
      updated_at = now()
  where id = v_connection_id;

  return v_connection_id;
end;
$function$;

create or replace function public.axon_client_ads_get_connection_tokens(p_connection_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_connection record;
  v_access_token text;
  v_refresh_token text;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Acesso negado';
  end if;

  select * into v_connection
  from private.axon_client_ad_connections
  where id = p_connection_id
    and status = 'active';

  if not found then
    return null;
  end if;

  select decrypted_secret into v_access_token
  from vault.decrypted_secrets
  where id = v_connection.access_token_secret_id;

  if v_connection.refresh_token_secret_id is not null then
    select decrypted_secret into v_refresh_token
    from vault.decrypted_secrets
    where id = v_connection.refresh_token_secret_id;
  end if;

  return pg_catalog.jsonb_build_object(
    'id', v_connection.id,
    'agency_id', v_connection.agency_id,
    'platform', v_connection.platform,
    'external_manager_account_id', v_connection.external_manager_account_id,
    'connection_label', v_connection.connection_label,
    'access_token', v_access_token,
    'refresh_token', v_refresh_token,
    'access_token_expires_at', v_connection.access_token_expires_at,
    'granted_scopes', v_connection.granted_scopes
  );
end;
$function$;

create or replace function public.axon_client_ads_disconnect_connection(p_connection_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_connection record;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Acesso negado';
  end if;

  select * into v_connection
  from private.axon_client_ad_connections
  where id = p_connection_id
  for update;

  if not found then
    return false;
  end if;

  delete from vault.secrets
  where id in (
    v_connection.access_token_secret_id,
    v_connection.refresh_token_secret_id
  );

  update private.axon_client_ad_connections
  set status = 'revoked',
      access_token_secret_id = null,
      refresh_token_secret_id = null,
      access_token_expires_at = null,
      updated_at = now()
  where id = p_connection_id;

  update public.axon_client_ad_accounts
  set status = 'revoked',
      connection_id = null,
      updated_at = now()
  where connection_id = p_connection_id;

  return true;
end;
$function$;

revoke all on function public.axon_client_ads_get_oauth_app_credentials(text) from public, anon, authenticated;
revoke all on function public.axon_client_ads_create_oauth_state(text, uuid, text, uuid, text) from public, anon, authenticated;
revoke all on function public.axon_client_ads_consume_oauth_state(text) from public, anon, authenticated;
revoke all on function public.axon_client_ads_save_connection(uuid, text, text, text, text, text, timestamptz, text[], uuid) from public, anon, authenticated;
revoke all on function public.axon_client_ads_get_connection_tokens(uuid) from public, anon, authenticated;
revoke all on function public.axon_client_ads_disconnect_connection(uuid) from public, anon, authenticated;

grant execute on function public.axon_client_ads_get_oauth_app_credentials(text) to service_role;
grant execute on function public.axon_client_ads_create_oauth_state(text, uuid, text, uuid, text) to service_role;
grant execute on function public.axon_client_ads_consume_oauth_state(text) to service_role;
grant execute on function public.axon_client_ads_save_connection(uuid, text, text, text, text, text, timestamptz, text[], uuid) to service_role;
grant execute on function public.axon_client_ads_get_connection_tokens(uuid) to service_role;
grant execute on function public.axon_client_ads_disconnect_connection(uuid) to service_role;
