-- Read-only Phase 0 security regression checks.
-- Run against a non-production test database or via a privileged, read-only review session.
-- This script makes no schema or data changes.

do $phase0$
declare
  v_config text[];
begin
  -- Anonymous clients must not execute RPCs that require an authenticated identity.
  if has_function_privilege('anon', 'public.axon_client_create_agency(text)'::regprocedure, 'EXECUTE') then
    raise exception 'anon must not execute axon_client_create_agency';
  end if;
  if has_function_privilege('anon', 'public.axon_client_get_my_profile()'::regprocedure, 'EXECUTE') then
    raise exception 'anon must not execute axon_client_get_my_profile';
  end if;
  if has_function_privilege('anon', 'public.axon_client_is_owner(uuid)'::regprocedure, 'EXECUTE') then
    raise exception 'anon must not execute axon_client_is_owner';
  end if;
  if has_function_privilege('anon', 'public.axon_client_review_delivery(uuid,text,text)'::regprocedure, 'EXECUTE') then
    raise exception 'anon must not execute axon_client_review_delivery';
  end if;
  if has_function_privilege('anon', 'public.axon_client_update_my_profile(jsonb)'::regprocedure, 'EXECUTE') then
    raise exception 'anon must not execute axon_client_update_my_profile';
  end if;

  -- Authenticated sessions retain only user-facing Axon RPCs.
  if not has_function_privilege('authenticated', 'public.axon_client_create_agency(text)'::regprocedure, 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.axon_client_is_owner(uuid)'::regprocedure, 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.axon_client_review_delivery(uuid,text,text)'::regprocedure, 'EXECUTE') then
    raise exception 'authenticated role lost a required Axon RPC permission';
  end if;

  -- Service role retains all five reviewed RPCs for trusted server-side use.
  if not has_function_privilege('service_role', 'public.axon_client_create_agency(text)'::regprocedure, 'EXECUTE')
     or not has_function_privilege('service_role', 'public.axon_client_get_my_profile()'::regprocedure, 'EXECUTE')
     or not has_function_privilege('service_role', 'public.axon_client_is_owner(uuid)'::regprocedure, 'EXECUTE')
     or not has_function_privilege('service_role', 'public.axon_client_review_delivery(uuid,text,text)'::regprocedure, 'EXECUTE')
     or not has_function_privilege('service_role', 'public.axon_client_update_my_profile(jsonb)'::regprocedure, 'EXECUTE') then
    raise exception 'service_role lost a required Axon RPC permission';
  end if;

  -- Pin the legacy helper functions to pg_catalog.
  select p.proconfig into v_config
  from pg_proc p
  where p.oid = 'public.gerar_token(integer)'::regprocedure;
  if not coalesce(v_config @> array['search_path=pg_catalog'], false) then
    raise exception 'gerar_token search_path is not pinned';
  end if;

  select p.proconfig into v_config
  from pg_proc p
  where p.oid = 'public.unaccent_simples(text)'::regprocedure;
  if not coalesce(v_config @> array['search_path=pg_catalog'], false) then
    raise exception 'unaccent_simples search_path is not pinned';
  end if;

  -- Portal invitation RPCs use a pinned empty search_path and explicit grants.
  if has_function_privilege('anon', 'public.axon_client_claim_my_invitation()'::regprocedure, 'EXECUTE')
     or has_function_privilege('anon', 'public.axon_client_consume_portal_invite(text,uuid)'::regprocedure, 'EXECUTE')
     or has_function_privilege('authenticated', 'public.axon_client_consume_portal_invite(text,uuid)'::regprocedure, 'EXECUTE') then
    raise exception 'Portal invitation RPC grants are broader than intended';
  end if;

  if not has_function_privilege('authenticated', 'public.axon_client_claim_my_invitation()'::regprocedure, 'EXECUTE')
     or not has_function_privilege('service_role', 'public.axon_client_claim_my_invitation()'::regprocedure, 'EXECUTE')
     or not has_function_privilege('service_role', 'public.axon_client_consume_portal_invite(text,uuid)'::regprocedure, 'EXECUTE') then
    raise exception 'A required portal invitation RPC permission is missing';
  end if;

  select p.proconfig into v_config
  from pg_proc p
  where p.oid = 'public.axon_client_claim_my_invitation()'::regprocedure;
  if not coalesce(v_config @> array['search_path=""'], false) then
    raise exception 'axon_client_claim_my_invitation search_path is not empty and pinned';
  end if;

  select p.proconfig into v_config
  from pg_proc p
  where p.oid = 'public.axon_client_consume_portal_invite(text,uuid)'::regprocedure;
  if not coalesce(v_config @> array['search_path=""'], false) then
    raise exception 'axon_client_consume_portal_invite search_path is not empty and pinned';
  end if;

  -- Obsolete single-client profile RPCs are unavailable to API user roles.
  if has_function_privilege('anon', 'public.axon_client_get_my_profile()'::regprocedure, 'EXECUTE')
     or has_function_privilege('authenticated', 'public.axon_client_get_my_profile()'::regprocedure, 'EXECUTE')
     or has_function_privilege('anon', 'public.axon_client_update_my_profile(jsonb)'::regprocedure, 'EXECUTE')
     or has_function_privilege('authenticated', 'public.axon_client_update_my_profile(jsonb)'::regprocedure, 'EXECUTE') then
    raise exception 'Legacy single-client profile RPCs are exposed to API users';
  end if;

  if not has_function_privilege('service_role', 'public.axon_client_get_my_profile()'::regprocedure, 'EXECUTE')
     or not has_function_privilege('service_role', 'public.axon_client_update_my_profile(jsonb)'::regprocedure, 'EXECUTE') then
    raise exception 'A required server-side legacy profile RPC permission is missing';
  end if;

  -- Public loyalty routes remain available to anon, but not to authenticated sessions.
  if has_function_privilege('authenticated', 'public.loja_publica(text)'::regprocedure, 'EXECUTE')
     or has_function_privilege('authenticated', 'public.cartao_cliente(text)'::regprocedure, 'EXECUTE')
     or has_function_privilege('authenticated', 'public.cadastrar_cliente(text,text,text,date,boolean,text)'::regprocedure, 'EXECUTE') then
    raise exception 'Public loyalty RPCs still grant authenticated execution';
  end if;

  if not has_function_privilege('anon', 'public.loja_publica(text)'::regprocedure, 'EXECUTE')
     or not has_function_privilege('anon', 'public.cartao_cliente(text)'::regprocedure, 'EXECUTE')
     or not has_function_privilege('anon', 'public.cadastrar_cliente(text,text,text,date,boolean,text)'::regprocedure, 'EXECUTE') then
    raise exception 'A required public loyalty RPC is unavailable to anon';
  end if;

  if not has_function_privilege('service_role', 'public.loja_publica(text)'::regprocedure, 'EXECUTE')
     or not has_function_privilege('service_role', 'public.cartao_cliente(text)'::regprocedure, 'EXECUTE')
     or not has_function_privilege('service_role', 'public.cadastrar_cliente(text,text,text,date,boolean,text)'::regprocedure, 'EXECUTE') then
    raise exception 'A server-side public loyalty RPC permission is missing';
  end if;

  -- Both loyalty send overloads must enforce campaign/store tenant matching.
  if not exists (
    select 1
    from pg_proc p
    where p.oid = 'public.registrar_envio(uuid,uuid)'::regprocedure
      and position('Campanha não pertence a esta loja.' in pg_get_functiondef(p.oid)) > 0
      and position('c.loja_id = v_loja' in pg_get_functiondef(p.oid)) > 0
  ) then
    raise exception 'Two-argument registrar_envio is missing the campaign/store guard';
  end if;

  if not exists (
    select 1
    from pg_proc p
    where p.oid = 'public.registrar_envio(uuid,uuid,text)'::regprocedure
      and position('Campanha não pertence a esta loja.' in pg_get_functiondef(p.oid)) > 0
      and position('c.loja_id = v_loja' in pg_get_functiondef(p.oid)) > 0
      and pg_get_function_arguments(p.oid) like '%DEFAULT ''campanha''::text%'
  ) then
    raise exception 'Three-argument registrar_envio lost its campaign/store guard or default';
  end if;

  -- Core tenant tables must keep RLS enabled.
  if exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = any (array[
        'axon_client_agencies',
        'axon_client_agency_members',
        'axon_client_client_memberships',
        'axon_client_clients',
        'axon_client_campaigns',
        'axon_client_deliveries',
        'axon_client_messages',
        'axon_client_performance_snapshots',
        'axon_client_notifications'
      ])
      and c.relrowsecurity is not true
  ) then
    raise exception 'A core Axon Client tenant table has RLS disabled';
  end if;

  -- These records are intentionally service-role-only and accessed by Edge Functions.
  if has_table_privilege('anon', 'public.axon_client_portal_invites', 'SELECT')
     or has_table_privilege('authenticated', 'public.axon_client_portal_invites', 'SELECT')
     or has_table_privilege('anon', 'public.axon_client_push_subscriptions', 'SELECT')
     or has_table_privilege('authenticated', 'public.axon_client_push_subscriptions', 'SELECT') then
    raise exception 'A service-role-only table became directly readable';
  end if;
end;
$phase0$;
