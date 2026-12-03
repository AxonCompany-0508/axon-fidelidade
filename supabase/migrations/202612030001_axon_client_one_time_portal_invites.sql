-- AXON CLIENT — convites individuais de uso único, sem confirmação de e-mail global.
begin;

create table if not exists public.axon_client_portal_invites (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.axon_client_clients(id) on delete cascade,
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  email text not null,
  token_hash text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);

create index if not exists axon_client_portal_invites_client_idx
  on public.axon_client_portal_invites (client_id, created_at desc);

alter table public.axon_client_portal_invites enable row level security;
revoke all on public.axon_client_portal_invites from anon, authenticated;
grant all on public.axon_client_portal_invites to service_role;

create or replace function public.axon_client_consume_portal_invite(
  p_token_hash text,
  p_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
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

  update public.axon_client_clients
  set user_id = p_user_id,
      status = 'active',
      updated_at = now()
  where id = v_invite.client_id;

  update public.axon_client_portal_invites
  set used_at = now()
  where id = v_invite.id;

  return v_invite.client_id;
end;
$$;

revoke all on function public.axon_client_consume_portal_invite(text, uuid) from public, anon, authenticated;
grant execute on function public.axon_client_consume_portal_invite(text, uuid) to service_role;

-- O vínculo não pode mais ser reivindicado apenas por conhecer o e-mail.
-- A associação é feita exclusivamente após a validação do token individual.
create or replace function public.axon_client_claim_my_invitation()
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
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
  from public.axon_client_clients c
  where lower(trim(c.email)) = v_email
    and c.user_id = auth.uid()
  order by c.created_at desc
  limit 1;

  return v_client_id;
end;
$$;

revoke all on function public.axon_client_claim_my_invitation() from public, anon;
grant execute on function public.axon_client_claim_my_invitation() to authenticated;

commit;