-- AXON Central Comercial: CNPJ, razão social e quadro societário.
-- Aditiva: não remove nem reclassifica leads, atividades ou follow-ups existentes.
begin;

alter table public.axon_internal_prospect_leads
  add column if not exists cnpj text,
  add column if not exists legal_name text,
  add column if not exists registration_status text,
  add column if not exists legal_nature text,
  add column if not exists company_size text,
  add column if not exists main_cnae text,
  add column if not exists main_cnae_description text,
  add column if not exists capital_social numeric,
  add column if not exists opened_at date,
  add column if not exists registry_source text,
  add column if not exists registry_checked_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'axon_internal_prospect_leads_cnpj_format_check'
      and conrelid = 'public.axon_internal_prospect_leads'::regclass
  ) then
    alter table public.axon_internal_prospect_leads
      add constraint axon_internal_prospect_leads_cnpj_format_check
      check (cnpj is null or upper(cnpj) ~ '^[A-Z0-9]{12}[0-9]{2}$');
  end if;
end $$;

create index if not exists axon_internal_prospect_leads_cnpj_idx
  on public.axon_internal_prospect_leads (agency_id, cnpj) where cnpj is not null;
create unique index if not exists axon_internal_prospect_leads_id_agency_unique
  on public.axon_internal_prospect_leads (id, agency_id);

create table if not exists public.axon_internal_prospect_company_contacts (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  lead_id uuid not null,
  full_name text not null check (char_length(trim(full_name)) between 1 and 180),
  qualification text,
  member_type text,
  entry_date date,
  is_primary boolean not null default false,
  source text not null default 'open_cnpj',
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint axon_internal_prospect_company_contacts_lead_fk
    foreign key (lead_id, agency_id)
    references public.axon_internal_prospect_leads(id, agency_id)
    on delete cascade
);

create index if not exists axon_internal_prospect_company_contacts_lead_idx
  on public.axon_internal_prospect_company_contacts (agency_id, lead_id, created_at);
create unique index if not exists axon_internal_prospect_company_contacts_unique_idx
  on public.axon_internal_prospect_company_contacts
    (agency_id, lead_id, lower(full_name), coalesce(qualification, ''));

alter table public.axon_internal_prospect_company_contacts enable row level security;
revoke all on public.axon_internal_prospect_company_contacts from anon;
grant select, insert, update, delete on public.axon_internal_prospect_company_contacts to authenticated;

drop policy if exists axon_internal_prospect_company_contacts_owner_only
  on public.axon_internal_prospect_company_contacts;
create policy axon_internal_prospect_company_contacts_owner_only
on public.axon_internal_prospect_company_contacts for all to authenticated
using (public.axon_client_is_owner(axon_internal_prospect_company_contacts.agency_id))
with check (
  public.axon_client_is_owner(axon_internal_prospect_company_contacts.agency_id)
  and exists (
    select 1 from public.axon_internal_prospect_leads l
    where l.id = axon_internal_prospect_company_contacts.lead_id
      and l.agency_id = axon_internal_prospect_company_contacts.agency_id
  )
);

create or replace function public.axon_internal_prospect_import_companies(
  p_agency_id uuid,
  p_companies jsonb
)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $function$
declare
  v_item jsonb;
  v_contact jsonb;
  v_lead_id uuid;
  v_inserted integer := 0;
  v_ignored integer := 0;
  v_ids uuid[] := array[]::uuid[];
  v_name text;
  v_cnpj text;
  v_capital text;
  v_opened text;
  v_index integer;
  v_sum integer;
  v_remainder integer;
  v_first_digit integer;
  v_second_digit integer;
  v_first_weights integer[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  v_second_weights integer[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
begin
  if auth.uid() is null then raise exception 'Sessão inválida. Entre novamente.'; end if;
  if not public.axon_client_is_owner(p_agency_id) then
    raise exception 'A importação está disponível somente para a conta proprietária da Axon.';
  end if;
  if jsonb_typeof(p_companies) <> 'array' or jsonb_array_length(p_companies) > 50 then
    raise exception 'Selecione no máximo 50 empresas por importação.';
  end if;

  for v_item in select value from jsonb_array_elements(p_companies)
  loop
    v_name := left(trim(coalesce(v_item->>'company_name', '')), 180);
    if v_name = '' then raise exception 'Uma das empresas selecionadas está sem nome.'; end if;

    v_cnpj := upper(regexp_replace(coalesce(v_item->>'cnpj', ''), '[^A-Za-z0-9]', '', 'g'));
    if v_cnpj = '' then
      v_cnpj := null;
    elsif v_cnpj !~ '^[A-Z0-9]{12}[0-9]{2}$' then
      raise exception 'Um dos CNPJs possui formato inválido.';
    else
      v_sum := 0;
      for v_index in 1..12 loop
        v_sum := v_sum + (ascii(substr(v_cnpj, v_index, 1)) - 48) * v_first_weights[v_index];
      end loop;
      v_remainder := v_sum % 11;
      v_first_digit := case when v_remainder < 2 then 0 else 11 - v_remainder end;
      v_sum := 0;
      for v_index in 1..13 loop
        v_sum := v_sum + (ascii(substr(v_cnpj, v_index, 1)) - 48) * v_second_weights[v_index];
      end loop;
      v_remainder := v_sum % 11;
      v_second_digit := case when v_remainder < 2 then 0 else 11 - v_remainder end;
      if substr(v_cnpj, 13, 1) <> v_first_digit::text or substr(v_cnpj, 14, 1) <> v_second_digit::text then
        raise exception 'Um dos CNPJs possui dígitos verificadores inválidos.';
      end if;
    end if;

    v_capital := coalesce(v_item->>'capital_social', '');
    v_opened := coalesce(v_item->>'opened_at', '');

    insert into public.axon_internal_prospect_leads (
      agency_id, created_by, company_name, contact_name, phone, whatsapp, email,
      website, instagram, city, state, segment, source, source_place_id,
      google_maps_url, status, temperature, notes, cnpj, legal_name,
      registration_status, legal_nature, company_size, main_cnae,
      main_cnae_description, capital_social, opened_at, registry_source,
      registry_checked_at
    ) values (
      p_agency_id, auth.uid(), v_name,
      nullif(left(trim(coalesce(v_item->>'contact_name', '')), 180), ''),
      nullif(left(trim(coalesce(v_item->>'phone', '')), 80), ''),
      nullif(left(trim(coalesce(v_item->>'whatsapp', '')), 80), ''),
      nullif(left(trim(coalesce(v_item->>'email', '')), 180), ''),
      nullif(left(trim(coalesce(v_item->>'website', '')), 500), ''),
      nullif(left(trim(coalesce(v_item->>'instagram', '')), 180), ''),
      nullif(left(trim(coalesce(v_item->>'city', '')), 120), ''),
      nullif(left(upper(trim(coalesce(v_item->>'state', ''))), 2), ''),
      nullif(left(trim(coalesce(v_item->>'segment', '')), 120), ''),
      'openstreetmap',
      nullif(left(trim(coalesce(v_item->>'source_place_id', '')), 160), ''),
      nullif(left(trim(coalesce(v_item->>'google_maps_url', '')), 1000), ''),
      'new', 'warm',
      nullif(left(trim(coalesce(v_item->>'notes', '')), 1500), ''),
      v_cnpj,
      nullif(left(trim(coalesce(v_item->>'legal_name', '')), 240), ''),
      nullif(left(trim(coalesce(v_item->>'registration_status', '')), 80), ''),
      nullif(left(trim(coalesce(v_item->>'legal_nature', '')), 180), ''),
      nullif(left(trim(coalesce(v_item->>'company_size', '')), 80), ''),
      nullif(left(trim(coalesce(v_item->>'main_cnae', '')), 30), ''),
      nullif(left(trim(coalesce(v_item->>'main_cnae_description', '')), 240), ''),
      case when v_capital ~ '^[0-9]+([.][0-9]{1,2})?$' then v_capital::numeric else null end,
      case when v_opened ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then v_opened::date else null end,
      nullif(left(trim(coalesce(v_item->>'registry_source', '')), 60), ''),
      case when coalesce(v_item->>'registry_checked_at', '') <> '' then (v_item->>'registry_checked_at')::timestamptz else null end
    )
    on conflict (agency_id, source_place_id) where source_place_id is not null do nothing
    returning id into v_lead_id;

    if v_lead_id is null then
      v_ignored := v_ignored + 1;
      continue;
    end if;

    if jsonb_typeof(v_item->'contacts') = 'array' then
      for v_contact in select value from jsonb_array_elements(v_item->'contacts')
      loop
        if trim(coalesce(v_contact->>'full_name', '')) <> '' then
          insert into public.axon_internal_prospect_company_contacts (
            agency_id, lead_id, full_name, qualification, member_type,
            entry_date, is_primary, source, created_by
          ) values (
            p_agency_id, v_lead_id,
            left(trim(v_contact->>'full_name'), 180),
            nullif(left(trim(coalesce(v_contact->>'qualification', '')), 180), ''),
            nullif(left(trim(coalesce(v_contact->>'member_type', '')), 80), ''),
            case when coalesce(v_contact->>'entry_date', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then (v_contact->>'entry_date')::date else null end,
            coalesce((v_contact->>'is_primary')::boolean, false),
            coalesce(nullif(left(trim(coalesce(v_contact->>'source', '')), 60), ''), 'open_cnpj'),
            auth.uid()
          )
          on conflict do nothing;
        end if;
      end loop;
    end if;

    v_inserted := v_inserted + 1;
    v_ids := array_append(v_ids, v_lead_id);
  end loop;

  return jsonb_build_object('inserted_count', v_inserted, 'ignored_count', v_ignored, 'lead_ids', to_jsonb(v_ids));
end;
$function$;
revoke all on function public.axon_internal_prospect_import_companies(uuid, jsonb) from public, anon;
grant execute on function public.axon_internal_prospect_import_companies(uuid, jsonb) to authenticated;
commit;
