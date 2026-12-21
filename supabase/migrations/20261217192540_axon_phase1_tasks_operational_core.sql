begin;

create table public.axon_client_tasks (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  client_id uuid not null,
  title text not null
    check (char_length(trim(title)) between 2 and 180),
  description text
    check (description is null or char_length(description) <= 5000),
  status text not null default 'todo'
    check (status in ('todo', 'in_progress', 'waiting', 'done', 'cancelled')),
  priority text not null default 'normal'
    check (priority in ('low', 'normal', 'high', 'urgent')),
  visibility text not null default 'internal'
    check (visibility in ('internal', 'client')),
  assigned_to uuid references auth.users(id) on delete set null,
  assignee_label text
    check (assignee_label is null or char_length(trim(assignee_label)) <= 120),
  due_at timestamptz,
  completed_at timestamptz,
  source_module text not null default 'manual'
    check (source_module in ('manual', 'method', 'routine', 'content', 'meeting', 'report')),
  source_id uuid,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint axon_client_tasks_client_agency_fk
    foreign key (client_id, agency_id)
    references public.axon_client_clients(id, agency_id)
    on delete cascade
);

comment on table public.axon_client_tasks is
  'Unidade operacional de execução da agência. Tarefas internas são privadas; tarefas com visibility=client podem ser acompanhadas pela empresa vinculada.';
comment on column public.axon_client_tasks.source_module is
  'Origem funcional da tarefa. Permite vincular tarefas futuras a Método, Rotina, Conteúdo, Reuniões e Reports.';
comment on column public.axon_client_tasks.visibility is
  'internal: somente equipe da agência. client: visível à empresa vinculada.';

create index axon_client_tasks_agency_status_due_idx
  on public.axon_client_tasks (agency_id, status, due_at);
create index axon_client_tasks_client_visibility_status_due_idx
  on public.axon_client_tasks (client_id, visibility, status, due_at);
create index axon_client_tasks_assignee_status_due_idx
  on public.axon_client_tasks (assigned_to, status, due_at)
  where assigned_to is not null;

alter table public.axon_client_tasks enable row level security;

revoke all on table public.axon_client_tasks from public, anon, authenticated;
grant select, insert, update, delete on table public.axon_client_tasks to authenticated;
grant all on table public.axon_client_tasks to service_role;

create policy axon_client_tasks_select
  on public.axon_client_tasks
  for select
  to authenticated
  using (
    public.axon_client_is_member(agency_id)
    or (
      visibility = 'client'
      and public.axon_client_is_client(client_id, agency_id)
    )
  );

create policy axon_client_tasks_insert
  on public.axon_client_tasks
  for insert
  to authenticated
  with check (
    public.axon_client_is_member(agency_id)
    and created_by = (select auth.uid())
  );

create policy axon_client_tasks_update
  on public.axon_client_tasks
  for update
  to authenticated
  using (public.axon_client_is_member(agency_id))
  with check (public.axon_client_is_member(agency_id));

create policy axon_client_tasks_delete
  on public.axon_client_tasks
  for delete
  to authenticated
  using (public.axon_client_is_admin(agency_id));

create or replace function public.axon_client_update_my_task_status(
  p_task_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_updated integer;
begin
  if p_status is null or p_status not in ('todo', 'in_progress', 'waiting', 'done') then
    raise exception 'Status de tarefa inválido.';
  end if;

  update public.axon_client_tasks t
  set
    status = p_status,
    completed_at = case when p_status = 'done' then now() else null end,
    updated_at = now()
  where t.id = p_task_id
    and t.visibility = 'client'
    and public.axon_client_is_client(t.client_id, t.agency_id);

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'Tarefa não encontrada ou sem permissão para atualizar.';
  end if;
end;
$function$;

revoke all on function public.axon_client_update_my_task_status(uuid, text)
  from public, anon, authenticated;
grant execute on function public.axon_client_update_my_task_status(uuid, text)
  to authenticated, service_role;

do $publication$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'axon_client_tasks'
     ) then
    execute 'alter publication supabase_realtime add table public.axon_client_tasks';
  end if;
end;
$publication$;

commit;
