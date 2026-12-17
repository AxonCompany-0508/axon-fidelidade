begin;

do $assignee_preflight$
begin
  if exists (
    select 1
    from public.axon_client_tasks t
    where t.assigned_to is not null
      and not exists (
        select 1
        from public.axon_client_agency_members m
        where m.user_id = t.assigned_to
          and m.agency_id = t.agency_id
      )
  ) then
    raise exception 'Existing task assignments must be reconciled before enabling agency-scoped assignees.';
  end if;
end
$assignee_preflight$;

alter table public.axon_client_agency_members
  add constraint axon_client_agency_members_user_agency_key
  unique (user_id, agency_id);

alter table public.axon_client_tasks
  add constraint axon_client_tasks_assignee_agency_fk
  foreign key (assigned_to, agency_id)
  references public.axon_client_agency_members (user_id, agency_id)
  on delete set null (assigned_to);

create index axon_client_tasks_agency_assignee_status_due_idx
  on public.axon_client_tasks (agency_id, assigned_to, status, due_at);

create or replace function public.axon_client_list_agency_members(
  p_agency_id uuid
)
returns table (
  user_id uuid,
  display_name text,
  role text
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if p_agency_id is null
     or not coalesce(public.axon_client_is_member(p_agency_id), false) then
    raise exception 'Você não tem permissão para consultar a equipe desta agência.'
      using errcode = '42501';
  end if;

  return query
  select
    m.user_id,
    coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
      'Membro ' || right(m.user_id::text, 4)
    ) as display_name,
    m.role
  from public.axon_client_agency_members m
  join auth.users u on u.id = m.user_id
  where m.agency_id = p_agency_id
  order by
    case m.role
      when 'owner' then 0
      when 'admin' then 1
      when 'manager' then 2
      else 3
    end,
    coalesce(
      nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'display_name'), ''),
      'Membro ' || right(m.user_id::text, 4)
    );
end;
$function$;

revoke all on function public.axon_client_list_agency_members(uuid)
  from public, anon, authenticated;
grant execute on function public.axon_client_list_agency_members(uuid)
  to authenticated, service_role;

commit;
