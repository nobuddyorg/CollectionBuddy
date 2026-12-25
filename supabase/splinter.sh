#!/usr/bin/env bash
# Supabase's Advisors lints (Splinter) against the local stack; exits 1 on any WARN/ERROR not excused below.
set -euo pipefail

SPLINTER_COMMIT=e74a9e36cb12258cb67d1464bc1cb196e9cd8446 # tag 2026.09.1
SPLINTER_SHA256=d8d558baad3e03832e521c527907fa50a9a172fabd899dd0f5c2504a5a0e9349
DB_URL=${SUPABASE_LOCAL_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}

# One lint name or cache_key per line, each with its reason.
EXCUSED=$(
  cat <<'EOF'
unused_index
authenticated_security_definer_function_executable_public_search_category_entries_cat_id uuid, page_from integer, page_to integer, like_pattern text, at_place text
authenticated_security_definer_function_executable_public_filter_category_entries_cat_id uuid, page_from integer, page_to integer, like_pattern text, at_place text, with_tag text
authenticated_security_definer_function_executable_public_photo_upload_has_room_
authenticated_security_definer_function_executable_public_delete_own_account_
authenticated_security_definer_function_executable_public_take_suggestion_cat_id uuid
authenticated_security_definer_function_executable_public_suggestion_blocker_cat_id uuid
authenticated_security_definer_function_executable_public_photo_suggestion_blocker_cat_id uuid, image_id uuid
authenticated_security_definer_function_executable_public_suggestions_left_
authenticated_security_definer_function_executable_public_list_category_tags_cat_id uuid
EOF
)
# unused_index: reads runtime statistics, which a freshly reset database does not have.
# search_category_entries, filter_category_entries: SECURITY DEFINER on purpose, so the trigram indexes stay reachable under RLS (design-decisions.md); 0038's goes once no live bundle calls it.
# photo_upload_has_room: SECURITY DEFINER on purpose, the upload policy's count of the whole bucket; it answers only yes or no.
# delete_own_account: SECURITY DEFINER on purpose, the one way to remove the caller's own auth.users row; it acts on auth.uid() alone.
# take_suggestion: SECURITY DEFINER on purpose, the one way to write a count no account may set itself; it counts for auth.uid() alone.
# suggestion_blocker: SECURITY DEFINER on purpose, the one way to learn that a collection's owner has suggestions off; it tells only whoever may write entries there.
# photo_suggestion_blocker: SECURITY DEFINER on purpose, the one way to learn that whoever added a stored photograph has suggestions off; as above, and only for a photograph the caller reads there.
# suggestions_left: SECURITY DEFINER on purpose, it answers with what is left for the caller, and for everyone once that is less, never with another account's count.
# list_category_tags: SECURITY DEFINER on purpose, as filter_category_entries, whose access check it repeats, so no policy runs per entry.

lints=$(mktemp)
trap 'rm -f "$lints"' EXIT
curl -fsSL "https://raw.githubusercontent.com/supabase/splinter/$SPLINTER_COMMIT/splinter.sql" -o "$lints"
echo "$SPLINTER_SHA256  $lints" | sha256sum --check --quiet

# \x1f/\x1e delimiters: lint descriptions carry commas, quotes and newlines, never control characters.
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 --single-transaction \
  --no-align --tuples-only --field-separator=$'\x1f' --record-separator=$'\x1e' \
  -f "$lints" |
  EXCUSED="$EXCUSED" awk '
    BEGIN {
      RS = "\x1e"; FS = "\x1f"; failed = 0
      split(ENVIRON["EXCUSED"], lines, "\n")
      for (i in lines) excused[lines[i]] = 1
    }
    { sub(/\n+$/, "") }
    NF < 10 { if (length($0)) unparsed = 1; next }
    { rows++ }
    $1 in excused || $10 in excused { skipped++; next }
    {
      print $3 "  " $1 ": " $7
      if ($3 == "WARN" || $3 == "ERROR") failed = 1
    }
    END {
      print "Splinter: " rows + 0 " rows, " skipped + 0 " excused"
      if (unparsed) { print "Splinter: output not in the expected 10-column shape"; exit 1 }
      exit failed
    }
  '
