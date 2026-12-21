import "server-only";

import type { NextRequest } from "next/server";

/**
 * Bloqueia POSTs iniciados por origens diferentes. Os endpoints do AXON AI
 * são chamados pelo painel web autenticado e devem receber Origin explícito.
 */
export function isSameOriginAxonRequest(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    return new URL(origin).origin === request.nextUrl.origin;
  } catch {
    return false;
  }
}
