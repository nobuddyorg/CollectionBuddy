-- An image row's paths are bounded, as 0016's text is: an editor's over-long ones took the owner's delete past Storage's 1 MB request limit.
begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- Bytes, as Storage counts them; the client's own paths stay under 130. `not valid`: a row already past the limit must not fail the unattended deploy.
alter table public.images
add constraint images_paths_length
check (octet_length(path_full) <= 300 and octet_length(path_thumb) <= 300) not valid;

commit;
