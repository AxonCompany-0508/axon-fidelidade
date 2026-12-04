grant update (user_id, messages_enabled, deliveries_enabled, reports_enabled, updated_at)
  on table public.axon_client_notification_preferences to authenticated;
