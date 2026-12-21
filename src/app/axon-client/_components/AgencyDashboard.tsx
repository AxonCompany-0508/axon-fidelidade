"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { criarCliente } from "@/lib/supabase/client";
import AxonClientBrand from "./Brand";
import AgencyPerformanceManager from "./AgencyPerformanceManager";
import CampaignPerformanceDetail from "./CampaignPerformanceDetail";
import AgencyAdsIntegrations from "./AgencyAdsIntegrations";
import NotificationCenter from "./NotificationCenter";
import OwnerProspectingCRM from "./OwnerProspectingCRM";
import TasksWorkspace from "./TasksWorkspace";
import AxonAIChat from "./AxonAIChat";
import { dispatchAxonClientNotification } from "@/lib/axon-client-notifications";

type Section = "overview" | "ai" | "clients" | "tasks" | "campaigns" | "performance" | "integrations" | "deliveries" | "messages" | "prospecting";
type ClientRow = {
  id: string;
  name: string;
  company_name: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  created_at: string;
};
type CampaignRow = {
  id: string;
  client_id: string;
  name: string;
  channel: string | null;
  objective: string | null;
  metric_profile: string | null;
  metric_profile_override: string | null;
  optimization_goal: string | null;
  status: string;
  budget: number | null;
  start_date: string | null;
  end_date: string | null;
};
type MessageRow = {
  id: string;
  client_id: string;
  sender_user_id: string | null;
  sender_type: string;
  body: string;
  created_at: string;
};
type ConversationStateRow = { client_id: string; is_archived: boolean };
type DeliveryRow = {
  id: string;
  client_id: string;
  title: string;
  description: string | null;
  file_url: string | null;
  file_name: string | null;
  approval_status: string;
  created_at: string;
};

const nav: { id: Section; label: string; icon: string }[] = [
  { id: "overview", label: "Visão geral", icon: "⌂" },
  { id: "ai", label: "AXON AI", icon: "✧" },
  { id: "clients", label: "Clientes", icon: "◎" },
  { id: "tasks", label: "Tarefas", icon: "✓" },
  { id: "campaigns", label: "Campanhas", icon: "◈" },
  { id: "performance", label: "Performance", icon: "↗" },
  { id: "integrations", label: "Integrações", icon: "⛓" },
  { id: "deliveries", label: "Entregas", icon: "↗" },
  { id: "messages", label: "Mensagens", icon: "✉" },
  { id: "prospecting", label: "Central Comercial", icon: "◉" }
];

function displayDate(value: string) {
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" }).format(
    new Date(value)
  );
}

function statusLabel(value: string) {
  const labels: Record<string, string> = {
    active: "Ativo",
    onboarding: "Convite pendente",
    inactive: "Arquivado",
    cancelled: "Cancelado",
    draft: "Rascunho",
    paused: "Pausada",
    completed: "Concluída",
    pending: "Aguardando aprovação",
    approved: "Aprovada",
    changes_requested: "Ajustes solicitados"
  };
  return labels[value] || value;
}

export default function AgencyDashboard({
  agencyId,
  agencyName,
  userId,
  userName,
  role
}: {
  agencyId: string;
  agencyName: string;
  userId: string;
  userName: string;
  role: string;
}) {
  const supabase = useMemo(() => criarCliente(), []);
  const [authReady, setAuthReady] = useState(false);
  const [section, setSection] = useState<Section>("overview");
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryRow[]>([]);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [conversationStates, setConversationStates] = useState<ConversationStateRow[]>([]);
  const [conversationFilter, setConversationFilter] = useState<"active" | "archived">("active");
  const [selectedMessageClientId, setSelectedMessageClientId] = useState("");
  const [messageText, setMessageText] = useState("");
  const [messageSearch, setMessageSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);
  const [deliveryModalOpen, setDeliveryModalOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [clientStatusFilter, setClientStatusFilter] = useState<"active" | "inactive" | "all">("active");
  const [campaignSearch, setCampaignSearch] = useState("");
  const [campaignClientFilter, setCampaignClientFilter] = useState("all");
  const [campaignStatusFilter, setCampaignStatusFilter] = useState<"all" | "active" | "paused" | "planning" | "cancelled">("all");
  const [campaignBusyId, setCampaignBusyId] = useState("");
  const [selectedCampaign, setSelectedCampaign] = useState<CampaignRow | null>(null);
  const [campaignPerformanceSnapshots, setCampaignPerformanceSnapshots] = useState<Array<Record<string, any>>>([]);
  const [campaignPerformanceLoading, setCampaignPerformanceLoading] = useState(false);
  const [campaignPerformanceError, setCampaignPerformanceError] = useState("");
  const [form, setForm] = useState({ company: "", contact: "", email: "", phone: "", logoUrl: "" });
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState("");
  const [deliveryFile, setDeliveryFile] = useState<File | null>(null);
  const [deliveryPreview, setDeliveryPreview] = useState("");
  const [deliverySignedUrls, setDeliverySignedUrls] = useState<Record<string, string>>({});
  const [campaignForm, setCampaignForm] = useState({ clientId: "", name: "", channel: "Meta Ads", objective: "Geração de leads", metricProfileOverride: "", budget: "" });
  const [deliveryForm, setDeliveryForm] = useState({ clientId: "", title: "", description: "", fileUrl: "" });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    const [clientResult, campaignResult, deliveryResult, messageResult, conversationStateResult] = await Promise.all([
      supabase
        .from("axon_client_clients")
        .select("id,name,company_name,email,phone,status,created_at")
        .eq("agency_id", agencyId)
        .order("created_at", { ascending: false }),
      supabase
        .from("axon_client_campaigns")
        .select("id,client_id,name,channel,objective,metric_profile,metric_profile_override,optimization_goal,status,budget,start_date,end_date")
        .eq("agency_id", agencyId)
        .order("created_at", { ascending: false }),
      supabase
        .from("axon_client_deliveries")
        .select("id,client_id,title,description,file_url,file_name,approval_status,created_at")
        .eq("agency_id", agencyId)
        .order("created_at", { ascending: false })
        .limit(30),
      supabase
        .from("axon_client_messages")
        .select("id,client_id,sender_user_id,sender_type,body,created_at")
        .eq("agency_id", agencyId)
        .eq("is_internal", false)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("axon_client_conversation_state")
        .select("client_id,is_archived")
        .eq("agency_id", agencyId)
        .eq("user_id", userId)
    ]);

    if (clientResult.error || campaignResult.error || deliveryResult.error || messageResult.error || conversationStateResult.error) {
      setError(
        clientResult.error?.message ||
          campaignResult.error?.message ||
          deliveryResult.error?.message ||
          messageResult.error?.message ||
          conversationStateResult.error?.message ||
          "Não foi possível carregar os dados da agência."
      );
    } else {
      setClients((clientResult.data || []) as ClientRow[]);
      setCampaigns((campaignResult.data || []) as CampaignRow[]);
      const loadedDeliveries = (deliveryResult.data || []) as DeliveryRow[];
      setDeliveries(loadedDeliveries);
      const signedEntries = await Promise.all(loadedDeliveries.map(async (delivery) => {
        if (!delivery.file_url) return [delivery.id, ""] as const;
        if (/^https:\/\//i.test(delivery.file_url)) return [delivery.id, delivery.file_url] as const;
        const { data } = await supabase.storage.from("axon-client-deliveries").createSignedUrl(delivery.file_url, 60 * 60);
        return [delivery.id, data?.signedUrl || ""] as const;
      }));
      setDeliverySignedUrls(Object.fromEntries(signedEntries.filter((entry) => entry[1])));
      const newestMessages = ((messageResult.data || []) as MessageRow[]).reverse();
      setMessages(newestMessages);
      setConversationStates((conversationStateResult.data || []) as ConversationStateRow[]);
      setSelectedMessageClientId((current) => current || newestMessages[newestMessages.length - 1]?.client_id || (clientResult.data?.[0]?.id ?? ""));
    }
    setLoading(false);
  }, [agencyId, supabase]);

  useEffect(() => {
    let active = true;

    async function verifySession() {
      try {
        const { data, error: authError } = await supabase.auth.getUser();

        if (!active) return;

        if (authError || !data.user) {
          window.location.replace("/axon-client/login");
          return;
        }

        setAuthReady(true);
        await loadData();
      } catch {
        if (active) {
          window.location.replace("/axon-client/login");
        }
      }
    }

    void verifySession();

    return () => {
      active = false;
    };
  }, [loadData, supabase]);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("section");
    const allowed: Section[] = ["overview", "clients", "tasks", "campaigns", "performance", "integrations", "deliveries", "messages", "prospecting"];
    if (requested && allowed.includes(requested as Section)) setSection(requested as Section);
  }, []);

  const filteredClients = clients.filter((client) =>
    (clientStatusFilter === "all" || client.status === clientStatusFilter) &&
    `${client.company_name || client.name} ${client.name} ${client.email || ""}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );
  const activeClients = clients.filter((client) => client.status === "active");
  const archivedClients = clients.filter((client) => client.status !== "active");
  const pendingDeliveries = deliveries.filter((item) => item.approval_status === "pending");
  const activeCampaigns = campaigns.filter((item) => item.status === "active");
  const pausedCampaigns = campaigns.filter((item) => item.status === "paused");
  const archivedCampaigns = campaigns.filter((item) => item.status === "cancelled");
  const filteredCampaigns = campaigns.filter((campaign) => {
    const matchesStatus = campaignStatusFilter === "all" ||
      (campaignStatusFilter === "planning" ? ["planning", "draft"].includes(campaign.status) : campaign.status === campaignStatusFilter);
    const matchesClient = campaignClientFilter === "all" || campaign.client_id === campaignClientFilter;
    const client = clients.find((item) => item.id === campaign.client_id);
    const query = campaignSearch.trim().toLowerCase();
    const matchesQuery = !query || (campaign.name + " " + (client?.company_name || client?.name || "") + " " + (campaign.channel || "")).toLowerCase().includes(query);
    return matchesStatus && matchesClient && matchesQuery;
  }).sort((a, b) => {
    const priority: Record<string, number> = { active: 0, paused: 1, planning: 2, draft: 2, completed: 3, cancelled: 4 };
    const statusOrder = (priority[a.status] ?? 5) - (priority[b.status] ?? 5);
    if (statusOrder !== 0) return statusOrder;
    const aClient = clients.find((item) => item.id === a.client_id);
    const bClient = clients.find((item) => item.id === b.client_id);
    const aName = aClient?.company_name || aClient?.name || "";
    const bName = bClient?.company_name || bClient?.name || "";
    const clientOrder = aName.localeCompare(bName, "pt-BR");
    return clientOrder || a.name.localeCompare(b.name, "pt-BR");
  });
  const selectedMessages = messages.filter((message) => message.client_id === selectedMessageClientId);
  const conversationClients = clients
    .map((client) => {
      const clientMessages = messages.filter((message) => message.client_id === client.id);
      const lastMessage = clientMessages[clientMessages.length - 1] || null;
      const isArchived = conversationStates.find((item) => item.client_id === client.id)?.is_archived || false;
      return { client, lastMessage, messageCount: clientMessages.length, isArchived };
    })
    .filter(({ client, isArchived }) =>
      isArchived === (conversationFilter === "archived") &&
      `${client.company_name || client.name} ${client.name} ${client.email || ""}`
        .toLowerCase()
        .includes(messageSearch.toLowerCase())
    )
    .sort((a, b) => {
      const aTime = a.lastMessage ? new Date(a.lastMessage.created_at).getTime() : 0;
      const bTime = b.lastMessage ? new Date(b.lastMessage.created_at).getTime() : 0;
      return bTime - aTime;
    });
  const selectedMessageClient = clients.find((client) => client.id === selectedMessageClientId) || null;
  const clientName = (clientId: string) => {
    const found = clients.find((client) => client.id === clientId);
    return found?.company_name || found?.name || "Empresa";
  };

  async function createClient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("Sua sessão expirou. Entre novamente.");

      const email = form.email.trim().toLowerCase();
      let logoUrl: string | null = null;
      if (logoFile) {
        if (!["image/png", "image/jpeg", "image/webp"].includes(logoFile.type)) {
          throw new Error("Envie o logotipo em PNG, JPG ou WEBP.");
        }
        if (logoFile.size > 5 * 1024 * 1024) throw new Error("O logotipo deve ter até 5 MB.");
        const extension = logoFile.type === "image/png" ? "png" : logoFile.type === "image/webp" ? "webp" : "jpg";
        const logoPath = `${agencyId}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from("axon-client-logos").upload(logoPath, logoFile, {
          contentType: logoFile.type, cacheControl: "3600", upsert: false
        });
        if (uploadError) throw uploadError;
        logoUrl = supabase.storage.from("axon-client-logos").getPublicUrl(logoPath).data.publicUrl;
      }
      const { data: created, error: insertError } = await supabase
        .from("axon_client_clients")
        .insert({
          agency_id: agencyId,
          name: form.contact.trim(),
          company_name: form.company.trim(),
          email,
          phone: form.phone.trim() || null,
          company_logo_url: logoUrl,
          status: "active",
          created_by: authData.user.id
        })
        .select("id,name,company_name,email,phone,status,created_at")
        .single();

      if (insertError) throw insertError;

      setClients((current) => [created as ClientRow, ...current]);
      setForm({ company: "", contact: "", email: "", phone: "", logoUrl: "" });
      setLogoFile(null); setLogoPreview("");
      setModalOpen(false);
      setSection("clients");
      setNotice(
        `Cadastro de ${form.company.trim()} criado. Gere o convite individual na lista de clientes e envie para ${email}. O link permite criar a senha e entrar sem confirmação por e-mail.`
      );
    } catch (cause) {
      const errorInfo = cause as {   message?: string;   details?: string;   hint?: string;   code?: string; };  console.error("Erro ao cadastrar cliente:", cause);  setError(   [     errorInfo?.message || "Falha ao cadastrar cliente.",     errorInfo?.details,     errorInfo?.hint,     errorInfo?.code ? `Código: ${errorInfo.code}` : null   ]     .filter(Boolean)     .join(" | ") );
    } finally {
      setSaving(false);
    }
  }

  async function setClientStatus(client: ClientRow, nextStatus: "active" | "inactive") {
    const company = client.company_name || client.name;
    if (nextStatus === "inactive" && !window.confirm(
      `Arquivar ${company}? O acesso ao portal será suspenso, mas o histórico e os relatórios serão preservados. Você poderá reativar depois.`
    )) return;

    setSaving(true);
    setError("");
    setNotice("");
    try {
      const { data, error: updateError } = await supabase
        .from("axon_client_clients")
        .update({ status: nextStatus, updated_at: new Date().toISOString() })
        .eq("id", client.id)
        .eq("agency_id", agencyId)
        .select("id,status")
        .single();
      if (updateError) throw updateError;

      setClients((current) => current.map((item) => item.id === client.id ? { ...item, status: data.status } : item));
      setNotice(nextStatus === "inactive"
        ? `${company} foi arquivada e o acesso ao portal foi suspenso.`
        : `${company} foi reativada. O acesso ao portal está liberado novamente.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar o cadastro do cliente.");
    } finally {
      setSaving(false);
    }
  }

  async function copyClientAccessLink(client: ClientRow) {
    setSaving(true);
    setError("");
    setNotice("");

    try {
      const { data, error: inviteError } = await supabase.functions.invoke(
        "axon-client-invites",
        {
          body: {
            action: "issue",
            client_id: client.id
          }
        }
      );

      if (inviteError) throw inviteError;
      if (!data?.ok || !data.link) {
        const messages: Record<string, string> = {
          missing_email: "Cadastre um e-mail para este cliente antes de gerar o convite.",
          already_linked: "Este cadastro está vinculado a outro e-mail. Confira o e-mail antes de gerar o convite.",
          client_inactive: "Ative o cadastro do cliente antes de enviar o convite.",
          not_authorized: "Sua conta não tem permissão para gerar este convite."
        };
        throw new Error(messages[data?.code] || "Não foi possível gerar o convite individual.");
      }

      try {
        await navigator.clipboard.writeText(data.link);
        setNotice(
          `Convite individual de ${client.company_name || client.name} copiado. O link vale por 48 horas, pode ser usado uma única vez e já permite criar a senha sem confirmação por e-mail.`
        );
      } catch {
        setError("Não foi possível copiar automaticamente. Use este link: " + data.link);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível gerar o convite.");
    } finally {
      setSaving(false);
    }
  }

  async function openCampaignPerformance(campaign: CampaignRow) {
    setSelectedCampaign(campaign);
    setCampaignPerformanceSnapshots([]);
    setCampaignPerformanceError("");
    setCampaignPerformanceLoading(true);
    try {
      const { data, error: queryError } = await supabase
        .from("axon_client_performance_snapshots")
        .select("id,source,period_start,period_end,created_at,currency,spend,impressions,reach,clicks,leads,conversions,conversion_value,metric_profile,primary_result_type,primary_result_value,cost_per_result,instagram_profile_follows,instagram_profile_visits,post_engagements,messaging_conversations,website_leads,landing_page_views,video_views,link_clicks,frequency")
        .eq("agency_id", agencyId)
        .eq("campaign_id", campaign.id)
        .order("period_start", { ascending: false })
        .limit(180);
      if (queryError) throw queryError;
      setCampaignPerformanceSnapshots((data || []) as Array<Record<string, any>>);
    } catch (cause) {
      setCampaignPerformanceError(cause instanceof Error ? cause.message : "Não foi possível carregar a performance desta campanha.");
    } finally {
      setCampaignPerformanceLoading(false);
    }
  }

  async function manageCampaign(campaign: CampaignRow, operation: "pause" | "activate" | "delete") {
    if (operation === "delete" && !window.confirm(
      `Excluir a campanha "${campaign.name}"? Se estiver vinculada à Meta, ela também será excluída na plataforma. No Axon, o registro será arquivado para preservar o histórico de performance.`
    )) return;

    setCampaignBusyId(campaign.id);
    setError("");
    setNotice("");
    try {
      const { data, error: invokeError } = await supabase.functions.invoke("axon-client-ads", {
        body: { action: "manage_campaign", agency_id: agencyId, campaign_id: campaign.id, operation }
      });
      if (invokeError) throw invokeError;
      if (!data?.ok) throw new Error(data?.error || "Não foi possível executar a ação na campanha.");

      const nextStatus = operation === "delete" ? "cancelled" : operation === "pause" ? "paused" : "active";
      setCampaigns((current) => current.map((item) => item.id === campaign.id ? { ...item, status: nextStatus } : item));

      if (operation === "delete") {
        setNotice(data.external_deleted
          ? `"${campaign.name}" foi excluída na Meta e arquivada no Axon. O histórico foi preservado.`
          : `"${campaign.name}" foi arquivada no Axon. O histórico foi preservado.`);
      } else {
        setNotice(operation === "pause" ? `"${campaign.name}" foi pausada.` : `"${campaign.name}" foi reativada.`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar a campanha.");
    } finally {
      setCampaignBusyId("");
    }
  }

  async function updateCampaignMetricProfile(campaign: CampaignRow, profile: string) {
    setCampaignBusyId(campaign.id);
    setError("");
    setNotice("");
    try {
      const { error: updateError } = await supabase.from("axon_client_campaigns")
        .update({ metric_profile_override: profile || null, updated_at: new Date().toISOString() })
        .eq("id", campaign.id)
        .eq("agency_id", agencyId);
      if (updateError) throw updateError;
      setCampaigns((current) => current.map((item) => item.id === campaign.id
        ? { ...item, metric_profile_override: profile || null }
        : item));
      setNotice(profile
        ? "Mensuração de " + campaign.name + " ajustada para " + metricProfileName(profile) + ". A próxima sincronização aplicará o novo padrão."
        : "Mensuração de " + campaign.name + " voltou para classificação automática pela plataforma.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível atualizar a mensuração da campanha.");
    } finally {
      setCampaignBusyId("");
    }
  }

  function inferCampaignProfile(objective: string | null | undefined) {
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

  function metricProfileName(profile: string) {
    return ({
      followers: "Seguidores",
      engagement: "Engajamento",
      messages: "Mensagens",
      leads: "Geração de leads",
      traffic: "Tráfego",
      sales: "Vendas",
      awareness: "Reconhecimento",
      video: "Visualizações de vídeo",
      other: "Objetivo geral"
    } as Record<string, string>)[profile] || profile;
  }

  async function createCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("Sua sessão expirou. Entre novamente.");
      const rawBudget = campaignForm.budget.trim();
      const budget = rawBudget
        ? Number(rawBudget.includes(",") ? rawBudget.replace(/\./g, "").replace(",", ".") : rawBudget)
        : null;
      if (budget !== null && (!Number.isFinite(budget) || budget < 0)) {
        throw new Error("Informe um orçamento válido e não negativo.");
      }
      const { error: insertError } = await supabase.from("axon_client_campaigns").insert({
        agency_id: agencyId,
        client_id: campaignForm.clientId,
        name: campaignForm.name.trim(),
        channel: campaignForm.channel,
        objective: campaignForm.objective,
        metric_profile_override: campaignForm.metricProfileOverride || null,
        budget,
        status: "active",
        created_by: authData.user.id
      });
      if (insertError) throw insertError;
      setCampaignModalOpen(false);
      setCampaignForm({ clientId: "", name: "", channel: "Meta Ads", objective: "Geração de leads", metricProfileOverride: "", budget: "" });
      setNotice("Campanha cadastrada com sucesso.");
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível cadastrar a campanha.");
    } finally {
      setSaving(false);
    }
  }

  async function createDelivery(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("Sua sessão expirou. Entre novamente.");
      let filePath: string | null = null;
      if (deliveryFile) {
        const allowedTypes = ["image/png", "image/jpeg", "image/webp", "application/pdf"];
        if (!allowedTypes.includes(deliveryFile.type)) throw new Error("Envie PNG, JPG, WEBP ou PDF.");
        if (deliveryFile.size > 15 * 1024 * 1024) throw new Error("O arquivo deve ter até 15 MB.");
        const extension = deliveryFile.name.split(".").pop()?.toLowerCase() || "bin";
        filePath = `${agencyId}/${deliveryForm.clientId}/${crypto.randomUUID()}.${extension}`;
        const { error: uploadError } = await supabase.storage.from("axon-client-deliveries").upload(filePath, deliveryFile, {
          contentType: deliveryFile.type, cacheControl: "3600", upsert: false
        });
        if (uploadError) throw uploadError;
      }
      const { data: created, error: insertError } = await supabase.from("axon_client_deliveries").insert({
        agency_id: agencyId,
        client_id: deliveryForm.clientId,
        title: deliveryForm.title.trim(),
        description: deliveryForm.description.trim() || null,
        file_url: filePath,
        file_name: deliveryFile?.name || null,
        approval_status: "pending",
        submitted_by: authData.user.id
      }).select("id").single();
      if (insertError) throw insertError;
      if (created?.id) await dispatchAxonClientNotification(supabase, "delivery_submitted", created.id);
      setDeliveryModalOpen(false);
      setDeliveryForm({ clientId: "", title: "", description: "", fileUrl: "" });
      setDeliveryFile(null); setDeliveryPreview("");
      setNotice("Entrega enviada ao portal do cliente e aguardando aprovação.");
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível cadastrar a entrega.");
    } finally {
      setSaving(false);
    }
  }

  async function setConversationArchived(clientId: string, archived: boolean) {
    setSaving(true);
    setError("");
    const { error: stateError } = await supabase
      .from("axon_client_conversation_state")
      .upsert({ agency_id: agencyId, client_id: clientId, user_id: userId, is_archived: archived }, { onConflict: "client_id,user_id" });
    if (stateError) {
      setError(stateError.message);
    } else {
      setConversationStates((current) => [
        ...current.filter((item) => item.client_id !== clientId),
        { client_id: clientId, is_archived: archived }
      ]);
      if (archived) {
        const nextActive = clients.find((client) => client.id !== clientId && !(conversationStates.find((item) => item.client_id === client.id)?.is_archived || false));
        setSelectedMessageClientId(nextActive?.id || "");
      }
      setNotice(archived ? "Conversa arquivada. O histórico foi preservado." : "Conversa restaurada para a lista ativa.");
    }
    setSaving(false);
  }

  async function sendAgencyMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = messageText.trim();
    if (!body || !selectedMessageClientId) return;
    setSaving(true);
    setError("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("Sua sessão expirou. Entre novamente.");
      const { data: created, error: insertError } = await supabase
        .from("axon_client_messages")
        .insert({
          agency_id: agencyId,
          client_id: selectedMessageClientId,
          sender_user_id: authData.user.id,
          sender_type: "staff",
          is_internal: false,
          body
        })
        .select("id,client_id,sender_user_id,sender_type,body,created_at")
        .single();
      if (insertError) throw insertError;
      setMessages((current) => [...current, created as MessageRow]);
      setMessageText("");
      await dispatchAxonClientNotification(supabase, "message_received", created.id);
      setNotice(`Resposta enviada para ${clientName(selectedMessageClientId)}. Ela ficará disponível no portal da empresa.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar a mensagem.");
    } finally {
      setSaving(false);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    window.location.assign("/axon-client/login");
  }

  if (!authReady) {
    return (
      <main
        style={{
          minHeight: "100vh",
          background: "#100C09",
          color: "#FBF6EF",
          display: "grid",
          placeItems: "center",
          padding: "24px",
          fontFamily: "Inter, system-ui, sans-serif"
        }}
        aria-live="polite"
        aria-busy="true"
      >
        <div style={{ textAlign: "center" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              border: "3px solid #45372B",
              borderTopColor: "#16D2A6",
              borderRadius: "50%",
              margin: "0 auto 20px",
              animation: "axon-auth-spin .8s linear infinite"
            }}
          />
          <strong
            style={{
              color: "#16D2A6",
              letterSpacing: "2px",
              fontSize: "12px"
            }}
          >
            AXON CLIENT
          </strong>
          <p style={{ color: "#A79A8E" }}>Verificando seu acesso...</p>
        </div>
        <style>{`
          @keyframes axon-auth-spin {
            to { transform: rotate(360deg); }
          }
        `}</style>
      </main>
    );
  }

  return (
    <div className="axon-agency-app">
      <style jsx global>{agencyStyles}</style>
      <aside className="agency-sidebar">
        <AxonClientBrand subtitle="CLIENT OPERATING SYSTEM" />
        <div className="agency-switcher">
          <span className="agency-avatar">{agencyName.slice(0, 1).toUpperCase()}</span>
          <span><b>{agencyName}</b><small>Workspace da agência</small></span>
          <span className="switch-chevron">⌄</span>
        </div>
        <div className="agency-nav-label">GESTÃO DA AGÊNCIA</div>
        <nav className="agency-nav" aria-label="Navegação principal">
          {nav.filter((item) => (item.id !== "integrations" || role === "owner" || role === "admin") && (item.id !== "prospecting" || role === "owner")).map((item) => (
            <button
              key={item.id}
              className={section === item.id ? "active" : ""}
              onClick={() => setSection(item.id)}
            >
              <span>{item.icon}</span>{item.label}
              {item.id === "deliveries" && pendingDeliveries.length > 0 && (
                <em>{pendingDeliveries.length}</em>
              )}
            </button>
          ))}
        </nav>
        <div className="agency-sidebar-bottom">
          <div className="agency-profile">
            <span className="profile-avatar">{userName.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span>
            <span><b>{userName}</b><small>{role === "owner" ? "Proprietário" : role === "admin" ? "Administrador" : "Equipe Axon"}</small></span>
          </div>
          <button className="agency-logout" onClick={signOut}>Sair da conta <span>↗</span></button>
        </div>
      </aside>

      <main className="agency-main">
        <header className="agency-topbar">
          <div className="agency-breadcrumb"><span>Axon Client</span><b>/</b><strong>{nav.find((item) => item.id === section)?.label}</strong></div>
          <div className="agency-topbar-right"><NotificationCenter userId={userId} /><span className="secure-indicator"><i /> Ambiente privado</span><span className="topbar-initials">{userName.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase()}</span></div>
        </header>

        <div className="agency-content">
          <div className="agency-heading">
            <div>
              <span className="axon-eyebrow">{agencyName.toUpperCase()}</span>
              <h1>{section === "overview" ? "Visão geral" : nav.find((item) => item.id === section)?.label}</h1>
              <p>{section === "overview" ? "Acompanhe a operação e o relacionamento com cada empresa." : section === "ai" ? "Analise a operação com dados reais e ferramentas de consulta restritas à sua agência." : section === "clients" ? "Cadastre clientes e gerencie o acesso ao portal individual." : section === "campaigns" ? "Veja as campanhas vinculadas aos clientes da agência." : section === "performance" ? "Registre indicadores, acompanhe o histórico e defina metas para cada empresa." : section === "tasks" ? "Organize prazos, responsáveis e atividades internas ou compartilhadas com cada empresa." : section === "integrations" ? "Conecte as contas de anúncios da Axon e automatize a atualização dos resultados." : section === "deliveries" ? "Acompanhe materiais enviados e aprovações dos clientes." : section === "prospecting" ? "Área interna e exclusiva da conta proprietária da Axon." : "Converse com cada empresa pelo canal privado do portal."}</p>
            </div>
            {(section === "overview" || section === "clients") && (
              <button className="axon-primary-button" onClick={() => setModalOpen(true)}>＋ Adicionar cliente</button>
            )}
            {section === "campaigns" && (
              <button className="axon-primary-button" disabled={!activeClients.length} onClick={() => { setCampaignForm({ ...campaignForm, clientId: activeClients[0]?.id || "" }); setCampaignModalOpen(true); }}>＋ Nova campanha</button>
            )}
            {section === "deliveries" && (
              <button className="axon-primary-button" disabled={!clients.length} onClick={() => { setDeliveryForm({ ...deliveryForm, clientId: clients[0]?.id || "" }); setDeliveryModalOpen(true); }}>＋ Nova entrega</button>
            )}
          </div>

          {notice && <div className="axon-notice" role="status">{notice}<button onClick={() => setNotice("")}>Fechar</button></div>}
          {error && <div className="axon-error" role="alert">{error}</div>}

          {section === "ai" && <AxonAIChat agencyName={agencyName} />}

          {section === "overview" && (
            <>
              <section className="agency-welcome">
                <div>
                  <span>OPERAÇÃO EM UM SÓ LUGAR</span>
                  <h2>Olá, {agencyName || "sua empresa"}.</h2>
                  <p>Seu painel está conectado aos dados da agência. Cada cliente acessa somente o próprio espaço.</p>
                </div>
                <div className="welcome-mark"><span>AX</span><i /><i /></div>
              </section>

              <section className="agency-home-metrics" aria-label="Resumo da operação">
                <button onClick={() => setSection("clients")}>
                  <span>CLIENTES ATIVOS</span><strong>{loading ? "—" : activeClients.length}</strong><small>Ver carteira <b>→</b></small>
                </button>
                <button onClick={() => { setCampaignStatusFilter("all"); setCampaignSearch(""); setCampaignClientFilter("all"); setSection("campaigns"); }}>
                  <span>CAMPANHAS ATIVAS</span><strong>{loading ? "—" : activeCampaigns.length}</strong><small>Abrir campanhas <b>→</b></small>
                </button>
                <button onClick={() => setSection("deliveries")}>
                  <span>ENTREGAS PENDENTES</span><strong>{loading ? "—" : pendingDeliveries.length}</strong><small>Acompanhar entregas <b>→</b></small>
                </button>
              </section>

              <section className="agency-home-grid">
                <article className="agency-home-attention">
                  <div className="agency-home-card-heading">
                    <div><span className="axon-eyebrow">ACOMPANHAMENTO</span><h2>Pontos de atenção</h2></div>
                    <span className="agency-home-live">AO VIVO</span>
                  </div>
                  {loading ? (
                    <p className="agency-home-muted">Atualizando os dados da operação…</p>
                  ) : (
                    <>
                      <button onClick={() => setSection("deliveries")} className="agency-home-alert-row">
                        <span className="agency-home-alert-icon">↗</span>
                        <span><b>{pendingDeliveries.length} entregas aguardando retorno</b><small>Materiais que precisam de aprovação dos clientes</small></span>
                        <strong>→</strong>
                      </button>
                      <button onClick={() => setSection("campaigns")} className="agency-home-alert-row">
                        <span className="agency-home-alert-icon">◈</span>
                        <span><b>{pausedCampaigns.length} campanhas pausadas</b><small>Consulte o status e gerencie a veiculação</small></span>
                        <strong>→</strong>
                      </button>
                      {pendingDeliveries.length === 0 && pausedCampaigns.length === 0 && (
                        <p className="agency-home-clear">Nenhum ponto de atenção identificado agora.</p>
                      )}
                    </>
                  )}
                </article>

                <button className="agency-home-report" onClick={() => setSection("performance")}>
                  <span className="agency-home-report-icon">↗</span>
                  <span className="axon-eyebrow">RESULTADOS E METAS</span>
                  <h2>Performance da agência</h2>
                  <p>Acesse relatórios, indicadores, evolução dos resultados e metas por empresa.</p>
                  <strong>Ver painel de performance <b>→</b></strong>
                </button>
              </section>
            </>
          )}

          {section === "tasks" && (
            <TasksWorkspace
              mode="agency"
              agencyId={agencyId}
              clients={clients.map(({ id, name, company_name }) => ({ id, name, company_name }))}
              userId={userId}
              userName={userName}
            />
          )}

          {section === "clients" && (
            <section className="axon-panel">
              <div className="axon-panel-heading axon-panel-heading-v2">
                <div><h2>Carteira de clientes</h2><p>{activeClients.length} ativos · {archivedClients.length} arquivados · {clients.length} no total</p></div>
                <div className="axon-list-controls">
                  <input className="axon-search" placeholder="Buscar empresa ou e-mail" value={search} onChange={(event) => setSearch(event.target.value)} />
                  <select className="axon-filter-select" aria-label="Filtrar clientes por status" value={clientStatusFilter} onChange={(event) => setClientStatusFilter(event.target.value as "active" | "inactive" | "all")}>
                    <option value="active">Clientes ativos</option><option value="inactive">Arquivados</option><option value="all">Todos os clientes</option>
                  </select>
                </div>
              </div>
              {loading ? <div className="axon-empty">Carregando clientes…</div> : <ClientTable clients={filteredClients} onCopyLink={copyClientAccessLink} onStatusChange={setClientStatus} />}
            </section>
          )}

          {section === "campaigns" && (
            <section className="axon-panel axon-campaign-management">
              <div className="axon-panel-heading"><div><span className="axon-eyebrow">CONTROLE DE MÍDIA</span><h2>Central de campanhas</h2><p>Localize campanhas por cliente e execute as ações de operação em um só lugar.</p></div></div>
              <div className="axon-campaign-summary">
                <div><strong>{activeCampaigns.length}</strong><span>Em veiculação</span></div>
                <div><strong>{pausedCampaigns.length}</strong><span>Pausadas</span></div>
                <div><strong>{archivedCampaigns.length}</strong><span>Arquivadas</span></div>
                <div><strong>{campaigns.length}</strong><span>Total</span></div>
              </div>
              <div className="axon-list-controls axon-campaign-controls">
                <input className="axon-search" placeholder="Buscar campanha ou empresa…" value={campaignSearch} onChange={(event) => setCampaignSearch(event.target.value)} />
                <select className="axon-filter-select" aria-label="Filtrar campanha por status" value={campaignStatusFilter} onChange={(event) => setCampaignStatusFilter(event.target.value as typeof campaignStatusFilter)}>
                  <option value="all">Todos os status</option><option value="active">Em veiculação</option><option value="paused">Pausadas</option><option value="planning">Em planejamento</option><option value="cancelled">Arquivadas</option>
                </select>
                <select className="axon-filter-select" aria-label="Filtrar campanhas por cliente" value={campaignClientFilter} onChange={(event) => setCampaignClientFilter(event.target.value)}>
                  <option value="all">Todos os clientes</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.company_name || client.name}</option>)}
                </select>
              </div>
              {loading ? <div className="axon-empty">Carregando campanhas…</div> : filteredCampaigns.length === 0 ? <div className="axon-empty"><b>Nenhuma campanha encontrada.</b><span>Ajuste os filtros ou cadastre uma nova campanha.</span></div> : (
                <div className="axon-record-list axon-campaign-list">{filteredCampaigns.map((campaign) => (
                  <article className="axon-record axon-campaign-row" key={campaign.id}>
                    <span className="record-symbol">◈</span>
                    <div className="record-main"><b>{campaign.name}</b><small>{clientName(campaign.client_id)} · {campaign.channel || "Canal não informado"}</small></div>
                    <label style={{ display: "grid", gap: 4, minWidth: 145, color: "#BBAA9A", fontSize: 9, fontWeight: 750 }}>
                      MÉTRICA DO RELATÓRIO
                      <select
                        aria-label={"Métrica principal de " + campaign.name}
                        value={campaign.metric_profile_override || ""}
                        disabled={campaignBusyId === campaign.id}
                        onChange={(event) => void updateCampaignMetricProfile(campaign, event.target.value)}
                        style={{ width: "100%", minHeight: 34, border: "1px solid #49382B", borderRadius: 8, padding: "0 8px", background: "#120E0B", color: "#FFF6ED", fontSize: 10 }}
                      >
                        <option value="">Automático (Meta/Google)</option>
                        <option value="followers">Seguidores / visitas ao perfil</option>
                        <option value="engagement">Engajamento</option>
                        <option value="messages">Mensagens</option>
                        <option value="leads">Geração de leads</option>
                        <option value="traffic">Tráfego</option>
                        <option value="sales">Vendas</option>
                        <option value="awareness">Reconhecimento</option>
                        <option value="video">Visualizações de vídeo</option>
                        <option value="other">Objetivo geral</option>
                      </select>
                      <small style={{ color: "#8F8174", fontSize: 9, lineHeight: 1.35 }}>
                        {campaign.metric_profile_override
                          ? "Ajuste manual: " + metricProfileName(campaign.metric_profile_override)
                          : campaign.metric_profile && campaign.metric_profile !== "other"
                            ? "Detectado pela plataforma: " + metricProfileName(campaign.metric_profile)
                            : inferCampaignProfile(campaign.objective)
                              ? "Inferido pelo objetivo informado: " + metricProfileName(inferCampaignProfile(campaign.objective))
                              : "Objetivo não identificado automaticamente; selecione uma métrica."}
                      </small>
                    </label>
                    <span className={`axon-status ${campaign.status}`}>{statusLabel(campaign.status)}</span>
                    <strong className="record-budget">{campaign.budget == null ? "—" : campaign.budget.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</strong>
                    <button type="button" onClick={() => void openCampaignPerformance(campaign)} style={{ minHeight: 34, width: "100%", minWidth: 0, maxWidth: "100%", boxSizing: "border-box", padding: "6px 8px", border: "1px solid #8C552D", borderRadius: 8, background: "#2B1B11", color: "#FFB16F", fontSize: 10, lineHeight: 1.25, fontWeight: 750, cursor: "pointer", whiteSpace: "normal", overflowWrap: "anywhere" }}>Ver performance ↗</button>
                    <div className="axon-campaign-actions">
                      {campaign.status === "active" && <button disabled={campaignBusyId === campaign.id} onClick={() => manageCampaign(campaign, "pause")}>{campaignBusyId === campaign.id ? "Aguarde…" : "Pausar"}</button>}
                      {["paused", "planning", "draft"].includes(campaign.status) && <button disabled={campaignBusyId === campaign.id} onClick={() => manageCampaign(campaign, "activate")}>{campaignBusyId === campaign.id ? "Aguarde…" : "Ativar"}</button>}
                      {campaign.status !== "cancelled" && <button className="danger" disabled={campaignBusyId === campaign.id} onClick={() => manageCampaign(campaign, "delete")}>{campaignBusyId === campaign.id ? "Aguarde…" : "Excluir"}</button>}
                    </div>
                  </article>
                ))}</div>
              )}
              <p className="axon-campaign-footnote">As campanhas em veiculação aparecem primeiro. Em campanhas vinculadas à Meta, as mudanças são enviadas à plataforma. No Axon, a exclusão arquiva o registro e preserva o histórico de performance.</p>
            </section>
          )}

          {selectedCampaign && section === "campaigns" && (
            <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedCampaign(null); }} style={{ position: "fixed", inset: 0, zIndex: 100, background: "rgba(5,4,3,.84)", display: "grid", placeItems: "center", padding: 16, overflowY: "auto" }}>
              <section role="dialog" aria-modal="true" aria-label={"Performance da campanha " + selectedCampaign.name} style={{ width: "min(100%, 1080px)", maxHeight: "94vh", overflowY: "auto", padding: 20, border: "1px solid #49382B", borderRadius: 18, background: "#1A1411", boxShadow: "0 24px 90px #000B" }} onMouseDown={(event) => event.stopPropagation()}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 14 }}>
                  <span style={{ color: "#FFB16F", fontSize: 10, fontWeight: 800, letterSpacing: 1.4 }}>AXON · VISÃO ADMINISTRATIVA</span>
                  <button type="button" onClick={() => setSelectedCampaign(null)} aria-label="Fechar performance" style={{ border: "1px solid #49382B", borderRadius: 8, background: "transparent", color: "#F8F5EF", padding: "7px 12px", cursor: "pointer" }}>Fechar ×</button>
                </div>
                {campaignPerformanceLoading ? <div className="axon-empty">Carregando indicadores da campanha…</div> : campaignPerformanceError ? <div className="axon-error" role="alert">{campaignPerformanceError}</div> : <CampaignPerformanceDetail campaign={selectedCampaign} snapshots={campaignPerformanceSnapshots as any} mode="agency" />}
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
                  {selectedCampaign.status === "active" && <button type="button" className="axon-secondary-button" disabled={campaignBusyId === selectedCampaign.id} onClick={() => { void manageCampaign(selectedCampaign, "pause"); setSelectedCampaign(null); }}>Pausar campanha</button>}
                  <button type="button" className="axon-primary-button" onClick={() => { setSelectedCampaign(null); setSection("performance"); }}>Abrir central de performance →</button>
                </div>
              </section>
            </div>
          )}

          {section === "performance" && <AgencyPerformanceManager agencyId={agencyId} clients={clients} campaigns={campaigns} />}

          {section === "prospecting" && role === "owner" && <OwnerProspectingCRM agencyId={agencyId} userId={userId} />}

          {section === "integrations" && <AgencyAdsIntegrations agencyId={agencyId} clients={clients} onOpenClients={() => setSection("clients")} onClientCreated={(client) => setClients((current) => [client as ClientRow, ...current.filter((item) => item.id !== client.id)])} onDataSynced={loadData} />}

          {section === "deliveries" && (
            <section className="axon-panel"><div className="axon-panel-heading"><div><h2>Central de entregas</h2><p>Aprovações e materiais enviados aos clientes</p></div></div>
              {loading ? <div className="axon-empty">Carregando entregas…</div> : deliveries.length === 0 ? <div className="axon-empty">Nenhuma entrega cadastrada ainda.</div> : <DeliveryList deliveries={deliveries} clientName={clientName} signedUrls={deliverySignedUrls} />}
            </section>
          )}

          {section === "messages" && (
            <section className="axon-panel axon-messages-panel">
              <div className="axon-panel-heading axon-chat-titlebar">
                <div><span className="axon-eyebrow">AXON CONNECT</span><h2>Central de conversas</h2><p>Atendimento direto entre a Axon e as empresas.</p></div>
                <button type="button" className="axon-secondary-button" onClick={() => { setConversationFilter("active"); setMessageSearch(""); setSelectedMessageClientId(clients[0]?.id || ""); }}>＋ Nova conversa</button>
              </div>
              {clients.length === 0 ? (
                <div className="axon-empty"><b>Nenhum cliente cadastrado</b><span>Cadastre uma empresa na seção Clientes para começar uma conversa.</span></div>
              ) : (
                <div className="axon-conversation-workspace">
                  <aside className="axon-conversation-sidebar" aria-label="Lista de conversas">
                    <div className="axon-conversation-sidebar-head"><b>Mensagens</b><span>{clients.length}</span></div>
                    <input className="axon-search" value={messageSearch} onChange={(event) => setMessageSearch(event.target.value)} placeholder="Buscar conversa ou empresa…" aria-label="Buscar conversa por empresa" />
                    <div className="axon-chat-filter-tabs">
                      <button type="button" className={conversationFilter === "active" ? "active" : ""} onClick={() => setConversationFilter("active")}>Ativas</button>
                      <button type="button" className={conversationFilter === "archived" ? "active" : ""} onClick={() => setConversationFilter("archived")}>Arquivadas</button>
                    </div>
                    <div className="axon-conversation-list">
                      {conversationClients.map(({ client, lastMessage, messageCount, isArchived }) => (
                        <div key={client.id} className={selectedMessageClientId === client.id ? "axon-conversation-item-wrap active" : "axon-conversation-item-wrap"}>
                          <button type="button" className="axon-conversation-item" onClick={() => { setSelectedMessageClientId(client.id); setMessageText(""); setError(""); setNotice(""); }} aria-pressed={selectedMessageClientId === client.id}>
                            <span className="axon-conversation-avatar">{(client.company_name || client.name).slice(0, 1).toUpperCase()}</span>
                            <span className="axon-conversation-copy">
                              <b>{client.company_name || client.name}</b>
                              <small>{lastMessage ? `${lastMessage.sender_type === "client" ? "Cliente: " : "Axon: "}${lastMessage.body}` : "Conversa ainda não iniciada"}</small>
                              <em>{lastMessage ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(lastMessage.created_at)) : "Sem mensagens"} · {messageCount} {messageCount === 1 ? "mensagem" : "mensagens"}</em>
                            </span>
                          </button>
                          <button type="button" className="axon-conversation-archive" title={isArchived ? "Restaurar conversa" : "Arquivar conversa"} aria-label={isArchived ? "Restaurar conversa" : "Arquivar conversa"} disabled={saving} onClick={() => void setConversationArchived(client.id, !isArchived)}>{isArchived ? "↶" : "⌑"}</button>
                        </div>
                      ))}
                      {conversationClients.length === 0 && <div className="axon-conversation-no-results">{conversationFilter === "archived" ? "Nenhuma conversa arquivada." : "Nenhuma conversa ativa encontrada."}</div>}
                    </div>
                  </aside>
                  <div className="axon-conversation-thread">
                    {!selectedMessageClient ? <div className="axon-chat-empty-state"><span>✉</span><b>Suas conversas, em um só lugar</b><small>Selecione uma empresa ao lado para abrir o atendimento.</small></div> : (
                      <>
                        <header className="axon-conversation-thread-head">
                          <span className="axon-conversation-avatar">{(selectedMessageClient.company_name || selectedMessageClient.name).slice(0, 1).toUpperCase()}</span>
                          <div><b>{selectedMessageClient.company_name || selectedMessageClient.name}</b><small>{selectedMessageClient.email || "Canal privado da empresa"}</small></div>
                          <button type="button" className="axon-thread-archive" disabled={saving} onClick={() => void setConversationArchived(selectedMessageClient.id, !(conversationStates.find((item) => item.client_id === selectedMessageClient.id)?.is_archived || false))}>{conversationStates.find((item) => item.client_id === selectedMessageClient.id)?.is_archived ? "Restaurar" : "Arquivar"}</button>
                        </header>
                        <div className="axon-chat-history" aria-live="polite">
                          {selectedMessages.length === 0 ? <div className="axon-chat-empty-state"><span>✉</span><b>Comece a conversa</b><small>Envie a primeira mensagem para {selectedMessageClient.company_name || selectedMessageClient.name}.</small></div> : selectedMessages.map((message) => (
                            <article key={message.id} className={message.sender_type === "staff" ? "agency-message from-staff" : "agency-message from-client"}>
                              <p>{message.body}</p>
                              <small>{message.sender_type === "staff" ? "Axon" : selectedMessageClient.company_name || selectedMessageClient.name} · {new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" }).format(new Date(message.created_at))}</small>
                            </article>
                          ))}
                        </div>
                        <form className="axon-agency-message-form" onSubmit={sendAgencyMessage}>
                          <textarea id="axon-agency-message-input" aria-label="Escreva uma mensagem" maxLength={5000} required rows={2} value={messageText} onChange={(event) => setMessageText(event.target.value)} placeholder="Digite uma mensagem…" />
                          <button className="axon-primary-button" disabled={saving || !messageText.trim()}>{saving ? "Enviando…" : "Enviar ↗"}</button>
                        </form>
                      </>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          <footer className="agency-footer"><span>AXON CLIENT</span><span>Dados protegidos por autenticação e políticas de acesso do Supabase.</span></footer>
        </div>
      </main>

      {modalOpen && (
        <div className="axon-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
          <section className="axon-modal" role="dialog" aria-modal="true" aria-labelledby="add-client-title">
            <button className="axon-modal-close" onClick={() => setModalOpen(false)} aria-label="Fechar">×</button>
            <span className="axon-eyebrow">NOVO ACESSO</span>
            <h2 id="add-client-title">Adicionar cliente</h2>
            <p>O cliente será vinculado a esta agência. Depois, copie o link de ativação na carteira e envie ao contato; ele solicitará o próprio link seguro pelo navegador.</p>
            <form onSubmit={createClient}>
              <label>Nome da empresa<input required maxLength={160} value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} placeholder="Ex.: Empresa Ltda." /></label>
              <label>Nome do contato principal<input required maxLength={120} value={form.contact} onChange={(event) => setForm({ ...form, contact: event.target.value })} placeholder="Nome e sobrenome" /></label>
              <label>E-mail de acesso<input type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="contato@empresa.com.br" /></label>
              <label>Telefone <span className="label-optional">(opcional)</span><input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="(00) 00000-0000" /></label>
              <label>Logotipo da empresa <span className="label-optional">(opcional · PNG, JPG ou WEBP · até 5 MB)</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => {
                  const file = event.target.files?.[0] || null;
                  setLogoFile(file);
                  setLogoPreview(file ? URL.createObjectURL(file) : "");
                }} />
                {logoPreview && <span className="axon-upload-preview"><img src={logoPreview} alt="Prévia do logotipo" /><small>{logoFile?.name}</small></span>}
              </label>
              <div className="axon-modal-actions"><button type="button" className="axon-secondary-button" onClick={() => setModalOpen(false)}>Cancelar</button><button disabled={saving} className="axon-primary-button">{saving ? "Cadastrando…" : "Cadastrar e enviar convite"}</button></div>
            </form>
          </section>
        </div>
      )}

      {campaignModalOpen && (
        <div className="axon-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setCampaignModalOpen(false); }}>
          <section className="axon-modal" role="dialog" aria-modal="true" aria-labelledby="add-campaign-title">
            <button className="axon-modal-close" onClick={() => setCampaignModalOpen(false)} aria-label="Fechar">×</button>
            <span className="axon-eyebrow">NOVA CAMPANHA</span><h2 id="add-campaign-title">Cadastrar campanha</h2>
            <p>Vincule a campanha a uma única empresa. Ela aparecerá somente no portal desse cliente.</p>
            <form onSubmit={createCampaign}>
              <label>Empresa<select required value={campaignForm.clientId} onChange={(event) => setCampaignForm({ ...campaignForm, clientId: event.target.value })}><option value="">Selecione a empresa</option>{activeClients.map((client) => <option key={client.id} value={client.id}>{client.company_name || client.name}</option>)}</select></label>
              <label>Nome da campanha<input required maxLength={160} value={campaignForm.name} onChange={(event) => setCampaignForm({ ...campaignForm, name: event.target.value })} placeholder="Ex.: Campanha de geração de leads" /></label>
              <label>Canal<select value={campaignForm.channel} onChange={(event) => setCampaignForm({ ...campaignForm, channel: event.target.value })}><option>Meta Ads</option><option>Google Ads</option><option>Instagram</option><option>Orgânico</option><option>Outros</option></select></label>
              <label>Objetivo na plataforma<input value={campaignForm.objective} onChange={(event) => setCampaignForm({ ...campaignForm, objective: event.target.value })} placeholder="Ex.: OUTCOME_ENGAGEMENT ou Geração de leads" /></label>
              <label>Métrica principal para o relatório<select value={campaignForm.metricProfileOverride} onChange={(event) => setCampaignForm({ ...campaignForm, metricProfileOverride: event.target.value })}><option value="">Automático (quando houver integração)</option><option value="followers">Seguidores / visitas ao perfil</option><option value="engagement">Engajamento</option><option value="messages">Mensagens</option><option value="leads">Geração de leads</option><option value="traffic">Tráfego</option><option value="sales">Vendas</option><option value="awareness">Reconhecimento</option><option value="video">Visualizações de vídeo</option><option value="other">Objetivo geral</option></select></label>
              <label>Orçamento mensal (R$)<input inputMode="decimal" value={campaignForm.budget} onChange={(event) => setCampaignForm({ ...campaignForm, budget: event.target.value })} placeholder="Ex.: 1500,00" /></label>
              <div className="axon-modal-actions"><button type="button" className="axon-secondary-button" onClick={() => setCampaignModalOpen(false)}>Cancelar</button><button disabled={saving} className="axon-primary-button">{saving ? "Salvando…" : "Cadastrar campanha"}</button></div>
            </form>
          </section>
        </div>
      )}

      {deliveryModalOpen && (
        <div className="axon-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDeliveryModalOpen(false); }}>
          <section className="axon-modal" role="dialog" aria-modal="true" aria-labelledby="add-delivery-title">
            <button className="axon-modal-close" onClick={() => setDeliveryModalOpen(false)} aria-label="Fechar">×</button>
            <span className="axon-eyebrow">NOVA ENTREGA</span><h2 id="add-delivery-title">Enviar material</h2>
            <p>O material será exibido apenas no portal da empresa selecionada, com opção de aprovação ou solicitação de ajuste.</p>
            <form onSubmit={createDelivery}>
              <label>Empresa<select required value={deliveryForm.clientId} onChange={(event) => setDeliveryForm({ ...deliveryForm, clientId: event.target.value })}><option value="">Selecione a empresa</option>{clients.map((client) => <option key={client.id} value={client.id}>{client.company_name || client.name}</option>)}</select></label>
              <label>Título da entrega<input required maxLength={180} value={deliveryForm.title} onChange={(event) => setDeliveryForm({ ...deliveryForm, title: event.target.value })} placeholder="Ex.: Criativo para aprovação" /></label>
              <label>Descrição <span className="label-optional">(opcional)</span><input value={deliveryForm.description} onChange={(event) => setDeliveryForm({ ...deliveryForm, description: event.target.value })} placeholder="Contexto ou instruções para o cliente" /></label>
              <label>Arquivo para aprovação <span className="label-optional">(opcional · PNG, JPG, WEBP ou PDF · até 15 MB)</span>
                <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(event) => {
                  const file = event.target.files?.[0] || null;
                  setDeliveryFile(file);
                  setDeliveryPreview(file && file.type.startsWith("image/") ? URL.createObjectURL(file) : "");
                }} />
                {deliveryFile && <span className="axon-upload-preview">{deliveryPreview ? <img src={deliveryPreview} alt="Prévia do material" /> : <span className="axon-upload-file-mark">PDF</span>}<small>{deliveryFile.name}</small></span>}
              </label>
              <div className="axon-modal-actions"><button type="button" className="axon-secondary-button" onClick={() => setDeliveryModalOpen(false)}>Cancelar</button><button disabled={saving} className="axon-primary-button">{saving ? "Enviando…" : "Enviar para aprovação"}</button></div>
            </form>
          </section>
        </div>
      )}

    </div>
  );
}

function ClientTable({
  clients,
  onSelect,
  onCopyLink,
  onStatusChange
}: {
  clients: ClientRow[];
  onSelect?: () => void;
  onCopyLink?: (client: ClientRow) => void;
  onStatusChange?: (client: ClientRow, status: "active" | "inactive") => void;
}) {
  if (!clients.length) return <div className="axon-empty">Nenhum cliente encontrado. Cadastre a primeira empresa para iniciar a carteira.</div>;
  return (
    <div className="axon-table-wrap"><table className="axon-table"><thead><tr><th>EMPRESA</th><th>CONTATO</th><th>E-MAIL DE ACESSO</th><th>STATUS</th><th>CADASTRO</th>{(onSelect || onCopyLink || onStatusChange) && <th>AÇÕES</th>}</tr></thead><tbody>
      {clients.map((client) => <tr key={client.id}><td><div className="axon-company-cell"><span>{(client.company_name || client.name).slice(0, 1).toUpperCase()}</span><b>{client.company_name || client.name}</b></div></td><td>{client.name}</td><td>{client.email || "—"}</td><td><span className={`axon-status ${client.status}`}>{statusLabel(client.status)}</span></td><td>{displayDate(client.created_at)}</td>{(onSelect || onCopyLink || onStatusChange) && <td className="axon-client-actions">{onSelect && <button className="axon-row-action" onClick={onSelect}>Abrir →</button>}{onCopyLink && client.status === "active" && <button className="axon-row-action" onClick={() => onCopyLink(client)}>Copiar convite ↗</button>}{onStatusChange && <button className={client.status === "active" ? "axon-row-action danger" : "axon-row-action"} onClick={() => onStatusChange(client, client.status === "active" ? "inactive" : "active")}>{client.status === "active" ? "Arquivar" : "Reativar acesso"}</button>}</td>}</tr>)}
    </tbody></table></div>
  );
}

function DeliveryList({ deliveries, clientName, signedUrls = {} }: { deliveries: DeliveryRow[]; clientName: (id: string) => string; signedUrls?: Record<string, string> }) {
  if (!deliveries.length) return <div className="axon-empty">Não há entregas para mostrar.</div>;
  return <div className="axon-record-list">{deliveries.map((delivery) => (
    <article className="axon-record" key={delivery.id}><span className="record-symbol">↗</span><div className="record-main"><b>{delivery.title}</b><small>{clientName(delivery.client_id)} · {displayDate(delivery.created_at)}</small></div><span className={`axon-status ${delivery.approval_status}`}>{statusLabel(delivery.approval_status)}</span>{delivery.file_url && signedUrls[delivery.id] && <a className="axon-row-action" href={signedUrls[delivery.id]} target="_blank" rel="noreferrer">Abrir material ↗</a>}</article>
  ))}</div>;
}

export const agencyStyles = `
.axon-agency-app{display:flex;align-items:flex-start;width:100%;min-height:100vh;overflow-x:hidden;--bg:#100C09;--panel:#1A1411;--panel-alt:#241C17;--line:#362B24;--text:#FBF6EF;--muted:#A79A8E;--subtle:#6D6158;--orange:#FF7A18;--mint:#16D2A6;min-height:100vh;background:var(--bg);color:var(--text);font:15px Inter,system-ui,sans-serif}.axon-agency-app *{box-sizing:border-box}.axon-agency-app button,.axon-agency-app input{font:inherit}.axon-brand-lockup{display:flex;align-items:center;gap:12px}.axon-brand-type{display:flex;flex-direction:column;gap:4px}.axon-brand-type strong{font:800 21px/1 "Bricolage Grotesque",Inter,sans-serif;letter-spacing:-.8px}.axon-brand-type em{font-style:normal;color:var(--orange)}.axon-brand-type small{font-size:9px;font-weight:700;letter-spacing:1.45px;color:var(--muted)}.agency-sidebar{width:276px;flex:0 0 276px;position:sticky;top:0;height:100vh;border-right:1px solid var(--line);background:#130F0C;padding:28px 20px 18px;display:flex;flex-direction:column}.agency-switcher{display:flex;align-items:center;gap:12px;padding:14px;margin:34px 0 30px;border:1px solid var(--line);border-radius:14px;background:var(--panel)}.agency-avatar{width:40px;height:40px;border-radius:12px;background:#3C2819;color:#FFB16F;display:grid;place-items:center;font:800 17px "Bricolage Grotesque",sans-serif}.agency-switcher>span:nth-child(2),.agency-profile>span:nth-child(2){display:flex;flex-direction:column;gap:4px;min-width:0}.agency-switcher b,.agency-profile b{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.agency-switcher small,.agency-profile small{font-size:11px;color:var(--muted)}.switch-chevron{margin-left:auto;color:var(--muted)}.agency-nav-label{font-size:10px;letter-spacing:1.5px;font-weight:800;color:var(--subtle);padding:0 10px 11px}.agency-nav{display:grid;gap:6px}.agency-nav button{height:48px;border:1px solid transparent;background:transparent;color:#C7B9AC;border-radius:11px;padding:0 13px;display:flex;align-items:center;gap:13px;text-align:left;font-size:14px;cursor:pointer}.agency-nav button>span{width:22px;text-align:center;font-size:19px;color:var(--muted)}.agency-nav button.active{background:#FF7A1815;border-color:#FF7A183D;color:var(--text)}.agency-nav button.active>span{color:var(--orange)}.agency-nav button em{margin-left:auto;font-size:11px;font-style:normal;background:#FF7A1822;color:#FFB16F;padding:3px 8px;border-radius:20px}.agency-sidebar-bottom{margin-top:auto;border-top:1px solid var(--line);padding-top:18px}.agency-profile{display:flex;align-items:center;gap:11px;padding:5px 4px 15px}.profile-avatar,.topbar-initials{width:37px;height:37px;border-radius:50%;background:#2E382D;color:#B4E9CF;display:grid;place-items:center;font-weight:750;font-size:12px;flex-shrink:0}.agency-logout{width:100%;border:0;background:transparent;text-align:left;padding:10px 4px;color:var(--muted);font-size:12px;cursor:pointer}.agency-logout span{float:right}.agency-main{min-width:0;flex:1}.agency-topbar{height:76px;padding:0 clamp(20px,4vw,58px);display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--line);background:#100C09F2;position:sticky;top:0;z-index:4;backdrop-filter:blur(12px)}.agency-breadcrumb{display:flex;align-items:center;gap:12px;font-size:13px;color:var(--muted)}.agency-breadcrumb b{color:var(--subtle)}.agency-breadcrumb strong{color:var(--text);font-weight:650}.agency-topbar-right{display:flex;align-items:center;gap:17px}.secure-indicator{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted)}.secure-indicator i{width:7px;height:7px;border-radius:50%;background:var(--mint);box-shadow:0 0 12px #16D2A666}.topbar-initials{width:36px;height:36px}.agency-content{max-width:1500px;margin:0 auto;padding:40px clamp(20px,4vw,58px) 28px}.agency-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;margin-bottom:30px}.axon-eyebrow{display:block;color:var(--orange);font-size:10px;font-weight:800;letter-spacing:1.6px}.agency-heading h1{font:800 clamp(30px,3vw,38px)/1.08 "Bricolage Grotesque",Inter,sans-serif;letter-spacing:-1.4px;margin:10px 0 8px}.agency-heading p{margin:0;color:var(--muted);font-size:15px;line-height:1.6}.axon-primary-button,.axon-secondary-button{min-height:46px;padding:0 18px;border-radius:11px;font-size:13px;font-weight:750;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:8px;white-space:nowrap}.axon-primary-button{border:1px solid #FF9A4E;background:var(--orange);color:#1B1008;box-shadow:0 8px 24px #FF7A1820}.axon-primary-button:hover{background:#FFA04D}.axon-primary-button:disabled{opacity:.6;cursor:wait}.axon-secondary-button{border:1px solid var(--line);background:transparent;color:var(--text)}.agency-welcome{min-height:188px;border:1px solid #70421F;background:radial-gradient(ellipse at 82% 35%,#FF7A182A,transparent 42%),linear-gradient(108deg,#24180F,#19120D 78%);border-radius:20px;padding:30px 34px;display:flex;align-items:center;justify-content:space-between;overflow:hidden;position:relative}.agency-welcome>div:first-child{max-width:670px;position:relative;z-index:1}.agency-welcome span{font-size:10px;letter-spacing:1.7px;color:#FFB16F;font-weight:800}.agency-welcome h2{font:800 31px/1.15 "Bricolage Grotesque",Inter,sans-serif;letter-spacing:-.9px;margin:13px 0 8px}.agency-welcome p{font-size:14px;line-height:1.65;color:#C2B2A3;margin:0;max-width:610px}.welcome-mark{width:180px;height:135px;position:relative;display:grid;place-items:center;flex-shrink:0}.welcome-mark span{font:800 32px "Bricolage Grotesque";letter-spacing:-2px;color:var(--mint);border:1px solid #16D2A655;width:74px;height:74px;border-radius:23px;display:grid;place-items:center;background:#16D2A611}.welcome-mark i{position:absolute;width:162px;height:76px;border:1px solid #FF9A4E50;border-radius:50%;transform:rotate(-25deg)}.welcome-mark i:last-child{transform:rotate(58deg);width:125px;height:120px}.agency-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin:20px 0 34px}.agency-metrics article{background:linear-gradient(145deg,#1D1712,#17110E);border:1px solid var(--line);border-radius:16px;padding:19px 20px;min-width:0}.agency-metrics article span{display:block;font-size:13px;color:var(--muted)}.agency-metrics article strong{display:block;font:800 30px/1.2 "Bricolage Grotesque",sans-serif;letter-spacing:-.8px;margin:13px 0 6px}.agency-metrics article small{font-size:11px;color:var(--subtle)}.agency-section-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin:28px 0 13px}.agency-section-heading h2{font:750 20px "Bricolage Grotesque",sans-serif;margin:0 0 5px}.agency-section-heading p{color:var(--muted);font-size:13px;margin:0}.axon-text-button{border:0;background:transparent;color:#FFA04D;font-size:12px;font-weight:750;cursor:pointer;padding:6px 0}.axon-panel{border:1px solid var(--line);background:linear-gradient(145deg,#1B1511,#17110E);border-radius:17px;padding:22px;min-width:0}.axon-panel-heading{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:18px}.axon-panel-heading h2{font:750 19px "Bricolage Grotesque",sans-serif;margin:0 0 5px}.axon-panel-heading p{font-size:13px;color:var(--muted);margin:0}.axon-search{width:min(100%,300px);height:43px;background:#120E0B;border:1px solid var(--line);border-radius:10px;padding:0 13px;color:var(--text);font-size:13px;outline:none}.axon-search:focus{border-color:var(--orange)}.axon-table-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:13px;background:#17110E}.axon-table{width:100%;border-collapse:collapse;min-width:780px}.axon-table th{text-align:left;padding:14px 16px;color:var(--subtle);font-size:10px;letter-spacing:1px;font-weight:800;background:#211912}.axon-table td{padding:15px 16px;border-top:1px solid var(--line);font-size:13px;color:#C5B6A8;white-space:nowrap}.axon-company-cell{display:flex;align-items:center;gap:10px;color:var(--text)}.axon-company-cell>span{width:35px;height:35px;border-radius:10px;background:#3C2819;color:#FFB16F;display:grid;place-items:center;font-weight:800}.axon-company-cell b{font-size:13px}.axon-status{display:inline-flex;align-items:center;padding:5px 9px;border-radius:20px;background:#FFFFFF0A;color:var(--muted);font-size:11px;font-weight:700;white-space:nowrap}.axon-status.active,.axon-status.approved{background:#16D2A61A;color:#67DDBB}.axon-status.onboarding,.axon-status.pending,.axon-status.changes_requested{background:#FF7A181A;color:#FFB16F}.axon-status.inactive,.axon-status.cancelled,.axon-status.paused{background:#FFFFFF0A;color:#A79A8E}.axon-row-action{border:0;background:transparent;color:#FFA04D;font-size:12px;font-weight:700;text-decoration:none;cursor:pointer;white-space:nowrap}.axon-record-list{display:flex;flex-direction:column}.axon-record{display:flex;align-items:center;gap:13px;min-height:68px;padding:12px 4px;border-bottom:1px solid var(--line)}.axon-record:last-child{border-bottom:0}.record-symbol{width:39px;height:39px;border-radius:12px;background:#FF7A1818;color:var(--orange);display:grid;place-items:center;font-size:20px;flex-shrink:0}.record-main{min-width:0;flex:1}.record-main b{display:block;font-size:14px;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.record-main small{display:block;font-size:12px;color:var(--muted);margin-top:5px}.record-budget{font-size:13px;min-width:110px;text-align:right}.axon-empty{padding:35px 18px;text-align:center;color:var(--muted);font-size:14px;line-height:1.6}.agency-footer{display:flex;justify-content:space-between;gap:16px;padding:24px 2px 0;margin-top:20px;color:var(--subtle);font-size:11px}.agency-footer span:first-child{font-weight:800;letter-spacing:1.2px}.axon-notice,.axon-error{padding:13px 16px;border-radius:11px;font-size:13px;line-height:1.5;margin:0 0 14px;display:flex;justify-content:space-between;gap:10px}.axon-notice{background:#16D2A612;border:1px solid #16D2A644;color:#9BE8D2}.axon-notice button{border:0;background:none;color:inherit;text-decoration:underline;cursor:pointer}.axon-error{background:#E04A3F14;border:1px solid #E04A3F66;color:#FFB2AB}.axon-modal-backdrop{position:fixed;inset:0;background:#050403CC;z-index:20;display:grid;place-items:center;padding:18px;overflow:auto}.axon-modal{position:relative;width:min(100%,510px);background:#1A1411;border:1px solid #59402D;border-radius:20px;padding:30px;box-shadow:0 30px 100px #000A}.axon-modal-close{position:absolute;right:17px;top:12px;border:0;background:transparent;color:var(--muted);font-size:27px;cursor:pointer}.axon-modal h2{font:800 27px "Bricolage Grotesque",sans-serif;margin:10px 0 7px}.axon-modal>p{font-size:14px;color:var(--muted);line-height:1.6;margin:0 0 22px}.axon-modal form{display:grid;gap:15px}.axon-modal label{display:grid;gap:7px;font-size:13px;font-weight:650;color:#D7C9BA}.axon-modal input,.axon-modal select{width:100%;height:46px;background:#100C09;border:1px solid var(--line);border-radius:10px;padding:0 12px;color:var(--text);font-size:14px;outline:none}.axon-modal input:focus{border-color:var(--orange)}.axon-modal input[type=file]{height:auto;min-height:46px;padding:10px;color:var(--muted);font-size:12px}.axon-upload-preview{display:flex;align-items:center;gap:10px;padding:10px;border:1px solid var(--line);border-radius:10px;background:#100C09}.axon-upload-preview img{width:58px;height:58px;object-fit:contain;border-radius:8px;background:#211912}.axon-upload-preview small{font-size:11px;color:var(--muted);overflow-wrap:anywhere}.axon-upload-file-mark{width:42px;height:48px;display:grid;place-items:center;border-radius:8px;background:#3C2819;color:#FFB16F;font-size:10px;font-weight:800}.label-optional{font-weight:400;color:var(--muted)}.axon-modal-actions{display:flex;justify-content:flex-end;gap:10px;margin-top:7px}.agency-nav button:focus-visible,.agency-logout:focus-visible,.axon-agency-app button:focus-visible,.axon-agency-app a:focus-visible,.axon-agency-app input:focus-visible{outline:2px solid var(--mint);outline-offset:3px}
.axon-messages-panel{min-height:520px}.axon-message-client{max-width:340px}.axon-agency-message-list{display:flex;flex-direction:column;gap:12px;min-height:190px;max-height:440px;overflow:auto;padding:7px 2px 20px}.agency-message{width:min(78%,650px);padding:13px 15px;border:1px solid var(--line);border-radius:12px;background:#241C17}.agency-message.from-staff{align-self:flex-end;background:#302014;border-color:#684224}.agency-message.from-client{align-self:flex-start}.agency-message small{font-size:10px;color:var(--muted)}.agency-message p{font-size:14px;line-height:1.6;margin:7px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}.axon-agency-message-form{display:flex;align-items:flex-end;gap:12px;border-top:1px solid var(--line);padding-top:17px}.axon-agency-message-form textarea{width:100%;min-width:0;border:1px solid var(--line);border-radius:10px;background:#100C09;color:var(--text);padding:12px;font:14px Inter,system-ui,sans-serif;line-height:1.5;resize:vertical}.axon-agency-message-form textarea:focus{outline:2px solid #FF7A1850;border-color:var(--orange)}
@media(max-width:1050px){.agency-sidebar{width:238px;flex-basis:238px;padding:24px 15px 16px}.agency-content{padding:30px 25px}.agency-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:760px){.axon-agency-app{flex-direction:column;align-items:stretch}.agency-sidebar{flex:0 0 auto}.agency-main{width:100%;min-width:0}.agency-sidebar{position:static;width:auto;height:auto;display:block;padding:calc(15px + env(safe-area-inset-top)) 16px 12px;border-right:0;border-bottom:1px solid var(--line)}.agency-sidebar>.axon-brand-lockup{padding:0 3px}.agency-switcher{display:none}.agency-nav-label{display:none}.agency-nav{display:flex;gap:7px;overflow-x:auto;padding:14px 0 2px;scrollbar-width:none}.agency-nav::-webkit-scrollbar{display:none}.agency-nav button{height:41px;flex:0 0 auto;padding:0 12px;font-size:12px;background:#1A1411;border-color:var(--line)}.agency-nav button>span{font-size:16px;width:auto}.agency-nav button em{display:none}.agency-sidebar-bottom{display:none}.agency-topbar{height:55px;padding:0 17px}.agency-topbar-right{gap:10px}.secure-indicator{font-size:10px}.topbar-initials{width:30px;height:30px;font-size:10px}.agency-content{padding:26px 16px 22px}.agency-heading{align-items:flex-start;flex-direction:column;margin-bottom:21px;gap:15px}.agency-heading h1{font-size:30px}.agency-heading p{font-size:13px}.agency-heading>.axon-primary-button{width:100%}.agency-welcome{padding:22px;min-height:160px}.agency-welcome h2{font-size:25px}.agency-welcome p{font-size:13px;max-width:520px}.welcome-mark{position:absolute;right:-75px;opacity:.26}.agency-metrics{gap:9px;margin:13px 0 25px}.agency-metrics article{padding:14px}.agency-metrics article span{font-size:11px}.agency-metrics article strong{font-size:26px;margin:9px 0 4px}.agency-metrics article small{font-size:10px}.agency-section-heading{align-items:flex-start}.agency-section-heading h2{font-size:18px}.agency-section-heading p{font-size:11px}.agency-section-heading>.axon-text-button{font-size:10px}.axon-panel{padding:16px}.axon-panel-heading{align-items:flex-start;flex-direction:column}.axon-search{width:100%}.agency-footer{font-size:9px;flex-direction:column;gap:6px}.axon-modal{padding:25px 19px}.axon-modal h2{font-size:24px}.axon-modal-actions{flex-direction:column-reverse}.axon-modal-actions button{width:100%}.axon-agency-message-form{flex-direction:column;align-items:stretch}.axon-agency-message-form button{align-self:flex-end}.axon-message-client{width:100%;max-width:none}.agency-message{width:92%}}
@media(max-width:420px){.agency-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.agency-topbar-right .secure-indicator{display:none}.agency-breadcrumb{font-size:11px}.agency-heading h1{font-size:28px}.agency-welcome{padding:19px}.agency-section-heading{flex-direction:column;gap:8px}.agency-record{gap:9px}.record-budget{min-width:0;font-size:11px}.axon-status{font-size:10px}.record-main b{font-size:12px}.record-main small{font-size:10px}}
.axon-messages-panel{min-height:560px}
.axon-messages-panel>.axon-panel-heading{align-items:flex-start;margin-bottom:20px}
.axon-conversation-workspace{display:grid;grid-template-columns:minmax(230px,300px) minmax(0,1fr);gap:16px;min-height:460px}
.axon-conversation-sidebar{min-width:0;border:1px solid var(--line);background:#120E0B;border-radius:13px;padding:13px;display:flex;flex-direction:column}
.axon-conversation-sidebar-head{display:flex;justify-content:space-between;align-items:center;margin:1px 2px 10px}
.axon-conversation-sidebar-head b{font-size:13px}.axon-conversation-sidebar-head span{font-size:10px;color:var(--muted);background:#FFFFFF0B;border-radius:20px;padding:4px 8px}
.axon-conversation-sidebar>.axon-search{width:100%;height:39px;font-size:12px;margin-bottom:10px}
.axon-conversation-list{display:grid;gap:6px;align-content:start;max-height:560px;overflow:auto}
.axon-conversation-item{width:100%;min-width:0;display:flex;align-items:flex-start;gap:10px;text-align:left;padding:11px 9px;background:transparent;border:1px solid transparent;border-radius:10px;color:var(--text);cursor:pointer}
.axon-conversation-item:hover{background:#FFFFFF06}.axon-conversation-item.active{border-color:#FF7A184D;background:#FF7A1812}
.axon-conversation-avatar{width:35px;height:35px;flex:0 0 35px;border-radius:10px;display:grid;place-items:center;background:#3C2819;color:#FFB16F;font-weight:800;font-size:13px}
.axon-conversation-copy{display:block;min-width:0;flex:1}
.axon-conversation-copy b{display:block;font-size:12px;line-height:1.4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.axon-conversation-copy small{display:block;margin-top:4px;color:var(--muted);font-size:10px;line-height:1.45;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}
.axon-conversation-copy em{display:block;margin-top:5px;color:#786D63;font-style:normal;font-size:9px}
.axon-conversation-no-results{padding:18px 8px;color:var(--muted);text-align:center;font-size:11px}
.axon-conversation-thread{display:flex;flex-direction:column;min-width:0;border:1px solid var(--line);border-radius:13px;background:#15100D;padding:15px}
.axon-conversation-thread-head{display:flex;align-items:center;gap:11px;padding:2px 2px 14px;border-bottom:1px solid var(--line)}
.axon-conversation-thread-head>div{display:grid;gap:4px;min-width:0}.axon-conversation-thread-head b{font-size:14px}.axon-conversation-thread-head small{color:var(--muted);font-size:10px;line-height:1.4}
.axon-conversation-guidance{display:grid;gap:4px;padding:11px 13px;margin:12px 0;border:1px solid #16D2A62B;background:#16D2A609;border-radius:10px}
.axon-conversation-guidance b{color:#A9E8D5;font-size:11px}.axon-conversation-guidance span{color:var(--muted);font-size:10px;line-height:1.55}
.axon-agency-message-list{flex:1;min-height:180px;max-height:410px;overflow:auto;padding:7px 2px 16px}
.axon-agency-message-form{display:grid;gap:8px;border-top:1px solid var(--line);padding-top:13px}
.axon-agency-message-form>label{font-size:11px;color:#D7C9BA;font-weight:750}
.axon-agency-message-form textarea{min-height:90px}
.axon-message-composer-footer{display:flex;align-items:center;justify-content:space-between;gap:12px}
.axon-message-composer-footer small{color:var(--muted);font-size:10px;line-height:1.5}
.agency-message small{display:block;font-size:10px;color:var(--muted)}
.agency-message.from-staff small{color:#E5B78D}
@media(max-width:900px){.axon-conversation-workspace{grid-template-columns:1fr}.axon-conversation-list{grid-template-columns:repeat(2,minmax(0,1fr));max-height:220px}.axon-conversation-thread{min-height:420px}}
@media(max-width:760px){.axon-conversation-list{grid-template-columns:1fr;max-height:250px}.axon-conversation-workspace{gap:12px}.axon-conversation-thread{padding:12px}.axon-message-composer-footer{align-items:stretch;flex-direction:column}.axon-message-composer-footer button{align-self:flex-end}.axon-conversation-thread-head small{font-size:9px}}

/* AXON CLIENT ADMIN V2 */
.axon-agency-app .agency-metrics{grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:13px}
.axon-quick-actions{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:0 0 30px}
.axon-quick-actions>button{min-width:0;min-height:126px;padding:17px;border:1px solid var(--line);border-radius:14px;background:linear-gradient(145deg,#211912,#18120E);display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:8px;cursor:pointer;transition:border-color .18s,transform .18s}
.axon-quick-actions>button:hover{border-color:#FF7A1877;transform:translateY(-2px)}
.axon-quick-actions>button>span{width:34px;height:34px;border-radius:10px;background:#FF7A181C;color:#FFB16F;display:grid;place-items:center;font-size:19px}
.axon-quick-actions>button>b{font-size:13px;color:var(--text)}
.axon-quick-actions>button>small{font-size:10px;line-height:1.5;color:var(--muted)}
.axon-panel-heading-v2{align-items:flex-end}
.axon-list-controls{display:flex;align-items:center;justify-content:flex-end;gap:9px;flex-wrap:wrap;min-width:0}
.axon-filter-select{height:43px;max-width:230px;padding:0 12px;border:1px solid var(--line);border-radius:10px;background:#120E0B;color:var(--text);font:inherit;font-size:12px;outline:none}
.axon-filter-select:focus{border-color:var(--orange)}
.axon-campaign-management>.axon-panel-heading{align-items:flex-end}
.axon-campaign-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:4px 0 16px}
.axon-campaign-summary>div{display:grid;gap:5px;padding:13px 15px;border:1px solid var(--line);border-radius:11px;background:#15100D}
.axon-campaign-summary strong{font:800 22px/1 "Bricolage Grotesque",Inter,sans-serif;color:#F7EADB}
.axon-campaign-summary span{font-size:10px;color:var(--muted)}
.axon-campaign-controls{justify-content:stretch;margin-bottom:15px}
.axon-campaign-controls .axon-search{flex:1;min-width:180px}
.axon-campaign-controls .axon-filter-select{flex:0 1 210px;max-width:100%}
.axon-campaign-list{gap:8px}
.axon-campaign-row{display:grid;grid-template-columns:38px minmax(0,1fr) auto minmax(90px,auto) minmax(112px,132px) auto;align-items:center;gap:13px;padding:13px 12px;border:1px solid #FFFFFF0A;border-radius:12px;background:#17110E;min-width:0}
.axon-campaign-row .record-main{min-width:0}
.axon-campaign-row .record-main b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.axon-campaign-row .record-main small{display:block;margin-top:4px}
.axon-campaign-row .record-budget{min-width:85px;text-align:right;font-size:12px}
.axon-campaign-actions{display:flex;justify-content:flex-end;gap:6px;flex-wrap:wrap}
.axon-campaign-actions button{min-height:32px;padding:0 10px;border:1px solid #16D2A644;border-radius:8px;background:#16D2A612;color:#91E8CB;font-size:10px;font-weight:800;cursor:pointer;white-space:nowrap}
.axon-campaign-actions button:hover{background:#16D2A622}
.axon-campaign-actions button.danger,.axon-row-action.danger{border-color:#E77A6444;background:#E77A6412;color:#F2A08F}
.axon-campaign-actions button:disabled{opacity:.45;cursor:wait}
.axon-campaign-footnote{margin:14px 0 0;color:var(--muted);font-size:10px;line-height:1.6}
.axon-client-actions{display:flex;align-items:center;gap:8px}
.axon-client-actions .axon-row-action{padding:5px 7px;border-radius:7px}
.axon-client-actions .axon-row-action.danger{border:1px solid #E77A643D}
@media(max-width:1050px){.axon-quick-actions{grid-template-columns:repeat(2,minmax(0,1fr))}.axon-campaign-row{grid-template-columns:34px minmax(0,1fr) auto minmax(90px,auto) minmax(112px,132px)}.axon-campaign-actions{grid-column:2/-1;justify-content:flex-start}}
@media(max-width:720px){.axon-panel-heading-v2{align-items:stretch;flex-direction:column}.axon-list-controls{width:100%;justify-content:stretch}.axon-list-controls .axon-search,.axon-list-controls .axon-filter-select{width:100%;max-width:none;flex:1 1 100%}.axon-campaign-summary{grid-template-columns:repeat(2,minmax(0,1fr))}.axon-campaign-row{grid-template-columns:32px minmax(0,1fr) auto}.axon-campaign-row .record-budget{grid-column:2;text-align:left}.axon-campaign-row>button{grid-column:2/-1;justify-self:stretch}.axon-campaign-actions{grid-column:2/-1}.axon-quick-actions{grid-template-columns:1fr 1fr}}
@media(max-width:440px){.axon-quick-actions{grid-template-columns:1fr}.axon-quick-actions>button{min-height:96px}.axon-campaign-row{grid-template-columns:30px minmax(0,1fr)}.axon-campaign-row>.axon-status{grid-column:2;justify-self:start}.axon-campaign-row .record-budget{grid-column:2}.axon-campaign-row>button{grid-column:2;justify-self:stretch}.axon-campaign-actions{grid-column:2}.axon-client-actions{flex-wrap:wrap}}

/* Ajuste compacto do cabeçalho e do cartão de workspace */
.agency-switcher{padding:10px 12px;margin:22px 0 22px;min-height:62px}
.agency-avatar{width:34px;height:34px;border-radius:10px;font-size:15px}
.agency-welcome{min-height:132px;padding:22px 26px;border-radius:16px}
.agency-welcome h2{font-size:26px;margin:8px 0 5px}
.agency-welcome p{font-size:12px;line-height:1.5}
.welcome-mark{width:138px;height:100px}
.welcome-mark span{width:62px;height:62px;border-radius:19px;font-size:27px}
.welcome-mark i{width:128px;height:62px}
.welcome-mark i:last-child{width:100px;height:94px}
@media(max-width:760px){
  .agency-welcome{min-height:112px;padding:16px 18px}
  .agency-welcome h2{font-size:22px;margin:6px 0 4px}
  .agency-welcome p{font-size:11px;line-height:1.45;max-width:340px}
  .agency-welcome>div:first-child{max-width:100%}
  .welcome-mark{right:-82px;width:120px;height:88px}
}


/* Página inicial executiva: resumo e navegação para os módulos */
.agency-home-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:16px 0 20px}
.agency-home-metrics>button{min-width:0;text-align:left;padding:16px 18px;border:1px solid var(--line);border-radius:14px;background:linear-gradient(145deg,#1D1712,#17110E);color:var(--text);cursor:pointer}
.agency-home-metrics>button:hover,.agency-home-report:hover{border-color:#FF7A1866;transform:translateY(-1px)}
.agency-home-metrics>button>span{display:block;color:var(--muted);font-size:10px;font-weight:800;letter-spacing:1px}
.agency-home-metrics>button>strong{display:block;font:800 27px/1.2 "Bricolage Grotesque",sans-serif;margin:8px 0 5px}
.agency-home-metrics>button>small{font-size:11px;color:#FFB16F}
.agency-home-metrics>button>small b{margin-left:4px}
.agency-home-grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(260px,.85fr);gap:12px}
.agency-home-attention,.agency-home-report{min-width:0;border:1px solid var(--line);border-radius:15px;background:linear-gradient(145deg,#1B1511,#17110E);padding:19px}
.agency-home-card-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}
.agency-home-card-heading h2,.agency-home-report h2{font:750 19px "Bricolage Grotesque",sans-serif;margin:5px 0 0}
.agency-home-live{font-size:9px;font-weight:800;letter-spacing:1px;color:#67DDBB;background:#16D2A614;border:1px solid #16D2A633;border-radius:20px;padding:5px 8px}
.agency-home-alert-row{width:100%;display:flex;align-items:center;gap:11px;padding:12px 0;text-align:left;border:0;border-top:1px solid var(--line);background:transparent;color:var(--text);cursor:pointer}
.agency-home-alert-icon{width:34px;height:34px;display:grid;place-items:center;flex:0 0 34px;border-radius:10px;background:#FF7A1818;color:#FFB16F;font-size:17px}
.agency-home-alert-row>span:nth-child(2){min-width:0;flex:1}
.agency-home-alert-row b,.agency-home-alert-row small{display:block}
.agency-home-alert-row b{font-size:12px}
.agency-home-alert-row small{margin-top:4px;color:var(--muted);font-size:10px;line-height:1.4}
.agency-home-alert-row>strong{color:#FFB16F}
.agency-home-clear,.agency-home-muted{margin:14px 0 3px;color:var(--muted);font-size:12px;line-height:1.5}
.agency-home-report{display:flex;flex-direction:column;align-items:flex-start;text-align:left;color:var(--text);cursor:pointer;transition:transform .18s,border-color .18s}
.agency-home-report-icon{width:38px;height:38px;display:grid;place-items:center;margin-bottom:15px;border-radius:11px;background:#16D2A615;color:var(--mint);font-size:20px}
.agency-home-report h2{margin:7px 0}
.agency-home-report p{margin:0;color:var(--muted);font-size:12px;line-height:1.6}
.agency-home-report>strong{margin-top:auto;padding-top:18px;color:#FFB16F;font-size:11px}
.agency-home-report>strong b{margin-left:5px}
@media(max-width:760px){
 .agency-home-metrics{gap:8px;margin:12px 0 14px}
 .agency-home-metrics>button{padding:13px 12px;border-radius:12px}
 .agency-home-metrics>button>span{font-size:8px;letter-spacing:.65px}
 .agency-home-metrics>button>strong{font-size:24px;margin:7px 0 4px}
 .agency-home-metrics>button>small{font-size:9px}
 .agency-home-grid{grid-template-columns:1fr;gap:9px}
 .agency-home-attention,.agency-home-report{padding:16px}
 .agency-home-card-heading h2,.agency-home-report h2{font-size:17px}
}
@media(max-width:380px){.agency-home-metrics>button{padding:11px 9px}.agency-home-metrics>button>span{font-size:7px}}


/* Axon Connect — interface de conversas */
.axon-chat-titlebar{display:flex!important;align-items:center!important;flex-direction:row!important;justify-content:space-between;gap:14px}
.axon-messages-panel{padding:18px!important;background:#15110E!important}
.axon-conversation-workspace{display:grid;grid-template-columns:minmax(280px,340px) minmax(0,1fr);gap:0;min-height:600px;border:1px solid #3A2D23;border-radius:15px;overflow:hidden;background:#100D0A}
.axon-conversation-sidebar{border:0!important;border-right:1px solid #3A2D23!important;border-radius:0!important;padding:0!important;background:#17120F!important;min-height:600px}
.axon-conversation-sidebar-head{padding:18px 16px 12px!important;margin:0!important}
.axon-conversation-sidebar-head b{font-size:16px!important}
.axon-conversation-sidebar>.axon-search{width:calc(100% - 28px)!important;margin:0 14px 12px;height:40px!important}
.axon-chat-filter-tabs{display:grid;grid-template-columns:1fr 1fr;gap:5px;margin:0 14px 9px;padding:4px;background:#100C09;border-radius:9px}
.axon-chat-filter-tabs button{height:31px;border:0;border-radius:7px;background:transparent;color:var(--muted);font-size:11px;font-weight:750;cursor:pointer}
.axon-chat-filter-tabs button.active{background:#FF7A1820;color:#FFB16F}
.axon-conversation-list{gap:2px!important;max-height:510px!important;padding:0 7px 10px}
.axon-conversation-item-wrap{display:flex;align-items:center;gap:2px;border:1px solid transparent;border-radius:10px}
.axon-conversation-item-wrap.active{background:#FF7A1812;border-color:#FF7A1833}
.axon-conversation-item-wrap .axon-conversation-item{flex:1;min-width:0;border:0!important;border-radius:9px!important;padding:11px 8px!important;background:transparent!important}
.axon-conversation-avatar{width:42px!important;height:42px!important;flex:0 0 42px!important;border-radius:50%!important;background:#3B2A1E!important;color:#FFC18B!important}
.axon-conversation-copy b{font-size:12px!important}
.axon-conversation-copy small{font-size:10px!important;display:-webkit-box!important;-webkit-line-clamp:1;-webkit-box-orient:vertical;white-space:normal!important;overflow:hidden!important;line-height:1.45}
.axon-conversation-copy em{font-size:9px!important;margin-top:5px!important}
.axon-conversation-archive{width:30px;height:34px;flex:0 0 30px;border:0;border-radius:7px;background:transparent;color:var(--muted);cursor:pointer;font-size:17px}
.axon-conversation-archive:hover{background:#FFFFFF0A;color:#FFB16F}
.axon-conversation-thread{display:flex;flex-direction:column;min-width:0;min-height:600px;background-color:#100D0A;background-image:radial-gradient(#FFFFFF08 .7px,transparent .7px);background-size:17px 17px}
.axon-conversation-thread-head{display:flex;align-items:center;gap:12px;padding:14px 18px;border:0!important;border-bottom:1px solid #3A2D23!important;border-radius:0!important;background:#19130F!important}
.axon-conversation-thread-head>div{min-width:0;flex:1}
.axon-conversation-thread-head b{display:block;font-size:13px}
.axon-conversation-thread-head small{display:block;margin-top:4px;font-size:10px;color:var(--muted)}
.axon-thread-archive{border:1px solid var(--line);background:#FFFFFF06;color:var(--muted);border-radius:8px;padding:7px 10px;font-size:10px;cursor:pointer}
.axon-chat-history{flex:1;min-height:350px;max-height:520px;overflow:auto;padding:22px 20px;display:flex;flex-direction:column;gap:12px}
.agency-message{max-width:min(78%,520px)!important;width:fit-content!important;padding:9px 12px!important;border:1px solid #403126!important;border-radius:12px!important;background:#211A14!important;box-shadow:0 3px 10px #0002}
.agency-message.from-staff{align-self:flex-end!important;background:#3A2516!important;border-color:#70431F!important;border-bottom-right-radius:4px!important}
.agency-message.from-client{align-self:flex-start!important;border-bottom-left-radius:4px!important}
.agency-message p{font-size:13px!important;line-height:1.55!important;margin:0!important;overflow-wrap:anywhere}
.agency-message small{display:block;text-align:right;margin-top:6px;font-size:9px!important;color:#B6A391!important}
.axon-chat-empty-state{margin:auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;padding:30px;text-align:center;color:var(--muted)}
.axon-chat-empty-state>span{width:54px;height:54px;display:grid;place-items:center;border-radius:50%;background:#FF7A1815;color:#FFB16F;font-size:24px}
.axon-chat-empty-state b{font-size:14px;color:var(--text)}
.axon-chat-empty-state small{font-size:11px;line-height:1.5;max-width:260px}
.axon-agency-message-form{display:flex!important;align-items:flex-end!important;gap:10px!important;padding:13px 14px!important;border-top:1px solid #3A2D23!important;background:#19130F!important}
.axon-agency-message-form textarea{min-height:44px;max-height:130px;resize:vertical;border-radius:11px!important;background:#100C09!important;font-size:12px!important}
.axon-agency-message-form .axon-primary-button{min-height:43px;flex:0 0 auto}
@media(max-width:760px){
 .axon-chat-titlebar{align-items:flex-start!important;flex-direction:column!important}
 .axon-chat-titlebar>.axon-secondary-button{width:100%}
 .axon-messages-panel{padding:12px!important}
 .axon-conversation-workspace{grid-template-columns:1fr;min-height:0}
 .axon-conversation-sidebar{min-height:0;border-right:0!important;border-bottom:1px solid #3A2D23!important}
 .axon-conversation-list{max-height:220px!important}
 .axon-conversation-thread{min-height:480px}
 .axon-chat-history{min-height:280px;max-height:420px;padding:16px 12px}
 .agency-message{max-width:88%!important}
 .axon-conversation-thread-head{padding:12px}
 .axon-agency-message-form{padding:10px!important}
 .axon-agency-message-form .axon-primary-button{padding:0 12px}
}

`;
