-- AXON CLIENT — convites de clientes e identidade do portal
-- Aplicar no SQL Editor do projeto Supabase após as migrations fundacionais
-- e de segurança do Axon Client.

begin;

alter table public.axon_client_clients
  add column if not exists company_logo_url text,
  add column if not exists created_by uuid references auth.users(id) on delete set null;

alter table public.axon_client_campaigns
  add column if not exists created_by uuid references auth.users(id) on delete set null;

alter table public.axon_client_deliveries
  add column if not exists submitted_by uuid references auth.users(id) on delete set null;

alter table public.axon_client_messages
  add column if not exists sender_type text not null default 'staff',
  add column if not exists is_internal boolean not null default false;

alter table public.axon_client_messages
  drop constraint if exists axon_client_messages_sender_type_check;

alter table public.axon_client_messages
  add constraint axon_client_messages_sender_type_check
  check (sender_type in ('staff', 'client'));

-- A conta só pode ser associada a um cadastro preexistente da agência
-- quando o e-mail autenticado estiver confirmado e corresponder ao convite.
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
    raise exception 'Confirme seu e-mail antes de aceitar o convite.';
  end if;

  select c.id
    into v_client_id
  from public.axon_client_clients c
  where lower(trim(c.email)) = v_email
    and c.user_id = auth.uid()
  order by c.created_at desc
  limit 1;

  if v_client_id is not null then
    return v_client_id;
  end if;

  update public.axon_client_clients c
  set user_id = auth.uid(),
      status = 'active',
      updated_at = now()
  where c.id = (
    select invited.id
    from public.axon_client_clients invited
    where lower(trim(invited.email)) = v_email
      and invited.user_id is null
      and invited.status in ('active', 'onboarding')
    order by invited.created_at desc
    limit 1
    for update
  )
  returning c.id into v_client_id;

  return v_client_id;
end;
$$;

revoke all on function public.axon_client_claim_my_invitation() from public;
grant execute on function public.axon_client_claim_my_invitation() to authenticated;

commit;
