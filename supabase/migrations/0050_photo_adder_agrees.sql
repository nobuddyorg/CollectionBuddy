-- A stored photograph is sent for suggestions only while the account that added it has them on as well.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Who added the photograph, as images.user_id is its entry's owner; null where nobody is known. No foreign key: a deleted account has no switch left either way.
alter table public.images
add column added_by uuid;

-- Until now only the path says it, and only where it names a stored object: "upload own objects" holds an upload to the uploader's own folder, but nothing holds a row to one.
update public.images im
set added_by = u.id
from storage.objects o
join auth.users u on u.id::text = split_part(o.name, '/', 1)
where o.bucket_id = 'item-images'
  and o.name = im.path_full;

-- The caller, whatever the insert claims; an edited photograph, which takes over the created_at of the one it replaces (replaceImage), stays with whoever added that one.
create function public.tg_images_added_by()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  replaced record;
begin
  select im.added_by into replaced
  from public.images im
  where im.item_id = new.item_id
    and im.created_at = new.created_at
  order by im.id
  limit 1;

  new.added_by := case when found then replaced.added_by else (select auth.uid()) end;
  return new;
end
$$;

revoke execute on function public.tg_images_added_by() from public, anon, authenticated;

create trigger trg_images_added_by
before insert on public.images
for each row execute function public.tg_images_added_by();

-- Why this stored photograph may not be sent, or null: suggestion_blocker()'s reasons first, so nobody without write access learns of a switch. SECURITY DEFINER for the adder's row; both photograph lookups start from its primary key.
create function public.photo_suggestion_blocker(cat_id uuid, image_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    public.suggestion_blocker(cat_id),
    case
      -- Gone, in another collection or not the caller's to read, as an entry an editor filed is not the owner's (0017): one word for all, which tells them apart to nobody.
      when not exists (
        select 1
        from public.images im
        join public.item_categories ic on ic.item_id = im.item_id
        where im.id = image_id
          and ic.category_id = cat_id
          and (
            im.user_id = (select auth.uid())
            or public.has_category_read_access(cat_id)
          )
      ) then 'no_photo'
      when not exists (
        select 1
        from public.images im
        join public.suggestion_opt_ins adders on adders.user_id = im.added_by
        where im.id = image_id
      ) then 'adder_off'
    end
  )
$$;

revoke execute on function public.photo_suggestion_blocker(uuid, uuid) from public, anon;
grant execute on function public.photo_suggestion_blocker(uuid, uuid) to authenticated;

commit;
