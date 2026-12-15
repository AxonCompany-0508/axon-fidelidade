"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { criarCliente } from "@/lib/supabase/client";
import { dispatchAxonClientNotification } from "@/lib/axon-client-notifications";
import CampaignResultsOverview from "./CampaignResultsOverview";

type ClientOption = { id: string; name: string; company_name: string | null };
type CampaignOption = { id: string; client_id: string; name: string; objective?: string | null; metric_profile?: string | null; metric_profile_override?: string | null };
type Snapshot = {
  id: string; client_id: string; campaign_id: string | null; source: string; metric_profile?: string | null;
  primary_result_type?: string | null; primary_result_value?: number | null;
  objective?: string | null; optimization_goal?: string | null; currency?: string | null;
  period_start: string; period_end: string; spend: number; impressions: number;
  reach: number; clicks: number; leads: number; conversions: number;
  conversion_value: number | null; created_at: string;
  instagram_profile_follows?: number | null; instagram_profile_visits?: number | null;
  post_engagements?: number | null; messaging_conversations?: number | null;
  website_leads?: number | null; landing_page_views?: number | null;
  video_views?: number | null; link_clicks?: number | null;
};
type Goal = {
  id: string; client_id: string; name: string; metric_key: string;
  target_value: number; period_start: string; period_end: string; is_active: boolean;
};

function localDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
function monthStart() { const date = new Date(); date.setDate(1); return localDate(date); }
function money(value: number) { return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }); }
function numberLabelSnapshot(value: number) { return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 }); }
function metricLabel(key: string) {
  return ({ leads: "Leads", conversions: "Compras", spend: "Investimento", clicks: "Cliques", impressions: "Impressões", revenue: "Receita atribuída", followers: "Novos seguidores", profile_visits: "Visitas ao perfil", engagements: "Engajamentos", conversations: "Conversas iniciadas", purchases: "Compras", video_views: "Visualizações de vídeo", landing_page_views: "Visualizações da página", reach: "Alcance" } as Record<string, string>)[key] || key;
}
function sourceLabel(source: string) {
  return ({ meta_ads: "Meta Ads", google_ads: "Google Ads", manual: "Registro manual", other: "Outra origem" } as Record<string, string>)[source] || source;
}

function snapshotResult(item: Snapshot) {
  const labels: Record<string, string> = {
    followers: "novos seguidores",
    engagements: "engajamentos",
    conversations: "conversas",
    leads: "leads",
    purchases: "compras",
    purchase: "compras",
    landing_page_views: "visualizações da página",
    link_clicks: "cliques no link",
    reach: "alcance",
    thruplays: "ThruPlays",
    video_views: "visualizações de vídeo",
    clicks: "cliques"
  };
  const byProfile: Record<string, string> = {
    followers: "novos seguidores", engagement: "engajamentos", messages: "conversas",
    leads: "leads", sales: "compras", traffic: "cliques no link",
    awareness: "alcance", video: "visualizações de vídeo", other: "cliques"
  };
  const type = String(item.primary_result_type || "").toLowerCase();
  return {
    value: Number(item.primary_result_value ?? item.leads ?? 0),
    label: labels[type] || byProfile[item.metric_profile || "other"] || "resultados"
  };
}
function profileFromObjective(objective?: string | null) {
  const value = String(objective || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  if (/(MENSAG|CONVERSA|WHATSAPP)/.test(value)) return "messages";
  if (/(SEGUIDOR|FOLLOWER|VISITA.*PERFIL|PROFILE.*VISIT)/.test(value)) return "followers";
  if (/(ENGAJ|POST.*ENGAGEMENT)/.test(value)) return "engagement";
  if (/(LEAD|CADASTRO|FORMULARIO)/.test(value)) return "leads";
  if (/(VENDA|COMPRA|PURCHASE|SALES)/.test(value)) return "sales";
  if (/(TRAFEGO|TRAFFIC|CLIQUE.*LINK)/.test(value)) return "traffic";
  if (/(RECONHEC|AWARENESS|ALCANCE|REACH)/.test(value)) return "awareness";
  if (/(VIDEO|THRUPLAY)/.test(value)) return "video";
  return "";
}

function accountRollupSnapshots(snapshots: Snapshot[]) {
  const groups = new Map<string, Snapshot[]>();
  snapshots.forEach((item) => {
    const key = [item.source, item.period_start, item.period_end].join("|");
    groups.set(key, [...(groups.get(key) || []), item]);
  });
  return Array.from(groups.values()).flatMap((group) => {
    const accountRows = group.filter((item) => item.campaign_id == null);
    return accountRows.length > 0 ? accountRows : group;
  });
}

export default function AgencyPerformanceManager({
  agencyId, clients, campaigns
}: {
  agencyId: string; clients: ClientOption[]; campaigns: CampaignOption[];
}) {
  const supabase = useMemo(() => criarCliente(), []);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [snapshotOpen, setSnapshotOpen] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);
  const [selectedClientFilter, setSelectedClientFilter] = useState("all");
  const [snapshotForm, setSnapshotForm] = useState({
    clientId: "", campaignId: "", source: "meta_ads", periodStart: monthStart(), periodEnd: localDate(),
    metricProfile: "leads", primaryResultValue: "",
    spend: "", impressions: "", reach: "", clicks: "", leads: "", conversions: "", revenue: "",
    followers: "", profileVisits: "", engagements: "", conversations: "", websiteLeads: "",
    landingPageViews: "", videoViews: "", linkClicks: "", notes: ""
  });
  const [goalForm, setGoalForm] = useState({
    clientId: "", name: "", metricKey: "leads", target: "", periodStart: monthStart(), periodEnd: localDate(), notes: ""
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    const [snapshotResult, goalResult] = await Promise.all([
      supabase.from("axon_client_performance_snapshots")
        .select("id,client_id,campaign_id,source,metric_profile,primary_result_type,primary_result_value,objective,optimization_goal,currency,period_start,period_end,spend,impressions,reach,clicks,leads,conversions,conversion_value,instagram_profile_follows,instagram_profile_visits,post_engagements,messaging_conversations,website_leads,landing_page_views,video_views,link_clicks,created_at")
        .eq("agency_id", agencyId).gte("period_end", monthStart()).order("period_end", { ascending: false }).limit(500),
      supabase.from("axon_client_goals")
        .select("id,client_id,name,metric_key,target_value,period_start,period_end,is_active")
        .eq("agency_id", agencyId).eq("is_active", true).order("period_end", { ascending: true }).limit(100)
    ]);
    if (snapshotResult.error || goalResult.error) {
      setError(snapshotResult.error?.message || goalResult.error?.message || "Não foi possível carregar os dados de performance.");
    } else {
      setSnapshots((snapshotResult.data || []) as Snapshot[]);
      setGoals((goalResult.data || []) as Goal[]);
    }
    setLoading(false);
  }, [agencyId, supabase]);

  useEffect(() => { void loadData(); }, [loadData]);

  const clientName = (id: string) => {
    const item = clients.find((client) => client.id === id);
    return item?.company_name || item?.name || "Empresa";
  };
  const campaignName = (id: string | null) => campaigns.find((campaign) => campaign.id === id)?.name || "Visão geral da conta";

  async function createSnapshot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (snapshotForm.periodStart > snapshotForm.periodEnd) {
      setError("A data inicial não pode ser posterior à data final."); return;
    }
    const numericFields = ["spend", "impressions", "reach", "clicks", "leads", "conversions", "revenue", "primaryResultValue", "followers", "profileVisits", "engagements", "conversations", "websiteLeads", "landingPageViews", "videoViews", "linkClicks"] as const;
    for (const key of numericFields) {
      const raw = snapshotForm[key].trim();
      const value = raw === "" ? 0 : Number(raw);
      if (!Number.isFinite(value) || value < 0) {
        setError("Revise os indicadores: todos devem ser números válidos e não negativos."); return;
      }
    }
    if (!snapshotForm.clientId) { setError("Selecione a empresa."); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("Sua sessão expirou. Entre novamente.");
      const primaryResultValue = Number(snapshotForm.primaryResultValue || 0);
      const primaryFieldByProfile: Record<string, { type: string; column: string }> = {
        followers: { type: "followers", column: "instagram_profile_follows" },
        engagement: { type: "engagements", column: "post_engagements" },
        messages: { type: "conversations", column: "messaging_conversations" },
        leads: { type: "leads", column: "website_leads" },
        traffic: { type: "link_clicks", column: "link_clicks" },
        sales: { type: "purchases", column: "conversions" },
        awareness: { type: "reach", column: "reach" },
        video: { type: "video_views", column: "video_views" },
        other: { type: "clicks", column: "clicks" }
      };
      const primary = primaryFieldByProfile[snapshotForm.metricProfile] || primaryFieldByProfile.other;
      const metricValues: Record<string, number> = {
        instagram_profile_follows: Number(snapshotForm.followers || 0),
        instagram_profile_visits: Number(snapshotForm.profileVisits || 0),
        post_engagements: Number(snapshotForm.engagements || 0),
        messaging_conversations: Number(snapshotForm.conversations || 0),
        website_leads: Number(snapshotForm.websiteLeads || 0),
        landing_page_views: Number(snapshotForm.landingPageViews || 0),
        video_views: Number(snapshotForm.videoViews || 0),
        link_clicks: Number(snapshotForm.linkClicks || 0),
        [primary.column]: primaryResultValue
      };
      const { data: created, error: insertError } = await supabase.from("axon_client_performance_snapshots").insert({
        agency_id: agencyId, client_id: snapshotForm.clientId, campaign_id: snapshotForm.campaignId || null,
        source: snapshotForm.source, period_start: snapshotForm.periodStart, period_end: snapshotForm.periodEnd,
        metric_profile: snapshotForm.metricProfile,
        primary_result_type: primary.type,
        primary_result_value: primaryResultValue,
        cost_per_result: primaryResultValue > 0 ? Number(snapshotForm.spend || 0) / primaryResultValue : null,
        spend: Number(snapshotForm.spend || 0), impressions: Number(snapshotForm.impressions || 0),
        reach: Number(snapshotForm.metricProfile === "awareness" ? primaryResultValue : snapshotForm.reach || 0),
        clicks: Number(snapshotForm.metricProfile === "other" ? primaryResultValue : snapshotForm.clicks || 0),
        leads: snapshotForm.metricProfile === "leads" ? primaryResultValue : 0,
        conversions: snapshotForm.metricProfile === "sales" ? primaryResultValue : 0,
        conversion_value: snapshotForm.revenue.trim() ? Number(snapshotForm.revenue) : null,
        ...metricValues,
        currency: "BRL", notes: snapshotForm.notes.trim() || null, created_by: authData.user.id
      }).select("id").single();
      if (insertError?.code === "23505") {
        throw new Error("Já existe um registro desta origem, campanha e período. Para evitar duplicidade, escolha outro intervalo.");
      }
      if (insertError) throw insertError;
      if (created?.id) await dispatchAxonClientNotification(supabase, "report_published", created.id);
      setNotice("Resultados registrados e disponíveis no portal da empresa.");
      setSnapshotOpen(false);
      setSnapshotForm({
        clientId: "", campaignId: "", source: "meta_ads", periodStart: monthStart(), periodEnd: localDate(),
        metricProfile: "leads", primaryResultValue: "", spend: "", impressions: "", reach: "", clicks: "",
        leads: "", conversions: "", revenue: "", followers: "", profileVisits: "", engagements: "",
        conversations: "", websiteLeads: "", landingPageViews: "", videoViews: "", linkClicks: "", notes: ""
      });
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível registrar os resultados.");
    } finally { setSaving(false); }
  }

  async function createGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = Number(goalForm.target);
    if (goalForm.periodStart > goalForm.periodEnd || !Number.isFinite(target) || target <= 0) {
      setError("Informe uma meta positiva e um período válido."); return;
    }
    if (!goalForm.clientId) { setError("Selecione a empresa."); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("Sua sessão expirou. Entre novamente.");
      const { error: insertError } = await supabase.from("axon_client_goals").insert({
        agency_id: agencyId, client_id: goalForm.clientId, name: goalForm.name.trim(),
        metric_key: goalForm.metricKey, target_value: target, period_start: goalForm.periodStart,
        period_end: goalForm.periodEnd, notes: goalForm.notes.trim() || null, created_by: authData.user.id
      });
      if (insertError) throw insertError;
      setNotice("Meta criada e publicada no portal da empresa.");
      setGoalOpen(false);
      setGoalForm({ clientId: "", name: "", metricKey: "leads", target: "", periodStart: monthStart(), periodEnd: localDate(), notes: "" });
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível criar a meta.");
    } finally { setSaving(false); }
  }

  const currentMonthSnapshots = snapshots.filter((item) => item.period_start >= monthStart() && item.period_end <= localDate());
  const visibleMonthSnapshots = selectedClientFilter === "all"
    ? currentMonthSnapshots
    : currentMonthSnapshots.filter((item) => item.client_id === selectedClientFilter);
  const visibleCampaigns = selectedClientFilter === "all"
    ? campaigns
    : campaigns.filter((item) => item.client_id === selectedClientFilter);

  return (
    <section className="axon-performance-manager">
      <div className="performance-toolbar">
        <div><span className="pm-eyebrow">PERFORMANCE CONTROL</span><h2>Resultados e metas</h2><p>Registre dados por empresa e acompanhe o histórico que alimenta o portal do cliente.</p></div>
        <div className="pm-actions">
          <button className="pm-secondary" onClick={() => { setGoalForm((f) => ({ ...f, clientId: f.clientId || clients[0]?.id || "" })); setGoalOpen(true); }}>＋ Definir meta</button>
          <button className="pm-primary" disabled={!clients.length} onClick={() => { setSnapshotForm((f) => ({ ...f, clientId: f.clientId || clients[0]?.id || "" })); setSnapshotOpen(true); }}>＋ Registrar resultados</button>
        </div>
      </div>

      {notice && <div className="pm-notice" role="status">{notice}<button onClick={() => setNotice("")}>Fechar</button></div>}
      {error && <div className="pm-error" role="alert">{error}</div>}

      <div className="pm-results-toolbar">
        <div>
          <b>Visualização da performance</b>
          <span>Escolha uma empresa para analisar seus resultados sem misturar operações.</span>
        </div>
        <label>
          Empresa
          <select value={selectedClientFilter} onChange={(event) => setSelectedClientFilter(event.target.value)}>
            <option value="all">Todas as empresas</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>{client.company_name || client.name}</option>
            ))}
          </select>
        </label>
      </div>
      <CampaignResultsOverview
        snapshots={visibleMonthSnapshots}
        campaigns={visibleCampaigns}
        variant="full"
        title={selectedClientFilter === "all"
          ? "Resultados de todas as empresas neste mês"
          : "Resultados de " + clientName(selectedClientFilter) + " neste mês"}
      />
      <div className="pm-period-meta">
        <span>{visibleMonthSnapshots.length} registros no período</span>
        <span>{selectedClientFilter === "all" ? clients.length + " empresas na visão geral" : "Visão individual da empresa"}</span>
        <span>{goals.filter((goal) => selectedClientFilter === "all" || goal.client_id === selectedClientFilter).length} metas ativas</span>
      </div>

      <div className="pm-columns">
        <section className="pm-panel">
          <div className="pm-panel-title"><div><h3>Metas em andamento</h3><p>Objetivos por empresa e período</p></div><span>{goals.length}</span></div>
          {loading ? <div className="pm-empty">Carregando…</div> : goals.length === 0 ? <div className="pm-empty">Nenhuma meta cadastrada. Crie a primeira para acompanhar o progresso com o cliente.</div> : goals.map((goal) => (
            <article className="pm-goal-row" key={goal.id}><div><b>{goal.name}</b><small>{clientName(goal.client_id)} · {metricLabel(goal.metric_key)} · até {new Date(goal.period_end + "T12:00:00").toLocaleDateString("pt-BR")}</small></div><strong>{Number(goal.target_value).toLocaleString("pt-BR")} <small>{metricLabel(goal.metric_key)}</small></strong></article>
          ))}
        </section>
        <section className="pm-panel">
          <div className="pm-panel-title"><div><h3>Últimos registros</h3><p>Histórico de indicadores enviados ao portal</p></div><span>{snapshots.length}</span></div>
          {loading ? <div className="pm-empty">Carregando…</div> : snapshots.length === 0 ? <div className="pm-empty">Ainda não há dados. Registre os resultados do primeiro período.</div> : snapshots.slice(0, 12).map((item) => (
            <article className="pm-snapshot-row" key={item.id}><div><b>{clientName(item.client_id)}</b><small>{campaignName(item.campaign_id)} · {sourceLabel(item.source)} · {new Date(item.period_start + "T12:00:00").toLocaleDateString("pt-BR")} – {new Date(item.period_end + "T12:00:00").toLocaleDateString("pt-BR")}</small></div><strong>{numberLabelSnapshot(snapshotResult(item).value)} {snapshotResult(item).label} <small>· {money(Number(item.spend || 0))}</small></strong></article>
          ))}
        </section>
      </div>

      {snapshotOpen && (
        <div className="pm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSnapshotOpen(false); }}>
          <form className="pm-modal" onSubmit={createSnapshot}>
            <button type="button" className="pm-close" onClick={() => setSnapshotOpen(false)}>×</button>
            <span className="pm-eyebrow">NOVO REGISTRO</span><h3>Registrar resultados</h3><p>Informe os dados do período conforme a plataforma de anúncios ou o relatório validado.</p>
            <div className="pm-form-grid">
              <label className="wide">Empresa<select required value={snapshotForm.clientId} onChange={(event) => setSnapshotForm({ ...snapshotForm, clientId: event.target.value, campaignId: "" })}><option value="">Selecione</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.company_name || client.name}</option>)}</select></label>
              <label className="wide">Campanha (opcional)<select value={snapshotForm.campaignId} onChange={(event) => {
                const campaign = campaigns.find((item) => item.id === event.target.value);
                const profile = campaign?.metric_profile_override ||
                  (campaign?.metric_profile && campaign.metric_profile !== "other"
                    ? campaign.metric_profile
                    : profileFromObjective(campaign?.objective)) || "other";
                setSnapshotForm({ ...snapshotForm, campaignId: event.target.value, metricProfile: profile });
              }}><option value="">Visão geral da conta</option>{campaigns.filter((campaign) => campaign.client_id === snapshotForm.clientId).map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}</select></label>
              <label>Origem<select value={snapshotForm.source} onChange={(event) => setSnapshotForm({ ...snapshotForm, source: event.target.value })}><option value="meta_ads">Meta Ads</option><option value="google_ads">Google Ads</option><option value="manual">Registro manual</option><option value="other">Outra origem</option></select></label>
              <label>Objetivo da mensuração<select value={snapshotForm.metricProfile} onChange={(event) => setSnapshotForm({ ...snapshotForm, metricProfile: event.target.value })}><option value="followers">Seguidores / visitas ao perfil</option><option value="engagement">Engajamento</option><option value="messages">Mensagens</option><option value="leads">Geração de leads</option><option value="traffic">Tráfego</option><option value="sales">Vendas</option><option value="awareness">Reconhecimento</option><option value="video">Visualizações de vídeo</option><option value="other">Objetivo geral</option></select></label>
              <label>{({followers:"Novos seguidores",engagement:"Engajamentos",messages:"Conversas iniciadas",leads:"Leads",traffic:"Cliques no link",sales:"Compras",awareness:"Alcance",video:"Visualizações de vídeo",other:"Cliques"} as Record<string,string>)[snapshotForm.metricProfile] || "Resultado principal"}<input type="number" min="0" step="1" value={snapshotForm.primaryResultValue} onChange={(event) => setSnapshotForm({ ...snapshotForm, primaryResultValue: event.target.value })} placeholder="Quantidade atribuída ao objetivo"/></label>
              <label>Início do período<input type="date" required value={snapshotForm.periodStart} onChange={(event) => setSnapshotForm({ ...snapshotForm, periodStart: event.target.value })}/></label>
              <label>Fim do período<input type="date" required value={snapshotForm.periodEnd} onChange={(event) => setSnapshotForm({ ...snapshotForm, periodEnd: event.target.value })}/></label>
              <label>Investimento (R$)<input type="number" min="0" step="0.01" value={snapshotForm.spend} onChange={(event) => setSnapshotForm({ ...snapshotForm, spend: event.target.value })} placeholder="0,00"/></label>
                      <label>Cliques<input type="number" min="0" step="1" value={snapshotForm.clicks} onChange={(event) => setSnapshotForm({ ...snapshotForm, clicks: event.target.value })} placeholder="0"/></label>
              <label>Impressões<input type="number" min="0" step="1" value={snapshotForm.impressions} onChange={(event) => setSnapshotForm({ ...snapshotForm, impressions: event.target.value })} placeholder="0"/></label>
              <label>Alcance<input type="number" min="0" step="1" value={snapshotForm.reach} onChange={(event) => setSnapshotForm({ ...snapshotForm, reach: event.target.value })} placeholder="0"/></label>
              <label>Receita atribuída (R$)<input type="number" min="0" step="0.01" value={snapshotForm.revenue} onChange={(event) => setSnapshotForm({ ...snapshotForm, revenue: event.target.value })} placeholder="Opcional"/></label>
              <details className="pm-optional-metrics">
                <summary>Adicionar outros indicadores (opcional)</summary>
                <p>Use estes campos quando o relatório da plataforma também trouxer resultados além do objetivo principal.</p>
                <div className="pm-form-grid">
                  {snapshotForm.metricProfile !== "followers" && <label>Novos seguidores<input type="number" min="0" step="1" value={snapshotForm.followers} onChange={(event) => setSnapshotForm({ ...snapshotForm, followers: event.target.value })} placeholder="0"/></label>}
                  <label>Visitas ao perfil<input type="number" min="0" step="1" value={snapshotForm.profileVisits} onChange={(event) => setSnapshotForm({ ...snapshotForm, profileVisits: event.target.value })} placeholder="0"/></label>
                  {snapshotForm.metricProfile !== "engagement" && <label>Engajamentos<input type="number" min="0" step="1" value={snapshotForm.engagements} onChange={(event) => setSnapshotForm({ ...snapshotForm, engagements: event.target.value })} placeholder="0"/></label>}
                  {snapshotForm.metricProfile !== "messages" && <label>Conversas iniciadas<input type="number" min="0" step="1" value={snapshotForm.conversations} onChange={(event) => setSnapshotForm({ ...snapshotForm, conversations: event.target.value })} placeholder="0"/></label>}
                  {snapshotForm.metricProfile !== "leads" && <label>Leads do site/formulário<input type="number" min="0" step="1" value={snapshotForm.websiteLeads} onChange={(event) => setSnapshotForm({ ...snapshotForm, websiteLeads: event.target.value })} placeholder="0"/></label>}
                  <label>Visualizações da página<input type="number" min="0" step="1" value={snapshotForm.landingPageViews} onChange={(event) => setSnapshotForm({ ...snapshotForm, landingPageViews: event.target.value })} placeholder="0"/></label>
                  {snapshotForm.metricProfile !== "video" && <label>Visualizações de vídeo<input type="number" min="0" step="1" value={snapshotForm.videoViews} onChange={(event) => setSnapshotForm({ ...snapshotForm, videoViews: event.target.value })} placeholder="0"/></label>}
                  {snapshotForm.metricProfile !== "traffic" && <label>Cliques no link<input type="number" min="0" step="1" value={snapshotForm.linkClicks} onChange={(event) => setSnapshotForm({ ...snapshotForm, linkClicks: event.target.value })} placeholder="0"/></label>}
                </div>
              </details>
              <label className="wide">Observações<textarea rows={2} maxLength={1000} value={snapshotForm.notes} onChange={(event) => setSnapshotForm({ ...snapshotForm, notes: event.target.value })} placeholder="Contexto, fonte ou observações sobre o período"/></label>
            </div>
            <div className="pm-modal-actions"><button type="button" className="pm-secondary" onClick={() => setSnapshotOpen(false)}>Cancelar</button><button className="pm-primary" disabled={saving}>{saving ? "Salvando…" : "Publicar resultados"}</button></div>
          </form>
        </div>
      )}

      {goalOpen && (
        <div className="pm-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setGoalOpen(false); }}>
          <form className="pm-modal" onSubmit={createGoal}>
            <button type="button" className="pm-close" onClick={() => setGoalOpen(false)}>×</button>
            <span className="pm-eyebrow">OBJETIVO MENSURÁVEL</span><h3>Definir meta</h3><p>Defina uma meta clara para a empresa. O progresso será calculado com os resultados do mesmo período.</p>
            <div className="pm-form-grid">
              <label className="wide">Empresa<select required value={goalForm.clientId} onChange={(event) => setGoalForm({ ...goalForm, clientId: event.target.value })}><option value="">Selecione</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.company_name || client.name}</option>)}</select></label>
              <label className="wide">Nome da meta<input required minLength={2} maxLength={160} value={goalForm.name} onChange={(event) => setGoalForm({ ...goalForm, name: event.target.value })} placeholder="Ex.: Gerar 100 leads qualificados"/></label>
              <label>Indicador<select value={goalForm.metricKey} onChange={(event) => setGoalForm({ ...goalForm, metricKey: event.target.value })}><option value="leads">Leads</option><option value="conversations">Conversas iniciadas</option><option value="followers">Novos seguidores</option><option value="profile_visits">Visitas ao perfil</option><option value="engagements">Engajamentos</option><option value="purchases">Compras</option><option value="video_views">Visualizações de vídeo</option><option value="landing_page_views">Visualizações da página</option><option value="reach">Alcance</option><option value="spend">Investimento (R$)</option><option value="clicks">Cliques</option><option value="impressions">Impressões</option><option value="revenue">Receita atribuída (R$)</option></select></label>
              <label>Alvo<input type="number" min="0.01" step="0.01" required value={goalForm.target} onChange={(event) => setGoalForm({ ...goalForm, target: event.target.value })} placeholder="Ex.: 100"/></label>
              <label>Início do período<input type="date" required value={goalForm.periodStart} onChange={(event) => setGoalForm({ ...goalForm, periodStart: event.target.value })}/></label>
              <label>Fim do período<input type="date" required value={goalForm.periodEnd} onChange={(event) => setGoalForm({ ...goalForm, periodEnd: event.target.value })}/></label>
              <label className="wide">Descrição <textarea rows={2} maxLength={1000} value={goalForm.notes} onChange={(event) => setGoalForm({ ...goalForm, notes: event.target.value })} placeholder="Explique a finalidade da meta"/></label>
            </div>
            <div className="pm-modal-actions"><button type="button" className="pm-secondary" onClick={() => setGoalOpen(false)}>Cancelar</button><button className="pm-primary" disabled={saving}>{saving ? "Salvando…" : "Publicar meta"}</button></div>
          </form>
        </div>
      )}

      <style jsx>{`
        .axon-performance-manager{display:grid;gap:18px;color:#F8F5EF}
        .pm-period-meta{display:flex;gap:8px;flex-wrap:wrap;color:#9D8E82;font-size:10px}
        .pm-results-toolbar{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 15px;border:1px solid #3D3026;border-radius:13px;background:#19130F}
        .pm-results-toolbar>div{display:grid;gap:4px}
        .pm-results-toolbar>div>b{font-size:12px;color:#F4E9DE}
        .pm-results-toolbar>div>span{font-size:10px;line-height:1.5;color:#9D8E82}
        .pm-results-toolbar>label{display:grid;gap:5px;color:#C9B6A5;font-size:10px;min-width:210px}
        .pm-results-toolbar select{min-height:36px;padding:0 10px;border:1px solid #59412E;border-radius:9px;background:#21170F;color:#F8F5EF;font-size:11px}
        @media(max-width:520px){.pm-results-toolbar label,.pm-results-toolbar select{width:100%}}

        .pm-period-meta span{padding:7px 10px;border:1px solid #3D3026;border-radius:8px;background:#18120E}
        .pm-optional-metrics{grid-column:1/-1;border:1px solid #49382B;border-radius:10px;background:#18120E;padding:11px}
        .pm-optional-metrics summary{cursor:pointer;color:#F4B27B;font-size:11px;font-weight:750}
        .pm-optional-metrics>p{margin:7px 0 10px;color:#988A7F;font-size:10px;line-height:1.5}
        .pm-optional-metrics .pm-form-grid{margin:0}

        .performance-toolbar{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;flex-wrap:wrap}
        .pm-eyebrow{font-size:9px;letter-spacing:1.5px;font-weight:800;color:#FF9B55}
        .performance-toolbar h2{font-size:23px;font-weight:800;letter-spacing:-.6px;margin:7px 0}
        .performance-toolbar p,.pm-panel-title p{color:#A79A8E;font-size:12px;margin:0;line-height:1.6}
        .pm-actions{display:flex;gap:9px;flex-wrap:wrap}
        .pm-actions button,.pm-modal-actions button{min-height:41px;border-radius:10px;padding:0 14px;font-size:12px;font-weight:750;cursor:pointer}
        .pm-primary{border:1px solid #FF9A4E;background:#FF7A18;color:#1B1008}
        .pm-secondary{border:1px solid #45372B;background:transparent;color:#F8F5EF}
        .pm-primary:disabled{opacity:.45;cursor:not-allowed}
        .pm-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
        .pm-kpis article,.pm-panel{background:#1A1411;border:1px solid #362B24;border-radius:15px;padding:17px}
        .pm-kpis span{display:block;color:#A79A8E;font-size:11px}.pm-kpis b{display:block;font-size:23px;margin:10px 0 5px}.pm-kpis small{font-size:10px;color:#796F66}
        .pm-columns{display:grid;grid-template-columns:1fr 1.2fr;gap:14px}
        .pm-panel-title{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.pm-panel-title h3{font-size:16px;margin:0 0 4px}.pm-panel-title>span{background:#FF7A1818;color:#FFB16F;border-radius:20px;padding:4px 9px;font-size:11px}
        .pm-empty{padding:25px 10px;text-align:center;color:#A79A8E;font-size:12px;line-height:1.6}
        .pm-goal-row,.pm-snapshot-row{padding:12px 0;border-top:1px solid #362B24;display:flex;justify-content:space-between;gap:12px;align-items:center}
        .pm-goal-row b,.pm-snapshot-row b{display:block;font-size:12px}.pm-goal-row small,.pm-snapshot-row small{display:block;color:#A79A8E;font-size:10px;margin-top:5px;line-height:1.5}.pm-goal-row>strong,.pm-snapshot-row>strong{text-align:right;white-space:nowrap;font-size:12px}.pm-goal-row>strong small,.pm-snapshot-row>strong small{display:inline;color:#A79A8E}
        .pm-notice,.pm-error{padding:11px 13px;border-radius:10px;font-size:12px;display:flex;justify-content:space-between;gap:12px}.pm-notice{background:#16D2A612;color:#9BE8D2;border:1px solid #16D2A644}.pm-notice button{background:none;border:0;color:inherit;text-decoration:underline;cursor:pointer}.pm-error{background:#E04A3F14;color:#FFB2AB;border:1px solid #E04A3F66}
        .pm-backdrop{position:fixed;inset:0;z-index:60;background:#050403D9;display:grid;place-items:center;padding:16px}.pm-modal{width:min(100%,720px);max-height:92vh;overflow:auto;position:relative;background:#1A1411;border:1px solid #614023;border-radius:17px;padding:25px;box-shadow:0 28px 90px #000B}.pm-close{position:absolute;right:14px;top:8px;background:transparent;border:0;color:#A79A8E;font-size:27px;cursor:pointer}.pm-modal h3{font-size:22px;margin:7px 0}.pm-modal>p{font-size:12px;line-height:1.6;color:#A79A8E;margin:0 0 18px}.pm-form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.pm-form-grid label{display:grid;gap:6px;font-size:11px;color:#D9CCBF;font-weight:650}.pm-form-grid .wide{grid-column:1/-1}.pm-form-grid input,.pm-form-grid select,.pm-form-grid textarea{width:100%;min-height:40px;border:1px solid #45372B;border-radius:9px;background:#100C09;color:#FBF6EF;padding:9px 11px;font:inherit}.pm-form-grid textarea{resize:vertical}.pm-modal-actions{display:flex;justify-content:flex-end;gap:9px;margin-top:18px}
        @media(max-width:850px){.pm-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.pm-columns{grid-template-columns:1fr}}
        @media(max-width:540px){.performance-toolbar{align-items:stretch}.pm-actions{width:100%}.pm-actions button{flex:1}.pm-form-grid{grid-template-columns:1fr}.pm-form-grid .wide{grid-column:auto}.pm-modal{padding:22px 16px}.pm-modal-actions{flex-direction:column-reverse}.pm-modal-actions button{width:100%}}
      `}</style>
    </section>
  );
}
