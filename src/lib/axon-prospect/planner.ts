import {
  PROSPECT_AUTONOMY_MODES,
  PROSPECT_OBJECTIVES,
  type ProspectAutonomyMode,
  type ProspectMissionPlan,
  type ProspectMissionRequest,
  type ProspectObjective,
  type ProspectPlanStep,
  type ProspectPriority,
  type ProspectTargetProfile
} from "./types";

type ValidationResult =
  | { ok: true; value: ProspectMissionRequest }
  | { ok: false; error: string };

function cleanText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, maxLength) : null;
}

function safeTargetProfile(value: unknown): ProspectTargetProfile {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const output: ProspectTargetProfile = {};
  for (const [rawKey, rawValue] of Object.entries(value as Record<string, unknown>).slice(0, 20)) {
    const key = rawKey.replace(/[^a-zA-Z0-9_]/g, "").slice(0, 40);
    if (!key) continue;
    if (typeof rawValue === "string") output[key] = rawValue.trim().slice(0, 240);
    else if (typeof rawValue === "number" && Number.isFinite(rawValue)) output[key] = rawValue;
    else if (typeof rawValue === "boolean" || rawValue === null) output[key] = rawValue;
  }
  return output;
}

export function validateProspectMission(input: unknown): ValidationResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error: "Informe os dados da missão." };
  }

  const raw = input as Record<string, unknown>;
  const brief = cleanText(raw.brief, 10000);
  if (!brief || brief.length < 12) {
    return { ok: false, error: "Descreva o objetivo da missão com pelo menos 12 caracteres." };
  }

  const objective = String(raw.objective || "lead_generation") as ProspectObjective;
  if (!(PROSPECT_OBJECTIVES as readonly string[]).includes(objective)) {
    return { ok: false, error: "Escolha um objetivo de missão válido." };
  }

  const autonomyMode = String(raw.autonomyMode || "research_and_recommend") as ProspectAutonomyMode;
  if (!(PROSPECT_AUTONOMY_MODES as readonly string[]).includes(autonomyMode)) {
    return { ok: false, error: "O modo de autonomia informado não é permitido." };
  }

  const targetCount = raw.targetCount == null ? 30 : Number(raw.targetCount);
  if (!Number.isInteger(targetCount) || targetCount < 1 || targetCount > 200) {
    return { ok: false, error: "A quantidade de empresas deve estar entre 1 e 200." };
  }

  const title = cleanText(raw.title, 180) || brief.slice(0, 80);
  const targetStateValue = cleanText(raw.targetState, 2);
  const targetState = targetStateValue ? targetStateValue.toUpperCase() : null;
  if (targetState && !/^[A-Z]{2}$/.test(targetState)) {
    return { ok: false, error: "Informe a UF com duas letras, por exemplo SP." };
  }

  const priorityValue = String(raw.priority || "normal");
  if (!["low", "normal", "high"].includes(priorityValue)) {
    return { ok: false, error: "Prioridade da missão inválida." };
  }

  return {
    ok: true,
    value: {
      title,
      brief,
      objective,
      targetSegment: cleanText(raw.targetSegment, 120),
      targetCity: cleanText(raw.targetCity, 120),
      targetState,
      targetCount,
      targetProfile: safeTargetProfile(raw.targetProfile),
      autonomyMode,
      priority: priorityValue as ProspectPriority
    }
  };
}

type StepDraft = {
  key: string;
  specialist: ProspectPlanStep["specialist_key"];
  objective: string;
  requiresEvidence?: boolean;
};

const objectiveSteps: Record<ProspectObjective, StepDraft[]> = {
  market_mapping: [
    { key: "market_scan", specialist: "market_intelligence", objective: "Mapear o segmento e a região, dimensionando a oferta pública encontrada e as limitações das fontes." },
    { key: "company_discovery", specialist: "lead_research", objective: "Encontrar empresas reais que correspondam ao recorte da missão e preservar a origem de cada registro." },
    { key: "source_validation", specialist: "company_intelligence", objective: "Validar identidade, operação e dados essenciais com fontes públicas consistentes." },
    { key: "segment_synthesis", specialist: "growth_learning", objective: "Consolidar padrões e oportunidades por segmento sem transformar amostras limitadas em conclusões gerais." },
    { key: "quality_gate", specialist: "quality_assurance", objective: "Verificar cobertura, duplicatas, evidências, lacunas e limitações antes de entregar o mapa." }
  ],
  lead_generation: [
    { key: "company_discovery", specialist: "lead_research", objective: "Encontrar empresas aderentes ao perfil solicitado e registrar URLs de origem específicas." },
    { key: "company_validation", specialist: "company_intelligence", objective: "Confirmar identidade, atividade, localização e canais de contato sem preencher campos por suposição." },
    { key: "digital_presence_audit", specialist: "digital_presence", objective: "Auditar os canais digitais públicos, comunicação e caminho de conversão com evidências recentes." },
    { key: "opportunity_ranking", specialist: "opportunity_scoring", objective: "Pontuar aderência, oportunidade e confiança separadamente, explicando os fatores da classificação." },
    { key: "social_selling_plan", specialist: "social_selling", objective: "Preparar uma estratégia de relacionamento contextualizada e uma próxima ação adequada para cada lead prioritário." },
    { key: "quality_gate", specialist: "quality_assurance", objective: "Auditar registros, evidências, duplicatas, notas e abordagens antes da importação ou apresentação." }
  ],
  company_intelligence: [
    { key: "company_validation", specialist: "company_intelligence", objective: "Validar a empresa e reunir fatos públicos essenciais para o dossiê." },
    { key: "digital_presence_audit", specialist: "digital_presence", objective: "Analisar canais, mensagem, conteúdo público e jornada de conversão." },
    { key: "competitor_context", specialist: "competitor_intelligence", objective: "Comparar a empresa com concorrentes realmente comparáveis, quando houver evidência suficiente." },
    { key: "opportunity_assessment", specialist: "opportunity_scoring", objective: "Avaliar aderência e oportunidades com pontuação explicável e nível de confiança." },
    { key: "quality_gate", specialist: "quality_assurance", objective: "Verificar se cada conclusão importante possui fonte, data e grau de confirmação." }
  ],
  social_selling: [
    { key: "public_profile_research", specialist: "digital_presence", objective: "Localizar e analisar apenas perfis e publicações comerciais publicamente acessíveis." },
    { key: "company_context", specialist: "company_intelligence", objective: "Consolidar o contexto da empresa e os assuntos relevantes já confirmados." },
    { key: "relationship_strategy", specialist: "social_selling", objective: "Criar uma sequência de relacionamento natural baseada em contexto real, sem automação de spam." },
    { key: "quality_gate", specialist: "quality_assurance", objective: "Conferir personalização, evidências, adequação e respeito às regras dos canais." }
  ],
  competitor_mapping: [
    { key: "competitor_discovery", specialist: "market_intelligence", objective: "Mapear o cenário competitivo no recorte de mercado e região definidos." },
    { key: "competitor_validation", specialist: "company_intelligence", objective: "Validar a existência, atuação e posicionamento público das empresas comparadas." },
    { key: "competitive_analysis", specialist: "competitor_intelligence", objective: "Comparar ofertas, diferenciais e presença digital usando critérios equivalentes." },
    { key: "positioning_opportunities", specialist: "opportunity_scoring", objective: "Identificar espaços de posicionamento e oportunidades comerciais sustentadas por evidências." },
    { key: "quality_gate", specialist: "quality_assurance", objective: "Verificar comparabilidade, cobertura, atualidade e qualidade das fontes." }
  ],
  pipeline_strategy: [
    { key: "pipeline_diagnostics", specialist: "opportunity_scoring", objective: "Analisar a distribuição do pipeline, tempos, atividades e gargalos a partir dos registros disponíveis." },
    { key: "conversion_patterns", specialist: "growth_learning", objective: "Identificar padrões de resposta, objeções e conversão, informando tamanho da amostra." },
    { key: "segment_review", specialist: "market_intelligence", objective: "Comparar o desempenho observado com o perfil de mercado e segmentos trabalhados." },
    { key: "next_best_actions", specialist: "social_selling", objective: "Recomendar ações comerciais priorizadas e específicas, sem executar contatos externos." },
    { key: "quality_gate", specialist: "quality_assurance", objective: "Distinguir métricas observadas, hipóteses e recomendações antes da entrega." }
  ],
  custom: [
    { key: "scope_analysis", specialist: "orchestrator", objective: "Interpretar a missão, delimitar escopo, critérios de sucesso e dependências.", requiresEvidence: false },
    { key: "evidence_research", specialist: "lead_research", objective: "Pesquisar fontes públicas relevantes e preservar a origem dos fatos coletados." },
    { key: "opportunity_analysis", specialist: "opportunity_scoring", objective: "Converter fatos verificados em oportunidades e recomendações proporcionais à evidência." },
    { key: "quality_gate", specialist: "quality_assurance", objective: "Auditar completude, evidências, riscos e limitações antes da consolidação." }
  ]
};

export function buildProspectMissionPlan(
  mission: ProspectMissionRequest
): ProspectMissionPlan {
  const steps = objectiveSteps[mission.objective].map((draft, index) => ({
    step_key: draft.key,
    specialist_key: draft.specialist,
    step_order: index + 1,
    objective: draft.objective,
    requires_evidence: draft.requiresEvidence ?? draft.specialist !== "orchestrator",
    side_effects: [] as []
  }));

  return {
    version: "1.0",
    objective: mission.objective,
    autonomy_mode: mission.autonomyMode,
    external_actions_enabled: false,
    steps
  };
}
