begin;

create table public.axon_ai_conversations (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Nova conversa'
    check (char_length(trim(title)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint axon_ai_conversations_id_agency_user_key
    unique (id, agency_id, user_id)
);

create table public.axon_ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  agency_id uuid not null,
  user_id uuid not null,
  message_id text not null
    check (char_length(message_id) between 1 and 128),
  role text not null
    check (role in ('user', 'assistant')),
  parts jsonb not null
    check (jsonb_typeof(parts) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint axon_ai_messages_conversation_fk
    foreign key (conversation_id, agency_id, user_id)
    references public.axon_ai_conversations(id, agency_id, user_id)
    on delete cascade,
  constraint axon_ai_messages_conversation_message_key
    unique (conversation_id, message_id)
);

create index axon_ai_conversations_user_updated_idx
  on public.axon_ai_conversations (agency_id, user_id, updated_at desc);

create index axon_ai_messages_conversation_created_idx
  on public.axon_ai_messages (conversation_id, created_at asc);

create index axon_ai_messages_user_usage_window_idx
  on public.axon_ai_messages (agency_id, user_id, created_at desc)
  where role = 'user';

alter table public.axon_ai_conversations enable row level security;
alter table public.axon_ai_messages enable row level security;

revoke all on table public.axon_ai_conversations from anon, authenticated, PUBLIC;
revoke all on table public.axon_ai_messages from anon, authenticated, PUBLIC;

grant select, insert
  on table public.axon_ai_conversations to authenticated;
grant select, update
  on table public.axon_ai_conversations to service_role;
grant select
  on table public.axon_ai_messages to authenticated;

grant select, insert, update
  on table public.axon_ai_messages to service_role;

create policy "axon_ai_conversations_select_own_agency"
  on public.axon_ai_conversations
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.axon_client_agency_members as m
      where m.agency_id = axon_ai_conversations.agency_id
        and m.user_id = (select auth.uid())
    )
  );

create policy "axon_ai_conversations_insert_own_agency"
  on public.axon_ai_conversations
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.axon_client_agency_members as m
      where m.agency_id = axon_ai_conversations.agency_id
        and m.user_id = (select auth.uid())
    )
  );

create policy "axon_ai_messages_select_own_conversation"
  on public.axon_ai_messages
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.axon_ai_conversations as c
      join public.axon_client_agency_members as m
        on m.agency_id = c.agency_id
       and m.user_id = c.user_id
      where c.id = axon_ai_messages.conversation_id
        and c.agency_id = axon_ai_messages.agency_id
        and c.user_id = axon_ai_messages.user_id
        and c.user_id = (select auth.uid())
    )
  );

-- Mensagens não podem ser inseridas/alteradas diretamente pelo browser.
-- O usuário envia a mensagem por esta RPC transacional, que aplica o rate limit
-- sob advisory lock. Respostas do assistente são gravadas pelo servidor Next.js
-- usando uma chave secreta mantida somente no ambiente server-side.
create function public.axon_ai_submit_message(
  p_conversation_id uuid,
  p_message_id text,
  p_text text
)
returns table (
  accepted boolean,
  recent_count integer,
  retry_after_seconds integer
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_agency_id uuid;
  v_title text;
  v_recent_count integer;
  v_oldest_recent timestamptz;
  v_retry_after integer;
  v_now timestamptz;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Sessão não autenticada.' using errcode = '42501';
  end if;

  if p_conversation_id is null
     or p_message_id is null
     or char_length(p_message_id) < 1
     or char_length(p_message_id) > 128
     or p_text is null
     or char_length(btrim(p_text)) < 1
     or char_length(p_text) > 4000 then
    raise exception 'Mensagem inválida.' using errcode = '22023';
  end if;

  select c.agency_id, c.title
    into v_agency_id, v_title
  from public.axon_ai_conversations as c
  where c.id = p_conversation_id
    and c.user_id = v_user_id
    and exists (
      select 1
      from public.axon_client_agency_members as m
      where m.agency_id = c.agency_id
        and m.user_id = v_user_id
    )
  for update;

  if v_agency_id is null then
    raise exception 'Conversa não encontrada.' using errcode = '42501';
  end if;

  -- Serializa solicitações concorrentes do mesmo usuário dentro da agência.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(v_user_id::text),
    pg_catalog.hashtext(v_agency_id::text)
  );

  -- Usa o relógio real depois da espera pelo lock; now() representa o início
  -- da transação e poderia deixar a janela temporal defasada após contenção.
  v_now := pg_catalog.clock_timestamp();

  select count(*)::integer, min(msg.created_at)
    into v_recent_count, v_oldest_recent
  from public.axon_ai_messages as msg
  where msg.agency_id = v_agency_id
    and msg.user_id = v_user_id
    and msg.role = 'user'
    and msg.created_at > v_now - interval '1 minute';

  if v_recent_count >= 6 then
    v_retry_after := greatest(
      1,
      ceil(extract(epoch from (v_oldest_recent + interval '1 minute' - v_now)))::integer
    );
    return query select false, v_recent_count, v_retry_after;
    return;
  end if;

  insert into public.axon_ai_messages (
    conversation_id, agency_id, user_id, message_id, role, parts, created_at, updated_at
  ) values (
    p_conversation_id,
    v_agency_id,
    v_user_id,
    p_message_id,
    'user',
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('type', 'text', 'text', btrim(p_text))
    ),
    v_now,
    v_now
  );

  update public.axon_ai_conversations
  set
    title = case
      when v_title = 'Nova conversa' then left(btrim(p_text), 72)
      else title
    end,
    updated_at = v_now
  where id = p_conversation_id
    and agency_id = v_agency_id
    and user_id = v_user_id;

  return query select true, v_recent_count + 1, 0;
end;
$function$;

revoke all on function public.axon_ai_submit_message(uuid, text, text)
  from public, anon;
grant execute on function public.axon_ai_submit_message(uuid, text, text)
  to authenticated;


-- Persiste a resposta usando a sessão autenticada, sem exigir uma chave
-- administrativa do Supabase no runtime do Next.js. O SECURITY DEFINER só
-- permite escrever na conversa pertencente ao usuário autenticado.
create function public.axon_ai_save_assistant_message(
  p_conversation_id uuid,
  p_message_id text,
  p_parts jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid;
  v_agency_id uuid;
  v_existing_role text;
  v_last_role text;
  v_now timestamptz;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Sessão não autenticada.' using errcode = '42501';
  end if;

  if p_conversation_id is null
     or p_message_id is null
     or char_length(p_message_id) < 1
     or char_length(p_message_id) > 128
     or pg_catalog.jsonb_typeof(p_parts) is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_parts) < 1
     or pg_catalog.pg_column_size(p_parts) > 65536 then
    raise exception 'Resposta inválida.' using errcode = '22023';
  end if;

  select c.agency_id
    into v_agency_id
  from public.axon_ai_conversations as c
  where c.id = p_conversation_id
    and c.user_id = v_user_id
    and exists (
      select 1
      from public.axon_client_agency_members as m
      where m.agency_id = c.agency_id
        and m.user_id = v_user_id
    )
  for update;

  if v_agency_id is null then
    raise exception 'Conversa não encontrada.' using errcode = '42501';
  end if;

  select msg.role
    into v_existing_role
  from public.axon_ai_messages as msg
  where msg.conversation_id = p_conversation_id
    and msg.message_id = p_message_id
    and msg.user_id = v_user_id;

  if v_existing_role is not null and v_existing_role <> 'assistant' then
    raise exception 'Identificador de mensagem já utilizado.' using errcode = '23505';
  end if;

  if v_existing_role is null then
    select msg.role
      into v_last_role
    from public.axon_ai_messages as msg
    where msg.conversation_id = p_conversation_id
      and msg.user_id = v_user_id
    order by msg.created_at desc, msg.id desc
    limit 1;

    if v_last_role is distinct from 'user' then
      raise exception 'Não há solicitação pendente para esta resposta.' using errcode = '42501';
    end if;
  end if;

  v_now := pg_catalog.clock_timestamp();

  insert into public.axon_ai_messages (
    conversation_id, agency_id, user_id, message_id, role, parts, created_at, updated_at
  ) values (
    p_conversation_id, v_agency_id, v_user_id, p_message_id, 'assistant', p_parts, v_now, v_now
  )
  on conflict (conversation_id, message_id)
  do update set
    parts = excluded.parts,
    updated_at = excluded.updated_at
  where public.axon_ai_messages.role = 'assistant'
    and public.axon_ai_messages.user_id = v_user_id;

  update public.axon_ai_conversations
  set updated_at = v_now
  where id = p_conversation_id
    and agency_id = v_agency_id
    and user_id = v_user_id;

  return true;
end;
$function$;

revoke all on function public.axon_ai_save_assistant_message(uuid, text, jsonb)
  from public, anon;
grant execute on function public.axon_ai_save_assistant_message(uuid, text, jsonb)
  to authenticated;

commit;
