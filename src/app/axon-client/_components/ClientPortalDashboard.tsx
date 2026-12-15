"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { criarCliente } from "@/lib/supabase/client";
import AxonClientBrand from "./Brand";
import NotificationCenter from "./NotificationCenter";
import CampaignPerformanceDetail from "./CampaignPerformanceDetail";
import { calculateCampaignMetrics, resolveMetricProfile, sourceLabel } from "@/lib/axon-campaign-intelligence";
import { dispatchAxonClientNotification } from "@/lib/axon-client-notifications";
import "./client-portal-dashboard.css";

type ClientProfile = { id: string; agency_id: string; name: string; company_name: string | null; email: string | null; phone: string | null; company_logo_url: string | null };
type Campaign = { id: string; name: string; description?: string | null; channel: string | null; objective: string | null; metric_profile?: string | null; metric_profile_override?: string | null; optimization_goal?: string | null; status: string; budget: number | null; start_date: string | null; end_date: string | null };
type Delivery = { id: string; title: string; description: string | null; file_url: string | null; file_name: string | null; approval_status: string; client_comment: string | null; created_at: string };
type Message = { id: string; body: string; sender_user_id: string | null; sender_type: string; created_at: string };
type Snapshot = { id: string; campaign_id: string | null; source: string; period_start: string; period_end: string; spend: number; impressions: number; reach: number; clicks: number; leads: number; conversions: number; conversion_value: number | null; currency: string; notes: string | null; created_at: string; metric_profile?: string | null; objective?: string | null; optimization_goal?: string | null; primary_result_type?: string | null; primary_result_value?: number | null; cost_per_result?: number | null; instagram_profile_follows?: number | null; instagram_profile_visits?: number | null; post_engagements?: number | null; messaging_conversations?: number | null; website_leads?: number | null; landing_page_views?: number | null; video_views?: number | null; link_clicks?: number | null; frequency?: number | null; result_breakdown?: Record<string, unknown> | null };
type Goal = { id: string; name: string; metric_key: string; target_value: number; period_start: string; period_end: string; notes: string | null; is_active: boolean };
type PerformanceSyncStatus = {
  status: "connected" | "attention" | "pending" | "not_connected";
  account_count: number;
  pending_count: number;
  error_count: number;
  last_synced_at: string | null;
  last_run_status: string | null;
  last_run_at: string | null;
  sync_interval_hours: number;
};
type Tab = "overview" | "performance" | "campaigns" | "deliveries" | "messages";
type Period = "7" | "10" | "15" | "20" | "30" | "60" | "90" | "365" | "current_month" | "previous_month";
const tabIcons: Record<Tab, string> = { overview: "⌂", performance: "↗", campaigns: "◈", deliveries: "▣", messages: "✉" };

function isoDate(value: Date) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}
function dateLabel(value: string, full = false) {
  const date = new Date(value + (value.length === 10 ? "T12:00:00" : ""));
  return new Intl.DateTimeFormat("pt-BR", full ? { day: "2-digit", month: "long", year: "numeric" } : { day: "2-digit", month: "short" }).format(date);
}
function dateTimeLabel(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}
function money(value: number | null | undefined) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 2 });
}
function numberLabel(value: number | null | undefined) {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return Number(value).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}
function percent(value: number | null) {
  return value == null || !Number.isFinite(value) ? "—" : value.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%";
}
function statusLabel(value: string) {
  const names: Record<string, string> = { active: "Em andamento", planning: "Em planejamento", draft: "Em planejamento", paused: "Pausada", completed: "Concluída", cancelled: "Encerrada" };
  return names[value] || value;
}
function sourceLabel(value: string) {
  const names: Record<string, string> = { meta_ads: "Meta Ads", google_ads: "Google Ads", manual: "Registro manual", other: "Outra origem" };
  return names[value] || value;
}
function objectiveLabel(value: string | null | undefined) {
  if (!value?.trim()) return "Objetivo não informado";
  const key = value.trim().toUpperCase().replace(/[\s-]+/g, "_");
  const names: Record<string, string> = {
    MESSAGES: "Mensagens",
    OUTCOME_SALES: "Vendas",
    SALES: "Vendas",
    LEADS: "Geração de leads",
    OUTCOME_LEADS: "Geração de leads",
    TRAFFIC: "Tráfego",
    OUTCOME_TRAFFIC: "Tráfego",
    AWARENESS: "Reconhecimento",
    OUTCOME_AWARENESS: "Reconhecimento",
    ENGAGEMENT: "Engajamento",
    APP_PROMOTION: "Promoção de aplicativo"
  };
  return names[key] || value.replace(/_/g, " ").toLocaleLowerCase("pt-BR");
}
function campaignDisplayName(campaign: Campaign) {
  const original = campaign.name?.trim() || "";
  const cleaned = original
    .replace(/^\[\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}\]\s*/i, "")
    .replace(/https?:\/\/[^\s"'<>]+/gi, "")
    .replace(/\b(promovendo|promover|promoted|boosting|boosted)\b/gi, "")
    .replace(/[“”'‘’"]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—:|]+|[\s\-–—:|]+$/g, "")
    .trim();
  if (cleaned.length >= 4 && !/^(https?:|www\.)/i.test(cleaned)) return cleaned;
  return campaign.objective
    ? "Campanha de " + objectiveLabel(campaign.objective).toLocaleLowerCase("pt-BR")
    : "Campanha sem título";
}
function metricLabel(value: string) {
  const names: Record<string, string> = {
    leads: "Leads", conversions: "Conversões", spend: "Investimento", clicks: "Cliques",
    impressions: "Impressões", revenue: "Receita atribuída", followers: "Novos seguidores",
    profile_visits: "Visitas ao perfil", engagements: "Engajamentos", conversations: "Conversas",
    purchases: "Compras", video_views: "Visualizações de vídeo", landing_page_views: "Visualizações da página",
    reach: "Alcance"
  };
  return names[value] || value;
}
function metricValue(snapshot: Snapshot, key: string) {
  if (key === "revenue") return Number(snapshot.conversion_value || 0);
  if (key === "followers") return Number(snapshot.instagram_profile_follows || 0);
  if (key === "profile_visits") return Number(snapshot.instagram_profile_visits || 0);
  if (key === "engagements") return Number(snapshot.post_engagements || 0);
  if (key === "conversations") return Number(snapshot.messaging_conversations || 0);
  if (key === "leads") return Number(snapshot.website_leads || snapshot.leads || 0);
  if (key === "purchases" || key === "conversions") return Number(snapshot.conversions || 0);
  return Number((snapshot as unknown as Record<string, number>)[key] || 0);
}

function metricKeyProfile(key: string): string | null {
  const profiles: Record<string, string> = {
    followers: "followers",
    profile_visits: "followers",
    engagements: "engagement",
    conversations: "messages",
    leads: "leads",
    purchases: "sales",
    conversions: "sales",
    revenue: "sales",
    landing_page_views: "traffic",
    video_views: "video",
    reach: "awareness"
  };
  return profiles[key] || null;
}

function snapshotMetricProfile(snapshot: Snapshot, campaigns: Campaign[]) {
  if (snapshot.metric_profile && snapshot.metric_profile !== "other") return snapshot.metric_profile;
  const campaign = campaigns.find((item) => item.id === snapshot.campaign_id);
  return campaign ? campaignMetricProfile(campaign, [snapshot]) : (snapshot.metric_profile || "other");
}
function objectiveMetricProfile(objective: string | null | undefined) {
  const key = String(objective || "").toUpperCase();
  if (["OUTCOME_LEADS", "LEAD_GENERATION", "LEADS"].includes(key)) return "leads";
  if (["OUTCOME_SALES", "CONVERSIONS", "SALES", "PRODUCT_CATALOG_SALES"].includes(key)) return "sales";
  if (["OUTCOME_TRAFFIC", "LINK_CLICKS", "TRAFFIC"].includes(key)) return "traffic";
  if (["OUTCOME_AWARENESS", "BRAND_AWARENESS", "REACH", "AWARENESS", "LOCAL_AWARENESS"].includes(key)) return "awareness";
  if (["VIDEO_VIEWS"].includes(key)) return "video";
  if (["MESSAGES"].includes(key)) return "messages";
  if (["OUTCOME_ENGAGEMENT", "POST_ENGAGEMENT", "ENGAGEMENT"].includes(key)) return "engagement";

  const normalized = key.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/(MENSAG|CONVERSA|WHATSAPP)/.test(normalized)) return "messages";
  if (/(SEGUIDOR|FOLLOWER|VISITA.*PERFIL|PROFILE.*VISIT)/.test(normalized)) return "followers";
  if (/(ENGAJ|POST.*ENGAGEMENT)/.test(normalized)) return "engagement";
  if (/(LEAD|CADASTRO|FORMULARIO)/.test(normalized)) return "leads";
  if (/(VENDA|COMPRA|PURCHASE|SALES)/.test(normalized)) return "sales";
  if (/(TRAFEGO|TRAFFIC|CLIQUE.*LINK)/.test(normalized)) return "traffic";
  if (/(RECONHEC|AWARENESS|ALCANCE|REACH)/.test(normalized)) return "awareness";
  if (/(VIDEO|THRUPLAY)/.test(normalized)) return "video";
  return "other";
}
function campaignMetricProfile(campaign: Campaign, related: Snapshot[] = []) {
  if (campaign.metric_profile_override) return campaign.metric_profile_override;
  const stored = related.find((item) => item.metric_profile && item.metric_profile !== "other")?.metric_profile;
  if (stored) return stored;
  if (campaign.metric_profile && campaign.metric_profile !== "other") return campaign.metric_profile;
  const snapshotProfile = related.find((item) => item.metric_profile)?.metric_profile;
  return snapshotProfile || objectiveMetricProfile(campaign.objective);
}
function profileLabel(profile: string) {
  const names: Record<string, string> = {
    followers: "Crescimento de seguidores",
    engagement: "Engajamento",
    messages: "Mensagens",
    leads: "Geração de leads",
    traffic: "Tráfego",
    sales: "Vendas",
    awareness: "Reconhecimento",
    video: "Visualizações de vídeo",
    other: "Objetivo geral"
  };
  return names[profile] || "Objetivo geral";
}
function profileResult(snapshots: Snapshot[], profile: string) {
  const sum = (key: keyof Snapshot) => snapshots.reduce((total, item) => total + Number(item[key] || 0), 0);
  switch (profile) {
    case "followers":
      return { type: "followers", label: "Novos seguidores", value: sum("instagram_profile_follows") };
    case "engagement": return { type: "engagements", label: "Engajamentos", value: sum("post_engagements") };
    case "messages": return { type: "conversations", label: "Conversas iniciadas", value: sum("messaging_conversations") };
    case "leads": return { type: "leads", label: "Leads gerados", value: sum("website_leads") || sum("leads") };
    case "sales": return { type: "purchases", label: "Compras", value: sum("conversions") };
    case "traffic": {
      const views = sum("landing_page_views");
      return views > 0
        ? { type: "landing_page_views", label: "Visualizações da página", value: views }
        : { type: "link_clicks", label: "Cliques no link", value: sum("link_clicks") || sum("clicks") };
    }
    case "awareness": return { type: "reach", label: "Maior alcance diário", value: snapshots.reduce((max, item) => Math.max(max, Number(item.reach || 0)), 0) };
    case "video": {
      const thruplays = snapshots.reduce((total, item) =>
        total + (item.primary_result_type === "thruplays" ? Number(item.primary_result_value || 0) : 0), 0);
      return thruplays > 0
        ? { type: "thruplays", label: "ThruPlays", value: thruplays }
        : { type: "video_views", label: "Visualizações de vídeo", value: sum("video_views") };
    }
    default: return { type: "clicks", label: "Cliques", value: sum("clicks") };
  }
}
function aggregate(snapshots: Snapshot[]) {
  return snapshots.reduce((total, item) => ({
    spend: total.spend + Number(item.spend || 0),
    impressions: total.impressions + Number(item.impressions || 0),
    reach: total.reach + Number(item.reach || 0),
    clicks: total.clicks + Number(item.clicks || 0),
    leads: total.leads + Number(item.leads || 0),
    conversions: total.conversions + Number(item.conversions || 0),
    revenue: total.revenue + Number(item.conversion_value || 0),
    followers: total.followers + Number(item.instagram_profile_follows || 0),
    profileVisits: total.profileVisits + Number(item.instagram_profile_visits || 0),
    engagements: total.engagements + Number(item.post_engagements || 0),
    conversations: total.conversations + Number(item.messaging_conversations || 0),
    landingPageViews: total.landingPageViews + Number(item.landing_page_views || 0),
    videoViews: total.videoViews + Number(item.video_views || 0)
  }), { spend: 0, impressions: 0, reach: 0, clicks: 0, leads: 0, conversions: 0, revenue: 0, followers: 0, profileVisits: 0, engagements: 0, conversations: 0, landingPageViews: 0, videoViews: 0 });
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
function comparison(current: number, previous: number) {
  return previous <= 0 ? null : ((current - previous) / previous) * 100;
}

export default function ClientPortalDashboard({
  profile, agencyName, userId, availableCompanies, campaigns: initialCampaigns, deliveries: initialDeliveries,
  messages: initialMessages, snapshots: initialSnapshots, goals: initialGoals
}: {
  profile: ClientProfile; agencyName: string; userId: string;
  availableCompanies: Array<{ id: string; name: string; company_name: string | null }>;
  campaigns: Campaign[]; deliveries: Delivery[]; messages: Message[]; snapshots: Snapshot[]; goals: Goal[];
}) {
  const supabase = useMemo(() => criarCliente(), []);
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("overview");
  const messageListRef = useRef<HTMLDivElement>(null);
  const [period, setPeriod] = useState<Period>("30");
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [deliveries, setDeliveries] = useState(initialDeliveries);
  const [deliverySignedUrls, setDeliverySignedUrls] = useState<Record<string, string>>({});
  const [messages, setMessages] = useState(initialMessages);
  const [snapshots, setSnapshots] = useState(initialSnapshots);
  const [performanceSync, setPerformanceSync] = useState<PerformanceSyncStatus | null>(null);
  const [messageText, setMessageText] = useState("");
  const [reviewingId, setReviewingId] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [reviewMode, setReviewMode] = useState<"approved" | "changes_requested">("approved");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("tab");
    const allowed: Tab[] = ["overview", "performance", "campaigns", "deliveries", "messages"];
    if (requested && allowed.includes(requested as Tab)) setTab(requested as Tab);
  }, []);

  useEffect(() => {
    setCampaigns(initialCampaigns);
  }, [initialCampaigns]);

  useEffect(() => {
    setDeliveries(initialDeliveries);
  }, [initialDeliveries]);

  useEffect(() => {
    setMessages(initialMessages);
  }, [initialMessages]);

  useEffect(() => {
    setSnapshots(initialSnapshots);
  }, [initialSnapshots]);

  const refreshPerformance = useCallback(async () => {
    const historyFrom = new Date();
    historyFrom.setFullYear(historyFrom.getFullYear() - 1);
    const historyStart = historyFrom.toISOString().slice(0, 10);
    const [snapshotResult, campaignResult, statusResult] = await Promise.all([
      supabase.from("axon_client_performance_snapshots")
        .select("id,campaign_id,source,period_start,period_end,spend,impressions,reach,clicks,leads,conversions,conversion_value,currency,notes,created_at,metric_profile,objective,optimization_goal,primary_result_type,primary_result_value,cost_per_result,instagram_profile_follows,instagram_profile_visits,post_engagements,messaging_conversations,website_leads,landing_page_views,video_views,link_clicks,frequency,result_breakdown")
        .eq("client_id", profile.id)
        .gte("period_end", historyStart)
        .order("period_start", { ascending: true })
        .limit(500),
      supabase.from("axon_client_campaigns")
        .select("id,name,description,channel,objective,metric_profile,metric_profile_override,optimization_goal,status,budget,start_date,end_date")
        .eq("client_id", profile.id)
        .order("created_at", { ascending: false }),
      supabase.rpc("axon_client_get_performance_sync_status", {
        p_client_id: profile.id,
        p_agency_id: profile.agency_id
      })
    ]);

    if (!snapshotResult.error && snapshotResult.data) setSnapshots(snapshotResult.data as Snapshot[]);
    if (!campaignResult.error && campaignResult.data) setCampaigns(campaignResult.data as Campaign[]);
    if (!statusResult.error && statusResult.data) setPerformanceSync(statusResult.data as PerformanceSyncStatus);
  }, [profile.agency_id, profile.id, supabase]);

  useEffect(() => {
    void refreshPerformance();
    const channel = supabase
      .channel("axon-client-performance-" + profile.id)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "axon_client_performance_snapshots",
        filter: "client_id=eq." + profile.id
      }, () => { void refreshPerformance(); })
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "axon_client_campaigns",
        filter: "client_id=eq." + profile.id
      }, () => { void refreshPerformance(); })
      .subscribe();

    const fallbackRefresh = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshPerformance();
    }, 5 * 60 * 1000);

    return () => {
      window.clearInterval(fallbackRefresh);
      void supabase.removeChannel(channel);
    };
  }, [profile.id, refreshPerformance, supabase]);

  useEffect(() => {
    if (tab !== "messages" || !messageListRef.current) return;
    messageListRef.current.scrollTo({ top: messageListRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, tab]);

  useEffect(() => {
    let active = true;
    async function resolveDeliveryFiles() {
      const entries = await Promise.all(deliveries.map(async (delivery) => {
        if (!delivery.file_url) return [delivery.id, ""] as const;
        if (/^https:\/\//i.test(delivery.file_url)) return [delivery.id, delivery.file_url] as const;
        const { data } = await supabase.storage.from("axon-client-deliveries").createSignedUrl(delivery.file_url, 60 * 60);
        return [delivery.id, data?.signedUrl || ""] as const;
      }));
      if (active) setDeliverySignedUrls(Object.fromEntries(entries.filter((entry) => entry[1])));
    }
    void resolveDeliveryFiles();
    return () => { active = false; };
  }, [deliveries, supabase]);

  useEffect(() => {
    let wasHidden = document.visibilityState === "hidden";
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const handleVisibility = () => {
      const isHidden = document.visibilityState === "hidden";
      if (wasHidden && !isHidden) router.refresh();
      wasHidden = isHidden;
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", handleVisibility);
    const refreshInterval = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 10 * 60 * 1000);
    return () => {
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(refreshInterval);
    };
  }, [router]);

  const companyName = profile.company_name?.trim() || profile.name;
  const latestMessage = messages[messages.length - 1] || null;
  const pending = deliveries.filter((item) => item.approval_status === "pending");
  const activeCampaigns = campaigns.filter((item) => item.status === "active");
  const dateRange = useMemo(() => {
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    let start = new Date(today);
    let end = new Date(today);
    if (period === "current_month") {
      start = new Date(today.getFullYear(), today.getMonth(), 1, 12);
    } else if (period === "previous_month") {
      start = new Date(today.getFullYear(), today.getMonth() - 1, 1, 12);
      end = new Date(today.getFullYear(), today.getMonth(), 0, 12);
    } else {
      start.setDate(start.getDate() - Number(period) + 1);
    }
    const durationDays = Math.round((end.getTime() - start.getTime()) / 86400000) + 1;
    const previousEnd = new Date(start);
    previousEnd.setDate(previousEnd.getDate() - 1);
    const previousStart = new Date(previousEnd);
    previousStart.setDate(previousStart.getDate() - durationDays + 1);
    return { start: isoDate(start), end: isoDate(end), previousStart: isoDate(previousStart), previousEnd: isoDate(previousEnd) };
  }, [period]);
  // Só considera períodos inteiramente contidos na janela selecionada: evita atribuir o total de um mês a apenas sete dias.
  const currentSnapshots = snapshots.filter((item) => item.period_start >= dateRange.start && item.period_end <= dateRange.end);
  const previousSnapshots = snapshots.filter((item) => item.period_start >= dateRange.previousStart && item.period_end <= dateRange.previousEnd);
  const rollupSnapshots = accountRollupSnapshots(currentSnapshots);
  const previousRollupSnapshots = accountRollupSnapshots(previousSnapshots);
  const totals = aggregate(rollupSnapshots);
  const previousTotals = aggregate(previousRollupSnapshots);
  const hasCurrentData = currentSnapshots.length > 0;
  const hasPreviousData = previousSnapshots.length > 0;
  const ctr = totals.impressions > 0 ? totals.clicks / totals.impressions * 100 : null;
  const cpc = totals.clicks > 0 ? totals.spend / totals.clicks : null;
  const cpm = totals.impressions > 0 ? totals.spend / totals.impressions * 1000 : null;
  const trendMap = new Map<string, { spend: number }>();
  rollupSnapshots.forEach((item) => {
    const old = trendMap.get(item.period_start) || { spend: 0 };
    trendMap.set(item.period_start, { spend: old.spend + Number(item.spend || 0) });
  });
  const trend = Array.from(trendMap.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-9);
  const maxSpend = Math.max(1, ...trend.map((item) => item[1].spend));
  const maxDailyReach = rollupSnapshots.reduce((max, item) => Math.max(max, Number(item.reach || 0)), 0);
  const sourceMap = new Map<string, { spend: number; impressions: number; maxDailyReach: number }>();
  rollupSnapshots.forEach((item) => {
    const old = sourceMap.get(item.source) || { spend: 0, impressions: 0, maxDailyReach: 0 };
    sourceMap.set(item.source, {
      spend: old.spend + Number(item.spend || 0),
      impressions: old.impressions + Number(item.impressions || 0),
      maxDailyReach: Math.max(old.maxDailyReach, Number(item.reach || 0))
    });
  });
  const sources = Array.from(sourceMap.entries()).sort((a, b) => b[1].spend - a[1].spend);
  const goalsWithProgress = initialGoals.filter((goal) => goal.is_active).map((goal) => {
    const expectedProfile = metricKeyProfile(goal.metric_key);
    const matchingPeriod = snapshots.filter((item) =>
      item.period_start >= goal.period_start &&
      item.period_end <= goal.period_end &&
      (!expectedProfile || snapshotMetricProfile(item, campaigns) === expectedProfile)
    );
    const related = accountRollupSnapshots(matchingPeriod);
    const actual = goal.metric_key === "reach"
      ? related.reduce((max, item) => Math.max(max, Number(item.reach || 0)), 0)
      : related.reduce((sum, item) => sum + metricValue(item, goal.metric_key), 0);
    const target = Number(goal.target_value);
    return { ...goal, actual, progress: target > 0 ? actual / target * 100 : 0 };
  });
  const campaignStats = campaigns.map((campaign) => {
    const related = currentSnapshots.filter((item) => item.campaign_id === campaign.id);
    const total = aggregate(related);
    const profile = campaignMetricProfile(campaign, related);
    const result = profileResult(related, profile);
    const costPerResult = profile === "awareness"
      ? (total.impressions > 0 ? total.spend / total.impressions * 1000 : null)
      : (result.value > 0 ? total.spend / result.value : null);
    return { campaign, total, hasData: related.length > 0, profile, result, costPerResult };
  });

  const profileGroupsForCards = new Map<string, {
    label: string; value: number; spend: number; profileVisits: number; impressions: number;
  }>();
  campaignStats.filter((item) => item.hasData && item.profile !== "other").forEach((item) => {
    const current = profileGroupsForCards.get(item.profile) || {
      label: item.profile === "awareness" ? "Impressões de reconhecimento" : item.result.label,
      value: 0, spend: 0, profileVisits: 0, impressions: 0
    };
    if (item.profile === "awareness") {
      // Reach is unique only within the provider's reporting interval; never sum daily reach as a period total.
      current.value += item.total.impressions;
    } else {
      current.value += item.result.value;
    }
    current.spend += item.total.spend;
    current.profileVisits += item.profile === "followers" ? item.total.profileVisits : 0;
    current.impressions += item.total.impressions;
    profileGroupsForCards.set(item.profile, current);
  });

  // Manual account-level entries (without a linked campaign) still respect their selected metric profile.
  currentSnapshots.filter((item) => !item.campaign_id && item.metric_profile && item.metric_profile !== "other").forEach((item) => {
    const profile = String(item.metric_profile);
    const result = profileResult([item], profile);
    const current = profileGroupsForCards.get(profile) || {
      label: profile === "awareness" ? "Impressões de reconhecimento" : result.label,
      value: 0, spend: 0, profileVisits: 0, impressions: 0
    };
    current.value += profile === "awareness" ? Number(item.impressions || 0) : result.value;
    current.spend += Number(item.spend || 0);
    current.profileVisits += profile === "followers" ? Number(item.instagram_profile_visits || 0) : 0;
    current.impressions += Number(item.impressions || 0);
    profileGroupsForCards.set(profile, current);
  });

  const profileCards = Array.from(profileGroupsForCards.entries())
    .filter(([key, group]) => group.value > 0 || (key === "followers" && group.profileVisits > 0))
    .flatMap(([key, group]) => {
      const cost = key === "awareness"
        ? (group.impressions > 0 ? group.spend / group.impressions * 1000 : null)
        : (group.value > 0 ? group.spend / group.value : null);
      const description = "Investimento: " + money(group.spend) +
        (cost == null ? "" : (key === "awareness" ? " · CPM: " : " · Custo por resultado: ") + money(cost));
      const cards = group.value > 0
        ? [{ key, label: group.label, value: group.value, description }]
        : [];
      if (key === "followers" && group.profileVisits > 0) {
        cards.push({
          key: "profile_visits",
          label: "Visitas ao perfil",
          value: group.profileVisits,
          description: "Indicador complementar das campanhas orientadas a crescimento de seguidores; não representa novos seguidores."
        });
      }
      return cards;
    });

  const leadSpend = campaignStats.filter((item) => item.profile === "leads").reduce((sum, item) => sum + item.total.spend, 0);
  const leadResults = campaignStats.filter((item) => item.profile === "leads").reduce((sum, item) => sum + item.result.value, 0);
  const cpl = leadResults > 0 ? leadSpend / leadResults : null;
  const salesSpend = campaignStats.filter((item) => item.profile === "sales").reduce((sum, item) => sum + item.total.spend, 0);
  const salesRevenue = campaignStats.filter((item) => item.profile === "sales").reduce((sum, item) => sum + item.total.revenue, 0);
  const roas = salesSpend > 0 && salesRevenue > 0 ? salesRevenue / salesSpend : null;

  const insights: string[] = [];
  if (!hasCurrentData) {
    insights.push("Ainda não há registros de desempenho para este período. A equipe poderá publicar resultados pelo workspace da agência.");
  } else {
    const profileGroups = new Map<string, { spend: number; value: number; label: string }>();
    campaignStats.filter((item) => item.hasData && item.profile !== "awareness").forEach((item) => {
      const current = profileGroups.get(item.profile) || { spend: 0, value: 0, label: item.result.label };
      current.spend += item.total.spend;
      current.value += item.result.value;
      profileGroups.set(item.profile, current);
    });
    profileGroups.forEach((group, profile) => {
      if (group.value > 0) {
        const cost = group.spend / group.value;
        insights.push(profileLabel(profile) + ": " + numberLabel(group.value) + " " +
          group.label.toLocaleLowerCase("pt-BR") + " registrados, com " + money(group.spend) +
          " de investimento" + (cost > 0 ? " e custo médio de " + money(cost) + " por resultado." : "."));
      } else if (group.spend > 0) {
        insights.push(profileLabel(profile) + ": investimento de " + money(group.spend) +
          ", mas ainda sem resultado atribuído no período.");
      }
    });
    const awarenessRows = campaignStats.filter((item) => item.hasData && item.profile === "awareness");
    if (awarenessRows.length > 0) {
      const awarenessSpend = awarenessRows.reduce((sum, item) => sum + item.total.spend, 0);
      const awarenessImpressions = awarenessRows.reduce((sum, item) => sum + item.total.impressions, 0);
      const awarenessCpm = awarenessImpressions > 0 ? awarenessSpend / awarenessImpressions * 1000 : null;
      const peakReach = awarenessRows.reduce((max, item) => Math.max(max, item.result.value), 0);
      insights.push("Reconhecimento: " + numberLabel(awarenessImpressions) + " impressões, pico diário de alcance de " +
        numberLabel(peakReach) + (awarenessCpm == null ? "" : " e CPM de " + money(awarenessCpm)) + ".");
    }
    if (hasPreviousData && totals.impressions > 0 && previousTotals.impressions > 0) {
      const delta = comparison(totals.impressions, previousTotals.impressions);
      if (delta != null) insights.push("As impressões " + (delta >= 0 ? "cresceram " : "recuaram ") +
        Math.abs(delta).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "% em relação ao período anterior.");
    }
    if (totals.impressions > 0 && ctr != null) insights.push("A taxa de cliques consolidada foi de " + percent(ctr) + ".");
  }


  function exportPerformanceCsv() {
    const rows = [
      ["Data", "Origem", "Campanha", "Objetivo", "Investimento", "Resultado principal", "Valor do resultado", "Custo por resultado", "Seguidores", "Visitas ao perfil", "Engajamentos", "Conversas", "Leads", "Visualizações da página", "Cliques no link", "Compras", "Receita atribuída", "Moeda"],
      ...currentSnapshots.map((item) => {
        const campaign = campaigns.find((entry) => entry.id === item.campaign_id);
        const profile = campaign ? campaignMetricProfile(campaign, [item]) : item.metric_profile || "other";
        const result = profileResult([item], profile);
        return [
          item.period_start,
          sourceLabel(item.source),
          campaign ? campaignDisplayName(campaign) : "Visão geral da conta",
          profileLabel(profile),
          Number(item.spend || 0).toFixed(2),
          result.label,
          Number(result.value || 0),
          item.cost_per_result == null ? "" : Number(item.cost_per_result).toFixed(2),
          Number(item.instagram_profile_follows || 0),
          Number(item.instagram_profile_visits || 0),
          Number(item.post_engagements || 0),
          Number(item.messaging_conversations || 0),
          Number(item.website_leads ?? item.leads ?? 0),
          Number(item.landing_page_views || 0),
          Number(item.link_clicks || 0),
          Number(item.conversions || 0),
          item.conversion_value == null ? "" : Number(item.conversion_value).toFixed(2),
          item.currency || "BRL"
        ];
      })
    ];
    const csv = "\uFEFF" + rows.map((row) => row.map((value) => {
      const text = String(value ?? "");
      return '"' + text.replace(/"/g, '""') + '"';
    }).join(";")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeCompany = companyName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    link.href = url;
    link.download = "axon-performance-" + (safeCompany || "empresa") + "-" + dateRange.start + "-a-" + dateRange.end + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function printPerformanceReport() {
    window.print();
  }

  async function reviewDelivery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reviewingId || busy) return;
    if (reviewMode === "changes_requested" && !reviewComment.trim()) {
      setError("Descreva o ajuste que precisa ser feito antes de enviar.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: reviewError } = await supabase.rpc("axon_client_review_delivery", {
        p_delivery_id: reviewingId,
        p_decision: reviewMode,
        p_comment: reviewComment.trim() || null
      });
      if (reviewError) throw reviewError;
      setDeliveries((current) => current.map((item) => item.id === reviewingId
        ? { ...item, approval_status: reviewMode, client_comment: reviewComment.trim() || null }
        : item));
      await dispatchAxonClientNotification(supabase, "delivery_reviewed", reviewingId);
      setNotice(reviewMode === "approved"
        ? "Entrega aprovada. A equipe da agência já pode seguir."
        : "Sua solicitação de ajuste foi enviada à equipe.");
      setReviewingId("");
      setReviewComment("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível registrar sua avaliação. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = messageText.trim();
    if (!body || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data: created, error: sendError } = await supabase.from("axon_client_messages").insert({
        agency_id: profile.agency_id,
        client_id: profile.id,
        sender_user_id: userId,
        sender_type: "client",
        is_internal: false,
        body
      }).select("id,body,sender_user_id,sender_type,created_at").single();
      if (sendError) throw sendError;
      if (!created) throw new Error("A mensagem não foi confirmada pelo servidor. Tente novamente.");
      setMessages((current) => [...current, created as Message]);
      setMessageText("");
      await dispatchAxonClientNotification(supabase, "message_received", created.id);
      setNotice("Mensagem enviada. A equipe da agência poderá responder por este mesmo canal.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar sua mensagem. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    window.location.assign("/axon-client/login");
  }
  function navigateTab(nextTab: Tab) {
    setTab(nextTab);
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set("tab", nextTab);
    window.history.replaceState(null, "", nextUrl.pathname + nextUrl.search + nextUrl.hash);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openReview(id: string, mode: "approved" | "changes_requested") {
    setReviewingId(id); setReviewMode(mode); setReviewComment(""); setError("");
  }
  function metricCard(title: string, value: string, detail: string, delta: number | null, icon: string) {
    return <article className="cp-metric" key={title}><div className="cp-metric-top"><span>{title}</span><i>{icon}</i></div><strong>{value}</strong><small>{detail}</small>{delta != null && <em className={delta >= 0 ? "positive" : "negative"}>{delta >= 0 ? "▲ " : "▼ "}{Math.abs(delta).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% vs. período anterior</em>}</article>;
  }
  function renderGoals(limit?: number) {
    const visible = limit ? goalsWithProgress.slice(0, limit) : goalsWithProgress;
    if (!visible.length) return <div className="cp-empty"><b>Nenhuma meta publicada ainda</b><span>Quando a equipe definir uma meta, seu progresso será exibido aqui.</span></div>;
    return <div className="cp-goals-grid">{visible.map((goal) => <article className="cp-goal" key={goal.id}><div><b>{goal.name}</b><span>{metricLabel(goal.metric_key)} · até {dateLabel(goal.period_end)}</span></div><strong>{goal.metric_key === "spend" || goal.metric_key === "revenue" ? money(goal.actual) : numberLabel(goal.actual)} <small>/ {goal.metric_key === "spend" || goal.metric_key === "revenue" ? money(Number(goal.target_value)) : numberLabel(Number(goal.target_value))}</small></strong><div className="cp-progress"><i style={{ width: Math.min(100, goal.progress) + "%" }} /></div><small className="cp-goal-caption">{Math.min(100, goal.progress).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% da meta</small></article>)}</div>;
  }

  const clientNav: { id: Tab; label: string; icon: string }[] = [
    { id: "overview", label: "Visão geral", icon: "⌂" },
    { id: "campaigns", label: "Campanhas", icon: "◈" },
    { id: "performance", label: "Performance", icon: "↗" },
    { id: "deliveries", label: "Entregas", icon: "▣" },
    { id: "messages", label: "Mensagens", icon: "✉" }
  ];

  return (
    <div className="axon-client-portal axon-client-workspace">
      <aside className="agency-sidebar">
        <AxonClientBrand subtitle="CLIENT OPERATING SYSTEM" />
        <div className="agency-switcher">
          <span className="agency-avatar">{companyName.slice(0, 1).toUpperCase()}</span>
          <span><b>{companyName}</b><small>Workspace da empresa</small></span>
          <span className="switch-chevron">⌄</span>
        </div>
        <div className="agency-nav-label">ÁREA DA EMPRESA</div>
        <nav className="agency-nav client-tabs" aria-label="Navegação principal">
          {clientNav.map((item) => (
            <button
              key={item.id}
              type="button"
              className={tab === item.id ? "active" : ""}
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => navigateTab(item.id)}
            >
              <span className="client-tab-icon" aria-hidden="true">{item.icon}</span>
              <span className="client-tab-label">{item.label}</span>
              {item.id === "deliveries" && pending.length > 0 && <em aria-label={pending.length + " entregas pendentes"}>{pending.length}</em>}
            </button>
          ))}
        </nav>
        <div className="agency-sidebar-bottom">
          <div className="agency-profile">
            <span className="profile-avatar">{companyName.slice(0, 2).toUpperCase()}</span>
            <span><b>{companyName}</b><small>Cliente Axon</small></span>
          </div>
          <button className="agency-logout" onClick={signOut}>Sair da conta <span>↗</span></button>
        </div>
      </aside>

      <main className="agency-main">
        <header className="agency-topbar">
          <div className="agency-breadcrumb"><span>Axon Client</span><b>/</b><strong>{clientNav.find((item) => item.id === tab)?.label}</strong></div>
          <div className="agency-topbar-right">
            {availableCompanies.length > 1 && (
              <select
                aria-label="Alternar empresa"
                value={profile.id}
                onChange={(event) => router.push("/axon-client/portal?client=" + encodeURIComponent(event.target.value) + "&tab=" + tab)}
                style={{ maxWidth: 170, minWidth: 0, height: 36, border: "1px solid #49382B", borderRadius: 9, background: "#1A1411", color: "#F8F5EF", padding: "0 8px", fontSize: 11 }}
              >
                {availableCompanies.map((company) => <option key={company.id} value={company.id}>{company.company_name || company.name}</option>)}
              </select>
            )}
            <NotificationCenter userId={userId} /><span className="secure-indicator"><i /> Ambiente privado</span><span className="topbar-initials">{companyName.slice(0, 2).toUpperCase()}</span><button type="button" className="client-mobile-signout" onClick={signOut}>Sair</button>
          </div>
        </header>
        <div className="agency-content">
          <div className="agency-heading">
            <div>
              <span className="axon-eyebrow">{companyName.toUpperCase()}</span>
              <h1>{clientNav.find((item) => item.id === tab)?.label}</h1>
              <p>{tab === "overview" ? "Acompanhe os principais indicadores e atividades da sua empresa." : tab === "campaigns" ? "Consulte suas campanhas, objetivos, canais e status." : tab === "performance" ? "Acompanhe resultados, indicadores e metas da sua empresa." : tab === "deliveries" ? "Revise materiais enviados e acompanhe suas aprovações." : "Converse diretamente com a equipe responsável pela sua conta."}</p>
            </div>
          </div>
          {notice && <div className="axon-notice" role="status">{notice}<button onClick={() => setNotice("")}>Fechar</button></div>}
          {error && <div className="axon-error" role="alert">{error}</div>}
        {tab === "overview" && (
          <>
            <section className="axon-client-welcome">
              <div className="axon-client-welcome-copy">
                <div className="axon-client-welcome-logo">
                  {profile.company_logo_url && /^https:\/\//i.test(profile.company_logo_url)
                    ? <img src={profile.company_logo_url} alt={"Logo de " + companyName} loading="lazy" referrerPolicy="no-referrer" />
                    : companyName.slice(0, 1).toUpperCase()}
                </div>
                <div><span className="axon-eyebrow">WORKSPACE EXCLUSIVO · {agencyName.toUpperCase()}</span><h2>Olá, {companyName}.</h2><p>Sua operação de marketing, campanhas e resultados em um só lugar. Acompanhe o que está acontecendo e mantenha sua equipe alinhada com a Axon.</p></div>
              </div>
              <div className="axon-client-welcome-status">
                <span>VISÃO DA OPERAÇÃO</span>
                <strong>{activeCampaigns.length} {activeCampaigns.length === 1 ? "campanha ativa" : "campanhas ativas"}</strong>
                <small>{pending.length > 0 ? pending.length + (pending.length === 1 ? " entrega aguardando sua aprovação" : " entregas aguardando sua aprovação") : "Nenhuma aprovação pendente neste momento"}</small>
                <button type="button" onClick={() => navigateTab(pending.length > 0 ? "deliveries" : "campaigns")}>{pending.length > 0 ? "Revisar entregas" : "Acompanhar campanhas"} →</button>
              </div>
            </section>
            <div className="cp-toolbar"><div><span className="cp-eyebrow">PAINEL EXECUTIVO</span><h2>Indicadores da operação</h2><p>Resultados registrados e evolução no período selecionado.</p></div><label>Período<select value={period} onChange={(event) => setPeriod(event.target.value as Period)}><option value="current_month">Mês atual</option><option value="previous_month">Mês anterior</option><option value="7">Últimos 7 dias</option><option value="10">Últimos 10 dias</option><option value="15">Últimos 15 dias</option><option value="20">Últimos 20 dias</option><option value="30">Últimos 30 dias</option><option value="60">Últimos 60 dias</option><option value="90">Últimos 90 dias</option><option value="365">Últimos 12 meses</option></select></label></div>
            {hasCurrentData ? (
              <section className="cp-metrics-grid">
                {metricCard("Investimento", money(totals.spend), "Investimento em todos os objetivos", null, "R$")}
                {metricCard("Impressões", numberLabel(totals.impressions), "Exibições registradas", null, "◌")}
                {profileCards.map((item) => metricCard(item.label, numberLabel(item.value), item.description, null, "↗"))}
              </section>
            ) : (
              <section className="cp-data-empty">
                <span className="cp-eyebrow">DADOS DO PERÍODO</span>
                <h3>Os resultados ainda não foram publicados</h3>
                <p>Quando a equipe Axon registrar os indicadores deste período, o investimento e os resultados específicos de cada objetivo aparecerão aqui.</p>
              </section>
            )}
            <div className="cp-main-grid">
              <section className="cp-panel cp-chart-panel"><div className="cp-panel-heading"><div><h3>Evolução do investimento</h3><p>Investimento diário consolidado, independentemente do objetivo</p></div><span className="cp-chip">{dateLabel(dateRange.start)} — {dateLabel(dateRange.end)}</span></div>
                {!hasCurrentData ? <div className="cp-empty"><b>Sem dados de performance</b><span>Quando a equipe registrar resultados, a evolução aparecerá aqui.</span></div> : <div className="cp-bars" role="img" aria-label="Gráfico de investimento por período">{trend.map(([date, value]) => <div className="cp-bar-column" key={date}><strong>{money(value.spend)}</strong><span className="cp-bar-track"><i style={{ height: Math.max(5, value.spend / maxSpend * 100) + "%" }} /></span><small>{dateLabel(date)}</small></div>)}</div>}
              </section>
              <section className="cp-panel cp-insights"><div className="cp-panel-heading"><div><h3>Leitura de performance</h3><p>Observações calculadas a partir dos registros</p></div><span className="cp-insight-icon">✦</span></div>
                {insights.length === 0 ? <div className="cp-empty">Não há informações suficientes para gerar observações.</div> : insights.map((item, index) => <div className="cp-insight-row" key={index}><i>{index + 1}</i><p>{item}</p></div>)}<small className="cp-disclaimer">Análises descritivas, não recomendações automatizadas de investimento.</small>
              </section>
            </div>
            <section className="cp-panel cp-goals-panel"><div className="cp-panel-heading"><div><h3>Metas da sua empresa</h3><p>Acompanhamento dos objetivos definidos pela equipe Axon</p></div><button className="cp-link-button" onClick={() => navigateTab("performance")}>Ver performance →</button></div>{renderGoals(3)}</section>
            <div className="cp-section-heading"><div><h3>Campanhas em andamento</h3><p>Atividades cadastradas para sua empresa</p></div><button onClick={() => navigateTab("campaigns")}>Ver todas →</button></div>
            <CampaignList campaigns={activeCampaigns.slice(0, 3)} snapshots={snapshots} />
            <div className="cp-section-heading"><div><h3>O que precisa da sua atenção</h3><p>Materiais aguardando sua validação</p></div><button onClick={() => navigateTab("deliveries")}>Ver entregas →</button></div>
            <section className="cp-panel">{pending.length === 0 ? <div className="cp-empty"><b>Tudo em dia.</b><span>Não há entregas aguardando aprovação neste momento.</span></div> : pending.slice(0, 3).map((delivery) => <article className="cp-delivery-row" key={delivery.id}><span className="cp-file-icon">↗</span><div><b>{delivery.title}</b><small>Enviada em {dateLabel(delivery.created_at, true)}</small></div><button onClick={() => openReview(delivery.id, "approved")}>Revisar</button></article>)}</section>
            <section className="cp-contact-card">
              <div className="cp-contact-icon">✉</div>
              <div className="cp-contact-copy">
                <span>Canal direto com a agência</span>
                <h3>Precisa falar com a equipe?</h3>
                <p>Envie dúvidas sobre campanhas, compartilhe informações ou alinhe os próximos passos. A conversa fica registrada aqui no seu portal.</p>
                {latestMessage && <small>Última mensagem em {dateTimeLabel(latestMessage.created_at)}</small>}
              </div>
              <button className="cp-button-primary" onClick={() => navigateTab("messages")}>Falar com a equipe Axon →</button>
            </section>
          </>
        )}

        {tab === "performance" && (
          <section className="cp-performance-page cp-print-area">
            <header className="cp-performance-report-head">
              <div>
                <span className="cp-eyebrow">AXON CLIENT · RELATÓRIO EXECUTIVO</span>
                <h2>Performance de campanhas</h2>
                <p>{companyName} · {dateLabel(dateRange.start, true)} a {dateLabel(dateRange.end, true)}</p>
              </div>
              <div className="cp-performance-actions">
                <button type="button" className="cp-button-secondary" onClick={exportPerformanceCsv}>Exportar CSV</button>
                <button type="button" className="cp-button-primary" onClick={printPerformanceReport}>Salvar em PDF</button>
              </div>
            </header>

            <section className={"cp-sync-status-card " + (performanceSync?.status || "pending")}>
              <span className="cp-sync-status-indicator" />
              <div className="cp-sync-status-copy">
                <b>{performanceSync?.status === "connected"
                  ? "Integração de anúncios sincronizada"
                  : performanceSync?.status === "attention"
                    ? "A integração precisa de atenção"
                    : performanceSync?.status === "not_connected"
                      ? "Conta de anúncios não vinculada"
                      : "Aguardando a primeira sincronização"}</b>
                <span>{performanceSync?.status === "connected" && performanceSync.last_synced_at
                  ? "Última sincronização confirmada: " + dateTimeLabel(performanceSync.last_synced_at)
                  : performanceSync?.status === "attention"
                    ? "A agência foi sinalizada sobre uma conta que não concluiu a sincronização."
                    : performanceSync?.status === "not_connected"
                      ? "Os resultados publicados manualmente continuam disponíveis neste painel."
                      : "Os dados aparecerão assim que a primeira importação terminar."}</span>
                <small>Atualização automática programada a cada {performanceSync?.sync_interval_hours || 6} horas. Após a sincronização, os indicadores são atualizados no portal automaticamente.</small>
              </div>
              <span className="cp-sync-status-label">{performanceSync?.status === "connected" ? "OPERACIONAL" : performanceSync?.status === "attention" ? "ATENÇÃO" : performanceSync?.status === "not_connected" ? "SEM VÍNCULO" : "EM PREPARAÇÃO"}</span>
            </section>

            <div className="cp-toolbar cp-performance-period">
              <div><span className="cp-eyebrow">INDICADORES CONSOLIDADOS</span><h3>Resultados do período</h3><p>Valores importados da plataforma e registros publicados pela equipe.</p></div>
              <label>Período<select value={period} onChange={(event) => setPeriod(event.target.value as Period)}><option value="current_month">Mês atual</option><option value="previous_month">Mês anterior</option><option value="7">Últimos 7 dias</option><option value="10">Últimos 10 dias</option><option value="15">Últimos 15 dias</option><option value="20">Últimos 20 dias</option><option value="30">Últimos 30 dias</option><option value="60">Últimos 60 dias</option><option value="90">Últimos 90 dias</option><option value="365">Últimos 12 meses</option></select></label>
            </div>

            {hasCurrentData ? (
              <section className="cp-metrics-grid cp-performance-metrics">
                {metricCard("Investimento", money(totals.spend), "Consolidado entre todos os objetivos", null, "R$")}
                {metricCard("Impressões", numberLabel(totals.impressions), "Exibições dos anúncios", null, "◌")}
                {profileCards.map((item) => metricCard(item.label, numberLabel(item.value), item.description, null, "↗"))}
              </section>
            ) : (
              <section className="cp-data-empty">
                <span className="cp-eyebrow">DADOS DO PERÍODO</span>
                <h3>Ainda não há resultados neste intervalo</h3>
                <p>Assim que a Meta ou a equipe Axon publicar os dados, este painel será atualizado automaticamente.</p>
              </section>
            )}

            <div className="cp-main-grid cp-performance-detail-grid">
              <section className="cp-panel cp-chart-panel">
                <div className="cp-panel-heading"><div><h3>Evolução do investimento</h3><p>Investimento por dia, sem misturar resultados de objetivos diferentes</p></div></div>
                {!hasCurrentData ? <div className="cp-empty">A evolução aparecerá quando houver métricas disponíveis.</div> : <div className="cp-bars" role="img" aria-label="Gráfico de investimento por período">{trend.map(([date, value]) => <div className="cp-bar-column" key={date}><strong>{money(value.spend)}</strong><span className="cp-bar-track"><i style={{ height: Math.max(5, value.spend / maxSpend * 100) + "%" }} /></span><small>{dateLabel(date)}</small></div>)}</div>}
              </section>
              <section className="cp-panel">
                <div className="cp-panel-heading"><div><h3>Origem dos resultados</h3><p>Distribuição por plataforma e origem</p></div></div>
                {sources.length === 0 ? <div className="cp-empty">As origens aparecerão quando existirem dados.</div> : sources.map(([source, value]) => <article className="cp-source-row" key={source}><div><b>{sourceLabel(source)}</b><span>{numberLabel(value.impressions)} impressões</span></div><strong>{money(value.spend)}</strong></article>)}
              </section>
            </div>

            <section className="cp-panel cp-performance-campaigns">
              <div className="cp-panel-heading"><div><h3>Desempenho por campanha</h3><p>Cada campanha é apresentada conforme seu objetivo e resultado principal.</p></div></div>
              {campaignStats.length === 0 ? <div className="cp-empty">Nenhuma campanha encontrada para esta empresa.</div> : <div className="cp-table-wrap"><table className="cp-table"><thead><tr><th>Campanha</th><th>Objetivo</th><th>Investimento</th><th>Resultado principal</th><th>Custo por resultado / CPM</th></tr></thead><tbody>{campaignStats.map(({ campaign, total, hasData: hasCampaignData, profile, result, costPerResult }) => <tr key={campaign.id}><td><b>{campaignDisplayName(campaign)}</b><small>{campaign.channel || "Canal não informado"}</small></td><td><span className="cp-chip">{profileLabel(profile)}</span><small>{campaign.optimization_goal && campaign.optimization_goal !== "MULTIPLE" ? campaign.optimization_goal.replace(/_/g, " ") : objectiveLabel(campaign.objective)}</small></td><td>{hasCampaignData ? money(total.spend) : "—"}</td><td>{hasCampaignData ? numberLabel(result.value) + " " + result.label.toLocaleLowerCase("pt-BR") : "—"}</td><td>{hasCampaignData && costPerResult != null ? (profile === "awareness" ? "CPM " : "") + money(costPerResult) : "—"}</td></tr>)}</tbody></table></div>}
              <p className="cp-footnote">Leads, conversas, seguidores, engajamentos, visitas ao perfil e compras são apresentados separadamente por objetivo. O CPM é usado em reconhecimento; o alcance é exibido como pico diário, sem somar pessoas únicas de dias diferentes.</p>
            </section>

            <section className="cp-panel cp-performance-goals">
              <div className="cp-panel-heading"><div><h3>Metas e evolução</h3><p>Acompanhamento dos objetivos definidos pela equipe Axon</p></div></div>
              {renderGoals()}
            </section>
            <p className="cp-performance-footnote">Fonte dos dados: {sources.map(([source]) => sourceLabel(source)).join(", ") || "registros publicados pela equipe"}. Os indicadores refletem a atribuição disponibilizada pela plataforma de anúncios e podem sofrer ajustes posteriores do provedor.</p>
          </section>
        )}

        {tab === "campaigns" && <section className="cp-panel"><div className="cp-panel-heading"><div><span className="cp-eyebrow">Mídia e aquisição</span><h3>Campanhas da sua empresa</h3><p>Status, objetivos, canais e orçamento cadastrado pela equipe.</p></div></div><CampaignList campaigns={campaigns} snapshots={snapshots} /></section>}

        {tab === "deliveries" && (
          <section className="cp-panel"><div className="cp-panel-heading"><div><span className="cp-eyebrow">Central de aprovações</span><h3>Entregas e aprovações</h3><p>Revise os materiais enviados pela equipe.</p></div></div>
            {deliveries.length === 0 ? <div className="cp-empty"><b>Nenhuma entrega por enquanto.</b><span>Quando a equipe enviar um material, ele aparecerá aqui.</span></div> : deliveries.map((delivery) => <article className="cp-delivery-card" key={delivery.id}><div className="cp-delivery-top"><span className="cp-file-icon">↗</span><span className={"cp-status " + delivery.approval_status}>{delivery.approval_status === "pending" ? "Aguardando aprovação" : delivery.approval_status === "approved" ? "Aprovada" : "Ajustes solicitados"}</span></div><h4>{delivery.title}</h4>{delivery.description && <p>{delivery.description}</p>}<small>Enviada em {dateLabel(delivery.created_at, true)}{delivery.file_name ? " · " + delivery.file_name : ""}</small>{delivery.file_url && deliverySignedUrls[delivery.id] && <a href={deliverySignedUrls[delivery.id]} target="_blank" rel="noreferrer">Visualizar material ↗</a>}{delivery.client_comment && <div className="cp-feedback"><b>Seu comentário</b><span>{delivery.client_comment}</span></div>}{delivery.approval_status === "pending" && <div className="cp-actions"><button type="button" className="cp-button-primary" onClick={() => openReview(delivery.id, "approved")}>Aprovar</button><button type="button" className="cp-button-secondary" onClick={() => openReview(delivery.id, "changes_requested")}>Solicitar ajuste</button></div>}</article>)}
          </section>
        )}

        {tab === "messages" && (
          <section className="cp-panel cp-messages-panel">
            <div className="cp-panel-heading">
              <div><span className="cp-eyebrow">Atendimento da agência</span><h3>Falar com a equipe Axon</h3><p>Este é o canal oficial para conversar com a equipe responsável pela sua conta.</p></div>
            </div>
            <div className="cp-message-instructions">
              <div><b>Use esta conversa para:</b><span>Dúvidas sobre campanhas e resultados, alinhamentos, envio de informações e próximos passos.</span></div>
              <div><b>Precisa aprovar um material?</b><span>Abra a seção Entregas e aprovações para aprovar uma peça ou solicitar alterações.</span><button type="button" onClick={() => navigateTab("deliveries")}>Ir para entregas →</button></div>
            </div>
            <div className="cp-message-thread-label"><b>Histórico da conversa</b><span>Somente sua empresa e a equipe responsável têm acesso a este canal.</span></div>
            <div className="cp-message-list" aria-live="polite" ref={messageListRef}>
              {messages.length === 0 ? (
                <div className="cp-message-empty">
                  <span>✉</span><b>Esta conversa ainda não começou.</b>
                  <p>Escreva sua primeira mensagem abaixo. A equipe poderá responder por este mesmo espaço.</p>
                  <small>Exemplo: “Gostaria de entender o resultado da campanha desta semana.”</small>
                </div>
              ) : messages.map((message) => (
                <article key={message.id} className={"cp-message " + (message.sender_user_id === userId ? "from-client" : "from-agency")}>
                  <span>{message.sender_user_id === userId ? "Você" : `Equipe ${agencyName}`}</span>
                  <p>{message.body}</p><small>{dateTimeLabel(message.created_at)}</small>
                </article>
              ))}
            </div>
            <form className="cp-message-form" onSubmit={sendMessage}>
              <label htmlFor="cp-client-message-input">Sua mensagem</label>
              <textarea id="cp-client-message-input" value={messageText} onChange={(event) => setMessageText(event.target.value)} placeholder="Digite sua dúvida, solicitação ou atualização…" rows={4} maxLength={5000} required />
              <div className="cp-message-form-footer"><small>Ao enviar, sua mensagem ficará registrada neste portal e será direcionada à equipe da agência.</small><button className="cp-button-primary" disabled={busy || !messageText.trim()}>{busy ? "Enviando…" : "Enviar mensagem à equipe ↗"}</button></div>
            </form>
          </section>
        )}
        <footer className="agency-footer"><span>AXON CLIENT</span><span>Workspace privado de {companyName} · Acesso protegido e dados exclusivos da sua empresa.</span></footer>
        </div>
      </main>

      {reviewingId && <div className="cp-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setReviewingId(""); }}><form className="cp-review-modal" onSubmit={reviewDelivery}><button className="cp-modal-close" type="button" onClick={() => setReviewingId("")}>×</button><span className="cp-eyebrow">Revisão de material</span><h3>{reviewMode === "approved" ? "Aprovar entrega" : "Solicitar ajuste"}</h3><p>{reviewMode === "approved" ? "Confirme que o material está aprovado para que a equipe possa seguir." : "Descreva com clareza o que precisa ser ajustado. A equipe receberá sua solicitação."}</p><label>Comentário {reviewMode === "changes_requested" ? "(obrigatório)" : "(opcional)"}<textarea rows={4} value={reviewComment} onChange={(event) => setReviewComment(event.target.value)} maxLength={2000} placeholder="Escreva seu comentário…" required={reviewMode === "changes_requested"} /></label><div className="cp-modal-actions"><button type="button" className="cp-button-secondary" onClick={() => setReviewingId("")}>Cancelar</button><button disabled={busy} className="cp-button-primary">{busy ? "Enviando…" : reviewMode === "approved" ? "Confirmar aprovação" : "Enviar solicitação"}</button></div></form></div>}
    </div>
  );
}

function CampaignList({ campaigns, snapshots }: { campaigns: Campaign[]; snapshots: Snapshot[] }) {
  const [filter, setFilter] = useState<"ongoing" | "paused" | "closed" | "all">("all");
  const [expandedCampaignId, setExpandedCampaignId] = useState("");
  const priority: Record<string, number> = { active: 0, planning: 1, draft: 1, paused: 2, completed: 3, cancelled: 4 };
  const sortCampaigns = (items: Campaign[]) => [...items].sort((a, b) => (priority[a.status] ?? 5) - (priority[b.status] ?? 5) || campaignDisplayName(a).localeCompare(campaignDisplayName(b), "pt-BR"));
  const ongoing = sortCampaigns(campaigns.filter((campaign) => campaign.status === "active" || campaign.status === "planning" || campaign.status === "draft"));
  const paused = sortCampaigns(campaigns.filter((campaign) => campaign.status === "paused"));
  const closed = sortCampaigns(campaigns.filter((campaign) => campaign.status === "completed" || campaign.status === "cancelled"));
  const visible = sortCampaigns(filter === "ongoing" ? ongoing : filter === "paused" ? paused : filter === "closed" ? closed : campaigns);

  if (!campaigns.length) return <div className="cp-empty"><b>Sem campanhas cadastradas.</b><span>Quando uma campanha for registrada para sua empresa, ela aparecerá aqui.</span></div>;
  return (
    <div className="cp-campaign-list">
      <div className="cp-campaign-list-head">
        <div className="cp-campaign-list-copy"><strong>{campaigns.length} {campaigns.length === 1 ? "campanha cadastrada" : "campanhas cadastradas"}</strong><span>Consulte o objetivo, status e os indicadores disponíveis em cada campanha.</span></div>
        <div className="cp-campaign-filter" role="group" aria-label="Filtrar campanhas">
          <button type="button" aria-pressed={filter === "ongoing"} className={filter === "ongoing" ? "active" : ""} onClick={() => setFilter("ongoing")}>Em andamento ({ongoing.length})</button>
          <button type="button" aria-pressed={filter === "paused"} className={filter === "paused" ? "active" : ""} onClick={() => setFilter("paused")}>Pausadas ({paused.length})</button>
          <button type="button" aria-pressed={filter === "closed"} className={filter === "closed" ? "active" : ""} onClick={() => setFilter("closed")}>Encerradas ({closed.length})</button>
          <button type="button" aria-pressed={filter === "all"} className={filter === "all" ? "active" : ""} onClick={() => setFilter("all")}>Todas ({campaigns.length})</button>
        </div>
      </div>
      {visible.length === 0 ? <div className="cp-campaign-empty-filter">Não há campanhas nesta categoria. Selecione outro filtro para consultar o histórico.</div> : (
        <div className="cp-campaign-grid-v2">{visible.map((campaign) => {
          const related = snapshots.filter((item) => item.campaign_id === campaign.id);
          const availableSources = Array.from(new Set(related.map((item) => item.source).filter(Boolean)));
          const latestForSource = (source: string) => related
            .filter((item) => item.source === source)
            .reduce((latest, item) => item.created_at > latest ? item.created_at : latest, "");
          const preferredSource = [...availableSources].sort((a, b) =>
            latestForSource(b).localeCompare(latestForSource(a))
          )[0] || "";
          // Keep the compact campaign card on one source, matching the detail view's attribution rule.
          const reportingRows = related.filter((item) => !preferredSource || item.source === preferredSource);
          const profile = resolveMetricProfile(campaign, reportingRows);
          const performance = calculateCampaignMetrics(reportingRows, profile);
          const result = performance.primary;
          const period = campaign.start_date || campaign.end_date
            ? [campaign.start_date ? dateLabel(campaign.start_date) : "Início não informado", campaign.end_date ? dateLabel(campaign.end_date) : "Sem data final"].join(" · ")
            : "Período não informado";
          return (
            <article className="cp-campaign-card-v2" key={campaign.id}>
              <div className="cp-campaign-top"><span className="cp-campaign-brand">◈ {campaign.channel || "Campanha"}</span><small className={"cp-status " + campaign.status}>{statusLabel(campaign.status)}</small></div>
              <h4>{campaignDisplayName(campaign)}</h4>
              <p className="cp-campaign-objective">{profileLabel(profile)} · {objectiveLabel(campaign.objective)}{campaign.description ? " · " + campaign.description : ""}</p>
              <div className="cp-campaign-kpis">
                <div className="cp-campaign-stat"><span>Orçamento previsto</span><b>{campaign.budget == null ? "—" : money(campaign.budget)}</b></div>
                <div className="cp-campaign-stat"><span>Investimento registrado</span><b>{!reportingRows.length || performance.spend == null ? "—" : money(performance.spend)}</b></div>
                <div className="cp-campaign-stat"><span>{result.label}</span><b>{reportingRows.length ? numberLabel(result.value) : "—"}</b></div>
                <div className="cp-campaign-stat"><span>Custo por resultado</span><b>{reportingRows.length && performance.costPerResult != null ? money(performance.costPerResult) : "—"}</b></div>
              </div>
              <div className="cp-campaign-dates">{period}{preferredSource ? " · Origem: " + sourceLabel(preferredSource) : ""}{performance.mixedCurrencies ? " · Moedas diferentes: totais financeiros indisponíveis" : ""}</div>
              <button type="button" aria-expanded={expandedCampaignId === campaign.id} onClick={() => setExpandedCampaignId((current) => current === campaign.id ? "" : campaign.id)} style={{ width: "100%", minHeight: 38, marginTop: 12, border: "1px solid #59412E", borderRadius: 9, background: "#24180F", color: "#FFB16F", fontSize: 11, fontWeight: 750, cursor: "pointer" }}>{expandedCampaignId === campaign.id ? "Ocultar detalhes ↑" : "Ver desempenho da campanha →"}</button>
              {expandedCampaignId === campaign.id && <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid #3A2D24" }}><CampaignPerformanceDetail campaign={campaign} snapshots={related} mode="client" /></div>}
            </article>
          );
        })}</div>
      )}
    </div>
  );
}
