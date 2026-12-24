-- The caller's own photographs and their bytes, counted exactly as tg_images_quota() counts them, for the account menu. SECURITY INVOKER: it reads only rows the images policy already shows, and answers with two sums.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

create function public.own_photo_usage()
returns table (photo_count bigint, used_bytes bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    count(*) as photo_count,
    coalesce(sum(im.size_bytes + im.thumb_size_bytes), 0)::bigint as used_bytes
  from public.images im
  where im.user_id = (select auth.uid())
$$;

revoke execute on function public.own_photo_usage() from public, anon, authenticated;
grant execute on function public.own_photo_usage() to authenticated;

commit;
