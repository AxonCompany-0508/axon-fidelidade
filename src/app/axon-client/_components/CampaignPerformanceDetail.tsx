"use client";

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
  if (profile === "engagement") return { label: "Engajamentos", value: sum("post_engagements") };
  if (profile === "messages") return { label: "Conversas iniciadas", value: sum("messaging_conversations") };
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
export default function CampaignPerformanceDetail({
  campaign, snapshots, mode = "client"
}: {
  campaign: Campaign; snapshots: Snapshot[]; mode?: "agency" | "client";
}) {
  const rows = [...snapshots].sort((a, b) => a.period_start.localeCompare(b.period_start));
  const profile = inferredProfile(campaign, rows);
  const result = primary(profile, rows);
  const spend = rows.reduce((sum, row) => sum + Number(row.spend || 0), 0);
  const impressions = rows.reduce((sum, row) => sum + Number(row.impressions || 0), 0);
  const clicks = rows.reduce((sum, row) => sum + Number(row.clicks || 0), 0);
  const reach = rows.reduce((max, row) => Math.max(max, Number(row.reach || 0)), 0);
  const revenue = rows.reduce((sum, row) => sum + Number(row.conversion_value || 0), 0);
  const ctr = impressions > 0 ? clicks / impressions * 100 : null;
  const cpc = clicks > 0 ? spend / clicks : null;
  const cpm = impressions > 0 ? spend / impressions * 1000 : null;
  const cost = result.value > 0 ? spend / result.value : null;
  const roas = spend > 0 && revenue > 0 ? revenue / spend : null;
  const trend = rows.slice(-14);
  const maxSpend = Math.max(1, ...trend.map((row) => Number(row.spend || 0)));
  const metrics = [
    { label: "Investimento", value: money(spend), detail: "No período carregado" },
    { label: result.label, value: num(result.value), detail: profileNames[profile] || "Resultado principal" },
    { label: profile === "awareness" ? "CPM" : "Custo por resultado", value: profile === "awareness" ? money(cpm) : money(cost), detail: "Custo médio registrado" },
    { label: "Impressões", value: num(impressions), detail: "Exibições dos anúncios" },
    { label: "Alcance", value: num(reach), detail: "Maior alcance diário, sem somar pessoas únicas" },
    { label: "Cliques", value: num(clicks), detail: "Cliques registrados" },
    { label: "CTR", value: ctr == null ? "—" : ctr.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%", detail: "Cliques / impressões" },
    { label: "CPC", value: money(cpc), detail: "Custo médio por clique" }
  ];
  if (profile === "sales") metrics.push({ label: "Receita atribuída", value: money(revenue), detail: "Valor informado pela plataforma" }, { label: "ROAS", value: roas == null ? "—" : roas.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "x", detail: "Receita / investimento" });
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
      <div className="cp-campaign-detail-grid">{metrics.map((item) => <article key={item.label}><span>{item.label}</span><b>{item.value}</b><small>{item.detail}</small></article>)}</div>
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
        .cp-campaign-detail{display:grid;gap:16px;color:#F8F5EF}
        .cp-campaign-detail-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
        .cp-campaign-detail-head h3{font-size:20px;margin:5px 0}.cp-campaign-detail-head p{margin:0;color:#A79A8E;font-size:11px}
        .cp-campaign-detail-meta{display:flex;gap:10px 20px;flex-wrap:wrap;color:#A79A8E;font-size:10px}.cp-campaign-detail-meta b{color:#F4EADF;font-weight:650}
        .cp-campaign-detail-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}
        .cp-campaign-detail-grid article,.cp-campaign-detail-panel{background:#17120F;border:1px solid #382C24;border-radius:12px;padding:13px}
        .cp-campaign-detail-grid span{display:block;color:#A79A8E;font-size:10px}.cp-campaign-detail-grid b{display:block;font-size:19px;margin:8px 0 4px}.cp-campaign-detail-grid small{display:block;color:#81766D;font-size:9px;line-height:1.45}
        .cp-campaign-detail-lower{display:grid;grid-template-columns:1.2fr 1fr;gap:10px}
        .cp-campaign-detail-panel .cp-panel-heading{margin-bottom:10px}.cp-campaign-detail-panel h4,.cp-campaign-history h4{margin:0;font-size:12px}.cp-campaign-detail-panel .cp-panel-heading p,.cp-campaign-history .cp-panel-heading p{margin:4px 0 0;color:#8F8174;font-size:10px}
        .cp-campaign-trend{height:130px;display:flex;align-items:flex-end;gap:8px;padding-top:12px}.cp-campaign-trend>div{flex:1;min-width:0;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:7px}.cp-campaign-trend span{display:block;width:min(100%,24px);min-height:3px;background:linear-gradient(180deg,#FFB16F,#F47721);border-radius:5px 5px 2px 2px}.cp-campaign-trend small{font-size:8px;color:#A79A8E}
        .cp-campaign-insight{font-size:11px;line-height:1.65;color:#D8CABC;margin:0 0 12px}.cp-campaign-source-list{display:flex;gap:6px;flex-wrap:wrap}.cp-campaign-source-list span{font-size:9px;border:1px solid #49382B;padding:5px 8px;border-radius:20px;color:#FFB16F}
        .cp-campaign-detail-note{padding:10px 12px;border:1px solid #49382B;background:#21170F;border-radius:10px;color:#D9B996;font-size:10px;line-height:1.5}
        .cp-campaign-history{border:1px solid #382C24;border-radius:12px;padding:13px;background:#17120F}.cp-campaign-history>.cp-panel-heading{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}.cp-campaign-history>.cp-panel-heading>span{font-size:10px;color:#A79A8E}
        .cp-campaign-history-scroll{overflow:auto}.cp-campaign-history table{width:100%;border-collapse:collapse;min-width:520px;font-size:10px}.cp-campaign-history th{text-align:left;color:#A79A8E;font-weight:650;padding:9px;border-bottom:1px solid #382C24}.cp-campaign-history td{padding:10px 9px;border-bottom:1px solid #2A211B;color:#E8DDD2;white-space:nowrap}
        @media(max-width:700px){.cp-campaign-detail-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.cp-campaign-detail-lower{grid-template-columns:1fr}.cp-campaign-detail-head h3{font-size:17px}}
      `}</style>
    </section>
  );
}
