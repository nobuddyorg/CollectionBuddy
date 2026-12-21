-- The catalogue page, now also narrowed to one tag, a card's tag chip; 0038's search_category_entries stays for the previous bundle and goes once it is retired.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- search_category_entries' check, rows and order under a new name, since an added argument is a new signature; a like_pattern, at_place or with_tag left out filters nothing.
-- with_tag is one stored tag, matched exactly; like at_place's equality, it reaches items through a trigram index rather than a sequential scan.
create function public.filter_category_entries(
  cat_id uuid,
  page_from int,
  page_to int,
  like_pattern text default null,
  at_place text default null,
  with_tag text default null
)
returns table (
  id uuid,
  title text,
  description text,
  place text,
  place_lat double precision,
  place_lng double precision,
  tags text[],
  total_count bigint,
  images jsonb
)
language plpgsql
stable
security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
begin
  return query
  select
    page.id,
    page.title,
    page.description,
    page.place,
    page.place_lat,
    page.place_lng,
    page.tags,
    page.total_count,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', im.id,
            'item_id', im.item_id,
            'path_full', im.path_full,
            'path_thumb', im.path_thumb
          )
          order by im.id is not distinct from page.cover_image_id desc, im.created_at, im.id
        )
        from public.images im
        where im.item_id = page.id
      ),
      '[]'::jsonb
    )
  from (
    select
      i.id,
      i.title,
      i.description,
      i.place,
      i.place_lat,
      i.place_lng,
      i.tags,
      i.cover_image_id,
      i.created_at,
      count(*) over () as total_count
    from public.items i
    join public.item_categories ic on ic.item_id = i.id
    where ic.category_id = cat_id
      and (
        i.user_id = (select auth.uid())
        or (select public.has_category_read_access(cat_id))
      )
      and (
        like_pattern is null
        or i.title ilike like_pattern
        or i.description ilike like_pattern
        or i.place ilike like_pattern
        or i.tags_text ilike like_pattern
      )
      and (at_place is null or i.place = at_place)
      -- The LIKE on tags_text only lets idx_items_tags_text_trgm narrow the rows; the exact match is the any().
      and (
        with_tag is null
        or (
          i.tags_text like '%' || replace(replace(replace(with_tag, '\', '\\'), '%', '\%'), '_', '\_') || '%'
          and with_tag = any(i.tags)
        )
      )
    order by i.created_at desc, i.id desc
    offset page_from
    limit (page_to - page_from + 1)
  ) page
  order by page.created_at desc, page.id desc;
end
$$;

revoke execute on function public.filter_category_entries(uuid, int, int, text, text, text) from public, anon;
grant execute on function public.filter_category_entries(uuid, int, int, text, text, text) to authenticated;

commit;
