-- An owner's ceilings on text, on the number of photographs and stored objects, and on what an upload carries (0046) and where it starts (0049); rls/quotas.spec.ts proves the text one through PostgREST.
begin;
select no_plan();

\ir _helpers.psql

select gen_random_uuid() as owner_id, gen_random_uuid() as editor_id, gen_random_uuid() as neighbour_id \gset

-- Text: 1,048 entries of 10,000 bytes and one of 5,760 come to exactly 10 MiB.
select pg_temp.auth_as(:'owner_id'::uuid, 'text-owner@collectionbuddy.test');
insert into public.categories (name) values ('Text (pgTAP)')
returning id as category_id \gset
select lives_ok(
  'insert into public.items (title, description) select ''t'', repeat(''d'', 9999) from generate_series(1, 1048)',
  'an owner under 10 MiB of text may add more'
);
select lives_ok(
  'insert into public.items (title, description, place, tags) values (''last'', repeat(''d'', 5746), ''Rom'', ''{ab,äö}'')',
  'up to exactly 10 MiB, title, description, place and tags counted in bytes'
);
select throws_ok(
  'insert into public.items (title) values (''x'')',
  'PT507', 'text quota of 10 MiB reached',
  'one byte more is refused'
);
select throws_ok(
  format('select public.create_items_in_category(%L, %L)', :'category_id', '[{"title": "x"}]'),
  'PT507', 'text quota of 10 MiB reached',
  'through the form''s and the import''s RPC too'
);
select throws_ok(
  'update public.items set place = ''Roma'' where title = ''last''',
  'PT507', 'text quota of 10 MiB reached',
  'and so is an edit that adds a byte'
);
select throws_ok(
  'update public.items set tags = ''{ab,äöü}'' where title = ''last''',
  'PT507', 'text quota of 10 MiB reached',
  'in the tags as well'
);
select lives_ok(
  'update public.items set place = ''Bon'' where title = ''last''',
  'an edit that adds nothing passes at the ceiling'
);

-- An editor's words in the owner's entry are the owner's text.
insert into public.category_shares (category_id, invited_email, role)
values (:'category_id'::uuid, 'text-editor@collectionbuddy.test', 'editor');
insert into public.item_categories (item_id, category_id)
select id, :'category_id'::uuid from public.items where title = 'last';
select pg_temp.auth_as(:'editor_id'::uuid, 'text-editor@collectionbuddy.test');
select throws_ok(
  'update public.items set place = ''Bonn'' where title = ''last''',
  'PT507', 'text quota of 10 MiB reached',
  'an editor cannot take the owner past the ceiling'
);
select lives_ok(
  format('select public.create_items_in_category(%L, %L)', :'category_id', '[{"title": "by the editor"}]'),
  'but still adds an entry of their own, on their own ceiling'
);

-- A collection already past the ceiling when 0046 arrived stays editable, as long as it does not grow.
reset role;
alter table public.items disable trigger trg_items_text_quota_insert;
select pg_temp.auth_as(:'owner_id'::uuid, 'text-owner@collectionbuddy.test');
insert into public.items (title, description) values ('past', repeat('d', 9000));
reset role;
alter table public.items enable trigger trg_items_text_quota_insert;
select pg_temp.auth_as(:'owner_id'::uuid, 'text-owner@collectionbuddy.test');
select lives_ok(
  'update public.items set place_lat = 1, place_lng = 1 where title = ''past''',
  'an owner past the ceiling may still move an entry, which adds no text'
);
select lives_ok(
  'update public.items set description = repeat(''d'', 8000) where title = ''past''',
  'an owner past the ceiling may shorten an entry, though still past it'
);
select throws_ok(
  'update public.items set description = repeat(''d'', 8001) where title = ''past''',
  'PT507', 'text quota of 10 MiB reached',
  'but not lengthen it again'
);
select lives_ok(
  'delete from public.items where title in (''past'', ''last'')',
  'and may delete'
);
select lives_ok(
  'insert into public.items (title) values (''room again'')',
  'which makes room at once'
);

-- Photographs: 10,000 per owner, one byte each, so only their number is in question.
select pg_temp.auth_as(:'neighbour_id'::uuid, 'count-owner@collectionbuddy.test');
insert into public.items (title) values ('Many photographs')
returning id as counted_item_id, :'neighbour_id'::text || '/' || id::text as counted_prefix \gset
reset role;
insert into storage.objects (bucket_id, name, metadata)
select 'item-images' as bucket_id, :'counted_prefix' || '/' || g || '.webp' as name, '{"size": 1}'::jsonb as metadata from generate_series(1, 10001) g;
select pg_temp.auth_as(:'neighbour_id'::uuid, 'count-owner@collectionbuddy.test');
select lives_ok(
  format(
    'insert into public.images (item_id, path_full) select %L, %L || g || ''.webp'' from generate_series(1, 10000) g',
    :'counted_item_id', :'counted_prefix' || '/'
  ),
  'an owner may hold 10,000 photographs'
);
select throws_ok(
  format('insert into public.images (item_id, path_full) values (%L, %L)', :'counted_item_id', :'counted_prefix' || '/10001.webp'),
  'PT507', 'photo quota of 10000 reached',
  'the 10,001st is refused, however small'
);

-- Objects: 25,000 under one uploader's prefix, recorded or not.
reset role;
insert into storage.objects (bucket_id, name, metadata)
select 'item-images' as bucket_id, :'counted_prefix' || '/loose-' || g || '.webp' as name, '{"size": 1}'::jsonb as metadata from generate_series(1, 14998) g;
select pg_temp.auth_as(:'neighbour_id'::uuid, 'count-owner@collectionbuddy.test');
select lives_ok(pg_temp.upload_statement(:'counted_prefix' || '/fits.webp'),
  'an uploader holding 24,999 objects uploads one more');
select throws_ok(pg_temp.upload_statement(:'counted_prefix' || '/too-many.webp'), '42501',
  'new row violates row-level security policy for table "objects"',
  'and at 25,000 no other');
select pg_temp.auth_as(:'owner_id'::uuid, 'text-owner@collectionbuddy.test');
select lives_ok(
  pg_temp.upload_statement((select :'owner_id'::text || '/' || id::text || '/unaffected.webp' from public.items where title = 'room again')),
  'while another collector still uploads'
);

-- What an upload may carry besides its bytes: Storage keeps custom metadata in this database, and a signed URL's upload runs as the service.
select :'owner_id'::text || '/' || id::text as owner_prefix from public.items where title = 'room again' \gset
create function pg_temp.upload_with(p_name text, p_user_metadata jsonb)
returns text
language sql
as $$
  select format('insert into storage.objects (bucket_id, name, user_metadata) values (''item-images'', %L, %L)', p_name, p_user_metadata)
$$;
select lives_ok(pg_temp.upload_with(:'owner_prefix' || '/empty.webp', '{}'),
  'an upload with the empty metadata Storage records by itself passes');
select throws_ok(pg_temp.upload_with(:'owner_prefix' || '/note.webp', jsonb_build_object('note', repeat('n', 1024))), '42501',
  'new row violates row-level security policy for table "objects"',
  'one with more than 1 kB of custom metadata does not');
select set_config('storage.operation', 'storage.object.upload', true);
select lives_ok(pg_temp.upload_with(:'owner_prefix' || '/plain.webp', '{}'),
  'nor does naming the operation get in the way of an upload');
select set_config('storage.operation', 'storage.object.sign_upload_url', true);
select throws_ok(pg_temp.upload_with(:'owner_prefix' || '/signed.webp', '{}'), '42501',
  'new row violates row-level security policy for table "objects"',
  'and no signed upload URL is issued, whose upload would skip this policy');
select set_config('storage.operation', 'storage.s3.upload.create_multipart', true);
select throws_ok(pg_temp.upload_with(:'owner_prefix' || '/multipart.webp', '{}'), '42501',
  'new row violates row-level security policy for table "objects"',
  'nor does an upload start at the S3 endpoint, whose unfinished ones no ceiling counts');

select * from finish();
rollback;
