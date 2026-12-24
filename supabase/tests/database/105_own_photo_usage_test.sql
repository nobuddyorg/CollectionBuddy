-- own_photo_usage() (0047): the owner's own photographs, an editor's on the owner's entry included, and never what a grant merely shows; rls/photo-usage.spec.ts proves it through PostgREST.
begin;
select no_plan();

\ir _helpers.psql

select gen_random_uuid() as owner_id, gen_random_uuid() as editor_id \gset

select pg_temp.auth_as(:'owner_id'::uuid, 'usage-owner@collectionbuddy.test');
select results_eq(
  'select photo_count, used_bytes from public.own_photo_usage()',
  'values (0::bigint, 0::bigint)',
  'an account without photographs has used nothing, rather than null'
);

insert into public.categories (name) values ('Usage (pgTAP)') returning id as category_id \gset
insert into public.items (title) values ('Usage') returning id as item_id \gset
insert into public.item_categories (item_id, category_id) values (:'item_id', :'category_id');
insert into public.category_shares (category_id, invited_email, role)
values (:'category_id', 'usage-editor@collectionbuddy.test', 'editor');
select :'owner_id' || '/' || :'item_id' as owner_prefix, :'editor_id' || '/' || :'item_id' as editor_prefix \gset

reset role;
insert into storage.objects (bucket_id, name, metadata) values
('item-images', :'owner_prefix' || '/a.webp', '{"size": 1000}'),
('item-images', :'owner_prefix' || '/a.thumb.webp', '{"size": 30}'),
('item-images', :'editor_prefix' || '/b.webp', '{"size": 500}');

select pg_temp.auth_as(:'owner_id'::uuid, 'usage-owner@collectionbuddy.test');
insert into public.images (item_id, path_full, path_thumb)
values (:'item_id', :'owner_prefix' || '/a.webp', :'owner_prefix' || '/a.thumb.webp');
select pg_temp.auth_as(:'editor_id'::uuid, 'usage-editor@collectionbuddy.test');
insert into public.images (item_id, path_full) values (:'item_id', :'editor_prefix' || '/b.webp');

select is(
  (select count(*) from public.images),
  2::bigint,
  'the editor reads both photographs of the shared entry'
);
select results_eq(
  'select photo_count, used_bytes from public.own_photo_usage()',
  'values (0::bigint, 0::bigint)',
  'yet neither counts towards the editor'
);

select pg_temp.auth_as(:'owner_id'::uuid, 'usage-owner@collectionbuddy.test');
select results_eq(
  'select photo_count, used_bytes from public.own_photo_usage()',
  'values (2::bigint, 1530::bigint)',
  'the owner has used both, thumbnail included'
);

select * from finish();
rollback;
