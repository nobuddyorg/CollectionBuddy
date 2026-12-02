-- "Do I already have this?" (#945): a fingerprint per photograph, readable exactly where the photograph is, and the two RPCs that use them.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- halfvec needs pgvector 0.7; in its own schema, like the other extensions, so nothing in public shadows its operators.
create extension if not exists vector with schema extensions;

-- One row per photograph and model; the check is the list of models, so a client cannot store more rows per photograph than it names.
create table public.image_embeddings (
  image_id uuid not null references public.images (id) on delete cascade,
  model text not null,
  embedding extensions.halfvec(384) not null,
  created_at timestamptz not null default now(),
  primary key (image_id, model),
  constraint image_embeddings_known_model check (model in ('dinov2-small-int8'))
);

alter table public.image_embeddings enable row level security;

-- The photograph's own audience and no other: the subquery reads images under images' own select policy.
create policy "select fingerprints of readable photographs"
on public.image_embeddings
for select
to authenticated
using (
  exists (
    select 1
    from public.images im
    where im.id = image_embeddings.image_id
  )
);

-- Whoever may add a photograph to the entry: its owner, or an editor of every collection it is in.
create policy "insert fingerprints of writable photographs"
on public.image_embeddings
for insert
to authenticated
with check (
  exists (
    select 1
    from public.images im
    where im.id = image_embeddings.image_id
      and public.has_item_write_access(im.item_id, im.user_id)
  )
);

-- No update or delete policy: a fingerprint is written once and goes with its photograph.
revoke all on table public.image_embeddings from anon, authenticated;
grant select, insert on table public.image_embeddings to authenticated;

-- The photographs the caller reads, by the two paths the images policy allows: as the entry's owner, or through an active grant.
-- Collected first, so each call's fingerprint read is planned for its own ids (idx_images_user_sizes, idx_item_categories_cat_created).
create function public.readable_photograph_ids()
returns uuid[]
language plpgsql
stable
security invoker
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
declare
  granted uuid[] := array(select public.granted_category_ids());
begin
  return array(
    select im.id
    from public.images im
    where im.user_id = (select auth.uid())
    union
    select im.id
    from public.item_categories ic
    join public.images im on im.item_id = ic.item_id
    where ic.category_id = any(granted)
  );
end
$$;

revoke execute on function public.readable_photograph_ids() from public, anon;
grant execute on function public.readable_photograph_ids() to authenticated;

-- The entries whose photographs look most like the query, best photograph per entry, nearest first, from every collection the caller reads.
-- Exact cosine distance, no vector index: one owner's photographs are bounded by the photo quota, and each fingerprint is read by image_embeddings_pkey.
create function public.find_similar_photographs(
  query_embedding extensions.halfvec,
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
      (e.embedding operator(extensions.<=>) query_embedding)::double precision as distance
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

revoke execute on function public.find_similar_photographs(extensions.halfvec, text, int) from public, anon;
grant execute on function public.find_similar_photographs(extensions.halfvec, text, int) to authenticated;

-- The photographs the caller may fingerprint that no fingerprint of this model covers yet, by id after `after_id`, for the backfill to page.
create function public.list_unindexed_photographs(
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
begin
  return query
  select im.id, im.path_full, im.path_thumb
  from public.images im
  where im.id = any(candidates)
    and (after_id is null or im.id > after_id)
    and not exists (
      select 1
      from public.image_embeddings e
      where e.image_id = im.id and e.model = model_name
    )
    and public.has_item_write_access(im.item_id, im.user_id)
  order by im.id;
end
$$;

revoke execute on function public.list_unindexed_photographs(text, uuid) from public, anon;
grant execute on function public.list_unindexed_photographs(text, uuid) to authenticated;

commit;
