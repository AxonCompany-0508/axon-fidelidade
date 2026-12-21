import "server-only";

import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./config";

/**
 * Cliente privilegiado exclusivamente para persistência de respostas do AXON AI.
 * Nunca importar em Client Components ou expor a chave em variáveis NEXT_PUBLIC_*.
 * As consultas do agente continuam usando o cliente autenticado do usuário + RLS.
 */
export function criarClienteAdminAxonAI() {
  const secretKey =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!secretKey) {
    throw new Error(
      "Configure SUPABASE_SECRET_KEY (ou SUPABASE_SERVICE_ROLE_KEY legado) no ambiente de servidor."
    );
  }

  return createClient(SUPABASE_URL, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false
    }
  });
}
