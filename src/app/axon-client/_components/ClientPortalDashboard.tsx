"use client";

import { FormEvent, useMemo, useState } from "react";
import { criarCliente } from "@/lib/supabase/client";
import AxonClientBrand from "./Brand";

type ClientProfile = {
  id: string;
  agency_id: string;
  name: string;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  company_logo_url: string | null;
};
type Campaign = {
  id: string;
  name: string;
  description: string | null;
  channel: string | null;
  objective: string | null;
  status: string;
  budget: number | null;
  start_date: string | null;
  end_date: string | null;
};
type Delivery = {
  id: string;
  title: string;
  description: string | null;
  file_url: string | null;
  file_name: string | null;
  approval_status: string;
  client_comment: string | null;
  created_at: string;
};
type Message = {
  id: string;
  body: string;
  sender_user_id: string | null;
  sender_type: string;
  created_at: string;
};
type Tab = "overview" | "campaigns" | "deliveries" | "messages";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "long",
    year: "numeric"
  }).format(new Date(value));
}
function formatMoney(value: number | null) {
  return value == null
    ? "Não informado"
    : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function campaignStatus(value: string) {
  const names: Record<string, string> = {
    active: "Em andamento",
    draft: "Em planejamento",
    paused: "Pausada",
    completed: "Concluída",
    cancelled: "Encerrada"
  };
  return names[value] || value;
}

export default function ClientPortalDashboard({
  profile,
  agencyName,
  userId,
  campaigns: initialCampaigns,
  deliveries: initialDeliveries,
  messages: initialMessages
}: {
  profile: ClientProfile;
  agencyName: string;
  userId: string;
  campaigns: Campaign[];
  deliveries: Delivery[];
  messages: Message[];
}) {
  const supabase = useMemo(() => criarCliente(), []);
  const [tab, setTab] = useState<Tab>("overview");
  const [campaigns] = useState(initialCampaigns);
  const [deliveries, setDeliveries] = useState(initialDeliveries);
  const [messages, setMessages] = useState(initialMessages);
  const [messageText, setMessageText] = useState("");
  const [reviewingId, setReviewingId] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewMode, setReviewMode] = useState<"approved" | "changes_requested">("approved");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const companyName = profile.company_name?.trim() || profile.name;
  const pending = deliveries.filter((delivery) => delivery.approval_status === "pending");
  const activeCampaigns = campaigns.filter((campaign) => campaign.status === "active");

  async function reviewDelivery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reviewingId) return;
    if (reviewMode === "changes_requested" && !reviewComment.trim()) {
      setError("Descreva o ajuste que precisa ser feito antes de enviar.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    const { error: reviewError } = await supabase.rpc("axon_client_review_delivery", {
      p_delivery_id: reviewingId,
      p_decision: reviewMode,
      p_comment: reviewComment.trim() || null
    });

    if (reviewError) {
      setError(reviewError.message);
    } else {
      setDeliveries((current) => current.map((item) =>
        item.id === reviewingId
          ? { ...item, approval_status: reviewMode, client_comment: reviewComment.trim() || null }
          : item
      ));
      setNotice(reviewMode === "approved" ? "Entrega aprovada. A equipe da agência já pode seguir." : "Sua solicitação de ajuste foi enviada à equipe.");
      setReviewingId("");
      setReviewComment("");
    }
    setBusy(false);
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = messageText.trim();
    if (!body) return;

    setBusy(true);
    setError("");
    const { data: created, error: sendError } = await supabase
      .from("axon_client_messages")
      .insert({
        agency_id: profile.agency_id,
        client_id: profile.id,
        sender_user_id: userId,
        sender_type: "client",
        is_internal: false,
        body
      })
      .select("id,body,sender_user_id,sender_type,created_at")
      .single();

    if (sendError) {
      setError(sendError.message);
    } else if (created) {
      setMessages((current) => [...current, created as Message]);
      setMessageText("");
    }
    setBusy(false);
  }

  async function signOut() {
    await supabase.auth.signOut();
    window.location.assign("/axon-client/login");
  }

  return (
    <div className="axon-client-portal">
      <header className="client-header">
        <AxonClientBrand subtitle="PORTAL DO CLIENTE" />
        <div className="client-header-right"><span className="client-secure"><i /> Área privada</span><button onClick={signOut}>Sair</button></div>
      </header>

      <main className="client-page-content">
        <section className="client-hero">
          <div className="client-company-identity">
            {profile.company_logo_url && /^https:\/\//i.test(profile.company_logo_url) ? (
              // URL de logo fornecida pela própria empresa; não é usada para executar conteúdo.
              <img src={profile.company_logo_url} alt={`Logo de ${companyName}`} loading="lazy" referrerPolicy="no-referrer" />
            ) : (
              <span>{companyName.slice(0, 1).toUpperCase()}</span>
            )}
            <div><small>SEU ESPAÇO EXCLUSIVO</small><h1>{companyName}</h1><p>Atendimento e resultados com {agencyName}</p></div>
          </div>
          <div className="client-hero-copy"><span>OLÁ, {profile.name.split(" ")[0].toUpperCase()}</span><h2>Seu negócio em movimento.</h2><p>Acompanhe o trabalho da equipe, aprove materiais e mantenha tudo alinhado em um só lugar.</p></div>
        </section>

        <nav className="client-tabs" aria-label="Seções do portal">
          {([
            ["overview", "Resumo"],
            ["campaigns", "Campanhas"],
            ["deliveries", "Entregas e aprovações"],
            ["messages", "Falar com a agência"]
          ] as [Tab, string][]).map(([id, label]) => (
            <button key={id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>{label}{id === "deliveries" && pending.length > 0 && <em>{pending.length}</em>}</button>
          ))}
        </nav>

        {notice && <div className="client-notice" role="status">{notice}<button onClick={() => setNotice("")}>Fechar</button></div>}
        {error && <div className="client-error" role="alert">{error}</div>}

        {tab === "overview" && (
          <>
            <section className="client-metrics">
              <article><span>Campanhas ativas</span><strong>{activeCampaigns.length.toString().padStart(2, "0")}</strong><small>Em andamento</small></article>
              <article><span>Entregas para revisar</span><strong>{pending.length.toString().padStart(2, "0")}</strong><small>Aguardando sua aprovação</small></article>
              <article><span>Materiais registrados</span><strong>{deliveries.length.toString().padStart(2, "0")}</strong><small>Histórico da sua empresa</small></article>
            </section>
            <div className="client-section-title"><div><h2>O que precisa da sua atenção</h2><p>Suas próximas ações com a equipe</p></div><button onClick={() => setTab("deliveries")}>Ver entregas →</button></div>
            <section className="client-panel">
              {pending.length === 0 ? <div className="client-empty"><b>Tudo em dia.</b><span>Não há entregas aguardando aprovação neste momento.</span></div> : pending.slice(0, 3).map((delivery) => (
                <article className="client-delivery-row" key={delivery.id}><span className="client-file-icon">↗</span><div className="client-record-main"><b>{delivery.title}</b><small>Enviada em {formatDate(delivery.created_at)}</small></div><button className="client-action" onClick={() => { setReviewingId(delivery.id); setReviewMode("approved"); setTab("deliveries"); }}>Revisar entrega</button></article>
              ))}
            </section>
            <div className="client-section-title"><div><h2>Suas campanhas</h2><p>Frentes de trabalho vinculadas à sua empresa</p></div><button onClick={() => setTab("campaigns")}>Ver campanhas →</button></div>
            <CampaignList campaigns={campaigns.slice(0, 3)} />
          </>
        )}

        {tab === "campaigns" && (
          <section className="client-panel"><div className="client-panel-heading"><div><h2>Campanhas da sua empresa</h2><p>Informações disponibilizadas pela equipe Axon</p></div></div><CampaignList campaigns={campaigns} /></section>
        )}

        {tab === "deliveries" && (
          <section className="client-panel"><div className="client-panel-heading"><div><h2>Entregas e aprovações</h2><p>Revise os materiais enviados para sua empresa</p></div></div>
            {deliveries.length === 0 ? <div className="client-empty"><b>Nenhuma entrega por enquanto.</b><span>Quando a equipe enviar um material, ele aparecerá aqui.</span></div> : deliveries.map((delivery) => (
              <article className="client-delivery-card" key={delivery.id}>
                <div className="client-delivery-card-top"><span className="client-file-icon">↗</span><span className={`client-status ${delivery.approval_status}`}>{delivery.approval_status === "pending" ? "Aguardando aprovação" : delivery.approval_status === "approved" ? "Aprovada" : "Ajustes solicitados"}</span></div>
                <h3>{delivery.title}</h3>
                {delivery.description && <p>{delivery.description}</p>}
                <small>Enviada em {formatDate(delivery.created_at)}{delivery.file_name ? ` · ${delivery.file_name}` : ""}</small>
                {delivery.file_url && <a className="client-file-link" href={delivery.file_url} target="_blank" rel="noreferrer">Visualizar material ↗</a>}
                {delivery.client_comment && <div className="client-feedback"><b>Seu comentário</b><span>{delivery.client_comment}</span></div>}
                {delivery.approval_status === "pending" && (
                  <div className="client-delivery-actions"><button className="client-approve" onClick={() => { setReviewingId(delivery.id); setReviewMode("approved"); setReviewComment(""); }}>Aprovar</button><button className="client-request" onClick={() => { setReviewingId(delivery.id); setReviewMode("changes_requested"); setReviewComment(""); }}>Solicitar ajuste</button></div>
                )}
              </article>
            ))}
          </section>
        )}

        {tab === "messages" && (
          <section className="client-panel client-messages-panel"><div className="client-panel-heading"><div><h2>Conversa com a {agencyName}</h2><p>Este canal é exclusivo da sua empresa e da equipe responsável.</p></div></div>
            <div className="client-message-list">
              {messages.length === 0 ? <div className="client-empty"><b>Comece a conversa.</b><span>Envie uma mensagem para falar com a equipe Axon.</span></div> : messages.map((message) => (
                <article key={message.id} className={`client-message ${message.sender_user_id === userId ? "from-client" : "from-agency"}`}><span>{message.sender_user_id === userId ? "Você" : "Equipe Axon"}</span><p>{message.body}</p><small>{formatDate(message.created_at)}</small></article>
              ))}
            </div>
            <form className="client-message-form" onSubmit={sendMessage}><textarea value={messageText} onChange={(event) => setMessageText(event.target.value)} placeholder="Escreva sua mensagem para a equipe…" rows={3} maxLength={5000} /><button className="client-approve" disabled={busy || !messageText.trim()}>{busy ? "Enviando…" : "Enviar mensagem ↗"}</button></form>
          </section>
        )}

        <footer className="client-footer"><span>AXON CLIENT</span><span>Portal privado de {companyName}</span></footer>
      </main>

      {reviewingId && (
        <div className="client-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setReviewingId(""); }}>
          <form className="client-review-modal" onSubmit={reviewDelivery}>
            <button className="client-modal-close" type="button" onClick={() => setReviewingId("")}>×</button>
            <span className="client-eyebrow">REVISÃO DE MATERIAL</span>
            <h2>{reviewMode === "approved" ? "Aprovar entrega" : "Solicitar ajuste"}</h2>
            <p>{reviewMode === "approved" ? "Confirme que o material está aprovado para que a equipe possa seguir." : "Descreva com clareza o que precisa ser ajustado. A equipe receberá sua solicitação."}</p>
            <label>Comentário {reviewMode === "changes_requested" ? "(obrigatório)" : "(opcional)"}<textarea rows={4} value={reviewComment} onChange={(event) => setReviewComment(event.target.value)} maxLength={2000} placeholder="Escreva seu comentário…" required={reviewMode === "changes_requested"} /></label>
            <div className="client-review-actions"><button type="button" className="client-request" onClick={() => setReviewingId("")}>Cancelar</button><button disabled={busy} className="client-approve">{busy ? "Enviando…" : reviewMode === "approved" ? "Confirmar aprovação" : "Enviar solicitação"}</button></div>
          </form>
        </div>
      )}

      <style jsx global>{clientStyles}</style>
    </div>
  );
}

function CampaignList({ campaigns }: { campaigns: Campaign[] }) {
  if (!campaigns.length) return <div className="client-empty"><b>Sem campanhas cadastradas.</b><span>Quando uma campanha for registrada para sua empresa, ela aparecerá aqui.</span></div>;
  return <div className="client-campaign-grid">{campaigns.map((campaign) => (
    <article className="client-campaign-card" key={campaign.id}><div className="client-campaign-top"><span>◈</span><small className={`client-status ${campaign.status}`}>{campaignStatus(campaign.status)}</small></div><h3>{campaign.name}</h3>{campaign.description && <p>{campaign.description}</p>}<div className="client-campaign-data"><span>Canal</span><b>{campaign.channel || "Não informado"}</b><span>Objetivo</span><b>{campaign.objective || "Não informado"}</b><span>Investimento</span><b>{formatMoney(campaign.budget)}</b></div></article>
  ))}</div>;
}

const clientStyles = `
.axon-client-portal{--bg:#100C09;--panel:#1A1411;--panel2:#241C17;--line:#362B24;--text:#FBF6EF;--muted:#A79A8E;--orange:#FF7A18;--mint:#16D2A6;min-height:100vh;background:var(--bg);color:var(--text);font:15px Inter,system-ui,sans-serif}.axon-client-portal *{box-sizing:border-box}.axon-client-portal button,.axon-client-portal input,.axon-client-portal textarea{font:inherit}.axon-client-portal .axon-brand-lockup{display:flex;align-items:center;gap:12px}.axon-client-portal .axon-brand-type{display:flex;flex-direction:column;gap:4px}.axon-client-portal .axon-brand-type strong{font:800 21px/1 "Bricolage Grotesque",Inter,sans-serif;letter-spacing:-.8px}.axon-client-portal .axon-brand-type em{font-style:normal;color:var(--orange)}.axon-client-portal .axon-brand-type small{font-size:9px;font-weight:700;letter-spacing:1.45px;color:var(--muted)}.client-header{height:78px;padding:0 clamp(18px,5vw,70px);border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;background:#130F0C}.client-header-right{display:flex;align-items:center;gap:22px}.client-secure{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:12px}.client-secure i{width:7px;height:7px;border-radius:50%;background:var(--mint)}.client-header-right button{border:1px solid var(--line);border-radius:9px;background:transparent;color:var(--muted);padding:9px 13px;font-size:12px;cursor:pointer}.client-page-content{max-width:1220px;padding:38px 28px 28px;margin:0 auto}.client-hero{border:1px solid #614023;border-radius:21px;background:radial-gradient(ellipse at 90% 0%,#FF7A182B,transparent 42%),linear-gradient(110deg,#21160F,#18120D 75%);padding:30px 34px;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(260px,.9fr);gap:30px;align-items:center}.client-company-identity{display:flex;align-items:center;gap:18px;min-width:0}.client-company-identity>span,.client-company-identity img{width:76px;height:76px;border-radius:18px;background:#3C2819;color:#FFB16F;display:grid;place-items:center;object-fit:contain;padding:8px;font:800 29px "Bricolage Grotesque",sans-serif;flex-shrink:0}.client-company-identity small{color:#FFB16F;font-size:9px;font-weight:800;letter-spacing:1.5px}.client-company-identity h1{font:800 25px/1.2 "Bricolage Grotesque",sans-serif;margin:7px 0 5px;letter-spacing:-.6px;overflow-wrap:anywhere}.client-company-identity p{color:var(--muted);font-size:12px;margin:0}.client-hero-copy{border-left:1px solid #68472D;padding-left:28px}.client-hero-copy>span{font-size:9px;letter-spacing:1.5px;color:var(--mint);font-weight:800}.client-hero-copy h2{font:800 23px "Bricolage Grotesque",sans-serif;margin:8px 0 6px}.client-hero-copy p{font-size:13px;color:#C5B6A8;line-height:1.6;margin:0}.client-tabs{display:flex;align-items:center;gap:7px;padding:22px 0 18px;border-bottom:1px solid var(--line);margin-bottom:22px;overflow-x:auto;scrollbar-width:none}.client-tabs::-webkit-scrollbar{display:none}.client-tabs button{flex:0 0 auto;height:42px;padding:0 15px;border:1px solid transparent;border-radius:10px;background:transparent;color:var(--muted);font-size:13px;font-weight:650;cursor:pointer;white-space:nowrap}.client-tabs button.active{border-color:#FF7A1844;background:#FF7A1817;color:var(--text)}.client-tabs button em{font-style:normal;color:#FFB16F;background:#FF7A1820;border-radius:14px;font-size:10px;padding:3px 7px;margin-left:7px}.client-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:27px}.client-metrics article{padding:19px 21px;background:linear-gradient(145deg,#1D1712,#17110E);border:1px solid var(--line);border-radius:16px}.client-metrics article span{display:block;font-size:12px;color:var(--muted)}.client-metrics article strong{display:block;font:800 30px "Bricolage Grotesque",sans-serif;margin:10px 0 4px}.client-metrics article small{font-size:11px;color:#6D6158}.client-section-title{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin:24px 0 12px}.client-section-title h2{font:750 20px "Bricolage Grotesque",sans-serif;margin:0 0 5px}.client-section-title p{font-size:12px;color:var(--muted);margin:0}.client-section-title button{border:0;background:transparent;color:#FFA04D;font-size:12px;font-weight:750;cursor:pointer}.client-panel{border:1px solid var(--line);border-radius:17px;background:linear-gradient(145deg,#1B1511,#17110E);padding:21px}.client-panel-heading{display:flex;align-items:center;justify-content:space-between;margin-bottom:17px}.client-panel-heading h2{font:750 20px "Bricolage Grotesque",sans-serif;margin:0 0 5px}.client-panel-heading p{font-size:13px;color:var(--muted);margin:0}.client-empty{padding:34px 18px;display:flex;flex-direction:column;align-items:center;text-align:center;gap:7px;color:var(--muted);font-size:13px;line-height:1.6}.client-empty b{font:750 17px "Bricolage Grotesque",sans-serif;color:var(--text)}.client-delivery-row{display:flex;align-items:center;gap:13px;padding:13px 0;border-bottom:1px solid var(--line)}.client-delivery-row:last-child{border:0}.client-file-icon{width:40px;height:40px;border-radius:12px;background:#FF7A1818;color:var(--orange);display:grid;place-items:center;font-size:20px;flex-shrink:0}.client-record-main{flex:1;min-width:0}.client-record-main b{display:block;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.client-record-main small{display:block;color:var(--muted);font-size:11px;margin-top:5px}.client-action,.client-file-link{border:0;background:transparent;color:#FFA04D;font-size:12px;font-weight:750;text-decoration:none;cursor:pointer;white-space:nowrap}.client-campaign-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px}.client-campaign-card{border:1px solid var(--line);border-radius:14px;background:#17110E;padding:18px;min-width:0}.client-campaign-top{display:flex;align-items:center;justify-content:space-between}.client-campaign-top>span{width:34px;height:34px;border-radius:10px;background:#FF7A1818;color:var(--orange);display:grid;place-items:center}.client-campaign-card h3{font:750 17px "Bricolage Grotesque",sans-serif;margin:14px 0 5px}.client-campaign-card>p{font-size:12px;line-height:1.55;color:var(--muted);margin:0}.client-campaign-data{display:grid;grid-template-columns:1fr 1.2fr;gap:9px;padding-top:14px;margin-top:15px;border-top:1px solid var(--line)}.client-campaign-data span{font-size:11px;color:var(--subtle)}.client-campaign-data b{font-size:12px;color:#D9CCBF;overflow-wrap:anywhere}.client-status{display:inline-flex;padding:5px 9px;border-radius:18px;background:#FFFFFF0A;color:var(--muted);font-size:10px;font-weight:700;white-space:nowrap}.client-status.active,.client-status.approved{background:#16D2A61A;color:#67DDBB}.client-status.pending,.client-status.changes_requested,.client-status.draft{background:#FF7A181A;color:#FFB16F}.client-delivery-card{padding:19px 3px;border-bottom:1px solid var(--line)}.client-delivery-card:last-child{border-bottom:0}.client-delivery-card-top{display:flex;align-items:center;justify-content:space-between}.client-delivery-card h3{font:750 17px "Bricolage Grotesque",sans-serif;margin:13px 0 5px}.client-delivery-card>p{font-size:13px;line-height:1.6;color:var(--muted);margin:0 0 7px}.client-delivery-card>small{display:block;color:var(--subtle);font-size:11px}.client-file-link{display:inline-flex;margin-top:12px}.client-delivery-actions{display:flex;gap:9px;margin-top:15px}.client-approve,.client-request{min-height:40px;border-radius:9px;padding:0 14px;font-size:12px;font-weight:750;cursor:pointer}.client-approve{background:var(--orange);border:1px solid #FF9A4E;color:#1B1008}.client-approve:hover{background:#FFA04D}.client-approve:disabled{opacity:.6;cursor:wait}.client-request{background:transparent;border:1px solid var(--line);color:#D8C9BA}.client-feedback{margin-top:11px;padding:11px 13px;border-radius:9px;background:#FFFFFF08;display:grid;gap:5px}.client-feedback b{font-size:11px;color:#FFB16F}.client-feedback span{font-size:12px;color:#C5B6A8;line-height:1.5}.client-messages-panel{min-height:400px}.client-message-list{display:flex;flex-direction:column;gap:10px;min-height:160px;max-height:460px;overflow:auto;padding:5px 0 18px}.client-message{width:min(78%,620px);padding:13px 15px;border-radius:12px;background:#241C17;border:1px solid var(--line)}.client-message.from-client{align-self:flex-end;background:#302014;border-color:#684224}.client-message>span{font-size:10px;font-weight:800;color:#FFB16F}.client-message p{font-size:13px;line-height:1.6;margin:6px 0;color:var(--text);white-space:pre-wrap;overflow-wrap:anywhere}.client-message small{font-size:10px;color:var(--muted)}.client-message-form{display:flex;align-items:flex-end;gap:12px;border-top:1px solid var(--line);padding-top:16px}.client-message-form textarea,.client-review-modal textarea{width:100%;border:1px solid var(--line);border-radius:10px;background:#100C09;color:var(--text);padding:12px;font-size:13px;line-height:1.5;outline:none;resize:vertical}.client-message-form textarea:focus,.client-review-modal textarea:focus{border-color:var(--orange)}.client-footer{display:flex;justify-content:space-between;gap:14px;padding:23px 2px;color:var(--subtle);font-size:10px}.client-footer span:first-child{font-weight:800;letter-spacing:1.2px}.client-notice,.client-error{margin:0 0 14px;padding:12px 14px;border-radius:10px;font-size:12px;display:flex;justify-content:space-between;gap:12px}.client-notice{background:#16D2A612;color:#9BE8D2;border:1px solid #16D2A644}.client-notice button{background:none;border:0;color:inherit;text-decoration:underline;cursor:pointer}.client-error{background:#E04A3F14;color:#FFB2AB;border:1px solid #E04A3F66}.client-modal-backdrop{position:fixed;inset:0;z-index:30;background:#050403CC;display:grid;place-items:center;padding:18px}.client-review-modal{width:min(100%,500px);position:relative;border:1px solid #614023;background:#1A1411;border-radius:18px;padding:28px;box-shadow:0 28px 90px #000A}.client-modal-close{position:absolute;right:15px;top:10px;border:0;background:transparent;color:var(--muted);font-size:26px;cursor:pointer}.client-eyebrow{font-size:9px;font-weight:800;letter-spacing:1.4px;color:var(--orange)}.client-review-modal h2{font:800 24px "Bricolage Grotesque",sans-serif;margin:10px 0 7px}.client-review-modal>p{color:var(--muted);font-size:13px;line-height:1.6;margin:0 0 18px}.client-review-modal label{display:grid;gap:8px;font-size:12px;color:#D8C9BA;font-weight:650}.client-review-actions{display:flex;justify-content:flex-end;gap:9px;margin-top:17px}
@media(max-width:760px){.client-header{height:65px;padding:0 16px}.client-header-right{gap:10px}.client-secure{font-size:10px}.client-page-content{padding:23px 15px}.client-hero{grid-template-columns:1fr;gap:20px;padding:22px}.client-company-identity{gap:13px}.client-company-identity>span,.client-company-identity img{width:60px;height:60px;border-radius:15px}.client-company-identity h1{font-size:21px}.client-hero-copy{border-left:0;border-top:1px solid #68472D;padding:17px 0 0}.client-hero-copy h2{font-size:21px}.client-tabs{padding:15px 0;margin-bottom:17px;gap:4px}.client-tabs button{height:39px;padding:0 11px;font-size:11px}.client-metrics{gap:8px;margin-bottom:22px}.client-metrics article{padding:14px}.client-metrics article span{font-size:10px}.client-metrics article strong{font-size:25px}.client-metrics article small{font-size:9px}.client-section-title h2{font-size:17px}.client-section-title p{font-size:10px}.client-panel{padding:15px}.client-panel-heading h2{font-size:18px}.client-panel-heading p{font-size:11px}.client-campaign-grid{grid-template-columns:1fr}.client-delivery-row{align-items:flex-start;flex-wrap:wrap}.client-action{margin-left:52px}.client-message-form{flex-direction:column;align-items:stretch}.client-message-form button{align-self:flex-end}.client-message{width:92%}.client-footer{font-size:9px;flex-direction:column;gap:5px}.client-review-modal{padding:24px 18px}.client-review-actions{flex-direction:column-reverse}.client-review-actions button{width:100%}}
@media(max-width:430px){.client-header .axon-brand-type strong{font-size:18px}.client-header .axon-brand-type small{font-size:8px}.client-header .axon-brand-lockup svg{width:32px;height:32px}.client-secure{display:none}.client-metrics{grid-template-columns:repeat(3,minmax(0,1fr))}.client-metrics article{padding:11px 9px}.client-metrics article span{font-size:9px;min-height:26px}.client-metrics article strong{font-size:22px}.client-metrics article small{font-size:8px}.client-tabs button{font-size:10px}.client-section-title{align-items:flex-start;flex-direction:column;gap:7px}}
`;
