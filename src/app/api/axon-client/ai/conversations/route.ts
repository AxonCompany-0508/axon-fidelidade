import { NextRequest, NextResponse } from "next/server";
import { getAxonAgencyContext } from "@/lib/axon-ai/context";
import { isSameOriginAxonRequest } from "@/lib/axon-ai/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (process.env.AXON_AI_ENABLED !== "true") {
    return NextResponse.json({ error: "AXON AI está desativado neste ambiente." }, { status: 503 });
  }
  const context = await getAxonAgencyContext();
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });

  const conversationId = request.nextUrl.searchParams.get("id");
  if (conversationId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(conversationId)) {
    return NextResponse.json({ error: "Identificador de conversa inválido." }, { status: 400 });
  }
  if (conversationId) {
    const { data: conversation, error: conversationError } = await context.supabase
      .from("axon_ai_conversations")
      .select("id")
      .eq("id", conversationId)
      .eq("agency_id", context.agencyId)
      .eq("user_id", context.user.id)
      .maybeSingle();

    if (conversationError) {
      console.error("[AXON AI] Falha ao validar conversa:", conversationError.message);
      return NextResponse.json({ error: "Não foi possível abrir esta conversa." }, { status: 500 });
    }
    if (!conversation) return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });

    const { data: messages, error: messagesError } = await context.supabase
      .from("axon_ai_messages")
      .select("message_id,role,parts,created_at")
      .eq("conversation_id", conversationId)
      .eq("agency_id", context.agencyId)
      .eq("user_id", context.user.id)
      .order("created_at", { ascending: false })
      .limit(60);

    if (messagesError) {
      console.error("[AXON AI] Falha ao carregar mensagens:", messagesError.message);
      return NextResponse.json({ error: "Não foi possível carregar o histórico." }, { status: 500 });
    }

    return NextResponse.json({
      messages: (messages ?? []).reverse().map((message) => ({
        id: message.message_id,
        role: message.role,
        parts: message.parts,
        createdAt: message.created_at
      }))
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const { data, error } = await context.supabase
    .from("axon_ai_conversations")
    .select("id,title,created_at,updated_at")
    .eq("agency_id", context.agencyId)
    .eq("user_id", context.user.id)
    .order("updated_at", { ascending: false })
    .limit(30);

  if (error) {
    console.error("[AXON AI] Falha ao listar conversas:", error.message);
    return NextResponse.json({ error: "Não foi possível carregar suas conversas." }, { status: 500 });
  }

  return NextResponse.json({ conversations: data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  if (!isSameOriginAxonRequest(request)) {
    return NextResponse.json({ error: "Origem da solicitação não autorizada." }, { status: 403 });
  }
  if (process.env.AXON_AI_ENABLED !== "true") {
    return NextResponse.json({ error: "AXON AI está desativado neste ambiente." }, { status: 503 });
  }
  const context = await getAxonAgencyContext();
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });

  const { data, error } = await context.supabase
    .from("axon_ai_conversations")
    .insert({
      agency_id: context.agencyId,
      user_id: context.user.id,
      title: "Nova conversa"
    })
    .select("id,title,created_at,updated_at")
    .single();

  if (error || !data) {
    console.error("[AXON AI] Falha ao criar conversa:", error?.message);
    return NextResponse.json({ error: "Não foi possível iniciar uma conversa." }, { status: 500 });
  }

  return NextResponse.json({ conversation: data }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}
