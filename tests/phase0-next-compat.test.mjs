import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

async function source(path) {
  return readFile(new URL("../" + path, import.meta.url), "utf8");
}

test("server-side Supabase client awaits Next request cookies", async () => {
  const helper = await source("src/lib/supabase/server.ts");
  assert.match(helper, /export async function criarClienteServidor\(/);
  assert.match(helper, /await cookies\(\)/);

  const callers = [
    "src/app/axon-client/page.tsx",
    "src/app/axon-client/portal/page.tsx",
    "src/app/nova-loja/page.tsx",
    "src/app/painel/avaliacoes/page.tsx",
    "src/app/painel/clientes/page.tsx",
    "src/app/painel/page.tsx",
    "src/app/painel/qrcode/page.tsx",
    "src/app/painel/reativacao/page.tsx",
    "src/app/painel/resultados/page.tsx",
    "src/app/api/axon-client/prospect-company/route.ts",
    "src/app/api/axon-client/prospect-search/route.ts",
    "src/lib/loja.ts"
  ];

  for (const filePath of callers) {
    const code = await source(filePath);
    assert.match(code, /await criarClienteServidor\(/, filePath + " must await the async server client");
  }
});

test("dynamic App Router pages resolve params and searchParams asynchronously", async () => {
  const checks = [
    ["src/app/app/axon-client/[section]/page.tsx", /params: Promise<\{ section: string \}>/, /await params/],
    ["src/app/app/axon-client/portal/[section]/page.tsx", /params: Promise<\{ section: string \}>/, /await params/],
    ["src/app/c/[slug]/page.tsx", /params: Promise<\{ slug: string \}>/, /await Promise\.all\(\[params, searchParams\]\)/],
    ["src/app/c/[slug]/[token]/page.tsx", /params: Promise<\{ token: string \}>/, /await params/],
    ["src/app/painel/resultados/page.tsx", /searchParams: Promise<\{ p\?: string \}>/, /await searchParams/],
    ["src/app/axon-client/portal/page.tsx", /searchParams\?: Promise<PortalSearchParams>/, /await searchParams/]
  ];

  for (const [filePath, typePattern, awaitPattern] of checks) {
    const code = await source(filePath);
    assert.match(code, typePattern, filePath + " must declare async request parameters");
    assert.match(code, awaitPattern, filePath + " must await request parameters");
  }
});

test("RLS policy consolidation preserves both client and staff message paths", async () => {
  const migration = await source("supabase/migrations/20261217133037_axon_phase0_rls_initplan_and_policy_consolidation.sql");
  assert.match(migration, /public\.axon_client_is_client\(client_id, agency_id\)/);
  assert.match(migration, /sender_type = 'client'/);
  assert.match(migration, /is_internal = false/);
  assert.match(migration, /public\.axon_client_is_member\(agency_id\)/);
  assert.match(migration, /sender_type = 'staff'/);
  assert.match(migration, /drop policy if exists axc_messages_insert_client/i);
  assert.match(migration, /drop policy if exists axc_messages_insert_staff/i);
});

test("RLS identity lookups use statement-level initplans in Phase 0", async () => {
  const migration = await source("supabase/migrations/20261217133109_axon_phase0_rls_auth_initplan.sql");
  assert.equal((migration.match(/\(select auth\.uid\(\)\)/g) || []).length, 8);
  assert.match(migration, /alter policy axc_deliveries_insert/);
  assert.match(migration, /alter policy axc_conversation_state_update/);
});
