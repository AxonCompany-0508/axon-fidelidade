
create table if not exists public.axon_client_client_memberships (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.axon_client_clients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  access_level text not null default 'client'
    check (access_level in ('client', 'manager')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  constraint axon_client_client_memberships_client_user_key unique (client_id, user_id)
);

create index if not exists axon_client_client_memberships_user_idx
  on public.axon_client_client_memberships(user_id);
create index if not exists axon_client_client_memberships_client_idx
  on public.axon_client_client_memberships(client_id);

alter table public.axon_client_client_memberships enable row level security;

grant select, insert, update, delete
  on public.axon_client_client_memberships to authenticated;

drop policy if exists axon_client_memberships_select on public.axon_client_client_memberships;
create policy axon_client_memberships_select
  on public.axon_client_client_memberships
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1
      from public.axon_client_clients c
      where c.id = client_id
        and public.axon_client_is_admin(c.agency_id)
    )
  );

drop policy if exists axon_client_memberships_insert on public.axon_client_client_memberships;
create policy axon_client_memberships_insert
  on public.axon_client_client_memberships
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.axon_client_clients c
      where c.id = client_id
        and public.axon_client_is_admin(c.agency_id)
    )
  );

drop policy if exists axon_client_memberships_update on public.axon_client_client_memberships;
create policy axon_client_memberships_update
  on public.axon_client_client_memberships
  for update to authenticated
  using (
    exists (
      select 1
      from public.axon_client_clients c
      where c.id = client_id
        and public.axon_client_is_admin(c.agency_id)
    )
  )
  with check (
    exists (
      select 1
      from public.axon_client_clients c
      where c.id = client_id
        and public.axon_client_is_admin(c.agency_id)
    )
  );

drop policy if exists axon_client_memberships_delete on public.axon_client_client_memberships;
create policy axon_client_memberships_delete
  on public.axon_client_client_memberships
  for delete to authenticated
  using (
    exists (
      select 1
      from public.axon_client_clients c
      where c.id = client_id
        and public.axon_client_is_admin(c.agency_id)
    )
  );

insert into public.axon_client_client_memberships (client_id, user_id, access_level)
select c.id, c.user_id, 'client'
from public.axon_client_clients c
where c.user_id is not null
on conflict (client_id, user_id) do nothing;

create or replace function public.axon_client_is_client(p_client_id uuid, p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1
    from public.axon_client_client_memberships m
    join public.axon_client_clients c on c.id = m.client_id
    where m.client_id = p_client_id
      and m.user_id = auth.uid()
      and c.agency_id = p_agency_id
  );
$function$;

create or replace function public.axon_client_can_access_agency(p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select
    public.axon_client_is_member(p_agency_id)
    or exists (
      select 1
      from public.axon_client_client_memberships m
      join public.axon_client_clients c on c.id = m.client_id
      where c.agency_id = p_agency_id
        and m.user_id = auth.uid()
    );
$function$;

drop policy if exists axc_clients_select_own on public.axon_client_clients;
create policy axc_clients_select_own
  on public.axon_client_clients
  for select to authenticated
  using (public.axon_client_is_client(id, agency_id));

create or replace function public.axon_client_consume_portal_invite(p_token_hash text, p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path to 'public', 'auth', 'pg_temp'
as $function$
declare
  v_invite record;
  v_user_email text;
begin
  if p_user_id is null or coalesce(trim(p_token_hash), '') = '' then
    raise exception 'Convite inválido.';
  end if;

  select
    i.id,
    i.client_id,
    lower(trim(i.email)) as invite_email,
    i.expires_at,
    i.used_at,
    lower(trim(c.email)) as client_email,
    c.user_id as linked_user_id
  into v_invite
  from public.axon_client_portal_invites i
  join public.axon_client_clients c
    on c.id = i.client_id
   and c.agency_id = i.agency_id
  where i.token_hash = p_token_hash
  for update of i, c;

  if not found
     or v_invite.used_at is not null
     or v_invite.expires_at <= now() then
    raise exception 'Este convite expirou ou já foi utilizado.';
  end if;

  select lower(trim(u.email))
    into v_user_email
  from auth.users u
  where u.id = p_user_id
    and u.email_confirmed_at is not null;

  if v_user_email is null
     or v_user_email <> v_invite.invite_email
     or v_user_email <> v_invite.client_email then
    raise exception 'O usuário não corresponde ao e-mail deste convite.';
  end if;

  if v_invite.linked_user_id is not null
     and v_invite.linked_user_id <> p_user_id then
    raise exception 'Este cliente já possui outro acesso vinculado.';
  end if;

  insert into public.axon_client_client_memberships (client_id, user_id, access_level)
  values (v_invite.client_id, p_user_id, 'client')
  on conflict (client_id, user_id) do nothing;

  update public.axon_client_clients
  set user_id = coalesce(user_id, p_user_id),
      status = 'active',
      updated_at = now()
  where id = v_invite.client_id;

  update public.axon_client_portal_invites
  set used_at = now()
  where id = v_invite.id;

  return v_invite.client_id;
end;
$function$;

revoke all on function public.axon_client_consume_portal_invite(text, uuid) from public, anon, authenticated;
grant execute on function public.axon_client_consume_portal_invite(text, uuid) to service_role;

create or replace function public.axon_client_claim_my_invitation()
returns uuid
language plpgsql
security definer
set search_path to 'public', 'auth', 'pg_temp'
as $function$
declare
  v_email text;
  v_client_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Autenticação necessária.';
  end if;

  select lower(trim(u.email))
    into v_email
  from auth.users u
  where u.id = auth.uid()
    and u.email_confirmed_at is not null;

  if v_email is null then
    raise exception 'A conta precisa ter um e-mail verificado.';
  end if;

  select c.id
    into v_client_id
  from public.axon_client_client_memberships m
  join public.axon_client_clients c on c.id = m.client_id
  where m.user_id = auth.uid()
    and lower(trim(c.email)) = v_email
  order by c.created_at desc
  limit 1;

  if v_client_id is null then
    select c.id
      into v_client_id
    from public.axon_client_clients c
    where lower(trim(c.email)) = v_email
      and c.user_id = auth.uid()
    order by c.created_at desc
    limit 1;
  end if;

  return v_client_id;
end;
$function$;
