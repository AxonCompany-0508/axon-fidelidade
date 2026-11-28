-- AXON CLIENT — colunas necessárias antes da migration de segurança
-- Execute depois da migration fundacional e antes de 202611260002_axon_client_security.sql
-- É seguro executar novamente: todas as colunas usam IF NOT EXISTS.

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

commit;
