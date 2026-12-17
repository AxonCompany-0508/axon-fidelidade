do $phase1$
declare
  v_policy text;
  v_function text;
begin
  if not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'axon_client_tasks'
      and c.relrowsecurity is true
  ) then
    raise exception 'axon_client_tasks must exist with RLS enabled';
  end if;

  if has_table_privilege('anon', 'public.axon_client_tasks', 'SELECT')
     or has_table_privilege('anon', 'public.axon_client_tasks', 'INSERT')
     or not has_table_privilege('authenticated', 'public.axon_client_tasks', 'SELECT')
     or not has_table_privilege('authenticated', 'public.axon_client_tasks', 'INSERT')
     or not has_table_privilege('authenticated', 'public.axon_client_tasks', 'UPDATE') then
    raise exception 'Unexpected axon_client_tasks table grants';
  end if;

  select qual into v_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'axon_client_tasks'
    and policyname = 'axon_client_tasks_select';

  if v_policy is null
     or position('axon_client_is_member' in v_policy) = 0
     or position('visibility' in v_policy) = 0
     or position('axon_client_is_client' in v_policy) = 0 then
    raise exception 'Task select policy must separate agency members from client-visible tasks';
  end if;

  if not has_function_privilege('authenticated', 'public.axon_client_update_my_task_status(uuid,text)'::regprocedure, 'EXECUTE')
     or has_function_privilege('anon', 'public.axon_client_update_my_task_status(uuid,text)'::regprocedure, 'EXECUTE') then
    raise exception 'Client task status RPC grants are not least-privilege';
  end if;

  select pg_get_functiondef('public.axon_client_update_my_task_status(uuid,text)'::regprocedure)
    into v_function;

  if position('public.axon_client_is_client' in v_function) = 0
     or position('visibility' in v_function) = 0
     or position('completed_at' in v_function) = 0 then
    raise exception 'Client task status RPC is missing its tenant or visibility guard';
  end if;

  if not has_function_privilege('authenticated', 'public.axon_client_list_agency_members(uuid)'::regprocedure, 'EXECUTE')
     or has_function_privilege('anon', 'public.axon_client_list_agency_members(uuid)'::regprocedure, 'EXECUTE') then
    raise exception 'Agency member directory RPC grants are not least-privilege';
  end if;

  select pg_get_functiondef('public.axon_client_list_agency_members(uuid)'::regprocedure)
    into v_function;
  if position('public.axon_client_is_member' in v_function) = 0
     or position('auth.users' in v_function) = 0
     or position('raw_user_meta_data' in v_function) = 0 then
    raise exception 'Agency member directory RPC is missing its membership guard or safe name lookup';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.axon_client_tasks'::regclass
      and conname = 'axon_client_tasks_assignee_agency_fk'
  ) then
    raise exception 'Task assignee must be constrained to the same agency';
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.axon_client_agency_members'::regclass
      and conname = 'axon_client_agency_members_user_agency_key'
  ) then
    raise exception 'Missing unique key for agency-scoped task assignees';
  end if;

  if not exists (
    select 1
    from pg_indexes
    where schemaname = 'public'
      and tablename = 'axon_client_tasks'
      and indexname = 'axon_client_tasks_client_visibility_status_due_idx'
  ) then
    raise exception 'Missing task list index by client and visibility';
  end if;
end;
$phase1$;
