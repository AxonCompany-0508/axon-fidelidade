"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { criarCliente } from "@/lib/supabase/client";
import "./notification-center.css";

type NotificationItem = {
  id: string;
  notification_type: "message_received" | "delivery_submitted" | "delivery_reviewed" | "report_published";
  title: string;
  body: string;
  target_url: string;
  read_at: string | null;
  created_at: string;
};

type Preferences = {
  messages_enabled: boolean;
  deliveries_enabled: boolean;
  reports_enabled: boolean;
};

type PushState = "checking" | "unsupported" | "default" | "denied" | "enabled" | "repair";

const DEFAULT_PREFERENCES: Preferences = {
  messages_enabled: true,
  deliveries_enabled: true,
  reports_enabled: true
};

function decodeBase64Url(value: string): Uint8Array {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

function notificationIcon(type: NotificationItem["notification_type"]) {
  if (type === "message_received") return "✉";
  if (type === "delivery_submitted" || type === "delivery_reviewed") return "↗";
  return "▤";
}

function timeLabel(value: string) {
  const date = new Date(value);
  const now = Date.now();
  const minutes = Math.max(0, Math.floor((now - date.getTime()) / 60000));
  if (minutes < 1) return "Agora";
  if (minutes < 60) return `Há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Há ${hours} h`;
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(date);
}

export default function NotificationCenter({ userId }: { userId: string }) {
  const supabase = useMemo(() => criarCliente(), []);
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [preferences, setPreferences] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [pushState, setPushState] = useState<PushState>("checking");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savingPreferences, setSavingPreferences] = useState(false);

  const unreadCount = items.filter((item) => !item.read_at).length;

  const loadData = useCallback(async () => {
    const [notificationResult, preferenceResult] = await Promise.all([
      supabase.from("axon_client_notifications")
        .select("id,notification_type,title,body,target_url,read_at,created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(30),
      supabase.from("axon_client_notification_preferences")
        .select("messages_enabled,deliveries_enabled,reports_enabled")
        .eq("user_id", userId)
        .maybeSingle()
    ]);

    if (!notificationResult.error) setItems((notificationResult.data || []) as NotificationItem[]);
    else setError("Não foi possível atualizar a central de notificações. Confira sua conexão e tente novamente.");
    if (!preferenceResult.error && preferenceResult.data) {
      setPreferences({
        messages_enabled: preferenceResult.data.messages_enabled !== false,
        deliveries_enabled: preferenceResult.data.deliveries_enabled !== false,
        reports_enabled: preferenceResult.data.reports_enabled !== false
      });
    }
    setLoading(false);
  }, [supabase, userId]);

  const inspectPushSupport = useCallback(async () => {
    if (typeof window === "undefined") return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setPushState("unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setPushState("denied");
      return;
    }
    try {
      const registration = await navigator.serviceWorker.getRegistration("/axon-client");
      const subscription = registration ? await registration.pushManager.getSubscription() : null;
      if (subscription && Notification.permission === "granted") {
        const { data, error: statusError } = await supabase.functions.invoke("axon-client-push", {
          body: { action: "status", endpoint: subscription.endpoint }
        });
        if (statusError) throw statusError;
        setPushState(data?.active === true ? "enabled" : "repair");
      } else {
        setPushState("default");
      }
    } catch {
      setPushState("unsupported");
    }
  }, [supabase]);

  useEffect(() => {
    void loadData();
    void inspectPushSupport();
    const refresh = () => { void loadData(); void inspectPushSupport(); };
    const interval = window.setInterval(() => { void loadData(); }, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [loadData, inspectPushSupport]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const enablePush = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const userAgent = navigator.userAgent || "";
      const isIos = /iPhone|iPad|iPod/i.test(userAgent);
      const isStandalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        Boolean((navigator as Navigator & { standalone?: boolean }).standalone);

      if (isIos && !isStandalone) {
        setError("No iPhone ou iPad, primeiro adicione o Axon Client à Tela de Início pelo Safari. Depois abra o ícone instalado e ative as notificações.");
        return;
      }

      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setPushState("unsupported");
        setError("Este navegador não oferece suporte a notificações push. A central dentro do portal continuará disponível.");
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPushState(permission === "denied" ? "denied" : "default");
        setError(permission === "denied"
          ? "As notificações foram bloqueadas pelo navegador. Libere a permissão nas configurações do site e tente novamente."
          : "A permissão de notificações não foi concedida.");
        return;
      }

      const registration = await navigator.serviceWorker.register("/axon-client-sw.js", {
        scope: "/axon-client",
        updateViaCache: "none"
      });
      await navigator.serviceWorker.ready;

      const { data: keyData, error: keyError } = await supabase.functions.invoke("axon-client-push", {
        body: { action: "public_key" }
      });
      if (keyError || !keyData?.publicKey) throw new Error("Não foi possível preparar a conexão segura de notificações.");

      let subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        const { data: statusData, error: statusError } = await supabase.functions.invoke("axon-client-push", {
          body: { action: "status", endpoint: subscription.endpoint }
        });
        if (statusError) throw new Error("Não foi possível verificar a inscrição anterior. Tente novamente.");
        if (statusData?.active !== true) {
          const oldEndpoint = subscription.endpoint;
          await subscription.unsubscribe();
          await supabase.functions.invoke("axon-client-push", { body: { action: "unsubscribe", endpoint: oldEndpoint } });
          subscription = null;
        }
      }
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeBase64Url(keyData.publicKey) as BufferSource
        });
      }

      const serialized = subscription.toJSON();
      const endpoint = serialized.endpoint;
      const p256dh = serialized.keys?.p256dh;
      const auth = serialized.keys?.auth;
      if (!endpoint || !p256dh || !auth) throw new Error("O navegador não retornou os dados completos do dispositivo.");

      const { error: saveError } = await supabase.functions.invoke("axon-client-push", {
        body: {
          action: "subscribe",
          subscription: { endpoint, keys: { p256dh, auth } },
          device_label: /iPhone|iPad|iPod/i.test(userAgent)
            ? "Apple · iPhone/iPad"
            : /Android/i.test(userAgent) ? "Android" : "Navegador neste dispositivo"
        }
      });
      if (saveError) throw new Error("O dispositivo recebeu permissão, mas não foi possível concluir o cadastro no Axon.");

      setPushState("enabled");
      setNotice("Notificações ativadas neste dispositivo.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível ativar as notificações.");
      await inspectPushSupport();
    } finally {
      setBusy(false);
    }
  };

  const sendTestPush = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data, error: testError } = await supabase.functions.invoke("axon-client-push", {
        body: { action: "test" }
      });
      if (testError) throw testError;
      if (Number(data?.expired || 0) > 0) {
        setPushState("repair");
        throw new Error("A inscrição anterior expirou no serviço do navegador. Toque em Corrigir notificações para criar uma nova conexão segura.");
      }
      if (!data?.sent) {
        await inspectPushSupport();
        throw new Error("Nenhum dispositivo ativo recebeu o teste. Verifique a conexão e tente reativar as notificações.");
      }
      setNotice("Notificação de teste enviada. Confira a central de notificações do seu celular.");
    } catch {
      setError("Não foi possível enviar o teste. Confira a conexão e tente novamente.");
    } finally {
      setBusy(false);
    }
  };

  const disablePush = async () => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const registration = await navigator.serviceWorker.getRegistration("/axon-client");
      const subscription = registration ? await registration.pushManager.getSubscription() : null;
      if (subscription) {
        const endpoint = subscription.endpoint;
        const { error: removeError } = await supabase.functions.invoke("axon-client-push", {
          body: { action: "unsubscribe", endpoint }
        });
        if (removeError) throw removeError;
        await subscription.unsubscribe();
      }
      setPushState("default");
      setNotice("Notificações push desativadas neste dispositivo. Os avisos internos continuam disponíveis.");
    } catch {
      setError("Não foi possível desativar este dispositivo agora.");
    } finally {
      setBusy(false);
    }
  };

  const updatePreference = async (key: keyof Preferences, value: boolean) => {
    if (savingPreferences) return;
    const previous = preferences;
    const next = { ...previous, [key]: value };
    setPreferences(next);
    setSavingPreferences(true);
    setError("");
    const { error: saveError } = await supabase.from("axon_client_notification_preferences").upsert({
      user_id: userId,
      ...next,
      updated_at: new Date().toISOString()
    }, { onConflict: "user_id" });
    if (saveError) {
      setPreferences(previous);
      setError("Não foi possível salvar suas preferências. Tente novamente.");
    }
    setSavingPreferences(false);
  };

  const markRead = async (id: string) => {
    const readAt = new Date().toISOString();
    setItems((current) => current.map((item) => item.id === id ? { ...item, read_at: readAt } : item));
    const { error: updateError } = await supabase.from("axon_client_notifications")
      .update({ read_at: readAt })
      .eq("id", id)
      .eq("user_id", userId);
    if (updateError) void loadData();
  };

  const markAllRead = async () => {
    const readAt = new Date().toISOString();
    setItems((current) => current.map((item) => ({ ...item, read_at: item.read_at || readAt })));
    const { error: updateError } = await supabase.from("axon_client_notifications")
      .update({ read_at: readAt })
      .eq("user_id", userId)
      .is("read_at", null);
    if (updateError) {
      setError("Não foi possível marcar as notificações como lidas.");
      void loadData();
    }
  };

  const openNotification = async (item: NotificationItem) => {
    if (!item.read_at) await markRead(item.id);
    setOpen(false);
    const destination = item.target_url === "/axon-client" || item.target_url.startsWith("/axon-client/")
      ? item.target_url
      : "/axon-client";
    window.location.assign(destination);
  };

  const isIos = typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const isStandalone = typeof window !== "undefined" && (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
  );

  return (
    <div className="axon-notification-root" ref={rootRef}>
      <button
        type="button"
        className={"axon-notification-bell" + (open ? " is-open" : "")}
        onClick={() => setOpen((current) => !current)}
        aria-label={unreadCount ? `Notificações, ${unreadCount} não lidas` : "Notificações"}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
        {unreadCount > 0 && <span className="axon-notification-count">{unreadCount > 9 ? "9+" : unreadCount}</span>}
      </button>

      {open && (
        <section className="axon-notification-popover" role="dialog" aria-label="Central de notificações">
          <header className="axon-notification-popover-head">
            <div><span>AXON CLIENT</span><h3>Notificações</h3></div>
            {unreadCount > 0 && <button type="button" onClick={markAllRead}>Marcar todas como lidas</button>}
          </header>

          <div className="axon-notification-push">
            <div className="axon-notification-push-copy">
              <b>{pushState === "enabled" ? "Notificações push ativadas" : pushState === "repair" ? "Reconectar notificações" : "Receba avisos no celular"}</b>
              <span>{pushState === "enabled"
                ? "Este dispositivo está conectado ao Axon."
                : pushState === "repair"
                  ? "A inscrição anterior não está mais válida. Gere uma nova conexão neste dispositivo."
                  : isIos && !isStandalone
                  ? "No iPhone/iPad, adicione o portal à Tela de Início pelo Safari antes de ativar."
                  : pushState === "denied"
                    ? "A permissão está bloqueada nas configurações do navegador."
                    : "Receba alertas importantes mesmo com o portal fechado."}</span>
            </div>
            {pushState === "enabled"
              ? <div className="axon-notification-push-actions"><button type="button" className="axon-push-secondary" disabled={busy} onClick={sendTestPush}>{busy ? "Aguarde…" : "Enviar teste"}</button><button type="button" className="axon-push-quiet" disabled={busy} onClick={disablePush}>Desativar</button></div>
              : <button type="button" className="axon-push-primary" disabled={busy || pushState === "unsupported" || (isIos && !isStandalone)} onClick={enablePush}>{busy ? "Conectando…" : pushState === "repair" ? "Corrigir notificações" : "Ativar"}</button>}
          </div>

          {error && <p className="axon-notification-error" role="alert">{error}</p>}
          {notice && <p className="axon-notification-success" role="status">{notice}</p>}

          <div className="axon-notification-preferences">
            <div className="axon-notification-section-title"><b>Preferências de alertas</b><span>Escolha quais notificações push deseja receber</span></div>
            <label><span><b>Mensagens</b><small>Novas mensagens da agência ou do cliente</small></span><input type="checkbox" checked={preferences.messages_enabled} disabled={savingPreferences} onChange={(event) => updatePreference("messages_enabled", event.target.checked)} /></label>
            <label><span><b>Entregas e aprovações</b><small>Materiais enviados e decisões dos clientes</small></span><input type="checkbox" checked={preferences.deliveries_enabled} disabled={savingPreferences} onChange={(event) => updatePreference("deliveries_enabled", event.target.checked)} /></label>
            <label><span><b>Relatórios</b><small>Resultados publicados pela equipe</small></span><input type="checkbox" checked={preferences.reports_enabled} disabled={savingPreferences} onChange={(event) => updatePreference("reports_enabled", event.target.checked)} /></label>
          </div>

          <div className="axon-notification-list-head"><b>Recentes</b><span>{items.length} de 30</span></div>
          <div className="axon-notification-list" aria-live="polite">
            {loading ? <div className="axon-notification-empty">Carregando notificações…</div>
              : items.length === 0 ? <div className="axon-notification-empty"><b>Nenhum aviso por enquanto</b><span>Quando houver uma atualização importante, ela aparecerá aqui.</span></div>
              : items.slice(0, 12).map((item) => (
                <button type="button" key={item.id} className={"axon-notification-item" + (item.read_at ? "" : " is-unread")} onClick={() => void openNotification(item)}>
                  <span className="axon-notification-item-icon">{notificationIcon(item.notification_type)}</span>
                  <span className="axon-notification-item-copy"><b>{item.title}</b><small>{item.body}</small><em>{timeLabel(item.created_at)}</em></span>
                  {!item.read_at && <i aria-label="Não lida" />}
                </button>
              ))}
          </div>
          <footer className="axon-notification-footer"><span>Seus avisos são privados e vinculados à sua conta.</span><button type="button" onClick={() => void loadData()}>Atualizar</button></footer>
        </section>
      )}
    </div>
  );
}
