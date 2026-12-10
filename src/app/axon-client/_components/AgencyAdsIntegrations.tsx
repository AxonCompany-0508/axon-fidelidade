"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { criarCliente } from "@/lib/supabase/client";
import "./agency-ads-integrations.css";

type Client = { id: string; name: string; company_name: string | null; email: string | null; phone: string | null; status: string; created_at: string };
type Platform = "meta_ads" | "google_ads";
type Connection = { id: string; platform: Platform; connection_label: string; status: string; last_verified_at?: string | null };
type ExternalAccount = { id: string; name: string; currency: string; status: string; manager_customer_id?: string | null };
type LinkedAccount = {
  id: string; client_id: string; platform: Platform; external_account_id: string;
  external_account_name: string; status: string; last_synced_at: string | null; last_sync_error_code: string | null;
};

const clientLabel = (client?: Client) => client?.company_name || client?.name || "Empresa";
const platformLabel = (platform: Platform) => platform === "meta_ads" ? "Meta Ads" : "Google Ads";

export default function AgencyAdsIntegrations({ agencyId, clients, onOpenClients, onClientCreated, onDataSynced }: { agencyId: string; clients: Client[]; onOpenClients: () => void; onClientCreated: (client: Client) => void; onDataSynced: () => void | Promise<void> }) {
  const supabase = useMemo(() => criarCliente(), []);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [accounts, setAccounts] = useState<LinkedAccount[]>([]);
  const [syncDays, setSyncDays] = useState("30");
  const [metaConfigured, setMetaConfigured] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [metaFormOpen, setMetaFormOpen] = useState(false);
  const [googleFormOpen, setGoogleFormOpen] = useState(false);
  const [metaId, setMetaId] = useState("");
  const [metaSecret, setMetaSecret] = useState("");
  const [googleId, setGoogleId] = useState("");
  const [googleSecret, setGoogleSecret] = useState("");
  const [connectionId, setConnectionId] = useState("");
  const [externalAccounts, setExternalAccounts] = useState<ExternalAccount[]>([]);
  const [workflowOpen, setWorkflowOpen] = useState(false);
  const [quickClientForm, setQuickClientForm] = useState({ company: "", contact: "", email: "", phone: "" });
  const [quickClientOpen, setQuickClientOpen] = useState(false);
  const [creatingClient, setCreatingClient] = useState(false);
  const realClients = useMemo(() => clients.filter((client) => !/teste/i.test((client.company_name || "") + " " + (client.name || ""))), [clients]);
  useEffect(() => { if (realClients.length === 0) setQuickClientOpen(true); }, [realClients.length]);
  const [clientByAccount, setClientByAccount] = useState<Record<string, string>>({});
  const [discoveryStatus, setDiscoveryStatus] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const [discoveryMessage, setDiscoveryMessage] = useState("");
  const autoDiscoveryRef = useRef("");
  const discoveryInFlightRef = useRef(false);
  const autoSyncAttemptedRef = useRef<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [syncingId, setSyncingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const metaConnection = connections.find((item) => item.platform === "meta_ads" && item.status === "active");
  const googleConnection = connections.find((item) => item.platform === "google_ads" && item.status === "active");

  const callAds = useCallback(async (action: string, extra: Record<string, unknown> = {}) => {
    const { data, error: invokeError } = await supabase.functions.invoke("axon-client-ads", {
      body: { action, agency_id: agencyId, ...extra }
    });
    if (invokeError) {
      const context = (invokeError as { context?: Response }).context;
      const responseBody = context
        ? await context.clone().json().catch(() => null) as { error?: unknown } | null
        : null;
      const providerMessage = typeof responseBody?.error === "string" ? responseBody.error : "";
      throw new Error(providerMessage || invokeError.message || "Falha ao comunicar com o serviço de integrações.");
    }
    if (!data?.ok) throw new Error(data?.error || "Não foi possível concluir a operação.");
    return data as Record<string, any>;
  }, [agencyId, supabase]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [connectionResult, accountResult, metaResult, googleResult] = await Promise.all([
        callAds("list_connections"),
        callAds("list_linked_accounts"),
        callAds("app_status", { platform: "meta_ads" }),
        callAds("app_status", { platform: "google_ads" })
      ]);
      const nextConnections = (connectionResult.connections || []) as Connection[];
      setConnections(nextConnections);
      setAccounts((accountResult.accounts || []) as LinkedAccount[]);
      setMetaConfigured(metaResult.configured === true);
      setGoogleConfigured(googleResult.configured === true);
      setConnectionId((current) => current && nextConnections.some((item) => item.id === current && item.status === "active" && item.platform === "meta_ads")
        ? current
        : nextConnections.find((item) => item.platform === "meta_ads" && item.status === "active")?.id || "");
      setMetaFormOpen(metaResult.configured !== true);
      setGoogleFormOpen(googleResult.configured !== true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar as integrações.");
    } finally {
      setLoading(false);
    }
  }, [callAds]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const callbackResult = params.get("ads_connection");
    if (callbackResult === "success") {
      setNotice("Autorização concluída. Descubra as contas de anúncios e vincule cada uma à empresa correta.");
      window.history.replaceState({}, "", window.location.pathname);
    } else if (callbackResult === "error") {
      setError("A autorização não foi concluída. Confira as permissões do aplicativo e tente novamente.");
      window.history.replaceState({}, "", window.location.pathname);
    }
    void loadData();
  }, [loadData]);

  async function saveCredentials(event: FormEvent<HTMLFormElement>, platform: Platform) {
    event.preventDefault();
    const clientIdValue = platform === "meta_ads" ? metaId.trim() : googleId.trim();
    const clientSecretValue = platform === "meta_ads" ? metaSecret.trim() : googleSecret.trim();
    if (!clientIdValue || !clientSecretValue) {
      setError("Preencha o Client ID e o Client Secret.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await callAds("configure_app_credentials", {
        platform,
        client_id: clientIdValue,
        client_secret: clientSecretValue
      });
      if (platform === "meta_ads") {
        setMetaId("");
        setMetaSecret("");
        setMetaConfigured(true);
        setMetaFormOpen(false);
      } else {
        setGoogleId("");
        setGoogleSecret("");
        setGoogleConfigured(true);
        setGoogleFormOpen(false);
      }
      setNotice("Credenciais armazenadas no Supabase Vault. O segredo não será exibido novamente.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível salvar as credenciais.");
    } finally {
      setBusy(false);
    }
  }

  async function connect(platform: Platform) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await callAds("start_oauth", { platform });
      if (typeof result.auth_url !== "string") throw new Error("O provedor não retornou a URL de autorização.");
      window.location.assign(result.auth_url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível iniciar a autorização.");
      setBusy(false);
    }
  }

  const discoverAccounts = useCallback(async () => {
    if (discoveryInFlightRef.current) return;
    const activeConnectionId = connectionId || connections.find((item) => item.platform === "meta_ads" && item.status === "active")?.id || "";
    if (!activeConnectionId) {
      setDiscoveryStatus("error");
      setDiscoveryMessage("Nenhuma conexão Meta ativa foi encontrada. Conecte a conta central antes de buscar as contas.");
      return;
    }
    if (!connectionId) setConnectionId(activeConnectionId);

    discoveryInFlightRef.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    setDiscoveryStatus("loading");
    setDiscoveryMessage("Solicitação enviada à Meta. Consultando as contas de anúncios…");
    setExternalAccounts([]);

    let timeoutId: number | undefined;
    try {
      const result = await Promise.race([
        callAds("discover_accounts", { connection_id: activeConnectionId }),
        new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(
            () => reject(new Error("A Meta não concluiu a consulta em 15 segundos. A conexão do Axon continua ativa; tente novamente e verifique o acesso do perfil às contas de anúncios.")),
            15000
          );
        })
      ]);

      if (!Array.isArray(result.accounts)) {
        throw new Error("A Meta respondeu, mas o Axon não recebeu a lista de contas em um formato válido. A conexão foi preservada.");
      }

      const found = result.accounts as ExternalAccount[];
      setExternalAccounts(found);
      setClientByAccount((current) => Object.fromEntries(found.map((account) => [account.id, current[account.id] || ""])));
      setDiscoveryStatus("loaded");
      setDiscoveryMessage(found.length
        ? "Consulta concluída: " + found.length.toLocaleString("pt-BR") + " conta(s) de anúncios recebida(s) da Meta. Escolha o cliente em cada cartão e clique em Vincular ao cliente."
        : "A Meta respondeu à consulta, mas não retornou nenhuma conta de anúncios para este perfil. Isso não é falha de conexão do Axon: confirme no Meta Business Manager se este perfil tem acesso às contas e se a permissão ads_read está concedida.");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Não foi possível concluir a busca das contas.";
      setDiscoveryStatus("error");
      setDiscoveryMessage(message);
      setError(message);
    } finally {
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
      discoveryInFlightRef.current = false;
      setBusy(false);
    }
  }, [callAds, connectionId, connections]);

  useEffect(() => {
    if (discoveryStatus !== "loaded" || externalAccounts.length === 0) return;
    const timer = window.setTimeout(() => {
      document.getElementById("ads-discovered-accounts")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [discoveryStatus, externalAccounts.length]);

  async function createClientForAccountLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreatingClient(true);
    setError("");
    setNotice("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("Sua sessão expirou. Entre novamente.");

      const { data: created, error: insertError } = await supabase
        .from("axon_client_clients")
        .insert({
          agency_id: agencyId,
          name: quickClientForm.contact.trim() || quickClientForm.company.trim(),
          company_name: quickClientForm.company.trim(),
          email: quickClientForm.email.trim() ? quickClientForm.email.trim().toLowerCase() : null,
          phone: quickClientForm.phone.trim() || null,
          status: "active",
          created_by: authData.user.id
        })
        .select("id,name,company_name,email,phone,status,created_at")
        .single();

      if (insertError) throw insertError;
      const client = created as Client;
      onClientCreated(client);
      setQuickClientForm({ company: "", contact: "", email: "", phone: "" });
      setQuickClientOpen(false);
      setNotice(clientLabel(client) + " foi cadastrada. Agora selecione essa empresa no cartão da conta correspondente e clique em Adicionar conta à empresa.");
    } catch (cause) {
      const info = cause as { message?: string; details?: string; hint?: string; code?: string };
      setError([info.message || "Não foi possível cadastrar a empresa.", info.details, info.hint, info.code ? "Código: " + info.code : null].filter(Boolean).join(" | "));
    } finally {
      setCreatingClient(false);
    }
  }

  async function linkAccount(external: ExternalAccount) {
    const connection = connections.find((item) => item.id === connectionId) || metaConnection;
    const selectedClientId = clientByAccount[external.id] || "";
    if (!connection || !selectedClientId) {
      setError("Escolha o cliente Axon correspondente a esta conta antes de vinculá-la.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await callAds("link_account", {
        platform: connection.platform,
        connection_id: connection.id,
        client_id: selectedClientId,
        external_account_id: external.id,
        external_account_name: external.name
      });
      setNotice(external.name + " foi vinculada a " + clientLabel(clients.find((item) => item.id === selectedClientId)) + ".");
      setExternalAccounts((current) => current.filter((item) => item.id !== external.id));
      setClientByAccount((current) => {
        const next = { ...current };
        delete next[external.id];
        return next;
      });
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível vincular a conta.");
    } finally {
      setBusy(false);
    }
  }

  const syncAccount = useCallback(async (account: LinkedAccount, periodDaysOverride?: number) => {
    const periodDays = periodDaysOverride ?? Number(syncDays);
    setBusy(true);
    setSyncingId(account.id);
    setError("");
    setNotice("");
    try {
      const result = await callAds("sync_account", { account_id: account.id, period_days: periodDays });
      const campaigns = Number(result.result?.campaigns_seen || 0);
      const rows = Number(result.result?.rows_upserted || 0);
      await loadData();
      await onDataSynced();
      setNotice(
        campaigns.toLocaleString("pt-BR") + " campanha(s) conferidas em " + account.external_account_name +
        " e " + rows.toLocaleString("pt-BR") + " registro(s) diário(s) recebido(s) nos últimos " +
        periodDays.toLocaleString("pt-BR") + " dias. Campanhas sem veiculação no intervalo continuam listadas, mas não recebem métricas fictícias."
      );
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Não foi possível sincronizar a conta.";
      await loadData();
      setError(message);
    } finally {
      setSyncingId("");
      setBusy(false);
    }
  }, [callAds, loadData, onDataSynced, syncDays]);

  useEffect(() => {
    if (loading || busy || syncingId) return;
    const now = Date.now();
    const staleAccount = accounts.find((account) => {
      if (account.status === "revoked") return false;
      if (autoSyncAttemptedRef.current.has(account.id)) return false;
      if (!account.last_synced_at) return true;
      const lastSyncAt = Date.parse(account.last_synced_at);
      return !Number.isFinite(lastSyncAt) || now - lastSyncAt >= 12 * 60 * 60 * 1000;
    });
    if (!staleAccount) return;
    autoSyncAttemptedRef.current.add(staleAccount.id);
    const firstImport = !staleAccount.last_synced_at;
    const days = firstImport ? 90 : Number(syncDays);
    setNotice(firstImport
      ? "Conta vinculada sem histórico. Iniciando a importação inicial dos últimos 90 dias…"
      : "Atualização automática: conferindo novas campanhas e resultados dos últimos " + days + " dias…");
    void syncAccount(staleAccount, days);
  }, [accounts, loading, busy, syncingId, syncAccount, syncDays]);

  async function syncAll() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await callAds("sync_all", { period_days: Number(syncDays) });
      const results = Array.isArray(result.results) ? result.results as Array<Record<string, any>> : [];
      const successful = results.filter((item) => item.ok === true);
      const failed = results.filter((item) => item.ok !== true);
      const campaigns = successful.reduce((sum, item) => sum + Number(item.campaigns_seen || 0), 0);
      const rows = successful.reduce((sum, item) => sum + Number(item.rows_upserted || 0), 0);
      await loadData();
      await onDataSynced();
      setNotice("Atualização dos últimos " + syncDays + " dias concluída: " + campaigns.toLocaleString("pt-BR") +
        " campanha(s) conferidas e " + rows.toLocaleString("pt-BR") +
        " registro(s) diário(s) recebido(s) em " + successful.length.toLocaleString("pt-BR") + " conta(s).");
      if (failed.length) {
        setError(failed.length.toLocaleString("pt-BR") + " conta(s) não foram sincronizadas: " +
          failed.map((item) => String(item.error || "falha sem detalhe")).join(" · "));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível sincronizar as contas.");
    } finally {
      setBusy(false);
    }
  }

  function openAccountWorkflow() {
    setWorkflowOpen(true);
    setError("");
    if (realClients.length === 0) setQuickClientOpen(true);
    if (metaConnection) {
      if (discoveryStatus !== "loaded" || externalAccounts.length === 0) {
        autoDiscoveryRef.current = "";
        void discoverAccounts();
      }
      return;
    }
    if (metaConfigured) {
      void connect("meta_ads");
      return;
    }
    setMetaFormOpen(true);
    setError("A integração Meta ainda precisa das credenciais do aplicativo. Feche este painel e conclua a configuração do Meta Ads abaixo.");
  }

  return (
    <section className="axon-ads-integration">
      <style jsx global>{`
        .ads-sync-toolbar{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap}
        .ads-sync-automation-note{display:flex;align-items:center;gap:10px;padding:12px 14px;margin:14px 0;border:1px solid #3C493A;border-radius:11px;background:#17211B}
        .ads-sync-automation-indicator{width:8px;height:8px;border-radius:50%;background:#51D4A6;box-shadow:0 0 0 4px #51D4A61C;flex:0 0 8px}
        .ads-sync-automation-note div{display:grid;gap:3px}
        .ads-sync-automation-note b{font-size:11px;color:#BCE8D0}
        .ads-sync-automation-note small{font-size:10px;color:#A79A8E;line-height:1.5}

        .ads-sync-period-control{display:grid;gap:5px;color:#DCC9B7;font-size:10px;font-weight:800}
        .ads-sync-period-control select{min-height:38px;min-width:118px;border:1px solid #584331;border-radius:9px;padding:0 10px;background:#120E0B;color:#FFF6ED;font-size:12px}
        .ads-add-workflow-overlay{position:fixed;inset:0;z-index:100000;background:rgba(7,5,4,.82);backdrop-filter:blur(9px);display:flex;align-items:center;justify-content:center;padding:18px}
        .ads-add-workflow-dialog{width:min(1040px,100%);max-height:min(92vh,920px);overflow:auto;background:#17110E;border:1px solid #60452F;border-radius:18px;box-shadow:0 28px 90px rgba(0,0,0,.6);padding:22px;color:#FBF6EF}
        .ads-add-workflow-header{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:18px}
        .ads-add-workflow-header h2{margin:5px 0 7px;font-size:22px;line-height:1.15;font-weight:850;color:#FFF8F0}
        .ads-add-workflow-header p{margin:0;max-width:700px;color:#BBAA9A;font-size:12px;line-height:1.6}
        .ads-add-workflow-close{flex:0 0 auto;border:1px solid #654B36;background:#261B13;color:#F8E7D8;border-radius:9px;padding:9px 12px;font-size:11px;font-weight:800;cursor:pointer}
        .ads-add-workflow-connection{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:12px;padding:15px;border:1px solid #493728;border-radius:12px;background:#20170F;margin-bottom:14px}
        .ads-add-workflow-connection label{display:grid;gap:6px;color:#DCC9B7;font-size:11px;font-weight:800}
        .ads-add-workflow-connection select{width:100%;min-height:40px;border:1px solid #584331;border-radius:9px;padding:0 11px;background:#120E0B;color:#FFF6ED;font-size:12px}
        .ads-add-workflow-client{padding:15px;border:1px solid #62472F;border-radius:12px;background:#24180F;margin-bottom:14px}
        .ads-add-workflow-client-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px}
        .ads-add-workflow-client-head strong{display:block;color:#FFF0E2;font-size:13px}
        .ads-add-workflow-client-head p{margin:4px 0 0;color:#C6B29F;font-size:10px;line-height:1.5}
        .ads-add-workflow-dialog .ads-available-accounts{margin-top:12px}
        .ads-add-workflow-empty{padding:18px;border:1px dashed #604B38;border-radius:11px;color:#C6B29F;font-size:12px;line-height:1.6;text-align:center}
        @media(max-width:650px){.ads-add-workflow-overlay{padding:8px;align-items:flex-start}.ads-add-workflow-dialog{max-height:96vh;padding:14px;border-radius:13px}.ads-add-workflow-header h2{font-size:19px}.ads-add-workflow-connection{grid-template-columns:1fr}.ads-add-workflow-connection .ads-primary-button{width:100%}.ads-add-workflow-client-head{align-items:flex-start;flex-direction:column}}
      `}</style>
      {workflowOpen && (
        <div className="ads-add-workflow-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setWorkflowOpen(false); }}>
          <section className="ads-add-workflow-dialog" role="dialog" aria-modal="true" aria-labelledby="ads-add-workflow-title">
            <header className="ads-add-workflow-header">
              <div>
                <span className="ads-eyebrow">AXON DATA CONNECT · NOVA CONTA</span>
                <h2 id="ads-add-workflow-title">Adicionar contas de anúncios</h2>
                <p>Consulte a Meta, cadastre ou selecione a empresa responsável e salve cada conta no cliente correspondente.</p>
              </div>
              <button type="button" className="ads-add-workflow-close" onClick={() => setWorkflowOpen(false)}>Fechar ×</button>
            </header>
            {error && <div className="ads-feedback error" role="alert">{error}<button type="button" onClick={() => setError("")}>Fechar</button></div>}
            {notice && <div className="ads-feedback success" role="status">{notice}<button type="button" onClick={() => setNotice("")}>Fechar</button></div>}

            <div className="ads-add-workflow-connection">
              <label>Conta central Meta autorizada
                <select
                  disabled={!metaConnection || busy}
                  value={connectionId || metaConnection?.id || ""}
                  onChange={(event) => {
                    setConnectionId(event.target.value);
                    setExternalAccounts([]);
                    setClientByAccount({});
                    setDiscoveryStatus("idle");
                    setDiscoveryMessage("");
                  }}
                >
                  <option value="">Selecione a conta central Meta</option>
                  {connections.filter((item) => item.platform === "meta_ads" && item.status === "active").map((item) => (
                    <option key={item.id} value={item.id}>{item.connection_label}</option>
                  ))}
                </select>
              </label>
              <button type="button" className="ads-primary-button" disabled={busy || !metaConnection} onClick={() => { autoDiscoveryRef.current = ""; void discoverAccounts(); }}>
                {discoveryStatus === "loading" ? "Consultando Meta…" : "Buscar / atualizar contas"}
              </button>
            </div>

            {discoveryStatus !== "idle" && (
              <div className={"ads-discovery-status " + discoveryStatus} role="status" aria-live="polite">
                {discoveryStatus === "loading" && <span className="ads-discovery-spinner" aria-hidden="true" />}
                <span>{discoveryMessage}</span>
              </div>
            )}

            <div className="ads-add-workflow-client">
              <div className="ads-add-workflow-client-head">
                <div>
                  <strong>{realClients.length === 0 ? "Cadastre a empresa que receberá a conta" : "Empresa responsável pela conta"}</strong>
                  <p>{realClients.length === 0 ? "Sua carteira ainda não tem empresas reais. Preencha apenas o nome para liberar a associação." : "Escolha uma empresa já cadastrada em cada conta ou adicione uma nova."}</p>
                </div>
                <button type="button" className="ads-quick-client-toggle" onClick={() => setQuickClientOpen((open) => !open)}>
                  {quickClientOpen ? "Fechar cadastro" : "＋ Cadastrar empresa"}
                </button>
              </div>
              {quickClientOpen && (
                <form className="ads-quick-client-form" onSubmit={(event) => void createClientForAccountLink(event)}>
                  <label>Nome da empresa<input required maxLength={160} value={quickClientForm.company} onChange={(event) => setQuickClientForm((current) => ({ ...current, company: event.target.value }))} placeholder="Ex.: Nine Ball ou Barra Piscinas" /></label>
                  <label>Contato principal <span>(opcional)</span><input maxLength={120} value={quickClientForm.contact} onChange={(event) => setQuickClientForm((current) => ({ ...current, contact: event.target.value }))} placeholder="Nome do responsável" /></label>
                  <label>E-mail de contato <span>(opcional)</span><input type="email" value={quickClientForm.email} onChange={(event) => setQuickClientForm((current) => ({ ...current, email: event.target.value }))} placeholder="contato@empresa.com.br" /></label>
                  <label>Telefone <span>(opcional)</span><input value={quickClientForm.phone} onChange={(event) => setQuickClientForm((current) => ({ ...current, phone: event.target.value }))} placeholder="(00) 00000-0000" /></label>
                  <div className="ads-quick-client-form-footer">
                    <span>O cadastro será salvo na carteira da agência. Nenhum convite será enviado.</span>
                    <button type="submit" className="ads-primary-button" disabled={creatingClient}>{creatingClient ? "Cadastrando…" : "Salvar empresa"}</button>
                  </div>
                </form>
              )}
            </div>

            {externalAccounts.length > 0 ? (
              <div className="ads-available-accounts" id="ads-workflow-discovered-accounts">
                <div className="ads-available-heading">
                  <div>
                    <span className="ads-eyebrow">CONTAS RECEBIDAS DA META</span>
                    <h4>Escolha a conta e associe à empresa</h4>
                    <p>Selecione a empresa correspondente e confirme a adição em cada cartão.</p>
                  </div>
                  <span className="ads-count-pill">{externalAccounts.length} {externalAccounts.length === 1 ? "conta" : "contas"}</span>
                </div>
                <div className="ads-available-list">
                  {externalAccounts.map((external) => {
                    const linked = accounts.find((item) => item.platform === "meta_ads" && item.external_account_id === external.id);
                    const linkedClient = linked ? clients.find((client) => client.id === linked.client_id) : undefined;
                    return (
                      <article className="ads-available-account" key={external.id}>
                        <div className="ads-available-account-info">
                          <span className="ads-provider-logo meta">M</span>
                          <div><b>{external.name}</b><small>ID {external.id} · {external.currency || "Moeda não informada"}</small></div>
                        </div>
                        {linked ? (
                          <div className="ads-account-linked"><span className="ads-state-pill ready">Já adicionada</span><small>Empresa: {clientLabel(linkedClient)}</small></div>
                        ) : (
                          <div className="ads-account-link-controls">
                            <label>Empresa correspondente
                              <select
                                value={clientByAccount[external.id] || ""}
                                disabled={busy || creatingClient || realClients.length === 0}
                                onChange={(event) => setClientByAccount((current) => ({ ...current, [external.id]: event.target.value }))}
                              >
                                <option value="">{realClients.length === 0 ? "Cadastre uma empresa acima" : "Selecione a empresa"}</option>
                                {realClients.map((client) => <option key={client.id} value={client.id}>{clientLabel(client)} · {client.name}</option>)}
                              </select>
                            </label>
                            <button type="button" className="ads-primary-button" disabled={busy || creatingClient} onClick={() => {
                              if (realClients.length === 0) {
                                setQuickClientOpen(true);
                                setError("Cadastre a empresa responsável no formulário acima antes de adicionar esta conta.");
                                return;
                              }
                              if (!clientByAccount[external.id]) {
                                setError("Selecione a empresa correspondente antes de adicionar esta conta.");
                                return;
                              }
                              void linkAccount(external);
                            }}>{busy ? "Adicionando…" : "Adicionar conta à empresa"}</button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>
            ) : discoveryStatus === "loaded" ? (
              <div className="ads-add-workflow-empty">A consulta terminou, mas nenhuma conta Meta foi retornada. Confira o acesso do perfil às contas no Gerenciador de Anúncios.</div>
            ) : discoveryStatus === "loading" ? (
              <div className="ads-add-workflow-empty">Buscando as contas da Meta. O formulário da empresa já está disponível acima.</div>
            ) : (
              <div className="ads-add-workflow-empty">Clique em “Buscar / atualizar contas” para carregar as contas disponíveis na Meta.</div>
            )}
          </section>
        </div>
      )}
      <header className="ads-page-intro">
        <div>
          <span className="ads-eyebrow">AXON DATA CONNECT</span>
          <h2>Integrações de anúncios</h2>
          <p>Conecte a conta central da Axon, descubra as contas de anúncios disponíveis e associe cada uma ao cliente correto.</p>
        </div>
      <div className="ads-sync-automation-note">
        <span className="ads-sync-automation-indicator" />
        <div><b>Sincronização automática ativa</b><small>Meta Ads e Google Ads são atualizados em segundo plano a cada 6 horas. Use a atualização manual para antecipar uma consulta.</small></div>
      </div>

        <div className="ads-page-actions">
          <button
            type="button"
            className="ads-main-discovery-button"
            disabled={loading || busy}
            onClick={openAccountWorkflow}
          >
            {busy ? "Processando…" : "＋ Adicionar contas de anúncios"}
          </button>
          <button type="button" className="ads-refresh-button" disabled={loading || busy} onClick={() => void loadData()}>Atualizar dados</button>
        </div>
      </header>

      {notice && <div className="ads-feedback success" role="status">{notice}<button type="button" onClick={() => setNotice("")}>Fechar</button></div>}
      {error && <div className="ads-feedback error" role="alert">{error}<button type="button" onClick={() => setError("")}>Fechar</button></div>}
      {discoveryStatus !== "idle" && (
        <div className={"ads-discovery-status ads-page-discovery-status " + discoveryStatus} role="status" aria-live="polite">
          {discoveryStatus === "loading" && <span className="ads-discovery-spinner" aria-hidden="true" />}
          <span>{discoveryMessage}</span>
          {discoveryStatus === "loaded" && externalAccounts.length > 0 && (
            <button
              type="button"
              className="ads-discovery-accounts-link"
              onClick={() => document.getElementById("ads-discovered-accounts")?.scrollIntoView({ behavior: "smooth", block: "start" })}
            >
              Ver {externalAccounts.length} contas e vincular ↓
            </button>
          )}
        </div>
      )}
      {externalAccounts.length > 0 && !workflowOpen && (
        <section className="ads-panel ads-discovered-accounts-panel" id="ads-discovered-accounts">
          <div className="ads-panel-heading">
            <div>
              <span className="ads-eyebrow">ETAPA 3 · VÍNCULO COM CLIENTES</span>
              <h3>Vincule as contas de anúncios</h3>
              <p>As {externalAccounts.length} contas recebidas da Meta estão listadas abaixo. Em cada cartão, selecione a empresa correspondente e clique em “Vincular ao cliente”.</p>
            </div>
          </div>
          <div className="ads-quick-client-area">
            <div className="ads-quick-client-heading">
              <div>
                <strong>{realClients.length === 0 ? "Cadastre o primeiro cliente real para liberar os vínculos" : "Empresas disponíveis para vincular"}</strong>
                <span>{realClients.length === 0 ? "Sua carteira tem apenas registros de teste. Cadastre a empresa real aqui, sem sair desta tela." : realClients.length + " cliente(s) real(is) disponível(is) para associação."}</span>
              </div>
              <div className="ads-quick-client-actions">
                <button type="button" className="ads-quick-client-toggle" onClick={() => setQuickClientOpen((open) => !open)}>
                  {quickClientOpen ? "Fechar cadastro" : "＋ Cadastrar empresa"}
                </button>
                <button type="button" className="ads-quick-client-secondary" onClick={onOpenClients}>Abrir carteira completa</button>
              </div>
            </div>
            {quickClientOpen && (
              <form className="ads-quick-client-form" onSubmit={(event) => void createClientForAccountLink(event)}>
                <label>Nome da empresa<input required maxLength={160} value={quickClientForm.company} onChange={(event) => setQuickClientForm((current) => ({ ...current, company: event.target.value }))} placeholder="Ex.: Nine Ball" /></label>
                <label>Contato principal <span>(opcional)</span><input maxLength={120} value={quickClientForm.contact} onChange={(event) => setQuickClientForm((current) => ({ ...current, contact: event.target.value }))} placeholder="Nome do responsável" /></label>
                <label>E-mail de contato <span>(opcional)</span><input type="email" value={quickClientForm.email} onChange={(event) => setQuickClientForm((current) => ({ ...current, email: event.target.value }))} placeholder="contato@empresa.com.br" /></label>
                <label>Telefone <span>(opcional)</span><input value={quickClientForm.phone} onChange={(event) => setQuickClientForm((current) => ({ ...current, phone: event.target.value }))} placeholder="(00) 00000-0000" /></label>
                <div className="ads-quick-client-form-footer">
                  <span>O cadastro será salvo na carteira da agência. Nenhum convite será enviado agora.</span>
                  <button type="submit" className="ads-primary-button" disabled={creatingClient}>{creatingClient ? "Salvando empresa…" : "Cadastrar empresa e liberar seleção"}</button>
                </div>
              </form>
            )}
          </div>
                                  <div className="ads-available-accounts">
                          <div className="ads-available-heading">
                            <div>
                              <span className="ads-eyebrow">CONTAS LOCALIZADAS</span>
                              <h4>Contas de anúncios encontradas</h4>
                              <p>Associe cada conta ao cliente que ela representa. Você pode vincular várias contas, uma por vez.</p>
                            </div>
                            <span className="ads-count-pill">{externalAccounts.length} {externalAccounts.length === 1 ? "conta" : "contas"}</span>
                          </div>
                          <div className="ads-available-list">
                            {externalAccounts.map((external) => {
                              const linked = accounts.find((item) =>
                                item.platform === (connections.find((connection) => connection.id === connectionId)?.platform || "meta_ads") &&
                                item.external_account_id === external.id
                              );
                              const linkedClient = linked ? clients.find((client) => client.id === linked.client_id) : undefined;
                              return (
                                <article className="ads-available-account" key={external.id}>
                                  <div className="ads-available-account-info">
                                    <span className="ads-provider-logo meta">M</span>
                                    <div>
                                      <b>{external.name}</b>
                                      <small>ID {external.id} · {external.currency || "Moeda não informada"}</small>
                                    </div>
                                  </div>
                                  {linked ? (
                                    <div className="ads-account-linked">
                                      <span className="ads-state-pill ready">Já vinculada</span>
                                      <small>Cliente: {clientLabel(linkedClient)}</small>
                                    </div>
                                  ) : (
                                    <div className="ads-account-link-controls">
                                      <label>Cliente correspondente
                                        <select
                                          value={clientByAccount[external.id] || ""}
                                          disabled={busy || creatingClient || realClients.length === 0}
                                          onChange={(event) => setClientByAccount((current) => ({ ...current, [external.id]: event.target.value }))}
                                        >
                                          <option value="">{realClients.length === 0 ? "Cadastre um cliente real na carteira primeiro" : "Selecione o cliente correspondente"}</option>
                                          {realClients.map((client) => <option key={client.id} value={client.id}>{clientLabel(client)} · {client.name}{client.email ? " · " + client.email : ""}</option>)}
                                        </select>
                                      </label>
                                      <button
                                        type="button"
                                        className="ads-primary-button"
                                        disabled={busy || creatingClient}
                                        onClick={() => {
                                          if (realClients.length === 0) {
                                            setQuickClientOpen(true);
                                            setError("Antes de adicionar esta conta, cadastre a empresa real que será responsável por ela. O cadastro é rápido e não exige e-mail.");
                                            return;
                                          }
                                          if (!clientByAccount[external.id]) {
                                            setError("Selecione a empresa correspondente no campo acima antes de adicionar esta conta.");
                                            return;
                                          }
                                          void linkAccount(external);
                                        }}
                                      >
                                        {busy ? "Adicionando…" : "Adicionar conta à empresa"}
                                      </button>
                                    </div>
                                  )}
                                </article>
                              );
                            })}
                          </div>
                        </div>
        </section>
      )}

      <section className="ads-panel ads-link-accounts-panel">
          <div className="ads-panel-heading"><div><span className="ads-eyebrow">ETAPA 2 · CONTAS DE ANÚNCIOS</span><h3>Contas de anúncios da Axon</h3><p>{metaConnection ? "A conta central está autorizada. Busque agora as contas disponíveis no Gerenciador de Anúncios e associe cada uma ao cliente correspondente." : "Conecte a conta central da Axon para localizar as contas de anúncios e associá-las aos clientes."} O vínculo libera a sincronização de campanhas e métricas.</p></div></div>
          <div className="ads-link-workflow">
            <label>Conexão Meta autorizada<select disabled={!metaConnection || busy} value={connectionId} onChange={(event) => { setConnectionId(event.target.value); setExternalAccounts([]); setClientByAccount({}); setDiscoveryStatus("idle"); setDiscoveryMessage(""); autoDiscoveryRef.current = ""; }}><option value="">Selecione a conta central Meta</option>{connections.filter((item) => item.platform === "meta_ads" && item.status === "active").map((item) => <option key={item.id} value={item.id}>{platformLabel(item.platform)} · {item.connection_label}</option>)}</select></label>
            {metaConnection ? (
              <button type="button" className="ads-primary-button" disabled={busy} onClick={openAccountWorkflow}>{busy ? "Abrindo…" : "＋ Adicionar contas de anúncios"}</button>
            ) : (
              <button type="button" className="ads-primary-button" disabled={busy || !metaConfigured} onClick={() => void connect("meta_ads")}>{busy ? "Conectando…" : "Conectar conta central da Axon"}</button>
            )}
            {!externalAccounts.length && discoveryStatus === "idle" && <div className="ads-helper-text">Clique em "Buscar contas de anúncios" para consultar a Meta. O resultado da consulta aparecerá logo abaixo do cabeçalho.</div>}
          </div>
        </section>

      <div className="ads-provider-grid">
        <article className="ads-provider-card">
          <div className="ads-provider-top">
            <span className="ads-provider-logo meta">M</span>
            <div><span className="ads-eyebrow">PLATAFORMA SOCIAL</span><h3>Meta Ads</h3><p>Facebook e Instagram</p></div>
            <span className={"ads-state-pill " + (metaConnection ? "ready" : metaConfigured ? "setup" : "setup")}>{metaConnection ? "Conta central conectada" : metaConfigured ? "App configurado · falta conectar" : "Configuração necessária"}</span>
          </div>
          <p className="ads-provider-description">A autorização é feita pelo perfil responsável pelo portfólio empresarial e pelas contas de anúncios da Axon.</p>
          {metaConnection && <div className="ads-helper-text"><strong>Facebook conectado:</strong> {metaConnection.connection_label}. {metaConnection.last_verified_at ? "Última autorização: " + new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(metaConnection.last_verified_at)) + "." : "Autorização ativa."} Use o botão "Buscar contas de anúncios" no cabeçalho ou o painel destacado logo abaixo do título.</div>}
          {!metaConfigured || metaFormOpen ? (
            <form className="ads-credentials-form" onSubmit={(event) => void saveCredentials(event, "meta_ads")}>
              <label>Meta App ID<input required autoComplete="off" value={metaId} onChange={(event) => setMetaId(event.target.value)} placeholder="ID do aplicativo" /></label>
              <label>Meta App Secret<input required type="password" autoComplete="new-password" value={metaSecret} onChange={(event) => setMetaSecret(event.target.value)} placeholder="Segredo do aplicativo" /></label>
              <button type="submit" className="ads-primary-button" disabled={busy}>{busy ? "Salvando…" : "Salvar credenciais com segurança"}</button>
              <small>As credenciais são enviadas ao backend e armazenadas no Supabase Vault. Não são gravadas no navegador nem no GitHub.</small>
              <a href="https://developers.facebook.com/apps/" target="_blank" rel="noreferrer">Abrir Meta for Developers ↗</a>
            </form>
          ) : (
            <div className="ads-provider-actions">
              <button type="button" className="ads-primary-button" disabled={busy} onClick={() => void connect("meta_ads")}>{metaConnection ? "Reconectar conta central" : "Conectar conta central da Axon"}</button>
              <button type="button" className="ads-link-button" onClick={() => setMetaFormOpen(true)}>Atualizar credenciais</button>
            </div>
          )}

                    <div className="ads-callback"><b>URL de retorno OAuth</b><code>https://yeziacunsnvelzewualv.supabase.co/functions/v1/axon-client-ads/callback</code><small>Cadastre esta URL nas configurações de login do aplicativo Meta e solicite ads_read.</small></div>
        </article>

        <article className="ads-provider-card">
          <div className="ads-provider-top">
            <span className="ads-provider-logo google">G</span>
            <div><span className="ads-eyebrow">PLATAFORMA DE BUSCA</span><h3>Google Ads</h3><p>Rede de pesquisa e display</p></div>
            <span className={"ads-state-pill " + (googleConnection ? "ready" : googleConfigured ? "setup" : "setup")}>{googleConnection ? "Conta central conectada" : googleConfigured ? "App configurado · falta conectar" : "Configuração necessária"}</span>
          </div>
          <p className="ads-provider-description">Conecte a conta gerenciadora central, descubra as contas de clientes e importe campanhas, investimento, impressões, cliques, leads e compras para cada empresa do Axon.</p>
          {googleConnection && <div className="ads-helper-text"><strong>Google conectado:</strong> {googleConnection.connection_label}. Agora associe as contas no painel acima.</div>}
          {!googleConfigured || googleFormOpen ? (
            <form className="ads-credentials-form" onSubmit={(event) => void saveCredentials(event, "google_ads")}>
              <label>Google OAuth Client ID<input required autoComplete="off" value={googleId} onChange={(event) => setGoogleId(event.target.value)} placeholder="Client ID do Google Cloud" /></label>
              <label>Google OAuth Client Secret<input required type="password" autoComplete="new-password" value={googleSecret} onChange={(event) => setGoogleSecret(event.target.value)} placeholder="Client Secret do Google Cloud" /></label>
              <button type="submit" className="ads-secondary-button" disabled={busy}>{busy ? "Salvando…" : "Salvar credenciais com segurança"}</button>
              <small>O acesso à Google Ads API é controlado pelo projeto do Google Cloud. Ative a API e solicite o nível de acesso para contas de produção na página Google Ads API Overview.</small>
              <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Abrir Google Cloud Credentials ↗</a>
              <a href="https://ads.google.com/aw/apicenter" target="_blank" rel="noreferrer">Abrir Central da API Google Ads ↗</a>
              <div className="ads-callback"><b>URL de retorno OAuth</b><code>https://yeziacunsnvelzewualv.supabase.co/functions/v1/axon-client-ads/callback</code><small>Cadastre esta URI como Authorized redirect URI no cliente OAuth do Google Cloud.</small></div>
            </form>
          ) : (
            <div className="ads-provider-actions">
              <button type="button" className="ads-secondary-button" disabled={busy} onClick={() => void connect("google_ads")}>{googleConnection ? "Reconectar conta Google central" : "Conectar conta Google central"}</button>
              <button type="button" className="ads-link-button" onClick={() => setGoogleFormOpen(true)}>Atualizar credenciais</button>
            </div>
          )}
          <small className="ads-muted-note">A importação usa a hierarquia da conta gerenciadora e mantém o ID de login correto para cada conta cliente.</small>
        </article>
      </div>

      <section className="ads-panel">
        <div className="ads-panel-heading ads-panel-heading-row">
          <div><span className="ads-eyebrow">CARTEIRA CONECTADA</span><h3>Contas vinculadas</h3><p>{accounts.length} conta(s) associada(s). Novas campanhas são conferidas ao abrir esta área quando a última atualização tiver mais de 12 horas. Escolha a janela para a próxima atualização manual.</p></div>
          <div className="ads-sync-toolbar">
            <label className="ads-sync-period-control">Atualizar últimos
              <select value={syncDays} onChange={(event) => setSyncDays(event.target.value)} disabled={busy}>
                <option value="10">10 dias</option><option value="15">15 dias</option><option value="20">20 dias</option><option value="30">30 dias</option><option value="60">60 dias</option><option value="90">90 dias</option>
              </select>
            </label>
            <button type="button" className="ads-secondary-button" disabled={busy || !accounts.some((item) => item.platform === "meta_ads" && item.status !== "revoked")} onClick={() => void syncAll()}>Atualizar todas as contas</button>
          </div>
        </div>
        {loading ? <div className="ads-empty">Carregando contas vinculadas…</div> : accounts.length === 0 ? <div className="ads-empty"><b>Nenhuma conta de anúncios vinculada ainda</b><span>{metaConnection ? "O Facebook já está autorizado no Axon. Falta selecionar uma conta de anúncios no painel superior e salvá-la no cliente correspondente." : "Conecte a conta central, descubra os ativos e vincule cada conta à empresa correta."}</span></div> : (
          <div className="ads-linked-list">{accounts.map((account) => (
            <article className="ads-linked-row" key={account.id}>
              <span className={"ads-linked-icon " + account.platform}>{account.platform === "meta_ads" ? "M" : "G"}</span>
              <div className="ads-linked-main"><b>{account.external_account_name}</b><small>{clientLabel(clients.find((item) => item.id === account.client_id))} · {platformLabel(account.platform)} · {account.external_account_id}</small><em>{account.last_sync_error_code ? "Erro: " + account.last_sync_error_code : account.last_synced_at ? "Última sincronização: " + new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(account.last_synced_at)) : "Ainda não sincronizada"}</em></div>
              <span className={"ads-state-pill " + (account.status === "active" ? "ready" : "setup")}>{account.status === "active" ? "Ativa" : account.status === "error" ? "Com erro" : account.status === "revoked" ? "Revogada" : "Pausada"}</span>
              <button type="button" className="ads-row-action" disabled={busy || syncingId === account.id} onClick={() => void syncAccount(account)}>{syncingId === account.id ? "Sincronizando…" : "Atualizar " + syncDays + " dias"}</button>
            </article>
          ))}</div>
        )}
      </section>
      <footer className="ads-security-note"><span>SEGURANÇA</span><p>As credenciais OAuth ficam no Supabase Vault. As contas e métricas são isoladas por agência e empresa. Tokens nunca são enviados ao portal do cliente.</p></footer>
    </section>
  );
}
