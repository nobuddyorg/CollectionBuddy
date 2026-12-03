-- Hosted Supabase gives the API roles no USAGE on schema extensions, so storing or comparing a fingerprint failed there (42501); the local stack granted it.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Match production, so the tests meet what it does.
revoke usage on schema extensions from anon, authenticated;

-- PostgREST names a column's and an argument's type when it reads a request body, and this name is one the callers may resolve.
create domain public.photograph_fingerprint as extensions.halfvec(384);

-- squawk-ignore changing-column-type -- a domain over the same type and typmod is binary coercible: no rewrite (same filenode on a seeded table).
alter table public.image_embeddings alter column embedding type public.photograph_fingerprint;

-- A SQL-standard body is resolved here, by the owner, so the caller needs no access to the operator's schema to run it.
create function public.fingerprint_distance(
  a public.photograph_fingerprint,
  b public.photograph_fingerprint
)
returns double precision
language sql
immutable
strict
parallel safe
security invoker
set search_path = ''
begin atomic
  select (a operator(extensions.<=>) b)::double precision;
end;

revoke execute on function public.fingerprint_distance(public.photograph_fingerprint, public.photograph_fingerprint) from public, anon;
grant execute on function public.fingerprint_distance(public.photograph_fingerprint, public.photograph_fingerprint) to authenticated;

-- squawk-ignore ban-drop-function -- recreated below in this transaction, same name and arguments, so no bundle's call changes.
drop function public.find_similar_photographs(extensions.halfvec, text, int);

create function public.find_similar_photographs(
  query_embedding public.photograph_fingerprint,
  model_name text,
  match_count int default 12
)
returns table (
  item_id uuid,
  title text,
  place text,
  category_id uuid,
  category_name text,
  image_id uuid,
  path_full text,
  path_thumb text,
  distance double precision
)
language plpgsql
stable
security invoker
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
declare
  candidates uuid[] := public.readable_photograph_ids();
begin
  return query
  with best as (
    select distinct on (im.item_id)
      im.item_id,
      im.id,
      im.path_full,
      im.path_thumb,
      public.fingerprint_distance(e.embedding, query_embedding) as distance
    from public.image_embeddings e
    join public.images im on im.id = e.image_id
    where e.image_id = any(candidates)
      and e.model = model_name
    order by im.item_id, distance, im.id
  )
  select
    b.item_id,
    i.title,
    i.place,
    c.id,
    c.name,
    b.id,
    b.path_full,
    b.path_thumb,
    b.distance
  from best b
  join public.items i on i.id = b.item_id
  left join lateral (
    select ca.id, ca.name
    from public.item_categories ic
    join public.categories ca on ca.id = ic.category_id
    where ic.item_id = b.item_id
    order by ic.created_at, ca.id
    limit 1
  ) c on true
  order by b.distance, b.item_id
  limit least(greatest(match_count, 1), 24);
end
$$;

revoke execute on function public.find_similar_photographs(public.photograph_fingerprint, text, int) from public, anon;
grant execute on function public.find_similar_photographs(public.photograph_fingerprint, text, int) to authenticated;

commit;
