-- take_suggestion(), suggestions_left() and list_category_tags() (0048): who may count what, both daily limits and what is left of them, and whose tags are shown; rls/photo-suggestions.spec.ts proves them through PostgREST.
begin;
select no_plan();

\ir _helpers.psql

-- The refusal's SQLSTATE and detail, which throws_ok() does not show; the block undoes a refused call as its request would be.
create function pg_temp.refusal()
returns text
language plpgsql
as $$
declare
  reason text;
begin
  perform public.take_suggestion();
  return 'none';
exception when others then
  get stacked diagnostics reason = pg_exception_detail;
  return sqlstate || ' ' || reason;
end
$$;

-- As postgres: no caller may set a count, so the test's own days and totals are written past the policies.
create function pg_temp.set_usage(p_user_id uuid, p_days_ago int, p_used bigint)
returns void
language sql
security definer
as $$
  insert into public.suggestion_usage (user_id, used_on, used)
  values (p_user_id, (now() at time zone 'utc')::date - p_days_ago, p_used)
  on conflict (user_id) do update set used_on = excluded.used_on, used = excluded.used
$$;

create function pg_temp.usage_today(p_user_id uuid)
returns bigint
language sql
security definer
as $$
  select used from public.suggestion_usage
  where user_id = p_user_id and used_on = (now() at time zone 'utc')::date
$$;

-- Whatever the local stack counted today would shift the project's total.
delete from public.suggestion_usage;

select gen_random_uuid() as owner_id, gen_random_uuid() as other_id \gset
select pg_temp.auth_as(:'other_id'::uuid, 'suggest-other@collectionbuddy.test');
select pg_temp.auth_as(:'owner_id'::uuid, 'suggest-owner@collectionbuddy.test');

create function pg_temp.left_today()
returns text
language sql
as $$ select account_left || ' of the account, ' || everyone_left || ' of everyone' from public.suggestions_left() $$;

select is(pg_temp.left_today(), '100 of the account, 100 of everyone', 'an account that never asked has the whole day left');
select lives_ok('select public.take_suggestion()', 'an account that never asked may take a suggestion');
select is(pg_temp.usage_today(:'owner_id'::uuid), 1::bigint, 'which counts one');
select lives_ok('select public.take_suggestion()', 'and another');
select is(pg_temp.usage_today(:'owner_id'::uuid), 2::bigint, 'which counts two');
select is(pg_temp.left_today(), '98 of the account, 98 of everyone', 'and leaves two fewer');
select is(
  (
    select count(*) from pg_catalog.pg_locks
    where locktype = 'advisory' and pid = pg_backend_pid() and granted
      and classid = (hashtext('public.take_suggestion')::bigint >> 32 & 4294967295)::oid
      and objid = (hashtext('public.take_suggestion')::bigint & 4294967295)::oid
  ),
  1::bigint,
  'calls side by side wait for each other, or several accounts could pass the limit for everyone together'
);
select ok(
  prosrc like '%(now() at time zone ''utc'')::date%',
  proname || ' counts by the UTC day, which no result shows while other zones have the same date'
)
from pg_catalog.pg_proc
where oid in ('public.take_suggestion()'::regprocedure, 'public.suggestions_left()'::regprocedure);

-- The account's own limit.
select pg_temp.set_usage(:'owner_id'::uuid, 0, 99);
select is(pg_temp.refusal(), 'none', 'the hundredth of the day is still answered');
select is(pg_temp.refusal(), 'PT429 account', 'the next is refused, naming the account''s own limit');
select is(pg_temp.usage_today(:'owner_id'::uuid), 100::bigint, 'and the refused one is not counted');
select is(pg_temp.left_today(), '0 of the account, 0 of everyone', 'the account has none left, and is told so');

select pg_temp.auth_as(:'other_id'::uuid, 'suggest-other@collectionbuddy.test');
select is(pg_temp.refusal(), 'none', 'another account still has its own');
select is(pg_temp.usage_today(:'other_id'::uuid), 1::bigint, 'counted apart from the first one''s');
select is(pg_temp.left_today(), '99 of the account, 99 of everyone', 'and sees its own share, and nothing of what the first one used');

-- A new UTC day.
select pg_temp.set_usage(:'owner_id'::uuid, 1, 100);
select pg_temp.auth_as(:'owner_id'::uuid, 'suggest-owner@collectionbuddy.test');
select is(pg_temp.left_today(), '100 of the account, 100 of everyone', 'yesterday''s count takes nothing from today');
select is(pg_temp.refusal(), 'none', 'an account that used up yesterday may ask again today');
select is(pg_temp.usage_today(:'owner_id'::uuid), 1::bigint, 'and starts again from one');

-- The limit for everyone; one row stands in for all other accounts together.
select pg_temp.set_usage(:'other_id'::uuid, 0, 502);
select is(pg_temp.left_today(), '99 of the account, 97 of everyone', 'the rest for everyone shows once it is the smaller one');
select pg_temp.set_usage(:'other_id'::uuid, 0, 598);
select is(pg_temp.refusal(), 'none', 'the six-hundredth for everyone is still answered');
select is(pg_temp.refusal(), 'PT429 project', 'the next is refused, naming the project''s limit');
select is(pg_temp.usage_today(:'owner_id'::uuid), 2::bigint, 'and the refused one is not counted');
select is(pg_temp.left_today(), '98 of the account, 0 of everyone', 'none is left for everyone, though the account has some');
select pg_temp.set_usage(:'other_id'::uuid, 0, 700);
select is(pg_temp.left_today(), '98 of the account, 0 of everyone', 'and never fewer than none');
select pg_temp.set_usage(:'other_id'::uuid, 1, 598);
select is(pg_temp.refusal(), 'none', 'what others used yesterday does not count towards today');

-- Who may read and write the counter.
select results_eq(
  'select user_id, used from public.suggestion_usage',
  format('values (%L::uuid, 3::bigint)', :'owner_id'),
  'an account reads its own count and nobody else''s'
);
select throws_ok(
  statement,
  '42501',
  'permission denied for table suggestion_usage',
  'nobody may ' || verb || ' a count directly'
)
from (values
  ('insert', format('insert into public.suggestion_usage (user_id, used_on, used) values (%L, current_date, 1)', :'owner_id')),
  ('update', 'update public.suggestion_usage set used = 1'),
  ('delete', 'delete from public.suggestion_usage'),
  ('truncate', 'truncate public.suggestion_usage')
) as attempts (verb, statement);

select set_config('request.jwt.claims', '{"role": "authenticated"}', true);
select throws_ok('select public.take_suggestion()', 'PT401', 'sign in to ask for a suggestion',
  'a token that names no account takes nothing');

select pg_temp.auth_as_anon();
select throws_ok('select public.take_suggestion()', '42501', 'permission denied for function take_suggestion',
  'a visitor with no session may not take a suggestion');
select throws_ok('select * from public.suggestions_left()', '42501', 'permission denied for function suggestions_left',
  'nor ask what is left');
select throws_ok('select * from public.suggestion_usage', '42501', 'permission denied for table suggestion_usage',
  'nor read the counter');
select throws_ok('select * from public.list_category_tags(gen_random_uuid())', '42501', 'permission denied for function list_category_tags',
  'nor list a collection''s tags');

-- The tags of one collection, beside a second one that must not show in it.
create function pg_temp.tags_of(p_category_id uuid)
returns text[]
language sql
as $$
  select coalesce(array_agg(listed.tag || ' ' || listed.uses order by listed.position), array[]::text[])
  from public.list_category_tags(p_category_id) with ordinality as listed (tag, uses, position)
$$;

select pg_temp.auth_as(:'owner_id'::uuid, 'suggest-owner@collectionbuddy.test');
insert into public.categories (name) values ('Tags (pgTAP)') returning id as category_id \gset
insert into public.categories (name) values ('Other tags (pgTAP)') returning id as elsewhere_id \gset
select is(pg_temp.tags_of(:'category_id'::uuid), array[]::text[], 'an empty collection has no tags');
select public.create_items_in_category(
  :'category_id'::uuid,
  '[{"title": "One", "tags": ["silver", "rome", "bronze"]}, {"title": "Two", "tags": ["silver", "rome"]}, {"title": "Three", "tags": ["silver", "antique"]}, {"title": "Four"}]'
);
select public.create_items_in_category(:'elsewhere_id'::uuid, '[{"title": "Five", "tags": ["paper", "bronze"]}]');

select array['silver 3', 'rome 2', 'antique 1', 'bronze 1'] as tags \gset
select is(pg_temp.tags_of(:'category_id'::uuid), :'tags'::text[],
  'the owner lists its tags, most used first, then by name, without those of its other collection');

select pg_temp.auth_as(:'other_id'::uuid, 'suggest-other@collectionbuddy.test');
select is(pg_temp.tags_of(:'category_id'::uuid), array[]::text[], 'an account without a grant sees none');

select pg_temp.auth_as(:'owner_id'::uuid, 'suggest-owner@collectionbuddy.test');
insert into public.category_shares (category_id, invited_email, created_at, expires_at)
values (:'category_id'::uuid, 'suggest-other@collectionbuddy.test', now() - interval '2 hours', now() - interval '1 hour')
returning id as share_id \gset
select pg_temp.auth_as(:'other_id'::uuid, 'suggest-other@collectionbuddy.test');
select is(pg_temp.tags_of(:'category_id'::uuid), array[]::text[], 'nor does one whose grant has expired');

select pg_temp.auth_as(:'owner_id'::uuid, 'suggest-owner@collectionbuddy.test');
delete from public.category_shares where id = :'share_id'::uuid;
insert into public.category_shares (category_id, invited_email, role)
values (:'category_id'::uuid, 'suggest-other@collectionbuddy.test', 'viewer') returning id as share_id \gset
select pg_temp.auth_as(:'other_id'::uuid, 'suggest-other@collectionbuddy.test');
select is(pg_temp.tags_of(:'category_id'::uuid), :'tags'::text[], 'a viewer lists the same tags as the owner');
select is(pg_temp.tags_of(:'elsewhere_id'::uuid), array[]::text[], 'but none of a collection not shared with it');

select pg_temp.auth_as(:'owner_id'::uuid, 'suggest-owner@collectionbuddy.test');
delete from public.category_shares where id = :'share_id'::uuid;
insert into public.category_shares (category_id, invited_email, role)
values (:'category_id'::uuid, 'suggest-other@collectionbuddy.test', 'editor') returning id as share_id \gset
select pg_temp.auth_as(:'other_id'::uuid, 'suggest-other@collectionbuddy.test');
select is(pg_temp.tags_of(:'category_id'::uuid), :'tags'::text[], 'and so does an editor');

-- An entry an editor filed is the editor's own, and the owner reads neither it nor its tags (0006).
select public.create_items_in_category(:'category_id'::uuid, '[{"title": "Filed", "tags": ["filed"]}]');
select is(pg_temp.tags_of(:'category_id'::uuid), array['silver 3', 'rome 2', 'antique 1', 'bronze 1', 'filed 1'],
  'an editor sees the tags of the entry it filed itself');
select pg_temp.auth_as(:'owner_id'::uuid, 'suggest-owner@collectionbuddy.test');
select is(pg_temp.tags_of(:'category_id'::uuid), :'tags'::text[], 'which the owner does not');

delete from public.category_shares where id = :'share_id'::uuid;
select pg_temp.auth_as(:'other_id'::uuid, 'suggest-other@collectionbuddy.test');
select is(pg_temp.tags_of(:'category_id'::uuid), array['filed 1'],
  'once the grant is revoked, only the tags of its own entry are left');

select * from finish();
rollback;
