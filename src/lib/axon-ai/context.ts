import "server-only";

import { criarClienteServidor } from "@/lib/supabase/server";

/**
 * Resolve a identidade exclusivamente a partir da sessão Supabase do servidor.
 * Não aceite agencyId enviado pelo navegador para escolher o escopo do agente.
 */
export async function getAxonAgencyContext() {
  const supabase = await criarClienteServidor();

  const {
    data: { user },
    error: authError
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false as const, status: 401, error: "Sessão expirada. Entre novamente." };
  }

  const { data: membership, error: membershipError } = await supabase
    .from("axon_client_agency_members")
    .select("agency_id,role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    console.error("[AXON AI] Falha ao validar vínculo da agência:", membershipError.message);
    return { ok: false as const, status: 500, error: "Não foi possível validar seu acesso à agência." };
  }

  if (!membership) {
    return { ok: false as const, status: 403, error: "O AXON AI está disponível somente no ambiente interno da agência." };
  }

  const { data: agency, error: agencyError } = await supabase
    .from("axon_client_agencies")
    .select("id,name")
    .eq("id", membership.agency_id)
    .maybeSingle();

  if (agencyError || !agency) {
    console.error("[AXON AI] Não foi possível carregar a agência:", agencyError?.message);
    return { ok: false as const, status: 403, error: "Não foi possível confirmar o espaço de trabalho da agência." };
  }

  return {
    ok: true as const,
    supabase,
    user,
    agencyId: agency.id,
    agencyName: agency.name,
    role: membership.role
  };
}

export type AxonAgencyContext = Extract<Awaited<ReturnType<typeof getAxonAgencyContext>>, { ok: true }>;
