-- AXON AI structural security checks.
-- Execute only after the AXON AI migration has been applied to a development database.

do $axon_ai_security$
declare
  v_conversations_rls boolean;
  v_messages_rls boolean;
  v_definer boolean;
  v_config text;
  v_rpc_source text;
begin
  select c.relrowsecurity
    into v_conversations_rls
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'axon_ai_conversations';

  select c.relrowsecurity
    into v_messages_rls
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'axon_ai_messages';

  if v_conversations_rls is distinct from true or v_messages_rls is distinct from true then
    raise exception 'AXON AI tables must both have row-level security enabled';
  end if;

  if has_table_privilege('anon', 'public.axon_ai_conversations', 'SELECT')
     or has_table_privilege('anon', 'public.axon_ai_messages', 'SELECT') then
    raise exception 'Anonymous role must not read AXON AI data';
  end if;

  if not has_table_privilege('authenticated', 'public.axon_ai_conversations', 'SELECT')
     or not has_table_privilege('authenticated', 'public.axon_ai_conversations', 'INSERT')
     or has_table_privilege('authenticated', 'public.axon_ai_conversations', 'UPDATE')
     or has_table_privilege('authenticated', 'public.axon_ai_conversations', 'DELETE') then
    raise exception 'Authenticated users must only read or create their own conversations';
  end if;

  if not has_table_privilege('authenticated', 'public.axon_ai_messages', 'SELECT')
     or has_table_privilege('authenticated', 'public.axon_ai_messages', 'INSERT')
     or has_table_privilege('authenticated', 'public.axon_ai_messages', 'UPDATE')
     or has_table_privilege('authenticated', 'public.axon_ai_messages', 'DELETE') then
    raise exception 'Browser role must have read-only access to AXON AI messages';
  end if;

  if not has_table_privilege('service_role', 'public.axon_ai_messages', 'INSERT')
     or not has_table_privilege('service_role', 'public.axon_ai_messages', 'UPDATE')
     or not has_table_privilege('service_role', 'public.axon_ai_conversations', 'UPDATE') then
    raise exception 'Server service role must be able to persist assistant messages and timestamps';
  end if;

  if has_function_privilege('anon', 'public.axon_ai_submit_message(uuid,text,text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.axon_ai_submit_message(uuid,text,text)', 'EXECUTE') then
    raise exception 'Message submission RPC grants are not least-privilege';
  end if;

  select p.prosecdef, array_to_string(p.proconfig, ',')
    into v_definer, v_config
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'axon_ai_submit_message'
    and p.pronargs = 3;

  if v_definer is distinct from true or coalesce(v_config, '') not like '%search_path=""%' then
    raise exception 'Submission RPC must be SECURITY DEFINER with an empty search_path';
  end if;

  select pg_catalog.pg_get_functiondef(p.oid)
    into v_rpc_source
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'axon_ai_submit_message'
    and p.pronargs = 3;

  if position('pg_catalog.pg_advisory_xact_lock' in v_rpc_source) = 0
     or position('pg_catalog.clock_timestamp()' in v_rpc_source) = 0
     or position('created_at, updated_at' in v_rpc_source) = 0
     or position('auth.uid()' in v_rpc_source) = 0 then
    raise exception 'Submission RPC is missing its auth, lock, or wall-clock guard';
  end if;

  if has_function_privilege('anon', 'public.axon_ai_save_assistant_message(uuid,text,jsonb)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.axon_ai_save_assistant_message(uuid,text,jsonb)', 'EXECUTE') then
    raise exception 'Assistant persistence RPC grants are not least-privilege';
  end if;

  select p.prosecdef, array_to_string(p.proconfig, ',')
    into v_definer, v_config
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'axon_ai_save_assistant_message'
    and p.pronargs = 3;

  if v_definer is distinct from true or coalesce(v_config, '') not like '%search_path=""%' then
    raise exception 'Assistant persistence RPC must be SECURITY DEFINER with an empty search_path';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_policies p
    where p.schemaname = 'public'
      and p.tablename = 'axon_ai_messages'
      and p.cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
      and 'authenticated' = any(p.roles)
  ) then
    raise exception 'Authenticated users must not have direct message write policies';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_policies p
    where p.schemaname = 'public'
      and p.tablename = 'axon_ai_conversations'
      and p.cmd in ('UPDATE', 'DELETE', 'ALL')
      and 'authenticated' = any(p.roles)
  ) then
    raise exception 'Authenticated users must not modify or delete conversation records directly';
  end if;
end
$axon_ai_security$;

select 'AXON AI structural security checks passed' as result;
