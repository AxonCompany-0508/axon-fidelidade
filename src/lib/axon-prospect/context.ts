import "server-only";

import { criarClienteServidor } from "@/lib/supabase/server";

/**
 * Resolves the AXON PROSPECT workspace exclusively from the authenticated
 * server-side session. Agency IDs supplied by the browser are never trusted.
 */
export async function getAxonProspectContext() {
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
    .eq("role", "owner")
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    console.error("[AXON PROSPECT] Falha ao validar proprietário:", membershipError.message);
    return { ok: false as const, status: 500, error: "Não foi possível validar o acesso à inteligência comercial." };
  }

  if (!membership) {
    return { ok: false as const, status: 403, error: "O AXON PROSPECT está disponível somente para o proprietário da agência." };
  }

  const { data: agency, error: agencyError } = await supabase
    .from("axon_client_agencies")
    .select("id,name,status")
    .eq("id", membership.agency_id)
    .eq("status", "active")
    .maybeSingle();

  if (agencyError || !agency) {
    console.error("[AXON PROSPECT] Agência indisponível:", agencyError?.message);
    return { ok: false as const, status: 403, error: "Não foi possível confirmar o espaço de trabalho ativo da Axon." };
  }

  return {
    ok: true as const,
    supabase,
    user,
    agencyId: agency.id,
    agencyName: agency.name,
    role: "owner" as const
  };
}

export type AxonProspectContext = Extract<
  Awaited<ReturnType<typeof getAxonProspectContext>>,
  { ok: true }
>;
