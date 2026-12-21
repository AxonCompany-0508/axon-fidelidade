import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

async function source(path) {
  return readFile(new URL("../" + path, import.meta.url), "utf8");
}

test("AXON AI is integrated in the real agency dashboard only", async () => {
  const code = await source("src/app/axon-client/_components/AgencyDashboard.tsx");
  assert.match(code, /import AxonAIChat from "\.\/AxonAIChat"/);
  assert.match(code, /type Section = .*"ai"/);
  assert.match(code, /id: "ai", label: "AXON AI"/);
  assert.match(code, /section === "ai" && <AxonAIChat/);
});

test("AXON AI context resolves the agency from the authenticated server session", async () => {
  const code = await source("src/lib/axon-ai/context.ts");
  assert.match(code, /import "server-only"/);
  assert.match(code, /supabase\.auth\.getUser\(\)/);
  assert.match(code, /\.from\("axon_client_agency_members"\)/);
  assert.match(code, /\.eq\("user_id", user\.id\)/);
  assert.match(code, /\.eq\("id", membership\.agency_id\)/);
});

test("AXON AI read tools remain agency-scoped and read-only", async () => {
  const code = await source("src/lib/axon-ai/tools.ts");
  assert.match(code, /\.eq\("agency_id", agencyId\)/);
  assert.match(code, /get_agency_overview/);
  assert.match(code, /list_clients/);
  assert.match(code, /get_client_context/);
  assert.match(code, /list_campaigns/);
  assert.match(code, /get_campaign_performance/);
  assert.match(code, /list_tasks/);
  assert.match(code, /list_deliveries/);
  assert.doesNotMatch(code, /\.insert\s*\(/);
  assert.doesNotMatch(code, /\.update\s*\(/);
  assert.doesNotMatch(code, /\.delete\s*\(/);
});

test("AXON AI chat endpoint validates origin, feature flag and bounded request body", async () => {
  const route = await source("src/app/api/axon-client/ai/chat/route.ts");
  assert.match(route, /isSameOriginAxonRequest\(request\)/);
  assert.match(route, /AXON_AI_ENABLED !== "true"/);
  assert.match(route, /readBodyWithLimit\(request, 64 \* 1024\)/);
  assert.match(route, /totalBytes > maxBytes/);
  assert.match(route, /axon_ai_submit_message/);
  assert.match(route, /Retry-After/);
  assert.match(route, /axon_ai_save_assistant_message/);
  assert.doesNotMatch(route, /criarClienteAdminAxonAI/);
});

test("AXON AI database draft denies direct browser writes to assistant messages", async () => {
  const sql = await source("supabase/axon-ai/migration.sql");
  assert.match(sql, /alter table public\.axon_ai_conversations enable row level security/i);
  assert.match(sql, /alter table public\.axon_ai_messages enable row level security/i);
  assert.match(sql, /revoke all on table public\.axon_ai_messages from anon, authenticated, PUBLIC/i);
  assert.match(sql, /grant select\s+on table public\.axon_ai_messages to authenticated/i);
  assert.match(sql, /grant select, insert, update\s+on table public\.axon_ai_messages to service_role/i);
  assert.match(sql, /create function public\.axon_ai_submit_message/i);
  assert.match(sql, /pg_catalog\.pg_advisory_xact_lock/i);
  assert.match(sql, /create function public\.axon_ai_save_assistant_message/i);
  assert.match(sql, /grant execute on function public\.axon_ai_save_assistant_message/i);
  assert.doesNotMatch(sql, /grant insert\s+on table public\.axon_ai_messages to authenticated/i);
});
