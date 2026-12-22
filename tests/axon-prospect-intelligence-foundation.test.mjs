import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

async function source(path) {
  return readFile(new URL("../" + path, import.meta.url), "utf8");
}

test("prospect intelligence schema is additive and owner-only", async () => {
  const sql = await source("supabase/migrations/20261222110000_axon_prospect_intelligence_core.sql");
  for (const table of [
    "axon_internal_prospect_missions",
    "axon_internal_prospect_runs",
    "axon_internal_prospect_run_steps",
    "axon_internal_prospect_evidence",
    "axon_internal_prospect_company_intelligence",
    "axon_internal_prospect_approvals",
    "axon_internal_prospect_learnings"
  ]) {
    assert.match(sql, new RegExp("create table if not exists public\\." + table));
    assert.match(sql, new RegExp("alter table public\\." + table + " enable row level security"));
    assert.match(sql, new RegExp(table + "_owner_only"));
  }
  assert.match(sql, /public\.axon_client_is_owner\(agency_id\)/);
  assert.match(sql, /revoke all on public\.axon_internal_prospect_missions[\s\S]*from anon/i);
  assert.match(sql, /foreign key \(lead_id, agency_id\)[\s\S]*axon_internal_prospect_leads\(id, agency_id\)/);
});

test("mission creation is atomic and derives the creator from the Supabase session", async () => {
  const sql = await source("supabase/migrations/20261222110000_axon_prospect_intelligence_core.sql");
  assert.match(sql, /create or replace function public\.axon_internal_prospect_create_mission/i);
  assert.match(sql, /v_user_id uuid := auth\.uid\(\)/);
  assert.match(sql, /if not public\.axon_client_is_owner\(p_agency_id\)/);
  assert.match(sql, /insert into public\.axon_internal_prospect_missions/i);
  assert.match(sql, /insert into public\.axon_internal_prospect_runs/i);
  assert.match(sql, /insert into public\.axon_internal_prospect_run_steps/i);
  assert.match(sql, /grant execute on function public\.axon_internal_prospect_create_mission/i);
  assert.match(sql, /v_step_count < 3 or v_step_count > 15/);
});

test("server context resolves the owner agency from the authenticated session", async () => {
  const context = await source("src/lib/axon-prospect/context.ts");
  assert.match(context, /import "server-only"/);
  assert.match(context, /supabase\.auth\.getUser\(\)/);
  assert.match(context, /\.eq\("user_id", user\.id\)/);
  assert.match(context, /\.eq\("role", "owner"\)/);
  assert.match(context, /\.eq\("id", membership\.agency_id\)/);
  assert.doesNotMatch(context, /agencyId\s*:\s*string/);
});

test("mission API validates same-origin, bounded payloads and ignores client agency ids", async () => {
  const route = await source("src/app/api/axon-client/prospect-intelligence/missions/route.ts");
  assert.match(route, /isSameOriginAxonRequest\(request\)/);
  assert.match(route, /MAX_BODY_BYTES/);
  assert.match(route, /getAxonProspectContext\(\)/);
  assert.match(route, /validateProspectMission\(body\)/);
  assert.match(route, /createProspectMission\(context, validation\.value\)/);
  assert.doesNotMatch(route, /body\.agencyId|body\.agency_id/);
});

test("every specialist has an explicit bounded contract", async () => {
  const registry = await source("src/lib/axon-prospect/specialists.ts");
  assert.match(registry, /PROSPECT_SPECIALISTS/);
  assert.match(registry, /required_inputs/);
  assert.match(registry, /output_contract/);
  assert.match(registry, /can_create_external_side_effects: false/);
  assert.match(registry, /quality_assurance/);
  assert.match(registry, /social_selling/);
});

test("the deterministic planner never enables external side effects", async () => {
  const planner = await source("src/lib/axon-prospect/planner.ts");
  assert.match(planner, /buildProspectMissionPlan/);
  assert.match(planner, /external_actions_enabled: false/);
  assert.match(planner, /side_effects: \[\]/);
  assert.match(planner, /quality_gate/);
  assert.match(planner, /targetCount > 200/);
});

test("architecture documentation is explicit about the current execution boundary", async () => {
  const docs = await source("docs/axon-prospect-intelligence-architecture.md");
  assert.match(docs, /does \*\*not\*\* yet execute a background research worker/);
  assert.match(docs, /Evidence before claims/);
  assert.match(docs, /Social-selling standard/);
  assert.match(docs, /Autonomy and approval policy/);
});


test("the owner CRM exposes a mission-planning surface without replacing the existing pipeline", async () => {
  const crm = await source("src/app/axon-client/_components/OwnerProspectingCRM.tsx");
  const consoleFile = await source("src/app/axon-client/_components/OwnerProspectIntelligence.tsx");
  assert.match(crm, /OwnerProspectIntelligence/);
  assert.match(crm, /setView\("intelligence"\)/);
  assert.match(consoleFile, /POST/);
  assert.match(consoleFile, /prospect-intelligence\/missions/);
  assert.match(consoleFile, /Nenhuma mensagem, publicação ou ação externa é executada/);
  assert.match(consoleFile, /Criar missão e gerar plano/);
});
