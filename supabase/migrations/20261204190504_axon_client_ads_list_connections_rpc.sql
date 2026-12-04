
create or replace function public.axon_client_ads_list_connections(p_agency_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_rows jsonb;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Acesso negado';
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', c.id,
        'platform', c.platform,
        'connection_label', c.connection_label,
        'external_manager_account_id', c.external_manager_account_id,
        'status', c.status,
        'access_token_expires_at', c.access_token_expires_at,
        'granted_scopes', c.granted_scopes,
        'last_verified_at', c.last_verified_at,
        'last_error_code', c.last_error_code,
        'created_at', c.created_at
      ) order by c.created_at desc
    ), '[]'::jsonb
  )
  into v_rows
  from private.axon_client_ad_connections c
  where c.agency_id = p_agency_id;

  return v_rows;
end;
$function$;

revoke all on function public.axon_client_ads_list_connections(uuid) from public, anon, authenticated;
grant execute on function public.axon_client_ads_list_connections(uuid) to service_role;
