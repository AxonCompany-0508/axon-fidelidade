import {
  PROSPECT_SPECIALIST_KEYS,
  type ProspectSpecialistDefinition,
  type ProspectSpecialistKey
} from "./types";

export const PROSPECT_SPECIALISTS: readonly ProspectSpecialistDefinition[] = [
  {
    key: "orchestrator",
    name: "Orquestrador",
    purpose: "Transformar o objetivo comercial em um plano limitado, ordenado e verificável.",
    responsibilities: ["entender a missão", "selecionar especialistas", "controlar dependências", "consolidar resultados"],
    required_inputs: ["mission_brief", "scope", "autonomy_mode"],
    output_contract: ["mission_plan", "execution_summary", "blocked_reasons"],
    evidence_required: false,
    can_create_external_side_effects: false
  },
  {
    key: "market_intelligence",
    name: "Inteligência de Mercado",
    purpose: "Mapear segmentos, regiões, dinâmica de mercado e espaços de oportunidade.",
    responsibilities: ["mapear oferta local", "comparar segmentos", "identificar concentração e lacunas", "separar fatos de hipóteses"],
    required_inputs: ["segment", "geography", "market_question"],
    output_contract: ["market_snapshot", "segment_opportunities", "limitations"],
    evidence_required: true,
    can_create_external_side_effects: false
  },
  {
    key: "lead_research",
    name: "Pesquisa de Empresas",
    purpose: "Encontrar empresas reais e montar registros comerciais verificáveis.",
    responsibilities: ["descobrir empresas", "resolver duplicatas", "validar dados públicos", "guardar URLs de origem"],
    required_inputs: ["segment", "geography", "target_count"],
    output_contract: ["company_candidates", "source_records", "verification_status"],
    evidence_required: true,
    can_create_external_side_effects: false
  },
  {
    key: "company_intelligence",
    name: "Inteligência Empresarial",
    purpose: "Construir um dossiê comercial factual para cada empresa.",
    responsibilities: ["validar identidade", "entender atividade e porte", "mapear oferta e operação pública", "registrar incertezas"],
    required_inputs: ["company_record", "public_sources"],
    output_contract: ["company_dossier", "confirmed_facts", "open_questions"],
    evidence_required: true,
    can_create_external_side_effects: false
  },
  {
    key: "digital_presence",
    name: "Auditoria de Presença Digital",
    purpose: "Avaliar canais públicos, comunicação e caminhos de conversão observáveis.",
    responsibilities: ["avaliar site e perfis públicos", "examinar conteúdo e consistência", "mapear CTAs e caminhos de contato", "identificar lacunas demonstráveis"],
    required_inputs: ["company_record", "public_digital_sources"],
    output_contract: ["channel_audit", "observed_signals", "conversion_path_gaps"],
    evidence_required: true,
    can_create_external_side_effects: false
  },
  {
    key: "competitor_intelligence",
    name: "Inteligência Competitiva",
    purpose: "Comparar posicionamento e oferta com concorrentes locais ou do segmento.",
    responsibilities: ["identificar concorrentes comparáveis", "comparar propostas públicas", "detectar diferenciação", "evitar rankings sem dados equivalentes"],
    required_inputs: ["company_record", "market_scope", "competitor_candidates"],
    output_contract: ["competitor_set", "comparison_matrix", "positioning_opportunities"],
    evidence_required: true,
    can_create_external_side_effects: false
  },
  {
    key: "opportunity_scoring",
    name: "Qualificação e Prioridade",
    purpose: "Estimar aderência comercial com critérios transparentes e confiança explícita.",
    responsibilities: ["aplicar ICP configurado", "pontuar dimensões separadas", "calcular confiança", "explicar o que elevou ou reduziu a nota"],
    required_inputs: ["company_dossier", "digital_audit", "icp_profile", "evidence"],
    output_contract: ["fit_score", "score_breakdown", "confidence", "next_best_action"],
    evidence_required: true,
    can_create_external_side_effects: false
  },
  {
    key: "social_selling",
    name: "Estratégia de Social Selling",
    purpose: "Planejar interações genuínas e contextualizadas usando sinais públicos recentes.",
    responsibilities: ["identificar contexto real de conversa", "sugerir interações não artificiais", "adaptar abordagem ao decisor confirmado", "planejar cadência sem spam"],
    required_inputs: ["public_social_context", "company_dossier", "opportunity_signals"],
    output_contract: ["relationship_angle", "conversation_starters", "suggested_sequence", "personalization_evidence"],
    evidence_required: true,
    can_create_external_side_effects: false
  },
  {
    key: "growth_learning",
    name: "Aprendizagem Comercial",
    purpose: "Encontrar padrões a partir de resultados reais da prospecção e das vendas da Axon.",
    responsibilities: ["analisar respostas e objeções", "comparar conversão por segmento e canal", "propor hipóteses testáveis", "não promover hipótese a regra sem evidência"],
    required_inputs: ["crm_outcomes", "activity_history", "approved_learnings"],
    output_contract: ["observed_patterns", "candidate_learnings", "sample_size", "confidence"],
    evidence_required: true,
    can_create_external_side_effects: false
  },
  {
    key: "quality_assurance",
    name: "Auditoria de Qualidade",
    purpose: "Verificar integridade, evidências, duplicatas, cobertura e proporcionalidade das conclusões.",
    responsibilities: ["bloquear dados inventados", "sinalizar fontes fracas ou antigas", "verificar campos essenciais", "validar plano antes da consolidação"],
    required_inputs: ["mission_outputs", "evidence_records", "quality_rules"],
    output_contract: ["quality_report", "accepted_items", "rejected_items", "limitations"],
    evidence_required: true,
    can_create_external_side_effects: false
  }
] as const;

const registry = new Map<ProspectSpecialistKey, ProspectSpecialistDefinition>(
  PROSPECT_SPECIALISTS.map((specialist): [ProspectSpecialistKey, ProspectSpecialistDefinition] => [specialist.key, specialist])
);

export function getProspectSpecialist(key: ProspectSpecialistKey) {
  return registry.get(key) ?? null;
}

export function isProspectSpecialistKey(value: string): value is ProspectSpecialistKey {
  return (PROSPECT_SPECIALIST_KEYS as readonly string[]).includes(value);
}
