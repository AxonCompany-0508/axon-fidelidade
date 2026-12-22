import "server-only";

import type { AxonProspectContext } from "./context";
import { buildProspectMissionPlan } from "./planner";
import type { ProspectMissionRequest } from "./types";

export async function listProspectMissions(
  context: AxonProspectContext,
  limit = 25
) {
  const safeLimit = Math.min(100, Math.max(1, Math.trunc(limit)));

  const { data, error } = await context.supabase
    .from("axon_internal_prospect_missions")
    .select("id,title,brief,objective,target_segment,target_city,target_state,target_count,autonomy_mode,priority,status,created_at,updated_at,started_at,completed_at")
    .eq("agency_id", context.agencyId)
    .order("created_at", { ascending: false })
    .limit(safeLimit);

  if (error) {
    console.error("[AXON PROSPECT] Falha ao listar missões:", error.message);
    throw new Error("Não foi possível carregar as missões comerciais.");
  }

  const missions = data ?? [];
  if (missions.length === 0) return [];

  const missionIds = missions.map((mission: { id: string }) => mission.id);
  const { data: runs, error: runsError } = await context.supabase
    .from("axon_internal_prospect_runs")
    .select("id,mission_id,status,plan,created_at")
    .eq("agency_id", context.agencyId)
    .in("mission_id", missionIds)
    .order("created_at", { ascending: false });

  if (runsError) {
    console.error("[AXON PROSPECT] Falha ao carregar execuções:", runsError.message);
    throw new Error("Não foi possível carregar os planos das missões.");
  }

  const latestByMission = new Map<string, { id: string; mission_id: string; status: string; plan: unknown; created_at: string }>();
  for (const run of runs ?? []) {
    if (!latestByMission.has(run.mission_id)) latestByMission.set(run.mission_id, run);
  }

  return missions.map((mission: { id: string }) => ({
    ...mission,
    latest_run: latestByMission.get(mission.id) ?? null
  }));
}

export async function createProspectMission(
  context: AxonProspectContext,
  mission: ProspectMissionRequest
) {
  const plan = buildProspectMissionPlan(mission);

  const { data, error } = await context.supabase.rpc(
    "axon_internal_prospect_create_mission",
    {
      p_agency_id: context.agencyId,
      p_title: mission.title,
      p_brief: mission.brief,
      p_objective: mission.objective,
      p_target_segment: mission.targetSegment,
      p_target_city: mission.targetCity,
      p_target_state: mission.targetState,
      p_target_count: mission.targetCount,
      p_target_profile: mission.targetProfile,
      p_autonomy_mode: mission.autonomyMode,
      p_priority: mission.priority,
      p_plan: plan.steps
    }
  );

  if (error) {
    console.error("[AXON PROSPECT] Falha ao persistir missão:", error.message);
    throw new Error("Não foi possível criar a missão. Revise os dados e tente novamente.");
  }

  return {
    ...(data as Record<string, unknown>),
    plan
  };
}
