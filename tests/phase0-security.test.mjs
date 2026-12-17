import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

async function source(path) {
  return readFile(new URL("../" + path, import.meta.url), "utf8");
}

test("Phase 0 migration restricts the five reviewed Axon RPCs", async () => {
  const sql = await source("supabase/migrations/20261217131634_axon_phase0_harden_rpc_grants_and_search_path.sql");
  const functions = [
    "axon_client_create_agency",
    "axon_client_get_my_profile",
    "axon_client_is_owner",
    "axon_client_review_delivery",
    "axon_client_update_my_profile"
  ];

  for (const name of functions) {
    assert.match(sql, new RegExp("revoke all on function public\\." + name + "\\("));
    assert.match(sql, new RegExp("grant execute on function public\\." + name + "\\(.*\\) to authenticated, service_role"));
  }

  assert.match(sql, /alter function public\.gerar_token\(integer\) set search_path = pg_catalog/);
  assert.match(sql, /alter function public\.unaccent_simples\(text\) set search_path = pg_catalog/);
  assert.doesNotMatch(sql, /grant execute on all functions/i);
});

test("portal invitations validate the authenticated user and one-time token", async () => {
  const code = await source("supabase/functions/axon-client-invites/index.ts");
  assert.match(code, /request\.headers\.get\("Authorization"\)/);
  assert.match(code, /\.auth\.getUser\(jwt\)/);
  assert.match(code, /crypto\.subtle\.digest\("SHA-256"/);
  assert.match(code, /invite\.used_at/);
  assert.match(code, /invite\.expires_at/);
  assert.match(code, /user\.email\.trim\(\)\.toLowerCase\(\)\s*!==\s*loaded\.invite\.email\.trim\(\)\.toLowerCase\(\)/);
});

test("portal invitation RPCs pin search_path and preserve least-privilege grants", async () => {
  const sql = await source("supabase/migrations/20261217150449_axon_phase0_harden_invitation_rpc_search_path.sql");

  assert.match(sql, /alter function public\.axon_client_claim_my_invitation\(\)\s+set search_path = ''/i);
  assert.match(sql, /alter function public\.axon_client_consume_portal_invite\(text, uuid\)\s+set search_path = ''/i);

  assert.match(sql, /revoke all on function public\.axon_client_claim_my_invitation\(\)\s+from public, anon/i);
  assert.match(sql, /grant execute on function public\.axon_client_claim_my_invitation\(\)\s+to authenticated, service_role/i);
  assert.match(sql, /revoke all on function public\.axon_client_consume_portal_invite\(text, uuid\)\s+from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.axon_client_consume_portal_invite\(text, uuid\)\s+to service_role/i);
});

test("legacy single-client profile RPCs are restricted to service_role", async () => {
  const sql = await source("supabase/migrations/20261217151103_axon_phase0_narrow_legacy_rpc_execution.sql");

  assert.ok(sql.includes("revoke all on function public.axon_client_get_my_profile()"));
  assert.ok(sql.includes("from public, anon, authenticated"));
  assert.ok(sql.includes("grant execute on function public.axon_client_get_my_profile()"));
  assert.ok(sql.includes("revoke all on function public.axon_client_update_my_profile(jsonb)"));
  assert.ok(sql.includes("grant execute on function public.axon_client_update_my_profile(jsonb)"));
});

test("public loyalty RPCs are anonymous-only and signup uses a non-persistent client", async () => {
  const sql = await source("supabase/migrations/20261217151103_axon_phase0_narrow_legacy_rpc_execution.sql");
  const code = await source("src/app/c/[slug]/FormCadastro.tsx");

  for (const rpc of ["loja_publica", "cartao_cliente", "cadastrar_cliente"]) {
    assert.ok(sql.includes("revoke all on function public." + rpc + "("));
    assert.ok(sql.includes("grant execute on function public." + rpc + "("));
  }

  assert.ok(code.includes('import { criarClientePublico } from "@/lib/supabase/publico";'));
  assert.ok(code.includes('await criarClientePublico().rpc("cadastrar_cliente", {'));
  assert.ok(!code.includes('criarCliente().rpc("cadastrar_cliente", {'));
});

test("ad integrations require a verified session for user operations", async () => {
  const code = await source("supabase/functions/axon-client-ads/index.ts");
  assert.match(code, /const authorization = req\.headers\.get\("Authorization"\)/);
  assert.match(code, /userDb\.auth\.getUser\(token\)/);
  assert.match(code, /requireAgencyAdmin\(userDb, agencyId\)/);
  assert.match(code, /axon_client_ads_get_cron_secret/);
  assert.match(code, /constantTimeSecretMatch\(receivedSecret, expectedSecret\)/);
});

test("browser Supabase client only imports the public key", async () => {
  const client = await source("src/lib/supabase/client.ts");
  const config = await source("src/lib/supabase/config.ts");
  assert.match(client, /SUPABASE_KEY/);
  assert.match(config, /sb_publishable_/);
  assert.doesNotMatch(config, /service_role\s*[:=]/i);
  assert.doesNotMatch(config, /NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY/i);
});

test("month-only prospect timestamps are normalized before timestamptz casts", async () => {
  const sql = await source("supabase/migrations/20261216123610_fix_prospect_import_month_timestamps.sql");
  assert.match(sql, /\^\[0-9\]\{4\}-\(0\[1-9\]\|1\[0-2\]\)\$/);
  assert.match(sql, /-01T00:00:00\.000Z/);
  assert.match(sql, /axon_internal_prospect_import_batch/);
  assert.match(sql, /axon_internal_prospect_import_companies/);
});

test("loyalty send RPCs keep campaign ownership within the customer's store", async () => {
  const sql = await source("supabase/migrations/20261217151422_axon_phase0_enforce_loyalty_campaign_tenant_match.sql");

  assert.equal((sql.match(/Campanha não pertence a esta loja\\./g) || []).length, 2);
  assert.equal((sql.match(/and c\\.loja_id = v_loja/g) || []).length, 2);
  assert.equal((sql.match(/p_campanha is not null/g) || []).length, 2);
  assert.match(sql, /p_tipo text default 'campanha'::text/);
});
