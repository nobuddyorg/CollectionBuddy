-- Shaping of both read RPCs once authorization is settled; search bypasses RLS (definer), so nothing re-checks a lost ILIKE branch.
begin;
select no_plan();

\ir _helpers.psql

-- WITH ORDINALITY keeps the function's own row order; aggregating without it would re-sort.
create or replace function pg_temp.search_page(
  p_category_id uuid, p_term text, p_from int, p_to int
)
returns text[]
language sql
as $$
  select coalesce(array_agg(x.title order by x.ord), array[]::text[])
  from public.filter_category_entries(p_category_id, p_from, p_to, '%' || p_term || '%')
    with ordinality as x(id, title, description, place, place_lat, place_lng, tags, total_count, images, ord)
$$;

create or replace function pg_temp.search_total(
  p_category_id uuid, p_term text, p_from int, p_to int
)
returns bigint
language sql
as $$
  select max(total_count)
  from public.filter_category_entries(p_category_id, p_from, p_to, '%' || p_term || '%')
$$;

-- The first match's photograph paths, in the order the function carries them.
create or replace function pg_temp.search_photos(p_category_id uuid, p_term text)
returns text[]
language sql
as $$
  select coalesce(array_agg(p.photo ->> 'path_full' order by p.ord), array[]::text[])
  from public.filter_category_entries(p_category_id, 0, 0, '%' || p_term || '%') s,
    jsonb_array_elements(s.images) with ordinality as p(photo, ord)
$$;

select gen_random_uuid() as owner_id, gen_random_uuid() as grantee_id \gset

select pg_temp.auth_as(:'owner_id'::uuid, 'shaping-owner@collectionbuddy.test');
insert into public.categories (name) values ('Shaping (pgTAP)')
returning id as category_id \gset
insert into public.categories (name) values ('Shaping, other (pgTAP)')
returning id as other_category_id \gset

-- Five matches with distinct creation times, plus one in the other collection that must never appear.
insert into public.items (title, created_at) values
  ('Probe one', now() - interval '5 hours'),
  ('Probe two', now() - interval '4 hours'),
  ('Probe three', now() - interval '3 hours'),
  ('Probe four', now() - interval '2 hours'),
  ('Probe five', now() - interval '1 hour');
insert into public.items (title) values ('Probe elsewhere')
returning id as elsewhere_id \gset

insert into public.item_categories (item_id, category_id)
select i.id, :'category_id'::uuid from public.items i where i.title like 'Probe %' and i.id <> :'elsewhere_id'::uuid;
insert into public.item_categories (item_id, category_id)
values (:'elsewhere_id'::uuid, :'other_category_id'::uuid);

-- The page window, and the order the catalogue renders in.
select is(
  pg_temp.search_page(:'category_id'::uuid, 'Probe', 0, 1),
  array['Probe five', 'Probe four'],
  'the first page is the two newest matches, newest first'
);

select is(
  pg_temp.search_page(:'category_id'::uuid, 'Probe', 2, 3),
  array['Probe three', 'Probe two'],
  'the next window continues where it left off rather than restarting'
);

select is(
  pg_temp.search_page(:'category_id'::uuid, 'Probe', 4, 5),
  array['Probe one'],
  'a window running past the end returns what is left, not an error'
);

select is(
  pg_temp.search_page(:'category_id'::uuid, 'Probe', 99, 108),
  array[]::text[],
  'and a window entirely past the end returns nothing'
);

-- The pager renders total_count, so a window-sized value would silently cap navigation at page one.
select is(
  pg_temp.search_total(:'category_id'::uuid, 'Probe', 0, 1),
  5::bigint,
  'total_count counts every match in the collection, not the rows in the page'
);

-- Inserted newest first, so the oldest-first order, as the unsearched embed has it (0030), comes from the function.
select i.id as five_id from public.items i where i.title = 'Probe five' \gset
select i.id as four_id from public.items i where i.title = 'Probe four' \gset
insert into public.images (item_id, path_full, created_at) values
  (:'five_id'::uuid, :'owner_id' || '/' || :'five_id' || '/second.webp', now() - interval '1 minute'),
  (:'five_id'::uuid, :'owner_id' || '/' || :'five_id' || '/first.webp', now() - interval '2 minutes'),
  (:'four_id'::uuid, :'owner_id' || '/' || :'four_id' || '/other.webp', now());

select is(
  pg_temp.search_photos(:'category_id'::uuid, 'Probe five'),
  array[
    :'owner_id' || '/' || :'five_id' || '/first.webp',
    :'owner_id' || '/' || :'five_id' || '/second.webp'
  ],
  'a row carries its own entry''s photographs, oldest first, and no other entry''s'
);

select is(
  (select s.images
   from public.filter_category_entries(:'category_id'::uuid, 0, 0, '%Probe three%') s),
  '[]'::jsonb,
  'an entry without photographs carries an empty list, not null'
);

select is(
  (select array_agg(key order by key)
   from public.filter_category_entries(:'category_id'::uuid, 0, 0, '%Probe four%') s,
     jsonb_array_elements(s.images) photo,
     jsonb_object_keys(photo) key),
  array['id', 'item_id', 'path_full', 'path_thumb'],
  'a carried photograph names its row and paths, and nothing else of the row'
);

-- Scoping against a satisfiable filter: a match in another of the caller's collections stays out (TEST_STRATEGY.md §7 rule 4).
select is(
  pg_temp.search_page(:'category_id'::uuid, 'elsewhere', 0, 9),
  array[]::text[],
  'a matching entry in another collection of the caller''s own is not returned'
);

-- Each ILIKE branch is its own OR with its own trigram index; losing one is invisible to every authorization test.
insert into public.items (title, description, place, tags) values
  ('Branch entry', E'Eine Beschreibung\nmit Silberglanz', 'Kölnisch Wasser', array['Reichsmark', 'silber'])
returning id as branch_item \gset
insert into public.item_categories (item_id, category_id)
values (:'branch_item'::uuid, :'category_id'::uuid);

select is(
  pg_temp.search_page(:'category_id'::uuid, 'Branch entry', 0, 9),
  array['Branch entry'],
  'a term matches against the title'
);
select is(
  pg_temp.search_page(:'category_id'::uuid, 'Silberglanz', 0, 9),
  array['Branch entry'],
  'and against the description, on a line after its first (0027)'
);
select is(
  pg_temp.search_page(:'category_id'::uuid, 'Kölnisch', 0, 9),
  array['Branch entry'],
  'and against the place'
);
select is(
  pg_temp.search_page(:'category_id'::uuid, 'Reichsmark', 0, 9),
  array['Branch entry'],
  'and against the tags, through the generated tags_text column'
);

-- Every case above searches with the stored casing, so a like in place of ILIKE would pass them all.
select is(
  pg_temp.search_page(:'category_id'::uuid, 'sILBERGLANZ', 0, 9),
  array['Branch entry'],
  'matching ignores case'
);

-- at_place is the map's exact pin text (0038), so neither a fragment nor another casing may widen it into a second search.
create or replace function pg_temp.place_page(p_category_id uuid, p_pattern text, p_place text)
returns text[]
language sql
as $$
  select coalesce(array_agg(title order by title), array[]::text[])
  from public.filter_category_entries(p_category_id, 0, 9, p_pattern, p_place)
$$;

select is(
  pg_temp.place_page(:'category_id'::uuid, null, 'Kölnisch Wasser'),
  array['Branch entry'],
  'a place alone narrows to the entries at exactly that place'
);
select is(
  pg_temp.place_page(:'category_id'::uuid, null, 'Kölnisch'),
  array[]::text[],
  'a fragment of the place is not a match'
);
select is(
  pg_temp.place_page(:'category_id'::uuid, null, 'kölnisch wasser'),
  array[]::text[],
  'nor is the place in another casing'
);
select is(
  pg_temp.place_page(:'category_id'::uuid, '%Probe%', 'Kölnisch Wasser'),
  array[]::text[],
  'a term and a place both apply'
);
select is(
  pg_temp.place_page(:'category_id'::uuid, '%Reichsmark%', 'Kölnisch Wasser'),
  array['Branch entry'],
  'so an entry matching both is found'
);
select is(
  (select max(total_count)
   from public.filter_category_entries(:'category_id'::uuid, 0, 0, null, 'Kölnisch Wasser')),
  1::bigint,
  'total_count counts the entries at the place, not the whole collection'
);

-- with_tag is a card's tag chip (0042), one stored tag, so neither a fragment nor another casing may widen it into a second search.
create or replace function pg_temp.tag_page(p_category_id uuid, p_pattern text, p_place text, p_tag text)
returns text[]
language sql
as $$
  select coalesce(array_agg(title order by title), array[]::text[])
  from public.filter_category_entries(p_category_id, 0, 9, p_pattern, p_place, p_tag)
$$;

select is(
  pg_temp.tag_page(:'category_id'::uuid, null, null, 'Reichsmark'),
  array['Branch entry'],
  'a tag alone narrows to the entries carrying exactly that tag'
);
select is(
  pg_temp.tag_page(:'category_id'::uuid, null, null, 'Reichs'),
  array[]::text[],
  'a fragment of the tag is not a match'
);
select is(
  pg_temp.tag_page(:'category_id'::uuid, null, null, 'reichsmark'),
  array[]::text[],
  'nor is the tag in another casing'
);
select is(
  pg_temp.tag_page(:'category_id'::uuid, '%Probe%', null, 'Reichsmark'),
  array[]::text[],
  'a term and a tag both apply'
);
select is(
  pg_temp.tag_page(:'category_id'::uuid, null, 'Kölnisch Wasser', 'Reichsmark'),
  array['Branch entry'],
  'and a place and a tag, so an entry matching both is found'
);
select is(
  (select max(total_count)
   from public.filter_category_entries(:'category_id'::uuid, 0, 0, null, null, 'Reichsmark')),
  1::bigint,
  'total_count counts the entries carrying the tag, not the whole collection'
);

-- LIKE's own characters in a tag: the trigram prefilter escapes them, so a tag still finds itself.
insert into public.items (title, tags) values ('Odd tags', array['a\b', '100%', 'x_y'])
returning id as odd_id \gset
insert into public.item_categories (item_id, category_id)
values (:'odd_id'::uuid, :'other_category_id'::uuid);
select is(
  pg_temp.tag_page(:'other_category_id'::uuid, null, null, 'a\b'),
  array['Odd tags'],
  'a tag holding a backslash finds its entry'
);
select is(
  pg_temp.tag_page(:'other_category_id'::uuid, null, null, '100%'),
  array['Odd tags'],
  'and one holding a percent sign'
);
select is(
  pg_temp.tag_page(:'other_category_id'::uuid, null, null, 'x%'),
  array[]::text[],
  'while a percent sign in the filter is no wildcard'
);

-- has_category_read_access ignores the role, so an editor grant reads as a viewer grant (060) does.
insert into public.category_shares (category_id, invited_email, role)
values (:'category_id'::uuid, 'shaping-grantee@collectionbuddy.test', 'editor');

select pg_temp.auth_as(:'grantee_id'::uuid, 'shaping-grantee@collectionbuddy.test');
select is(
  pg_temp.search_page(:'category_id'::uuid, 'Probe five', 0, 9),
  array['Probe five'],
  'an editor grant opens search on the shared collection, the same as a viewer grant does'
);

-- list_category_places is security invoker (0026), so a grantee's own RLS decides; re-issued as a viewer grant, since the search cases left an editor grant.
select pg_temp.auth_as(:'owner_id'::uuid, 'shaping-owner@collectionbuddy.test');
delete from public.category_shares where category_id = :'category_id'::uuid;
insert into public.category_shares (category_id, invited_email)
values (:'category_id'::uuid, 'shaping-grantee@collectionbuddy.test');

select pg_temp.auth_as(:'grantee_id'::uuid, 'shaping-grantee@collectionbuddy.test');
select is(
  (select array_agg(place order by place)
   from public.list_category_places(:'category_id'::uuid, null)),
  array['Kölnisch Wasser'],
  'a grantee sees the places of the shared collection through the map RPC'
);

-- The map's search narrows by the same four columns as the catalogue's, invoker-side, so both views agree on a match.
select is(
  (select array_agg(place order by place)
   from public.list_category_places(:'category_id'::uuid, '%Reichsmark%')),
  array['Kölnisch Wasser'],
  'and a like_pattern narrows those places by tag, the same as the catalogue search'
);

select is(
  (select array_agg(place order by place)
   from public.list_category_places(:'category_id'::uuid, '%zzzznothing%')),
  null,
  'a pattern matching nothing leaves no places at all'
);

select * from finish();
rollback;
