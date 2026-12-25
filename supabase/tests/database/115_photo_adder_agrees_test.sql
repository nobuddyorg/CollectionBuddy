-- photo_suggestion_blocker() (0050): a stored photograph needs the switch of whoever added it as well, and nobody learns of one they may not; rls/photo-suggestions.spec.ts proves it through PostgREST.
begin;
select no_plan();

\ir _helpers.psql

-- One photograph a minute, since now() stands still in a transaction and a created_at taken over marks an edit.
create sequence pg_temp.minutes;
grant usage on sequence pg_temp.minutes to authenticated;
create function pg_temp.add_photo(p_item_id uuid, p_path text)
returns uuid
language sql
as $$
  insert into public.images (item_id, path_full, created_at)
  values (p_item_id, p_path, now() + nextval('pg_temp.minutes') * interval '1 minute')
  returning id
$$;

-- As replaceImage() in the app: the caller's bytes in the photograph's place, then the old row goes.
create function pg_temp.edit_photo(p_image_id uuid, p_path text)
returns uuid
language sql
as $$
  with edited as (
    insert into public.images (item_id, path_full, created_at)
    select im.item_id, p_path, im.created_at from public.images im where im.id = p_image_id
    returning id
  ), replaced as (
    delete from public.images where id = p_image_id
  )
  select id from edited
$$;

create function pg_temp.set_switch(p_user_id uuid, p_on boolean)
returns void
language sql
security definer
as $$
  delete from public.suggestion_opt_ins where user_id = p_user_id;
  insert into public.suggestion_opt_ins (user_id) select p_user_id where p_on
$$;

select
  gen_random_uuid() as owner_id,
  gen_random_uuid() as adder_id,
  gen_random_uuid() as editor_id,
  gen_random_uuid() as stranger_id,
  'adder-owner@collectionbuddy.test' as owner_email,
  'adder-adder@collectionbuddy.test' as adder_email,
  'adder-editor@collectionbuddy.test' as editor_email,
  'adder-stranger@collectionbuddy.test' as stranger_email
\gset

-- The owner's entry in a collection two others may edit, and an entry of the owner's in a second one.
select pg_temp.auth_as(:'owner_id'::uuid, :'owner_email');
insert into public.categories (name) values ('Adders (pgTAP)') returning id as category_id \gset
insert into public.categories (name) values ('Elsewhere (pgTAP)') returning id as elsewhere_id \gset
insert into public.items (title) values ('Shared entry') returning id as item_id \gset
insert into public.item_categories (item_id, category_id) values (:'item_id'::uuid, :'category_id'::uuid);
insert into public.items (title) values ('Entry elsewhere') returning id as other_item_id \gset
insert into public.item_categories (item_id, category_id) values (:'other_item_id'::uuid, :'elsewhere_id'::uuid);
insert into public.category_shares (category_id, invited_email, role)
values (:'category_id'::uuid, :'adder_email', 'editor') returning id as adder_share_id \gset
insert into public.category_shares (category_id, invited_email, role)
values (:'category_id'::uuid, :'editor_email', 'editor') returning id as editor_share_id \gset

select pg_temp.add_photo(:'item_id', :'owner_id' || '/' || :'item_id' || '/own.webp') as own_photo \gset
select pg_temp.add_photo(:'other_item_id', :'owner_id' || '/' || :'other_item_id' || '/own.webp') as photo_elsewhere \gset

select pg_temp.auth_as(:'adder_id'::uuid, :'adder_email');
select pg_temp.add_photo(:'item_id', :'adder_id' || '/' || :'item_id' || '/added.webp') as added_photo \gset
insert into public.items (title) values ('Filed entry') returning id as filed_item_id \gset
insert into public.item_categories (item_id, category_id) values (:'filed_item_id'::uuid, :'category_id'::uuid);
select pg_temp.add_photo(:'filed_item_id', :'adder_id' || '/' || :'filed_item_id' || '/filed.webp') as filed_photo \gset

select results_eq(
  format('select user_id, added_by from public.images where id = %L', :'added_photo'),
  format('values (%L::uuid, %L::uuid)', :'owner_id', :'adder_id'),
  'an editor''s photograph belongs to the entry''s owner, and added_by says who added it');

-- The three switches, asked as the second editor, who added neither photograph.
select pg_temp.set_switch(:'owner_id'::uuid, false);
select pg_temp.set_switch(:'adder_id'::uuid, false);
select pg_temp.auth_as(:'editor_id'::uuid, :'editor_email');
select is(public.photo_suggestion_blocker(:'category_id', :'added_photo'), 'off', 'the caller''s own switch comes first');
select pg_temp.set_switch(:'editor_id'::uuid, true);
select is(public.photo_suggestion_blocker(:'category_id', :'added_photo'), 'owner_off', 'then the collection owner''s');
select pg_temp.set_switch(:'owner_id'::uuid, true);
select is(public.photo_suggestion_blocker(:'category_id', :'added_photo'), 'adder_off', 'then that of whoever added the photograph');
select is(public.photo_suggestion_blocker(:'category_id', :'own_photo'), null, 'which the owner''s own beside it does not need');
select is(public.suggestion_blocker(:'category_id'), null, 'and a new photograph may be sent, as before');

select pg_temp.auth_as(:'owner_id'::uuid, :'owner_email');
select is(public.photo_suggestion_blocker(:'category_id', :'added_photo'), 'adder_off', 'nor may the owner send what an editor without it added');

select pg_temp.set_switch(:'adder_id'::uuid, true);
select is(public.photo_suggestion_blocker(:'category_id', :'added_photo'), null, 'once the adder turns it on, the owner may');
select pg_temp.auth_as(:'editor_id'::uuid, :'editor_email');
select is(public.photo_suggestion_blocker(:'category_id', :'added_photo'), null, 'and so may the other editor');
select pg_temp.set_switch(:'adder_id'::uuid, false);
select is(public.photo_suggestion_blocker(:'category_id', :'added_photo'), 'adder_off', 'until the adder turns it off again');

-- Whoever crops or rotates a photograph stores a new one in its place, which stays with whoever added it.
select pg_temp.edit_photo(:'added_photo', :'editor_id' || '/' || :'item_id' || '/cropped.webp') as cropped_photo \gset
select is(public.photo_suggestion_blocker(:'category_id', :'cropped_photo'), 'adder_off', 'another editor''s edit does not stand in for the adder''s agreement');
select pg_temp.auth_as(:'owner_id'::uuid, :'owner_email');
select pg_temp.edit_photo(:'cropped_photo', :'owner_id' || '/' || :'item_id' || '/rotated.webp') as added_photo \gset
select is(public.photo_suggestion_blocker(:'category_id', :'added_photo'), 'adder_off', 'nor does the owner''s edit of that edit');
select pg_temp.set_switch(:'adder_id'::uuid, true);
select is(public.photo_suggestion_blocker(:'category_id', :'added_photo'), null, 'but the adder''s own switch still allows it');
select pg_temp.set_switch(:'adder_id'::uuid, false);

-- A row naming someone else, in its path or outright, is still its writer's: or it would tell that account's switch.
select pg_temp.auth_as(:'stranger_id'::uuid, :'stranger_email');
insert into public.categories (name) values ('A stranger''s (pgTAP)') returning id as stranger_category_id \gset
insert into public.items (title) values ('Planted') returning id as planted_item_id \gset
insert into public.item_categories (item_id, category_id) values (:'planted_item_id'::uuid, :'stranger_category_id'::uuid);
insert into public.images (item_id, path_full, added_by)
values (:'planted_item_id'::uuid, :'owner_id' || '/' || :'planted_item_id' || '/planted.webp', :'owner_id'::uuid)
returning id as planted_photo, added_by as planted_by \gset
select is(:'planted_by'::uuid, :'stranger_id'::uuid, 'an insert cannot say that someone else added the photograph');
select pg_temp.set_switch(:'stranger_id'::uuid, true);
select is(public.photo_suggestion_blocker(:'stranger_category_id', :'planted_photo'), null, 'so with the named account''s switch on');
select pg_temp.set_switch(:'owner_id'::uuid, false);
select is(public.photo_suggestion_blocker(:'stranger_category_id', :'planted_photo'), null, 'and off, a stranger is told the same');
select pg_temp.set_switch(:'owner_id'::uuid, true);

-- Only a photograph the caller reads in the collection asked about.
select pg_temp.auth_as(:'editor_id'::uuid, :'editor_email');
select is(public.photo_suggestion_blocker(:'category_id', :'photo_elsewhere'), 'no_photo', 'a photograph of another collection is not in this one');
select is(public.photo_suggestion_blocker(:'elsewhere_id', :'photo_elsewhere'), 'no_access', 'nor may an editor ask about it in its own, which is not shared');
select is(public.photo_suggestion_blocker(:'category_id', gen_random_uuid()), 'no_photo', 'one that does not exist reads the same');
select is(public.photo_suggestion_blocker(:'category_id', null), 'no_photo', 'and so does none at all');
select is(public.photo_suggestion_blocker(null, :'own_photo'), 'no_access', 'or no collection');
select pg_temp.auth_as(:'owner_id'::uuid, :'owner_email');
select is(public.photo_suggestion_blocker(:'category_id', :'filed_photo'), 'no_photo',
  'nor does the owner learn of the switch behind an entry an editor filed, which the owner does not read');
select pg_temp.auth_as(:'editor_id'::uuid, :'editor_email');
select is(public.photo_suggestion_blocker(:'category_id', :'filed_photo'), 'adder_off', 'while another editor reads the entry and is told');
select pg_temp.set_switch(:'adder_id'::uuid, true);
select pg_temp.auth_as(:'adder_id'::uuid, :'adder_email');
select is(public.photo_suggestion_blocker(:'category_id', :'filed_photo'), null, 'and the adder may send it');

-- Without write access nobody learns of a switch.
select pg_temp.set_switch(:'adder_id'::uuid, false);
select pg_temp.auth_as(:'owner_id'::uuid, :'owner_email');
update public.category_shares set role = 'viewer' where id = :'editor_share_id'::uuid;
select pg_temp.auth_as(:'editor_id'::uuid, :'editor_email');
select is(public.photo_suggestion_blocker(:'category_id', :'added_photo'), 'no_access', 'a viewer is told nothing of the adder');
select pg_temp.auth_as(:'owner_id'::uuid, :'owner_email');
delete from public.category_shares where id = :'editor_share_id'::uuid;
select pg_temp.auth_as(:'editor_id'::uuid, :'editor_email');
select is(public.photo_suggestion_blocker(:'category_id', :'added_photo'), 'no_access', 'nor is a former editor');

-- The adder's agreement does not depend on its access, and ends with its account.
select pg_temp.set_switch(:'adder_id'::uuid, true);
select pg_temp.auth_as(:'owner_id'::uuid, :'owner_email');
delete from public.category_shares where id = :'adder_share_id'::uuid;
select is(public.photo_suggestion_blocker(:'category_id', :'added_photo'), null, 'an adder who no longer edits there but has it on still agrees');
reset role;
delete from auth.users where id = :'adder_id'::uuid;
select pg_temp.auth_as(:'owner_id'::uuid, :'owner_email');
select is(public.photo_suggestion_blocker(:'category_id', :'added_photo'), 'adder_off', 'one whose account is deleted no longer does');

select pg_temp.auth_as_anon();
select throws_ok('select public.photo_suggestion_blocker(gen_random_uuid(), gen_random_uuid())', '42501',
  'permission denied for function photo_suggestion_blocker', 'a visitor with no session may not ask');

select * from finish();
rollback;
