-- =============================================================================
-- Private storage for logos, header/footer images and signatures.
-- Object paths: {business_id}/{kind}/{uuid}.{ext}
-- * No public access: the app hands out short-lived signed URLs only.
-- * No SVG: SVG logos are rasterized to PNG in the browser before upload
--   (SVG can carry scripts).
-- * No UPDATE: every upload gets a new uuid path, so a file an issued receipt
--   points at can never be swapped.
-- * DELETE is refused while an issued receipt still references the file.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'assets',
  'assets',
  false,
  2097152, -- 2 MB
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy assets_select_own on storage.objects
  for select to authenticated
  using (
    bucket_id = 'assets'
    and (storage.foldername(name))[1] = (select public.current_business_id())::text
  );

create policy assets_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'assets'
    and (storage.foldername(name))[1] = (select public.current_business_id())::text
  );

create policy assets_delete_own_unreferenced on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'assets'
    and (storage.foldername(name))[1] = (select public.current_business_id())::text
    and not public.is_asset_referenced(name)
  );
