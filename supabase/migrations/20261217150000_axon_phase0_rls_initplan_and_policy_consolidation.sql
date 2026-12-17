begin;

-- Evaluate the authenticated identity once per statement instead of once per row.
-- Keep SECURITY DEFINER, the empty search_path, and the existing membership rules.
create or replace function public.axon_client_is_member(p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.axon_client_agency_members m
    where m.agency_id = p_agency_id
      and m.user_id = (select auth.uid())
  );
$function$;

create or replace function public.axon_client_is_admin(p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.axon_client_agency_members m
    where m.agency_id = p_agency_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner', 'admin')
  );
$function$;

create or replace function public.axon_client_is_owner(p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.axon_client_agency_members m
    where m.agency_id = p_agency_id
      and m.user_id = (select auth.uid())
      and m.role = 'owner'
  );
$function$;

create or replace function public.axon_client_is_client(p_client_id uuid, p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.axon_client_client_memberships m
    join public.axon_client_clients c on c.id = m.client_id
    where m.client_id = p_client_id
      and m.user_id = (select auth.uid())
      and c.agency_id = p_agency_id
  );
$function$;

create or replace function public.axon_client_can_access_agency(p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    public.axon_client_is_member(p_agency_id)
    or exists (
      select 1
      from public.axon_client_client_memberships m
      join public.axon_client_clients c on c.id = m.client_id
      where c.agency_id = p_agency_id
        and m.user_id = (select auth.uid())
    );
$function$;

create or replace function public.axon_client_can_access_client(p_client_id uuid, p_agency_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    public.axon_client_is_member(p_agency_id)
    or public.axon_client_is_client(p_client_id, p_agency_id);
$function$;

-- Preserve the same OR authorization semantics while using one SELECT policy.
drop policy if exists axc_clients_select on public.axon_client_clients;
drop policy if exists axc_clients_select_own on public.axon_client_clients;
create policy axc_clients_select
  on public.axon_client_clients
  for select
  to authenticated
  using (
    public.axon_client_is_member(agency_id)
    or public.axon_client_is_client(id, agency_id)
  );

-- Preserve the same OR authorization semantics while using one INSERT policy.
drop policy if exists axc_messages_insert_client on public.axon_client_messages;
drop policy if exists axc_messages_insert_staff on public.axon_client_messages;
create policy axc_messages_insert
  on public.axon_client_messages
  for insert
  to authenticated
  with check (
    (
      public.axon_client_is_client(client_id, agency_id)
      and sender_user_id = (select auth.uid())
      and sender_type = 'client'
      and is_internal = false
    )
    or
    (
      public.axon_client_is_member(agency_id)
      and sender_user_id = (select auth.uid())
      and sender_type = 'staff'
    )
  );

-- Optimize legacy profile policies without changing the peer-visibility rule.
alter policy perfis_ver on public.perfis
  using (
    id = (select auth.uid())
    or id in (select meus_colegas() as meus_colegas)
  );

alter policy perfis_criar on public.perfis
  with check (id = (select auth.uid()));

alter policy perfis_editar on public.perfis
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

commit;
