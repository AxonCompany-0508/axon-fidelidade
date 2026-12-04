import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@4.0.0";

type EventType =
  | "message_received"
  | "delivery_submitted"
  | "delivery_reviewed"
  | "report_published";

type RecipientNotification = {
  user_id: string;
  agency_id: string;
  client_id: string;
  notification_type: EventType;
  title: string;
  body: string;
  target_url: string;
  event_key: string;
  related_record_id: string;
};

const allowedOrigins = new Set([
  "https://axon-clientes.vercel.app",
  "https://axon-clientes-axon-company.vercel.app",
  "https://axon-clientes-git-feat-axon-client-foundation-axon-company.vercel.app",
  "http://localhost:3000"
]);

function corsHeaders(origin: string | null): Record<string, string> {
  const allowedOrigin = origin && allowedOrigins.has(origin)
    ? origin
    : "https://axon-clientes.vercel.app";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  origin: string | null
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" }
  });
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function preferenceKey(eventType: EventType): "messages_enabled" | "deliveries_enabled" | "reports_enabled" {
  if (eventType === "message_received") return "messages_enabled";
  if (eventType === "delivery_submitted" || eventType === "delivery_reviewed") return "deliveries_enabled";
  return "reports_enabled";
}

async function getVapidConfig(admin: ReturnType<typeof createClient>) {
  const { data, error } = await admin.rpc("axon_client_get_push_vapid_config");
  if (error) throw new Error("A configuração segura de notificações não está disponível.");
  const config = data as Record<string, string> | null;
  if (!config?.axon_client_vapid_public_key ||
      !config.axon_client_vapid_private_key ||
      !config.axon_client_vapid_subject) {
    throw new Error("Configuração VAPID incompleta.");
  }
  return {
    publicKey: config.axon_client_vapid_public_key,
    privateKey: config.axon_client_vapid_private_key,
    subject: config.axon_client_vapid_subject
  };
}

function deviceLabel(userAgent: string) {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "Apple · iPhone/iPad";
  if (/Android/i.test(userAgent)) return "Android";
  return "Navegador";
}

async function dispatchNotification(
  admin: ReturnType<typeof createClient>,
  userDb: ReturnType<typeof createClient>,
  userId: string,
  eventType: EventType,
  recordId: string
) {
  const notifications: RecipientNotification[] = [];
  let agencyId = "";
  let clientId = "";
  let title = "";
  let body = "";

  if (eventType === "message_received") {
    const { data: message, error } = await userDb
      .from("axon_client_messages")
      .select("id,agency_id,client_id,sender_user_id,sender_type,is_internal")
      .eq("id", recordId)
      .single();

    if (error || !message || message.sender_user_id !== userId || message.is_internal) {
      throw new Error("Mensagem não encontrada ou não autorizada para notificação.");
    }

    agencyId = message.agency_id;
    clientId = message.client_id;

    const { data: client, error: clientError } = await admin
      .from("axon_client_clients")
      .select("user_id,company_name,name")
      .eq("id", clientId)
      .eq("agency_id", agencyId)
      .single();

    if (clientError || !client) throw new Error("Empresa relacionada à mensagem não foi encontrada.");

    if (message.sender_type === "staff") {
      if (!client.user_id || client.user_id === userId) return { created: 0, pushSent: 0, pushFailed: 0 };
      title = "A equipe Axon respondeu";
      body = "Você recebeu uma nova mensagem da equipe da agência.";
      notifications.push({
        user_id: client.user_id,
        agency_id: agencyId,
        client_id: clientId,
        notification_type: eventType,
        title,
        body,
        target_url: "/axon-client/portal?tab=messages",
        event_key: `${eventType}:${recordId}:${client.user_id}`,
        related_record_id: recordId
      });
    } else if (message.sender_type === "client") {
      const { data: members, error: memberError } = await admin
        .from("axon_client_agency_members")
        .select("user_id")
        .eq("agency_id", agencyId);

      if (memberError) throw new Error("Não foi possível localizar a equipe responsável.");

      const companyName = client.company_name || client.name || "A empresa";
      title = `Nova mensagem de ${companyName}`;
      body = "A empresa enviou uma nova mensagem no Axon Client.";
      for (const member of members || []) {
        if (!member.user_id || member.user_id === userId) continue;
        notifications.push({
          user_id: member.user_id,
          agency_id: agencyId,
          client_id: clientId,
          notification_type: eventType,
          title,
          body,
          target_url: "/axon-client?section=messages",
          event_key: `${eventType}:${recordId}:${member.user_id}`,
          related_record_id: recordId
        });
      }
    } else {
      throw new Error("Tipo de remetente inválido.");
    }
  } else if (eventType === "delivery_submitted") {
    const { data: delivery, error } = await userDb
      .from("axon_client_deliveries")
      .select("id,agency_id,client_id,title,submitted_by,approval_status")
      .eq("id", recordId)
      .single();

    if (error || !delivery || delivery.submitted_by !== userId || delivery.approval_status !== "pending") {
      throw new Error("Entrega não encontrada ou não autorizada para notificação.");
    }

    agencyId = delivery.agency_id;
    clientId = delivery.client_id;

    const { data: client, error: clientError } = await admin
      .from("axon_client_clients")
      .select("user_id")
      .eq("id", clientId)
      .eq("agency_id", agencyId)
      .single();

    if (clientError || !client?.user_id || client.user_id === userId) {
      return { created: 0, pushSent: 0, pushFailed: 0 };
    }

    title = "Novo material para aprovação";
    body = `A agência enviou "${String(delivery.title).slice(0, 220)}". Revise a entrega no portal.`;
    notifications.push({
      user_id: client.user_id,
      agency_id: agencyId,
      client_id: clientId,
      notification_type: eventType,
      title,
      body: body.slice(0, 360),
      target_url: "/axon-client/portal?tab=deliveries",
      event_key: `${eventType}:${recordId}:${client.user_id}`,
      related_record_id: recordId
    });
  } else if (eventType === "delivery_reviewed") {
    const { data: delivery, error } = await userDb
      .from("axon_client_deliveries")
      .select("id,agency_id,client_id,title,reviewed_by,approval_status")
      .eq("id", recordId)
      .single();

    if (error || !delivery || delivery.reviewed_by !== userId ||
        !["approved", "changes_requested"].includes(delivery.approval_status)) {
      throw new Error("Aprovação não encontrada ou não autorizada para notificação.");
    }

    agencyId = delivery.agency_id;
    clientId = delivery.client_id;

    const { data: client, error: clientError } = await admin
      .from("axon_client_clients")
      .select("company_name,name")
      .eq("id", clientId)
      .eq("agency_id", agencyId)
      .single();

    if (clientError || !client) throw new Error("Empresa relacionada à aprovação não foi encontrada.");

    const { data: members, error: memberError } = await admin
      .from("axon_client_agency_members")
      .select("user_id")
      .eq("agency_id", agencyId);

    if (memberError) throw new Error("Não foi possível localizar a equipe responsável.");

    const approved = delivery.approval_status === "approved";
    title = approved ? "O cliente aprovou uma entrega" : "O cliente solicitou ajustes";
    body = `${client.company_name || client.name || "A empresa"}: "${String(delivery.title).slice(0, 220)}".`;
    for (const member of members || []) {
      if (!member.user_id || member.user_id === userId) continue;
      notifications.push({
        user_id: member.user_id,
        agency_id: agencyId,
        client_id: clientId,
        notification_type: eventType,
        title,
        body: body.slice(0, 360),
        target_url: "/axon-client?section=deliveries",
        event_key: `${eventType}:${recordId}:${member.user_id}`,
        related_record_id: recordId
      });
    }
  } else if (eventType === "report_published") {
    const { data: snapshot, error } = await userDb
      .from("axon_client_performance_snapshots")
      .select("id,agency_id,client_id,period_start,period_end,created_by")
      .eq("id", recordId)
      .single();

    if (error || !snapshot || snapshot.created_by !== userId) {
      throw new Error("Relatório não encontrado ou não autorizado para notificação.");
    }

    agencyId = snapshot.agency_id;
    clientId = snapshot.client_id;

    const { data: client, error: clientError } = await admin
      .from("axon_client_clients")
      .select("user_id")
      .eq("id", clientId)
      .eq("agency_id", agencyId)
      .single();

    if (clientError || !client?.user_id || client.user_id === userId) {
      return { created: 0, pushSent: 0, pushFailed: 0 };
    }

    const start = new Date(`${snapshot.period_start}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC" });
    const end = new Date(`${snapshot.period_end}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC" });
    title = "Novo relatório de performance";
    body = `A equipe publicou resultados para o período ${start} a ${end}.`;
    notifications.push({
      user_id: client.user_id,
      agency_id: agencyId,
      client_id: clientId,
      notification_type: eventType,
      title,
      body,
      target_url: "/axon-client/portal?tab=performance",
      event_key: `${eventType}:${recordId}:${client.user_id}`,
      related_record_id: recordId
    });
  }

  if (!notifications.length) return { created: 0, pushSent: 0, pushFailed: 0 };

  const { data: inserted, error: insertError } = await admin
    .from("axon_client_notifications")
    .upsert(notifications, { onConflict: "event_key", ignoreDuplicates: true })
    .select("id,user_id");

  if (insertError) throw new Error("Não foi possível registrar a notificação.");

  // Only newly inserted events are pushed. Repeated invocations remain idempotent.
  const createdRows = inserted || [];
  if (!createdRows.length) return { created: 0, pushSent: 0, pushFailed: 0 };

  const recipients = [...new Set(createdRows.map((row) => row.user_id))];
  const { data: preferenceRows, error: preferenceError } = await admin
    .from("axon_client_notification_preferences")
    .select("user_id,messages_enabled,deliveries_enabled,reports_enabled")
    .in("user_id", recipients);

  if (preferenceError) throw new Error("Não foi possível carregar as preferências de notificação.");

  const preferences = new Map((preferenceRows || []).map((row) => [row.user_id, row]));
  const prefKey = preferenceKey(eventType);
  const pushRecipients = recipients.filter((recipientId) => {
    const preference = preferences.get(recipientId);
    return !preference || preference[prefKey] !== false;
  });

  if (!pushRecipients.length) return { created: createdRows.length, pushSent: 0, pushFailed: 0 };

  const { data: subscriptions, error: subscriptionError } = await admin
    .from("axon_client_push_subscriptions")
    .select("id,user_id,endpoint,key_p256dh,key_auth")
    .eq("is_active", true)
    .in("user_id", pushRecipients);

  if (subscriptionError) throw new Error("Não foi possível carregar os dispositivos inscritos.");
  if (!subscriptions?.length) return { created: createdRows.length, pushSent: 0, pushFailed: 0 };

  const vapid = await getVapidConfig(admin);
  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  let pushSent = 0;
  let pushFailed = 0;
  await Promise.all(subscriptions.map(async (subscription) => {
    const payload = {
      title: notifications[0].title,
      body: notifications[0].body,
      url: notifications.find((item) => item.user_id === subscription.user_id)?.target_url || "/axon-client",
      tag: `axon-${eventType}-${recordId}`
    };

    try {
      await webpush.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.key_p256dh, auth: subscription.key_auth }
        },
        JSON.stringify(payload),
        { TTL: 86400, urgency: "high" }
      );
      pushSent += 1;
      await admin.from("axon_client_push_subscriptions")
        .update({ last_success_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", subscription.id);
    } catch (error) {
      pushFailed += 1;
      const statusCode = Number((error as { statusCode?: number })?.statusCode || 0);
      if (statusCode === 404 || statusCode === 410) {
        await admin.from("axon_client_push_subscriptions")
          .update({ is_active: false, updated_at: new Date().toISOString() })
          .eq("id", subscription.id);
      } else {
        console.error("Axon Client push delivery failed", { statusCode, subscriptionId: subscription.id });
      }
    }
  }));

  return { created: createdRows.length, pushSent, pushFailed };
}

async function sendTestNotification(admin: ReturnType<typeof createClient>, userId: string) {
  const { data: subscriptions, error } = await admin
    .from("axon_client_push_subscriptions")
    .select("id,endpoint,key_p256dh,key_auth")
    .eq("user_id", userId)
    .eq("is_active", true);

  if (error) throw new Error("Não foi possível localizar este dispositivo.");
  if (!subscriptions?.length) return { sent: 0, failed: 0 };

  const vapid = await getVapidConfig(admin);
  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  let sent = 0;
  let failed = 0;
  await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await webpush.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.key_p256dh, auth: subscription.key_auth }
        },
        JSON.stringify({
          title: "Teste do Axon Client",
          body: "As notificações deste dispositivo estão funcionando.",
          url: "/axon-client",
          tag: `axon-test-${Date.now()}`
        }),
        { TTL: 300, urgency: "normal" }
      );
      sent += 1;
      await admin.from("axon_client_push_subscriptions")
        .update({ last_success_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", subscription.id);
    } catch (error) {
      failed += 1;
      const statusCode = Number((error as { statusCode?: number })?.statusCode || 0);
      if (statusCode === 404 || statusCode === 410) {
        await admin.from("axon_client_push_subscriptions")
          .update({ is_active: false, updated_at: new Date().toISOString() })
          .eq("id", subscription.id);
      } else {
        console.error("Axon Client test push failed", { statusCode, subscriptionId: subscription.id });
      }
    }
  }));

  return { sent, failed };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }
  if (req.method !== "POST") return jsonResponse({ error: "Método não permitido." }, 405, origin);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw new Error("Configuração do serviço indisponível.");
    }

    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Sessão não autenticada." }, 401, origin);
    }

    const userDb = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authorization } }
    });
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false }
    });

    const token = authorization.replace(/^Bearer\s+/i, "");
    const { data: userData, error: authError } = await userDb.auth.getUser(token);
    if (authError || !userData.user) {
      return jsonResponse({ error: "Sessão inválida ou expirada." }, 401, origin);
    }
    const user = userData.user;

    const payload = await req.json().catch(() => ({}));
    const action = payload?.action;

    if (action === "public_key") {
      const config = await getVapidConfig(admin);
      return jsonResponse({ publicKey: config.publicKey }, 200, origin);
    }

    if (action === "test") {
      const result = await sendTestNotification(admin, user.id);
      return jsonResponse({ ok: true, ...result }, 200, origin);
    }

    if (action === "subscribe") {
      const endpoint = payload?.subscription?.endpoint;
      const p256dh = payload?.subscription?.keys?.p256dh;
      const auth = payload?.subscription?.keys?.auth;
      if (typeof endpoint !== "string" || !endpoint.startsWith("https://") ||
          typeof p256dh !== "string" || typeof auth !== "string") {
        return jsonResponse({ error: "Assinatura do navegador inválida." }, 400, origin);
      }

      const userAgent = req.headers.get("User-Agent") || "";
      const { error: saveError } = await admin.from("axon_client_push_subscriptions").upsert({
        user_id: user.id,
        endpoint,
        key_p256dh: p256dh,
        key_auth: auth,
        device_label: typeof payload?.device_label === "string" ? payload.device_label.slice(0, 80) : deviceLabel(userAgent),
        user_agent: userAgent.slice(0, 500) || null,
        is_active: true,
        updated_at: new Date().toISOString()
      }, { onConflict: "endpoint" });
      if (saveError) throw new Error("Não foi possível registrar este dispositivo.");
      return jsonResponse({ ok: true }, 200, origin);
    }

    if (action === "unsubscribe") {
      const endpoint = payload?.endpoint;
      if (typeof endpoint !== "string" || !endpoint.startsWith("https://")) {
        return jsonResponse({ error: "Dispositivo inválido." }, 400, origin);
      }
      const { error: removeError } = await admin.from("axon_client_push_subscriptions")
        .delete()
        .eq("user_id", user.id)
        .eq("endpoint", endpoint);
      if (removeError) throw new Error("Não foi possível remover o dispositivo.");
      return jsonResponse({ ok: true }, 200, origin);
    }

    if (action === "dispatch") {
      const eventType = payload?.event_type as EventType;
      const recordId = payload?.record_id;
      if (!["message_received", "delivery_submitted", "delivery_reviewed", "report_published"].includes(eventType) ||
          !isUuid(recordId)) {
        return jsonResponse({ error: "Evento de notificação inválido." }, 400, origin);
      }
      const result = await dispatchNotification(admin, userDb, user.id, eventType, recordId);
      return jsonResponse({ ok: true, ...result }, 200, origin);
    }

    return jsonResponse({ error: "Ação não reconhecida." }, 400, origin);
  } catch (error) {
    console.error("Axon Client notification request failed", error);
    return jsonResponse({
      error: error instanceof Error ? error.message : "Falha ao processar notificação."
    }, 500, origin);
  }
});
