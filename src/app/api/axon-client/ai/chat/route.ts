import { createAgentUIStreamResponse, type UIMessage } from "ai";
import { NextRequest, NextResponse } from "next/server";
import { getAxonAgencyContext } from "@/lib/axon-ai/context";
import { createAxonCoreAgent } from "@/lib/axon-ai/agent";
import { isSameOriginAxonRequest } from "@/lib/axon-ai/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function readBodyWithLimit(request: NextRequest, maxBytes: number) {
  const reader = request.body?.getReader();
  if (!reader) return { tooLarge: false, text: "" };

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { tooLarge: true, text: "" };
      }
      chunks.push(value);
    }
  } finally {
    try { reader.releaseLock(); } catch { /* reader may already be cancelled */ }
  }

  return {
    tooLarge: false,
    text: Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8")
  };
}

function extractText(message: unknown) {
  if (!message || typeof message !== "object") return "";
  const parts = (message as { parts?: unknown }).parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .filter((part): part is { type: "text"; text: string } => Boolean(part) && typeof part === "object" && (part as { type?: unknown }).type === "text" && typeof (part as { text?: unknown }).text === "string")
    .map((part) => part.text)
    .join("\n")
    .trim();
}

export async function POST(request: NextRequest) {
  if (!isSameOriginAxonRequest(request)) {
    return NextResponse.json({ error: "Origem da solicitação não autorizada." }, { status: 403 });
  }
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ error: "Content-Type inválido." }, { status: 415 });
  }
  if (process.env.AXON_AI_ENABLED !== "true") {
    return NextResponse.json({ error: "AXON AI está desativado neste ambiente." }, { status: 503 });
  }

  const context = await getAxonAgencyContext();
  if (!context.ok) return NextResponse.json({ error: context.error }, { status: context.status });

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader && /^\d+$/.test(contentLengthHeader) && Number(contentLengthHeader) > 64 * 1024) {
    return NextResponse.json({ error: "Solicitação muito grande." }, { status: 413 });
  }

  let body: { conversationId?: unknown; message?: unknown };
  try {
    const boundedBody = await readBodyWithLimit(request, 64 * 1024);
    if (boundedBody.tooLarge) {
      return NextResponse.json({ error: "Solicitação muito grande." }, { status: 413 });
    }
    const parsed: unknown = JSON.parse(boundedBody.text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Corpo da solicitação inválido." }, { status: 400 });
    }
    body = parsed as { conversationId?: unknown; message?: unknown };
  } catch {
    return NextResponse.json({ error: "Corpo da solicitação inválido." }, { status: 400 });
  }

  const conversationId = typeof body.conversationId === "string" ? body.conversationId : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(conversationId)) {
    return NextResponse.json({ error: "Conversa inválida. Inicie uma nova conversa." }, { status: 400 });
  }
  // O browser envia apenas a mensagem atual. O histórico completo e as respostas
  // anteriores são recuperados do banco pelo servidor, sem confiar em payload local.
  const currentMessage = body.message as { id?: unknown; role?: unknown; parts?: unknown } | undefined;
  if (currentMessage?.role !== "user") {
    return NextResponse.json({ error: "Envie uma mensagem válida do usuário." }, { status: 400 });
  }
  const text = extractText(currentMessage);
  if (!text || text.length > 4000 || text.includes("\u0000")) {
    return NextResponse.json({ error: "Escreva uma mensagem válida de até 4.000 caracteres." }, { status: 400 });
  }

  const { data: conversation, error: conversationError } = await context.supabase
    .from("axon_ai_conversations")
    .select("id,title")
    .eq("id", conversationId)
    .eq("agency_id", context.agencyId)
    .eq("user_id", context.user.id)
    .maybeSingle();

  if (conversationError) {
    console.error("[AXON AI] Falha ao validar conversa para chat:", conversationError.message);
    return NextResponse.json({ error: "Não foi possível validar a conversa." }, { status: 500 });
  }
  if (!conversation) return NextResponse.json({ error: "Conversa não encontrada." }, { status: 404 });

  let agent: ReturnType<typeof createAxonCoreAgent>;
  try {
    agent = createAxonCoreAgent(context);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Configuração do agente indisponível.";
    return NextResponse.json({ error: message }, { status: 503 });
  }

  const messageId = typeof currentMessage.id === "string" && /^[A-Za-z0-9._:-]{1,128}$/.test(currentMessage.id)
    ? currentMessage.id
    : crypto.randomUUID();

  // A RPC faz a inclusão e o rate limit dentro de uma única transação,
  // serializando solicitações concorrentes do mesmo usuário/agência.
  const { data: submissionData, error: submissionError } = await context.supabase.rpc(
    "axon_ai_submit_message",
    {
      p_conversation_id: conversationId,
      p_message_id: messageId,
      p_text: text
    }
  );

  if (submissionError) {
    console.error("[AXON AI] Falha ao registrar solicitação:", submissionError.message);
    if (submissionError.code === "23505") {
      return NextResponse.json({ error: "Esta mensagem já foi processada. Envie novamente." }, { status: 409 });
    }
    if (submissionError.code === "42501") {
      return NextResponse.json({ error: "Conversa não encontrada ou sem permissão." }, { status: 404 });
    }
    return NextResponse.json({ error: "Não foi possível registrar sua mensagem." }, { status: 500 });
  }

  const submission = (Array.isArray(submissionData) ? submissionData[0] : submissionData) as
    | { accepted: boolean; recent_count: number; retry_after_seconds: number }
    | null;

  if (!submission?.accepted) {
    return NextResponse.json(
      {
        error: "Limite temporário atingido. Aguarde antes de enviar outra mensagem.",
        retry_after_seconds: submission?.retry_after_seconds ?? 60
      },
      { status: 429, headers: { "Retry-After": String(submission?.retry_after_seconds ?? 60) } }
    );
  }

  const { data: storedMessages, error: historyError } = await context.supabase
    .from("axon_ai_messages")
    .select("message_id,role,parts")
    .eq("conversation_id", conversationId)
    .eq("agency_id", context.agencyId)
    .eq("user_id", context.user.id)
    .order("created_at", { ascending: false })
    .limit(24);

  if (historyError) {
    console.error("[AXON AI] Falha ao recuperar histórico:", historyError.message);
    return NextResponse.json({ error: "Não foi possível recuperar o histórico da conversa." }, { status: 500 });
  }

  const uiMessages = (storedMessages ?? []).reverse().map((message) => ({
    id: message.message_id,
    role: message.role,
    parts: message.parts
  })) as UIMessage[];

  return createAgentUIStreamResponse({
    agent,
    uiMessages,
    abortSignal: request.signal,
    timeout: { totalMs: 55_000 },
    headers: { "Cache-Control": "private, no-store" },
    onUIMessageStepEnd: async ({ responseMessage }) => {
      if (responseMessage.role !== "assistant") return;

      // Raciocínio interno não é necessário na interface nem no histórico persistido.
      let partsToPersist: UIMessage["parts"] = responseMessage.parts.filter(
        (part) => part.type !== "reasoning"
      );
      if (partsToPersist.length === 0) return;

      // A RPC limita cada mensagem a 64 KiB. Preserva a resposta textual caso
      // ferramentas tenham produzido um payload grande demais para o histórico.
      const serializedParts = JSON.stringify(partsToPersist);
      if (Buffer.byteLength(serializedParts, "utf8") > 60 * 1024) {
        const visibleText = partsToPersist
          .filter((part): part is Extract<UIMessage["parts"][number], { type: "text" }> => part.type === "text")
          .map((part) => part.text)
          .join("\n")
          .slice(0, 12_000);
        partsToPersist = [{
          type: "text",
          text: visibleText
            ? `${visibleText}\n\n[Detalhes extensos da consulta não foram armazenados no histórico.]`
            : "A consulta anterior retornou muitos dados e não foi armazenada integralmente. Execute a consulta novamente para recuperar os detalhes."
        }];
      }

      const { error } = await context.supabase.rpc("axon_ai_save_assistant_message", {
        p_conversation_id: conversationId,
        p_message_id: responseMessage.id,
        p_parts: partsToPersist
      });

      if (error) console.error("[AXON AI] Falha ao persistir resposta:", error.message);
    }
  });
}
