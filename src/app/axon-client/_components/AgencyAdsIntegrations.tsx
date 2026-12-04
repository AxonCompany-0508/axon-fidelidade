"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { criarCliente } from "@/lib/supabase/client";
import "./agency-ads-integrations.css";

type Client = { id: string; name: string; company_name: string | null };
type Platform = "meta_ads" | "google_ads";
type Connection = { id: string; platform: Platform; connection_label: string; status: string };
type ExternalAccount = { id: string; name: string; currency: string; status: string; manager_customer_id?: string | null };
type LinkedAccount = {
  id: string; client_id: string; platform: Platform; external_account_id: string;
  external_account_name: string; status: string; last_synced_at: string | null; last_sync_error_code: string | null;
};

const clientLabel = (client?: Client) => client?.company_name || client?.name || "Empresa";
const platformLabel = (platform: Platform) => platform === "meta_ads" ? "Meta Ads" : "Google Ads";

export default function AgencyAdsIntegrations({ agencyId, clients }: { agencyId: string; clients: Client[] }) {
  const supabase = useMemo(() => criarCliente(), []);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [accounts, setAccounts] = useState<LinkedAccount[]>([]);
  const [metaConfigured, setMetaConfigured] = useState(false);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [metaFormOpen, setMetaFormOpen] = useState(false);
  const [googleFormOpen, setGoogleFormOpen] = useState(false);
  const [metaId, setMetaId] = useState("");
  const [metaSecret, setMetaSecret] = useState("");
  const [googleId, setGoogleId] = useState("");
  const [googleSecret, setGoogleSecret] = useState("");
  const [googleDeveloperToken, setGoogleDeveloperToken] = useState("");
  const [connectionId, setConnectionId] = useState("");
  const [externalAccounts, setExternalAccounts] = useState<ExternalAccount[]>([]);
  const [externalAccountId, setExternalAccountId] = useState("");
  const [clientId, setClientId] = useState("");
  const [busy, setBusy] = useState(false);
  const [syncingId, setSyncingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const callAds = useCallback(async (action: string, extra: Record<string, unknown> = {}) => {
    const { data, error: invokeError } = await supabase.functions.invoke("axon-client-ads", {
      body: { action, agency_id: agencyId, ...extra }
    });
    if (invokeError) throw new Error(invokeError.message || "Falha ao comunicar com o serviço de integrações.");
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
      setConnectionId((current) => current || nextConnections.find((item) => item.status === "active")?.id || "");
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
    const developerTokenValue = platform === "google_ads" ? googleDeveloperToken.trim() : "";
    if (!clientIdValue || !clientSecretValue || (platform === "google_ads" && !developerTokenValue)) {
      setError(platform === "google_ads"
        ? "Preencha o OAuth Client ID, Client Secret e o Developer Token."
        : "Preencha o App ID e o App Secret.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await callAds("configure_app_credentials", {
        platform,
        client_id: clientIdValue,
        client_secret: clientSecretValue,
        ...(platform === "google_ads" ? { developer_token: developerTokenValue } : {})
      });
      if (platform === "meta_ads") {
        setMetaId("");
        setMetaSecret("");
        setMetaConfigured(true);
        setMetaFormOpen(false);
      } else {
        setGoogleId("");
        setGoogleSecret("");
        setGoogleDeveloperToken("");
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

  async function discoverAccounts() {
    if (!connectionId) {
      setError("Selecione uma conexão autorizada.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    setExternalAccounts([]);
    setExternalAccountId("");
    try {
      const result = await callAds("discover_accounts", { connection_id: connectionId });
      const found = (result.accounts || []) as ExternalAccount[];
      setExternalAccounts(found);
      setExternalAccountId(found[0]?.id || "");
      if (!found.length) setNotice("Nenhuma conta de anúncios foi encontrada para esta autorização.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível localizar as contas.");
    } finally {
      setBusy(false);
    }
  }

  async function linkAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const connection = connections.find((item) => item.id === connectionId);
    const external = externalAccounts.find((item) => item.id === externalAccountId);
    if (!connection || !external || !clientId) {
      setError("Selecione a conta externa e a empresa do Axon.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await callAds("link_account", {
        platform: connection.platform,
        connection_id: connection.id,
        client_id: clientId,
        external_account_id: external.id,
        external_account_name: external.name
      });
      setNotice(external.name + " foi vinculada a " + clientLabel(clients.find((item) => item.id === clientId)) + ".");
      setExternalAccounts([]);
      setExternalAccountId("");
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível vincular a conta.");
    } finally {
      setBusy(false);
    }
  }

  async function syncAccount(account: LinkedAccount) {
    setSyncingId(account.id);
    setError("");
    setNotice("");
    try {
      const result = await callAds("sync_account", { account_id: account.id });
      const rows = Number(result.result?.rows_upserted || 0);
      setNotice(rows.toLocaleString("pt-BR") + " registros diários importados de " + account.external_account_name + ".");
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível sincronizar a conta.");
      await loadData();
    } finally {
      setSyncingId("");
    }
  }

  async function syncAll() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await callAds("sync_all");
      const rows = (result.results || []).reduce((sum: number, item: any) => sum + Number(item.rows_upserted || 0), 0);
      setNotice("Sincronização concluída. " + rows.toLocaleString("pt-BR") + " registros diários atualizados.");
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível sincronizar as contas.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="axon-ads-integration">
      <header className="ads-page-intro">
        <div>
          <span className="ads-eyebrow">AXON DATA CONNECT</span>
          <h2>Integrações de anúncios</h2>
          <p>Conecte a conta central da Axon, descubra os ativos aos quais ela tem acesso e vincule cada conta à empresa correspondente.</p>
        </div>
        <button type="button" className="ads-refresh-button" disabled={loading || busy} onClick={() => void loadData()}>Atualizar dados</button>
      </header>

      {notice && <div className="ads-feedback success" role="status">{notice}<button type="button" onClick={() => setNotice("")}>Fechar</button></div>}
      {error && <div className="ads-feedback error" role="alert">{error}<button type="button" onClick={() => setError("")}>Fechar</button></div>}

      <div className="ads-provider-grid">
        <article className="ads-provider-card">
          <div className="ads-provider-top">
            <span className="ads-provider-logo meta">M</span>
            <div><span className="ads-eyebrow">PLATAFORMA SOCIAL</span><h3>Meta Ads</h3><p>Facebook e Instagram</p></div>
            <span className={"ads-state-pill " + (metaConfigured ? "ready" : "setup")}>{metaConfigured ? "Aplicativo configurado" : "Configuração necessária"}</span>
          </div>
          <p className="ads-provider-description">A autorização será feita pela conta central da Axon, que já possui acesso às contas de anúncios dos clientes.</p>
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
              <button type="button" className="ads-primary-button" disabled={busy} onClick={() => void connect("meta_ads")}>Conectar conta central da Axon</button>
              <button type="button" className="ads-link-button" onClick={() => setMetaFormOpen(true)}>Atualizar credenciais</button>
            </div>
          )}
          <div className="ads-callback"><b>URL de retorno OAuth</b><code>https://yeziacunsnvelzewualv.supabase.co/functions/v1/axon-client-ads/callback</code><small>Cadastre esta URL nas configurações de login do aplicativo Meta e solicite ads_read.</small></div>
        </article>

        <article className="ads-provider-card">
          <div className="ads-provider-top">
            <span className="ads-provider-logo google">G</span>
            <div><span className="ads-eyebrow">PLATAFORMA DE BUSCA</span><h3>Google Ads</h3><p>Rede de pesquisa e display</p></div>
            <span className={"ads-state-pill " + (googleConfigured ? "ready" : "setup")}>{googleConfigured ? "Aplicativo configurado" : "Configuração necessária"}</span>
          </div>
          <p className="ads-provider-description">Conecte a conta gerenciadora central, descubra as contas de clientes e importe campanhas, investimento, impressões, cliques, leads e compras para cada empresa do Axon.</p>
          {!googleConfigured || googleFormOpen ? (
            <form className="ads-credentials-form" onSubmit={(event) => void saveCredentials(event, "google_ads")}>
              <label>Google OAuth Client ID<input required autoComplete="off" value={googleId} onChange={(event) => setGoogleId(event.target.value)} placeholder="Client ID do Google Cloud" /></label>
              <label>Google OAuth Client Secret<input required type="password" autoComplete="new-password" value={googleSecret} onChange={(event) => setGoogleSecret(event.target.value)} placeholder="Client Secret do Google Cloud" /></label>
              <label>Google Ads Developer Token<input required type="password" autoComplete="new-password" value={googleDeveloperToken} onChange={(event) => setGoogleDeveloperToken(event.target.value)} placeholder="Developer Token do Google Ads" /></label>
              <button type="submit" className="ads-secondary-button" disabled={busy}>{busy ? "Salvando…" : "Salvar credenciais com segurança"}</button>
              <small>O projeto Google Cloud precisa ter a Google Ads API habilitada. O Developer Token é obrigatório e ficará armazenado no Supabase Vault, fora do navegador e do GitHub.</small>
              <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer">Abrir Google Cloud Credentials ↗</a>
              <a href="https://ads.google.com/aw/apicenter" target="_blank" rel="noreferrer">Abrir Central da API Google Ads ↗</a>
              <div className="ads-callback"><b>URL de retorno OAuth</b><code>https://yeziacunsnvelzewualv.supabase.co/functions/v1/axon-client-ads/callback</code><small>Cadastre esta URI como Authorized redirect URI no cliente OAuth do Google Cloud.</small></div>
            </form>
          ) : (
            <div className="ads-provider-actions">
              <button type="button" className="ads-secondary-button" disabled={busy} onClick={() => void connect("google_ads")}>Conectar conta Google central</button>
              <button type="button" className="ads-link-button" onClick={() => setGoogleFormOpen(true)}>Atualizar credenciais</button>
            </div>
          )}
          <small className="ads-muted-note">A importação usa a hierarquia da conta gerenciadora e mantém o ID de login correto para cada conta cliente.</small>
        </article>
      </div>

      <section className="ads-panel">
        <div className="ads-panel-heading"><div><span className="ads-eyebrow">VÍNCULO DE CONTAS</span><h3>Associar uma conta de anúncios a um cliente</h3><p>Descubra as contas disponíveis na autorização central e selecione a empresa que deverá receber os indicadores.</p></div></div>
        <div className="ads-link-workflow">
          <label>Conexão autorizada<select value={connectionId} onChange={(event) => { setConnectionId(event.target.value); setExternalAccounts([]); setExternalAccountId(""); }}><option value="">Selecione uma conexão</option>{connections.filter((item) => item.status === "active").map((item) => <option key={item.id} value={item.id}>{platformLabel(item.platform)} · {item.connection_label}</option>)}</select></label>
          <button type="button" className="ads-secondary-button" disabled={!connectionId || busy} onClick={() => void discoverAccounts()}>{busy ? "Consultando…" : "Descobrir contas disponíveis"}</button>
          <form className="ads-link-form" onSubmit={(event) => void linkAccount(event)}>
            <label>Conta externa<select required value={externalAccountId} disabled={!externalAccounts.length} onChange={(event) => setExternalAccountId(event.target.value)}><option value="">Selecione a conta de anúncios</option>{externalAccounts.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.id} · {item.currency}</option>)}</select></label>
            <label>Empresa no Axon<select required value={clientId} onChange={(event) => setClientId(event.target.value)}><option value="">Selecione a empresa</option>{clients.map((client) => <option key={client.id} value={client.id}>{clientLabel(client)}</option>)}</select></label>
            <button type="submit" className="ads-primary-button" disabled={busy || !externalAccounts.length || !clients.length}>Vincular à empresa</button>
          </form>
          {!externalAccounts.length && <div className="ads-helper-text">Depois de autorizar a Meta, clique em “Descobrir contas disponíveis”. Cada conta é vinculada a uma empresa por vez neste workspace.</div>}
        </div>
      </section>

      <section className="ads-panel">
        <div className="ads-panel-heading ads-panel-heading-row">
          <div><span className="ads-eyebrow">CARTEIRA CONECTADA</span><h3>Contas vinculadas</h3><p>{accounts.length} conta(s) de anúncios associada(s) aos clientes.</p></div>
          <button type="button" className="ads-secondary-button" disabled={busy || !accounts.some((item) => item.platform === "meta_ads" && item.status === "active")} onClick={() => void syncAll()}>Sincronizar todas as contas Meta</button>
        </div>
        {loading ? <div className="ads-empty">Carregando contas vinculadas…</div> : accounts.length === 0 ? <div className="ads-empty"><b>Nenhuma conta vinculada ainda</b><span>Conecte a conta central, descubra os ativos e vincule cada conta à empresa correta.</span></div> : (
          <div className="ads-linked-list">{accounts.map((account) => (
            <article className="ads-linked-row" key={account.id}>
              <span className={"ads-linked-icon " + account.platform}>{account.platform === "meta_ads" ? "M" : "G"}</span>
              <div className="ads-linked-main"><b>{account.external_account_name}</b><small>{clientLabel(clients.find((item) => item.id === account.client_id))} · {platformLabel(account.platform)} · {account.external_account_id}</small><em>{account.last_sync_error_code ? "Erro: " + account.last_sync_error_code : account.last_synced_at ? "Última sincronização: " + new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(account.last_synced_at)) : "Ainda não sincronizada"}</em></div>
              <span className={"ads-state-pill " + (account.status === "active" ? "ready" : "setup")}>{account.status === "active" ? "Ativa" : account.status === "error" ? "Com erro" : account.status === "revoked" ? "Revogada" : "Pausada"}</span>
              <button type="button" className="ads-row-action" disabled={busy || syncingId === account.id || account.platform !== "meta_ads"} onClick={() => void syncAccount(account)}>{syncingId === account.id ? "Sincronizando…" : "Sincronizar"}</button>
            </article>
          ))}</div>
        )}
      </section>
      <footer className="ads-security-note"><span>SEGURANÇA</span><p>As credenciais OAuth ficam no Supabase Vault. As contas e métricas são isoladas por agência e empresa. Tokens nunca são enviados ao portal do cliente.</p></footer>
    </section>
  );
}
