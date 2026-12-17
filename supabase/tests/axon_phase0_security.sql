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

  -- Authenticated application sessions retain the intended RPC access.
  if not has_function_privilege('authenticated', 'public.axon_client_create_agency(text)'::regprocedure, 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.axon_client_get_my_profile()'::regprocedure, 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.axon_client_is_owner(uuid)'::regprocedure, 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.axon_client_review_delivery(uuid,text,text)'::regprocedure, 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.axon_client_update_my_profile(jsonb)'::regprocedure, 'EXECUTE') then
    raise exception 'authenticated role lost a required Axon RPC permission';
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
