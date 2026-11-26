
-- ============================================================
-- AXON CLIENT — FOUNDATION
-- Migration: 202611260001
-- Isolamento lógico do módulo de gestão de clientes da agência.
-- Não altera tabelas do Axon Fidelidade.
-- ============================================================

begin;

create extension if not exists pgcrypto;

-- ------------------------------------------------------------
-- 1. AGENCIAS
-- ------------------------------------------------------------

create table if not exists public.axon_client_agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  slug text unique,
  status text not null default 'active'
    check (status in ('active', 'suspended', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------
-- 2. MEMBROS DA AGENCIA
-- ------------------------------------------------------------

create table if not exists public.axon_client_agency_members (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null
    references public.axon_client_agencies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null
    check (role in ('owner', 'admin', 'manager', 'member')),
  created_at timestamptz not null default now(),
  unique (agency_id, user_id),
  unique (id, agency_id)
);

create index if not exists idx_axon_client_members_user
  on public.axon_client_agency_members(user_id);

create index if not exists idx_axon_client_members_agency
  on public.axon_client_agency_members(agency_id);

-- ------------------------------------------------------------
-- 3. CLIENTES
-- ------------------------------------------------------------

create table if not exists public.axon_client_clients (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null
    references public.axon_client_agencies(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  name text not null check (char_length(trim(name)) between 2 and 160),
  company_name text,
  email text,
  phone text,
  document text,
  status text not null default 'active'
    check (status in ('active', 'inactive', 'onboarding', 'cancelled')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, agency_id),
  unique (agency_id, user_id)
);

create index if not exists idx_axon_client_clients_agency
  on public.axon_client_clients(agency_id);

create index if not exists idx_axon_client_clients_user
  on public.axon_client_clients(user_id);

-- ------------------------------------------------------------
-- 4. CAMPANHAS
-- ------------------------------------------------------------

create table if not exists public.axon_client_campaigns (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  client_id uuid not null,
  name text not null check (char_length(trim(name)) between 2 and 160),
  description text,
  channel text,
  objective text,
  status text not null default 'draft'
    check (status in ('draft', 'active', 'paused', 'completed', 'cancelled')),
  budget numeric(12,2) check (budget is null or budget >= 0),
  start_date date,
  end_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint axon_client_campaign_client_fk
    foreign key (client_id, agency_id)
    references public.axon_client_clients(id, agency_id)
    on delete cascade,

  unique (id, agency_id)
);

create index if not exists idx_axon_client_campaigns_client
  on public.axon_client_campaigns(client_id, agency_id);

-- ------------------------------------------------------------
-- 5. ATIVIDADES
-- ------------------------------------------------------------

create table if not exists public.axon_client_activities (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  client_id uuid not null,
  campaign_id uuid,
  author_user_id uuid references auth.users(id) on delete set null,
  title text not null check (char_length(trim(title)) between 2 and 180),
  description text,
  activity_type text not null default 'note'
    check (activity_type in (
      'note', 'status_change', 'meeting', 'task',
      'campaign_update', 'system'
    )),
  is_internal boolean not null default false,
  created_at timestamptz not null default now(),

  constraint axon_client_activity_client_fk
    foreign key (client_id, agency_id)
    references public.axon_client_clients(id, agency_id)
    on delete cascade,

  constraint axon_client_activity_campaign_fk
    foreign key (campaign_id, agency_id)
    references public.axon_client_campaigns(id, agency_id)
    on delete cascade
);

create index if not exists idx_axon_client_activities_client
  on public.axon_client_activities(client_id, created_at desc);

-- ------------------------------------------------------------
-- 6. ENTREGAS E APROVAÇÕES
-- ------------------------------------------------------------

create table if not exists public.axon_client_deliveries (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  client_id uuid not null,
  campaign_id uuid,
  title text not null check (char_length(trim(title)) between 2 and 180),
  description text,
  file_url text,
  file_name text,
  approval_status text not null default 'pending'
    check (approval_status in (
      'pending', 'approved', 'changes_requested'
    )),
  client_comment text,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint axon_client_delivery_client_fk
    foreign key (client_id, agency_id)
    references public.axon_client_clients(id, agency_id)
    on delete cascade,

  constraint axon_client_delivery_campaign_fk
    foreign key (campaign_id, agency_id)
    references public.axon_client_campaigns(id, agency_id)
    on delete cascade
);

create index if not exists idx_axon_client_deliveries_client
  on public.axon_client_deliveries(client_id, created_at desc);

-- ------------------------------------------------------------
-- 7. MENSAGENS
-- ------------------------------------------------------------

create table if not exists public.axon_client_messages (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null,
  client_id uuid not null,
  sender_user_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(trim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),

  constraint axon_client_message_client_fk
    foreign key (client_id, agency_id)
    references public.axon_client_clients(id, agency_id)
    on delete cascade
);

create index if not exists idx_axon_client_messages_client
  on public.axon_client_messages(client_id, created_at desc);

-- ------------------------------------------------------------
-- 8. FUNÇÕES AUXILIARES DE AUTORIZAÇÃO
-- SECURITY DEFINER evita recursão nas políticas RLS.
-- ------------------------------------------------------------

create or replace function public.axon_client_is_member(
  p_agency_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.axon_client_agency_members m
    where m.agency_id = p_agency_id
      and m.user_id = (select auth.uid())
  );
$$;

create or replace function public.axon_client_has_staff_role(
  p_agency_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.axon_client_agency_members m
    where m.agency_id = p_agency_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin', 'manager', 'member')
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
set search_path = ''
as $$
  select exists (
    select 1
    from public.axon_client_clients c
    where c.id = p_client_id
      and c.agency_id = p_agency_id
      and c.user_id = (select auth.uid())
  );
$$;

-- ------------------------------------------------------------
-- 9. CRIAÇÃO SEGURA DA AGÊNCIA E DO PRIMEIRO PROPRIETÁRIO
-- ------------------------------------------------------------

create or replace function public.axon_client_create_agency(
  p_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_agency_id uuid;
begin
  v_user_id := (select auth.uid());

  if v_user_id is null then
    raise exception 'Autenticação necessária.';
  end if;

  if p_name is null or char_length(trim(p_name)) < 2
     or char_length(trim(p_name)) > 120 then
    raise exception 'Nome da agência inválido.';
  end if;

  insert into public.axon_client_agencies (name)
  values (trim(p_name))
  returning id into v_agency_id;

  insert into public.axon_client_agency_members (
    agency_id, user_id, role
  )
  values (v_agency_id, v_user_id, 'owner');

  return v_agency_id;
end;
$$;

-- ------------------------------------------------------------
-- 10. APROVAÇÃO DE ENTREGA PELO CLIENTE
-- O cliente não recebe permissão de UPDATE direto na tabela.
-- ------------------------------------------------------------

create or replace function public.axon_client_review_delivery(
  p_delivery_id uuid,
  p_decision text,
  p_comment text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client_id uuid;
  v_agency_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Autenticação necessária.';
  end if;

  if p_decision not in ('approved', 'changes_requested') then
    raise exception 'Decisão inválida.';
  end if;

  if p_comment is not null and char_length(p_comment) > 2000 then
    raise exception 'Comentário excede o limite permitido.';
  end if;

  select d.client_id, d.agency_id
    into v_client_id, v_agency_id
  from public.axon_client_deliveries d
  where d.id = p_delivery_id
    and d.approval_status = 'pending';

  if v_client_id is null then
    raise exception 'Entrega não encontrada ou já revisada.';
  end if;

  if not public.axon_client_is_client(v_client_id, v_agency_id) then
    raise exception 'Você não tem acesso a esta entrega.';
  end if;

  update public.axon_client_deliveries
  set approval_status = p_decision,
      client_comment = p_comment,
      reviewed_by = (select auth.uid()),
      reviewed_at = now(),
      updated_at = now()
  where id = p_delivery_id
    and approval_status = 'pending';
end;
$$;

-- ------------------------------------------------------------
-- 11. UPDATED_AT
-- ------------------------------------------------------------

create or replace function public.axon_client_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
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

-- ------------------------------------------------------------
-- 12. RLS — ATIVAR EM TODAS AS TABELAS
-- ------------------------------------------------------------

alter table public.axon_client_agencies enable row level security;
alter table public.axon_client_agency_members enable row level security;
alter table public.axon_client_clients enable row level security;
alter table public.axon_client_campaigns enable row level security;
alter table public.axon_client_activities enable row level security;
alter table public.axon_client_deliveries enable row level security;
alter table public.axon_client_messages enable row level security;

-- ------------------------------------------------------------
-- 13. POLÍTICAS: AGENCIAS
-- ------------------------------------------------------------

create policy "axon_client_agency_select"
on public.axon_client_agencies
for select to authenticated
using (public.axon_client_is_member(id));

create policy "axon_client_agency_update"
on public.axon_client_agencies
for update to authenticated
using (
  exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  )
)
with check (
  exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  )
);

-- ------------------------------------------------------------
-- 14. POLÍTICAS: MEMBROS
-- ------------------------------------------------------------

create policy "axon_client_members_select"
on public.axon_client_agency_members
for select to authenticated
using (
  user_id = (select auth.uid())
  or public.axon_client_is_member(agency_id)
);

create policy "axon_client_members_insert"
on public.axon_client_agency_members
for insert to authenticated
with check (
  exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = agency_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  )
);

create policy "axon_client_members_update"
on public.axon_client_agency_members
for update to authenticated
using (
  exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = agency_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  )
)
with check (
  exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = agency_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  )
);

create policy "axon_client_members_delete"
on public.axon_client_agency_members
for delete to authenticated
using (
  exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = agency_id
      and m.user_id = (select auth.uid())
      and m.role = 'owner'
  )
);

-- ------------------------------------------------------------
-- 15. POLÍTICAS: CLIENTES
-- ------------------------------------------------------------

create policy "axon_client_clients_select"
on public.axon_client_clients
for select to authenticated
using (
  public.axon_client_is_member(agency_id)
  or user_id = (select auth.uid())
);

create policy "axon_client_clients_insert"
on public.axon_client_clients
for insert to authenticated
with check (
  public.axon_client_is_member(agency_id)
);

create policy "axon_client_clients_update"
on public.axon_client_clients
for update to authenticated
using (public.axon_client_is_member(agency_id))
with check (public.axon_client_is_member(agency_id));

create policy "axon_client_clients_delete"
on public.axon_client_clients
for delete to authenticated
using (
  exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = agency_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  )
);

-- ------------------------------------------------------------
-- 16. POLÍTICAS: CAMPANHAS
-- ------------------------------------------------------------

create policy "axon_client_campaigns_select"
on public.axon_client_campaigns
for select to authenticated
using (
  public.axon_client_is_member(agency_id)
  or public.axon_client_is_client(client_id, agency_id)
);

create policy "axon_client_campaigns_insert"
on public.axon_client_campaigns
for insert to authenticated
with check (public.axon_client_is_member(agency_id));

create policy "axon_client_campaigns_update"
on public.axon_client_campaigns
for update to authenticated
using (public.axon_client_is_member(agency_id))
with check (public.axon_client_is_member(agency_id));

create policy "axon_client_campaigns_delete"
on public.axon_client_campaigns
for delete to authenticated
using (
  exists (
    select 1 from public.axon_client_agency_members m
    where m.agency_id = agency_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  )
);

-- ------------------------------------------------------------
-- 17. POLÍTICAS: ATIVIDADES
-- ------------------------------------------------------------

create policy "axon_client_activities_select"
on public.axon_client_activities
for select to authenticated
using (
  (
    public.axon_client_is_member(agency_id)
  )
  or (
    is_internal = false
    and public.axon_client_is_client(client_id, agency_id)
  )
);

create policy "axon_client_activities_insert"
on public.axon_client_activities
for insert to authenticated
with check (
  public.axon_client_is_member(agency_id)
  and author_user_id = (select auth.uid())
);

-- ------------------------------------------------------------
-- 18. POLÍTICAS: ENTREGAS
-- ------------------------------------------------------------

create policy "axon_client_deliveries_select"
on public.axon_client_deliveries
for select to authenticated
using (
  public.axon_client_is_member(agency_id)
  or public.axon_client_is_client(client_id, agency_id)
);

create policy "axon_client_deliveries_insert"
on public.axon_client_deliveries
for insert to authenticated
with check (public.axon_client_is_member(agency_id));

create policy "axon_client_deliveries_update_staff"
on public.axon_client_deliveries
for update to authenticated
using (public.axon_client_is_member(agency_id))
with check (public.axon_client_is_member(agency_id));

-- Clientes não recebem UPDATE direto. A revisão ocorre pela RPC.

-- ------------------------------------------------------------
-- 19. POLÍTICAS: MENSAGENS
-- ------------------------------------------------------------

create policy "axon_client_messages_select"
on public.axon_client_messages
for select to authenticated
using (
  public.axon_client_is_member(agency_id)
  or public.axon_client_is_client(client_id, agency_id)
);

create policy "axon_client_messages_insert_staff"
on public.axon_client_messages
for insert to authenticated
with check (
  public.axon_client_is_member(agency_id)
  and sender_user_id = (select auth.uid())
);

create policy "axon_client_messages_insert_client"
on public.axon_client_messages
for insert to authenticated
with check (
  public.axon_client_is_client(client_id, agency_id)
  and sender_user_id = (select auth.uid())
);

-- ------------------------------------------------------------
-- 20. PERMISSÕES DAS FUNÇÕES
-- ------------------------------------------------------------

revoke all on function public.axon_client_is_member(uuid) from public;
revoke all on function public.axon_client_has_staff_role(uuid) from public;
revoke all on function public.axon_client_is_client(uuid, uuid) from public;
revoke all on function public.axon_client_create_agency(text) from public;
revoke all on function public.axon_client_review_delivery(uuid, text, text) from public;

grant execute on function public.axon_client_is_member(uuid) to authenticated;
grant execute on function public.axon_client_has_staff_role(uuid) to authenticated;
grant execute on function public.axon_client_is_client(uuid, uuid) to authenticated;
grant execute on function public.axon_client_create_agency(text) to authenticated;
grant execute on function public.axon_client_review_delivery(uuid, text, text) to authenticated;

commit;
