-- Storage's S3 endpoint takes no upload: one started there and never finished leaves a row in this database, kept past the account, and its parts in Storage, all counted by no ceiling.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- As 0046, and refused at the S3 endpoint, which the app never uses.
alter policy "upload own objects"
on storage.objects
with check (
  bucket_id = 'item-images'
  and split_part(name, '/', 1) = (select auth.uid())::text
  and exists (
    select 1
    from public.items i
    where i.id = public.storage_item_id(name)
      and public.has_item_write_access(i.id, i.user_id)
  )
  and not exists (
    select 1 from public.images im where im.path_full = objects.name
  )
  and not exists (
    select 1 from public.images im where im.path_thumb = objects.name
  )
  and (select public.photo_upload_has_room())
  and coalesce(octet_length(user_metadata::text), 0) <= 1024
  and coalesce(current_setting('storage.operation', true), '') not like '%sign_upload_url'
  and coalesce(current_setting('storage.operation', true), '') not like 'storage.s3.%'
);

commit;
