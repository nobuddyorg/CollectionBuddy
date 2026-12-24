-- An owner's text and number of photographs are bounded: one account could fill the project's 2 GB disk inside its other quotas, and at 95 % Supabase makes the database read-only for everyone.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Bytes, not characters: the trigram indexes grow with them. An update counts only where it adds text, so an owner past the ceiling can still shorten an entry.
create function public.tg_items_text_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
declare
  owners uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(distinct n.user_id) into owners from new_rows n;
  else
    select array_agg(grown.user_id) into owners
    from (
      select v.user_id
      from (
        select 1 as sign, n.* from new_rows n
        union all
        select -1 as sign, o.* from old_rows o
      ) v
      group by v.user_id
      having sum(v.sign * (
        octet_length(v.title)
        + coalesce(octet_length(v.description), 0)
        + coalesce(octet_length(v.place), 0)
        + coalesce(octet_length(v.tags_text), 0)
      )) > 0
    ) grown;
  end if;

  if exists (
    select 1
    from public.items i
    where i.user_id = any(owners)
    group by i.user_id
    having sum(
      octet_length(i.title)
      + coalesce(octet_length(i.description), 0)
      + coalesce(octet_length(i.place), 0)
      + coalesce(octet_length(i.tags_text), 0)
    ) > 10485760
  ) then
    raise exception 'text quota of 10 MiB reached'
      using errcode = 'PT507';
  end if;
  return null;
end
$$;

revoke execute on function public.tg_items_text_quota() from public, anon, authenticated;

create trigger trg_items_text_quota_insert
after insert on public.items
referencing new table as new_rows
for each statement execute function public.tg_items_text_quota();

create trigger trg_items_text_quota_update
after update on public.items
referencing old table as old_rows new table as new_rows
for each statement execute function public.tg_items_text_quota();

-- As 0025, but 512 MiB per owner, up from 256 MiB, as only a few collectors share the bucket's unchanged 768 MiB; and at most 10,000 photographs, as bytes alone let one-byte files grow the tables without end.
create or replace function public.tg_images_quota()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (
    select coalesce(sum((o.metadata ->> 'size')::bigint), 0)
    from storage.objects o
    where o.bucket_id = 'item-images'
  ) > 805306368 then
    raise exception 'the photo storage of this app is full'
      using errcode = 'PT507', detail = 'project';
  end if;

  if exists (
    select 1
    from (select distinct n.user_id from new_rows n) owners
    where (
      select coalesce(sum(im.size_bytes + im.thumb_size_bytes), 0)
      from public.images im
      where im.user_id = owners.user_id
    ) > 536870912
  ) then
    raise exception 'photo storage quota of 512 MiB reached'
      using errcode = 'PT507';
  end if;

  if exists (
    select 1
    from (select distinct n.user_id from new_rows n) owners
    where (
      select count(*)
      from public.images im
      where im.user_id = owners.user_id
    ) > 10000
  ) then
    raise exception 'photo quota of 10000 reached'
      using errcode = 'PT507';
  end if;
  return null;
end
$$;

-- As 0025, but 576 MiB per uploader, again 64 MiB above the owner's share, and at most 25,000 objects: 10,000 photographs with their thumbnails, and a quarter on top.
create or replace function public.photo_upload_has_room()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce(sum(stored.size_bytes), 0) < 872415232
    and coalesce(sum(stored.size_bytes) filter (where stored.own), 0) < 603979776
    and count(*) filter (where stored.own) < 25000
  from (
    select
      (o.metadata ->> 'size')::bigint as size_bytes,
      pg_catalog.split_part(o.name, '/', 1) = (select auth.uid())::text as own
    from storage.objects o
    where o.bucket_id = 'item-images'
  ) stored
$$;

-- As 0025, and neither custom metadata, up to 1 MB per object in this database and counted by no ceiling, nor a signed upload URL, whose upload runs past every policy. The app uses neither.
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
);

commit;
