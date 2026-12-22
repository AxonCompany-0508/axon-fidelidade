import { NextRequest, NextResponse } from "next/server";
import { getAxonProspectContext } from "@/lib/axon-prospect/context";
import { createProspectMission, listProspectMissions } from "@/lib/axon-prospect/repository";
import { validateProspectMission } from "@/lib/axon-prospect/planner";
import { isSameOriginAxonRequest } from "@/lib/axon-ai/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 24 * 1024;

export async function GET(request: NextRequest) {
  if (!isSameOriginAxonRequest(request)) {
    return NextResponse.json({ error: "Origem da solicitação não autorizada." }, { status: 403 });
  }

  const context = await getAxonProspectContext();
  if (!context.ok) {
    return NextResponse.json({ error: context.error }, { status: context.status });
  }

  try {
    const limitValue = Number(request.nextUrl.searchParams.get("limit") || 25);
    const missions = await listProspectMissions(context, Number.isFinite(limitValue) ? limitValue : 25);
    return NextResponse.json({ missions });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao carregar as missões.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginAxonRequest(request)) {
    return NextResponse.json({ error: "Origem da solicitação não autorizada." }, { status: 403 });
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "A solicitação excede o tamanho permitido." }, { status: 413 });
  }

  const context = await getAxonProspectContext();
  if (!context.ok) {
    return NextResponse.json({ error: context.error }, { status: context.status });
  }

  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "A solicitação excede o tamanho permitido." }, { status: 413 });
    }

    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "O corpo da solicitação não contém JSON válido." }, { status: 400 });
    }

    const validation = validateProspectMission(body);
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const result = await createProspectMission(context, validation.value);
    return NextResponse.json({ mission: result }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao criar a missão.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
