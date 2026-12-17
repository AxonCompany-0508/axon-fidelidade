begin;

create table if not exists public.axon_internal_prospect_import_batches (
  id uuid primary key,
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  file_name text not null check (char_length(trim(file_name)) between 1 and 255),
  file_size_bytes bigint not null check (file_size_bytes between 1 and 5242880),
  storage_path text not null,
  total_rows integer not null default 0 check (total_rows >= 0),
  selected_rows integer not null default 0 check (selected_rows >= 0),
  imported_rows integer not null default 0 check (imported_rows >= 0),
  duplicate_rows integer not null default 0 check (duplicate_rows >= 0),
  rejected_rows integer not null default 0 check (rejected_rows >= 0),
  excluded_rows integer not null default 0 check (excluded_rows >= 0),
  status text not null default 'completed' check (status in ('completed','completed_with_skips')),
  summary jsonb not null default '{}'::jsonb,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint axon_internal_prospect_import_batches_storage_path_check
    check (storage_path like agency_id::text || '/%')
);

create index if not exists axon_internal_prospect_import_batches_agency_created_idx
  on public.axon_internal_prospect_import_batches (agency_id, created_at desc);

alter table public.axon_internal_prospect_leads
  add column if not exists trade_name text,
  add column if not exists address text,
  add column if not exists contact_role text,
  add column if not exists source_urls text[] not null default '{}',
  add column if not exists verification_status text not null default 'needs_review',
  add column if not exists evidence_notes text,
  add column if not exists researched_at timestamptz,
  add column if not exists import_batch_id uuid references public.axon_internal_prospect_import_batches(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'axon_internal_prospect_leads_verification_status_check'
      and conrelid = 'public.axon_internal_prospect_leads'::regclass
  ) then
    alter table public.axon_internal_prospect_leads
      add constraint axon_internal_prospect_leads_verification_status_check
      check (verification_status in ('confirmed','needs_review','not_found'));
  end if;
end $$;

create index if not exists axon_internal_prospect_leads_import_batch_idx
  on public.axon_internal_prospect_leads (agency_id, import_batch_id)
  where import_batch_id is not null;

alter table public.axon_internal_prospect_import_batches enable row level security;
revoke all on public.axon_internal_prospect_import_batches from anon;
grant select, insert on public.axon_internal_prospect_import_batches to authenticated;

drop policy if exists axon_internal_prospect_import_batches_owner_only
  on public.axon_internal_prospect_import_batches;
create policy axon_internal_prospect_import_batches_owner_only
on public.axon_internal_prospect_import_batches
for all to authenticated
using (public.axon_client_is_owner(agency_id))
with check (public.axon_client_is_owner(agency_id));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'axon-prospect-imports',
  'axon-prospect-imports',
  false,
  5242880,
  array['text/csv','text/plain','application/json','application/vnd.ms-excel']
)
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists axon_prospect_imports_owner_insert on storage.objects;
create policy axon_prospect_imports_owner_insert
on storage.objects for insert to authenticated
with check (
  bucket_id = 'axon-prospect-imports'
  and public.axon_client_is_owner((storage.foldername(name))[1]::uuid)
);

drop policy if exists axon_prospect_imports_owner_select on storage.objects;
create policy axon_prospect_imports_owner_select
on storage.objects for select to authenticated
using (
  bucket_id = 'axon-prospect-imports'
  and public.axon_client_is_owner((storage.foldername(name))[1]::uuid)
);

drop policy if exists axon_prospect_imports_owner_delete on storage.objects;
create policy axon_prospect_imports_owner_delete
on storage.objects for delete to authenticated
using (
  bucket_id = 'axon-prospect-imports'
  and public.axon_client_is_owner((storage.foldername(name))[1]::uuid)
);

create or replace function public.axon_internal_prospect_valid_cnpj(p_cnpj text)
returns boolean
language plpgsql
immutable
set search_path = pg_catalog, public
as $function$
declare
  v_cnpj text;
  v_index integer;
  v_sum integer;
  v_remainder integer;
  v_first_digit integer;
  v_second_digit integer;
  v_first_weights integer[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  v_second_weights integer[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
begin
  v_cnpj := upper(regexp_replace(coalesce(p_cnpj,''), '[^A-Za-z0-9]', '', 'g'));
  if v_cnpj = '' then return true; end if;
  if v_cnpj !~ '^[A-Z0-9]{12}[0-9]{2}$' then return false; end if;
  if v_cnpj = repeat(substr(v_cnpj,1,1),14) then return false; end if;

  v_sum := 0;
  for v_index in 1..12 loop
    v_sum := v_sum + (ascii(substr(v_cnpj,v_index,1)) - 48) * v_first_weights[v_index];
  end loop;
  v_remainder := v_sum % 11;
  v_first_digit := case when v_remainder < 2 then 0 else 11 - v_remainder end;

  v_sum := 0;
  for v_index in 1..13 loop
    v_sum := v_sum + (ascii(substr(v_cnpj,v_index,1)) - 48) * v_second_weights[v_index];
  end loop;
  v_remainder := v_sum % 11;
  v_second_digit := case when v_remainder < 2 then 0 else 11 - v_remainder end;

  return substr(v_cnpj,13,1) = v_first_digit::text
     and substr(v_cnpj,14,1) = v_second_digit::text;
end;
$function$;

revoke all on function public.axon_internal_prospect_valid_cnpj(text) from public, anon, authenticated;
grant execute on function public.axon_internal_prospect_valid_cnpj(text) to authenticated;

create or replace function public.axon_internal_prospect_import_batch(
  p_batch_id uuid,
  p_agency_id uuid,
  p_file_name text,
  p_file_size_bytes bigint,
  p_storage_path text,
  p_total_rows integer,
  p_selected_rows integer,
  p_duplicate_rows integer,
  p_rejected_rows integer,
  p_excluded_rows integer,
  p_rows jsonb
)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $function$
declare
  v_item jsonb;
  v_name text;
  v_cnpj text;
  v_phone text;
  v_whatsapp text;
  v_phone_digits text;
  v_domain text;
  v_name_key text;
  v_city_key text;
  v_lead_id uuid;
  v_inserted integer := 0;
  v_duplicates integer := 0;
  v_rejected integer := 0;
  v_ids uuid[] := array[]::uuid[];
  v_urls text[];
  v_notes text;
  v_capital text;
  v_opened text;
  v_researched text;
begin
  if auth.uid() is null then
    raise exception 'Sessão inválida. Entre novamente.';
  end if;
  if not public.axon_client_is_owner(p_agency_id) then
    raise exception 'A importação está disponível somente para a conta proprietária da Axon.';
  end if;
  if p_batch_id is null or p_file_name is null or char_length(trim(p_file_name)) not between 1 and 255 then
    raise exception 'Arquivo de importação inválido.';
  end if;
  if p_file_size_bytes is null or p_file_size_bytes < 1 or p_file_size_bytes > 5242880 then
    raise exception 'O arquivo deve possuir no máximo 5 MB.';
  end if;
  if p_storage_path is null or p_storage_path not like p_agency_id::text || '/' || p_batch_id::text || '/%' then
    raise exception 'Caminho do arquivo inválido.';
  end if;
  if p_total_rows < 0 or p_total_rows > 200 or p_selected_rows < 0 or p_selected_rows > 200 then
    raise exception 'Cada arquivo pode conter até 200 empresas.';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) <> p_selected_rows then
    raise exception 'A seleção do arquivo não confere com os registros enviados.';
  end if;

  -- Serializa importações da mesma agência para evitar duplicidade em execuções concorrentes.
  perform pg_advisory_xact_lock(hashtextextended(p_agency_id::text, 0));

  insert into public.axon_internal_prospect_import_batches (
    id, agency_id, file_name, file_size_bytes, storage_path, total_rows,
    selected_rows, duplicate_rows, rejected_rows, excluded_rows, status, created_by
  ) values (
    p_batch_id, p_agency_id, left(trim(p_file_name),255), p_file_size_bytes,
    p_storage_path, p_total_rows, p_selected_rows,
    greatest(coalesce(p_duplicate_rows,0),0),
    greatest(coalesce(p_rejected_rows,0),0),
    greatest(coalesce(p_excluded_rows,0),0),
    'completed', auth.uid()
  );

  for v_item in select value from jsonb_array_elements(p_rows)
  loop
    v_name := left(trim(coalesce(v_item->>'company_name','')),180);
    if v_name = '' then
      v_rejected := v_rejected + 1;
      continue;
    end if;

    v_cnpj := upper(regexp_replace(coalesce(v_item->>'cnpj',''), '[^A-Za-z0-9]', '', 'g'));
    if v_cnpj = '' then v_cnpj := null; end if;
    if v_cnpj is not null and not public.axon_internal_prospect_valid_cnpj(v_cnpj) then
      v_rejected := v_rejected + 1;
      continue;
    end if;

    v_phone := left(trim(coalesce(v_item->>'phone','')),80);
    v_whatsapp := left(trim(coalesce(v_item->>'whatsapp','')),80);
    v_phone_digits := regexp_replace(coalesce(nullif(v_whatsapp,''),v_phone,''), '[^0-9]', '', 'g');
    v_domain := lower(regexp_replace(regexp_replace(trim(coalesce(v_item->>'website','')), '^https?://', '', 'i'), '^www\\.', ''));
    v_domain := regexp_replace(v_domain, '[/#?].*$', '');
    v_name_key := lower(regexp_replace(v_name, '[^[:alnum:]]', '', 'g'));
    v_city_key := lower(regexp_replace(trim(coalesce(v_item->>'city','')), '[^[:alnum:]]', '', 'g'));

    if exists (
      select 1
      from public.axon_internal_prospect_leads l
      where l.agency_id = p_agency_id
        and (
          (v_cnpj is not null and upper(regexp_replace(coalesce(l.cnpj,''),'[^A-Za-z0-9]','','g')) = v_cnpj)
          or (v_phone_digits <> '' and (
            regexp_replace(coalesce(l.phone,''),'[^0-9]','','g') = v_phone_digits
            or regexp_replace(coalesce(l.whatsapp,''),'[^0-9]','','g') = v_phone_digits
          ))
          or (v_domain <> '' and lower(regexp_replace(regexp_replace(trim(coalesce(l.website,'')), '^https?://', '', 'i'), '^www\\.', '')) = v_domain)
          or (v_name_key <> '' and v_city_key <> ''
            and lower(regexp_replace(coalesce(l.company_name,''), '[^[:alnum:]]', '', 'g')) = v_name_key
            and lower(regexp_replace(trim(coalesce(l.city,'')), '[^[:alnum:]]', '', 'g')) = v_city_key)
        )
    ) then
      v_duplicates := v_duplicates + 1;
      continue;
    end if;

    v_urls := array(
      select trim(u)
      from unnest(regexp_split_to_array(coalesce(v_item->>'source_urls',''), '[|\\n]+')) as u
      where trim(u) <> ''
      limit 12
    );
    v_notes := concat_ws(E'\n\n',
      nullif(left(trim(coalesce(v_item->>'prospecting_notes','')),1500),''),
      nullif(left(trim(coalesce(v_item->>'recommended_first_touch','')),1000),'')
    );
    v_capital := regexp_replace(coalesce(v_item->>'capital_social',''), '[^0-9.,-]', '', 'g');
    if position(',' in v_capital) > 0 then
      v_capital := replace(replace(v_capital,'.',''),',','.');
    end if;
    v_opened := trim(coalesce(v_item->>'opened_at',''));
    v_researched := trim(coalesce(v_item->>'researched_at',''));

    insert into public.axon_internal_prospect_leads (
      agency_id, created_by, company_name, trade_name, legal_name, contact_name,
      contact_role, phone, whatsapp, email, website, instagram, address, city, state,
      segment, source, status, temperature, notes, cnpj, registration_status,
      legal_nature, company_size, main_cnae, main_cnae_description, capital_social,
      opened_at, registry_source, registry_checked_at, source_urls, verification_status,
      evidence_notes, researched_at, import_batch_id
    ) values (
      p_agency_id, auth.uid(), v_name,
      nullif(left(trim(coalesce(v_item->>'trade_name','')),180),''),
      nullif(left(trim(coalesce(v_item->>'legal_name','')),240),''),
      nullif(left(trim(coalesce(v_item->>'contact_name','')),180),''),
      nullif(left(trim(coalesce(v_item->>'contact_role','')),120),''),
      nullif(v_phone,''), nullif(v_whatsapp,''),
      nullif(left(trim(coalesce(v_item->>'email','')),180),''),
      nullif(left(trim(coalesce(v_item->>'website','')),500),''),
      nullif(left(trim(coalesce(v_item->>'instagram','')),180),''),
      nullif(left(trim(coalesce(v_item->>'address','')),300),''),
      nullif(left(trim(coalesce(v_item->>'city','')),120),''),
      nullif(left(upper(trim(coalesce(v_item->>'state',''))),2),''),
      nullif(left(trim(coalesce(v_item->>'segment','')),120),''),
      'agent_import', 'new', 'warm', nullif(v_notes,''),
      v_cnpj,
      nullif(left(trim(coalesce(v_item->>'registration_status','')),80),''),
      nullif(left(trim(coalesce(v_item->>'legal_nature','')),180),''),
      nullif(left(trim(coalesce(v_item->>'company_size','')),80),''),
      nullif(left(trim(coalesce(v_item->>'main_cnae','')),30),''),
      nullif(left(trim(coalesce(v_item->>'main_cnae_description','')),240),''),
      case when v_capital ~ '^-?[0-9]+([.][0-9]{1,2})?$' then v_capital::numeric else null end,
      case when v_opened ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then v_opened::date else null end,
      nullif(left(trim(coalesce(v_item->>'registry_source','')),120),''),
      case when coalesce(v_item->>'registry_checked_at','') <> '' then (v_item->>'registry_checked_at')::timestamptz else null end,
      v_urls,
      case when v_item->>'verification_status' in ('confirmed','needs_review','not_found') then v_item->>'verification_status' else 'needs_review' end,
      nullif(left(trim(coalesce(v_item->>'evidence_notes','')),2000),''),
      case when v_researched <> '' then v_researched::timestamptz else now() end,
      p_batch_id
    )
    returning id into v_lead_id;

    v_inserted := v_inserted + 1;
    v_ids := array_append(v_ids,v_lead_id);
  end loop;

  update public.axon_internal_prospect_import_batches
  set imported_rows = v_inserted,
      duplicate_rows = duplicate_rows + v_duplicates,
      rejected_rows = rejected_rows + v_rejected,
      status = case when (duplicate_rows + v_duplicates + rejected_rows + v_rejected + excluded_rows) > 0
        then 'completed_with_skips' else 'completed' end,
      summary = jsonb_build_object(
        'lead_ids',to_jsonb(v_ids),
        'database_duplicates',v_duplicates,
        'database_rejections',v_rejected
      )
  where id = p_batch_id and agency_id = p_agency_id;

  return jsonb_build_object(
    'batch_id',p_batch_id,
    'imported_count',v_inserted,
    'duplicate_count',p_duplicate_rows + v_duplicates,
    'rejected_count',p_rejected_rows + v_rejected,
    'excluded_count',p_excluded_rows,
    'lead_ids',to_jsonb(v_ids)
  );
end;
$function$;

revoke all on function public.axon_internal_prospect_import_batch(uuid,uuid,text,bigint,text,integer,integer,integer,integer,integer,jsonb) from public, anon;
grant execute on function public.axon_internal_prospect_import_batch(uuid,uuid,text,bigint,text,integer,integer,integer,integer,integer,jsonb) to authenticated;

comment on table public.axon_internal_prospect_import_batches is
  'Histórico auditável de importações de prospecção da Axon, com arquivo original em Storage privado.';
comment on column public.axon_internal_prospect_leads.source_urls is
  'URLs públicas que sustentam os dados importados do agente de prospecção.';
comment on column public.axon_internal_prospect_leads.verification_status is
  'Nível de verificação informado no arquivo: confirmed, needs_review ou not_found.';

commit;
