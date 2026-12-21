-- How a collection's cards show an entry's two photos side by side: square, portrait, or each photo whole.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- A constant default, so no row is rewritten. The table's owner-only update policy and grants (0006) cover the column.
alter table public.categories
add column pair_layout text not null default 'square'
constraint categories_pair_layout_known check (pair_layout in ('square', 'portrait', 'whole'));

commit;
