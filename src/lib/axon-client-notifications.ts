"use client";

import type { SupabaseClient } from "@supabase/supabase-js";

export type AxonClientNotificationEvent =
  | "message_received"
  | "delivery_submitted"
  | "delivery_reviewed"
  | "report_published";

/**
 * Dispatch is deliberately best-effort: a notification failure must never
 * undo a message, delivery, approval, or report that was already saved.
 */
export async function dispatchAxonClientNotification(
  supabase: SupabaseClient,
  eventType: AxonClientNotificationEvent,
  recordId: string
): Promise<void> {
  if (!recordId) return;

  try {
    const { error } = await supabase.functions.invoke("axon-client-push", {
      body: { action: "dispatch", event_type: eventType, record_id: recordId }
    });

    if (error) {
      console.error("Axon Client: não foi possível disparar a notificação.", error.message);
    }
  } catch (error) {
    console.error("Axon Client: falha ao solicitar notificação.", error);
  }
}
