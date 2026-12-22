begin;

-- AXON PROSPECT INTELLIGENCE — durable orchestration foundation.
-- This migration is additive. It does not alter the existing CRM schema.

create table if not exists public.axon_internal_prospect_missions (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  created_by uuid not null references auth.users(id),
  title text not null check (char_length(btrim(title)) between 3 and 180),
  brief text not null check (char_length(btrim(brief)) between 12 and 10000),
  objective text not null check (objective in (
    'market_mapping','lead_generation','company_intelligence',
    'social_selling','competitor_mapping','pipeline_strategy','custom'
  )),
  target_segment text check (target_segment is null or char_length(target_segment) <= 120),
  target_city text check (target_city is null or char_length(target_city) <= 120),
  target_state text check (target_state is null or target_state ~ '^[A-Z]{2}$'),
  target_count integer not null default 30 check (target_count between 1 and 200),
  target_profile jsonb not null default '{}'::jsonb check (jsonb_typeof(target_profile) = 'object'),
  autonomy_mode text not null default 'research_and_recommend' check (autonomy_mode in (
    'research_only','research_and_recommend','internal_actions_with_approval'
  )),
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  status text not null default 'planned' check (status in (
    'draft','planned','queued','running','paused','completed','failed','cancelled'
  )),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint axon_internal_prospect_missions_id_agency_key unique (id, agency_id)
);

create index if not exists axon_internal_prospect_missions_agency_created_idx
  on public.axon_internal_prospect_missions (agency_id, created_at desc);
create index if not exists axon_internal_prospect_missions_agency_status_idx
  on public.axon_internal_prospect_missions (agency_id, status, priority, created_at desc);

create table if not exists public.axon_internal_prospect_runs (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  mission_id uuid not null,
  run_number integer not null default 1 check (run_number > 0),
  status text not null default 'planned' check (status in (
    'planned','queued','running','awaiting_review','completed','failed','cancelled'
  )),
  plan jsonb not null default '[]'::jsonb check (jsonb_typeof(plan) = 'array'),
  result_summary jsonb not null default '{}'::jsonb check (jsonb_typeof(result_summary) = 'object'),
  telemetry jsonb not null default '{}'::jsonb check (jsonb_typeof(telemetry) = 'object'),
  error_code text,
  error_summary text check (error_summary is null or char_length(error_summary) <= 1200),
  started_at timestamptz,
  completed_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  constraint axon_internal_prospect_runs_id_agency_key unique (id, agency_id),
  constraint axon_internal_prospect_runs_mission_agency_fk
    foreign key (mission_id, agency_id)
    references public.axon_internal_prospect_missions(id, agency_id) on delete cascade,
  constraint axon_internal_prospect_runs_mission_number_key unique (mission_id, run_number)
);

create index if not exists axon_internal_prospect_runs_agency_created_idx
  on public.axon_internal_prospect_runs (agency_id, created_at desc);
create index if not exists axon_internal_prospect_runs_mission_idx
  on public.axon_internal_prospect_runs (mission_id, run_number desc);

create table if not exists public.axon_internal_prospect_run_steps (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  run_id uuid not null,
  step_key text not null check (step_key ~ '^[a-z][a-z0-9_]{1,79}$'),
  specialist_key text not null check (specialist_key in (
    'orchestrator','market_intelligence','lead_research','company_intelligence',
    'digital_presence','competitor_intelligence','opportunity_scoring',
    'social_selling','growth_learning','quality_assurance'
  )),
  step_order integer not null check (step_order between 1 and 30),
  objective text not null check (char_length(btrim(objective)) between 3 and 1200),
  status text not null default 'pending' check (status in (
    'pending','running','awaiting_approval','completed','failed','skipped'
  )),
  requires_evidence boolean not null default true,
  side_effects text[] not null default '{}',
  input_summary jsonb not null default '{}'::jsonb check (jsonb_typeof(input_summary) = 'object'),
  output_summary jsonb not null default '{}'::jsonb check (jsonb_typeof(output_summary) = 'object'),
  evidence_count integer not null default 0 check (evidence_count >= 0),
  attempt_count integer not null default 0 check (attempt_count between 0 and 10),
  error_code text,
  error_summary text check (error_summary is null or char_length(error_summary) <= 1200),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint axon_internal_prospect_run_steps_id_agency_key unique (id, agency_id),
  constraint axon_internal_prospect_run_steps_run_agency_fk
    foreign key (run_id, agency_id)
    references public.axon_internal_prospect_runs(id, agency_id) on delete cascade,
  constraint axon_internal_prospect_run_steps_order_key unique (run_id, step_order),
  constraint axon_internal_prospect_run_steps_key_key unique (run_id, step_key)
);

create index if not exists axon_internal_prospect_run_steps_run_order_idx
  on public.axon_internal_prospect_run_steps (run_id, step_order);

create table if not exists public.axon_internal_prospect_evidence (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  run_id uuid not null,
  step_id uuid,
  lead_id uuid,
  source_kind text not null check (source_kind in (
    'official_website','social_profile','public_directory','maps',
    'business_registry','news','review_platform','public_document','other'
  )),
  evidence_kind text not null default 'other' check (evidence_kind in (
    'company_data','digital_presence','marketing_activity','offer',
    'reputation','conversion_path','operations','growth_signal','competitor','other'
  )),
  source_url text not null check (source_url ~* '^https?://' and char_length(source_url) <= 2048),
  source_title text check (source_title is null or char_length(source_title) <= 500),
  claim text not null check (char_length(btrim(claim)) between 3 and 1600),
  excerpt text check (excerpt is null or char_length(excerpt) <= 2400),
  published_at timestamptz,
  observed_at timestamptz not null default now(),
  confidence numeric(4,3) not null default 0.500 check (confidence between 0 and 1),
  verification_status text not null default 'needs_review' check (verification_status in (
    'confirmed','needs_review','disputed','stale'
  )),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  constraint axon_internal_prospect_evidence_id_agency_key unique (id, agency_id),
  constraint axon_internal_prospect_evidence_run_agency_fk
    foreign key (run_id, agency_id)
    references public.axon_internal_prospect_runs(id, agency_id) on delete cascade,
  constraint axon_internal_prospect_evidence_step_agency_fk
    foreign key (step_id, agency_id)
    references public.axon_internal_prospect_run_steps(id, agency_id) on delete set null,
  constraint axon_internal_prospect_evidence_lead_agency_fk
    foreign key (lead_id, agency_id)
    references public.axon_internal_prospect_leads(id, agency_id) on delete cascade
);

create index if not exists axon_internal_prospect_evidence_run_idx
  on public.axon_internal_prospect_evidence (agency_id, run_id, observed_at desc);
create index if not exists axon_internal_prospect_evidence_lead_idx
  on public.axon_internal_prospect_evidence (agency_id, lead_id, observed_at desc);
create index if not exists axon_internal_prospect_evidence_url_idx
  on public.axon_internal_prospect_evidence (agency_id, source_url);

create table if not exists public.axon_internal_prospect_company_intelligence (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  lead_id uuid not null,
  last_run_id uuid,
  fit_score integer check (fit_score between 0 and 100),
  confidence numeric(4,3) check (confidence between 0 and 1),
  classification text not null default 'insufficient_data' check (classification in (
    'high_fit','medium_fit','low_fit','insufficient_data'
  )),
  executive_summary text check (executive_summary is null or char_length(executive_summary) <= 5000),
  score_breakdown jsonb not null default '{}'::jsonb check (jsonb_typeof(score_breakdown) = 'object'),
  strengths jsonb not null default '[]'::jsonb check (jsonb_typeof(strengths) = 'array'),
  opportunities jsonb not null default '[]'::jsonb check (jsonb_typeof(opportunities) = 'array'),
  risks jsonb not null default '[]'::jsonb check (jsonb_typeof(risks) = 'array'),
  recommended_service text check (recommended_service is null or char_length(recommended_service) <= 300),
  next_best_action text check (next_best_action is null or char_length(next_best_action) <= 1200),
  evidence_count integer not null default 0 check (evidence_count >= 0),
  analysis_version text not null default 'v1' check (char_length(analysis_version) <= 40),
  last_analyzed_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint axon_internal_prospect_company_intelligence_lead_agency_key unique (lead_id, agency_id),
  constraint axon_internal_prospect_company_intelligence_lead_agency_fk
    foreign key (lead_id, agency_id)
    references public.axon_internal_prospect_leads(id, agency_id) on delete cascade,
  constraint axon_internal_prospect_company_intelligence_run_agency_fk
    foreign key (last_run_id, agency_id)
    references public.axon_internal_prospect_runs(id, agency_id) on delete set null
);

create index if not exists axon_internal_prospect_company_intelligence_score_idx
  on public.axon_internal_prospect_company_intelligence (agency_id, fit_score desc nulls last, updated_at desc);

create table if not exists public.axon_internal_prospect_approvals (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  run_id uuid not null,
  lead_id uuid,
  action_type text not null check (action_type in (
    'send_message','send_email','publish_comment','publish_content',
    'change_crm_stage','create_follow_up','export_data','other'
  )),
  risk_level text not null default 'medium' check (risk_level in ('low','medium','high')),
  proposed_action jsonb not null check (jsonb_typeof(proposed_action) = 'object'),
  rationale text check (rationale is null or char_length(rationale) <= 2000),
  status text not null default 'pending' check (status in (
    'pending','approved','rejected','expired','executed','cancelled'
  )),
  requested_by uuid not null references auth.users(id),
  resolved_by uuid references auth.users(id),
  requested_at timestamptz not null default now(),
  resolved_at timestamptz,
  expires_at timestamptz,
  executed_at timestamptz,
  execution_result jsonb not null default '{}'::jsonb check (jsonb_typeof(execution_result) = 'object'),
  constraint axon_internal_prospect_approvals_id_agency_key unique (id, agency_id),
  constraint axon_internal_prospect_approvals_run_agency_fk
    foreign key (run_id, agency_id)
    references public.axon_internal_prospect_runs(id, agency_id) on delete cascade,
  constraint axon_internal_prospect_approvals_lead_agency_fk
    foreign key (lead_id, agency_id)
    references public.axon_internal_prospect_leads(id, agency_id) on delete cascade,
  constraint axon_internal_prospect_approvals_resolution_check check (
    (status in ('approved','rejected','expired','cancelled','executed') and resolved_at is not null)
    or status = 'pending'
  )
);

create index if not exists axon_internal_prospect_approvals_pending_idx
  on public.axon_internal_prospect_approvals (agency_id, status, requested_at desc);

create table if not exists public.axon_internal_prospect_learnings (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.axon_client_agencies(id) on delete cascade,
  source_run_id uuid,
  category text not null check (category in (
    'segment_pattern','response_pattern','objection','channel_performance',
    'icp_fit','conversion_pattern','positioning','other'
  )),
  title text not null check (char_length(btrim(title)) between 3 and 180),
  insight text not null check (char_length(btrim(insight)) between 5 and 5000),
  evidence_refs jsonb not null default '[]'::jsonb check (jsonb_typeof(evidence_refs) = 'array'),
  sample_size integer not null default 0 check (sample_size >= 0),
  confidence numeric(4,3) not null default 0.500 check (confidence between 0 and 1),
  status text not null default 'pending_review' check (status in (
    'draft','pending_review','approved','rejected','retired'
  )),
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  effective_from date,
  effective_until date,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint axon_internal_prospect_learnings_id_agency_key unique (id, agency_id),
  constraint axon_internal_prospect_learnings_run_agency_fk
    foreign key (source_run_id, agency_id)
    references public.axon_internal_prospect_runs(id, agency_id) on delete set null,
  constraint axon_internal_prospect_learnings_approval_check check (
    (status = 'approved' and approved_by is not null and approved_at is not null)
    or status <> 'approved'
  ),
  constraint axon_internal_prospect_learnings_effective_dates_check check (
    effective_until is null or effective_from is null or effective_until >= effective_from
  )
);

create index if not exists axon_internal_prospect_learnings_agency_status_idx
  on public.axon_internal_prospect_learnings (agency_id, status, category, created_at desc);

-- Every intelligence object is private to the agency owner, matching the existing prospecting CRM.
alter table public.axon_internal_prospect_missions enable row level security;
alter table public.axon_internal_prospect_runs enable row level security;
alter table public.axon_internal_prospect_run_steps enable row level security;
alter table public.axon_internal_prospect_evidence enable row level security;
alter table public.axon_internal_prospect_company_intelligence enable row level security;
alter table public.axon_internal_prospect_approvals enable row level security;
alter table public.axon_internal_prospect_learnings enable row level security;

revoke all on public.axon_internal_prospect_missions,
  public.axon_internal_prospect_runs,
  public.axon_internal_prospect_run_steps,
  public.axon_internal_prospect_evidence,
  public.axon_internal_prospect_company_intelligence,
  public.axon_internal_prospect_approvals,
  public.axon_internal_prospect_learnings from anon;

grant select, insert, update, delete on public.axon_internal_prospect_missions,
  public.axon_internal_prospect_runs,
  public.axon_internal_prospect_run_steps,
  public.axon_internal_prospect_evidence,
  public.axon_internal_prospect_company_intelligence,
  public.axon_internal_prospect_approvals,
  public.axon_internal_prospect_learnings to authenticated;

do $policies$
declare
  v_table text;
begin
  foreach v_table in array array[
    'axon_internal_prospect_missions',
    'axon_internal_prospect_runs',
    'axon_internal_prospect_run_steps',
    'axon_internal_prospect_evidence',
    'axon_internal_prospect_company_intelligence',
    'axon_internal_prospect_approvals',
    'axon_internal_prospect_learnings'
  ]
  loop
    execute format('drop policy if exists %I on public.%I', v_table || '_owner_only', v_table);
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.axon_client_is_owner(agency_id)) with check (public.axon_client_is_owner(agency_id))',
      v_table || '_owner_only', v_table
    );
  end loop;
end
$policies$;

-- Atomic mission + run + step-plan creation. The browser never chooses the agency scope.
create or replace function public.axon_internal_prospect_create_mission(
  p_agency_id uuid,
  p_title text,
  p_brief text,
  p_objective text,
  p_target_segment text,
  p_target_city text,
  p_target_state text,
  p_target_count integer,
  p_target_profile jsonb,
  p_autonomy_mode text,
  p_priority text,
  p_plan jsonb
)
returns jsonb
language plpgsql
set search_path = pg_catalog, public, pg_temp
as $function$
declare
  v_user_id uuid := auth.uid();
  v_mission_id uuid;
  v_run_id uuid;
  v_step jsonb;
  v_step_count integer := 0;
  v_key text;
  v_specialist text;
  v_order integer;
  v_objective text;
begin
  if v_user_id is null then
    raise exception 'Sessão inválida. Entre novamente.';
  end if;
  if not public.axon_client_is_owner(p_agency_id) then
    raise exception 'Somente o proprietário da agência pode criar missões do AXON PROSPECT.';
  end if;
  if p_title is null or char_length(btrim(p_title)) not between 3 and 180 then
    raise exception 'Título da missão inválido.';
  end if;
  if p_brief is null or char_length(btrim(p_brief)) not between 12 and 10000 then
    raise exception 'Descreva o objetivo da missão com pelo menos 12 caracteres.';
  end if;
  if p_objective not in ('market_mapping','lead_generation','company_intelligence','social_selling','competitor_mapping','pipeline_strategy','custom') then
    raise exception 'Objetivo da missão inválido.';
  end if;
  if p_target_count is null or p_target_count not between 1 and 200 then
    raise exception 'A missão deve limitar a pesquisa a 1–200 empresas.';
  end if;
  if p_autonomy_mode not in ('research_only','research_and_recommend','internal_actions_with_approval') then
    raise exception 'Modo de autonomia inválido.';
  end if;
  if p_priority not in ('low','normal','high') then
    raise exception 'Prioridade inválida.';
  end if;
  if p_target_profile is null or jsonb_typeof(p_target_profile) <> 'object' then
    raise exception 'Perfil do público-alvo inválido.';
  end if;
  if p_target_state is not null and p_target_state !~ '^[A-Z]{2}$' then
    raise exception 'Informe a UF com duas letras maiúsculas.';
  end if;
  if p_plan is null or jsonb_typeof(p_plan) <> 'array' then
    raise exception 'Plano de execução inválido.';
  end if;
  v_step_count := jsonb_array_length(p_plan);
  if v_step_count < 3 or v_step_count > 15 then
    raise exception 'O plano precisa conter entre 3 e 15 etapas.';
  end if;

  insert into public.axon_internal_prospect_missions (
    agency_id, created_by, title, brief, objective, target_segment,
    target_city, target_state, target_count, target_profile, autonomy_mode, priority, status
  ) values (
    p_agency_id, v_user_id, btrim(p_title), btrim(p_brief), p_objective,
    nullif(btrim(coalesce(p_target_segment,'')), ''),
    nullif(btrim(coalesce(p_target_city,'')), ''),
    nullif(btrim(coalesce(p_target_state,'')), ''),
    p_target_count, p_target_profile, p_autonomy_mode, p_priority, 'planned'
  ) returning id into v_mission_id;

  insert into public.axon_internal_prospect_runs (
    agency_id, mission_id, run_number, status, plan, created_by
  ) values (
    p_agency_id, v_mission_id, 1, 'planned', p_plan, v_user_id
  ) returning id into v_run_id;

  for v_step in select value from jsonb_array_elements(p_plan)
  loop
    v_key := v_step->>'step_key';
    v_specialist := v_step->>'specialist_key';
    v_order := nullif(v_step->>'step_order','')::integer;
    v_objective := v_step->>'objective';

    if v_key is null or v_key !~ '^[a-z][a-z0-9_]{1,79}$' then
      raise exception 'Etapa contém uma chave inválida.';
    end if;
    if v_specialist not in (
      'orchestrator','market_intelligence','lead_research','company_intelligence',
      'digital_presence','competitor_intelligence','opportunity_scoring',
      'social_selling','growth_learning','quality_assurance'
    ) then
      raise exception 'Etapa contém um especialista não reconhecido.';
    end if;
    if v_order is null or v_order not between 1 and 30 then
      raise exception 'Ordem de etapa inválida.';
    end if;
    if v_objective is null or char_length(btrim(v_objective)) not between 3 and 1200 then
      raise exception 'Objetivo da etapa inválido.';
    end if;

    insert into public.axon_internal_prospect_run_steps (
      agency_id, run_id, step_key, specialist_key, step_order, objective,
      status, requires_evidence, side_effects
    ) values (
      p_agency_id, v_run_id, v_key, v_specialist, v_order, btrim(v_objective),
      'pending', coalesce((v_step->>'requires_evidence')::boolean, true), '{}'
    );
  end loop;

  return jsonb_build_object(
    'mission_id', v_mission_id,
    'run_id', v_run_id,
    'step_count', v_step_count,
    'status', 'planned'
  );
end;
$function$;

revoke all on function public.axon_internal_prospect_create_mission(
  uuid,text,text,text,text,text,text,integer,jsonb,text,text,jsonb
) from public, anon;
grant execute on function public.axon_internal_prospect_create_mission(
  uuid,text,text,text,text,text,text,integer,jsonb,text,text,jsonb
) to authenticated;

comment on table public.axon_internal_prospect_missions is
  'Missões do AXON PROSPECT: objetivos comerciais, escopo, autonomia e estado de execução.';
comment on table public.axon_internal_prospect_runs is
  'Execuções versionadas de missões, com plano, resumo, telemetria e estado auditável.';
comment on table public.axon_internal_prospect_run_steps is
  'Etapas planejadas ou executadas por especialistas, sem armazenar raciocínio privado do modelo.';
comment on table public.axon_internal_prospect_evidence is
  'Evidências públicas rastreáveis que fundamentam análises e recomendações comerciais.';
comment on table public.axon_internal_prospect_company_intelligence is
  'Último dossiê estruturado de inteligência comercial por lead, com score explicável.';
comment on table public.axon_internal_prospect_approvals is
  'Portão humano obrigatório para ações externas ou sensíveis propostas pelo agente.';
comment on table public.axon_internal_prospect_learnings is
  'Aprendizados comerciais candidatos, aprovados apenas após evidência e revisão.';

commit;
