"use client";

import { useEffect, useMemo, useState } from "react";
import {
  calculateCampaignMetrics, profileLabel, resolveMetricProfile, sourceLabel,
  type CampaignSnapshot, type MetricProfile
} from "@/lib/axon-campaign-intelligence";

type Campaign = {
  id: string; name: string; channel?: string | null; objective?: string | null;
  metric_profile?: string | null; metric_profile_override?: string | null;
  optimization_goal?: string | null; status?: string; budget?: number | null;
};
type Snapshot = CampaignSnapshot;
type Metric = { key: string; label: string; value: number | null; detail: string; format: "number" | "money" | "percent" | "ratio" };
type Period = "7" | "30" | "90" | "current_month" | "previous_month";
type DateRange = { start: string; end: string; previousStart: string; previousEnd: string };

function localDate(date: Date): string {
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}
function getDateRange(period: Period): DateRange {
  const today = new Date();
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let start: Date, previousStart: Date, previousEnd: Date;
  if (period === "current_month") {
    start = new Date(end.getFullYear(), end.getMonth(), 1);
    previousEnd = new Date(start); previousEnd.setDate(previousEnd.getDate() - 1);
    previousStart = new Date(previousEnd.getFullYear(), previousEnd.getMonth(), 1);
  } else if (period === "previous_month") {
    end.setDate(0);
    start = new Date(end.getFullYear(), end.getMonth(), 1);
    previousEnd = new Date(start); previousEnd.setDate(previousEnd.getDate() - 1);
    previousStart = new Date(previousEnd.getFullYear(), previousEnd.getMonth(), 1);
  } else {
    const days = Number(period);
    start = new Date(end); start.setDate(start.getDate() - days + 1);
    previousEnd = new Date(start); previousEnd.setDate(previousEnd.getDate() - 1);
    previousStart = new Date(previousEnd); previousStart.setDate(previousStart.getDate() - days + 1);
  }
  return { start: localDate(start), end: localDate(end), previousStart: localDate(previousStart), previousEnd: localDate(previousEnd) };
}
function formatNumber(value: number | null): string {
  return value == null || !Number.isFinite(value) ? "—" : value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}
function formatMoney(value: number | null, currency: string | null, mixed: boolean): string {
  if (mixed) return "Moedas diferentes";
  if (value == null || !Number.isFinite(value)) return "—";
  try { return value.toLocaleString("pt-BR", { style: "currency", currency: currency || "BRL", maximumFractionDigits: 2 }); }
  catch { return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + " " + (currency || ""); }
}
function formatMetric(metric: Metric, currency: string | null, mixed: boolean, revenueIncomplete: boolean): string {
  if (metric.key === "revenue" && revenueIncomplete) return "Dados incompletos";
  if (metric.format === "money") return formatMoney(metric.value, currency, mixed);
  if (metric.format === "percent") return metric.value == null ? "—" : metric.value.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%";
  if (metric.format === "ratio") return metric.value == null ? "—" : metric.value.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "x";
  return formatNumber(metric.value);
}
function dateLabel(value: string): string {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(new Date(value + "T12:00:00"));
}
function periodLabel(period: Period): string {
  return ({ "7": "Últimos 7 dias", "30": "Últimos 30 dias", "90": "Últimos 90 dias", current_month: "Este mês", previous_month: "Mês passado" } as Record<Period, string>)[period];
}
function sourceLatest(rows: Snapshot[], source: string): string {
  return rows.filter((row) => row.source === source).reduce((latest, row) => row.created_at && row.created_at > latest ? row.created_at : latest, "");
}
function deltaPercent(current: number, previous: number): number | null {
  return previous > 0 ? ((current - previous) / previous) * 100 : null;
}
function createMetrics(metrics: ReturnType<typeof calculateCampaignMetrics>, profile: MetricProfile): Metric[] {
  const spend: Metric = { key: "spend", label: "Investimento", value: metrics.spend, detail: "Soma do investimento da origem selecionada.", format: "money" };
  const impressions: Metric = { key: "impressions", label: "Impressões", value: metrics.impressions, detail: "Exibições registradas pela plataforma.", format: "number" };
  const clicks: Metric = { key: "clicks", label: "Cliques", value: metrics.clicks, detail: "Cliques totais informados pela plataforma.", format: "number" };
  const ctr: Metric = { key: "ctr", label: "CTR", value: metrics.ctr, detail: "Cliques divididos pelas impressões.", format: "percent" };
  const cpc: Metric = { key: "cpc", label: "CPC", value: metrics.cpc, detail: "Investimento dividido pelos cliques.", format: "money" };
  const cpm: Metric = { key: "cpm", label: "CPM", value: metrics.cpm, detail: "Investimento por mil impressões.", format: "money" };
  const cost: Metric = { key: "cost", label: profile === "awareness" ? "CPM" : "Custo por resultado", value: metrics.costPerResult, detail: profile === "awareness" ? "Custo por mil impressões." : "Investimento dividido pelo resultado principal.", format: "money" };
  const primary: Metric = { key: "primary", label: metrics.primary.label, value: metrics.primary.value, detail: "Resultado principal definido pelo objetivo e configuração da campanha.", format: "number" };
  const withDeliveryMetrics = (objectiveMetrics: Metric[]): Metric[] => {
    const delivery: Metric[] = [
      impressions, clicks, ctr, cpc, cpm,
      { key: "reachDaily", label: "Maior alcance diário", value: metrics.reachMaxDaily, detail: "Maior alcance diário registrado; não soma pessoas únicas entre dias.", format: "number" }
    ];
    const unique = new Map<string, Metric>();
    [...objectiveMetrics, ...delivery].forEach((metric) => unique.set(metric.key, metric));
    return Array.from(unique.values());
  };

  switch (profile) {
    case "messages": return withDeliveryMetrics([{ ...primary, key: "messages" }, { ...cost, key: "costPerMessage", label: "Custo por conversa" }, spend, clicks, ctr]);
    case "followers": return withDeliveryMetrics([
      { ...primary, key: "followers" },
      { key: "profileVisits", label: "Visitas ao perfil", value: metrics.profileVisits, detail: "Visitas registradas; não equivalem a novos seguidores.", format: "number" },
      spend, { ...cost, key: "costPerFollower", label: "Custo por seguidor" }
    ]);
    case "engagement": return withDeliveryMetrics([{ ...primary, key: "engagements" }, { ...cost, key: "costPerEngagement", label: "Custo por engajamento" }, spend]);
    case "leads": return withDeliveryMetrics([{ ...primary, key: "leads" }, { ...cost, key: "costPerLead", label: "Custo por lead" }, spend]);
    case "sales": return withDeliveryMetrics([
      { ...primary, key: "purchases" },
      { key: "revenue", label: "Receita atribuída", value: metrics.revenue, detail: "Valor de compra atribuído pelo provedor; requer rastreamento de compra.", format: "money" },
      { key: "roas", label: "ROAS", value: metrics.roas, detail: "Receita atribuída dividida pelo investimento.", format: "ratio" },
      { key: "averageOrderValue", label: "Ticket médio atribuído", value: metrics.averageOrderValue, detail: "Receita atribuída dividida pelas compras atribuídas.", format: "money" },
      spend
    ]);
    case "traffic": return withDeliveryMetrics([
      { ...primary, key: "trafficResult" },
      { key: "landingViews", label: "Visualizações da página", value: metrics.landingPageViews, detail: "Visualizações da página de destino quando disponíveis.", format: "number" },
      spend
    ]);
    case "awareness": return withDeliveryMetrics([{ ...primary, key: "reach" }, cpm, spend]);
    case "video": return withDeliveryMetrics([
      { ...primary, key: "videoResult" },
      { key: "videoViews", label: "Visualizações de vídeo", value: metrics.videoViews, detail: "Visualizações informadas pelo provedor.", format: "number" },
      spend
    ]);
    default: return withDeliveryMetrics([primary, spend]);
  }
}
const defaults: Record<MetricProfile, string[]> = {
  messages: ["messages", "costPerMessage", "spend", "clicks"],
  followers: ["followers", "profileVisits", "spend", "costPerFollower"],
  engagement: ["engagements", "costPerEngagement", "spend", "impressions"],
  leads: ["leads", "costPerLead", "spend", "clicks"],
  sales: ["purchases", "revenue", "roas", "spend"],
  traffic: ["trafficResult", "landingViews", "spend", "cpc"],
  awareness: ["reach", "impressions", "cpm", "spend"],
  video: ["videoResult", "videoViews", "spend", "cpm"],
  other: ["primary", "spend", "impressions", "clicks"]
};

export default function CampaignPerformanceDetail({ campaign, snapshots, mode = "client" }: {
  campaign: Campaign; snapshots: Snapshot[]; mode?: "agency" | "client";
}) {
  const [period, setPeriod] = useState<Period>("30");
  const [compare, setCompare] = useState(true);
  const [sourceFilter, setSourceFilter] = useState("auto");
  const [selectedKeys, setSelectedKeys] = useState<string[]>(defaults.other);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);

  const sources = useMemo(
    () => Array.from(new Set(snapshots.map((row) => row.source).filter(Boolean))),
    [snapshots]
  );
  const preferredSource = useMemo(() => [...sources].sort(
    (a, b) => sourceLatest(snapshots, b).localeCompare(sourceLatest(snapshots, a))
  )[0] || "", [snapshots, sources]);
  const selectedSource = sourceFilter === "auto" || !sources.includes(sourceFilter) ? preferredSource : sourceFilter;
  const sourceRows = useMemo(
    () => snapshots.filter((row) => !selectedSource || row.source === selectedSource),
    [snapshots, selectedSource]
  );

  const range = getDateRange(period);
  const rows = useMemo(() => sourceRows.filter((row) =>
    row.period_start >= range.start && row.period_end <= range.end
  ).sort((a, b) => a.period_start.localeCompare(b.period_start)), [sourceRows, range.start, range.end]);
  const previousRows = useMemo(() => sourceRows.filter((row) =>
    row.period_start >= range.previousStart && row.period_end <= range.previousEnd
  ), [sourceRows, range.previousStart, range.previousEnd]);
  const partialRows = sourceRows.filter((row) =>
    row.period_start <= range.end && row.period_end >= range.start &&
    !(row.period_start >= range.start && row.period_end <= range.end)
  );

  const profile = resolveMetricProfile(campaign, sourceRows);
  const current = calculateCampaignMetrics(rows, profile);
  const previous = calculateCampaignMetrics(previousRows, profile);
  const allMetrics = createMetrics(current, profile);

  useEffect(() => {
    setPreferencesLoaded(false);
    try {
      const saved = window.localStorage.getItem("axon-campaign-metrics:" + campaign.id + ":" + profile);
      const parsed = saved ? JSON.parse(saved) : null;
      const allowed = new Set(createMetrics(calculateCampaignMetrics([], profile), profile).map((metric) => metric.key));
      setSelectedKeys(Array.isArray(parsed)
        ? parsed.filter((key: unknown) => typeof key === "string" && allowed.has(key))
        : defaults[profile]);
    } catch { setSelectedKeys(defaults[profile]); }
    setPreferencesLoaded(true);
  }, [campaign.id, profile]);

  useEffect(() => {
    if (!preferencesLoaded) return;
    try {
      window.localStorage.setItem("axon-campaign-metrics:" + campaign.id + ":" + profile, JSON.stringify(selectedKeys));
    } catch {}
  }, [campaign.id, profile, selectedKeys, preferencesLoaded]);

  const selectedMetrics = selectedKeys
    .map((key) => allMetrics.find((metric) => metric.key === key))
    .filter((metric): metric is Metric => Boolean(metric));
  const toggleMetric = (key: string) => setSelectedKeys((current) =>
    current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
  );
  const primaryDelta = deltaPercent(current.primary.value, previous.primary.value);
  const trendMap = new Map<string, number>();
  rows.forEach((row) => trendMap.set(row.period_start, (trendMap.get(row.period_start) || 0) + Number(row.spend || 0)));
  const trend = Array.from(trendMap.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-14);
  const maxSpend = Math.max(1, ...trend.map((item) => item[1]));
  const latestAt = current.latestAt
    ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(current.latestAt))
    : null;

  const insight = !rows.length
    ? "Não há registros completos dentro do período. Registros que atravessam o início ou o fim da janela não são rateados artificialmente."
    : current.spend != null && current.primary.value === 0
      ? "Há investimento registrado, mas nenhum resultado principal foi atribuído nos dados recebidos. Isso não prova ausência de vendas ou contatos fora do rastreamento da plataforma."
      : current.primary.value > 0
        ? current.spend == null
          ? formatNumber(current.primary.value) + " " + current.primary.label.toLocaleLowerCase("pt-BR") + " registrados. O investimento não pode ser consolidado porque há moedas diferentes."
          : formatNumber(current.primary.value) + " " + current.primary.label.toLocaleLowerCase("pt-BR") + " registrados, com " + formatMoney(current.spend, current.currency, current.mixedCurrencies) + " de investimento. O custo usa somente a origem selecionada."
        : "Os indicadores abaixo refletem os registros retornados pela origem selecionada.";

  return (
    <section className={"cp-campaign-detail " + mode}>
      <div className="cp-campaign-detail-head">
        <div><span className="cp-eyebrow">INTELIGÊNCIA DE CAMPANHA</span><h3>{campaign.name}</h3><p>{profileLabel(profile)} · {campaign.channel || "Canal não informado"}</p></div>
        <span className={"cp-status " + (campaign.status || "active")}>
          {campaign.status === "active" ? "Em andamento" : campaign.status === "paused" ? "Pausada" : campaign.status === "completed" ? "Concluída" : campaign.status === "cancelled" ? "Encerrada" : "Em planejamento"}
        </span>
      </div>
      <div className="cp-campaign-detail-meta">
        <span>Objetivo: <b>{campaign.objective || "Não informado"}</b></span>
        <span>Otimização: <b>{campaign.optimization_goal?.replace(/_/g, " ") || "Não informada"}</b></span>
        <span>Orçamento cadastrado: <b>{campaign.budget == null ? "—" : formatMoney(Number(campaign.budget), current.currency || "BRL", current.mixedCurrencies)}</b></span>
      </div>

      <section className="cp-intelligence-toolbar">
        <label>Período<select value={period} onChange={(event) => setPeriod(event.target.value as Period)}>
          <option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option><option value="90">Últimos 90 dias</option>
          <option value="current_month">Este mês</option><option value="previous_month">Mês passado</option>
        </select></label>
        {sources.length > 1 && <label>Origem dos dados<select value={selectedSource} onChange={(event) => setSourceFilter(event.target.value)}>
          {sources.map((source) => <option key={source} value={source}>{sourceLabel(source)}</option>)}
        </select></label>}
        <label className="cp-intelligence-compare"><input type="checkbox" checked={compare} onChange={(event) => setCompare(event.target.checked)} />Comparar com período anterior</label>
        <span className="cp-intelligence-period">{dateLabel(range.start)} – {dateLabel(range.end)}</span>
      </section>

      {sources.length > 1 && <div className="cp-intelligence-note">As origens são exibidas separadamente para evitar somar atribuições que podem representar os mesmos resultados. Selecione uma origem por vez.</div>}
      {current.mixedCurrencies && <div className="cp-intelligence-warning">Há moedas diferentes nesta origem e período. Valores financeiros e custos consolidados foram ocultados para evitar totais incorretos.</div>}
      {current.revenueIncomplete && profile === "sales" && <div className="cp-intelligence-note">Receita/ROAS não aparecem porque pelo menos um registro não trouxe valor de compra. Verifique o rastreamento antes de comparar retorno financeiro.</div>}
      {partialRows.length > 0 && <div className="cp-intelligence-note">{partialRows.length} registro(s) cobrem somente parte da janela e foram deixados de fora, sem rateio estimado.</div>}

      <section className="cp-metric-customizer">
        <div><b>Indicadores do objetivo</b><p>{profileLabel(profile)} · {selectedSource ? sourceLabel(selectedSource) : "Sem origem conectada"}</p></div>
        <details><summary>Personalizar indicadores <span>({selectedMetrics.length} selecionados)</span></summary>
          <div className="cp-metric-options">{allMetrics.map((metric) => <label key={metric.key}>
            <input type="checkbox" checked={selectedKeys.includes(metric.key)} onChange={() => toggleMetric(metric.key)} /><span>{metric.label}</span>
          </label>)}</div>
          <button type="button" className="cp-metric-reset" onClick={() => setSelectedKeys(defaults[profile])}>Restaurar padrão do objetivo</button>
        </details>
      </section>

      {selectedMetrics.length ? <div className="cp-campaign-detail-grid">{selectedMetrics.map((metric) => {
        const primaryKeys = ["primary", "messages", "followers", "engagements", "leads", "purchases", "trafficResult", "reach", "videoResult"];
        const showDelta = compare && primaryKeys.includes(metric.key);
        return <article key={metric.key}>
          <span>{metric.label}</span><b>{formatMetric(metric, current.currency, current.mixedCurrencies, current.revenueIncomplete)}</b>
          <small>{metric.detail}</small>
          {showDelta && <em>{primaryDelta == null ? "Sem base comparável no período anterior" :
            (primaryDelta > 0 ? "+" : "") + primaryDelta.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "% vs. período anterior"}</em>}
        </article>;
      })}</div> : <div className="cp-empty">Selecione pelo menos um indicador para visualizar os resultados.</div>}

      <div className="cp-campaign-detail-lower">
        <section className="cp-campaign-detail-panel">
          <div className="cp-panel-heading"><div><h4>Evolução do investimento</h4><p>{periodLabel(period)} · {trend.length} ponto(s) registrados</p></div></div>
          {!trend.length ? <div className="cp-empty">Sem dados de investimento neste período.</div> : <div className="cp-campaign-trend">
            {trend.map(([date, value]) => <div key={date}>
              <span title={formatMoney(value, current.currency, current.mixedCurrencies)} style={{ height: Math.max(4, value / maxSpend * 100) + "%" }} />
              <small>{dateLabel(date)}</small>
            </div>)}
          </div>}
        </section>
        <section className="cp-campaign-detail-panel">
          <div className="cp-panel-heading"><div><h4>Leitura dos resultados</h4><p>Resumo descritivo, sem presumir conversões não rastreadas</p></div></div>
          <p className="cp-campaign-insight">{insight}</p>
          <div className="cp-campaign-source-list">{selectedSource ? <span>{sourceLabel(selectedSource)}</span> : <span>Sem dados</span>}</div>
          <small className="cp-intelligence-freshness">{latestAt ? "Última atualização registrada: " + latestAt : "Ainda não há horário de atualização disponível."}</small>
        </section>
      </div>

      <div className="cp-campaign-history">
        <div className="cp-panel-heading"><div><h4>Histórico de resultados</h4><p>{periodLabel(period)} · origem selecionada</p></div><span>{rows.length} registro(s)</span></div>
        {!rows.length ? <div className="cp-empty">Os resultados aparecerão aqui após a primeira sincronização ou publicação manual.</div> :
          <div className="cp-campaign-history-scroll"><table>
            <thead><tr><th>Período</th><th>Origem</th><th>Investimento</th><th>{current.primary.label}</th><th>Impressões</th><th>Cliques</th></tr></thead>
            <tbody>{[...rows].reverse().map((row) => {
              const one = calculateCampaignMetrics([row], profile);
              return <tr key={row.id}>
                <td>{dateLabel(row.period_start)} – {dateLabel(row.period_end)}</td><td>{sourceLabel(row.source)}</td>
                <td>{formatMoney(one.spend, one.currency, one.mixedCurrencies)}</td><td>{formatNumber(one.primary.value)}</td>
                <td>{formatNumber(Number(row.impressions || 0))}</td><td>{formatNumber(Number(row.clicks || 0))}</td>
              </tr>;
            })}</tbody>
          </table></div>}
      </div>
      {mode === "agency" && <div className="cp-campaign-detail-note">Visão interna Axon. O perfil vem da configuração da campanha; fontes diferentes não são consolidadas automaticamente.</div>}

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
        .cp-intelligence-toolbar{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap;padding:12px;border:1px solid #49382B;border-radius:12px;background:#1B1511}
        .cp-intelligence-toolbar label{display:grid;gap:5px;color:#B8A99B;font-size:10px}
        .cp-intelligence-toolbar select{min-height:34px;min-width:125px;padding:0 9px;border:1px solid #59412E;border-radius:8px;background:#21170F;color:#F8F5EF;font-size:10px}
        .cp-intelligence-compare{display:flex!important;align-items:center;gap:7px!important;min-height:34px}.cp-intelligence-compare input{accent-color:#F47721}
        .cp-intelligence-period{margin-left:auto;color:#A79A8E;font-size:10px;white-space:nowrap}
        .cp-intelligence-note,.cp-intelligence-warning{padding:10px 12px;border:1px solid #49382B;border-radius:9px;background:#1D1712;color:#C6B8AA;font-size:10px;line-height:1.55}
        .cp-intelligence-warning{border-color:#76502E;background:#241A12;color:#F3C58D}
        .cp-intelligence-freshness{display:block;margin-top:8px;color:#8F8176;font-size:9px}
        .cp-campaign-detail .cp-metric-customizer{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;padding:12px 13px;border:1px solid #49382B;border-radius:11px;background:#21170F}
        .cp-metric-customizer>div>b{font-size:11px;color:#F8F0E8}.cp-metric-customizer>div>p{margin:4px 0 0;color:#A79A8E;font-size:10px;line-height:1.5}
        .cp-metric-customizer details{position:relative;min-width:190px}
        .cp-metric-customizer summary{cursor:pointer;list-style:none;border:1px solid #705039;border-radius:8px;padding:8px 10px;color:#FFB16F;font-size:10px;font-weight:750}
        .cp-metric-customizer summary::-webkit-details-marker{display:none}.cp-metric-customizer summary span{color:#C7A58A;font-weight:500}
        .cp-metric-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:12px 0;max-height:230px;overflow:auto}
        .cp-metric-options label{display:flex;align-items:center;gap:7px;min-width:0;color:#E8DDD2;font-size:10px;cursor:pointer}.cp-metric-options input{accent-color:#F47721;flex:none}
        .cp-metric-reset{border:0;background:transparent;color:#FFB16F;font-size:10px;font-weight:700;cursor:pointer}
        .cp-campaign-detail-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
        .cp-campaign-detail-grid article{min-width:0;padding:14px;border:1px solid #3F3026;border-radius:12px;background:linear-gradient(145deg,#1D1712,#17110E)}
        .cp-campaign-detail-grid article>span{display:block;color:#A79A8E;font-size:10px;line-height:1.4}
        .cp-campaign-detail-grid article>b{display:block;margin:8px 0 4px;color:#FFF8F0;font-size:22px;font-weight:800;overflow-wrap:anywhere}
        .cp-campaign-detail-grid article>small{display:block;color:#8F8176;font-size:9px;line-height:1.5}
        .cp-campaign-detail-grid article>em{display:block;margin-top:8px;color:#A79A8E;font-size:9px;font-style:normal}
        .cp-campaign-detail-lower{display:grid;grid-template-columns:1fr 1fr;gap:12px}
        .cp-campaign-detail-panel{min-width:0;padding:15px;border:1px solid #3F3026;border-radius:12px;background:#1A1411}
        .cp-campaign-detail-panel h4,.cp-campaign-history h4{margin:0 0 4px;color:#F8F0E8;font-size:12px}
        .cp-campaign-detail-panel .cp-panel-heading p,.cp-campaign-history .cp-panel-heading p{margin:0;color:#8F8176;font-size:9px}
        .cp-campaign-trend{height:145px;display:flex;align-items:flex-end;gap:8px;overflow-x:auto;padding:14px 2px 0}
        .cp-campaign-trend>div{height:100%;min-width:22px;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:6px}
        .cp-campaign-trend>div>span{display:block;width:100%;min-height:3px;border-radius:5px 5px 2px 2px;background:linear-gradient(180deg,#FFB16F,#F47721)}
        .cp-campaign-trend small{color:#8F8176;font-size:8px;white-space:nowrap}
        .cp-campaign-insight{margin:12px 0;color:#D9CABC;font-size:10px;line-height:1.7}
        .cp-campaign-source-list{display:flex;gap:6px;flex-wrap:wrap}.cp-campaign-source-list span{padding:5px 8px;border:1px solid #59412E;border-radius:20px;color:#FFB16F;font-size:8px}
        .cp-campaign-history{min-width:0;padding:15px;border:1px solid #3F3026;border-radius:12px;background:#1A1411}
        .cp-campaign-history>.cp-panel-heading{display:flex;justify-content:space-between;gap:10px;margin-bottom:12px}
        .cp-campaign-history>.cp-panel-heading>span{color:#A79A8E;font-size:9px}.cp-campaign-history-scroll{overflow-x:auto}
        .cp-campaign-history table{width:100%;border-collapse:collapse;min-width:570px}
        .cp-campaign-history th,.cp-campaign-history td{padding:9px 8px;border-bottom:1px solid #30251D;text-align:left;color:#D9CABC;font-size:9px;white-space:nowrap}
        .cp-campaign-history th{color:#9E8F82;font-weight:750}
        .cp-campaign-detail-note{padding:10px;border-left:2px solid #F47721;background:#21170F;color:#C6B8AA;font-size:10px;line-height:1.6}
        @media(max-width:760px){.cp-campaign-detail-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.cp-campaign-detail-lower{grid-template-columns:1fr}.cp-intelligence-period{width:100%;margin-left:0}}
        @media(max-width:420px){.cp-campaign-detail-grid article{padding:11px}.cp-campaign-detail-grid article>b{font-size:19px}.cp-campaign-detail-head h3{font-size:17px}}
      `}</style>
    </section>
  );
}
