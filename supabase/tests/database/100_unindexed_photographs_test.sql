-- What 0044 makes cheaper: list_unindexed_photographs() as the lookup's backfill pages it, and category_shares' read policy; rls/fingerprints.spec.ts and rls/viewer-share.spec.ts prove who sees what through PostgREST.
begin;
select no_plan();

\ir _helpers.psql

set local track_functions = 'all';

-- Calls of one function so far in this transaction.
create or replace function pg_temp.calls_of(p_function text)
returns bigint
language sql
as $$
  select coalesce(sum(f.calls), 0)::bigint
  from pg_catalog.pg_stat_xact_user_functions f
  where f.schemaname = 'public' and f.funcname = p_function
$$;

create or replace function pg_temp.unindexed(p_after uuid default null)
returns uuid[]
language sql
as $$
  select array(select u.image_id from public.list_unindexed_photographs('dinov2-small-int8', p_after) as u)
$$;

create or replace function pg_temp.fingerprint(p_image_id uuid)
returns void
language sql
as $$
  insert into public.image_embeddings (image_id, model, embedding)
  values (p_image_id, 'dinov2-small-int8', array_fill(0.05::real, array[384])::public.photograph_fingerprint)
$$;

select gen_random_uuid() as owner_id, gen_random_uuid() as viewer_id, gen_random_uuid() as editor_id \gset
select pg_temp.auth_as(:'owner_id'::uuid, 'unindexed-owner@collectionbuddy.test');
insert into public.categories (name) values ('Unindexed (pgTAP)')
returning id as category_id \gset
insert into public.items (title) values ('Three photographs')
returning id as item_id \gset
insert into public.item_categories (item_id, category_id) values (:'item_id'::uuid, :'category_id'::uuid);
insert into public.category_shares (category_id, invited_email, role) values
  (:'category_id'::uuid, 'unindexed-viewer@collectionbuddy.test', 'viewer'),
  (:'category_id'::uuid, 'unindexed-editor@collectionbuddy.test', 'editor');

select
  '00000000-0000-4000-8000-000000000001' as first_id,
  '00000000-0000-4000-8000-000000000002' as second_id,
  '00000000-0000-4000-8000-000000000003' as third_id \gset
insert into public.images (id, item_id, path_full)
select
  photo.id,
  :'item_id'::uuid as item_id,
  :'owner_id' || '/' || :'item_id' || '/' || photo.id || '.webp' as path_full
from unnest(array[:'first_id', :'second_id', :'third_id']::uuid[]) as photo (id);
select pg_temp.fingerprint(:'second_id'::uuid);

select is(pg_temp.unindexed(), array[:'first_id', :'third_id']::uuid[],
  'the owner is offered what has no fingerprint, in id order');
select is(pg_temp.unindexed(:'first_id'::uuid), array[:'third_id']::uuid[],
  'a later page starts after the id it is given');
select is(pg_temp.unindexed(:'third_id'::uuid), array[]::uuid[],
  'and past the last one there is none');

select pg_temp.auth_as(:'viewer_id'::uuid, 'unindexed-viewer@collectionbuddy.test');
select is((select count(*) from public.images), 3::bigint, 'a viewer reads the photographs');
select is(pg_temp.unindexed(), array[]::uuid[], 'but may fingerprint none, so is offered none');

select pg_temp.auth_as(:'editor_id'::uuid, 'unindexed-editor@collectionbuddy.test');
select is(pg_temp.unindexed(), array[:'first_id', :'third_id']::uuid[],
  'an editor is offered the owner''s photographs');

-- Write access costs a function call per photograph, so a finished index asks for none.
select pg_temp.fingerprint(:'first_id'::uuid);
select pg_temp.fingerprint(:'third_id'::uuid);
reset role;
select pg_temp.calls_of('has_item_write_access') as checks_before \gset
select pg_temp.auth_as(:'owner_id'::uuid, 'unindexed-owner@collectionbuddy.test');
select is(pg_temp.unindexed(), array[]::uuid[], 'with every photograph fingerprinted nothing is left');
select pg_temp.auth_as(:'editor_id'::uuid, 'unindexed-editor@collectionbuddy.test');
select is(pg_temp.unindexed(), array[]::uuid[], 'nor for the editor');
reset role;
select is(pg_temp.calls_of('has_item_write_access') - :checks_before, 0::bigint,
  'and no photograph''s write access was asked');

-- A full page is 1,000, PostgREST's max_rows, so the client asks again; sizes stored first, or the rows would pass the quota.
select gen_random_uuid() as collector_id \gset
select pg_temp.auth_as(:'collector_id'::uuid, 'unindexed-collector@collectionbuddy.test');
insert into public.items (title) values ('Many photographs')
returning :'collector_id' || '/' || id as prefix, id as many_item_id \gset
reset role;
insert into storage.objects (bucket_id, name, metadata)
select
  'item-images' as bucket_id,
  :'prefix' || '/' || g || '.webp' as name,
  '{"size": 1}' as metadata
from generate_series(1, 1002) as g;
select pg_temp.auth_as(:'collector_id'::uuid, 'unindexed-collector@collectionbuddy.test');
insert into public.images (item_id, path_full)
select
  :'many_item_id'::uuid as item_id,
  :'prefix' || '/' || g || '.webp' as path_full
from generate_series(1, 1002) as g;
select pg_temp.unindexed() as first_page \gset
select ok(:'first_page'::uuid[] = array(select im.id from public.images im order by im.id limit 1000),
  'one call answers at most one page');
select is(pg_temp.unindexed((:'first_page'::uuid[])[1000]), array(select im.id from public.images im order by im.id offset 1000),
  'and the call after it the rest');

-- category_shares' read policy asks for the caller's email once per statement, however many grants it holds; read whole, as a small table is.
select pg_temp.auth_as(:'owner_id'::uuid, 'unindexed-owner@collectionbuddy.test');
insert into public.categories (name) select 'Granted ' || g from generate_series(1, 20) as g;
insert into public.category_shares (category_id, invited_email)
select
  c.id,
  'unindexed-viewer@collectionbuddy.test' as invited_email
from public.categories c
where c.name like 'Granted %';
reset role;
set local enable_indexscan = off;
set local enable_bitmapscan = off;
select pg_temp.calls_of('caller_email') as emails_before \gset
select pg_temp.auth_as(:'viewer_id'::uuid, 'unindexed-viewer@collectionbuddy.test');
select is((select count(*) from public.category_shares), 21::bigint, 'a grantee sees every grant of its own');
reset role;
select is(pg_temp.calls_of('caller_email') - :emails_before, 1::bigint,
  'and its email was read once for them all');

select * from finish();
rollback;
