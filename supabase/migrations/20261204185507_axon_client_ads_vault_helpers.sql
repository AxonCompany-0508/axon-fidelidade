
create or replace function public.axon_client_ads_vault_put(
  p_name text,
  p_secret text,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Acesso negado';
  end if;
  if p_name is null or p_name !~ '^axon_ads_[a-z0-9_]+$' then
    raise exception 'Nome de segredo inválido';
  end if;
  if p_secret is null or length(p_secret) = 0 then
    raise exception 'Segredo vazio';
  end if;

  select s.id into v_id
  from vault.secrets as s
  where s.name = p_name
  limit 1;

  if v_id is null then
    v_id := vault.create_secret(p_secret, p_name, p_description, null::uuid);
  else
    perform vault.update_secret(v_id, p_secret, p_name, p_description, null::uuid);
  end if;

  return v_id;
end;
$function$;

create or replace function public.axon_client_ads_vault_get(p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_secret text;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Acesso negado';
  end if;
  if p_name is null or p_name !~ '^axon_ads_[a-z0-9_]+$' then
    raise exception 'Nome de segredo inválido';
  end if;

  select s.decrypted_secret into v_secret
  from vault.decrypted_secrets as s
  where s.name = p_name
  limit 1;

  return v_secret;
end;
$function$;

revoke all on function public.axon_client_ads_vault_put(text, text, text) from public, anon, authenticated;
revoke all on function public.axon_client_ads_vault_get(text) from public, anon, authenticated;
grant execute on function public.axon_client_ads_vault_put(text, text, text) to service_role;
grant execute on function public.axon_client_ads_vault_get(text) to service_role;

comment on function public.axon_client_ads_vault_put(text, text, text) is
  'Service-role-only upsert into Supabase Vault for Axon Ads OAuth app credentials and connection tokens. Secret names must start with axon_ads_.';
comment on function public.axon_client_ads_vault_get(text) is
  'Service-role-only retrieval of Axon Ads OAuth secrets from Supabase Vault. Secret names must start with axon_ads_.';
