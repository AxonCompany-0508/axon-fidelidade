insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('axon-client-logos', 'axon-client-logos', true, 5242880, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('axon-client-deliveries', 'axon-client-deliveries', false, 15728640, array['image/png','image/jpeg','image/webp','application/pdf'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Axon agency members upload client logos"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'axon-client-logos'
  and public.axon_client_is_member(((storage.foldername(name))[1])::uuid)
);

create policy "Axon agency members upload client delivery files"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'axon-client-deliveries'
  and public.axon_client_is_member(((storage.foldername(name))[1])::uuid)
  and exists (
    select 1 from public.axon_client_clients c
    where c.id = ((storage.foldername(name))[2])::uuid
      and c.agency_id = ((storage.foldername(name))[1])::uuid
  )
);

create policy "Axon clients and agency members read their delivery files"
on storage.objects for select to authenticated
using (
  bucket_id = 'axon-client-deliveries'
  and public.axon_client_can_access_client(
    ((storage.foldername(name))[2])::uuid,
    ((storage.foldername(name))[1])::uuid
  )
);
