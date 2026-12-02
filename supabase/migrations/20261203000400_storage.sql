-- Private bucket for receipt and product photos. Objects live under
-- "<user id>/..." and only that user can read or write them. The app uses
-- short-lived signed URLs to display images.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('scan-images', 'scan-images', false, 10485760, array['image/jpeg', 'image/png', 'image/heic', 'image/webp'])
on conflict (id) do nothing;

create policy scan_images_read_own on storage.objects for select to authenticated
  using (bucket_id = 'scan-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy scan_images_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'scan-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy scan_images_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'scan-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
