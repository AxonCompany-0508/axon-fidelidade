
-- =========================================================
-- AXON CLIENT
-- ETAPA 2: FUNCOES, PERMISSOES E POLITICAS RLS
-- =========================================================

-- 1. Vinculo entre o usuario autenticado e o cliente
alter table public.axon_client_clients
add column if not exists user_id uuid
references auth.users(id) on delete set null;

create index if not exists idx_axc_clients_user
on public.axon_client_clients(user_id);


-- =========================================================
-- 2. FUNCOES AUXILIARES DE AUTORIZACAO
-- SECURITY DEFINER evita recursao nas politicas de membros.
-- =========================================================

create or replace function public.axon_client_is_member(
  p_agency_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.axon_client_agency_members m
    where m.agency_id = p_agency_id
      and m.user_id = auth.uid()
  );
$$;


create or replace function public.axon_client_is_admin(
  p_agency_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.axon_client_agency_members m
    where m.agency_id = p_agency_id
      and m.user_id = auth.uid()
      and m.role in ('owner', 'admin')
  );
$$;


create or replace function public.axon_client_is_owner(
  p_agency_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.axon_client_agency_members m
    where m.agency_id = p_agency_id
      and m.user_id = auth.uid()
      and m.role = 'owner'
  );
$$;


create or replace function public.axon_client_is_client(
  p_client_id uuid,
  p_agency_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.axon_client_clients c
    where c.id = p_client_id
      and c.agency_id = p_agency_id
      and c.user_id = auth.uid()
  );
$$;


create or replace function public.axon_client_can_access_client(
  p_client_id uuid,
  p_agency_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    public.axon_client_is_member(p_agency_id)
    or public.axon_client_is_client(p_client_id, p_agency_id);
$$;


create or replace function public.axon_client_can_access_agency(
  p_agency_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    public.axon_client_is_member(p_agency_id)
    or exists (
      select 1
      from public.axon_client_clients c
      where c.agency_id = p_agency_id
        and c.user_id = auth.uid()
    );
$$;


-- =========================================================
-- 3. CRIACAO DE AGENCIA E PROPRIETARIO
-- O usuario autenticado se torna owner automaticamente.
-- =========================================================

create or replace function public.axon_client_create_agency(
  p_name text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_agency_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Usuario nao autenticado';
  end if;

  if p_name is null or length(trim(p_name)) < 2 then
    raise exception 'Nome da agencia invalido';
  end if;

  insert into public.axon_client_agencies (name)
  values (trim(p_name))
  returning id into v_agency_id;

  insert into public.axon_client_agency_members (
    agency_id,
    user_id,
    role
  )
  values (
    v_agency_id,
    auth.uid(),
    'owner'
  );

  return v_agency_id;
end;
$$;


-- =========================================================
-- 4. APROVACAO OU SOLICITACAO DE ALTERACAO DE ENTREGA
-- O cliente somente pode revisar suas proprias entregas.
-- =========================================================

create or replace function public.axon_client_review_delivery(
  p_delivery_id uuid,
  p_decision text,
  p_comment text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_client_id uuid;
  v_agency_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Usuario nao autenticado';
  end if;

  if p_decision is null
     or p_decision not in ('approved', 'changes_requested') then
    raise exception 'Decisao invalida';
  end if;

  select d.client_id, d.agency_id
  into v_client_id, v_agency_id
  from public.axon_client_deliveries d
  where d.id = p_delivery_id
  for update;

  if not found then
    raise exception 'Entrega nao encontrada';
  end if;

  if not public.axon_client_is_client(v_client_id, v_agency_id) then
    raise exception 'Acesso negado a esta entrega';
  end if;

  if not exists (
    select 1
    from public.axon_client_deliveries d
    where d.id = p_delivery_id
      and d.approval_status = 'pending'
  ) then
    raise exception 'Esta entrega nao esta aguardando revisao';
  end if;

  update public.axon_client_deliveries
  set
    approval_status = p_decision,
    client_comment = nullif(trim(coalesce(p_comment, '')), ''),
    reviewed_by = auth.uid(),
    reviewed_at = now(),
    updated_at = now()
  where id = p_delivery_id;
end;
$$;


-- =========================================================
-- 5. TRIGGER PARA updated_at
-- =========================================================

create or replace function public.axon_client_set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;


drop trigger if exists axon_client_agencies_updated_at
on public.axon_client_agencies;

create trigger axon_client_agencies_updated_at
before update on public.axon_client_agencies
for each row execute function public.axon_client_set_updated_at();


drop trigger if exists axon_client_clients_updated_at
on public.axon_client_clients;

create trigger axon_client_clients_updated_at
before update on public.axon_client_clients
for each row execute function public.axon_client_set_updated_at();


drop trigger if exists axon_client_campaigns_updated_at
on public.axon_client_campaigns;

create trigger axon_client_campaigns_updated_at
before update on public.axon_client_campaigns
for each row execute function public.axon_client_set_updated_at();


drop trigger if exists axon_client_deliveries_updated_at
on public.axon_client_deliveries;

create trigger axon_client_deliveries_updated_at
before update on public.axon_client_deliveries
for each row execute function public.axon_client_set_updated_at();


-- =========================================================
-- 6. HABILITAR RLS EXPLICITAMENTE
-- =========================================================

alter table public.axon_client_agencies enable row level security;
alter table public.axon_client_agency_members enable row level security;
alter table public.axon_client_clients enable row level security;
alter table public.axon_client_campaigns enable row level security;
alter table public.axon_client_activities enable row level security;
alter table public.axon_client_deliveries enable row level security;
alter table public.axon_client_messages enable row level security;


-- =========================================================
-- 7. REMOVER POLITICAS ANTERIORES COM OS MESMOS NOMES
-- =========================================================

drop policy if exists axc_agencies_select on public.axon_client_agencies;
drop policy if exists axc_agencies_update on public.axon_client_agencies;

drop policy if exists axc_members_select on public.axon_client_agency_members;

drop policy if exists axc_clients_select on public.axon_client_clients;
drop policy if exists axc_clients_insert on public.axon_client_clients;
drop policy if exists axc_clients_update on public.axon_client_clients;
drop policy if exists axc_clients_delete on public.axon_client_clients;

drop policy if exists axc_campaigns_select on public.axon_client_campaigns;
drop policy if exists axc_campaigns_insert on public.axon_client_campaigns;
drop policy if exists axc_campaigns_update on public.axon_client_campaigns;
drop policy if exists axc_campaigns_delete on public.axon_client_campaigns;

drop policy if exists axc_activities_select on public.axon_client_activities;
drop policy if exists axc_activities_insert on public.axon_client_activities;

drop policy if exists axc_deliveries_select on public.axon_client_deliveries;
drop policy if exists axc_deliveries_insert on public.axon_client_deliveries;
drop policy if exists axc_deliveries_update_staff on public.axon_client_deliveries;

drop policy if exists axc_messages_select on public.axon_client_messages;
drop policy if exists axc_messages_insert_staff on public.axon_client_messages;
drop policy if exists axc_messages_insert_client on public.axon_client_messages;


-- =========================================================
-- 8. AGENCIAS
-- =========================================================

create policy axc_agencies_select
on public.axon_client_agencies
for select to authenticated
using (
  public.axon_client_can_access_agency(id)
);

create policy axc_agencies_update
on public.axon_client_agencies
for update to authenticated
using (
  public.axon_client_is_admin(id)
)
with check (
  public.axon_client_is_admin(id)
);


-- =========================================================
-- 9. MEMBROS
-- Leitura propria ou por membros da mesma agencia.
-- Escrita somente por funcoes controladas.
-- =========================================================

create policy axc_members_select
on public.axon_client_agency_members
for select to authenticated
using (
  user_id = auth.uid()
  or public.axon_client_is_member(agency_id)
);


-- =========================================================
-- 10. CLIENTES
-- =========================================================

create policy axc_clients_select
on public.axon_client_clients
for select to authenticated
using (
  public.axon_client_is_member(agency_id)
  or user_id = auth.uid()
);

create policy axc_clients_insert
on public.axon_client_clients
for insert to authenticated
with check (
  public.axon_client_is_member(agency_id)
  and created_by = auth.uid()
);

create policy axc_clients_update
on public.axon_client_clients
for update to authenticated
using (
  public.axon_client_is_member(agency_id)
)
with check (
  public.axon_client_is_member(agency_id)
);

create policy axc_clients_delete
on public.axon_client_clients
for delete to authenticated
using (
  public.axon_client_is_admin(agency_id)
);


-- =========================================================
-- 11. CAMPANHAS
-- =========================================================

create policy axc_campaigns_select
on public.axon_client_campaigns
for select to authenticated
using (
  public.axon_client_can_access_client(client_id, agency_id)
);

create policy axc_campaigns_insert
on public.axon_client_campaigns
for insert to authenticated
with check (
  public.axon_client_is_member(agency_id)
  and created_by = auth.uid()
);

create policy axc_campaigns_update
on public.axon_client_campaigns
for update to authenticated
using (
  public.axon_client_is_member(agency_id)
)
with check (
  public.axon_client_is_member(agency_id)
);

create policy axc_campaigns_delete
on public.axon_client_campaigns
for delete to authenticated
using (
  public.axon_client_is_admin(agency_id)
);


-- =========================================================
-- 12. ATIVIDADES
-- Atividades internas nunca ficam visiveis ao cliente.
-- =========================================================

create policy axc_activities_select
on public.axon_client_activities
for select to authenticated
using (
  public.axon_client_is_member(agency_id)
  or (
    is_internal = false
    and public.axon_client_is_client(client_id, agency_id)
  )
);

create policy axc_activities_insert
on public.axon_client_activities
for insert to authenticated
with check (
  public.axon_client_is_member(agency_id)
  and author_user_id = auth.uid()
);


-- =========================================================
-- 13. ENTREGAS
-- Cliente consulta, mas revisa somente pela funcao RPC.
-- =========================================================

create policy axc_deliveries_select
on public.axon_client_deliveries
for select to authenticated
using (
  public.axon_client_can_access_client(client_id, agency_id)
);

create policy axc_deliveries_insert
on public.axon_client_deliveries
for insert to authenticated
with check (
  public.axon_client_is_member(agency_id)
  and submitted_by = auth.uid()
);

create policy axc_deliveries_update_staff
on public.axon_client_deliveries
for update to authenticated
using (
  public.axon_client_is_member(agency_id)
)
with check (
  public.axon_client_is_member(agency_id)
);


-- =========================================================
-- 14. MENSAGENS
-- Cliente nao pode enviar mensagem interna.
-- =========================================================

create policy axc_messages_select
on public.axon_client_messages
for select to authenticated
using (
  public.axon_client_is_member(agency_id)
  or (
    is_internal = false
    and public.axon_client_is_client(client_id, agency_id)
  )
);

create policy axc_messages_insert_staff
on public.axon_client_messages
for insert to authenticated
with check (
  public.axon_client_is_member(agency_id)
  and sender_user_id = auth.uid()
  and sender_type = 'staff'
);

create policy axc_messages_insert_client
on public.axon_client_messages
for insert to authenticated
with check (
  public.axon_client_is_client(client_id, agency_id)
  and sender_user_id = auth.uid()
  and sender_type = 'client'
  and is_internal = false
);


-- =========================================================
-- 15. PERMISSOES DE TABELAS
-- RLS continua controlando o que cada usuario pode fazer.
-- Membros nao recebem escrita direta na tabela de membros.
-- =========================================================

grant select, update
on public.axon_client_agencies
to authenticated;

grant select
on public.axon_client_agency_members
to authenticated;

grant select, insert, update, delete
on public.axon_client_clients
to authenticated;

grant select, insert, update, delete
on public.axon_client_campaigns
to authenticated;

grant select, insert
on public.axon_client_activities
to authenticated;

grant select, insert, update
on public.axon_client_deliveries
to authenticated;

grant select, insert
on public.axon_client_messages
to authenticated;


-- =========================================================
-- 16. PRIVILEGIOS DAS FUNCOES
-- =========================================================

revoke all on function public.axon_client_is_member(uuid) from public;
revoke all on function public.axon_client_is_admin(uuid) from public;
revoke all on function public.axon_client_is_owner(uuid) from public;
revoke all on function public.axon_client_is_client(uuid, uuid) from public;
revoke all on function public.axon_client_can_access_client(uuid, uuid) from public;
revoke all on function public.axon_client_can_access_agency(uuid) from public;
revoke all on function public.axon_client_create_agency(text) from public;
revoke all on function public.axon_client_review_delivery(uuid, text, text) from public;

grant execute on function public.axon_client_is_member(uuid) to authenticated;
grant execute on function public.axon_client_is_admin(uuid) to authenticated;
grant execute on function public.axon_client_is_owner(uuid) to authenticated;
grant execute on function public.axon_client_is_client(uuid, uuid) to authenticated;
grant execute on function public.axon_client_can_access_client(uuid, uuid) to authenticated;
grant execute on function public.axon_client_can_access_agency(uuid) to authenticated;
grant execute on function public.axon_client_create_agency(text) to authenticated;
grant execute on function public.axon_client_review_delivery(uuid, text, text) to authenticated;

revoke all on function public.axon_client_set_updated_at() from public;
