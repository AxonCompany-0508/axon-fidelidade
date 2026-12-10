"use client";

import { useEffect, useMemo, useState } from "react";

type Campaign = {
  id: string; name: string; channel?: string | null; objective?: string | null;
  metric_profile?: string | null; metric_profile_override?: string | null;
  optimization_goal?: string | null; status?: string; budget?: number | null;
  start_date?: string | null; end_date?: string | null;
};
type Snapshot = {
  id: string; source: string; period_start: string; period_end: string;
  spend: number; impressions: number; reach: number; clicks: number; leads: number;
  conversions: number; conversion_value: number | null; metric_profile?: string | null;
  primary_result_type?: string | null; primary_result_value?: number | null;
  cost_per_result?: number | null; instagram_profile_follows?: number | null;
  instagram_profile_visits?: number | null; post_engagements?: number | null;
  messaging_conversations?: number | null; website_leads?: number | null;
  landing_page_views?: number | null; video_views?: number | null;
  link_clicks?: number | null; frequency?: number | null;
};
type Metric = { key: string; label: string; value: string; detail: string };
function money(value: number | null) {
  return value == null || !Number.isFinite(value) ? "—" : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });
}
function num(value: number | null) {
  return value == null || !Number.isFinite(value) ? "—" : value.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}
function day(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(new Date(value + "T12:00:00"));
}
function inferredProfile(campaign: Campaign, rows: Snapshot[]) {
  if (campaign.metric_profile_override) return campaign.metric_profile_override;
  const saved = rows.find((row) => row.metric_profile && row.metric_profile !== "other")?.metric_profile;
  if (saved) return saved;
  if (campaign.metric_profile && campaign.metric_profile !== "other") return campaign.metric_profile;
  const value = String(campaign.objective || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
  if (/(MENSAG|CONVERSA|WHATSAPP)/.test(value)) return "messages";
  if (/(SEGUIDOR|FOLLOWER|VISITA.*PERFIL|PROFILE.*VISIT)/.test(value)) return "followers";
  if (/(ENGAJ|POST.*ENGAGEMENT)/.test(value)) return "engagement";
  if (/(LEAD|CADASTRO|FORMULARIO)/.test(value)) return "leads";
  if (/(VENDA|COMPRA|PURCHASE|SALES)/.test(value)) return "sales";
  if (/(TRAFEGO|TRAFFIC|CLIQUE.*LINK)/.test(value)) return "traffic";
  if (/(RECONHEC|AWARENESS|ALCANCE|REACH)/.test(value)) return "awareness";
  if (/(VIDEO|THRUPLAY)/.test(value)) return "video";
  return "other";
}
function primary(profile: string, rows: Snapshot[]) {
  const sum = (key: keyof Snapshot) => rows.reduce((total, row) => total + Number(row[key] || 0), 0);
  if (profile === "followers") return { label: "Novos seguidores", value: sum("instagram_profile_follows") };
  if (profile === "engagement") return { label: "Interações em publicações", value: sum("post_engagements") };
  if (profile === "messages") return { label: "Mensagens iniciadas", value: sum("messaging_conversations") };
  if (profile === "leads") return { label: "Leads gerados", value: sum("website_leads") || sum("leads") };
  if (profile === "sales") return { label: "Compras", value: sum("conversions") };
  if (profile === "traffic") {
    const views = sum("landing_page_views");
    return views > 0 ? { label: "Visualizações da página", value: views } : { label: "Cliques no link", value: sum("link_clicks") || sum("clicks") };
  }
  if (profile === "awareness") return { label: "Alcance máximo diário", value: rows.reduce((max, row) => Math.max(max, Number(row.reach || 0)), 0) };
  if (profile === "video") {
    const plays = rows.reduce((total, row) => total + (row.primary_result_type === "thruplays" ? Number(row.primary_result_value || 0) : 0), 0);
    return plays > 0 ? { label: "ThruPlays", value: plays } : { label: "Visualizações de vídeo", value: sum("video_views") };
  }
  return { label: "Cliques", value: sum("clicks") };
}
const profileNames: Record<string, string> = {
  followers: "Crescimento de seguidores", engagement: "Engajamento", messages: "Mensagens",
  leads: "Geração de leads", traffic: "Tráfego", sales: "Vendas", awareness: "Reconhecimento",
  video: "Visualizações de vídeo", other: "Objetivo geral"
};
const defaultMetrics: Record<string, string[]> = {
  messages: ["messages", "costPerMessage", "conversions", "spend"],
  followers: ["followers", "engagements", "clicks", "spend"],
  engagement: ["engagements", "followers", "clicks", "spend"],
  leads: ["leads", "costPerLead", "spend", "clicks"],
  sales: ["purchases", "revenue", "roas", "spend"],
  traffic: ["linkClicks", "landingViews", "cpc", "spend"],
  awareness: ["reach", "impressions", "cpm", "spend"],
  video: ["videoViews", "thruplays", "spend", "cpm"],
  other: ["primary", "spend", "impressions", "clicks"]
};
const metricLabels: Record<string, string> = {
  messages: "Mensagens iniciadas", costPerMessage: "Custo por mensagem",
  conversions: "Conversões atribuídas", spend: "Investimento",
  followers: "Novos seguidores", engagements: "Interações em publicações",
  clicks: "Cliques", leads: "Leads gerados", costPerLead: "Custo por lead",
  purchases: "Compras", revenue: "Receita atribuída", roas: "ROAS",
  linkClicks: "Cliques no link", landingViews: "Visualizações da página",
  cpc: "Custo por clique", reach: "Alcance", impressions: "Impressões",
  cpm: "CPM", videoViews: "Visualizações de vídeo", thruplays: "ThruPlays",
  primary: "Resultado principal", profileVisits: "Visitas ao perfil", ctr: "CTR"
};

export default function CampaignPerformanceDetail({
  campaign, snapshots, mode = "client"
}: {
  campaign: Campaign; snapshots: Snapshot[]; mode?: "agency" | "client";
}) {
  const rows = useMemo(() => [...snapshots].sort((a, b) => a.period_start.localeCompare(b.period_start)), [snapshots]);
  const profile = inferredProfile(campaign, rows);
  const result = primary(profile, rows);
  const spend = rows.reduce((sum, row) => sum + Number(row.spend || 0), 0);
  const impressions = rows.reduce((sum, row) => sum + Number(row.impressions || 0), 0);
  const clicks = rows.reduce((sum, row) => sum + Number(row.clicks || 0), 0);
  const reach = rows.reduce((max, row) => Math.max(max, Number(row.reach || 0)), 0);
  const revenue = rows.reduce((sum, row) => sum + Number(row.conversion_value || 0), 0);
  const followers = rows.reduce((sum, row) => sum + Number(row.instagram_profile_follows || 0), 0);
  const engagements = rows.reduce((sum, row) => sum + Number(row.post_engagements || 0), 0);
  const messages = rows.reduce((sum, row) => sum + Number(row.messaging_conversations || 0), 0);
  const leads = rows.reduce((sum, row) => sum + Number(row.website_leads || row.leads || 0), 0);
  const purchases = rows.reduce((sum, row) => sum + Number(row.conversions || 0), 0);
  const linkClicks = rows.reduce((sum, row) => sum + Number(row.link_clicks || 0), 0) || clicks;
  const landingViews = rows.reduce((sum, row) => sum + Number(row.landing_page_views || 0), 0);
  const videoViews = rows.reduce((sum, row) => sum + Number(row.video_views || 0), 0);
  const thruplays = rows.reduce((sum, row) => sum + (row.primary_result_type === "thruplays" ? Number(row.primary_result_value || 0) : 0), 0);
  const profileVisits = rows.reduce((sum, row) => sum + Number(row.instagram_profile_visits || 0), 0);
  const ctr = impressions > 0 ? clicks / impressions * 100 : null;
  const cpc = clicks > 0 ? spend / clicks : null;
  const cpm = impressions > 0 ? spend / impressions * 1000 : null;
  const costPerMessage = messages > 0 ? spend / messages : null;
  const costPerLead = leads > 0 ? spend / leads : null;
  const roas = spend > 0 && revenue > 0 ? revenue / spend : null;
  const trend = rows.slice(-14);
  const maxSpend = Math.max(1, ...trend.map((row) => Number(row.spend || 0)));
  const allMetrics: Metric[] = [
    { key: "messages", label: metricLabels.messages, value: num(messages), detail: "Conversas iniciadas atribuídas à campanha" },
    { key: "costPerMessage", label: metricLabels.costPerMessage, value: money(costPerMessage), detail: "Investimento dividido pelas mensagens iniciadas" },
    { key: "conversions", label: metricLabels.conversions, value: num(rows.reduce((sum, row) => sum + Number(row.conversions || 0), 0)), detail: "Conversões atribuídas pela plataforma" },
    { key: "spend", label: metricLabels.spend, value: money(spend), detail: "Investimento total no período" },
    { key: "followers", label: metricLabels.followers, value: num(followers), detail: "Novos seguidores atribuídos à campanha" },
    { key: "engagements", label: metricLabels.engagements, value: num(engagements), detail: "Interações registradas, incluindo curtidas e reações quando fornecidas pela plataforma" },
    { key: "clicks", label: metricLabels.clicks, value: num(clicks), detail: "Cliques registrados nos anúncios" },
    { key: "leads", label: metricLabels.leads, value: num(leads), detail: "Cadastros e leads atribuídos à campanha" },
    { key: "costPerLead", label: metricLabels.costPerLead, value: money(costPerLead), detail: "Investimento dividido pelos leads gerados" },
    { key: "purchases", label: metricLabels.purchases, value: num(purchases), detail: "Compras/conversões atribuídas" },
    { key: "revenue", label: metricLabels.revenue, value: money(revenue), detail: "Valor de conversão informado pela plataforma" },
    { key: "roas", label: metricLabels.roas, value: roas == null ? "—" : roas.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "x", detail: "Receita atribuída dividida pelo investimento" },
    { key: "linkClicks", label: metricLabels.linkClicks, value: num(linkClicks), detail: "Cliques em links dos anúncios" },
    { key: "landingViews", label: metricLabels.landingViews, value: num(landingViews), detail: "Visualizações de página de destino" },
    { key: "cpc", label: metricLabels.cpc, value: money(cpc), detail: "Investimento dividido pelos cliques" },
    { key: "reach", label: metricLabels.reach, value: num(reach), detail: "Maior alcance diário registrado; não soma pessoas únicas entre dias" },
    { key: "impressions", label: metricLabels.impressions, value: num(impressions), detail: "Exibições dos anúncios" },
    { key: "cpm", label: metricLabels.cpm, value: money(cpm), detail: "Custo por mil impressões" },
    { key: "videoViews", label: metricLabels.videoViews, value: num(videoViews), detail: "Visualizações de vídeo registradas" },
    { key: "thruplays", label: metricLabels.thruplays, value: num(thruplays), detail: "Reproduções qualificadas (ThruPlays)" },
    { key: "profileVisits", label: metricLabels.profileVisits, value: num(profileVisits), detail: "Visitas ao perfil do Instagram" },
    { key: "ctr", label: metricLabels.ctr, value: ctr == null ? "—" : ctr.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%", detail: "Cliques divididos pelas impressões" },
    { key: "primary", label: result.label, value: num(result.value), detail: "Resultado principal conforme o objetivo da campanha" }
  ];
  const [selectedKeys, setSelectedKeys] = useState<string[]>(defaultMetrics[profile] || defaultMetrics.other);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  useEffect(() => {
    setPreferencesLoaded(false);
    try {
      const saved = window.localStorage.getItem("axon-campaign-metrics:" + campaign.id);
      const parsed = saved ? JSON.parse(saved) : null;
      const allowed = new Set(allMetrics.map((metric) => metric.key));
      setSelectedKeys(Array.isArray(parsed) ? parsed.filter((key: unknown) => typeof key === "string" && allowed.has(key)) : (defaultMetrics[profile] || defaultMetrics.other));
    } catch {
      setSelectedKeys(defaultMetrics[profile] || defaultMetrics.other);
    }
    setPreferencesLoaded(true);
  }, [campaign.id, profile]);
  useEffect(() => {
    if (preferencesLoaded) {
      try { window.localStorage.setItem("axon-campaign-metrics:" + campaign.id, JSON.stringify(selectedKeys)); } catch {}
    }
  }, [campaign.id, selectedKeys, preferencesLoaded]);
  const selectedMetrics = selectedKeys.map((key) => allMetrics.find((metric) => metric.key === key)).filter((metric): metric is Metric => Boolean(metric));
  const toggleMetric = (key: string) => setSelectedKeys((current) => current.includes(key)
    ? current.filter((item) => item !== key)
    : [...current, key]);
  const insight = !rows.length
    ? "Ainda não há registros de performance para esta campanha neste período."
    : spend > 0 && result.value === 0
      ? "Há investimento registrado, mas nenhum resultado principal atribuído no período."
      : "Os indicadores abaixo refletem os dados registrados e sincronizados para esta campanha.";
  return (
    <section className={"cp-campaign-detail " + mode}>
      <div className="cp-campaign-detail-head">
        <div><span className="cp-eyebrow">DESEMPENHO INDIVIDUAL</span><h3>{campaign.name}</h3><p>{profileNames[profile] || "Objetivo geral"} · {campaign.channel || "Canal não informado"}</p></div>
        <span className={"cp-status " + (campaign.status || "active")}>{campaign.status === "active" ? "Em andamento" : campaign.status === "paused" ? "Pausada" : campaign.status === "completed" ? "Concluída" : campaign.status === "cancelled" ? "Encerrada" : "Em planejamento"}</span>
      </div>
      <div className="cp-campaign-detail-meta"><span>Objetivo: <b>{campaign.objective || "Não informado"}</b></span><span>Otimização: <b>{campaign.optimization_goal?.replace(/_/g, " ") || "Não informada"}</b></span><span>Orçamento: <b>{campaign.budget == null ? "—" : money(campaign.budget)}</b></span></div>
      <section className="cp-metric-customizer">
        <div><b>Métricas em destaque</b><p>Selecione os indicadores mais importantes para esta campanha. A escolha fica salva neste dispositivo.</p></div>
        <details><summary>Personalizar métricas <span>({selectedMetrics.length} selecionadas)</span></summary>
          <div className="cp-metric-options">{allMetrics.map((metric) => <label key={metric.key}><input type="checkbox" checked={selectedKeys.includes(metric.key)} onChange={() => toggleMetric(metric.key)} /><span>{metric.label}</span></label>)}</div>
          <button type="button" className="cp-metric-reset" onClick={() => setSelectedKeys(defaultMetrics[profile] || defaultMetrics.other)}>Restaurar padrão do objetivo</button>
        </details>
      </section>
      {selectedMetrics.length ? <div className="cp-campaign-detail-grid">{selectedMetrics.map((item) => <article key={item.key}><span>{item.label}</span><b>{item.value}</b><small>{item.detail}</small></article>)}</div> : <div className="cp-empty">Selecione ao menos uma métrica para exibir os indicadores em destaque.</div>}
      <div className="cp-campaign-detail-lower">
        <section className="cp-campaign-detail-panel"><div className="cp-panel-heading"><div><h4>Evolução do investimento</h4><p>Últimos registros disponíveis</p></div></div>
          {!trend.length ? <div className="cp-empty">Sem dados de investimento neste período.</div> : <div className="cp-campaign-trend">{trend.map((row) => <div key={row.id}><span title={money(Number(row.spend || 0))} style={{ height: Math.max(4, Number(row.spend || 0) / maxSpend * 100) + "%" }} /><small>{day(row.period_start)}</small></div>)}</div>}
        </section>
        <section className="cp-campaign-detail-panel"><div className="cp-panel-heading"><div><h4>Leitura da campanha</h4><p>Resumo objetivo dos dados</p></div></div><p className="cp-campaign-insight">{insight}</p><div className="cp-campaign-source-list">{Array.from(new Set(rows.map((row) => row.source))).map((source) => <span key={source}>{source === "meta_ads" ? "Meta Ads" : source === "google_ads" ? "Google Ads" : source === "manual" ? "Registro manual" : source}</span>)}</div></section>
      </div>
      {mode === "agency" && <div className="cp-campaign-detail-note">Visão interna da Axon: use os indicadores para avaliar a entrega e decidir os próximos ajustes. A classificação de objetivo pode ser revisada na central de campanhas.</div>}
      <div className="cp-campaign-history"><div className="cp-panel-heading"><div><h4>Histórico de resultados</h4><p>Registros por período, sem misturar objetivos diferentes</p></div><span>{rows.length} registros</span></div>
        {!rows.length ? <div className="cp-empty">Os resultados aparecerão aqui após a primeira sincronização ou publicação manual.</div> : <div className="cp-campaign-history-scroll"><table><thead><tr><th>Período</th><th>Origem</th><th>Investimento</th><th>{result.label}</th><th>Impressões</th><th>Cliques</th></tr></thead><tbody>{[...rows].reverse().map((row) => <tr key={row.id}><td>{day(row.period_start)} – {day(row.period_end)}</td><td>{row.source === "meta_ads" ? "Meta Ads" : row.source === "google_ads" ? "Google Ads" : row.source === "manual" ? "Manual" : row.source}</td><td>{money(Number(row.spend || 0))}</td><td>{num(primary(profile, [row]).value)}</td><td>{num(Number(row.impressions || 0))}</td><td>{num(Number(row.clicks || 0))}</td></tr>)}</tbody></table></div>}
      </div>
      <style jsx>{`
        .cp-campaign-detail .cp-eyebrow{display:block;color:#FF9B55;font-size:9px;font-weight:800;letter-spacing:1.4px}
        .cp-campaign-detail .cp-status{display:inline-flex;align-items:center;border:1px solid #59412E;border-radius:20px;padding:5px 9px;color:#E9D8C8;background:#21170F;font-size:9px;font-weight:750;white-space:nowrap}
        .cp-campaign-detail .cp-status.active{color:#8DE1B5;border-color:#286447;background:#10251A}
        .cp-campaign-detail .cp-status.paused{color:#F6CB80;border-color:#705329;background:#2A2112}
        .cp-campaign-detail .cp-panel-heading{display:flex;justify-content:space-between;align-items:center;gap:10px}
        .cp-campaign-detail .cp-empty{padding:16px 8px;color:#A79A8E;font-size:11px;line-height:1.6}
        .cp-campaign-detail{display:grid;gap:16px;color:#F8F5EF;min-width:0}
        .cp-campaign-detail-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;min-width:0}
        .cp-campaign-detail-head h3{font-size:20px;margin:5px 0;overflow-wrap:anywhere}.cp-campaign-detail-head p{margin:0;color:#A79A8E;font-size:11px}
        .cp-campaign-detail-meta{display:flex;gap:10px 20px;flex-wrap:wrap;color:#A79A8E;font-size:10px}.cp-campaign-detail-meta b{color:#F4EADF;font-weight:650}
        .cp-metric-customizer{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;padding:12px 13px;border:1px solid #49382B;border-radius:11px;background:#21170F}
        .cp-metric-customizer>div>b{font-size:11px;color:#F8F0E8}.cp-metric-customizer>div>p{margin:4px 0 0;color:#A79A8E;font-size:10px;line-height:1.5}
        .cp-metric-customizer details{position:relative;min-width:190px}.cp-metric-customizer summary{cursor:pointer;list-style:none;border:1px solid #705039;border-radius:8px;padding:8px 10px;color:#FFB16F;font-size:10px;font-weight:750}.cp-metric-customizer summary::-webkit-details-marker{display:none}.cp-metric-customizer summary span{color:#C7A58A;font-weight:500}
        .cp-metric-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:12px 0;max-height:230px;overflow:auto}.cp-metric-options label{display:flex;align-items:center;gap:7px;min-width:0;color:#E8DDD2;font-size:10px;cursor:pointer}.cp-metric-options input{accent-color:#F47721;flex:none}
        .cp-metric-reset{border:0;background:transparent;color:#FFB16F;font-size:10px;font-weight:700;cursor:pointer;padding:4px 0}
        .cp-campaign-detail-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;min-width:0}
        .cp-campaign-detail-grid article,.cp-campaign-detail-panel{background:#17120F;border:1px solid #382C24;border-radius:12px;padding:13px;min-width:0}
        .cp-campaign-detail-grid span{display:block;color:#A79A8E;font-size:10px}.cp-campaign-detail-grid b{display:block;font-size:19px;margin:8px 0 4px;overflow-wrap:anywhere}.cp-campaign-detail-grid small{display:block;color:#81766D;font-size:9px;line-height:1.45}
        .cp-campaign-detail-lower{display:grid;grid-template-columns:1.2fr 1fr;gap:10px;min-width:0}
        .cp-campaign-detail-panel .cp-panel-heading{margin-bottom:10px}.cp-campaign-detail-panel h4,.cp-campaign-history h4{margin:0;font-size:12px}.cp-campaign-detail-panel .cp-panel-heading p,.cp-campaign-history .cp-panel-heading p{margin:4px 0 0;color:#8F8174;font-size:10px}
        .cp-campaign-trend{height:130px;display:flex;align-items:flex-end;gap:8px;padding-top:12px}.cp-campaign-trend>div{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:7px}.cp-campaign-trend span{display:block;width:min(100%,24px);min-height:3px;background:linear-gradient(180deg,#FFB16F,#F47721);border-radius:5px 5px 2px 2px}.cp-campaign-trend small{font-size:8px;color:#A79A8E}
        .cp-campaign-insight{font-size:11px;line-height:1.65;color:#D8CABC;margin:0 0 12px}.cp-campaign-source-list{display:flex;gap:6px;flex-wrap:wrap}.cp-campaign-source-list span{font-size:9px;border:1px solid #49382B;padding:5px 8px;border-radius:20px;color:#FFB16F}
        .cp-campaign-detail-note{padding:10px 12px;border:1px solid #49382B;background:#21170F;border-radius:10px;color:#D9B996;font-size:10px;line-height:1.5}
        .cp-campaign-history{border:1px solid #382C24;border-radius:12px;padding:13px;background:#17120F;min-width:0}.cp-campaign-history>.cp-panel-heading{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}.cp-campaign-history>.cp-panel-heading>span{font-size:10px;color:#A79A8E}
        .cp-campaign-history-scroll{overflow:auto}.cp-campaign-history table{width:100%;border-collapse:collapse;min-width:520px;font-size:10px}.cp-campaign-history th{text-align:left;color:#A79A8E;font-weight:650;padding:9px;border-bottom:1px solid #382C24}.cp-campaign-history td{padding:10px 9px;border-bottom:1px solid #2A211B;color:#E8DDD2;white-space:nowrap}
        @media(max-width:700px){.cp-campaign-detail-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.cp-campaign-detail-lower{grid-template-columns:1fr}.cp-campaign-detail-head h3{font-size:17px}.cp-metric-customizer{align-items:stretch}.cp-metric-customizer details{width:100%}.cp-metric-options{grid-template-columns:1fr}}
      `}</style>
    </section>
  );
}
