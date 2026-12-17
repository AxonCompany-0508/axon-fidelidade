begin;

create or replace function public.axon_internal_prospect_parse_timestamp(p_value text)
returns timestamptz
language plpgsql
immutable
set search_path = pg_catalog
as $function$
declare
  v_value text := btrim(coalesce(p_value, ''));
begin
  if v_value = '' then
    return null;
  end if;

  -- A month-only value represents the first instant of that month in UTC.
  if v_value ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    return (v_value || '-01T00:00:00.000Z')::timestamptz;
  end if;

  -- Date-only values are normalized to midnight UTC before casting.
  if v_value ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    return (v_value || 'T00:00:00.000Z')::timestamptz;
  end if;

  return v_value::timestamptz;
end;
$function$;

revoke all on function public.axon_internal_prospect_parse_timestamp(text) from public, anon;
grant execute on function public.axon_internal_prospect_parse_timestamp(text) to authenticated;

do $migration$
declare
  v_definition text;
begin
  v_definition := pg_get_functiondef(
    'public.axon_internal_prospect_import_batch(uuid,uuid,text,bigint,text,integer,integer,integer,integer,integer,jsonb)'::regprocedure
  );

  if position('public.axon_internal_prospect_parse_timestamp' in v_definition) = 0 then
    if position('(v_item->>''registry_checked_at'')::timestamptz' in v_definition) = 0
       or position('v_researched::timestamptz' in v_definition) = 0 then
      raise exception 'Não foi possível localizar os casts de data esperados em axon_internal_prospect_import_batch.';
    end if;

    v_definition := replace(
      v_definition,
      '(v_item->>''registry_checked_at'')::timestamptz',
      'public.axon_internal_prospect_parse_timestamp(v_item->>''registry_checked_at'')'
    );
    v_definition := replace(
      v_definition,
      'v_researched::timestamptz',
      'public.axon_internal_prospect_parse_timestamp(v_researched)'
    );
    execute v_definition;
  end if;

  v_definition := pg_get_functiondef(
    'public.axon_internal_prospect_import_companies(uuid,jsonb)'::regprocedure
  );

  if position('public.axon_internal_prospect_parse_timestamp' in v_definition) = 0 then
    if position('(v_item->>''registry_checked_at'')::timestamptz' in v_definition) = 0 then
      raise exception 'Não foi possível localizar o cast de data esperado em axon_internal_prospect_import_companies.';
    end if;

    v_definition := replace(
      v_definition,
      '(v_item->>''registry_checked_at'')::timestamptz',
      'public.axon_internal_prospect_parse_timestamp(v_item->>''registry_checked_at'')'
    );
    execute v_definition;
  end if;
end;
$migration$;

commit;
