import { createClient } from "npm:@supabase/supabase-js@2";

type Platform = "meta_ads" | "google_ads";
type Json = Record<string, unknown>;

const META_VERSION = "v27.0";
const GOOGLE_VERSION = "v26";
const APP_ORIGIN = "https://axon-clientes.vercel.app";
const CALLBACK_PATH = "/functions/v1/axon-client-ads/callback";
const LEAD_ACTION_TYPES = new Set([
  "lead", "leadgen.other", "onsite_conversion.lead_grouped",
  "offsite_conversion.fb_pixel_lead", "onsite_conversion.lead"
]);
const MESSAGE_ACTION_TYPES = [
  "onsite_conversion.messaging_conversation_started_7d",
  "messaging_conversation_started_7d",
  "onsite_conversion.total_messaging_connection",
  "onsite_conversion.messaging_first_reply"
];
const ENGAGEMENT_ACTION_TYPES = ["post_engagement", "page_engagement"];
const LANDING_ACTION_TYPES = [
  "landing_page_view", "omni_landing_page_view",
  "offsite_conversion.fb_pixel_view_content"
];
const PURCHASE_ACTION_TYPES = new Set([
  "purchase", "offsite_conversion.fb_pixel_purchase",
  "omni_purchase", "onsite_conversion.purchase"
]);

function json(body: Json, status = 200, origin: string | null = null) {
  const allowed = origin === APP_ORIGIN || origin === "http://localhost:3000" ? origin : APP_ORIGIN;
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": allowed,
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
      "Vary": "Origin"
    }
  });
}

function safeRedirect(params: Record<string, string>) {
  const url = new URL("/axon-client", APP_ORIGIN);
  url.searchParams.set("section", "integrations");
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return Response.redirect(url.toString(), 302);
}

function assertPlatform(value: unknown): Platform {
  if (value !== "meta_ads" && value !== "google_ads") throw new Error("Plataforma não suportada.");
  return value;
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return toHex(new Uint8Array(digest));
}

function randomState() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

function validDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value + "T00:00:00Z"));
}

function dateOffset(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function requestedPeriodDays(value: unknown, fallback: number) {
  const days = Number(value);
  return Number.isInteger(days) && days >= 1 && days <= 730 ? days : fallback;
}

function cleanAccountId(value: string) {
  return value.replace(/^act_/, "").replace(/-/g, "");
}

async function readJson(response: Response): Promise<Json> {
  const data = await response.json().catch(() => ({})) as Json;
  if (!response.ok) {
    const error = data.error as Json | undefined;
    const message = typeof error?.message === "string" ? error.message : "HTTP " + response.status;
    const code = typeof error?.code === "number" ? " · código Meta " + error.code : "";
    const subcode = typeof error?.error_subcode === "number" ? "/" + error.error_subcode : "";
    throw new Error("Falha no provedor de anúncios (HTTP " + response.status + code + subcode + "): " + message.slice(0, 180));
  }
  return data;
}

async function graphGet(path: string, token: string, params: Record<string, string> = {}) {
  const url = new URL("https://graph.facebook.com/" + META_VERSION + "/" + path.replace(/^\/+/, ""));
  url.searchParams.set("access_token", token);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return readJson(await fetch(url));
}

async function graphAll(path: string, token: string, params: Record<string, string> = {}) {
  const rows: Json[] = [];
  let page = await graphGet(path, token, params);
  for (let iteration = 0; iteration < 100; iteration += 1) {
    if (Array.isArray(page.data)) rows.push(...page.data as Json[]);
    const paging = page.paging as Json | undefined;
    const next = typeof paging?.next === "string" ? paging.next : null;
    if (!next) break;
    const nextUrl = new URL(next);
    if (nextUrl.hostname !== "graph.facebook.com" || !nextUrl.pathname.startsWith("/" + META_VERSION + "/")) {
      throw new Error("Paginação do provedor retornou um endereço inesperado.");
    }
    page = await readJson(await fetch(nextUrl));
  }
  return rows;
}

function actionTotal(actions: unknown, allowed: Set<string>) {
  if (!Array.isArray(actions)) return 0;
  return actions.reduce((sum: number, item: Json) => {
    const type = typeof item.action_type === "string" ? item.action_type : "";
    const value = Number(item.value ?? 0);
    return sum + (allowed.has(type) && Number.isFinite(value) ? value : 0);
  }, 0);
}

function actionValueTotal(actions: unknown, allowed: Set<string>) {
  if (!Array.isArray(actions)) return 0;
  return actions.reduce((sum: number, item: Json) => {
    const type = typeof item.action_type === "string" ? item.action_type : "";
    const value = Number(item.value ?? 0);
    return sum + (allowed.has(type) && Number.isFinite(value) ? value : 0);
  }, 0);
}

function firstActionTotal(actions: unknown, actionTypes: string[]) {
  for (const actionType of actionTypes) {
    const value = actionTotal(actions, new Set([actionType]));
    if (value > 0) return value;
  }
  return 0;
}

function actionListTotal(value: unknown) {
  if (!Array.isArray(value)) return 0;
  return value.reduce((sum: number, item: Json) => {
    const amount = Number(item.value ?? 0);
    return sum + (Number.isFinite(amount) ? Math.max(0, amount) : 0);
  }, 0);
}

function numericStat(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? Math.max(0, amount) : 0;
}

function goalMetricProfile(value: string) {
  const goal = value.toUpperCase();
  if (["CONVERSATIONS","MESSAGING_DEEP_CONVERSATION_AND_FOLLOW","MESSAGING_PURCHASE_CONVERSION","MESSAGING_APPOINTMENT_CONVERSION"].includes(goal)) return "messages";
  if (["VISIT_INSTAGRAM_PROFILE","PROFILE_VISIT","SUBSCRIBERS"].includes(goal)) return "followers";
  if (["LEAD_GENERATION","QUALITY_LEAD"].includes(goal)) return "leads";
  if (["OFFSITE_CONVERSIONS","VALUE","IN_APP_VALUE","APP_INSTALLS_AND_OFFSITE_CONVERSIONS"].includes(goal)) return "sales";
  if (["LINK_CLICKS","LANDING_PAGE_VIEWS"].includes(goal)) return "traffic";
  if (["AD_RECALL_LIFT","REACH","IMPRESSIONS"].includes(goal)) return "awareness";
  if (["THRUPLAY"].includes(goal)) return "video";
  if (["POST_ENGAGEMENT","ENGAGED_USERS","ENGAGED_PAGE_VIEWS","PROFILE_AND_PAGE_ENGAGEMENT"].includes(goal)) return "engagement";
  return null;
}

function inferMetricProfile(
  objective: unknown,
  optimizationGoals: string[],
  destinationTypes: string[],
  override?: string | null
) {
  const allowed = new Set(["followers","engagement","messages","leads","traffic","sales","awareness","video","other"]);
  if (override && allowed.has(override)) return override;

  const goalProfiles = Array.from(new Set(
    optimizationGoals.map(goalMetricProfile).filter((value): value is string => Boolean(value))
  ));
  const destinationProfiles = Array.from(new Set(destinationTypes.map((item) => {
    const destination = item.toUpperCase();
    if (destination.includes("MESSAGING") || destination.includes("WHATSAPP")) return "messages";
    if (destination.includes("INSTAGRAM_PROFILE")) return "followers";
    return null;
  }).filter((value): value is string => Boolean(value))));

  // A campaign with ad sets optimized for different kinds of outcomes is ambiguous at campaign level.
  // Do not guess: leave it in the general profile until the agency chooses the reporting objective.
  const detectedProfiles = Array.from(new Set([...goalProfiles, ...destinationProfiles]));
  if (detectedProfiles.length > 1) return "other";
  if (detectedProfiles.length === 1) return detectedProfiles[0];

  const key = String(objective || "").toUpperCase();
  if (["OUTCOME_LEADS","LEAD_GENERATION","LEADS"].includes(key)) return "leads";
  if (["OUTCOME_SALES","CONVERSIONS","SALES","PRODUCT_CATALOG_SALES"].includes(key)) return "sales";
  if (["OUTCOME_TRAFFIC","LINK_CLICKS","TRAFFIC"].includes(key)) return "traffic";
  if (["OUTCOME_AWARENESS","BRAND_AWARENESS","REACH","AWARENESS","LOCAL_AWARENESS"].includes(key)) return "awareness";
  if (["VIDEO_VIEWS","VIDEO"].includes(key)) return "video";
  if (["MESSAGES"].includes(key)) return "messages";
  if (["OUTCOME_ENGAGEMENT","POST_ENGAGEMENT","ENGAGEMENT"].includes(key)) return "engagement";
  return "other";
}
function primaryResult(profile: string, metrics: Record<string, number>) {
  switch (profile) {
    case "followers":
      return { type: "followers", value: metrics.instagram_profile_follows };
    case "engagement": return { type: "engagements", value: metrics.post_engagements };
    case "messages": return { type: "conversations", value: metrics.messaging_conversations };
    case "leads": return { type: "leads", value: metrics.website_leads };
    case "sales": return { type: "purchases", value: metrics.purchases };
    case "traffic": return metrics.landing_page_views > 0
      ? { type: "landing_page_views", value: metrics.landing_page_views }
      : { type: "link_clicks", value: metrics.link_clicks };
    case "awareness": return { type: "reach", value: metrics.reach };
    case "video": return { type: "thruplays", value: metrics.thruplays };
    default: return { type: "clicks", value: metrics.clicks };
  }
}

function googleGoalMetricProfile(categories: string[], objective: string, override: string | null) {
  const allowed = new Set(["followers","engagement","messages","leads","traffic","sales","awareness","video","other"]);
  if (override && allowed.has(override)) return override;
  const mapped = Array.from(new Set(categories.map((category) => {
    const value = String(category || "").toUpperCase();
    if (["PURCHASE","STORE_SALE","SUBSCRIBE_PAID","IN_APP_AD_REVENUE"].includes(value)) return "sales";
    if (value === "MESSAGE_LEAD") return "messages";
    if (["CONTACT","CONVERTED_LEAD","IMPORTED_LEAD","QUALIFIED_LEAD","PHONE_CALL_LEAD","REQUEST_QUOTE","SUBMIT_LEAD_FORM","BOOK_APPOINTMENT","SIGNUP"].includes(value)) return "leads";
    if (["OUTBOUND_CLICK","PAGE_VIEW"].includes(value)) return "traffic";
    if (value === "ENGAGEMENT") return "engagement";
    return null;
  }).filter((value): value is string => Boolean(value))));
  if (mapped.length > 1) return "other";
  if (mapped.length === 1) return mapped[0];
  return inferMetricProfile(objective, [], []);
}
function firstActionValueTotal(actions: unknown, actionTypes: string[]) {
  for (const actionType of actionTypes) {
    const value = actionValueTotal(actions, new Set([actionType]));
    if (value > 0) return value;
  }
  return 0;
}

function campaignStatus(status: unknown, effective: unknown) {
  const raw = String(effective || status || "").toUpperCase();
  if (raw === "PAUSED" || raw === "CAMPAIGN_PAUSED" || raw === "ADSET_PAUSED") return "paused";
  if (raw === "ARCHIVED") return "completed";
  if (raw === "DELETED") return "cancelled";
  return "active";
}

function accountStatus(status: unknown) {
  const code = Number(status);
  if (code === 1) return "active";
  if (code === 2 || code === 3) return "paused";
  return "error";
}

function requireEnv(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error("Configuração do serviço ausente: " + name + ".");
  return value;
}

async function createClients(req?: Request) {
  const supabaseUrl = requireEnv("SUPABASE_URL");
  const anonKey = requireEnv("SUPABASE_ANON_KEY");
  const serviceRoleKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  let userDb: ReturnType<typeof createClient> | null = null;
  let userId: string | null = null;
  if (req) {
    const authorization = req.headers.get("Authorization") || "";
    if (!authorization.startsWith("Bearer ")) throw new Error("Sessão não autenticada.");
    userDb = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authorization } }
    });
    const token = authorization.replace(/^Bearer\s+/i, "");
    const { data, error } = await userDb.auth.getUser(token);
    if (error || !data.user) throw new Error("Sessão inválida ou expirada.");
    userId = data.user.id;
  }
  return { admin, userDb, userId, supabaseUrl };
}

async function requireAgencyAdmin(userDb: ReturnType<typeof createClient>, agencyId: string) {
  const { data, error } = await userDb.rpc("axon_client_is_admin", { p_agency_id: agencyId });
  if (error || data !== true) throw new Error("Somente administradores da agência podem gerenciar integrações.");
}

async function getAppCredentials(admin: ReturnType<typeof createClient>, platform: Platform) {
  const { data, error } = await admin.rpc("axon_client_ads_get_oauth_app_credentials", { p_platform: platform });
  if (error) throw new Error("Não foi possível carregar as credenciais OAuth do provedor.");
  const config = data as Json | null;
  const clientId = typeof config?.client_id === "string" ? config.client_id : "";
  const clientSecret = typeof config?.client_secret === "string" ? config.client_secret : "";
  if (!clientId || !clientSecret) {
    throw new Error(platform === "meta_ads"
      ? "A integração Meta precisa das credenciais do aplicativo da Axon no Supabase Vault."
      : "A integração Google Ads precisa do OAuth Client ID e Client Secret no Supabase Vault.");
  }
  return { clientId, clientSecret };
}

async function createOAuthUrl(admin: ReturnType<typeof createClient>, agencyId: string, userId: string, platform: Platform, supabaseUrl: string) {
  const credentials = await getAppCredentials(admin, platform);
  const state = randomState();
  const stateHash = await sha256(state);
  const redirectUri = supabaseUrl + CALLBACK_PATH;
  const { error } = await admin.rpc("axon_client_ads_create_oauth_state", {
    p_state_hash: stateHash,
    p_agency_id: agencyId,
    p_platform: platform,
    p_initiated_by: userId,
    p_redirect_uri: redirectUri
  });
  if (error) throw new Error("Não foi possível iniciar a autorização segura.");

  const authUrl = platform === "meta_ads"
    ? new URL("https://www.facebook.com/" + META_VERSION + "/dialog/oauth")
    : new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", credentials.clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("state", state);
  if (platform === "meta_ads") {
    authUrl.searchParams.set("scope", "ads_read,ads_management");
    authUrl.searchParams.set("auth_type", "rerequest");
  } else {
    authUrl.searchParams.set("scope", "https://www.googleapis.com/auth/adwords https://www.googleapis.com/auth/userinfo.email");
    authUrl.searchParams.set("access_type", "offline");
    authUrl.searchParams.set("prompt", "consent");
    authUrl.searchParams.set("include_granted_scopes", "true");
  }
  return authUrl.toString();
}

async function oauthCallback(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || state.length < 32 || state.length > 256) {
    return safeRedirect({ ads_connection: "error", reason: "invalid_callback" });
  }

  const { admin, supabaseUrl } = await createClients();
  const { data: stateData, error: stateError } = await admin.rpc("axon_client_ads_consume_oauth_state", {
    p_state_hash: await sha256(state)
  });
  if (stateError || !stateData) return safeRedirect({ ads_connection: "error", reason: "expired_state" });

  const info = stateData as Json;
  const platform = assertPlatform(info.platform);
  const agencyId = String(info.agency_id);
  const initiatedBy = String(info.initiated_by);
  const redirectUri = String(info.redirect_uri);
  if (redirectUri !== supabaseUrl + CALLBACK_PATH) {
    return safeRedirect({ ads_connection: "error", reason: "callback_mismatch" });
  }

  try {
    const { clientId, clientSecret } = await getAppCredentials(admin, platform);
    let accessToken = "";
    let refreshToken: string | null = null;
    let expiresAt: string | null = null;
    let externalUserId = "";
    let label = "";
    let scopes: string[] = [];

    if (platform === "meta_ads") {
      const exchange = new URL("https://graph.facebook.com/" + META_VERSION + "/oauth/access_token");
      exchange.searchParams.set("client_id", clientId);
      exchange.searchParams.set("client_secret", clientSecret);
      exchange.searchParams.set("redirect_uri", redirectUri);
      exchange.searchParams.set("code", code);
      const shortToken = await readJson(await fetch(exchange));
      const longExchange = new URL("https://graph.facebook.com/" + META_VERSION + "/oauth/access_token");
      longExchange.searchParams.set("grant_type", "fb_exchange_token");
      longExchange.searchParams.set("client_id", clientId);
      longExchange.searchParams.set("client_secret", clientSecret);
      longExchange.searchParams.set("fb_exchange_token", String(shortToken.access_token || ""));
      const longToken = await readJson(await fetch(longExchange));
      accessToken = String(longToken.access_token || shortToken.access_token || "");
      const expiresIn = Number(longToken.expires_in || shortToken.expires_in || 0);
      expiresAt = expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;
      const me = await graphGet("me", accessToken, { fields: "id,name" });
      externalUserId = String(me.id || "");
      label = String(me.name || "Meta Business") + " · Axon";
      const permissions = await graphGet("me/permissions", accessToken, { fields: "permission,status" });
      scopes = (Array.isArray(permissions.data) ? permissions.data as Json[] : [])
        .filter((item) => item.status === "granted")
        .map((item) => String(item.permission));
    } else {
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code"
        })
      });
      const tokenData = await readJson(tokenResponse);
      accessToken = String(tokenData.access_token || "");
      refreshToken = typeof tokenData.refresh_token === "string" ? tokenData.refresh_token : null;
      const expiresIn = Number(tokenData.expires_in || 0);
      expiresAt = expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;
      scopes = typeof tokenData.scope === "string" ? tokenData.scope.split(" ") : [];
      const userInfo = await readJson(await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: "Bearer " + accessToken }
      }));
      externalUserId = String(userInfo.sub || "");
      label = String(userInfo.email || "Google Ads") + " · Axon";
    }

    if (!accessToken || !externalUserId) throw new Error("O provedor não retornou uma identidade válida.");
    const { error: saveError } = await admin.rpc("axon_client_ads_save_connection", {
      p_agency_id: agencyId,
      p_platform: platform,
      p_external_manager_account_id: externalUserId,
      p_connection_label: label,
      p_access_token: accessToken,
      p_refresh_token: refreshToken,
      p_access_token_expires_at: expiresAt,
      p_granted_scopes: scopes,
      p_created_by: initiatedBy
    });
    if (saveError) throw new Error("Não foi possível salvar a conexão criptografada.");
    return safeRedirect({ ads_connection: "success", platform });
  } catch (error) {
    console.error("Axon Ads OAuth callback failed", {
      platform,
      message: error instanceof Error ? error.message : "unknown"
    });
    return safeRedirect({ ads_connection: "error", reason: "provider_authorization_failed", platform });
  }
}

async function getConnection(admin: ReturnType<typeof createClient>, connectionId: string, agencyId: string) {
  const { data, error } = await admin.rpc("axon_client_ads_get_connection_tokens", {
    p_connection_id: connectionId
  });
  if (error || !data) throw new Error("Conexão não encontrada ou revogada.");
  const connection = data as Json;
  if (connection.agency_id !== agencyId) throw new Error("Conexão não pertence a esta agência.");
  return connection;
}

async function refreshMetaToken(admin: ReturnType<typeof createClient>, connection: Json) {
  const expiresAt = typeof connection.access_token_expires_at === "string"
    ? Date.parse(connection.access_token_expires_at)
    : 0;
  if (!expiresAt || expiresAt - Date.now() > 14 * 86400000) return connection;
  const { clientId, clientSecret } = await getAppCredentials(admin, "meta_ads");
  const url = new URL("https://graph.facebook.com/" + META_VERSION + "/oauth/access_token");
  url.searchParams.set("grant_type", "fb_exchange_token");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("client_secret", clientSecret);
  url.searchParams.set("fb_exchange_token", String(connection.access_token));
  const renewed = await readJson(await fetch(url));
  const accessToken = String(renewed.access_token || "");
  if (!accessToken) throw new Error("A autorização Meta expirou. Reconecte a conta central.");
  const expiresIn = Number(renewed.expires_in || 0);
  const nextExpiry = expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;
  const { error } = await admin.rpc("axon_client_ads_save_connection", {
    p_agency_id: connection.agency_id,
    p_platform: "meta_ads",
    p_external_manager_account_id: connection.external_manager_account_id,
    p_connection_label: connection.connection_label,
    p_access_token: accessToken,
    p_refresh_token: null,
    p_access_token_expires_at: nextExpiry,
    p_granted_scopes: connection.granted_scopes || ["ads_read"],
    p_created_by: null
  });
  if (error) throw new Error("Não foi possível renovar a autorização Meta.");
  return { ...connection, access_token: accessToken, access_token_expires_at: nextExpiry };
}

async function refreshGoogleToken(admin: ReturnType<typeof createClient>, connection: Json) {
  const expiresAt = typeof connection.access_token_expires_at === "string"
    ? Date.parse(connection.access_token_expires_at)
    : 0;
  if (!expiresAt || expiresAt - Date.now() > 5 * 60000) return connection;
  const refreshToken = typeof connection.refresh_token === "string" ? connection.refresh_token : "";
  if (!refreshToken) throw new Error("A autorização Google expirou. Reconecte a conta central.");
  const { clientId, clientSecret } = await getAppCredentials(admin, "google_ads");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token"
    })
  });
  const renewed = await readJson(response);
  const accessToken = String(renewed.access_token || "");
  if (!accessToken) throw new Error("O Google não retornou um novo token de acesso.");
  const expiresIn = Number(renewed.expires_in || 0);
  const nextExpiry = expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000).toISOString() : null;
  const { error } = await admin.rpc("axon_client_ads_save_connection", {
    p_agency_id: connection.agency_id,
    p_platform: "google_ads",
    p_external_manager_account_id: connection.external_manager_account_id,
    p_connection_label: connection.connection_label,
    p_access_token: accessToken,
    p_refresh_token: refreshToken,
    p_access_token_expires_at: nextExpiry,
    p_granted_scopes: connection.granted_scopes || [],
    p_created_by: null
  });
  if (error) throw new Error("Não foi possível atualizar a autorização Google.");
  return { ...connection, access_token: accessToken, access_token_expires_at: nextExpiry };
}

async function googleAdsSearch(
  accessToken: string,
  customerId: string,
  query: string,
  loginCustomerId?: string | null
): Promise<Json[]> {
  const cleanCustomerId = cleanAccountId(customerId);
  if (!/^\d{6,12}$/.test(cleanCustomerId)) throw new Error("ID da conta Google Ads inválido.");
  const headers = new Headers({
    Authorization: "Bearer " + accessToken,
    "Content-Type": "application/json"
  });
  const cleanLoginId = loginCustomerId ? cleanAccountId(loginCustomerId) : "";
  if (cleanLoginId && /^\d{6,12}$/.test(cleanLoginId)) headers.set("login-customer-id", cleanLoginId);
  const response = await fetch(
    "https://googleads.googleapis.com/" + GOOGLE_VERSION + "/customers/" + cleanCustomerId + "/googleAds:searchStream",
    { method: "POST", headers, body: JSON.stringify({ query }) }
  );
  const payload = await response.json().catch(() => null) as unknown;
  if (!response.ok) {
    const error = (payload as Json | null)?.error as Json | undefined;
    const message = typeof error?.message === "string" ? error.message : "HTTP " + response.status;
    throw new Error("Google Ads API: " + message.slice(0, 220));
  }
  if (!Array.isArray(payload)) throw new Error("O Google Ads retornou uma resposta de relatório inválida.");
  return payload.flatMap((chunk) => {
    const results = (chunk as Json)?.results;
    return Array.isArray(results) ? results as Json[] : [];
  });
}

async function listProviderAccounts(
  admin: ReturnType<typeof createClient>,
  platform: Platform,
  connection: Json
): Promise<Json[]> {
  const token = String(connection.access_token || "");
  if (platform === "meta_ads") {
    const rows = await graphAll("me/adaccounts", token, {
      fields: "id,name,account_status,currency,timezone_name",
      limit: "100"
    });
    return rows.map((item) => ({
      id: cleanAccountId(String(item.id || "")),
      name: String(item.name || item.id || "Conta Meta"),
      status: accountStatus(item.account_status),
      provider_status: Number(item.account_status || 0),
      currency: String(item.currency || "BRL").slice(0, 3),
      timezone: String(item.timezone_name || ""),
      manager_customer_id: null,
      business_name: ""
    }));
  }

  const response = await readJson(await fetch("https://googleads.googleapis.com/" + GOOGLE_VERSION + "/customers:listAccessibleCustomers", {
    headers: { Authorization: "Bearer " + token }
  }));
  const resourceNames = Array.isArray(response.resourceNames) ? response.resourceNames as string[] : [];
  const accounts = new Map<string, Json>();

  for (const resourceName of resourceNames.slice(0, 100)) {
    const customerId = cleanAccountId(String(resourceName).split("/").pop() || "");
    if (!/^\d{6,12}$/.test(customerId)) continue;
    const customerRows = await googleAdsSearch(
      token,
      customerId,
      "SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.manager FROM customer"
    );
    const customer = customerRows[0]?.customer as Json | undefined;
    if (!customer) continue;
    const isManager = customer.manager === true;
    if (!isManager) {
      accounts.set(customerId, {
        id: customerId,
        name: String(customer.descriptive_name || ("Conta Google Ads " + customerId)),
        status: "active",
        currency: String(customer.currencyCode || "BRL").slice(0, 3),
        timezone: String(customer.timeZone || ""),
        manager_customer_id: null
      });
      continue;
    }

    const children = await googleAdsSearch(
      token,
      customerId,
      "SELECT customer_client.id, customer_client.descriptive_name, customer_client.currency_code, customer_client.time_zone, customer_client.manager, customer_client.status, customer_client.level FROM customer_client WHERE customer_client.level = 1 AND customer_client.manager = FALSE AND customer_client.status = 'ENABLED'",
      customerId
    );
    for (const row of children) {
      const child = row.customerClient as Json | undefined;
      const childId = cleanAccountId(String(child?.id || ""));
      if (!child || !/^\d{6,12}$/.test(childId)) continue;
      accounts.set(childId, {
        id: childId,
        name: String(child.descriptiveName || ("Conta Google Ads " + childId)),
        status: "active",
        currency: String(child.currencyCode || "BRL").slice(0, 3),
        timezone: String(child.timeZone || ""),
        manager_customer_id: customerId
      });
    }
  }
  return Array.from(accounts.values());
}

async function listConnections(admin: ReturnType<typeof createClient>, agencyId: string) {
  const { data, error } = await admin.rpc("axon_client_ads_list_connections", { p_agency_id: agencyId });
  if (error) throw new Error("Não foi possível consultar as integrações da agência.");
  return Array.isArray(data) ? data : [];
}

async function linkAccount(admin: ReturnType<typeof createClient>, userId: string, agencyId: string, input: Json) {
  const platform = assertPlatform(input.platform);
  const clientId = String(input.client_id || "");
  const connectionId = String(input.connection_id || "");
  const externalId = cleanAccountId(String(input.external_account_id || ""));
  if (!clientId || !connectionId || !externalId) throw new Error("Selecione a empresa, a conexão e a conta externa.");

  const { data: client, error: clientError } = await admin.from("axon_client_clients")
    .select("id")
    .eq("id", clientId)
    .eq("agency_id", agencyId)
    .single();
  if (clientError || !client) throw new Error("Empresa não encontrada nesta agência.");

  const connection = await getConnection(admin, connectionId, agencyId);
  if (connection.platform !== platform) throw new Error("A conta e a conexão são de plataformas diferentes.");
  const freshConnection = platform === "meta_ads"
    ? await refreshMetaToken(admin, connection)
    : await refreshGoogleToken(admin, connection);
  const selected = (await listProviderAccounts(admin, platform, freshConnection)).find((item) => String(item.id) === externalId);
  if (!selected) throw new Error("A conta não está disponível na autorização central da Axon.");

  const { data, error } = await admin.from("axon_client_ad_accounts").upsert({
    agency_id: agencyId,
    client_id: clientId,
    connection_id: connectionId,
    platform,
    external_account_id: externalId,
    external_account_name: String(selected.name || input.external_account_name || externalId),
    external_manager_account_id: platform === "google_ads"
      ? (typeof selected.manager_customer_id === "string" ? selected.manager_customer_id : null)
      : (String(connection.external_manager_account_id || "") || null),
    account_currency: String(selected.currency || "BRL").slice(0, 3),
    account_timezone: String(selected.timezone || "") || null,
    status: selected.status === "active" ? "active" : "paused",
    last_sync_error_code: null,
    last_sync_error_at: null,
    created_by: userId,
    updated_at: new Date().toISOString()
  }, { onConflict: "agency_id,platform,external_account_id" })
    .select("id,agency_id,client_id,platform,external_account_id,external_account_name,status,last_synced_at")
    .single();
  if (error) throw new Error("Não foi possível vincular a conta de anúncios.");
  return data as Json;
}

async function syncMetaAccount(
  admin: ReturnType<typeof createClient>,
  account: Json,
  connection: Json,
  startDate: string,
  endDate: string,
  syncKind: string
) {
  const externalAccountId = cleanAccountId(String(account.external_account_id));
  const graphToken = String(connection.access_token || "");
  const agencyId = String(account.agency_id);
  const clientId = String(account.client_id);
  const accountIdDb = String(account.id);

  const { data: run, error: runError } = await admin.from("axon_client_ad_sync_runs").insert({
    agency_id: agencyId,
    client_id: clientId,
    ad_account_id: accountIdDb,
    platform: "meta_ads",
    sync_kind: syncKind,
    period_start: startDate,
    period_end: endDate,
    status: "running",
    started_at: new Date().toISOString()
  }).select("id").single();
  if (runError || !run) throw new Error("Não foi possível iniciar o registro de sincronização.");
  const runId = String(run.id);

  try {
    const campaigns = await graphAll("act_" + externalAccountId + "/campaigns", graphToken, {
      fields: "id,name,objective,status,effective_status,start_time,stop_time,adsets.limit(100){id,optimization_goal,destination_type,promoted_object}",
      limit: "200"
    });
    const linkByExternalId = new Map<string, Json>();

    for (const externalCampaign of campaigns) {
      const externalCampaignId = String(externalCampaign.id || "");
      if (!externalCampaignId) continue;
      const status = campaignStatus(externalCampaign.status, externalCampaign.effective_status);
      const { data: existingLink } = await admin.from("axon_client_ad_campaign_links")
        .select("id,campaign_id")
        .eq("ad_account_id", accountIdDb)
        .eq("external_campaign_id", externalCampaignId)
        .maybeSingle();

      let internalCampaignId = existingLink?.campaign_id ? String(existingLink.campaign_id) : "";
      const adsetsEnvelope = externalCampaign.adsets as Json | undefined;
      const adsets = Array.isArray(adsetsEnvelope?.data) ? adsetsEnvelope.data as Json[] : [];
      const optimizationGoals = Array.from(new Set(adsets.map((adset) =>
        typeof adset.optimization_goal === "string" ? adset.optimization_goal : ""
      ).filter(Boolean)));
      const destinationTypes = Array.from(new Set(adsets.map((adset) =>
        typeof adset.destination_type === "string" ? adset.destination_type : ""
      ).filter(Boolean)));
      let profileOverride: string | null = null;
      if (internalCampaignId) {
        const { data: currentCampaign } = await admin.from("axon_client_campaigns")
          .select("metric_profile_override")
          .eq("id", internalCampaignId)
          .eq("agency_id", agencyId)
          .eq("client_id", clientId)
          .maybeSingle();
        profileOverride = typeof currentCampaign?.metric_profile_override === "string"
          ? currentCampaign.metric_profile_override : null;
      }
      const objective = String(externalCampaign.objective || "");
      const metricProfile = inferMetricProfile(objective, optimizationGoals, destinationTypes, profileOverride);
      const mainOptimizationGoal = optimizationGoals.length === 1 ? optimizationGoals[0]
        : optimizationGoals.length > 1 ? "MULTIPLE" : null;
      const mainDestinationType = destinationTypes.length === 1 ? destinationTypes[0]
        : destinationTypes.length > 1 ? "MULTIPLE" : null;
      const campaignPayload = {
        agency_id: agencyId,
        client_id: clientId,
        name: String(externalCampaign.name || ("Campanha " + externalCampaignId)).slice(0, 160),
        channel: "Meta Ads",
        objective: objective || "Meta Ads",
        optimization_goal: mainOptimizationGoal,
        destination_type: mainDestinationType,
        metric_profile: metricProfile,
        status,
        start_date: typeof externalCampaign.start_time === "string" ? externalCampaign.start_time.slice(0, 10) : null,
        end_date: typeof externalCampaign.stop_time === "string" ? externalCampaign.stop_time.slice(0, 10) : null,
        created_by: null,
        updated_at: new Date().toISOString()
      };

      if (internalCampaignId) {
        const { error: updateError } = await admin.from("axon_client_campaigns")
          .update(campaignPayload)
          .eq("id", internalCampaignId)
          .eq("agency_id", agencyId)
          .eq("client_id", clientId);
        if (updateError) throw new Error("Não foi possível atualizar uma campanha vinculada.");
      } else {
        const { data: created, error: createError } = await admin.from("axon_client_campaigns")
          .insert(campaignPayload)
          .select("id")
          .single();
        if (createError || !created) throw new Error("Não foi possível criar a campanha importada no Axon.");
        internalCampaignId = String(created.id);
      }

      const { data: link, error: linkError } = await admin.from("axon_client_ad_campaign_links").upsert({
        ad_account_id: accountIdDb,
        agency_id: agencyId,
        client_id: clientId,
        campaign_id: internalCampaignId,
        external_campaign_id: externalCampaignId,
        external_campaign_name: String(externalCampaign.name || externalCampaignId).slice(0, 160),
        external_status: String(externalCampaign.effective_status || externalCampaign.status || ""),
        objective,
        optimization_goals: optimizationGoals,
        destination_types: destinationTypes,
        metric_profile: metricProfile,
        last_seen_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }, { onConflict: "ad_account_id,external_campaign_id" })
        .select("id,campaign_id")
        .single();
      if (linkError || !link) throw new Error("Não foi possível associar a campanha importada.");
      linkByExternalId.set(externalCampaignId, { id: link.id, campaign_id: link.campaign_id, objective, optimization_goal: mainOptimizationGoal, metric_profile: metricProfile });
    }

    const insights = await graphAll("act_" + externalAccountId + "/insights", graphToken, {
      level: "campaign",
      time_increment: "1",
      time_range: JSON.stringify({ since: startDate, until: endDate }),
      fields: "account_id,account_currency,campaign_id,campaign_name,date_start,date_stop,spend,impressions,reach,clicks,actions,action_values,frequency,inline_link_clicks,inline_post_engagement,instagram_profile_follow,instagram_profile_visits,video_thruplay_watched_actions",
      limit: "500"
    });

    let rowsUpserted = 0;
    for (const item of insights) {
      const externalCampaignId = String(item.campaign_id || "");
      const link = linkByExternalId.get(externalCampaignId);
      if (!link || typeof item.date_start !== "string") continue;

      const actions = Array.isArray(item.actions) ? item.actions : [];
      const actionValues = Array.isArray(item.action_values) ? item.action_values : [];
      const spend = Number(item.spend || 0);
      const impressions = Number(item.impressions || 0);
      const reach = Number(item.reach || 0);
      const clicks = Number(item.clicks || 0);
      const leads = actionTotal(actions, LEAD_ACTION_TYPES);
      // Prefer one canonical purchase type so roll-up/event aliases are not summed together.
      const purchaseActionOrder = ["omni_purchase", "offsite_conversion.fb_pixel_purchase", "onsite_conversion.purchase", "purchase"];
      const conversions = firstActionTotal(actions, purchaseActionOrder);
      const conversionValue = firstActionValueTotal(actionValues, purchaseActionOrder);
      const instagramProfileFollows = numericStat(item.instagram_profile_follow) ||
        firstActionTotal(actions, ["instagram_profile_follow","onsite_conversion.instagram_profile_follow"]);
      const instagramProfileVisits = numericStat(item.instagram_profile_visits) ||
        firstActionTotal(actions, ["instagram_profile_visit","instagram_profile_visits"]);
      const postEngagements = numericStat(item.inline_post_engagement) ||
        firstActionTotal(actions, ENGAGEMENT_ACTION_TYPES);
      const messagingConversations = firstActionTotal(actions, MESSAGE_ACTION_TYPES);
      const landingPageViews = firstActionTotal(actions, LANDING_ACTION_TYPES);
      const linkClicks = numericStat(item.inline_link_clicks) ||
        firstActionTotal(actions, ["link_click","outbound_click"]);
      const thruplays = actionListTotal(item.video_thruplay_watched_actions);
      const videoViews = firstActionTotal(actions, ["video_view"]);
      const frequency = item.frequency == null ? null : numericStat(item.frequency);
      const currency = String(item.account_currency || account.account_currency || "BRL").slice(0, 3);
      const metricProfile = String(link.metric_profile || "other");
      const metricSet = {
        spend, impressions, reach, clicks,
        instagram_profile_follows: instagramProfileFollows,
        instagram_profile_visits: instagramProfileVisits,
        post_engagements: postEngagements,
        messaging_conversations: messagingConversations,
        website_leads: leads,
        landing_page_views: landingPageViews,
        video_views: videoViews,
        link_clicks: linkClicks,
        purchases: conversions,
        thruplays
      };
      const primary = primaryResult(metricProfile, metricSet);
      const costPerResult = metricProfile === "awareness"
        ? (impressions > 0 ? spend / impressions * 1000 : null)
        : (primary.value > 0 ? spend / primary.value : null);
      const optimizationGoal = typeof link.optimization_goal === "string" ? link.optimization_goal : null;
      const resultBreakdown = {
        instagram_profile_follows: instagramProfileFollows,
        instagram_profile_visits: instagramProfileVisits,
        post_engagements: postEngagements,
        messaging_conversations: messagingConversations,
        website_leads: leads,
        purchases: conversions,
        landing_page_views: landingPageViews,
        link_clicks: linkClicks,
        video_views: videoViews,
        thruplays,
        actions,
        action_values: actionValues
      };

      const dailyMetric = {
        ad_account_id: accountIdDb,
        agency_id: agencyId,
        client_id: clientId,
        campaign_link_id: String(link.id),
        external_campaign_id: externalCampaignId,
        metric_date: String(item.date_start),
        spend, impressions, reach, clicks, leads, conversions,
        conversion_value: conversionValue,
        objective: String(link.objective || ""),
        optimization_goal: optimizationGoal,
        metric_profile: metricProfile,
        primary_result_type: primary.type,
        primary_result_value: primary.value,
        cost_per_result: costPerResult,
        instagram_profile_follows: instagramProfileFollows,
        instagram_profile_visits: instagramProfileVisits,
        post_engagements: postEngagements,
        messaging_conversations: messagingConversations,
        website_leads: leads,
        landing_page_views: landingPageViews,
        video_views: videoViews,
        link_clicks: linkClicks,
        frequency,
        result_breakdown: resultBreakdown,
        ctr: impressions > 0 ? clicks / impressions * 100 : null,
        cpc: clicks > 0 ? spend / clicks : null,
        cpm: impressions > 0 ? spend / impressions * 1000 : null,
        currency,
        action_breakdown: { actions, action_values: actionValues },
        synced_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      const { error: metricError } = await admin.from("axon_client_ad_daily_metrics")
        .upsert(dailyMetric, { onConflict: "ad_account_id,external_campaign_id,metric_date" });
      if (metricError) throw new Error("Não foi possível salvar uma métrica diária.");

      const snapshot = {
        agency_id: agencyId,
        client_id: clientId,
        campaign_id: String(link.campaign_id),
        source: "meta_ads",
        period_start: String(item.date_start),
        period_end: String(item.date_start),
        spend, impressions, reach, clicks, leads, conversions,
        conversion_value: conversionValue,
        metric_profile: metricProfile,
        objective: String(link.objective || ""),
        optimization_goal: optimizationGoal,
        primary_result_type: primary.type,
        primary_result_value: primary.value,
        cost_per_result: costPerResult,
        instagram_profile_follows: instagramProfileFollows,
        instagram_profile_visits: instagramProfileVisits,
        post_engagements: postEngagements,
        messaging_conversations: messagingConversations,
        website_leads: leads,
        landing_page_views: landingPageViews,
        video_views: videoViews,
        link_clicks: linkClicks,
        frequency,
        result_breakdown: resultBreakdown,
        currency,
        notes: "Sincronizado automaticamente pela Meta Marketing API. Métricas específicas conforme o objetivo da campanha."
      };
      const { error: snapshotError } = await admin.from("axon_client_performance_snapshots")
        .upsert(snapshot, {
          onConflict: "agency_id,client_id,campaign_id,source,period_start,period_end"
        });
      if (snapshotError) throw new Error("Não foi possível atualizar o histórico de performance do portal.");
      rowsUpserted += 1;
    }

    const { error: accountUpdateError } = await admin.from("axon_client_ad_accounts")
      .update({
        last_synced_at: new Date().toISOString(),
        last_sync_error_code: null,
        last_sync_error_at: null,
        status: account.status === "paused" ? "paused" : "active",
        updated_at: new Date().toISOString()
      })
      .eq("id", accountIdDb);
    if (accountUpdateError) throw new Error("Não foi possível atualizar o estado da conta.");

    await admin.from("axon_client_ad_sync_runs").update({
      status: "success",
      campaigns_seen: campaigns.length,
      rows_upserted: rowsUpserted,
      finished_at: new Date().toISOString()
    }).eq("id", runId);

    return { campaigns_seen: campaigns.length, rows_upserted: rowsUpserted, period_start: startDate, period_end: endDate };
  } catch (error) {
    const safeCode = error instanceof Error ? error.message.slice(0, 180) : "sync_failed";
    await admin.from("axon_client_ad_sync_runs").update({
      status: "failed",
      error_code: safeCode,
      finished_at: new Date().toISOString()
    }).eq("id", runId);
    await admin.from("axon_client_ad_accounts").update({
      status: "error",
      last_sync_error_code: safeCode,
      last_sync_error_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }).eq("id", accountIdDb);
    throw error;
  }
}


function googleCampaignStatus(value: unknown) {
  const status = String(value || "").toUpperCase();
  if (status === "PAUSED") return "paused";
  if (status === "REMOVED") return "cancelled";
  return "active";
}

async function syncGoogleAccount(
  admin: ReturnType<typeof createClient>,
  account: Json,
  connection: Json,
  startDate: string,
  endDate: string,
  syncKind: string
) {
  const customerId = cleanAccountId(String(account.external_account_id || ""));
  const managerCustomerId = typeof account.external_manager_account_id === "string"
    ? cleanAccountId(account.external_manager_account_id)
    : "";
  const agencyId = String(account.agency_id);
  const clientId = String(account.client_id);
  const accountIdDb = String(account.id);
  const accessToken = String(connection.access_token || "");
  const loginCustomerId = managerCustomerId || null;

  const { data: run, error: runError } = await admin.from("axon_client_ad_sync_runs").insert({
    agency_id: agencyId,
    client_id: clientId,
    ad_account_id: accountIdDb,
    platform: "google_ads",
    sync_kind: syncKind,
    period_start: startDate,
    period_end: endDate,
    status: "running",
    started_at: new Date().toISOString()
  }).select("id").single();
  if (runError || !run) throw new Error("Não foi possível iniciar o registro de sincronização Google Ads.");
  const runId = String(run.id);

  try {
    const campaigns = await googleAdsSearch(
      accessToken,
      customerId,
      "SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type FROM campaign WHERE campaign.status != 'REMOVED'",
      loginCustomerId
    );
    // Campaign conversion goals describe the campaign setup, not just events that happened in a day.
    const conversionGoalRows = await googleAdsSearch(
      accessToken,
      customerId,
      "SELECT campaign.id, campaign_conversion_goal.category, campaign_conversion_goal.origin, campaign_conversion_goal.biddable FROM campaign_conversion_goal",
      loginCustomerId
    );
    const goalsByCampaign = new Map<string, string[]>();
    for (const goalRow of conversionGoalRows) {
      const goalCampaign = goalRow.campaign as Json | undefined;
      const goal = goalRow.campaignConversionGoal as Json | undefined;
      const campaignId = String(goalCampaign?.id || "");
      const category = String(goal?.category || "").toUpperCase();
      if (!campaignId || !category || goal?.biddable === false) continue;
      const currentGoals = goalsByCampaign.get(campaignId) || [];
      if (!currentGoals.includes(category)) currentGoals.push(category);
      goalsByCampaign.set(campaignId, currentGoals);
    }
    const linkByExternalId = new Map<string, Json>();

    for (const row of campaigns) {
      const campaign = row.campaign as Json | undefined;
      const externalCampaignId = String(campaign?.id || "");
      if (!campaign || !externalCampaignId) continue;
      const name = String(campaign.name || ("Campanha " + externalCampaignId)).slice(0, 160);
      const status = googleCampaignStatus(campaign.status);
      const { data: existingLink } = await admin.from("axon_client_ad_campaign_links")
        .select("id,campaign_id")
        .eq("ad_account_id", accountIdDb)
        .eq("external_campaign_id", externalCampaignId)
        .maybeSingle();

      let internalCampaignId = existingLink?.campaign_id ? String(existingLink.campaign_id) : "";
      let profileOverride: string | null = null;
      if (internalCampaignId) {
        const { data: currentCampaign } = await admin.from("axon_client_campaigns")
          .select("metric_profile_override")
          .eq("id", internalCampaignId)
          .eq("agency_id", agencyId)
          .eq("client_id", clientId)
          .maybeSingle();
        profileOverride = typeof currentCampaign?.metric_profile_override === "string"
          ? currentCampaign.metric_profile_override : null;
      }
      const objective = String(campaign.advertisingChannelType || "Google Ads");
      const optimizationGoals = goalsByCampaign.get(externalCampaignId) || [];
      const metricProfile = googleGoalMetricProfile(optimizationGoals, objective, profileOverride);
      const optimizationGoal = optimizationGoals.length ? optimizationGoals.join(", ") : null;
      const campaignPayload = {
        agency_id: agencyId,
        client_id: clientId,
        name,
        channel: "Google Ads",
        objective,
        metric_profile: metricProfile,
        optimization_goal: optimizationGoal,
        destination_type: null,
        status,
        created_by: null,
        updated_at: new Date().toISOString()
      };

      if (internalCampaignId) {
        const { error: updateError } = await admin.from("axon_client_campaigns")
          .update(campaignPayload)
          .eq("id", internalCampaignId)
          .eq("agency_id", agencyId)
          .eq("client_id", clientId);
        if (updateError) throw new Error("Não foi possível atualizar uma campanha Google Ads vinculada.");
      } else {
        const { data: created, error: createError } = await admin.from("axon_client_campaigns")
          .insert(campaignPayload)
          .select("id")
          .single();
        if (createError || !created) throw new Error("Não foi possível criar uma campanha Google Ads no Axon.");
        internalCampaignId = String(created.id);
      }

      const { data: link, error: linkError } = await admin.from("axon_client_ad_campaign_links").upsert({
        ad_account_id: accountIdDb,
        agency_id: agencyId,
        client_id: clientId,
        campaign_id: internalCampaignId,
        external_campaign_id: externalCampaignId,
        external_campaign_name: name,
        external_status: String(campaign.status || ""),
        objective,
        optimization_goals: optimizationGoals,
        destination_types: [],
        metric_profile: metricProfile,
        last_seen_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }, { onConflict: "ad_account_id,external_campaign_id" })
        .select("id,campaign_id")
        .single();
      if (linkError || !link) throw new Error("Não foi possível associar uma campanha Google Ads importada.");
      linkByExternalId.set(externalCampaignId, { id: link.id, campaign_id: link.campaign_id, objective, optimization_goal: optimizationGoal, metric_profile: metricProfile });
    }

    const dateFilter = "segments.date BETWEEN '" + startDate + "' AND '" + endDate + "'";
    const dailyRows = await googleAdsSearch(
      accessToken,
      customerId,
      "SELECT campaign.id, segments.date, metrics.cost_micros, metrics.impressions, metrics.unique_users, metrics.clicks FROM campaign WHERE " + dateFilter + " AND campaign.status != 'REMOVED'",
      loginCustomerId
    );
    const categories = [
      "CONTACT", "CONVERTED_LEAD", "IMPORTED_LEAD", "MESSAGE_LEAD",
      "QUALIFIED_LEAD", "PHONE_CALL_LEAD", "REQUEST_QUOTE",
      "SUBMIT_LEAD_FORM", "PURCHASE"
    ];
    const conversionRows = await googleAdsSearch(
      accessToken,
      customerId,
      "SELECT campaign.id, segments.date, segments.conversion_action_category, metrics.conversions, metrics.conversions_value FROM campaign WHERE " +
        dateFilter + " AND segments.conversion_action_category IN (" +
        categories.map((category) => "'" + category + "'").join(", ") + ")",
      loginCustomerId
    );
    const conversionByKey = new Map<string, { leads: number; conversations: number; purchases: number; purchaseValue: number; breakdown: Json[] }>();
    for (const row of conversionRows) {
      const campaign = row.campaign as Json | undefined;
      const segments = row.segments as Json | undefined;
      const metrics = row.metrics as Json | undefined;
      const id = String(campaign?.id || "");
      const date = String(segments?.date || "");
      const category = String(segments?.conversionActionCategory || "").toUpperCase();
      if (!id || !validDate(date)) continue;
      const key = id + ":" + date;
      const aggregate = conversionByKey.get(key) || { leads: 0, conversations: 0, purchases: 0, purchaseValue: 0, breakdown: [] };
      const count = Number(metrics?.conversions || 0);
      const value = Number(metrics?.conversionsValue || 0);
      if (category === "MESSAGE_LEAD") {
        aggregate.conversations += Number.isFinite(count) ? count : 0;
      } else if (["CONTACT", "CONVERTED_LEAD", "IMPORTED_LEAD", "QUALIFIED_LEAD", "PHONE_CALL_LEAD", "REQUEST_QUOTE", "SUBMIT_LEAD_FORM"].includes(category)) {
        aggregate.leads += Number.isFinite(count) ? count : 0;
      } else if (category === "PURCHASE") {
        aggregate.purchases += Number.isFinite(count) ? count : 0;
        aggregate.purchaseValue += Number.isFinite(value) ? value : 0;
      }
      aggregate.breakdown.push({ category, conversions: count, conversion_value: value });
      conversionByKey.set(key, aggregate);
    }

    let rowsUpserted = 0;
    for (const row of dailyRows) {
      const campaign = row.campaign as Json | undefined;
      const segments = row.segments as Json | undefined;
      const metrics = row.metrics as Json | undefined;
      const externalCampaignId = String(campaign?.id || "");
      const metricDate = String(segments?.date || "");
      const link = linkByExternalId.get(externalCampaignId);
      if (!link || !validDate(metricDate)) continue;
      const aggregate = conversionByKey.get(externalCampaignId + ":" + metricDate) || {
        leads: 0, conversations: 0, purchases: 0, purchaseValue: 0, breakdown: []
      };
      const spend = Number(metrics?.costMicros || 0) / 1000000;
      const impressions = Number(metrics?.impressions || 0);
      const reach = Number(metrics?.uniqueUsers || 0);
      const clicks = Number(metrics?.clicks || 0);
      // Integer summary columns remain compatible; primary_result_value preserves fractional credit.
      const leadsRaw = Math.max(0, aggregate.leads);
      const conversationsRaw = Math.max(0, aggregate.conversations);
      const purchasesRaw = Math.max(0, aggregate.purchases);
      const leads = Math.round(leadsRaw);
      const conversations = Math.round(conversationsRaw);
      const conversions = Math.round(purchasesRaw);
      const conversionValue = Math.max(0, aggregate.purchaseValue);
      const currency = String(account.account_currency || "BRL").slice(0, 3);
      // Keep the campaign's reporting profile stable; do not infer it from daily conversions.
      const metricProfile = String(link.metric_profile || "other");
      const metricSet = {
        spend, impressions, reach, clicks,
        instagram_profile_follows: 0, instagram_profile_visits: 0,
        post_engagements: 0, messaging_conversations: conversationsRaw,
        website_leads: leadsRaw, landing_page_views: 0,
        video_views: 0, link_clicks: clicks, purchases: purchasesRaw, thruplays: 0
      };
      const primary = primaryResult(metricProfile, metricSet);
      const costPerResult = primary.value > 0 ? spend / primary.value : null;
      const resultBreakdown = { conversion_categories: aggregate.breakdown };
      const dailyMetric = {
        ad_account_id: accountIdDb,
        agency_id: agencyId,
        client_id: clientId,
        campaign_link_id: String(link.id),
        external_campaign_id: externalCampaignId,
        metric_date: metricDate,
        spend: Math.max(0, spend),
        impressions: Math.max(0, Math.round(impressions)),
        reach: Math.max(0, Math.round(reach)),
        clicks: Math.max(0, Math.round(clicks)),
        leads,
        conversions,
        conversion_value: conversionValue,
        objective: String(link.objective || ""),
        optimization_goal: typeof link.optimization_goal === "string" ? link.optimization_goal : null,
        metric_profile: metricProfile,
        primary_result_type: primary.type,
        primary_result_value: primary.value,
        cost_per_result: costPerResult,
        instagram_profile_follows: 0,
        instagram_profile_visits: 0,
        post_engagements: 0,
        messaging_conversations: conversations,
        website_leads: leads,
        landing_page_views: 0,
        video_views: 0,
        link_clicks: clicks,
        frequency: null,
        result_breakdown: resultBreakdown,
        ctr: impressions > 0 ? clicks / impressions * 100 : null,
        cpc: clicks > 0 ? spend / clicks : null,
        cpm: impressions > 0 ? spend / impressions * 1000 : null,
        currency,
        action_breakdown: resultBreakdown,
        synced_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      const { error: metricError } = await admin.from("axon_client_ad_daily_metrics")
        .upsert(dailyMetric, { onConflict: "ad_account_id,external_campaign_id,metric_date" });
      if (metricError) throw new Error("Não foi possível salvar uma métrica diária Google Ads.");

      const snapshot = {
        agency_id: agencyId,
        client_id: clientId,
        campaign_id: String(link.campaign_id),
        source: "google_ads",
        period_start: metricDate,
        period_end: metricDate,
        spend: Math.max(0, spend),
        impressions: Math.max(0, Math.round(impressions)),
        reach: Math.max(0, Math.round(reach)),
        clicks: Math.max(0, Math.round(clicks)),
        leads,
        conversions,
        conversion_value: conversionValue,
        metric_profile: metricProfile,
        objective: String(link.objective || ""),
        optimization_goal: typeof link.optimization_goal === "string" ? link.optimization_goal : null,
        primary_result_type: primary.type,
        primary_result_value: primary.value,
        cost_per_result: costPerResult,
        instagram_profile_follows: 0,
        instagram_profile_visits: 0,
        post_engagements: 0,
        messaging_conversations: conversations,
        website_leads: leads,
        landing_page_views: 0,
        video_views: 0,
        link_clicks: clicks,
        frequency: null,
        result_breakdown: resultBreakdown,
        currency,
        notes: "Sincronizado automaticamente pela Google Ads API, com resultados classificados por objetivo."
      };
      const { error: snapshotError } = await admin.from("axon_client_performance_snapshots")
        .upsert(snapshot, { onConflict: "agency_id,client_id,campaign_id,source,period_start,period_end" });
      if (snapshotError) throw new Error("Não foi possível atualizar o histórico de performance do portal.");
      rowsUpserted += 1;
    }

    const { error: accountUpdateError } = await admin.from("axon_client_ad_accounts")
      .update({
        last_synced_at: new Date().toISOString(),
        last_sync_error_code: null,
        last_sync_error_at: null,
        status: account.status === "paused" ? "paused" : "active",
        updated_at: new Date().toISOString()
      })
      .eq("id", accountIdDb);
    if (accountUpdateError) throw new Error("Não foi possível atualizar o estado da conta Google Ads.");

    await admin.from("axon_client_ad_sync_runs").update({
      status: "success",
      campaigns_seen: campaigns.length,
      rows_upserted: rowsUpserted,
      finished_at: new Date().toISOString()
    }).eq("id", runId);

    return {
      campaigns_seen: campaigns.length,
      rows_upserted: rowsUpserted,
      period_start: startDate,
      period_end: endDate
    };
  } catch (error) {
    const safeCode = error instanceof Error ? error.message.slice(0, 180) : "google_sync_failed";
    await admin.from("axon_client_ad_sync_runs").update({
      status: "failed",
      error_code: safeCode,
      finished_at: new Date().toISOString()
    }).eq("id", runId);
    await admin.from("axon_client_ad_accounts").update({
      status: "error",
      last_sync_error_code: safeCode,
      last_sync_error_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }).eq("id", accountIdDb);
    throw error;
  }
}


function constantTimeSecretMatch(received: string, expected: string) {
  const left = new TextEncoder().encode(received);
  const right = new TextEncoder().encode(expected);
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index] ^ right[index];
  return difference === 0;
}

async function runScheduledAdsSync(req: Request, origin: string | null, payload: Json = {}) {
  const supabaseUrl = requireEnv("SUPABASE_URL");
  const serviceRoleKey = requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const receivedSecret = req.headers.get("x-axon-cron-secret") || "";
  const { data: expectedSecret, error: secretError } = await admin.rpc("axon_client_ads_get_cron_secret");
  if (secretError || typeof expectedSecret !== "string" ||
      !constantTimeSecretMatch(receivedSecret, expectedSecret)) {
    return json({ error: "Execução agendada não autorizada." }, 401, origin);
  }

  let accountsQuery = admin
    .from("axon_client_ad_accounts")
    .select("*")
    .not("connection_id", "is", null)
    .in("platform", ["meta_ads", "google_ads"])
    .in("status", ["active", "paused", "error"])
    .order("last_synced_at", { ascending: true, nullsFirst: true })
    .limit(25);
  const requestedAccountIds = Array.isArray(payload.account_ids)
    ? payload.account_ids.map((value) => String(value)).filter((value) => /^[0-9a-f-]{36}$/i.test(value)).slice(0, 10)
    : [];
  if (requestedAccountIds.length) accountsQuery = accountsQuery.in("id", requestedAccountIds);
  const { data: accounts, error: accountsError } = await accountsQuery;

  if (accountsError) {
    console.error("Axon Ads scheduled sync: failed to load linked accounts.");
    return json({ error: "Não foi possível carregar as contas vinculadas." }, 500, origin);
  }

  const results: Json[] = [];
  for (const account of accounts || []) {
    const accountId = String(account.id);
    const agencyId = String(account.agency_id);
    try {
      const recentCutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const { data: activeRuns, error: activeRunError } = await admin
        .from("axon_client_ad_sync_runs")
        .select("id")
        .eq("ad_account_id", accountId)
        .eq("status", "running")
        .gte("created_at", recentCutoff)
        .limit(1);
      if (activeRunError) throw new Error("Não foi possível verificar uma sincronização em andamento.");
      if (activeRuns?.length) {
        results.push({ account_id: accountId, ok: true, skipped: "sync_already_running" });
        continue;
      }

      const connection = await getConnection(admin, String(account.connection_id), agencyId);
      const fresh = account.platform === "meta_ads"
        ? await refreshMetaToken(admin, connection)
        : await refreshGoogleToken(admin, connection);
      const initialImport = !account.last_synced_at;
      const requestedDays = Number(payload.period_days);
      const periodDays = Number.isInteger(requestedDays) && requestedDays >= 1 && requestedDays <= 180
        ? requestedDays : initialImport ? 90 : 7;
      const startDate = dateOffset(periodDays - 1);
      const endDate = dateOffset(0);
      const syncKind = initialImport ? "initial_backfill" : "incremental";
      const result = account.platform === "meta_ads"
        ? await syncMetaAccount(admin, account as Json, fresh, startDate, endDate, syncKind)
        : await syncGoogleAccount(admin, account as Json, fresh, startDate, endDate, syncKind);

      results.push({ account_id: accountId, platform: account.platform, ok: true, ...result });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message.slice(0, 180) : "scheduled_sync_failed";
      await admin.from("axon_client_ad_accounts").update({
        status: "error",
        last_sync_error_code: message,
        last_sync_error_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }).eq("id", accountId).eq("agency_id", agencyId);
      console.error("Axon Ads scheduled sync failed", { accountId, message });
      results.push({ account_id: accountId, platform: account.platform, ok: false, error: message });
    }
  }

  const succeeded = results.filter((item) => item.ok === true && !item.skipped).length;
  const failed = results.filter((item) => item.ok === false).length;
  const skipped = results.filter((item) => Boolean(item.skipped)).length;
  return json({
    ok: true,
    scheduled: true,
    total: results.length,
    succeeded,
    failed,
    skipped,
    results
  }, 200, origin);
}

async function handle(req: Request) {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") return json({ ok: true }, 200, origin);

  const url = new URL(req.url);
  if (req.method === "GET" && url.pathname.endsWith("/axon-client-ads/callback")) {
    if (url.searchParams.has("error")) return safeRedirect({ ads_connection: "error", reason: "provider_denied" });
    try {
      return await oauthCallback(req);
    } catch {
      return safeRedirect({ ads_connection: "error", reason: "callback_failed" });
    }
  }

  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405, origin);

  try {
    const payload = await req.json().catch(() => ({})) as Json;
    const action = String(payload.action || "");
    if (action === "scheduled_sync") return await runScheduledAdsSync(req, origin, payload);

    const { admin, userDb, userId, supabaseUrl } = await createClients(req);
    if (!userDb || !userId) throw new Error("Sessão não autenticada.");
    const agencyId = String(payload.agency_id || "");
    if (!agencyId) throw new Error("Agência não informada.");
    await requireAgencyAdmin(userDb, agencyId);

    if (action === "app_status") {
      const platform = assertPlatform(payload.platform);
      try {
        await getAppCredentials(admin, platform);
        return json({ ok: true, configured: true }, 200, origin);
      } catch {
        return json({ ok: true, configured: false }, 200, origin);
      }
    }

    if (action === "configure_app_credentials") {
      const platform = assertPlatform(payload.platform);
      const clientId = typeof payload.client_id === "string" ? payload.client_id.trim() : "";
      const clientSecret = typeof payload.client_secret === "string" ? payload.client_secret.trim() : "";
      if (clientId.length < 8 || clientId.length > 500 || clientSecret.length < 12 || clientSecret.length > 2000) {
        throw new Error("Informe um App ID e um App Secret válidos.");
      }
      const prefix = platform === "meta_ads" ? "axon_ads_meta_" : "axon_ads_google_";
      const { error: idError } = await admin.rpc("axon_client_ads_vault_put", {
        p_name: prefix + "client_id",
        p_secret: clientId,
        p_description: platform + " OAuth client ID"
      });
      if (idError) throw new Error("Não foi possível salvar o identificador da integração no Vault.");
      const { error: secretError } = await admin.rpc("axon_client_ads_vault_put", {
        p_name: prefix + "client_secret",
        p_secret: clientSecret,
        p_description: platform + " OAuth client secret"
      });
      if (secretError) throw new Error("Não foi possível salvar o segredo da integração no Vault.");
      return json({ ok: true, configured: true }, 200, origin);
    }

    if (action === "start_oauth") {
      const platform = assertPlatform(payload.platform);
      return json({ ok: true, auth_url: await createOAuthUrl(admin, agencyId, userId, platform, supabaseUrl) }, 200, origin);
    }

    if (action === "list_connections") {
      return json({ ok: true, connections: await listConnections(admin, agencyId) }, 200, origin);
    }

    if (action === "discover_accounts") {
      const connection = await getConnection(admin, String(payload.connection_id || ""), agencyId);
      const platform = assertPlatform(connection.platform);
      const fresh = platform === "meta_ads"
        ? await refreshMetaToken(admin, connection)
        : await refreshGoogleToken(admin, connection);
      return json({ ok: true, platform, accounts: await listProviderAccounts(admin, platform, fresh) }, 200, origin);
    }

    if (action === "link_account") {
      const linked = await linkAccount(admin, userId, agencyId, payload);
      return json({ ok: true, account: linked }, 200, origin);
    }

    if (action === "list_linked_accounts") {
      const { data, error } = await admin.from("axon_client_ad_accounts")
        .select("id,client_id,connection_id,platform,external_account_id,external_account_name,account_currency,status,last_synced_at,last_sync_error_code")
        .eq("agency_id", agencyId)
        .order("created_at", { ascending: false });
      if (error) throw new Error("Não foi possível carregar as contas vinculadas.");
      return json({ ok: true, accounts: data || [] }, 200, origin);
    }

    if (action === "sync_account") {
      const { data: account, error } = await admin.from("axon_client_ad_accounts")
        .select("*")
        .eq("id", String(payload.account_id || ""))
        .eq("agency_id", agencyId)
        .single();
      if (error || !account) throw new Error("Conta vinculada não encontrada nesta agência.");
      const connection = await getConnection(admin, String(account.connection_id), agencyId);
      const fresh = account.platform === "meta_ads"
        ? await refreshMetaToken(admin, connection)
        : await refreshGoogleToken(admin, connection);
      const defaultDays = account.last_synced_at ? 7 : 90;
      const periodDays = requestedPeriodDays(payload.period_days, defaultDays);
      const startDate = validDate(payload.period_start) ? payload.period_start : dateOffset(periodDays - 1);
      const endDate = validDate(payload.period_end) ? payload.period_end : dateOffset(0);
      const syncKind = account.last_synced_at ? "incremental" : "initial_backfill";
      const result = account.platform === "meta_ads"
        ? await syncMetaAccount(admin, account as Json, fresh, startDate, endDate, syncKind)
        : await syncGoogleAccount(admin, account as Json, fresh, startDate, endDate, syncKind);
      return json({ ok: true, result }, 200, origin);
    }

    if (action === "sync_all") {
      const { data: accounts, error } = await admin.from("axon_client_ad_accounts")
        .select("*")
        .eq("agency_id", agencyId)
        .in("platform", ["meta_ads", "google_ads"])
        .in("status", ["active", "paused", "error"])
        .limit(25);
      if (error) throw new Error("Não foi possível carregar as contas da agência.");
      const periodDays = requestedPeriodDays(payload.period_days, 30);
      const results: Json[] = [];
      for (const account of accounts || []) {
        try {
          const connection = await getConnection(admin, String(account.connection_id), agencyId);
          const fresh = account.platform === "meta_ads"
            ? await refreshMetaToken(admin, connection)
            : await refreshGoogleToken(admin, connection);
          const startDate = dateOffset(periodDays - 1);
          const endDate = dateOffset(0);
          const syncKind = account.last_synced_at ? "incremental" : "initial_backfill";
          const result = account.platform === "meta_ads"
            ? await syncMetaAccount(admin, account as Json, fresh, startDate, endDate, syncKind)
            : await syncGoogleAccount(admin, account as Json, fresh, startDate, endDate, syncKind);
          results.push({ account_id: account.id, ok: true, ...result });
        } catch (error) {
          results.push({ account_id: account.id, ok: false, error: error instanceof Error ? error.message.slice(0, 180) : "sync_failed" });
        }
      }
      return json({ ok: true, results }, 200, origin);
    }

    if (action === "manage_campaign") {
      const campaignId = String(payload.campaign_id || "");
      const operation = String(payload.operation || "");
      if (!campaignId || !["pause", "activate", "delete"].includes(operation)) {
        throw new Error("Campanha ou ação inválida.");
      }

      const { data: campaign, error: campaignError } = await admin.from("axon_client_campaigns")
        .select("id,agency_id,client_id,name,status")
        .eq("id", campaignId)
        .eq("agency_id", agencyId)
        .maybeSingle();
      if (campaignError || !campaign) throw new Error("Campanha não encontrada nesta agência.");

      const { data: link, error: linkError } = await admin.from("axon_client_ad_campaign_links")
        .select("id,ad_account_id,external_campaign_id")
        .eq("campaign_id", campaignId)
        .eq("agency_id", agencyId)
        .eq("client_id", campaign.client_id)
        .limit(1)
        .maybeSingle();
      if (linkError) throw new Error("Não foi possível consultar o vínculo da campanha.");

      let externalDeleted = false;
      let provider = "manual";
      let externalStatus = operation === "pause" ? "PAUSED" : operation === "activate" ? "ACTIVE" : "DELETED";

      if (link) {
        const { data: account, error: accountError } = await admin.from("axon_client_ad_accounts")
          .select("id,platform,connection_id,external_account_id")
          .eq("id", link.ad_account_id)
          .eq("agency_id", agencyId)
          .maybeSingle();
        if (accountError || !account) throw new Error("A conta de anúncios vinculada não foi encontrada.");
        if (account.platform !== "meta_ads") {
          throw new Error("Esta campanha está vinculada ao Google Ads. O controle direto de campanhas Google ainda não está disponível; nenhuma alteração foi feita.");
        }
        if (!account.connection_id) throw new Error("A conexão Meta desta conta foi removida. Reconecte a integração em Integrações.");

        const connection = await getConnection(admin, String(account.connection_id), agencyId);
        const fresh = await refreshMetaToken(admin, connection);
        const grantedScopes = Array.isArray(fresh.granted_scopes) ? fresh.granted_scopes.map(String) : [];
        if (!grantedScopes.includes("ads_management")) {
          throw new Error("A autorização Meta atual só permite leitura. Acesse Integrações, reconecte a Meta e aprove a permissão de gerenciamento (ads_management).");
        }

        const campaignUrl = new URL("https://graph.facebook.com/" + META_VERSION + "/" + String(link.external_campaign_id));
        campaignUrl.searchParams.set("access_token", String(fresh.access_token || ""));
        let providerResult: Json;
        if (operation === "delete") {
          providerResult = await readJson(await fetch(campaignUrl, { method: "DELETE" }));
          if (providerResult.success !== true) throw new Error("A Meta não confirmou a exclusão da campanha.");
          externalDeleted = true;
        } else {
          const form = new URLSearchParams({ status: externalStatus });
          providerResult = await readJson(await fetch(campaignUrl, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: form
          }));
          if (providerResult.success !== true && providerResult.id !== String(link.external_campaign_id)) {
            throw new Error("A Meta não confirmou a atualização do status da campanha.");
          }
        }

        const { error: linkUpdateError } = await admin.from("axon_client_ad_campaign_links")
          .update({ external_status: externalStatus, updated_at: new Date().toISOString() })
          .eq("id", link.id)
          .eq("agency_id", agencyId);
        if (linkUpdateError) throw new Error("A Meta confirmou a ação, mas o vínculo não foi atualizado no Axon. Sincronize a conta para corrigir.");
        provider = "meta_ads";
      }

      const internalStatus = operation === "pause" ? "paused" : operation === "activate" ? "active" : "cancelled";
      const { error: statusError } = await admin.from("axon_client_campaigns")
        .update({ status: internalStatus, updated_at: new Date().toISOString() })
        .eq("id", campaignId)
        .eq("agency_id", agencyId)
        .eq("client_id", campaign.client_id);
      if (statusError) throw new Error("A ação no provedor foi concluída, mas o status local não foi atualizado. Execute uma sincronização da conta.");

      return json({
        ok: true,
        campaign_id: campaignId,
        status: internalStatus,
        operation,
        provider,
        external_deleted: externalDeleted
      }, 200, origin);
    }

    if (action === "disconnect") {
      const connectionId = String(payload.connection_id || "");
      const connection = await getConnection(admin, connectionId, agencyId);
      const { data, error } = await admin.rpc("axon_client_ads_disconnect_connection", { p_connection_id: connectionId });
      if (error || data !== true) throw new Error("Não foi possível desconectar a integração.");
      return json({ ok: true, disconnected: connection.platform }, 200, origin);
    }

    return json({ error: "Ação não reconhecida." }, 400, origin);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao processar integração.";
    const status = message.includes("não autenticada") || message.includes("inválida ou expirada") ? 401 : 400;
    return json({ error: message }, status, origin);
  }
}

Deno.serve(handle);
