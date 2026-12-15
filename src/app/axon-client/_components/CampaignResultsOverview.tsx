"use client";

import { useMemo, useState } from "react";
import {
  profileLabel,
  resolveMetricProfile,
  sourceLabel,
  type CampaignSnapshot,
  type CampaignProfileSource,
  type MetricProfile
} from "@/lib/axon-campaign-intelligence";

type Snapshot = CampaignSnapshot & {
  client_id?: string | null;
  campaign_id?: string | null;
  currency?: string | null;
};
type Campaign = CampaignProfileSource & {
  id: string;
  name?: string;
};

type MetricCardData = {
  key: string;
  label: string;
  value: number;
  hint: string;
};

type ObjectiveGroup = {
  profile: MetricProfile;
  resultLabel: string;
  result: number;
  spend: number;
  impressions: number;
  campaignIds: Set<string>;
};

function valueOf(value: unknown): number {
  const result = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(result) ? result : 0;
}

function numberLabel(value: number): string {
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

function moneyLabel(value: number, currency: string | null, mixed: boolean): string {
  if (mixed) return "Moedas diferentes";
  try {
    return value.toLocaleString("pt-BR", {
      style: "currency",
      currency: currency || "BRL",
      maximumFractionDigits: 2
    });
  } catch {
    return numberLabel(value) + " " + (currency || "");
  }
}

function dateTimeLabel(value: string | null): string {
  if (!value) return "Atualização não informada";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Atualização não informada";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit"
  }).format(date);
}

function deduplicateRollups(rows: Snapshot[]): Snapshot[] {
  const groups = new Map<string, Snapshot[]>();
  rows.forEach((row) => {
    const key = [row.client_id || "single-client", row.source, row.period_start, row.period_end].join("|");
    const current = groups.get(key) || [];
    current.push(row);
    groups.set(key, current);
  });

  return Array.from(groups.values()).flatMap((group) => {
    const accountRows = group.filter((row) => !row.campaign_id);
    return accountRows.length ? accountRows : group;
  });
}

function resultForProfile(row: Snapshot, profile: MetricProfile): { label: string; value: number } {
  const primaryType = String(row.primary_result_type || "").toLowerCase();
  const primaryValue = valueOf(row.primary_result_value);
  switch (profile) {
    case "followers":
      return {
        label: "Novos seguidores",
        value: primaryType === "followers" ? primaryValue : valueOf(row.instagram_profile_follows)
      };
    case "engagement":
      return {
        label: "Engajamentos",
        value: primaryType === "engagements" ? primaryValue : valueOf(row.post_engagements)
      };
    case "messages":
      return {
        label: "Conversas iniciadas",
        value: primaryType === "conversations" ? primaryValue : valueOf(row.messaging_conversations)
      };
    case "leads":
      return {
        label: "Leads gerados",
        value: primaryType === "leads" ? primaryValue : Math.max(valueOf(row.website_leads), valueOf(row.leads))
      };
    case "sales":
      return {
        label: "Compras atribuídas",
        value: ["purchases", "purchase"].includes(primaryType) ? primaryValue : valueOf(row.conversions)
      };
    case "traffic":
      return valueOf(row.landing_page_views) > 0
        ? { label: "Visualizações da página", value: valueOf(row.landing_page_views) }
        : { label: "Cliques no link", value: valueOf(row.link_clicks) || valueOf(row.clicks) };
    case "awareness":
      return { label: "Impressões", value: valueOf(row.impressions) };
    case "video":
      return primaryType === "thruplays"
        ? { label: "ThruPlays", value: primaryValue }
        : { label: "Visualizações de vídeo", value: valueOf(row.video_views) };
    default:
      return { label: "Cliques", value: valueOf(row.clicks) };
  }
}

function MetricCard({ metric, prominent = false }: { metric: MetricCardData; prominent?: boolean }) {
  return (
    <article className={"axon-results-metric" + (prominent ? " prominent" : "")}>
      <span>{metric.label}</span>
      <strong>{numberLabel(metric.value)}</strong>
      <small>{metric.hint}</small>
    </article>
  );
}

export default function CampaignResultsOverview({
  snapshots,
  campaigns = [],
  variant = "full",
  title
}: {
  snapshots: Snapshot[];
  campaigns?: Campaign[];
  variant?: "compact" | "full";
  title?: string;
}) {
  const [sourceFilter, setSourceFilter] = useState("auto");
  const sources = useMemo(
    () => Array.from(new Set(snapshots.map((row) => row.source).filter(Boolean))),
    [snapshots]
  );
  const sourceLatest = (source: string) => snapshots
    .filter((row) => row.source === source)
    .reduce((latest, row) => row.created_at && row.created_at > latest ? row.created_at : latest, "");
  const preferredSource = useMemo(
    () => [...sources].sort((a, b) => sourceLatest(b).localeCompare(sourceLatest(a)))[0] || "",
    [snapshots, sources]
  );
  const selectedSource = sourceFilter === "auto" || !sources.includes(sourceFilter)
    ? preferredSource
    : sourceFilter;

  const sourceRows = useMemo(
    () => snapshots.filter((row) => !selectedSource || row.source === selectedSource),
    [snapshots, selectedSource]
  );
  const rows = useMemo(() => deduplicateRollups(sourceRows), [sourceRows]);
  const currencySet = Array.from(new Set(rows.map((row) => String(row.currency || "BRL").toUpperCase())));
  const mixedCurrencies = currencySet.length > 1;
  const currency = currencySet.length === 1 ? currencySet[0] : null;
  const hasData = rows.length > 0;
  const totalSpend = mixedCurrencies ? null : rows.reduce((sum, row) => sum + valueOf(row.spend), 0);
  const sumField = (key: keyof Snapshot) => rows.reduce((sum, row) => sum + valueOf(row[key]), 0);
  const impressions = sumField("impressions");
  const clicks = sumField("clicks");
  const followers = rows.reduce((sum, row) => {
    const primary = String(row.primary_result_type || "").toLowerCase();
    return sum + (primary === "followers" ? valueOf(row.primary_result_value) : valueOf(row.instagram_profile_follows));
  }, 0);
  const profileVisits = sumField("instagram_profile_visits");
  const conversations = rows.reduce((sum, row) => {
    const primary = String(row.primary_result_type || "").toLowerCase();
    return sum + (primary === "conversations" ? valueOf(row.primary_result_value) : valueOf(row.messaging_conversations));
  }, 0);
  const engagements = rows.reduce((sum, row) => {
    const primary = String(row.primary_result_type || "").toLowerCase();
    return sum + (primary === "engagements" ? valueOf(row.primary_result_value) : valueOf(row.post_engagements));
  }, 0);
  const leads = rows.reduce((sum, row) => {
    const primary = String(row.primary_result_type || "").toLowerCase();
    return sum + (primary === "leads" ? valueOf(row.primary_result_value) : Math.max(valueOf(row.website_leads), valueOf(row.leads)));
  }, 0);
  const purchases = rows.reduce((sum, row) => {
    const primary = String(row.primary_result_type || "").toLowerCase();
    return sum + (["purchases", "purchase"].includes(primary) ? valueOf(row.primary_result_value) : valueOf(row.conversions));
  }, 0);
  const linkClicks = sumField("link_clicks") || clicks;
  const landingViews = sumField("landing_page_views");
  const videoViews = sumField("video_views");
  const peakReach = rows.reduce((peak, row) => Math.max(peak, valueOf(row.reach)), 0);
  const ctr = impressions > 0 ? clicks / impressions * 100 : null;
  const cpc = totalSpend != null && clicks > 0 ? totalSpend / clicks : null;
  const cpm = totalSpend != null && impressions > 0 ? totalSpend / impressions * 1000 : null;
  const latestAt = rows.reduce<string | null>((latest, row) => {
    const next = row.created_at || null;
    return next && (!latest || next > latest) ? next : latest;
  }, null);

  const campaignMap = new Map(campaigns.map((campaign) => [campaign.id, campaign]));
  const objectiveGroups = new Map<MetricProfile, ObjectiveGroup>();
  // Objective cards use campaign-level records so account rollups cannot hide the individual campaign goals.
  // The headline metric totals above continue to use deduplicated account rollups.
  const objectiveRows = sourceRows.some((row) => Boolean(row.campaign_id))
    ? sourceRows.filter((row) => Boolean(row.campaign_id))
    : rows;
  objectiveRows.forEach((row) => {
    const campaign = row.campaign_id ? campaignMap.get(row.campaign_id) : undefined;
    const profile = resolveMetricProfile(
      campaign || {
        objective: row.objective,
        optimization_goal: row.optimization_goal,
        metric_profile: row.metric_profile
      } satisfies CampaignProfileSource,
      [row]
    );
    if (profile === "other") return;
    const result = resultForProfile(row, profile);
    const group = objectiveGroups.get(profile) || {
      profile,
      resultLabel: result.label,
      result: 0,
      spend: 0,
      impressions: 0,
      campaignIds: new Set<string>()
    };
    group.result += result.value;
    group.spend += valueOf(row.spend);
    group.impressions += valueOf(row.impressions);
    if (row.campaign_id) group.campaignIds.add(row.campaign_id);
    objectiveGroups.set(profile, group);
  });

  const priority: MetricProfile[] = ["messages", "leads", "sales", "followers", "engagement", "traffic", "awareness", "video"];
  const groupedResults = priority
    .map((profile) => objectiveGroups.get(profile))
    .filter((group): group is ObjectiveGroup => Boolean(group && (group.result > 0 || group.spend > 0)));

  const primaryMetrics: MetricCardData[] = [
    { key: "followers", label: "Novos seguidores", value: followers, hint: "Seguidores atribuídos pela plataforma" },
    { key: "messages", label: "Conversas iniciadas", value: conversations, hint: "Mensagens atribuídas aos anúncios" },
    { key: "engagement", label: "Engajamentos", value: engagements, hint: "Interações registradas nos anúncios" },
    { key: "leads", label: "Leads", value: leads, hint: "Cadastros e contatos registrados" },
    { key: "purchases", label: "Compras", value: purchases, hint: "Compras atribuídas pela plataforma" },
    { key: "profileVisits", label: "Visitas ao perfil", value: profileVisits, hint: "Visitas registradas ao perfil" },
    { key: "linkClicks", label: "Cliques no link", value: linkClicks, hint: "Cliques direcionados ao destino" },
    { key: "landingViews", label: "Visualizações da página", value: landingViews, hint: "Aberturas registradas da página" }
  ];
  const deliveryMetrics: MetricCardData[] = [
    { key: "impressions", label: "Impressões", value: impressions, hint: "Quantidade de exibições dos anúncios" },
    { key: "reach", label: "Pico de alcance", value: peakReach, hint: "Maior alcance registrado em um dia" },
    { key: "video", label: "Visualizações de vídeo", value: videoViews, hint: "Visualizações informadas pela plataforma" },
    { key: "clicks", label: "Cliques", value: clicks, hint: "Todos os cliques informados pela plataforma" }
  ];

  if (!hasData) {
    return (
      <section className="axon-results-overview">
        <div className="axon-results-empty">
          <span className="axon-results-eyebrow">RESULTADOS DO PERÍODO</span>
          <h3>{title || "Ainda não há resultados para exibir"}</h3>
          <p>Assim que a primeira sincronização ou publicação de resultados terminar, seguidores, conversas, engajamentos, leads e demais indicadores aparecerão aqui.</p>
        </div>
      </section>
    );
  }

  return (
    <section className={"axon-results-overview " + variant}>
      <div className="axon-results-heading">
        <div>
          <span className="axon-results-eyebrow">RESULTADOS DO PERÍODO</span>
          <h3>{title || (variant === "compact" ? "O que as campanhas entregaram" : "Visão clara dos resultados")}</h3>
          <p>Os indicadores abaixo incluem resultados principais e atividades complementares registradas pela plataforma.</p>
        </div>
        <div className="axon-results-source-control">
          {sources.length > 1 ? (
            <label>Origem dos dados
              <select value={selectedSource} onChange={(event) => setSourceFilter(event.target.value)}>
                {sources.map((source) => <option key={source} value={source}>{sourceLabel(source)}</option>)}
              </select>
            </label>
          ) : (
            <span>{selectedSource ? sourceLabel(selectedSource) : "Sem origem"}</span>
          )}
          <small>{rows.length} registros · {dateTimeLabel(latestAt)}</small>
        </div>
      </div>

      {totalSpend != null ? (
        <div className="axon-results-investment">
          <span>Investimento na origem selecionada</span>
          <strong>{moneyLabel(totalSpend, currency, mixedCurrencies)}</strong>
          <small>{numberLabel(impressions)} impressões · {numberLabel(clicks)} cliques{ctr == null ? "" : " · CTR " + ctr.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%"}</small>
        </div>
      ) : (
        <div className="axon-results-warning">Há moedas diferentes na origem selecionada. O investimento consolidado e os custos foram ocultados para não apresentar uma soma incorreta.</div>
      )}

      <div className="axon-results-section-head">
        <div><b>Resultados que você quer acompanhar</b><span>Seguidores, mensagens, engajamento, leads e vendas aparecem sempre que houver dados.</span></div>
      </div>
      <div className="axon-results-metrics-grid">
        {primaryMetrics.map((metric) => <MetricCard key={metric.key} metric={metric} prominent />)}
      </div>

      {groupedResults.length > 0 && (
        <section className="axon-results-objectives">
          <div className="axon-results-section-head">
            <div><b>Resultados por objetivo de campanha</b><span>Mostra o resultado principal de cada tipo de campanha, sem misturar objetivos diferentes.</span></div>
          </div>
          <div className="axon-results-objectives-grid">
            {groupedResults.map((group) => {
              const cost = group.profile === "awareness"
                ? (group.impressions > 0 ? group.spend / group.impressions * 1000 : null)
                : (group.result > 0 ? group.spend / group.result : null);
              return (
                <article className="axon-results-objective-card" key={group.profile}>
                  <span>{profileLabel(group.profile)}</span>
                  <strong>{numberLabel(group.result)}</strong>
                  <b>{group.resultLabel}</b>
                  <small>{moneyLabel(group.spend, currency, mixedCurrencies)} investidos{cost == null ? "" : " · " + moneyLabel(cost, currency, mixedCurrencies) + (group.profile === "awareness" ? " de CPM" : " por resultado")}</small>
                  <em>{group.campaignIds.size ? group.campaignIds.size + (group.campaignIds.size === 1 ? " campanha" : " campanhas") : "Registro sem campanha vinculada"}</em>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {variant === "full" && (
        <section className="axon-results-delivery">
          <div className="axon-results-section-head">
            <div><b>Entrega e tráfego</b><span>Indicadores de apoio para entender distribuição e navegação dos anúncios.</span></div>
          </div>
          <div className="axon-results-delivery-grid">
            {deliveryMetrics.map((metric) => <MetricCard key={metric.key} metric={metric} />)}
            <article className="axon-results-delivery-stat">
              <span>CPC médio</span><strong>{cpc == null ? "—" : moneyLabel(cpc, currency, mixedCurrencies)}</strong><small>Investimento dividido por cliques.</small>
            </article>
            <article className="axon-results-delivery-stat">
              <span>CPM médio</span><strong>{cpm == null ? "—" : moneyLabel(cpm, currency, mixedCurrencies)}</strong><small>Investimento por mil impressões.</small>
            </article>
          </div>
        </section>
      )}
      {mixedCurrencies && <div className="axon-results-warning">Há mais de uma moeda nos registros da origem selecionada. Os indicadores de quantidade continuam disponíveis, mas os valores financeiros não foram somados.</div>}
      <p className="axon-results-footnote">Seguidores, conversas, engajamentos e compras são eventos atribuídos pela plataforma. Indicadores complementares não significam que todas as campanhas tenham sido otimizadas para esses resultados.</p>

      <style jsx>{`
        .axon-results-overview{display:grid;gap:16px;min-width:0;color:#F8F5EF}
        .axon-results-empty{padding:22px;border:1px dashed #59412E;border-radius:14px;background:#18120E}
        .axon-results-eyebrow{font-size:9px;font-weight:850;letter-spacing:1.5px;color:#F3A56B}
        .axon-results-empty h3,.axon-results-heading h3{margin:5px 0 4px;font-size:18px;letter-spacing:-.3px}
        .axon-results-empty p,.axon-results-heading p{margin:0;color:#A99B8E;font-size:11px;line-height:1.6}
        .axon-results-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap}
        .axon-results-source-control{display:grid;gap:5px;min-width:180px;text-align:right}
        .axon-results-source-control label{display:grid;gap:5px;color:#C7B8A9;font-size:10px;text-align:left}
        .axon-results-source-control select{min-height:36px;padding:0 10px;border:1px solid #5B4330;border-radius:9px;background:#1B1511;color:#F8F5EF;font-size:11px}
        .axon-results-source-control>span{justify-self:end;padding:7px 10px;border:1px solid #59412E;border-radius:8px;color:#F5B77F;font-size:10px;font-weight:750}
        .axon-results-source-control small{color:#8F8176;font-size:9px}
        .axon-results-investment{display:flex;align-items:center;gap:8px 18px;flex-wrap:wrap;padding:13px 16px;border:1px solid #5B4330;border-radius:12px;background:linear-gradient(110deg,#25180F,#19120E)}
        .axon-results-investment span{color:#D7C4B3;font-size:11px}
        .axon-results-investment strong{color:#FFF6ED;font-size:21px;font-weight:850}
        .axon-results-investment small{margin-left:auto;color:#A99B8E;font-size:10px}
        .axon-results-section-head{display:flex;justify-content:space-between;gap:10px;align-items:flex-end}
        .axon-results-section-head>div{display:grid;gap:4px}
        .axon-results-section-head b{font-size:12px;color:#F8EFE5}
        .axon-results-section-head span{font-size:10px;line-height:1.5;color:#96887C}
        .axon-results-metrics-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px}
        .axon-results-metric,.axon-results-delivery-stat{display:grid;gap:5px;min-width:0;padding:13px;border:1px solid #44352B;border-radius:12px;background:#1A1411}
        .axon-results-metric.prominent{background:linear-gradient(145deg,#211810,#17110D)}
        .axon-results-metric>span,.axon-results-delivery-stat>span{color:#B9AA9B;font-size:10px;line-height:1.4}
        .axon-results-metric>strong,.axon-results-delivery-stat>strong{color:#FFF8F0;font-size:22px;font-weight:850;overflow-wrap:anywhere}
        .axon-results-metric>small,.axon-results-delivery-stat>small{color:#8F8176;font-size:9px;line-height:1.45}
        .axon-results-objectives{display:grid;gap:10px}
        .axon-results-objectives-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}
        .axon-results-objective-card{display:grid;gap:5px;min-width:0;padding:14px;border:1px solid #47382D;border-radius:12px;background:#1A1411}
        .axon-results-objective-card>span{color:#D3A37E;font-size:9px;font-weight:800;letter-spacing:.3px;text-transform:uppercase}
        .axon-results-objective-card>strong{font-size:23px;color:#FFF6ED;overflow-wrap:anywhere}
        .axon-results-objective-card>b{font-size:10px;color:#D1C2B4;font-weight:650}
        .axon-results-objective-card>small{color:#A99B8E;font-size:9px;line-height:1.5}
        .axon-results-objective-card>em{color:#82766C;font-size:9px;font-style:normal}
        .axon-results-delivery{display:grid;gap:10px}
        .axon-results-delivery-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px}
        .axon-results-warning{padding:11px 13px;border:1px solid #79512E;border-radius:10px;background:#241A12;color:#F0C48F;font-size:10px;line-height:1.6}
        .axon-results-footnote{margin:0;color:#82766C;font-size:9px;line-height:1.6}
        .compact .axon-results-metrics-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
        .compact .axon-results-objectives-grid{grid-template-columns:repeat(4,minmax(0,1fr))}
        @media(max-width:860px){.axon-results-metrics-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.axon-results-objectives-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.axon-results-delivery-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.compact .axon-results-objectives-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
        @media(max-width:520px){.axon-results-investment small{width:100%;margin-left:0}.axon-results-source-control{width:100%;text-align:left}.axon-results-source-control>span{justify-self:start}.axon-results-objectives-grid{grid-template-columns:1fr}.axon-results-heading h3{font-size:16px}}
      `}</style>
    </section>
  );
}
