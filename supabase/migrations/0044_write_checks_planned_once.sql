-- The same rows allowed and denied, for less work: write checks keep their plan, and what lacks a fingerprint is found before write access is asked for.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- plpgsql, not sql, here and below: planned once per connection, as granted_category_ids(); a SET clause keeps an sql body from being inlined.
create or replace function public.caller_email()
returns text
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  return lower(btrim(auth.jwt() ->> 'email'));
end
$$;

-- What makes a grant active lives in granted_category_ids() alone; the caller's row there only has to say editor, so write never outlasts read.
-- `auto`, or a caller's force_custom_plan would have this planned again for every row.
create or replace function public.has_category_write_access(cat_id uuid)
returns boolean
language plpgsql
stable
security invoker
set search_path = ''
set plan_cache_mode = auto
as $$
begin
  return exists (
    select 1
    from public.categories c
    where c.id = cat_id
      and c.user_id = auth.uid()
  )
  or (
    exists (
      select 1
      from public.category_shares s
      where s.category_id = cat_id
        and s.invited_email = public.caller_email()
        and s.role = 'editor'
    )
    and cat_id = any(array(select public.granted_category_ids()))
  );
end
$$;

-- The caller's email once per statement, as auth.uid() already is, not once per grant.
alter policy "select own or invited category_shares"
on public.category_shares
using (
  owner_user_id = (select auth.uid())
  or invited_email = (select public.caller_email())
);

-- As 0040, but write access is asked only of photographs without a fingerprint, and only for one page of them.
create or replace function public.list_unindexed_photographs(
  model_name text,
  after_id uuid default null
)
returns table (
  image_id uuid,
  path_full text,
  path_thumb text
)
language plpgsql
stable
security invoker
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
declare
  candidates uuid[] := public.readable_photograph_ids();
  missing uuid[] := array(
    select c.id
    from unnest(candidates) as c (id)
    where (after_id is null or c.id > after_id)
      and not exists (
        select 1
        from public.image_embeddings e
        where e.image_id = c.id and e.model = model_name
      )
  );
begin
  return query
  select im.id, im.path_full, im.path_thumb
  from public.images im
  where im.id = any(missing)
    and public.has_item_write_access(im.item_id, im.user_id)
  order by im.id
  -- max_rows in config.toml and the client's POSTGREST_MAX_ROWS: a full page still means ask again.
  limit 1000;
end
$$;

commit;
