create policy "axc_clients_select_own"
on public.axon_client_clients
for select
to authenticated
using (user_id = (select auth.uid()));
