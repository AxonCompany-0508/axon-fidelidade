import { NextRequest, NextResponse } from "next/server";
import { getAxonAgencyContext } from "@/lib/axon-ai/context";
import { isSameOriginAxonRequest } from "@/lib/axon-ai/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EDIT_ROLES = new Set(["owner", "admin", "manager"]);
const CATEGORIES = new Set(["briefing", "offer", "audience", "strategy", "campaign", "report", "meeting", "process", "general"]);
const PROFILE_FIELDS = [
  "business_summary", "products_services", "price_range", "audience", "service_area",
  "positioning", "objectives", "qualification_rules", "exclusions", "success_metrics", "tone_of_voice"
] as const;

function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status, headers: { "Cache-Control": "private, no-store" } });
}

function splitIntoChunks(value: string, size = 2200, overlap = 220) {
  const normalized = value.replace(/\r\n?/g, "\n").replace(/[\t ]+/g, " ").trim();
  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + size, normalized.length);
    if (end < normalized.length) {
      const boundary = Math.max(normalized.lastIndexOf("\n", end), normalized.lastIndexOf(". ", end), normalized.lastIndexOf(" ", end));
      if (boundary > start + Math.floor(size * 0.65)) end = boundary + 1;
    }
    const chunk = normalized.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= normalized.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

async function getContext(request: NextRequest, requireSameOrigin = false) {
  if (requireSameOrigin && !isSameOriginAxonRequest(request)) {
    return { response: jsonError("Origem da solicitação não autorizada.", 403) } as const;
  }
  const context = await getAxonAgencyContext();
  if (!context.ok) return { response: jsonError(context.error, context.status) } as const;
  return { context } as const;
}

function canEdit(role: string) {
  return EDIT_ROLES.has(role);
}

async function validateClient(context: Awaited<ReturnType<typeof getAxonAgencyContext>> & { ok: true }, clientId: unknown) {
  if (clientId === null || clientId === undefined || clientId === "") return { ok: true as const, clientId: null };
  if (typeof clientId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clientId)) {
    return { ok: false as const };
  }
  const { data, error } = await context.supabase.from("axon_client_clients")
    .select("id").eq("agency_id", context.agencyId).eq("id", clientId).maybeSingle();
  if (error || !data) return { ok: false as const };
  return { ok: true as const, clientId };
}

export async function GET(request: NextRequest) {
  const resolved = await getContext(request);
  if ("response" in resolved) return resolved.response;
  const { context } = resolved;
  const clientId = request.nextUrl.searchParams.get("clientId");
  const validated = await validateClient(context, clientId);
  if (!validated.ok) return jsonError("Cliente inválido ou não vinculado a esta agência.", 404);

  let sourceQuery = context.supabase.from("axon_ai_knowledge_sources")
    .select("id,client_id,title,category,source_type,status,verification_status,source_date,metadata,created_at,updated_at")
    .eq("agency_id", context.agencyId).order("created_at", { ascending: false }).limit(100);
  let learningQuery = context.supabase.from("axon_ai_learning_events")
    .select("id,client_id,event_type,title,observation,evidence,outcome,status,created_at,approved_at")
    .eq("agency_id", context.agencyId).order("created_at", { ascending: false }).limit(60);
  let profileQuery = context.supabase.from("axon_ai_client_profiles")
    .select("client_id,profile,updated_at").eq("agency_id", context.agencyId);
  if (validated.clientId) {
    sourceQuery = sourceQuery.eq("client_id", validated.clientId);
    learningQuery = learningQuery.eq("client_id", validated.clientId);
    profileQuery = profileQuery.eq("client_id", validated.clientId);
  }
  const [clients, sources, learning, profiles] = await Promise.all([
    context.supabase.from("axon_client_clients").select("id,name,company_name,status")
      .eq("agency_id", context.agencyId).order("company_name", { ascending: true }).limit(200),
    sourceQuery, learningQuery, profileQuery
  ]);
  for (const [label, result] of [["clientes", clients], ["fontes", sources], ["aprendizados", learning], ["perfis", profiles]] as const) {
    if (result.error) {
      console.error(`[AXON KNOWLEDGE] Falha ao carregar ${label}:`, result.error.message);
      return jsonError("Não foi possível carregar a base de conhecimento.", 500);
    }
  }
  return NextResponse.json({
    clients: clients.data ?? [],
    sources: sources.data ?? [],
    learningEvents: learning.data ?? [],
    profiles: profiles.data ?? []
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const resolved = await getContext(request, true);
  if ("response" in resolved) return resolved.response;
  const { context } = resolved;
  if (!canEdit(context.role)) return jsonError("Somente owner, admin ou manager pode alimentar a base de conhecimento.", 403);

  const length = Number(request.headers.get("content-length") || 0);
  if (length > 300_000) return jsonError("Conteúdo acima do limite de 250 KB.", 413);
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return jsonError("Corpo da solicitação inválido.");
  }

  const client = await validateClient(context, body.clientId);
  if (!client.ok) return jsonError("Cliente inválido ou não vinculado a esta agência.", 404);

  if (body.action === "source") {
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 180) : "";
    const content = typeof body.content === "string" ? body.content.trim() : "";
    const category = typeof body.category === "string" && CATEGORIES.has(body.category) ? body.category : "general";
    const fileName = typeof body.fileName === "string" ? body.fileName.slice(0, 180) : null;
    if (title.length < 2) return jsonError("Informe um título com pelo menos 2 caracteres.");
    if (!content || content.length > 250_000) return jsonError("O conteúdo deve ter entre 1 e 250.000 caracteres.");
    const chunks = splitIntoChunks(content);
    if (!chunks.length) return jsonError("Não foi encontrado texto legível para indexar.");
    const { data: source, error: sourceError } = await context.supabase.from("axon_ai_knowledge_sources")
      .insert({
        agency_id: context.agencyId, client_id: client.clientId, title, category,
        source_type: fileName ? "document" : "note", content_text: content,
        metadata: fileName ? { original_file_name: fileName } : {},
        created_by: context.user.id
      })
      .select("id,title,client_id,category,status,verification_status,created_at")
      .single();
    if (sourceError || !source) {
      console.error("[AXON KNOWLEDGE] Falha ao salvar fonte:", sourceError?.message);
      return jsonError("Não foi possível salvar este material.", 500);
    }
    const rows = chunks.map((chunk, index) => ({
      source_id: source.id, agency_id: context.agencyId, client_id: client.clientId,
      chunk_index: index, content: chunk, metadata: { title, category }
    }));
    const { error: chunkError } = await context.supabase.from("axon_ai_knowledge_chunks").insert(rows);
    if (chunkError) {
      console.error("[AXON KNOWLEDGE] Falha ao indexar conteúdo:", chunkError.message);
      await context.supabase.from("axon_ai_knowledge_sources").delete().eq("id", source.id).eq("agency_id", context.agencyId);
      return jsonError("O material não foi indexado; tente novamente com um texto menor.", 500);
    }
    return NextResponse.json({ source, chunks: chunks.length }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  }

  if (body.action === "profile") {
    if (!client.clientId) return jsonError("Selecione um cliente para salvar o perfil estratégico.");
    const incoming = body.profile && typeof body.profile === "object" && !Array.isArray(body.profile)
      ? body.profile as Record<string, unknown> : {};
    const profile: Record<string, string> = {};
    for (const field of PROFILE_FIELDS) {
      const value = incoming[field];
      profile[field] = typeof value === "string" ? value.trim().slice(0, 3000) : "";
    }
    const { data, error } = await context.supabase.from("axon_ai_client_profiles").upsert({
      agency_id: context.agencyId, client_id: client.clientId, profile, updated_by: context.user.id, updated_at: new Date().toISOString()
    }, { onConflict: "agency_id,client_id" }).select("client_id,profile,updated_at").single();
    if (error || !data) {
      console.error("[AXON KNOWLEDGE] Falha ao salvar perfil:", error?.message);
      return jsonError("Não foi possível salvar o perfil estratégico.", 500);
    }
    return NextResponse.json({ profile: data }, { headers: { "Cache-Control": "private, no-store" } });
  }

  if (body.action === "learning") {
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 180) : "";
    const observation = typeof body.observation === "string" ? body.observation.trim().slice(0, 8000) : "";
    const evidence = typeof body.evidence === "string" ? body.evidence.trim().slice(0, 8000) : null;
    const eventType = ["insight", "hypothesis", "experiment", "outcome"].includes(String(body.eventType)) ? String(body.eventType) : "insight";
    if (title.length < 2 || observation.length < 3) return jsonError("Informe o título e a observação do aprendizado.");
    const { data, error } = await context.supabase.from("axon_ai_learning_events").insert({
      agency_id: context.agencyId, client_id: client.clientId, event_type: eventType,
      title, observation, evidence, status: "pending", created_by: context.user.id
    }).select("id,title,client_id,event_type,observation,evidence,status,created_at").single();
    if (error || !data) {
      console.error("[AXON KNOWLEDGE] Falha ao registrar aprendizado:", error?.message);
      return jsonError("Não foi possível registrar este aprendizado.", 500);
    }
    return NextResponse.json({ learningEvent: data }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  }

  return jsonError("Ação de conhecimento desconhecida.");
}

export async function PATCH(request: NextRequest) {
  const resolved = await getContext(request, true);
  if ("response" in resolved) return resolved.response;
  const { context } = resolved;
  if (!canEdit(context.role)) return jsonError("Somente owner, admin ou manager pode validar a base de conhecimento.", 403);
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; } catch { return jsonError("Corpo inválido."); }

  if (body.action === "verify_source" || body.action === "archive_source") {
    const sourceId = typeof body.sourceId === "string" ? body.sourceId : "";
    if (!/^[0-9a-f-]{36}$/i.test(sourceId)) return jsonError("Fonte inválida.");
    const patch = body.action === "verify_source"
      ? { verification_status: body.verified === false ? "unverified" : "verified", updated_at: new Date().toISOString() }
      : { status: body.archived === false ? "active" : "archived", updated_at: new Date().toISOString() };
    const { data, error } = await context.supabase.from("axon_ai_knowledge_sources").update(patch)
      .eq("id", sourceId).eq("agency_id", context.agencyId)
      .select("id,status,verification_status").maybeSingle();
    if (error || !data) return jsonError("Não foi possível atualizar esta fonte.", 500);
    return NextResponse.json({ source: data }, { headers: { "Cache-Control": "private, no-store" } });
  }

  if (body.action === "learning_status") {
    const id = typeof body.id === "string" ? body.id : "";
    const status = body.status === "approved" || body.status === "rejected" ? body.status : "";
    if (!/^[0-9a-f-]{36}$/i.test(id) || !status) return jsonError("Aprendizado ou status inválido.");
    const patch = status === "approved"
      ? { status, approved_by: context.user.id, approved_at: new Date().toISOString(), updated_at: new Date().toISOString() }
      : { status, approved_by: null, approved_at: null, updated_at: new Date().toISOString() };
    const { data, error } = await context.supabase.from("axon_ai_learning_events").update(patch)
      .eq("id", id).eq("agency_id", context.agencyId)
      .select("id,status,approved_at").maybeSingle();
    if (error || !data) return jsonError("Não foi possível atualizar o aprendizado.", 500);
    return NextResponse.json({ learningEvent: data }, { headers: { "Cache-Control": "private, no-store" } });
  }
  return jsonError("Ação de atualização desconhecida.");
}
