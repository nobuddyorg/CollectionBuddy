-- security definer and search_path, derived from the catalog so a new function is covered the day it lands.
begin;
select no_plan();

\ir _helpers.psql

-- Unpinned, a definer resolves names via the caller's search_path and runs their objects as its owner; invokers pin it too.
select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and not pg_temp.is_extension_member(p.oid)
     and not coalesce(p.proconfig, '{}') @> array['search_path=""']),
  null,
  'every function in schema public pins search_path to the empty string'
);

-- Every security-definer function, in full: fifteen trigger functions, the two searches (0038's until its contract), photo_upload_has_room, delete_own_account, take_suggestion, suggestion_blocker, photo_suggestion_blocker, suggestions_left and list_category_tags, deliberate boundaries. A twenty-fifth must be added here on purpose.
select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.prosecdef
     and not pg_temp.is_extension_member(p.oid)),
  array[
    'delete_item_if_orphan', 'delete_own_account', 'enforce_user_id', 'filter_category_entries',
    'list_category_tags', 'photo_suggestion_blocker', 'photo_upload_has_room', 'search_category_entries', 'suggestion_blocker', 'suggestions_left', 'take_suggestion',
    'tg_categories_normalize', 'tg_categories_quota', 'tg_category_shares_enforce',
    'tg_category_shares_quota', 'tg_images_enforce',
    'tg_images_quota', 'tg_images_size_from_storage',
    'tg_item_categories_enforce', 'tg_item_categories_quota',
    'tg_items_normalize', 'tg_items_quota', 'tg_items_text_quota', 'tg_set_updated_at'
  ],
  'exactly twenty-four functions run as their owner, and the two searches, photo_upload_has_room, delete_own_account, take_suggestion, suggestion_blocker, photo_suggestion_blocker, suggestions_left and list_category_tags are the only non-trigger ones'
);

-- A `security definer` function runs as its owner, so the owner is as much part of the boundary as the body.
select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.prosecdef
     and pg_catalog.pg_get_userbyid(p.proowner) <> 'postgres'
     and not pg_temp.is_extension_member(p.oid)),
  null,
  'every security definer function is owned by postgres, not by a lesser role'
);

-- A trigger fires without EXECUTE, so the API roles hold it on nine definers only: the two search RPCs, the upload policy's bucket count, the account deletion, the suggestion count, what stands in its way and in a stored photograph's, what is left of it and a collection's tags (0010, 0025, 0033, 0038, 0039, 0042, 0048, 0050, Splinter 0028/0029).
select is(
  (select array_agg(p.proname::text || ' to ' || r.rolname order by p.proname, r.rolname)
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   cross join (values ('anon'), ('authenticated')) as r(rolname)
   where n.nspname = 'public'
     and p.prosecdef
     and has_function_privilege(r.rolname, p.oid, 'EXECUTE')),
  array[
    'delete_own_account to authenticated', 'filter_category_entries to authenticated',
    'list_category_tags to authenticated', 'photo_suggestion_blocker to authenticated', 'photo_upload_has_room to authenticated',
    'search_category_entries to authenticated', 'suggestion_blocker to authenticated',
    'suggestions_left to authenticated',
    'take_suggestion to authenticated'
  ],
  'the API roles can execute exactly nine security definer functions, all signed in only'
);

-- These must stay `security invoker`. list_category_places and create_items_in_category check nothing themselves; as definers they would be unsound second boundaries.
select ok(
  not (select prosecdef from pg_catalog.pg_proc where oid = 'public.list_category_places(uuid, text)'::regprocedure),
  'list_category_places runs as its caller, so ordinary RLS still applies to it'
);
select ok(
  not (select prosecdef from pg_catalog.pg_proc where oid = 'public.create_items_in_category(uuid, jsonb)'::regprocedure),
  'create_items_in_category runs as its caller, so the items policies and the link trigger decide as for two inserts'
);
select ok(
  not (select prosecdef from pg_catalog.pg_proc where oid = 'public.find_similar_photographs(public.photograph_fingerprint, text, int)'::regprocedure),
  'find_similar_photographs runs as its caller, so the fingerprints it compares are only those the caller reads'
);
select ok(
  not (select prosecdef from pg_catalog.pg_proc where oid = 'public.list_unindexed_photographs(text, uuid)'::regprocedure),
  'list_unindexed_photographs runs as its caller, so it lists only photographs the caller reads'
);
select ok(
  not (select prosecdef from pg_catalog.pg_proc where oid = 'public.readable_photograph_ids()'::regprocedure),
  'readable_photograph_ids runs as its caller, so the images policy decides what it returns'
);
select ok(
  not (select prosecdef from pg_catalog.pg_proc where oid = 'public.own_photo_usage()'::regprocedure),
  'own_photo_usage runs as its caller, so it counts only photographs the caller reads'
);

-- Called inside policy predicates; as definers they would escape the category_shares RLS that scopes what they see.
select ok(
  not (select prosecdef from pg_catalog.pg_proc where oid = 'public.has_category_read_access(uuid)'::regprocedure),
  'has_category_read_access runs as its caller'
);
select ok(
  not (select prosecdef from pg_catalog.pg_proc where oid = 'public.has_category_write_access(uuid)'::regprocedure),
  'has_category_write_access runs as its caller'
);
select ok(
  not (select prosecdef from pg_catalog.pg_proc where oid = 'public.granted_category_ids()'::regprocedure),
  'granted_category_ids runs as its caller'
);
select ok(
  not (select prosecdef from pg_catalog.pg_proc where oid = 'public.has_item_write_access(uuid, uuid)'::regprocedure),
  'has_item_write_access runs as its caller'
);

-- 001_grants_test.sql keeps trigger functions off anon's surface as PostgreSQL refuses a direct call; asserted as postgres, who holds EXECUTE.
select throws_ok(
  'select public.enforce_user_id()',
  '0A000',
  'trigger functions can only be called as triggers',
  'a trigger function cannot be invoked directly, even with EXECUTE, which is what keeps it off anon''s reachable surface'
);

-- keepalive() keeps the free-tier project from auto-pausing (keep-alive.yml); a 42501 there would be noticed late.
select pg_temp.auth_as_anon();
select lives_ok(
  'select public.keepalive()',
  'anon can call keepalive() -- the one function the keep-alive schedule depends on'
);
reset role;

-- items.tags_text is generated from join_tags(tags), which Postgres only accepts while join_tags is immutable.
select is(
  (select provolatile from pg_catalog.pg_proc where oid = 'public.join_tags(text[])'::regprocedure),
  'i'::"char",
  'join_tags is immutable, as items.tags_text''s generated expression requires'
);

select * from finish();
rollback;
