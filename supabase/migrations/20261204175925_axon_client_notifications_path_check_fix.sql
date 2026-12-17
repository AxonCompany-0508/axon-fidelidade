alter table public.axon_client_notifications
    drop constraint axon_client_notifications_target_url_check;
alter table public.axon_client_notifications
    add constraint axon_client_notifications_target_url_check
    check (left(target_url, 12) = '/axon-client');
