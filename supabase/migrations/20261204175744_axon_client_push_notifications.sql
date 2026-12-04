create table public.axon_client_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  client_id uuid not null,
  notification_type text not null
    check (notification_type in ('message_received', 'delivery_submitted', 'delivery_reviewed', 'report_published')),
  title text not null check (char_length(title) between 1 and 160),
  body text not null check (char_length(body) between 1 and 360),
  target_url text not null default '/axon-client'
    check (left(target_url, 12) = '/axon-client'),
  event_key text not null unique,
  related_record_id uuid not null,
  read_at timestamptz null,
  created_at timestamptz not null default now(),
  constraint axon_client_notifications_client_agency_fk
    foreign key (client_id, agency_id)
    references public.axon_client_clients(id, agency_id) on delete cascade
);

create index axon_client_notifications_user_created_idx
  on public.axon_client_notifications(user_id, created_at desc);
create index axon_client_notifications_user_unread_idx
  on public.axon_client_notifications(user_id, created_at desc)
  where read_at is null;

create table public.axon_client_notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  messages_enabled boolean not null default true,
  deliveries_enabled boolean not null default true,
  reports_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.axon_client_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  key_p256dh text not null,
  key_auth text not null,
  device_label text not null default 'Dispositivo',
  user_agent text null,
  is_active boolean not null default true,
  last_success_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index axon_client_push_subscriptions_user_active_idx
  on public.axon_client_push_subscriptions(user_id, is_active)
  where is_active;

alter table public.axon_client_notifications enable row level security;
alter table public.axon_client_notification_preferences enable row level security;
alter table public.axon_client_push_subscriptions enable row level security;

revoke all on table public.axon_client_notifications from public, anon;
revoke all on table public.axon_client_notification_preferences from public, anon;
revoke all on table public.axon_client_push_subscriptions from public, anon, authenticated;

grant select on table public.axon_client_notifications to authenticated;
grant update (read_at) on table public.axon_client_notifications to authenticated;
grant all on table public.axon_client_notifications to service_role;

grant select on table public.axon_client_notification_preferences to authenticated;
grant insert (user_id, messages_enabled, deliveries_enabled, reports_enabled, updated_at)
  on table public.axon_client_notification_preferences to authenticated;
grant update (messages_enabled, deliveries_enabled, reports_enabled, updated_at)
  on table public.axon_client_notification_preferences to authenticated;
grant all on table public.axon_client_notification_preferences to service_role;
grant all on table public.axon_client_push_subscriptions to service_role;

create policy axon_client_notifications_select_own
  on public.axon_client_notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy axon_client_notifications_mark_own_read
  on public.axon_client_notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy axon_client_notification_preferences_select_own
  on public.axon_client_notification_preferences
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy axon_client_notification_preferences_insert_own
  on public.axon_client_notification_preferences
  for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy axon_client_notification_preferences_update_own
  on public.axon_client_notification_preferences
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.axon_client_get_push_vapid_config()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_config jsonb;
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Acesso negado';
  end if;

  select pg_catalog.jsonb_object_agg(s.name, s.decrypted_secret)
    into v_config
  from vault.decrypted_secrets as s
  where s.name in (
    'axon_client_vapid_public_key',
    'axon_client_vapid_private_key',
    'axon_client_vapid_subject'
  );

  if v_config is null
     or not (v_config ? 'axon_client_vapid_public_key')
     or not (v_config ? 'axon_client_vapid_private_key')
     or not (v_config ? 'axon_client_vapid_subject') then
    raise exception 'Configuração VAPID não encontrada no Vault';
  end if;

  return v_config;
end;
$function$;

revoke all on function public.axon_client_get_push_vapid_config() from public, anon, authenticated;
grant execute on function public.axon_client_get_push_vapid_config() to service_role;
