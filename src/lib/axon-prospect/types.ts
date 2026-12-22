export const PROSPECT_OBJECTIVES = [
  "market_mapping",
  "lead_generation",
  "company_intelligence",
  "social_selling",
  "competitor_mapping",
  "pipeline_strategy",
  "custom"
] as const;

export const PROSPECT_AUTONOMY_MODES = [
  "research_only",
  "research_and_recommend",
  "internal_actions_with_approval"
] as const;

export const PROSPECT_SPECIALIST_KEYS = [
  "orchestrator",
  "market_intelligence",
  "lead_research",
  "company_intelligence",
  "digital_presence",
  "competitor_intelligence",
  "opportunity_scoring",
  "social_selling",
  "growth_learning",
  "quality_assurance"
] as const;

export type ProspectObjective = (typeof PROSPECT_OBJECTIVES)[number];
export type ProspectAutonomyMode = (typeof PROSPECT_AUTONOMY_MODES)[number];
export type ProspectSpecialistKey = (typeof PROSPECT_SPECIALIST_KEYS)[number];
export type ProspectPriority = "low" | "normal" | "high";

export type ProspectTargetProfile = Record<
  string,
  string | number | boolean | null
>;

export interface ProspectMissionRequest {
  title: string;
  brief: string;
  objective: ProspectObjective;
  targetSegment: string | null;
  targetCity: string | null;
  targetState: string | null;
  targetCount: number;
  targetProfile: ProspectTargetProfile;
  autonomyMode: ProspectAutonomyMode;
  priority: ProspectPriority;
}

export interface ProspectPlanStep {
  step_key: string;
  specialist_key: ProspectSpecialistKey;
  step_order: number;
  objective: string;
  requires_evidence: boolean;
  side_effects: [];
}

export interface ProspectMissionPlan {
  version: "1.0";
  objective: ProspectObjective;
  autonomy_mode: ProspectAutonomyMode;
  external_actions_enabled: false;
  steps: ProspectPlanStep[];
}

export interface ProspectSpecialistDefinition {
  key: ProspectSpecialistKey;
  name: string;
  purpose: string;
  responsibilities: string[];
  required_inputs: string[];
  output_contract: string[];
  evidence_required: boolean;
  can_create_external_side_effects: false;
}
