"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai/ui";
import AxonAIMessageContent from "./AxonAIMessageContent";
import "./axon-ai-chat.css";

type Conversation = { id: string; title: string; created_at: string; updated_at: string };
type StoredMessage = UIMessage & { createdAt?: string };

export default function AxonAIChat({ agencyName }: { agencyName: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState("");
  const [initialMessages, setInitialMessages] = useState<UIMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  const loadConversations = useCallback(async () => {
    const response = await fetch("/api/axon-client/ai/conversations", { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Não foi possível carregar as conversas.");
    const rows = (payload.conversations || []) as Conversation[];
    setConversations(rows);
    return rows;
  }, []);

  const refreshConversations = useCallback(async () => {
    await loadConversations();
  }, [loadConversations]);

  const openConversation = useCallback(async (id: string) => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/axon-client/ai/conversations?id=${encodeURIComponent(id)}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Não foi possível abrir a conversa.");
      setInitialMessages((payload.messages || []) as UIMessage[]);
      setActiveConversationId(id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao abrir conversa.");
    } finally {
      setLoading(false);
    }
  }, []);

  const createConversation = useCallback(async () => {
    setCreating(true);
    setError("");
    try {
      const response = await fetch("/api/axon-client/ai/conversations", { method: "POST" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Não foi possível iniciar uma conversa.");
      const conversation = payload.conversation as Conversation;
      setConversations((current) => [conversation, ...current]);
      setInitialMessages([]);
      setActiveConversationId(conversation.id);
      setLoading(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao iniciar conversa.");
    } finally {
      setCreating(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const rows = await loadConversations();
        if (!active) return;
        if (rows[0]) await openConversation(rows[0].id);
        else await createConversation();
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Não foi possível iniciar o AXON AI.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [loadConversations, openConversation, createConversation]);

  return (
    <section className="axon-ai-shell" aria-label="AXON AI">
      <aside className="axon-ai-history">
        <div className="axon-ai-history-head">
          <span>HISTÓRICO</span>
          <button type="button" onClick={createConversation} disabled={creating}>＋ Nova conversa</button>
        </div>
        <div className="axon-ai-conversation-list">
          {conversations.map((conversation) => (
            <button
              type="button"
              key={conversation.id}
              className={conversation.id === activeConversationId ? "active" : ""}
              onClick={() => openConversation(conversation.id)}
            >
              <span>{conversation.title || "Nova conversa"}</span>
              <small>{new Date(conversation.updated_at).toLocaleDateString("pt-BR")}</small>
            </button>
          ))}
          {conversations.length === 0 && <p>Suas conversas aparecerão aqui.</p>}
        </div>
        <div className="axon-ai-history-foot">Acesso interno · Somente leitura</div>
      </aside>

      <div className="axon-ai-main">
        <header className="axon-ai-header">
          <div className="axon-ai-mark">AX</div>
          <div>
            <span>AXON INTELLIGENCE</span>
            <h2>AXON AI</h2>
            <p>Copiloto operacional de {agencyName}</p>
          </div>
          <a className="axon-ai-knowledge-link" href="/axon-client/knowledge">Base de conhecimento ↗</a>
          <span className="axon-ai-mode">MODO DE CONSULTA</span>
        </header>

        {error && <div className="axon-ai-error" role="alert">{error}</div>}
        {loading ? (
          <div className="axon-ai-loading">Preparando seu espaço de trabalho…</div>
        ) : !activeConversationId ? (
          <div className="axon-ai-loading">AXON AI não está habilitado neste ambiente.</div>
        ) : (
          <ChatThread
            key={activeConversationId}
            conversationId={activeConversationId}
            initialMessages={initialMessages}
            onActivity={refreshConversations}
          />
        )}
      </div>
    </section>
  );
}

function ChatThread({
  conversationId,
  initialMessages,
  onActivity
}: {
  conversationId: string;
  initialMessages: UIMessage[];
  onActivity: () => void;
}) {
  const [draft, setDraft] = useState("");
  const transport = useMemo(() => new DefaultChatTransport({
    api: "/api/axon-client/ai/chat",
    prepareSendMessagesRequest: ({ messages }) => ({
      body: {
        conversationId,
        message: messages[messages.length - 1]
      }
    })
  }), [conversationId]);
  const { messages, sendMessage, status, error } = useChat({
    id: conversationId,
    messages: initialMessages,
    transport
  });
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    if (!busy) onActivity();
  }, [busy, onActivity]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    sendMessage({ text });
  };

  return (
    <>
      <div className="axon-ai-messages" aria-live="polite">
        {messages.length === 0 && (
          <div className="axon-ai-welcome">
            <span>INTELIGÊNCIA CONECTADA À OPERAÇÃO</span>
            <h3>O que vamos analisar?</h3>
            <p>Consulte clientes, campanhas, performance, tarefas e entregas com base nos dados registrados no Axon Client.</p>
            <div className="axon-ai-suggestions">
              <button type="button" onClick={() => sendMessage({ text: "Faça um panorama da operação da agência." })} disabled={busy}>Panorama da agência</button>
              <button type="button" onClick={() => sendMessage({ text: "Quais entregas estão aguardando aprovação?" })} disabled={busy}>Entregas pendentes</button>
              <button type="button" onClick={() => sendMessage({ text: "Analise as campanhas com dados disponíveis e destaque pontos de atenção." })} disabled={busy}>Análise de campanhas</button>
            </div>
          </div>
        )}
        {messages.filter((message) => message.parts.some((part) => part.type === "text" && part.text.trim().length > 0)).map((message) => (
          <article className={`axon-ai-message ${message.role === "user" ? "user" : "assistant"}`} key={message.id}>
            <span className="axon-ai-message-role">{message.role === "user" ? "VOCÊ" : "AXON CORE"}</span>
            <div className="axon-ai-message-content">
              {message.parts.map((part, index) => {
                if (part.type === "text") {
                  return <AxonAIMessageContent key={message.id + "-" + index} content={part.text} />;
                }
                // Chamadas de ferramentas são metadados internos, não conteúdo da conversa.
                return null;
              })}
            </div>
          </article>
        ))}
        {busy && <div className="axon-ai-typing"><i /><i /><i /> Consultando a operação…</div>}
        {error && <div className="axon-ai-error" role="alert">{error.message || "Ocorreu um erro ao responder."}</div>}
      </div>

      <form className="axon-ai-composer" onSubmit={submit}>
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value.slice(0, 4000))}
          placeholder="Pergunte sobre clientes, campanhas, resultados ou operação…"
          rows={2}
          maxLength={4000}
          aria-label="Mensagem para AXON AI"
          disabled={busy}
        />
        <div className="axon-ai-composer-foot">
          <span>Dados internos da agência · Respostas baseadas nas consultas disponíveis</span>
          <button type="submit" disabled={busy || !draft.trim()}>{busy ? "Analisando…" : "Enviar ↗"}</button>
        </div>
      </form>
    </>
  );
}
