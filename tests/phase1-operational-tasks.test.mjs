import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

async function source(path) {
  return readFile(new URL("../" + path, import.meta.url), "utf8");
}

test("operational task migration defines tenant-scoped tasks and indexes", async () => {
  const sql = await source("supabase/migrations/20261217190000_axon_phase1_tasks_operational_core.sql");
  assert.match(sql, /create table public\.axon_client_tasks/i);
  assert.match(sql, /foreign key \(client_id, agency_id\)/i);
  assert.match(sql, /visibility in \('internal', 'client'\)/i);
  assert.match(sql, /status in \('todo', 'in_progress', 'waiting', 'done', 'cancelled'\)/i);
  assert.match(sql, /axon_client_tasks_client_visibility_status_due_idx/i);
  assert.match(sql, /alter table public\.axon_client_tasks enable row level security/i);
});

test("task policies keep internal tasks hidden from client memberships", async () => {
  const sql = await source("supabase/migrations/20261217190000_axon_phase1_tasks_operational_core.sql");
  assert.match(sql, /axon_client_tasks_select[\s\S]*?axon_client_is_member\(agency_id\)/i);
  assert.match(sql, /visibility = 'client'[\s\S]*?axon_client_is_client\(client_id, agency_id\)/i);
  assert.match(sql, /axon_client_tasks_insert[\s\S]*?created_by = \(select auth\.uid\(\)\)/i);
  assert.match(sql, /axon_client_tasks_delete[\s\S]*?axon_client_is_admin\(agency_id\)/i);
});

test("client task status RPC validates task visibility and membership", async () => {
  const sql = await source("supabase/migrations/20261217190000_axon_phase1_tasks_operational_core.sql");
  assert.match(sql, /create or replace function public\.axon_client_update_my_task_status/i);
  assert.match(sql, /t\.visibility = 'client'/i);
  assert.match(sql, /public\.axon_client_is_client\(t\.client_id, t\.agency_id\)/i);
  assert.match(sql, /p_status not in \('todo', 'in_progress', 'waiting', 'done'\)/i);
  assert.match(sql, /grant execute on function public\.axon_client_update_my_task_status\(uuid, text\)[\s\S]*?to authenticated, service_role/i);
});

test("agency dashboard exposes the operational task workspace", async () => {
  const code = await source("src/app/axon-client/_components/AgencyDashboard.tsx");
  assert.match(code, /type Section = .*"tasks"/);
  assert.match(code, /label: "Tarefas"/);
  assert.match(code, /<TasksWorkspace\\s+mode="agency"/);
  assert.match(code, /section === "tasks"/);
});

test("client portal exposes only the shared task workspace", async () => {
  const code = await source("src/app/axon-client/_components/ClientPortalDashboard.tsx");
  const component = await source("src/app/axon-client/_components/TasksWorkspace.tsx");
  assert.match(code, /type Tab = .*"tasks"/);
  assert.match(code, /label: "Tarefas"/);
  assert.match(code, /<TasksWorkspace mode="client"/);
  assert.match(component, /\.eq\("visibility", "client"\)/);
  assert.match(component, /rpc\("axon_client_update_my_task_status"/);
});

test("task component records agency ownership and client visibility independently", async () => {
  const code = await source("src/app/axon-client/_components/TasksWorkspace.tsx");
  assert.match(code, /agency_id: props\.agencyId/);
  assert.match(code, /client_id: form\.clientId/);
  assert.match(code, /visibility: form\.visibility/);
  assert.match(code, /created_by: props\.userId/);
  assert.match(code, /source_module: "manual"/);
});
