begin;

-- Keep campaign and customer ownership within the same store before inserting
-- a message-send record. The nullable campaign_id and p_tipo default remain.
create or replace function public.registrar_envio(
  p_cliente uuid,
  p_campanha uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_loja uuid;
begin
  select loja_id
    into v_loja
  from public.clientes
  where id = p_cliente;

  if v_loja is null or v_loja not in (select public.minhas_lojas()) then
    raise exception 'Sem acesso a este cliente.';
  end if;

  if p_campanha is not null and not exists (
    select 1
    from public.campanhas c
    where c.id = p_campanha
      and c.loja_id = v_loja
  ) then
    raise exception 'Campanha não pertence a esta loja.';
  end if;

  insert into public.envios (loja_id, campanha_id, cliente_id, criado_por)
  values (v_loja, p_campanha, p_cliente, auth.uid());
end;
$function$;

create or replace function public.registrar_envio(
  p_cliente uuid,
  p_campanha uuid,
  p_tipo text default 'campanha'::text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_loja uuid;
begin
  select loja_id
    into v_loja
  from public.clientes
  where id = p_cliente;

  if v_loja is null or v_loja not in (select public.minhas_lojas()) then
    raise exception 'Sem acesso a este cliente.';
  end if;

  if p_campanha is not null and not exists (
    select 1
    from public.campanhas c
    where c.id = p_campanha
      and c.loja_id = v_loja
  ) then
    raise exception 'Campanha não pertence a esta loja.';
  end if;

  insert into public.envios (loja_id, campanha_id, cliente_id, criado_por, tipo)
  values (v_loja, p_campanha, p_cliente, auth.uid(), coalesce(p_tipo, 'campanha'));
end;
$function$;

commit;
