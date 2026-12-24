-- Photo suggestions: who turned them on, how many each account asked for today, one call to take the next, and the tags a collection already uses.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- A row means the account has turned suggestions on; turning them off removes it, and so does deleting the account.
create table public.suggestion_opt_ins (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  opted_in_at timestamptz not null default now()
);

alter table public.suggestion_opt_ins enable row level security;

create policy "select own suggestion opt-in"
on public.suggestion_opt_ins
for select
to authenticated
using (user_id = (select auth.uid()));

create policy "insert own suggestion opt-in"
on public.suggestion_opt_ins
for insert
to authenticated
with check (user_id = (select auth.uid()));

create policy "delete own suggestion opt-in"
on public.suggestion_opt_ins
for delete
to authenticated
using (user_id = (select auth.uid()));

revoke all on table public.suggestion_opt_ins from anon, authenticated;
grant select, insert, delete on table public.suggestion_opt_ins to authenticated;

-- Why no photograph may be sent from this collection, or null: the caller and the collection's owner must both have suggestions on. SECURITY DEFINER for the owner's row, told only to whoever may write entries there.
create function public.suggestion_blocker(cat_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not public.has_category_write_access(cat_id) then 'no_access'
    when not exists (
      select 1
      from public.suggestion_opt_ins own
      where own.user_id = (select auth.uid())
    ) then 'off'
    when not exists (
      select 1
      from public.categories c
      join public.suggestion_opt_ins owners on owners.user_id = c.user_id
      where c.id = cat_id
    ) then 'owner_off'
  end
$$;

revoke execute on function public.suggestion_blocker(uuid) from public, anon;
grant execute on function public.suggestion_blocker(uuid) to authenticated;

-- One row per account, overwritten each day and deleted with the account; neither photograph nor answer is stored anywhere.
create table public.suggestion_usage (
  user_id uuid primary key references auth.users (id) on delete cascade,
  used_on date not null,
  used bigint not null check (used > 0)
);

alter table public.suggestion_usage enable row level security;

create policy "select own suggestion usage"
on public.suggestion_usage
for select
to authenticated
using (user_id = (select auth.uid()));

-- No write policy: only take_suggestion() counts, or an account could set its own count back.
revoke all on table public.suggestion_usage from anon, authenticated;
grant select on table public.suggestion_usage to authenticated;

-- Counts one suggestion for the caller, or refuses: with 403 where suggestion_blocker() names a reason, with 429 past 150 a day for the account or 600 for everyone, below what the model's free plan answers in a day (UTC, as there).
create function public.take_suggestion(cat_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  today constant date := (now() at time zone 'utc')::date;
  blocker text;
  taken bigint;
begin
  if (select auth.uid()) is null then
    raise exception 'sign in to ask for a suggestion'
      using errcode = 'PT401';
  end if;

  blocker := public.suggestion_blocker(cat_id);
  if blocker is not null then
    raise exception 'no photograph may be sent from this collection'
      using errcode = 'PT403', detail = blocker;
  end if;

  -- One at a time, or calls side by side would each miss the others' count.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('public.take_suggestion'));

  insert into public.suggestion_usage as usage (user_id, used_on, used)
  values ((select auth.uid()), today, 1)
  on conflict (user_id) do update
    set
      used = case when usage.used_on = excluded.used_on then usage.used + 1 else 1 end,
      used_on = excluded.used_on
  returning usage.used into taken;

  if taken > 150 then
    raise exception 'no suggestions left today for this account'
      using errcode = 'PT429', detail = 'account';
  end if;

  if (
    select sum(everyone.used)
    from public.suggestion_usage everyone
    where everyone.used_on = today
  ) > 600 then
    raise exception 'no suggestions left today'
      using errcode = 'PT429', detail = 'project';
  end if;
end
$$;

revoke execute on function public.take_suggestion(uuid) from public, anon;
grant execute on function public.take_suggestion(uuid) to authenticated;

-- What is left today, for the app to say so before a photograph is sent: SECURITY DEFINER for everyone's total, never shown above the caller's own rest, or a caller could work out what the others used. take_suggestion() stays the check.
create function public.suggestions_left()
returns table (account_left integer, everyone_left integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    today.account_left,
    least(today.account_left, today.everyone_left) as everyone_left
  from (
    select
      greatest(150 - coalesce(sum(usage.used) filter (where usage.user_id = (select auth.uid())), 0), 0)::integer as account_left,
      greatest(600 - coalesce(sum(usage.used), 0), 0)::integer as everyone_left
    from public.suggestion_usage usage
    where usage.used_on = (now() at time zone 'utc')::date
  ) today
$$;

revoke execute on function public.suggestions_left() from public, anon;
grant execute on function public.suggestions_left() to authenticated;

-- A collection's tags, most used first, for whoever reads the collection: the check is filter_category_entries' own, and idx_item_categories serves the join as there.
create function public.list_category_tags(cat_id uuid)
returns table (tag text, uses bigint)
language plpgsql
stable
security definer
set search_path = ''
set plan_cache_mode = force_custom_plan
as $$
begin
  return query
  select used.tag, count(*)
  from public.item_categories ic
  join public.items i on i.id = ic.item_id
  cross join lateral unnest(i.tags) as used (tag)
  where ic.category_id = cat_id
    and (
      i.user_id = (select auth.uid())
      or (select public.has_category_read_access(cat_id))
    )
  group by used.tag
  order by count(*) desc, used.tag
  limit 1000;
end
$$;

revoke execute on function public.list_category_tags(uuid) from public, anon;
grant execute on function public.list_category_tags(uuid) to authenticated;

commit;
