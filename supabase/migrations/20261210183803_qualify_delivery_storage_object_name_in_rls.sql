DROP POLICY IF EXISTS "Axon agency members upload client delivery files" ON storage.objects;
CREATE POLICY "Axon agency members upload client delivery files"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'axon-client-deliveries'
  AND public.axon_client_is_member(((storage.foldername(storage.objects.name))[1])::uuid)
  AND EXISTS (
    SELECT 1
    FROM public.axon_client_clients AS c
    WHERE c.id = ((storage.foldername(storage.objects.name))[2])::uuid
      AND c.agency_id = ((storage.foldername(storage.objects.name))[1])::uuid
  )
);
