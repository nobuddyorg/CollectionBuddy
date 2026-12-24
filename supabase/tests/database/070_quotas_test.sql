-- Per-owner and bucket quotas (0009, 0016, 0025, 0045, 0046); rls/quotas.spec.ts proves the same refusals through PostgREST.
begin;
select no_plan();

\ir _helpers.psql

select gen_random_uuid() as owner_id, gen_random_uuid() as editor_id \gset

select pg_temp.auth_as(:'owner_id'::uuid, 'quota-owner@collectionbuddy.test');
insert into public.categories (name) values ('Quote (pgTAP)')
returning id as category_id \gset
insert into public.items (title) values ('Quota entry')
returning id as item_id \gset
insert into public.item_categories (item_id, category_id)
values (:'item_id'::uuid, :'category_id'::uuid);

-- A stored object: its size is what Storage wrote, whatever the row claims.
reset role;
insert into storage.objects (bucket_id, name, metadata)
values (
  'item-images',
  :'owner_id'::text || '/' || :'item_id'::text || '/stored.webp',
  '{"size": 123456}'
);
select pg_temp.auth_as(:'owner_id'::uuid, 'quota-owner@collectionbuddy.test');

insert into public.images (item_id, path_full, size_bytes)
values (:'item_id'::uuid, :'owner_id'::text || '/' || :'item_id'::text || '/stored.webp', 1)
returning size_bytes as stored_size \gset
select is(:'stored_size'::bigint, 123456::bigint,
  'a photograph''s recorded size is the stored object''s, not the client''s claim');

insert into public.images (item_id, path_full, size_bytes)
values (:'item_id'::uuid, :'owner_id'::text || '/' || :'item_id'::text || '/absent.webp', 1)
returning size_bytes as absent_size \gset
select is(:'absent_size'::bigint, 5242880::bigint,
  'with nothing stored yet, the row counts the bucket''s 5 MiB cap, so under-claiming buys nothing');

-- Fill to just under 512 MiB (0046): 123456 + 102 x 5 MiB fits (534897216 <= 536870912); a 103rd does not.
select lives_ok(
  format(
    'insert into public.images (item_id, path_full) select %L, %L || ''/fill-'' || g || ''.webp'' from generate_series(1, 101) g',
    :'item_id'::uuid, :'owner_id'::text || '/' || :'item_id'::text
  ),
  'an owner under 512 MiB of photographs may add more'
);

select throws_ok(
  format(
    'insert into public.images (item_id, path_full) values (%L, %L)',
    :'item_id'::uuid, :'owner_id'::text || '/' || :'item_id'::text || '/over.webp'
  ),
  'PT507',
  'photo storage quota of 512 MiB reached',
  'the photograph that would take the owner past 512 MiB is refused'
);

select throws_ok(
  format(
    'insert into public.images (item_id, path_full) values (%L, %L)',
    :'item_id'::uuid, :'owner_id'::text || '/' || :'item_id'::text || '/over-again.webp'
  ),
  'PT507',
  'photo storage quota of 512 MiB reached',
  'and it is refused with a code the client can tell apart'
);

-- An editor's photograph lands on the owner's row (tg_images_enforce), so on the owner's quota.
insert into public.category_shares (category_id, invited_email, role)
values (:'category_id'::uuid, 'quota-editor@collectionbuddy.test', 'editor');
select pg_temp.auth_as(:'editor_id'::uuid, 'quota-editor@collectionbuddy.test');
select throws_ok(
  format(
    'insert into public.images (item_id, path_full) values (%L, %L)',
    :'item_id'::uuid, :'editor_id'::text || '/' || :'item_id'::text || '/editor.webp'
  ),
  'PT507',
  'photo storage quota of 512 MiB reached',
  'an editor cannot add a photograph past the owner''s quota either'
);

-- Thumbnails: sampled like the full size, and on the same 512 MiB (0025, 0046).
select gen_random_uuid() as thumb_owner_id \gset
select pg_temp.auth_as(:'thumb_owner_id'::uuid, 'quota-thumbs@collectionbuddy.test');
insert into public.items (title) values ('Thumbnail entry')
returning id as thumb_item_id \gset
select :'thumb_owner_id'::text || '/' || :'thumb_item_id'::text as thumb_prefix \gset
reset role;
insert into storage.objects (bucket_id, name, metadata)
values
  ('item-images', :'thumb_prefix' || '/stored.webp', '{"size": 1000}'),
  ('item-images', :'thumb_prefix' || '/stored.thumb.webp', '{"size": 2345}');
select pg_temp.auth_as(:'thumb_owner_id'::uuid, 'quota-thumbs@collectionbuddy.test');

insert into public.images (item_id, path_full, path_thumb)
values (:'thumb_item_id'::uuid, :'thumb_prefix' || '/stored.webp', :'thumb_prefix' || '/stored.thumb.webp')
returning thumb_size_bytes as stored_thumb_size \gset
select is(:'stored_thumb_size'::bigint, 2345::bigint,
  'a thumbnail''s recorded size is the stored object''s');

insert into public.images (item_id, path_full, path_thumb)
values (:'thumb_item_id'::uuid, :'thumb_prefix' || '/absent.webp', :'thumb_prefix' || '/absent.thumb.webp')
returning thumb_size_bytes as absent_thumb_size \gset
select is(:'absent_thumb_size'::bigint, 5242880::bigint,
  'a thumbnail not stored yet counts the bucket''s 5 MiB cap too');

insert into public.images (item_id, path_full)
values (:'thumb_item_id'::uuid, :'thumb_prefix' || '/bare.webp')
returning thumb_size_bytes as bare_thumb_size \gset
select is(:'bare_thumb_size'::bigint, 0::bigint,
  'a photograph without a thumbnail counts none');

-- 3345 + 15 MiB so far; 49 more at 10 MiB each fit (529534225 <= 536870912), a 50th does not. Uncounted, thumbnails would leave it far inside.
select lives_ok(
  format(
    'insert into public.images (item_id, path_full, path_thumb) select %L, %L || ''/fill-'' || g || ''.webp'', %L || ''/fill-'' || g || ''.thumb.webp'' from generate_series(1, 49) g',
    :'thumb_item_id'::uuid, :'thumb_prefix', :'thumb_prefix'
  ),
  'an owner may add photographs with thumbnails up to 512 MiB in all'
);
select throws_ok(
  format(
    'insert into public.images (item_id, path_full, path_thumb) values (%L, %L, %L)',
    :'thumb_item_id'::uuid, :'thumb_prefix' || '/over.webp', :'thumb_prefix' || '/over.thumb.webp'
  ),
  'PT507',
  'photo storage quota of 512 MiB reached',
  'thumbnails count against the same quota as the photographs'
);

-- Entries: up to the ceiling is fine, one row past it is not, inserted directly or through create_items_in_category, as the form and the import call it (0032).
select gen_random_uuid() as collector_id \gset
select pg_temp.auth_as(:'collector_id'::uuid, 'quota-collector@collectionbuddy.test');
insert into public.categories (name) values ('Collector (pgTAP)')
returning id as collector_category_id \gset
select lives_ok(
  'insert into public.items (title) select ''bulk '' || g from generate_series(1, 49900) g',
  'a collector may hold 49,900 entries'
);
select throws_ok(
  format('select public.create_items_in_category(%L, %L)', :'collector_category_id',
    (select jsonb_agg(jsonb_build_object('title', 'batch ' || g)) from generate_series(1, 101) g)),
  'PT507',
  'entry quota of 50000 reached',
  'an import batch that would pass 50,000 is refused'
);
select is(
  (select count(*) from public.items where user_id = :'collector_id'::uuid),
  49900::bigint,
  'whole: none of its entries is kept'
);
select lives_ok(
  format('select public.create_items_in_category(%L, %L)', :'collector_category_id',
    (select jsonb_agg(jsonb_build_object('title', 'batch ' || g)) from generate_series(1, 100) g)),
  'a batch of 100 up to exactly 50,000 is imported'
);
select throws_ok(
  format('select public.create_items_in_category(%L, %L)', :'collector_category_id', '[{"title": "one too many"}]'),
  'PT507',
  'entry quota of 50000 reached',
  'the 50,001st entry is refused from the form'
);
select throws_ok(
  'insert into public.items (title) values (''one too many'')',
  'PT507',
  'entry quota of 50000 reached',
  'and inserted directly'
);

-- An entry an editor creates is the editor's row (0021), so it counts on the editor's ceiling, never the owner's.
select gen_random_uuid() as sharer_id \gset
select pg_temp.auth_as(:'sharer_id'::uuid, 'quota-sharer@collectionbuddy.test');
insert into public.categories (name) values ('Shared with a full collector (pgTAP)')
returning id as sharer_category_id \gset
insert into public.category_shares (category_id, invited_email, role)
values (:'sharer_category_id'::uuid, 'quota-collector@collectionbuddy.test', 'editor');
select pg_temp.auth_as(:'collector_id'::uuid, 'quota-collector@collectionbuddy.test');
select throws_ok(
  format('select public.create_items_in_category(%L, %L)', :'sharer_category_id', '[{"title": "not on the sharer"}]'),
  'PT507',
  'entry quota of 50000 reached',
  'a collector at the ceiling adds no entry to a collection shared with it either'
);
insert into public.category_shares (category_id, invited_email, role)
values (:'collector_category_id'::uuid, 'quota-editor@collectionbuddy.test', 'editor');
select pg_temp.auth_as(:'editor_id'::uuid, 'quota-editor@collectionbuddy.test');
select lives_ok(
  format('select public.create_items_in_category(%L, %L)', :'collector_category_id',
    (select jsonb_agg(jsonb_build_object('title', 'editor batch ' || g)) from generate_series(1, 100) g)),
  'while its editor still adds a batch to its full collection'
);

-- A different collector is unaffected by someone else's ceiling.
select pg_temp.auth_as(:'editor_id'::uuid, 'quota-editor@collectionbuddy.test');
select lives_ok(
  'insert into public.items (title) values (''unaffected'')',
  'one collector''s ceiling is not another''s'
);

-- Categories: 1,000 per owner, checked once per statement like entries.
select gen_random_uuid() as curator_id \gset
select pg_temp.auth_as(:'curator_id'::uuid, 'quota-curator@collectionbuddy.test');
select lives_ok(
  'insert into public.categories (name) select ''Category '' || g from generate_series(1, 1000) g',
  'a collector may hold 1,000 categories'
);
select throws_ok(
  'insert into public.categories (name) values (''one too many'')',
  'PT507',
  'category quota of 1000 reached',
  'the 1,001st category is refused'
);

-- Shares: 1,000 per owner, however many categories they are spread over.
select id as shared_category_id from public.categories where name = 'Category 1' \gset
select lives_ok(
  format(
    'insert into public.category_shares (category_id, invited_email) select %L, ''guest'' || g || ''@collectionbuddy.test'' from generate_series(1, 1000) g',
    :'shared_category_id'::uuid
  ),
  'an owner may hold 1,000 shares'
);
select throws_ok(
  format(
    'insert into public.category_shares (category_id, invited_email) values (%L, ''one-too-many@collectionbuddy.test'')',
    (select id from public.categories where name = 'Category 2')
  ),
  'PT507',
  'share quota of 1000 reached',
  'the 1,001st share is refused, in another category too'
);

-- Links: an entry belongs to one collection (0020).
insert into public.items (title) values ('Linked entry')
returning id as linked_item_id \gset
select lives_ok(
  format(
    'insert into public.item_categories (item_id, category_id) select %L, c.id from public.categories c where c.name = ''Category 1''',
    :'linked_item_id'::uuid
  ),
  'an entry may sit in one collection'
);
select throws_ok(
  format(
    'insert into public.item_categories (item_id, category_id) select %L, c.id from public.categories c where c.name = ''Category 2''',
    :'linked_item_id'::uuid
  ),
  'PT507',
  'an entry belongs to one collection',
  'a second collection for the same entry is refused'
);
insert into public.items (title) values ('Linked twice at once')
returning id as twice_item_id \gset
select throws_ok(
  format(
    'insert into public.item_categories (item_id, category_id) select %L, c.id from public.categories c where c.name in (''Category 3'', ''Category 4'')',
    :'twice_item_id'::uuid
  ),
  'PT507',
  'an entry belongs to one collection',
  'so is filing a new entry into two collections in one statement'
);
insert into public.items (title) select 'Filed together ' || g from generate_series(1, 3) g;
select throws_ok(
  format(
    'insert into public.item_categories (item_id, category_id) select i.id, c.id from public.items i, public.categories c where (i.title like ''Filed together %%'' or i.id = %L) and c.name = ''Category 5''',
    :'linked_item_id'::uuid
  ),
  'PT507',
  'an entry belongs to one collection',
  'a batch filing new entries beside one already filed is refused'
);
select is(
  (select count(*) from public.item_categories ic join public.items i on i.id = ic.item_id where i.title like 'Filed together %'),
  0::bigint,
  'whole: none of its entries is filed'
);

-- Text: each column's ceiling holds, and the value one past it is refused.
select lives_ok(
  format(
    'insert into public.items (title, description, place, tags) values (%L, %L, %L, %L)',
    repeat('t', 300), repeat('d', 10000), repeat('p', 500),
    (select array_agg(lpad(g::text, 100, 'x')) from generate_series(1, 50) g)
  ),
  'an entry at every text ceiling is accepted'
);
select throws_ok(
  format('insert into public.items (title) values (%L)', repeat('t', 301)),
  '23514', 'new row for relation "items" violates check constraint "items_title_length"',
  'a title past 300 characters is refused'
);
select throws_ok(
  format('insert into public.items (title, description) values (''d'', %L)', repeat('d', 10001)),
  '23514', 'new row for relation "items" violates check constraint "items_description_length"',
  'a description past 10,000 characters is refused'
);
select throws_ok(
  format('insert into public.items (title, place) values (''p'', %L)', repeat('p', 501)),
  '23514', 'new row for relation "items" violates check constraint "items_place_length"',
  'a place past 500 characters is refused'
);
select throws_ok(
  format('insert into public.items (title, tags) values (''n'', %L)',
    (select array_agg('tag' || g) from generate_series(1, 51) g)),
  '23514', 'new row for relation "items" violates check constraint "items_tags_bounded"',
  'a 51st tag is refused'
);
-- 0036 dropped items_tags_bounded's length half, which 0028's per-tag limit had made unreachable (design-decisions.md).
select is(
  (select pg_get_constraintdef(oid) from pg_constraint
    where conrelid = 'public.items'::regclass and conname = 'items_tags_bounded'),
  'CHECK ((cardinality(tags) <= 50)) NOT VALID',
  'items_tags_bounded counts tags and nothing else'
);
select throws_ok(
  format('insert into public.items (title, tags) values (''l'', %L)',
    array[repeat('a', 5050)]),
  '23514', 'new row for relation "items" violates check constraint "items_tag_length"',
  'one tag as long as 50 full tags together is refused by the per-tag limit'
);
select throws_ok(
  format('insert into public.items (title, tags) values (''o'', %L)',
    array['short', repeat('a', 101)]),
  '23514', 'new row for relation "items" violates check constraint "items_tag_length"',
  'one tag past 100 characters is refused, however short the rest (0028)'
);
select lives_ok(
  format('insert into public.items (title, tags) values (''w'', %L)',
    array['  ' || repeat('ä', 100) || '  ']),
  'a tag is measured in characters after normalization, not bytes or padding'
);
select throws_ok(
  format('update public.categories set name = %L where name = ''Category 3''', repeat('n', 201)),
  '23514', 'new row for relation "categories" violates check constraint "categories_name_length"',
  'a category name past 200 characters is refused, on rename too'
);
select throws_ok(
  format(
    'insert into public.category_shares (category_id, invited_email) values (%L, %L)',
    :'shared_category_id'::uuid, repeat('e', 309) || '@example.org'
  ),
  '23514', 'new row for relation "category_shares" violates check constraint "category_shares_invited_email_length"',
  'an invited email past 320 characters is refused'
);

-- Paths (0045): Storage takes about 1 MB per request, so over-long ones would block the owner's delete.
select :'curator_id' || '/' || :'linked_item_id' || '/' as path_prefix \gset
select lives_ok(
  format('insert into public.images (item_id, path_full, path_thumb) values (%L, %L, %L)',
    :'linked_item_id', rpad(:'path_prefix', 300, 'f'), rpad(:'path_prefix', 300, 't')),
  'a photograph''s two paths may be 300 bytes each'
);
select throws_ok(
  format('insert into public.images (item_id, path_full) values (%L, %L)', :'linked_item_id', rpad(:'path_prefix', 301, 'f')),
  '23514', 'new row for relation "images" violates check constraint "images_paths_length"',
  'a full-size path past 300 bytes is refused'
);
select throws_ok(
  format('insert into public.images (item_id, path_full, path_thumb) values (%L, %L, %L)',
    :'linked_item_id', :'path_prefix' || 'short.webp', rpad(:'path_prefix', 301, 't')),
  '23514', 'new row for relation "images" violates check constraint "images_paths_length"',
  'a thumbnail path past 300 bytes is refused'
);
select throws_ok(
  format('insert into public.images (item_id, path_full) values (%L, %L)', :'linked_item_id', rpad(:'path_prefix', 299, 'f') || 'ä'),
  '23514', 'new row for relation "images" violates check constraint "images_paths_length"',
  'measured in bytes, as a request to Storage is, not characters'
);

-- storage.protect_delete() refuses a delete from SQL without this; the policies are what is under test.
select set_config('storage.allow_delete_query', 'true', true);

-- An object of p_size bytes under p_prefix, stored the way Storage records one, past every policy.
create function pg_temp.store(p_prefix text, p_size bigint)
returns void
language sql
as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('item-images', p_prefix || '/' || gen_random_uuid() || '.webp', jsonb_build_object('size', p_size))
$$;

create function pg_temp.bucket_bytes()
returns bigint
language sql
as $$
  select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'item-images'
$$;

create function pg_temp.refusal_detail(p_sql text)
returns text
language plpgsql
as $$
declare
  detail text;
begin
  execute p_sql;
  return null;
exception when others then
  get stacked diagnostics detail = pg_exception_detail;
  return detail;
end
$$;

select gen_random_uuid() as uploader_id, gen_random_uuid() as neighbour_id \gset
select pg_temp.auth_as(:'neighbour_id'::uuid, 'quota-neighbour@collectionbuddy.test');
insert into public.items (title) values ('Neighbour entry')
returning :'neighbour_id'::text || '/' || id::text as neighbour_prefix, id as neighbour_item_id \gset
select pg_temp.auth_as(:'uploader_id'::uuid, 'quota-uploader@collectionbuddy.test');
insert into public.items (title) values ('Uploader entry')
returning :'uploader_id'::text || '/' || id::text as uploader_prefix, id as uploader_item_id \gset

-- A recorded path takes no bytes once its size is sampled, not even after its object is removed.
select lives_ok(pg_temp.upload_statement(:'uploader_prefix' || '/photo.webp'), 'a collector uploads a photograph');
select lives_ok(pg_temp.upload_statement(:'uploader_prefix' || '/photo.thumb.webp'), 'and its thumbnail');
insert into public.images (item_id, path_full, path_thumb)
values (:'uploader_item_id'::uuid, :'uploader_prefix' || '/photo.webp', :'uploader_prefix' || '/photo.thumb.webp');
delete from storage.objects
where bucket_id = 'item-images' and name like :'uploader_prefix' || '/photo.%';
select throws_ok(pg_temp.upload_statement(:'uploader_prefix' || '/photo.webp'), '42501',
  'new row violates row-level security policy for table "objects"',
  'removed, the path its record names as the photograph takes no new bytes');
select throws_ok(pg_temp.upload_statement(:'uploader_prefix' || '/photo.thumb.webp'), '42501',
  'new row violates row-level security policy for table "objects"',
  'nor the path it names as the thumbnail');
insert into public.images (item_id, path_full)
values (:'uploader_item_id'::uuid, :'uploader_prefix' || '/pending.webp');
select throws_ok(pg_temp.upload_statement(:'uploader_prefix' || '/pending.webp'), '42501',
  'new row violates row-level security policy for table "objects"',
  'nor the path of a record written before its bytes');

-- 576 MiB under one uploader's prefix, recorded or not, and that uploader stores nothing more.
reset role;
select pg_temp.store(:'uploader_prefix', 603979775);
select pg_temp.auth_as(:'uploader_id'::uuid, 'quota-uploader@collectionbuddy.test');
select lives_ok(pg_temp.upload_statement(:'uploader_prefix' || '/last-one.webp'),
  'an uploader one byte under 576 MiB still uploads, so the owner''s 512 MiB comes first');
reset role;
select pg_temp.store(:'uploader_prefix', 1);
select pg_temp.auth_as(:'uploader_id'::uuid, 'quota-uploader@collectionbuddy.test');
select throws_ok(pg_temp.upload_statement(:'uploader_prefix' || '/one-more.webp'), '42501',
  'new row violates row-level security policy for table "objects"',
  'an uploader holding 576 MiB of objects, with or without records, uploads nothing more');
select pg_temp.auth_as(:'neighbour_id'::uuid, 'quota-neighbour@collectionbuddy.test');
select lives_ok(pg_temp.upload_statement(:'neighbour_prefix' || '/unaffected.webp'),
  'while another collector still uploads');

-- Past 768 MiB in the bucket, no photograph is recorded, with a detail the client tells apart from the owner's quota.
reset role;
select pg_temp.store(gen_random_uuid()::text, 805306368 + 1 - pg_temp.bucket_bytes());
select pg_temp.auth_as(:'neighbour_id'::uuid, 'quota-neighbour@collectionbuddy.test');
select throws_ok(
  format('insert into public.images (item_id, path_full) values (%L, %L)',
    :'neighbour_item_id'::uuid, :'neighbour_prefix' || '/unaffected.webp'),
  'PT507',
  'the photo storage of this app is full',
  'past 768 MiB in the bucket, orphans included, no collector records a photograph'
);
select is(
  pg_temp.refusal_detail(format('insert into public.images (item_id, path_full) values (%L, %L)',
    :'neighbour_item_id'::uuid, :'neighbour_prefix' || '/unaffected.webp')),
  'project',
  'and the refusal names the project, not the owner'
);
select lives_ok(pg_temp.upload_statement(:'neighbour_prefix' || '/backstop.webp'),
  'uploads still pass below the 832 MiB backstop, so the recorded refusal is what a collector meets');

-- 832 MiB in the bucket, and nobody uploads.
reset role;
select pg_temp.store(gen_random_uuid()::text, 872415232 - pg_temp.bucket_bytes());
select pg_temp.auth_as(:'neighbour_id'::uuid, 'quota-neighbour@collectionbuddy.test');
select throws_ok(pg_temp.upload_statement(:'neighbour_prefix' || '/too-much.webp'), '42501',
  'new row violates row-level security policy for table "objects"',
  'at 832 MiB in the bucket nobody uploads, however little they hold');

select * from finish();
rollback;
