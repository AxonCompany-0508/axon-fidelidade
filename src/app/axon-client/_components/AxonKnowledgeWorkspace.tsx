"use client";

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import "./axon-knowledge.css";

type Client = { id: string; name: string; company_name: string | null; status: string };
type Source = {
  id: string; client_id: string | null; title: string; category: string; source_type: string;
  status: string; verification_status: string; source_date: string | null; metadata: Record<string, unknown>;
  created_at: string;
};
type LearningEvent = {
  id: string; client_id: string | null; event_type: string; title: string; observation: string;
  evidence: string | null; outcome: string | null; status: string; created_at: string; approved_at: string | null;
};
type Profile = Record<string, string>;

const EMPTY_PROFILE: Profile = {
  business_summary: "", products_services: "", price_range: "", audience: "", service_area: "",
  positioning: "", objectives: "", qualification_rules: "", exclusions: "", success_metrics: "", tone_of_voice: ""
};
const PROFILE_FIELDS = [
  ["business_summary", "Visão geral do negócio", "O que a empresa faz, como ganha dinheiro e quais são seus diferenciais."],
  ["products_services", "Produtos e serviços", "Principais ofertas, linhas de produto e serviços."],
  ["price_range", "Preços e ticket", "Faixas de preço, ticket médio e condições comerciais confirmadas."],
  ["audience", "Público-alvo", "Perfil do comprador, dores, desejos e critérios de compra."],
  ["service_area", "Região atendida", "Cidades, bairros, raio de atendimento ou cobertura."],
  ["positioning", "Posicionamento", "Como a marca quer ser percebida e quais diferenciais pode comprovar."],
  ["objectives", "Objetivos prioritários", "Metas comerciais e de marketing, com prazos quando conhecidos."],
  ["qualification_rules", "Critérios de qualificação", "O que caracteriza um lead qualificado para esse negócio."],
  ["exclusions", "Desqualificadores e restrições", "Públicos, regiões, ofertas ou situações que não devem ser priorizados."],
  ["success_metrics", "Indicadores de sucesso", "KPIs relevantes e como devem ser interpretados."],
  ["tone_of_voice", "Tom de voz", "Como a comunicação deve soar; palavras, abordagens e limites."]
] as const;
const CATEGORIES = [
  ["briefing", "Briefing"], ["offer", "Oferta"], ["audience", "Público"], ["strategy", "Estratégia"],
  ["campaign", "Campanha"], ["report", "Relatório"], ["meeting", "Reunião"], ["process", "Processo"], ["general", "Geral"]
] as const;

function clientLabel(client: Client) {
  return client.company_name || client.name;
}
function dateLabel(value: string) {
  return new Date(value).toLocaleDateString("pt-BR");
}

export default function AxonKnowledgeWorkspace({ agencyName, role }: { agencyName: string; role: string }) {
  const [tab, setTab] = useState<"sources" | "profile" | "learning">("sources");
  const [clientId, setClientId] = useState("");
  const [clients, setClients] = useState<Client[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [events, setEvents] = useState<LearningEvent[]>([]);
  const [profile, setProfile] = useState<Profile>(EMPTY_PROFILE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("briefing");
  const [content, setContent] = useState("");
  const [fileName, setFileName] = useState("");
  const [eventTitle, setEventTitle] = useState("");
  const [eventType, setEventType] = useState("insight");
  const [observation, setObservation] = useState("");
  const [evidence, setEvidence] = useState("");

  const canEdit = ["owner", "admin", "manager"].includes(role);
  const selectedClient = useMemo(() => clients.find((client) => client.id === clientId), [clients, clientId]);

  const reload = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = clientId ? `?clientId=${encodeURIComponent(clientId)}` : "";
      const response = await fetch(`/api/axon-client/ai/knowledge${query}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Não foi possível carregar a base.");
      setClients(payload.clients || []);
      setSources(payload.sources || []);
      setEvents(payload.learningEvents || []);
      const current = (payload.profiles || []).find((row: { client_id: string }) => row.client_id === clientId);
      setProfile({ ...EMPTY_PROFILE, ...(current?.profile || {}) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao carregar a base de conhecimento.");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => { void reload(); }, [reload]);

  const saveSource = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/axon-client/ai/knowledge", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "source", clientId: clientId || null, title, category, content, fileName: fileName || null })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Não foi possível salvar o material.");
      setTitle(""); setContent(""); setFileName("");
      setMessage(`Material adicionado e dividido em ${payload.chunks} trechos para pesquisa.`);
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao salvar material.");
    } finally { setSaving(false); }
  };

  const readFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (!["txt", "md", "csv", "json"].includes(extension || "")) {
      setError("Na versão atual, envie TXT, Markdown, CSV ou JSON. Para PDF, copie o texto para o campo de conteúdo.");
      event.target.value = "";
      return;
    }
    if (file.size > 250_000) {
      setError("O arquivo precisa ter até 250 KB.");
      event.target.value = "";
      return;
    }
    try {
      const text = await file.text();
      if (!text.trim()) throw new Error("O arquivo está vazio.");
      setTitle((current) => current || file.name.replace(/\.[^.]+$/, "").slice(0, 180));
      setContent(text.slice(0, 250_000));
      setFileName(file.name);
      setError("");
      setMessage(`${file.name} carregado. Revise o conteúdo antes de salvar.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível ler o arquivo.");
    }
    event.target.value = "";
  };

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!clientId) { setError("Selecione um cliente para editar o perfil estratégico."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/axon-client/ai/knowledge", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "profile", clientId, profile })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Não foi possível salvar o perfil.");
      setMessage("Perfil estratégico salvo e disponível ao AXON CORE.");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao salvar perfil.");
    } finally { setSaving(false); }
  };

  const saveLearning = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/axon-client/ai/knowledge", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "learning", clientId: clientId || null, title: eventTitle, eventType, observation, evidence })
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Não foi possível registrar o aprendizado.");
      setEventTitle(""); setObservation(""); setEvidence("");
      setMessage("Aprendizado enviado para validação. O AXON CORE só o utilizará depois da aprovação.");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao registrar aprendizado.");
    } finally { setSaving(false); }
  };

  const updateRecord = async (body: Record<string, unknown>) => {
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/axon-client/ai/knowledge", {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Não foi possível atualizar o registro.");
      setMessage("Registro atualizado.");
      await reload();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao atualizar registro.");
    } finally { setSaving(false); }
  };

  return (
    <main className="axon-knowledge-page">
      <header className="axon-knowledge-topbar">
        <a href="/axon-client" className="axon-knowledge-back">← Painel Axon Client</a>
        <span>AXON INTELLIGENCE / KNOWLEDGE</span>
      </header>
      <section className="axon-knowledge-hero">
        <div>
          <p className="axon-knowledge-kicker">MEMÓRIA OPERACIONAL DA AGÊNCIA</p>
          <h1>AXON <span>KNOWLEDGE</span></h1>
          <p className="axon-knowledge-lead">Organize contexto, estratégia e aprendizados para que o AXON CORE responda com base no histórico real da operação.</p>
          <small>Espaço: {agencyName}</small>
        </div>
        <div className="axon-knowledge-status"><i /> BASE CONECTADA <b>V1</b></div>
      </section>

      <section className="axon-knowledge-controls">
        <div className="axon-knowledge-tabs" role="tablist" aria-label="Áreas da base de conhecimento">
          <button className={tab === "sources" ? "active" : ""} onClick={() => setTab("sources")}>Materiais</button>
          <button className={tab === "profile" ? "active" : ""} onClick={() => setTab("profile")}>Perfil estratégico</button>
          <button className={tab === "learning" ? "active" : ""} onClick={() => setTab("learning")}>Aprendizados</button>
        </div>
        <label className="axon-knowledge-client">
          <span>ESCOPO DOS DADOS</span>
          <select value={clientId} onChange={(event) => setClientId(event.target.value)}>
            <option value="">Conhecimento geral da agência</option>
            {clients.map((client) => <option key={client.id} value={client.id}>{clientLabel(client)}</option>)}
          </select>
        </label>
      </section>

      {error && <div className="axon-knowledge-alert error" role="alert">{error}</div>}
      {message && <div className="axon-knowledge-alert success" role="status">{message}</div>}

      {loading ? <div className="axon-knowledge-loading">Carregando memória operacional…</div> : (
        <>
          {tab === "sources" && (
            <section className="axon-knowledge-grid">
              <form className="axon-knowledge-card axon-knowledge-form" onSubmit={saveSource}>
                <div className="axon-knowledge-card-head"><span>01 / INGESTÃO</span><b>Novo material</b></div>
                <label>Título do material<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} required placeholder="Ex.: Briefing comercial — Primo Delivery" /></label>
                <label>Categoria<select value={category} onChange={(event) => setCategory(event.target.value)}>{CATEGORIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                <label className="axon-knowledge-file">Importar arquivo de texto<input type="file" accept=".txt,.md,.csv,.json,text/plain,text/markdown,text/csv,application/json" onChange={readFile} /><small>TXT, MD, CSV ou JSON · até 250 KB. O conteúdo é lido no navegador e indexado na base privada.</small></label>
                {fileName && <p className="axon-knowledge-file-name">Arquivo carregado: {fileName}</p>}
                <label>Conteúdo<textarea value={content} onChange={(event) => setContent(event.target.value)} required rows={12} maxLength={250000} placeholder="Cole aqui o briefing, relatório, ata de reunião, estratégia, observações ou qualquer informação que o AXON CORE precise consultar." /></label>
                <div className="axon-knowledge-form-foot"><small>{content.length.toLocaleString("pt-BR")} / 250.000 caracteres</small><button disabled={saving || !canEdit || !title.trim() || !content.trim()}>{saving ? "Salvando…" : "Adicionar à base"}</button></div>
                <p className="axon-knowledge-hint">Novos materiais entram como <b>não verificados</b>. A equipe pode validar a fonte na lista ao lado.</p>
              </form>
              <div className="axon-knowledge-card">
                <div className="axon-knowledge-card-head"><span>02 / FONTES</span><b>Materiais cadastrados</b><em>{sources.length}</em></div>
                <div className="axon-knowledge-list">
                  {sources.length === 0 ? <div className="axon-knowledge-empty">Nenhum material cadastrado neste escopo.</div> : sources.map((source) => (
                    <article className="axon-knowledge-source" key={source.id}>
                      <div className="axon-knowledge-source-top"><span>{source.category.toUpperCase()}</span><time>{dateLabel(source.created_at)}</time></div>
                      <h3>{source.title}</h3>
                      <p>{source.client_id ? clients.find((client) => client.id === source.client_id) ? clientLabel(clients.find((client) => client.id === source.client_id)!) : "Cliente vinculado" : "Agência inteira"} · {source.source_type === "document" ? "Arquivo" : "Anotação"}</p>
                      <div className="axon-knowledge-source-actions">
                        <span className={source.verification_status === "verified" ? "verified" : "unverified"}>{source.verification_status === "verified" ? "Fonte validada" : "Pendente de validação"}</span>
                        {canEdit && <button type="button" disabled={saving} onClick={() => updateRecord({ action: "verify_source", sourceId: source.id, verified: source.verification_status !== "verified" })}>{source.verification_status === "verified" ? "Retirar validação" : "Validar fonte"}</button>}
                        {canEdit && <button type="button" className="quiet" disabled={saving} onClick={() => updateRecord({ action: "archive_source", sourceId: source.id, archived: source.status !== "archived" })}>{source.status === "archived" ? "Reativar" : "Arquivar"}</button>}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          )}

          {tab === "profile" && (
            <section className="axon-knowledge-card axon-knowledge-profile">
              <div className="axon-knowledge-card-head"><span>03 / CONTEXTO ESTRATÉGICO</span><b>Perfil do cliente</b></div>
              {!clientId ? <div className="axon-knowledge-empty">Selecione um cliente no campo acima para criar ou editar o perfil estratégico.</div> : (
                <>
                  <div className="axon-knowledge-profile-title"><strong>{selectedClient ? clientLabel(selectedClient) : "Cliente selecionado"}</strong><small>Este contexto será consultado pelo AXON CORE quando a pergunta envolver esta empresa.</small></div>
                  <form className="axon-knowledge-profile-grid" onSubmit={saveProfile}>
                    {PROFILE_FIELDS.map(([key, label, placeholder]) => (
                      <label key={key}>{label}<textarea rows={3} value={profile[key] || ""} onChange={(event) => setProfile((current) => ({ ...current, [key]: event.target.value }))} maxLength={3000} placeholder={placeholder} /></label>
                    ))}
                    <div className="axon-knowledge-form-foot"><small>Registre apenas fatos confirmados. Campos vazios permanecem desconhecidos.</small><button disabled={saving || !canEdit}>{saving ? "Salvando…" : "Salvar perfil estratégico"}</button></div>
                  </form>
                </>
              )}
            </section>
          )}

          {tab === "learning" && (
            <section className="axon-knowledge-grid">
              <form className="axon-knowledge-card axon-knowledge-form" onSubmit={saveLearning}>
                <div className="axon-knowledge-card-head"><span>04 / APRENDIZADO CONTROLADO</span><b>Registrar aprendizado</b></div>
                <label>Título<input value={eventTitle} onChange={(event) => setEventTitle(event.target.value)} required maxLength={180} placeholder="Ex.: Criativo com preço explícito melhorou a qualificação" /></label>
                <label>Tipo<select value={eventType} onChange={(event) => setEventType(event.target.value)}><option value="insight">Insight observado</option><option value="hypothesis">Hipótese</option><option value="experiment">Experimento</option><option value="outcome">Resultado confirmado</option></select></label>
                <label>O que foi observado?<textarea rows={5} value={observation} onChange={(event) => setObservation(event.target.value)} required maxLength={8000} placeholder="Descreva o que aconteceu sem transformar uma suposição em fato." /></label>
                <label>Evidência / referência<textarea rows={4} value={evidence} onChange={(event) => setEvidence(event.target.value)} maxLength={8000} placeholder="Período, campanha, indicador, relatório ou link de referência." /></label>
                <div className="axon-knowledge-form-foot"><small>O registro entra na fila de validação.</small><button disabled={saving || !canEdit}>{saving ? "Enviando…" : "Enviar para validação"}</button></div>
              </form>
              <div className="axon-knowledge-card">
                <div className="axon-knowledge-card-head"><span>05 / HISTÓRICO</span><b>Aprendizados e hipóteses</b><em>{events.length}</em></div>
                <div className="axon-knowledge-list">
                  {events.length === 0 ? <div className="axon-knowledge-empty">Ainda não há aprendizados registrados neste escopo.</div> : events.map((item) => (
                    <article className="axon-knowledge-source" key={item.id}>
                      <div className="axon-knowledge-source-top"><span>{item.event_type.toUpperCase()}</span><time>{dateLabel(item.created_at)}</time></div>
                      <h3>{item.title}</h3>
                      <p className="axon-knowledge-observation">{item.observation}</p>
                      {item.evidence && <p className="axon-knowledge-evidence">Evidência: {item.evidence}</p>}
                      <div className="axon-knowledge-source-actions">
                        <span className={item.status === "approved" ? "verified" : item.status === "rejected" ? "rejected" : "unverified"}>{item.status === "approved" ? "Aprovado · usado pela IA" : item.status === "rejected" ? "Rejeitado" : "Aguardando validação"}</span>
                        {canEdit && item.status !== "approved" && <button type="button" disabled={saving} onClick={() => updateRecord({ action: "learning_status", id: item.id, status: "approved" })}>Aprovar</button>}
                        {canEdit && item.status !== "rejected" && <button type="button" className="quiet" disabled={saving} onClick={() => updateRecord({ action: "learning_status", id: item.id, status: "rejected" })}>Rejeitar</button>}
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          )}
        </>
      )}
      <footer className="axon-knowledge-footer">
        <span>AXON KNOWLEDGE · MEMÓRIA COM RASTREABILIDADE</span>
        <span>Dados separados por agência e cliente · {canEdit ? "Edição autorizada" : "Acesso de consulta"}</span>
      </footer>
    </main>
  );
}
