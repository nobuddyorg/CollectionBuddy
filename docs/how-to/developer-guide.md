# Developer guide

Recipes for developing and operating CollectionBuddy. Local setup and the
pre-PR checklist are in [CONTRIBUTING.md](../../CONTRIBUTING.md); this guide
covers each check in depth, and everything past the checklist.

## Run the checks CI runs, locally

The checklist in [CONTRIBUTING.md](../../CONTRIBUTING.md#before-opening-a-pull-request)
is CI's `build_and_test` job step for step, plus `mutation_test`. The other
test jobs — `e2e_local_stack`, `opengrep`, `lighthouse`, `zap_baseline` — each
have a section below.

On a pull request, CI's `changes` job skips `build_and_test`, `mutation_test`,
`lighthouse` and `zap_baseline` unless `web/**`, `supabase/functions/**` or
`.zap/rules.tsv` changed,
and `e2e_local_stack` and `opengrep` unless one of those or
`supabase/migrations/**`, `supabase/tests/database/**`,
`supabase/splinter.sh`, `.sqlfluff`, `.semgrepignore` or
`cleanup-orphaned-photos.yml` changed; a change to `ci.yml`, a composite
action in `.github/actions/` or `supabase/config.toml` runs everything, since
every job runs on them. Any other path — another workflow, say — runs only
`prek` on a PR, so run the matching checks locally for it. A push to `main`
or a dispatch runs everything, and the deploy waits for that run. A skipped
job reports as passed. Every job writes its report to its own Actions summary rather than a
PR comment — see [Configuration](../reference/configuration.md#ci-job-summaries).

## Run the end-to-end suite

```bash
cd web
npm run build   # the suite drives the built export, not the dev server
npm run e2e
```

Playwright starts and stops the server itself, serving `out/` **under the base
path** (`/CollectionBuddy`) the way GitHub Pages does — `next build` bakes that
path into every asset URL, so an export served at `/` 404s on nearly
everything. `scripts/serve-export.mjs` builds the directory for that, reading
the path from `next.config.ts`. With `PAGES_BASE_URL` set to a URL without a
path, for both the build and the suite, the export is built for and served at
`/`, as on a [custom domain](#move-to-a-custom-domain).

```bash
npx playwright test --ui               # pick tests, watch, step through
npx playwright test e2e/public/theme.spec.ts
npx playwright test --project=mobile   # the Pixel 7 viewport only
npx playwright show-report             # after a failed run
```

The same suite runs against the deployed site after every release:

```bash
E2E_BASE_URL="https://collection.nobuddy.org/" npm run e2e
```

With `E2E_BASE_URL` set it starts no server. That run catches what only
production has: a wrong base path, an icon that 404s, a stale CDN asset.
**Everything in `e2e/public/` must hold for a signed-out visitor** — that is
what keeps a run against production read-only.

### The signed-in suite

`e2e/signed-in/` runs against a real database: catalogue, search, paging, map,
entry forms, photos, export and import, sharing from both sides, the account
menu, and — in `rls/` — the row-level security boundary itself. Those specs
bypass the interface almost entirely: they ask Postgres, with a real token, the
questions the app never would, one file per boundary (`isolation`,
`viewer-share`, `editor-share`, each with a `-photographs` half for Storage,
and `editor-share` a `-limits` one, plus `search-rpc`, `create-rpc`,
`cover`, `fingerprints`, `orphan-sweep-rpc`, `orphan-entries`, `quotas`, `photo-suggestions` and `account-deletion`; shared
helpers in `rls/helpers.ts` and `collectors.ts`). Change a policy and these
files say whether it holds.

```bash
supabase start     # repository root
cd web
npm run e2e:local
```

`e2e:local` reads the stack's keys, **builds the bundle against it** — the
Supabase URL is baked in at build time, so a build pointed elsewhere would test
a bundle talking to production — and runs the suite. CI runs the same script.

Sign-in does not go through the interface, since no runner can drive Google
OAuth. `e2e/signed-in.setup.ts` creates a user through the auth admin API
(`e2e/signed-in/collectors.ts`), signs in, and writes the session into
`localStorage` as Playwright storage state. Before adding tests here:

- **Seeding runs as the user, not as `service_role`.** That role holds no
  `SELECT`, `INSERT`, `UPDATE` or `DELETE` on the app's tables; its key
  (`adminApi()` in `collectors.ts`) creates users and, in the account-deletion
  specs, lists and removes Storage objects and deletes an Auth user, as an
  operator would. Everything else goes through the same policies the app does,
  so a fixture cannot reach a state the app could not.
- **Spec files run in parallel against one database.** Each writing spec has a
  scratch collection of its own: a named key in `SEED` (`scratchCategory` for
  `entries.spec.ts`, `photoCategory`, `exportCategory`, …) that is also listed
  in `SEED.categories`, or a collector of its own where it must own the whole
  account. The collections the reading tests describe are never touched.
- **Clean up in `finally` through `e2e/signed-in/cleanup.ts`**, as the owner
  over the API: objects first, then rows, throwing on any error. A delete in
  the interface waits out its undo window and is never sent if the test ends
  first. Where the committed delete is the journey,
  `toast.do.commitDeletion(table)` closes the toast and waits for that table's
  `DELETE`, so the next `goto` cannot abort it. What an editor grantee wrote
  goes through `removeGranteeWrites()`, which grants edit access again while
  the grantee removes it: after a demotion, nobody else can.
- **Assert on a seeded row, never a count or a `limit(1)`.** RLS specs write
  as the second collector and grant it editor access to other collections
  meanwhile; pick by `SEED.other.item` or an `itemsIn(...)` title.
- **Never end the shared session.** `sign-out.spec.ts` signs out as a collector
  of its own, `e2e-sign-out-<n>@collectionbuddy.test`, one per parallel slot
  and reseeded per test: a global sign-out revokes every session of its user.
- **Poll, don't read once.** `expectTitles(page, [...])` waits for the
  debounced search round trip; an assertion straight after typing reads the
  previous answer.
- **Reuse the shared helpers.** `helpers.ts` holds `uniqueName()`, the `PHOTO`
  file with its `PHOTO_ARRIVES` timeout, and the Photon fake
  (`answerGeocoder()`, `photonFeature()`); `rls/helpers.ts` the API clients,
  grants and lookups the UI specs share with the RLS suite (`apiAs()`,
  `viewerShare()`, `unshare()`, `storedObjects()`, `seededEntryId()`, …);
  `collectors.ts` the service-key client (`adminApi()`), an emptied collector
  of a spec's own (`freshCollector()`) and an entry filed in one step
  (`fileEntry()`); `e2e/pages/login.ts` `LOGIN_URL`.

### How a spec addresses the app

Every element a spec touches carries a `data-testid`, and no spec names a
selector of its own. `e2e/pages/` holds one page object per screen,
`createPageTree(page)` collects them, and `e2e/fixture.ts` hands that tree to
every test as the `on` fixture, so a test starts `async ({ on, page })` and
reads as the journey it is. [TEST_STRATEGY.md](../../TEST_STRATEGY.md) §9 has
the shape and the rules; the screens are:

- `catalogue` — grid, search box, pagination; `card(title)` for one entry and
  its photos; `do.waitForCardsSettled()` before an axe scan
- `categories` — the collection strip, the panel behind it, `tab(name)`;
  `do.load()` to open the app, `do.downloadExport()` for an archive on disk
- `form` — the entry form, tag chips and the tags offered while typing, place
  autocomplete
- `suggestions` — the entry form's photo, a new or a stored one, and the
  suggestions from it
- `sharing` — the invite box; `row(email)` for a grant's role, expiry, revoke
- `backgroundRemoval`, `blurReview` — the reviews a picked photo may open
  before it uploads
- `lookup` — the "Do I already have this?" dialog
- `map`, `viewer`, `confirm`, `toast`, `account`, `login`, `appError`, `help`,
  `privacy`, and `collectionsLoadError` / `entriesLoadError` (a list's
  load-error state with its **Try again** button)

Leaflet's own DOM (container, zoom control, pins, popups) is the one thing
reached by class name, inside `e2e/pages/map.ts`: that markup is the library's.
Every other element, a page object's root included (`app-root`, `user-menu`),
is found by its `data-testid`. A new case that needs an element with no
`data-testid` adds one to the component and a locator to the page object. The
grep that keeps this honest should return only `html`, `body`, `meta` and
`link` assertions:

```bash
grep -rn 'getByTestId\|getByRole\|locator(' web/e2e --include=*.spec.ts
```

### The e2e coverage report

`npm run e2e:local` collects JS/CSS coverage through Playwright's own
`page.coverage` (Chromium CDP, no instrumentation step);
`e2e/global-teardown.ts` merges every worker's data into
`web/coverage-e2e/index.html`. The `firefox` project (no CDP) does not
contribute. V8 discards a document's counts
on a full navigation, whatever `resetOnNavigation` says, so the fixture
flushes them before every `page.goto` and `page.reload`; a navigation the
app triggers itself (the OAuth redirect) still loses what ran before it.

Only `npm run e2e:local` collects, and it is gated by the floor in
`e2e/coverage.ts`: it runs every Chromium-based project (`chromium`, `mobile`,
`signed-in`) against a source-mapped build, so its report is the one complete
picture. With collection on, a run that collected nothing, or whose report
lacks a metric, fails like one below the floor, so a subset run
(`e2e/signed-in/rls/` alone, say) fails the gate even when every test passes.
`npm run e2e` collects nothing: its job is Firefox and the
production-config bundle, and a build without `E2E_COVERAGE_SOURCEMAPS=true`
(the deploy the smoke test runs against) has no `src/app/**` paths to map to,
so its "lines" would be a few dozen minified ones.

## Run the pgTAP database suite

`supabase/tests/database/` runs [pgTAP](https://pgtap.org/) directly against
Postgres, impersonating `authenticated` and `anon` the way PostgREST does —
`set local role` plus a `request.jwt.claims` GUC — inside a transaction that
rolls back.

```bash
supabase start   # repository root
supabase test db
```

| File                                           | Covers                                                                                                                                                                                                     |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `000_schema_test.sql`                          | Trigger shape, every constraint, the delete cascades — as real writes                                                                                                                                      |
| `001_grants_test.sql`                          | What each role may address at all, before RLS runs                                                                                                                                                         |
| `002_function_hardening_test.sql`              | `search_path` pinning; which functions run as their owner                                                                                                                                                  |
| `005_impersonation_sanity_test.sql`            | That the impersonation the suite relies on works                                                                                                                                                           |
| `010`, `020`, `025`, `030`                     | Ownership, viewer grants, a grant's lifecycle, the editor role                                                                                                                                             |
| `015_create_items_in_category_test.sql`        | `create_items_in_category()`: entries and their links in one transaction, as the caller, so a refused link takes its entries with it                                                                       |
| `032`, `034`                                   | What an editor keeps once its grant ends: the entries it filed, and the photographs it added to the owner's entries                                                                                        |
| `040_storage_policy_surface_test.sql`          | Bucket configuration; the storage verbs two security fixes removed                                                                                                                                         |
| `050`, `055`                                   | The SQL functions and every branch of the write-path triggers                                                                                                                                              |
| `057_orphan_cleanup_test.sql`                  | `delete_item_if_orphan()`: an entry goes exactly when its last link does, one link or a collection's worth at a time                                                                                       |
| `060`, `065`                                   | The two read RPCs: who may call them, what they return                                                                                                                                                     |
| `070_quotas_test.sql`                          | The quotas: photographs and thumbnails per owner, the bucket's ceilings at record and upload time, and entries, categories, shares, links, text and photograph paths                                       |
| `072_text_and_photo_count_quotas_test.sql`     | The ceilings on an owner's text, created or edited, on photographs and stored objects, and on what an upload carries                                                                                       |
| `075_query_plans_test.sql`                     | That every index-backed query can reach its index, and picks it at a realistic size                                                                                                                        |
| `080_orphan_sweep_test.sql`                    | What the orphan sweep may delete: both path columns, no uuid cast, the 48 h grace, other buckets, the mass-deletion ceiling; `supabase_read_only_user` and no API role runs it, in a read-only transaction |
| `085_delete_own_account_test.sql`              | Deleting one's own account: the objects-first guard, what goes (rows, grants to its email, the Auth user) and what another account keeps                                                                   |
| `090_owned_rows_follow_the_auth_user_test.sql` | Deleting the Auth user as the dashboard does: every owner key cascades and is validated, what goes and what another account keeps, what the sweep may then take, and a leftover token's refused write      |
| `095_item_cover_test.sql`                      | An entry's cover: the owner may choose it, a viewer or a stranger may not, it must be one of the entry's own photographs, and search puts it first                                                         |
| `100_unindexed_photographs_test.sql`           | What **Index now** is offered: photographs without a fingerprint that the caller may write to, 1,000 a page, with no write check on one already indexed; a grantee's email read once for all its grants    |
| `105_own_photo_usage_test.sql`                 | The account menu's photo storage: the owner's photographs and an editor's on its entries, thumbnails included, and nothing towards the editor                                                              |
| `110_photo_suggestions_test.sql`               | Photo suggestions: whose switches a photo needs and who learns of them, the daily limits, a new UTC day, what is left, who may write a switch or a count, and whose tags are shown                         |

`_helpers.psql` holds the shared fixtures and probes (`auth_as()`,
`auth_as_anon()`, `upload_statement()`, `rows_written()`,
`file_as_before_0020()`, `is_extension_member()`); it is `.psql` because
`supabase test db` collects every `.sql` file as a test. Its `auth_as()` also
creates the `auth.users` row it names, if missing, since every owner column
references one (`0034`). pgTAP proves the
policy, trigger and constraint logic fast; `e2e/signed-in/rls/` proves the same
properties through the real PostgREST-and-JWT pipeline and is the only place
the Storage API and the bytes behind a `storage.objects` row are exercised. A
policy, grant, or ownership-trigger change needs its `rls/` case
regardless of pgTAP coverage.

Assert a refusal by what refused it, never by "some error came back": a quota,
a unique key or a MIME check would pass that too. In pgTAP that is
`throws_ok(sql, sqlstate, message, description)`, and `lives_ok()` for the
write that must pass; in `rls/` it is PostgREST's `code` and `message`, or
Storage's `statusCode` and `message` (`UPLOAD_REFUSED`, `OBJECT_HIDDEN` in
`rls/helpers.ts`). Check every setup step too, so a failed fixture cannot pass
as a refusal.

A new query that names its index (CLAUDE.md, "measure, don't assume") also gets
a plan case in `075_query_plans_test.sql`, at both levels the file runs.
**Reachability** plans the query on fixture rows with every cheaper path
switched off (`enable_seqscan`, and whichever of `enable_indexscan`,
`enable_nestloop`, `enable_sort` leave another route), so it fails only when
the planner _cannot_ use the index; that is what broke under RLS in #621.
**Preference** plans it again on generated rows after `analyze`, with default
settings, and fails when the planner would rather not. Plan the text the app
actually sends: read a function body from `pg_proc` rather than pasting it,
and run it as the role it runs as — the owner for `SECURITY DEFINER`,
`authenticated` with claims otherwise.

### Splinter (Supabase Advisors lints)

```bash
supabase/splinter.sh   # repository root, after supabase start; needs psql
```

Runs [Splinter](https://github.com/supabase/splinter), the lint set behind the
hosted dashboard's Advisors, against the local stack, and fails on any `WARN`
or `ERROR`: RLS disabled, a mutable `search_path`, an unindexed foreign key, a
`SECURITY DEFINER` function the API roles can execute. CI runs it right after
pgTAP. The script pins Splinter by commit and checksum and lists what it
excuses, each with its reason: `unused_index`, which reads runtime statistics
a freshly reset database does not have, and the eight deliberate
`SECURITY DEFINER` functions `authenticated` may call: `filter_category_entries`,
`search_category_entries` (until its contract migration),
`photo_upload_has_room`, `delete_own_account`, `take_suggestion`,
`suggestion_blocker`, `suggestions_left` and `list_category_tags`. A new excuse is a design
decision and goes into that list with its reason, never into a broader filter.

## Run mutation testing

```bash
cd web
npm run test:mutation
```

Stryker mutates exactly the files in [`mutation-targets.mjs`](../../web/mutation-targets.mjs),
which `vitest.config.mts` also reads for its per-file 100% coverage floors, so
the two cannot drift. A file goes on the list once its logic is reachable from
tests without faking the world: take the raw call as an injected parameter and
assert the request it composed. There is no `Stryker disable` or
`/* v8 ignore */` in `src/`; a survivor is a missing assertion or dead code to
delete, except the React dependency-list class explained in
[Design decisions](../explanation/design-decisions.md#what-still-survives-and-why-no-test-can-kill-it).

Runs are incremental: Stryker keeps every mutant's result in
`web/reports/stryker-incremental.json` and reruns only mutants whose code or
covering tests changed since. It cannot see a change anywhere else — a module
a target imports, a test helper, a dependency — so after one of those, or to
reproduce `main`, rerun everything:

```bash
npm run test:mutation -- --force
```

CI runs this on every PR, restoring `main`'s incremental file; `main` itself
always runs with `--force` ([Design decisions](../explanation/design-decisions.md#incremental-on-pull-requests-full-on-main)).
CI splits the targets across four `mutation_shard` jobs
(`npm run mutation:shard -- <shard> 4` prints one shard's `--mutate` list),
and `mutation_test` merges their reports (`npm run mutation:merge`), so the
required check and the score cover every target. Only `main` publishes to the
[Stryker dashboard](https://dashboard.stryker-mutator.io/reports/github.com/nobuddyorg/CollectionBuddy/main);
locally, the report is `web/reports/mutation/index.html`.

## Run a load test

k6 scripts in `web/load/`, run by hand against your own `supabase start`
stack (`npm run load -- smoke`) or from the manual `k6-load-test.yml`
workflow. Never a gate. A local run also reports what Postgres did meanwhile
(slowest and most-called statements, scans per table and index). Everything
else — the scripts, the seed, the profiles, the workflow inputs, how to read
both reports, and why the hosted target stays off — is in
[Load testing](load-testing.md).

## Replay a property-test failure

Four functions with adversarial input carry fast-check properties beside their
example tests (`*.property.test.ts`: the search filter, the CSV cell, the ZIP
timestamp, the page range). Every run uses one fixed seed from
`vitest.setup.ts`, so a failure reproduces as it stands. A failure prints its
seed and a shrunk counterexample; to replay a different seed, or explore new
inputs:

```bash
cd web
FC_SEED=12345 npx vitest run property
```

## Run Opengrep

CI's `opengrep` job scans `web/src`, `web/scripts`, `web/e2e` and `supabase`
with [Opengrep](https://opengrep.dev/) and uploads SARIF to the Security tab.
It is a standalone binary, not an npm dependency; CI downloads the same
release and checks its hash ([Bump a pinned CI tool](#bump-a-pinned-ci-tool)):

```bash
curl -fsSL https://raw.githubusercontent.com/opengrep/opengrep/v1.30.0/install.sh | bash -s -- -v v1.30.0
"$HOME/.opengrep/cli/latest/opengrep" scan --config auto \
  web/src web/scripts web/e2e supabase
```

`--config auto` fetches Semgrep's public community rules anonymously. An
**ERROR** finding fails the job; WARNING and INFO are surfaced for triage. It
runs in CI rather than as a commit hook because of that network fetch.

A file Opengrep cannot parse is only partially analyzed, and no finding in its
unparsed lines is ever reported. CI's job summary names each one with its
first error line; locally, add `--verbose` to the scan to name them. None is
expected: keep the count at zero rather than adding the file to
`.semgrepignore`. Two TypeScript constructs are known to trip the parser
(#724), so write the equivalent instead:

- an `import('module').Name` type: use `import type { Name } from 'module'`;
- an instantiation expression such as `ReturnType<typeof vi.fn<F>>`: use
  `Mock<F>` from `vitest`.

## Run Lighthouse

CI's `lighthouse` job runs [Lighthouse CI](https://github.com/GoogleChrome/lighthouse-ci)
against the production export twice — signed out, and signed in to a
photographed collection — never against `next dev`:

```bash
supabase start   # repository root
cd web && npm run lighthouse
```

Thresholds are in `web/lighthouserc.signed-out.json` and `.signed-in.json`;
the signed-in pass's measured baseline is below. Performance is gated
against a measured baseline; accessibility must score exactly 1.0 on both
flows, a second, weighted lens on the pages `@axe-core/playwright` already
checks in the e2e suite. A finding fixed for Lighthouse gets an axe or
Playwright case too, so it cannot regress between runs.

The signed-in pass measures the photo grid, the app's main path. Before it,
`scripts/lighthouse-collector.ts` rebuilds one password collector's collection
through the e2e helpers (`e2e/signed-in/collectors.ts`), under RLS: one
category, 12 entries, 24 photographs painted in Chromium as photo-like WebP at
the upload sizes (1000 px full size, 600 px thumbnail). It then opens the
catalogue once in a Chrome profile (`web/.lighthouse-profile`, deleted
afterwards) and fails unless a photograph renders. Lighthouse runs in that
profile (`--user-data-dir` in `lighthouserc.signed-in.json`). Lighthouse clears
the HTTP cache, service workers and Cache Storage before each run but keeps
localStorage, so every run starts signed in with a cold cache. The script
then fails the job unless every run's largest paint was a photograph: a
signed-out or photo-less page would pass every budget.

Measured on the populated grid (local stack, three runs): LCP 5.5 s (the first
card's photograph), CLS 0.008 to 0.036, performance 0.79 to 0.80. CLS is held
to Google's "good" 0.1. LCP stays at 7 s: 5.5 s is past Google's "poor"
boundary of 4 s, so a limit inside it would fail today. What the grid waits for
before its first photograph (session, categories, page, signing) is what LCP
measures.

## Run the OWASP ZAP baseline scan

CI's `zap_baseline` job runs a passive scan against the built export, signed
out and then signed in through demo mode. It reports headers, cookie flags and
passive-injection findings; it says nothing about authorization
([TEST_STRATEGY.md](../../TEST_STRATEGY.md) §6). Both passes need the stack:

```bash
supabase start   # repository root
cd web
status=$(supabase status -o json)
export NEXT_PUBLIC_SUPABASE_URL=$(jq -r .API_URL <<< "$status")
export NEXT_PUBLIC_SUPABASE_ANON_KEY=$(jq -r .PUBLISHABLE_KEY <<< "$status")
npm run build
ln -s . out/CollectionBuddy   # zap-baseline.py always spiders from the host root
npx serve out -l 4173
```

In a second terminal, from the repository root (Docker Desktop: replace
`--network host` with `-t http://host.docker.internal:4173/`):

```bash
docker run --rm -v "$(pwd):/zap/wrk/:rw" --network host \
  ghcr.io/zaproxy/zaproxy:2.17.0 \
  zap-baseline.py -t http://127.0.0.1:4173/ -c /zap/wrk/.zap/rules.tsv -I \
  -r /zap/wrk/zap-report-signed-out.html
```

For the signed-in pass: stop `serve`, `rm out/CollectionBuddy`, rebuild with
`NEXT_PUBLIC_DEMO_MODE=true npm run build`, recreate the symlink, serve on
`4174`, and run the same `docker` command against that port with
`-r /zap/wrk/zap-report-signed-in.html`.

Afterwards delete the two `zap-report-*.html` files and `out/CollectionBuddy`;
`npm run e2e` serves the export differently and does not expect the symlink.

## Bump a pinned CI tool

Every third-party action is pinned by commit hash with its exact version in a
comment, in the workflows and in `.github/actions/*/action.yml` alike;
Dependabot's `github-actions` ecosystem scans both and moves those pins. It
does not see what a job downloads at run time, so these pins move only by
hand, in a reviewed PR:

| Tool         | Pinned in                            | Pin                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------ | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| gitleaks     | `ci.yml` (`prek`)                    | `GITLEAKS_VERSION`, `GITLEAKS_SHA256`: the `linux_x64` line of the release's `gitleaks_<version>_checksums.txt`. Keep it equal to the gitleaks hook's `# frozen:` tag in `.pre-commit-config.yaml`.                                                                                                                                                                                                                                     |
| Opengrep     | `ci.yml` (`opengrep`)                | `OPENGREP_VERSION`, `OPENGREP_SHA256`: `sha256sum` of the release's `opengrep_manylinux_x86` asset (the release publishes no checksum file), once `cosign verify-blob --cert <asset>.cert --signature <asset>.sig --certificate-identity-regexp 'https://github.com/opengrep/opengrep/.+' --certificate-oidc-issuer https://token.actions.githubusercontent.com <asset>` accepts it. Also the version in [Run Opengrep](#run-opengrep). |
| prek         | `ci.yml` (`prek`)                    | `prek-version` on `j178/prek-action`.                                                                                                                                                                                                                                                                                                                                                                                                   |
| ZAP          | `ci.yml` (`zap_baseline`)            | `ZAP_IMAGE`: a release tag plus its digest, from `docker buildx imagetools inspect ghcr.io/zaproxy/zaproxy:<tag>`. Also the tag in [Run the OWASP ZAP baseline scan](#run-the-owasp-zap-baseline-scan).                                                                                                                                                                                                                                 |
| Supabase CLI | `.github/actions/setup-supabase-cli` | `version`: the one CLI for CI's stack and production's `db push`.                                                                                                                                                                                                                                                                                                                                                                       |
| k6           | `k6-load-test.yml`                   | `k6-version`.                                                                                                                                                                                                                                                                                                                                                                                                                           |

The hook revisions in `.pre-commit-config.yaml` are pinned by commit SHA, with
the tag in a `# frozen:` comment; Dependabot's `pre-commit` ecosystem resolves
the next tag and rewrites both.

Every job carries a `timeout-minutes` of roughly three times its observed
duration, and every `curl` a `--connect-timeout` and `--max-time`, so a hung
stack, runner or endpoint fails the job instead of holding it (and, for
`migrate`, the `pages` queue) for the six-hour default. When a job grows past
its limit legitimately, raise the limit from the new measured duration.

## Regenerate the app icons

```bash
cd web
npm run icons
```

Renders every icon in `web/public/` from `web/public/logo.png` (414 px, the
ceiling on icon sharpness — a bigger raster does not help, a vector would).
The home-screen icons sit on the app's colour from nobuddy.org (`APP_COLOR` in the
script, the dark theme's `--accent`), and so does the header's hand-drawn
`logo-header.svg`; the favicon stays transparent.
Needs a headless browser, so it is not part of the build; commit what it
writes. `src/app/manifest.test.ts` checks that every icon `site.webmanifest`
names exists at the size it claims.

`social-preview.png`, the picture a chat shows for a link to the app, is not
among them: it is made by hand, and the same file is uploaded as the GitHub
repo's social preview, so replace both.

## Change the database schema

1. Add `supabase/migrations/NNNN_description.sql`, numbered after the highest
   existing file. Never edit, rename or delete an existing migration, not even
   to revert one ([Roll back a bad deploy](#roll-back-a-bad-deploy)); CI's
   `prek` job runs `supabase/check-migration-history.sh` against the PR's
   base, which fails on any of those, on a new file not numbered after the
   last one there, and on two new files sharing a number; on `main` the base
   is the previous tip, so of two PRs that picked the same number the second
   merge fails CI and deploys nothing.
   The migration keeps the bundle `main` serves working
   ([Expand, then contract](#expand-then-contract)). A file that takes a lock
   starts with `set local lock_timeout` and `set local statement_timeout`
   after its `begin;`, so it fails fast instead of queueing every read behind
   it; the Squawk hook enforces that and the other lock and rewrite hazards.
   [`.squawk.toml`](../../.squawk.toml) turns off three rules:
   `require-concurrent-index-creation` and `-deletion`, since `CONCURRENTLY`
   cannot run inside the transaction every file is, and `prefer-robust-stmts`,
   since `IF NOT EXISTS` hides typos in files CI applies from scratch. The
   hook skips `0001`–`0009`, applied before it existed.
2. Apply it: `supabase db reset` (re-runs every migration from scratch).
3. Regenerate `web/src/app/data/database.types.ts`:
   `supabase gen types typescript --local`. CI fails if it drifts.
4. Check [Architecture](../reference/architecture.md#database-schema) so the
   migration does not duplicate an existing table, trigger or index.
5. Merge to `main` applies it to production. Nothing is applied by hand.

Four things a from-scratch reset will not tell you:

- **Populated data.** Production applies the migration to live rows,
  unattended. A `not null` column without a default, a unique index existing
  rows violate, or a check constraint existing data fails passes CI and fails
  there. If the migration alters an existing table or adds a constraint or
  index to one: `supabase db reset`, seed rows into the affected tables
  (`web/e2e/signed-in.setup.ts` covers most shapes), apply the new file on top,
  and say in the PR that you did.
- **`storage.objects` DDL.** Policies on it are fine; `create index` or any
  other DDL raises `42501` on hosted Supabase, which owns that table as
  `supabase_storage_admin` and never grants it to `postgres`.
- **Schema `extensions`.** The hosted project gives `anon` and
  `authenticated` no `USAGE` on it; the local stack did until `0041` revoked
  it there too. PostgREST names a column's or an argument's type in every
  request, and a function body looks up its names as the caller, so an
  extension's type or operator reaches the API roles only through `public`: a
  domain over the type (`public.photograph_fingerprint`) and a SQL-standard
  `begin atomic` function, resolved once by its owner
  (`public.fingerprint_distance()`). `001_grants_test.sql` fails if the grant
  comes back, and `_helpers.psql` moves pgTAP into a schema of its own for the
  tests that impersonate those roles.
- **The PostgREST schema cache.** A migration applied outside the pipeline
  (SQL editor, `db push` by hand) needs `notify pgrst, 'reload schema'`
  afterwards, or every write naming a new column fails with `PGRST204`. The
  `migrate` job sends it on every run.

### Expand, then contract

`migrate` applies the schema before `build` and `deploy` publish the bundle
that needs it, so the previous bundle runs against the new schema until the
deploy finishes, and in a tab opened before it until that tab reloads. Every
migration therefore keeps the bundle currently serving working:

- **Expand** in the same PR as the client change: a new table, function,
  index or policy that admits more; a column that is nullable or has a
  default.
- **Contract** in a later PR, once the bundle that stopped using it is live:
  dropping or renaming a column, table or function, changing an RPC's
  parameters or result, a `not null` or check constraint the previous
  bundle's writes could violate.
- **A rename is both:** add the new name and keep the old one working in one
  PR, drop the old one in the next.
- **A security fix is the exception:** a policy that now denies what it must
  breaks the old bundle on exactly that path, which is the point.

Review holds this rule; no CI job checks it, since that would take a second
build and the previous commit's signed-in suite, both from its own checkout,
run against the new schema on the same stack.

### Squashing migrations again

The chain has been squashed three times (most recently on 2026-09-22) into the
0001–0007 baseline plus whatever landed since. Squashing is a deliberate,
occasional act that folds the whole current set, never a side effect of
another change. Do it the way the last one was verified: reset the local stack
from the old files and introspect, reset from the new files and introspect
again — column defaults, constraint expressions, index definitions, function
bodies, trigger timing, policy predicates, grants — and diff the two. A commit
of the squash carries a `Rewrites-migrations: <why>` trailer, the history
check's one override.

The last step is the repository owner's, by hand: it runs SQL against the
hosted project, which an assistant never does, so an assistant stops here and
hands it over. Right before merging, disable _Deploy Pages_ (Actions →
_Deploy Pages_ → ⋯ → _Disable workflow_), then in the hosted project's SQL editor delete the rows
of the files that no longer exist so `db push` stops looking for them. Merge,
check the table holds `0001`–`0007` only, enable _Deploy Pages_ and run it by
hand from `main`; its _Show pending migrations_ step must list nothing:

```sql
delete from supabase_migrations.schema_migrations where version > '0007';
select version, name from supabase_migrations.schema_migrations order by version;
```

A deploy between the delete and the merge would run the old `0008` onward
against the populated database again, and since a squash frees those numbers
for reuse, the versions alone would never show it.

That table is the only reason the chain cannot be rewritten in place. Versions
0001–0007 stay recorded as applied, so the new files never run on the populated
database; the diff above is what proves they would have produced it.

## Set up a new Supabase environment

For a fork, or a new production project:

1. Create a Supabase project.
2. From the repository root, `supabase db push --db-url "<session pooler URL>"`,
   the string `SUPABASE_DB_URL` will hold
   ([Configuration](../reference/configuration.md#github-actions-secrets)).
   Not `supabase link`: it resolves the IPv6-only direct host, which an
   IPv4-only network cannot reach. Pasting files into the SQL editor also
   works but leaves `supabase_migrations.schema_migrations` untouched;
   `supabase migration repair --status applied <version>` reconciles it.
3. Auth settings: enable **Google** with an OAuth client whose redirect URI is
   `<project-url>/auth/v1/callback`. Then set every value in [Hosted Auth
   settings](../reference/configuration.md#hosted-auth-settings), and Data
   API → exposed schemas to `public` only. A new project starts with the
   email provider on: turn it off, keep **Confirm email** on and anonymous
   sign-ins off, because sharing trusts the signed-in email
   ([why](../explanation/design-decisions.md#why-the-hosted-auth-settings-are-pinned)).
   A fork sets `site_url` in `supabase/hosted-auth.json` to its own Pages URL.
4. Note the API URL and the publishable key (Settings → API Keys; if the
   tab offers **Create new API keys**, create them first); they become
   `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Nothing
   stores the secret key: the workflows fetch it
   ([API keys](../reference/configuration.md#api-keys)).
5. Optional: [turn on photo suggestions](#turn-on-photo-suggestions). Without
   it everything else works, and whoever asks for a suggestion is told they
   are not available.

## Deploy to GitHub Pages

[`pages-deploy.yml`](../../.github/workflows/pages-deploy.yml) runs when CI
has passed on `main`, run by a push or a dispatch (`workflow_run`), and hourly
as a safety net, and deploys exactly that commit: `gate` checks it is still `main`'s tip and reads the Pages site URL,
whose path the build uses as `basePath`, `migrate` lists the pending
migrations, applies them and reloads the PostgREST schema cache, `deploy_function` deploys the [`suggest` function](#the-suggest-function), `build` fetches the [background removal](#the-background-removal-model) and [photo lookup](#the-photo-lookup-model) models and exports the site, `deploy` publishes it,
`smoke_test` runs the signed-out suite against the live URL. Each job depends
on the last, so a failed migration leaves the previous bundle serving the
previous schema, and a failed function deployment publishes nothing. Nothing deploys from a developer machine.

- **`main`'s CI run is the gate, not the PR's.** A PR merged while behind
  `main` ships only if the merged tree passes; a red `main` deploys nothing
  until a fix merges and passes.
- **Only the tip deploys.** A CI run that finishes late, or is re-run, for a
  commit `main` has moved past deploys nothing; the tip deploys once its own CI
  passes. Deploys queue and never cancel each other, so a migration is never
  interrupted.
- **An auto-merged Dependabot bump deploys on its own.** `auto-merge.yml`
  merges with `GITHUB_TOKEN`, and a push made with it starts no workflow, so
  its hourly `catch-up-ci` job dispatches CI on `main`'s tip when no push or
  dispatch run exists for it. That run was started with `GITHUB_TOKEN` too, so
  it starts no `workflow_run`; the deploy's own hourly run (`41 * * * *`)
  deploys `main`'s tip once CI passed on it and no run has tried it. A human merge
  landing before that hour is up still carries the bump untested on its own.
  To run it sooner: Actions → _CI_ → _Run workflow_ from `main`.
- **By hand:** Actions → _Deploy Pages_ → _Run workflow_ from `main`
  redeploys `main`'s tip, and only if CI passed on it. Nothing redeploys an
  older commit: going back is a new commit on `main`
  ([Roll back a bad deploy](#roll-back-a-bad-deploy)).
- The workflow runs from `main`'s copy of `pages-deploy.yml`, so a change to
  its trigger takes effect only once merged.

One-time setup for a fork:

1. Repo Settings → Pages → source **GitHub Actions**.
2. Settings → Environments: create `production` with deployment branches
   **Selected branches** → `main` only, and set the same rule on
   `github-pages`.
3. Secrets: `SUPABASE_DB_URL`, `SUPABASE_ACCESS_TOKEN`,
   `SUPABASE_PROJECT_REF` as **`production`
   environment** secrets; `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `CODECOV_TOKEN` as repository secrets,
   and those three again as **Dependabot** secrets, since a Dependabot PR's
   run reads no other — what each is and why the DB URL must be the session
   pooler: [Configuration](../reference/configuration.md#github-actions-secrets).
   `SUPABASE_ACCESS_TOKEN` is scoped to the project, with exactly the
   [permissions listed there](../reference/configuration.md#management-api-tokens). A pull
   request from another fork gets no secrets, so its `build_and_test` fails:
   push the branch to the repository itself.
4. Nothing to change for another repository name or a custom domain: the
   deploy takes `basePath` from the Pages site URL. A fork's own Site URL
   still goes into `supabase/hosted-auth.json`.
5. Optional: `SUPABASE_FUNCTIONS_TOKEN`, a `production` environment secret,
   for [photo suggestions](#turn-on-photo-suggestions);
   `STRYKER_DASHBOARD_API_KEY` to publish mutation reports;
   `keep-alive.yml` stays enabled on a free-tier project
   ([Keep the schedules alive](#keep-the-schedules-alive)).
6. The README's CodeQL badge relies on GitHub's default code-scanning setup
   (Settings → Code security), a per-repo setting that does not carry over.
7. Settings → Branches (or Rules → Rulesets) → `main`: **Require status checks
   to pass** with the CI jobs required (at least `prek`, `build_and_test`,
   `e2e_local_stack`), and **Require branches to be up to date before
   merging**. The deploy gate already keeps an untested merge out of
   production; this keeps it off `main`, where a red run blocks every deploy
   until fixed. A Dependabot PR that falls behind then merges only once
   rebased (`@dependabot rebase`).
   A merge queue would do the same, but `ci.yml` has no `merge_group` trigger.
8. Settings → Code security: enable **Secret Protection** and its **Push
   protection** (free on a public repository). It blocks a secret key or a
   classic access token before it lands; `prek`'s gitleaks scan covers the
   legacy JWT and the database URL, which GitHub has no pattern for
   ([Configuration](../reference/configuration.md#github-actions-secrets)).

## The background removal model

The optional background removal loads ISNet from `web/public/models/isnet-general-use-fp16.onnx`
(87 MB, float16). It is never committed (`.gitignore`); `pages-deploy.yml`
fetches it before every build with:

```bash
cd web && npm run fetch-segmentation-model   # Linux or WSL: needs bash, curl, python3 and sha256sum
```

The script downloads rembg's float32 export from GitHub, checks its SHA-256,
converts it to float16 in a throwaway virtualenv whose packages are pinned by
hash (`scripts/segmentation-model/requirements.txt`), checks the result's SHA-256 too,
and moves it into place. It skips all of that when the file is already there
with the right hash. Nothing else needs it: without the model the review says
the background could not be removed and **Keep original** uploads the photo, which is what CI and
`npm run e2e:local` see (the specs serve a 231-byte stand-in model,
`e2e/fixtures/red-channel.onnx`, where they need a cut-out).

**Serve it from somewhere else**, a CDN or another bucket: put the same file
there under the same name, allow this site's origin in that host's CORS
settings, and set `NEXT_PUBLIC_SEGMENTATION_MODEL_PATH` to the folder's URL, ending in
`/`, for the build (`web/.env.local` locally, the build job's `env` in
`pages-deploy.yml`). The layout adds that origin to `connect-src`. Update the
privacy notice (`privacy.browser_cache` and the recipients) in the same change,
since visitors' browsers then contact that host. The ONNX Runtime WebAssembly
(14 MB) always comes from the app's own `_next/static/`.

**Replace the model**: change the source URL and both hashes in
`scripts/segmentation-model/fetch.sh`, and rename the file in `fetch.sh` and
`SEGMENTATION_MODEL_FILE` in `web/src/app/lib/modelFiles.ts` in the same change. The new
name is what makes browsers drop their cached copy of the old one.

## The photo lookup model

"Do I already have this?" loads DINOv2 ViT-S/14 from
`web/public/models/dinov2-small-int8.onnx` (24 MB, onnx-community's int8
export). It is never committed (`.gitignore`); `pages-deploy.yml` fetches it
before every build with:

```bash
cd web && npm run fetch-fingerprint-model   # needs bash, curl and sha256sum
```

The script downloads the file from Hugging Face at a pinned revision, checks
its SHA-256 and moves it into place, and skips all of that when the file is
already there with the right hash. Nothing else needs it: CI and
`npm run e2e:local` never download it, since `e2e/signed-in/lookup.spec.ts`
serves a 5 KB stand-in, `e2e/fixtures/mean-colour.onnx`, whose fingerprint
is a photo's mean colour. It is built with `onnx.helper` (GlobalAveragePool,
Reshape, MatMul into the first three of 384 values); the spec's photos use
colours no other spec photographs, so to the stand-in nothing else looks like
them.

It is served from the same folder as the background removal model:
`NEXT_PUBLIC_SEGMENTATION_MODEL_PATH`, where set, moves both (above).

**Replace the model**: change the revision, file and hash in
`scripts/fingerprint-model/fetch.sh`, the file name there and
`FINGERPRINT_MODEL_FILE` in `web/src/app/lib/modelFiles.ts`, and
`FINGERPRINT_MODEL` in `web/src/app/lib/fingerprint.ts`. A new
model's fingerprints are not comparable with the old one's, so the change is
expand-then-contract: a migration adds the new name to
`image_embeddings_known_model`, the bundle writes and compares the new model
(every collector's photos read as unindexed again until **Index now** or new
uploads cover them), and a later migration deletes the old model's rows and
drops its name. Re-run the evaluation in
[design-decisions.md](../explanation/design-decisions.md#why-the-lookup-compares-dinov2-fingerprints-exactly-in-postgres)
for its thresholds.

## The suggest function

[`supabase/functions/suggest/`](../../supabase/functions/suggest) reads a
photo with a model at Cloudflare for the entry form
([what it does](../reference/architecture.md#photo-suggestions),
[why it exists](../explanation/design-decisions.md#why-photo-suggestions-need-a-server-part)).
`index.ts` is the only file that touches the Deno runtime; the others are plain
TypeScript that takes `fetch` and its settings as parameters, so Vitest runs
them.

### Run it locally

`supabase start` serves it at `http://127.0.0.1:54321/functions/v1/suggest`.
Without settings it answers 503 `not_configured`, which is all CI and
`npm run e2e:local` need. To get real suggestions:

```bash
cp supabase/functions/.env.example supabase/functions/.env   # then fill it in; git-ignored
supabase functions serve                                     # repository root, while the stack runs
```

`functions serve` takes the place of the stack's own runtime, restarts when a
file is saved, and takes it down with it on Ctrl+C: run `supabase stop` and
`supabase start` before `npm run e2e:local`. Empty or remove `.env` first too,
or `suggest-function.spec.ts` fails, since it expects `not_configured`.

- **The token in `.env` is real.** Make one of your own for it, never copy
  production's, and never paste it anywhere else. Every answer costs neurons
  of that Cloudflare account.
- **Without Cloudflare:** set `CLOUDFLARE_API_URL` to a stand-in on your
  machine, such as `http://host.docker.internal:8787`, that answers
  `POST /accounts/<id>/ai/run/<model>`, and any text as the other two.
- **Asked too often?** The limits hold locally as well; `supabase db reset`
  clears the counts.

### Test it

```bash
cd web
npx vitest run src/edge                                              # the function, with a fake network
npm run e2e:local -- e2e/signed-in/suggest-function.spec.ts          # a subset, so its coverage floor fails even when the tests pass
```

- `web/src/edge/` calls the function as the browser does and fakes both
  services behind it: every refusal, what reaches Cloudflare, that nothing is
  logged, and that words on a photo, in a name or in a tag stay data.
- `e2e/signed-in/suggest-function.spec.ts` asks the real local runtime
  without a session and without settings; `suggestions.spec.ts` covers the
  journey in the app for a new entry with a stand-in for the function,
  `stored-suggestions.spec.ts` that for an entry being edited, and
  `shared-suggestions.spec.ts` the switch on two devices and in a shared
  collection, also for a photo an editor added, with real accounts. Every other
  spec that turns suggestions on keeps the switch in its page
  (`keepSwitchInPage()` in `suggestionStubs.ts`), or it would stay on for the
  seeded collector and the tests beside it.
- The switches and the count are Postgres's: `110_photo_suggestions_test.sql` and
  `rls/photo-suggestions.spec.ts`.
- CI runs all of these, and Opengrep, on a pull request that changes only
  `supabase/functions/**`.
- The unit tests' coverage and `tsc` include the function. Prettier, ESLint,
  Knip and Stryker run from `web/` and do not reach it; before a change, run
  `npx prettier --config .prettierrc --check ../supabase/functions` there.

### Change it

It deploys before the bundle, and open tabs keep the old one, so a new version
must accept what the live bundle sends and answer in a shape it understands:
add a field or a code first, remove one in a later pull request, as with
[a migration](#expand-then-contract). Two things stay as they are: it never
reads the secret keys Supabase puts in its environment, and it never decides
who may do what
([why](../explanation/design-decisions.md#why-photo-suggestions-need-a-server-part)).
Another recipient, or another kind of data sent, changes the privacy notice in
the same pull request.

The two daily limits are not in the function but in `take_suggestion()` and
`suggestions_left()`: a new migration replaces both, and `SUGGESTIONS_PER_DAY`
in `web/src/app/data/suggestionsLeft.ts`, which the texts name, changes with
them.

### Change the model

`MODEL` in `model.ts` is the one place that names it, but another model may
want another request body and may wrap its answer differently.

1. Pick one that takes images from Cloudflare's
   [catalogue](https://developers.cloudflare.com/workers-ai/models/), and read
   its licence, its price in neurons and whether it runs on the free plan.
2. Adapt `requestBody` and the last line of `askModel()` in `model.ts` to its
   schema, and `MODEL_URL` in `web/src/edge/suggest.test-support.ts`.
3. Measure it on a dozen real photos of different kinds through the local
   function: is the name usable, is the text exact, is a place ever made up,
   how many neurons does a photo cost. A changed prompt needs the same.
4. With another price, check that 600 suggestions still fit into 10,000
   neurons a day, or lower the limits.
5. Update [the reasons](../explanation/design-decisions.md#why-cloudflares-gemma-4-reads-the-photos),
   and the privacy notice if someone else then processes the photo.

### When suggestions stop working

The function writes no log line, but Supabase dashboard → **Edge Functions** →
`suggest` → **Logs** lists each call with its status, without its content; the
[status table](../reference/architecture.md#photo-suggestions) says what each
one means. By what the app shows:

- **Not available:** the function is not deployed (no call is listed then), the
  connection was lost, a secret is missing, or
  Cloudflare refused the token, the account or the model. The last is how a
  retired model shows. Compare the secrets, names and values, with [the steps
  below](#turn-on-photo-suggestions), then look for the model in Cloudflare's
  catalogue.
- **The shared daily limit:** 600 were taken, or Cloudflare's allowance is used
  up, by something else on that account perhaps: Cloudflare dashboard →
  _Workers AI_ shows the neurons used today. Both start again at midnight UTC.
- **No answer:** passing, as a rule. If it lasts, the status tells which: 401
  is the session, 502 an answer that failed or made no sense, 504 one that took
  too long. For the last two, Cloudflare's
  [status page](https://www.cloudflarestatus.com/) comes first.

## Turn on photo suggestions

For the owner, once, in a browser; no programming. You need three values: a
Cloudflare token and account id for Supabase, and a Supabase token for GitHub.
Copy each straight into the field named below, never into a chat, an e-mail or
a file. The change that added the function must be merged.

**1. Cloudflare: the token and the account id.**

1. Create a free account at [cloudflare.com](https://dash.cloudflare.com/sign-up).
   Add no payment method and do not choose _Workers Paid_: on the free plan,
   Cloudflare stops answering for the day when the allowance is used up, and
   nothing can cost money.
2. In its dashboard open **Workers AI**, then **Use REST API**.
3. Choose **Create a Workers AI API Token**, keep what is filled in, choose
   **Create API Token**, then **Copy API Token**. It is shown only once.
4. The **Account ID** is on the same page. Leave the page open.

**2. Supabase: give both to the function.**

1. In another tab open the [Supabase dashboard](https://supabase.com/dashboard)
   and the project, then **Edge Functions** → **Secrets**.
2. Enter `CLOUDFLARE_AI_TOKEN` as the name (or key) and the token as the value.
3. Choose **Add another**, enter `CLOUDFLARE_ACCOUNT_ID` and the account id,
   then choose **Bulk save**. Saving one after the other works too.

**3. Supabase: a token that may only deploy functions.**

1. In the Supabase dashboard open your account → **Access Tokens** →
   [**Generate new token**](https://supabase.com/dashboard/account/tokens).
2. Name it `CollectionBuddy functions`. Under **Expires in** choose **Custom**
   and pick the date one year from today, the last the calendar allows; 7 days
   is preselected. Choose only this one project.
3. Under permissions set **Edge Functions** to **Read and write** and leave
   everything else off. Choose **Review access**, then **Create token**, and
   copy it; it starts with `sbp_`.

**4. GitHub: the token for the deploy.**

1. Open the repository on GitHub → **Settings** → **Environments** →
   **production**.
2. Under **Environment secrets** choose **Add environment secret**. Name:
   `SUPABASE_FUNCTIONS_TOKEN`. Value: the token from step 3. Not under the
   repository secrets: only this environment is closed to other branches.
3. Put a reminder in your calendar for a week before it expires
   ([what to do then](#rotate-a-credential)).

**5. Deploy and try it.**

1. **Actions** → **Deploy Pages** → **Run workflow** from `main`, and wait
   until it is green. In the job `deploy_function` there must be no notice
   that the token is not set.

   If the run turns red at `deploy_function`, the Supabase token is most likely
   wrong. The app stays as it is, but no update of it is published until this
   is solved: make a new token as in step 3, put it in place of
   `SUPABASE_FUNCTIONS_TOKEN` on GitHub and run **Deploy Pages** again. To
   leave it for later, delete that secret and run **Deploy Pages** again.
2. Open the app, tick **AI suggestions from photos** in the account menu, edit
   an entry with a photo and press **AI suggestions**. An answer takes a few
   seconds.

If the app says suggestions are not available, check the two names in step 2
letter by letter, and that the values are whole and not swapped: the account id
is 32 characters, only 0–9 and a–f, and the token is the longer one. Supabase
does not show a saved value again, so when in doubt enter both once more; for
a token no longer at hand, create a new one as in step 1. Then wait a few
minutes. More:
[When suggestions stop working](#when-suggestions-stop-working).

**To switch it all off:**

1. Delete the secret `CLOUDFLARE_AI_TOKEN` in Supabase (**Edge Functions** →
   **Secrets**), and the token in Cloudflare
   ([**API tokens**](https://dash.cloudflare.com/?to=/:account/settings/profile/api-tokens),
   or profile icon → **Settings** → **User settings** → **API credentials** →
   **API tokens**).
2. Delete the secret `SUPABASE_FUNCTIONS_TOKEN` on GitHub (**Settings** →
   **Environments** → **production**), then revoke that token in Supabase under
   **Access Tokens**. Left in place, it expires after a year, and from then on
   no deploy publishes anything.

The app then says suggestions are not available, and everything else goes on
working.

## Roll back a bad deploy

Production only rolls forward
([why](../explanation/design-decisions.md#why-migrations-only-roll-forward)).
`supabase_migrations.schema_migrations` records every version applied, and
`supabase db push` refuses to run while it names one the checkout has no file
for: `Remote migration versions not found in local migrations directory`.
GitHub's **Revert** on a PR that added a
migration deletes the file: every later `migrate` then fails, nothing after it
builds, and the bad bundle stays live. The history check in CI's `prek` job
fails such a PR; ignore the CLI's advice to run `supabase db pull`, which
writes a migration from production's schema.

- **The bundle is broken, the schema is fine:** revert the app code and keep
  the migration, its tests and the types generated from it. The previous bundle
  works on the new schema ([Expand, then contract](#expand-then-contract)), so
  the revert deploys with nothing pending. Drop `-m 1` for a squash merge:

  ```bash
  git revert --no-commit -m 1 <merge commit>
  git checkout <merge commit> -- supabase/migrations supabase/tests supabase/splinter.sh web/src/app/data/database.types.ts
  git commit
  ```

  The restored files all describe the schema that stays; with the old tests or
  the old `splinter.sh`, CI fails over what the migration added and nothing is
  deployed. The same deploy puts the previous `suggest` function back, if there
  was one. Its first version stays deployed, unused by the old bundle; to switch
  it off, delete `CLOUDFLARE_AI_TOKEN` in Supabase
  ([To switch it all off](#turn-on-photo-suggestions)).

- **The schema is wrong:** add a compensating migration, numbered next, that
  undoes or corrects the bad one — drop what it added, re-create a policy with
  the predicate of the file that defined it before — and test it against a
  populated database ([Change the database schema](#change-the-database-schema)).
  It deploys like any other.
- **A migration failed in production:** it ran in one transaction, so none of
  it was applied and no version recorded, but every deploy stops at `migrate`
  until it passes. Check that the failed run's _Show pending migrations_ step
  lists the file, then fix or remove that file itself, with a
  `Rewrites-migrations: <why>` trailer on the commit, since production never
  applied it.
- **The history already diverged** (`migrate` fails as above): bring the
  deleted file back unchanged, with the trailer if a later file now exists,
  then compensate as above:
  `git checkout <commit that had it> -- supabase/migrations/<file>`. Only when
  a file must stay gone, as after a squash, does the repository owner
  reconcile the table by hand:

  ```bash
  supabase migration list --db-url "$SUPABASE_DB_URL"
  supabase migration repair --status reverted <version> --db-url "$SUPABASE_DB_URL"
  ```

  `--status reverted` deletes the version's row and `--status applied`
  inserts one; neither touches the schema, so the row must describe what
  production really has. Afterwards `migration list` shows every local file
  with a remote version and no remote version without one.

## Move to a custom domain

Gives the app an origin of its own, out of reach of the org's other Pages
sites ([why](../explanation/design-decisions.md#why-the-origin-is-a-trust-boundary)).
It must be a host only this repository serves, such as
`collection.nobuddy.org`; a path on the org's domain is the shared origin
again. The code needs no change: `pages-deploy.yml` reads the site URL from
the Pages settings (`actions/configure-pages` in `gate`) and passes it to the
build as `PAGES_BASE_URL`, whose path, empty on a custom domain, becomes
`basePath`. A workflow-deployed site ignores a `CNAME` file, so there is none.

Every user signs in again afterwards (the new origin starts with empty
storage, so theme, language and last collection reset too), and an installed
app is installed again from the new address. The site is down from step 3 to
the end of step 6, mostly the wait for the certificate: do it at a quiet time.

1. **Rehearse locally.** From `web/`:
   `PAGES_BASE_URL=https://collection.example/ npm run build`, then the
   same variable on `npx playwright test --project=chromium`, which serves
   and tests the export at `/`. Run `npm run build` again afterwards.
2. **Verify the domain for the org** (org Settings → Pages → Add a domain,
   a `TXT` record GitHub names). Unverified, another GitHub account could
   claim the subdomain, now or after Pages is switched off with the DNS
   record left in place.
3. **Repo Settings → Pages → Custom domain:** `collection.nobuddy.org`, save.
   This comes before the DNS record, so that the name never points to GitHub
   without an owner. The live build still expects `/CollectionBuddy/` from
   here on.
4. **DNS:** merge the PR that names the host in
   [`dns/main.tf`](../../dns/main.tf) and sets `site_url` and
   `webauthn_rp_origins` in `supabase/hosted-auth.json` and in
   [Configuration](../reference/configuration.md#hosted-auth-settings) to it;
   `uri_allow_list` stays empty, since GoTrue admits a redirect to the Site
   URL's own host. The `DNS` workflow then creates the `CNAME` record at
   Cloudflare with the organisation secret `CLOUDFLARE_DNS`; no wildcard. It
   stores no state but imports the record it finds, so it never deletes one:
   remove an old name in Cloudflare by hand.
5. Wait for the DNS check and the certificate, then tick **Enforce HTTPS**.
   In the Supabase dashboard set Authentication → URL Configuration → Site
   URL and Authentication → Passkeys → origins to the values in
   `hosted-auth.json`. Until then, sign-in on the new address fails.
6. **Actions → Deploy Pages → Run workflow** from `main`. `gate` now reads
   the new URL, the build is served at `/`, and `smoke_test` runs against
   the new address.
7. **Revoke every session.** Tokens stay in the old origin's
   `localStorage`, still readable by the sibling sites, and a refresh token
   never used again stays valid. In the dashboard's SQL editor,
   `delete from auth.sessions;` (their refresh tokens cascade) signs everyone
   out; issued access tokens run out within the JWT expiry, an hour by default.
8. **Links:** the Google OAuth consent screen's home page, privacy policy
   (the `privacy/` page) and terms URLs, the address in
   `web/public/privacy-policy.txt`, the repository's website field, and anything else pointing at
   the old address. `curl -sI` on the old address should now answer with a
   redirect to the new host.

To undo: delete the DNS record, remove the custom domain, deploy again by
hand, and set the dashboard and `hosted-auth.json` back.

## Check the hosted Auth settings

Nothing checks these automatically. Compare the dashboard (Authentication →
Sign In / Providers, URL Configuration, and Passkeys) with
[`supabase/hosted-auth.json`](../../supabase/hosted-auth.json) whenever
Supabase announces an Auth change, after a project restore, and before
relying on sharing with someone new. Every provider the file does not name
must be off, and Authentication → Third-party Auth must be empty.

When something differs:

1. **Not deliberate, or anonymous sign-ins, the email provider, Confirm email
   or unverified sign-ins moved:** set the dashboard back first (Authentication
   → Sign In / Providers, URL Configuration). While any of those were open,
   anyone could have claimed a pending invite
   ([why](../explanation/design-decisions.md#why-the-hosted-auth-settings-are-pinned)).
   In Authentication → Users, look for accounts created in that window that
   are anonymous or have an email identity, and compare their addresses with
   `category_shares.invited_email`; delete any that claimed a grant, and tell
   the owner.
2. **Deliberate:** change the file in a PR that says why, reviewed like a
   policy change. The four settings above stay off (Confirm email on) unless
   the sharing model changes first.

## Sweep orphaned photographs

[`cleanup-orphaned-photos.yml`](../../.github/workflows/cleanup-orphaned-photos.yml)
runs daily at 04:30 UTC, from `main` only, and deletes what
`orphan_sweep_plan()` (migration `0022`) lists: `item-images` objects older
than 48 h that no `images` row names as `path_full` or `path_thumb`, the oldest
10,000 per run. A run by hand is a dry run unless `dry_run` is unticked: it
lists what a real run would delete and never fetches the secret key.

**If rows or photographs may have been lost, disable the sweep first**, before
anything else: Actions → _Clean up orphaned photographs_ → ⋯ → _Disable
workflow_ (or `gh workflow disable cleanup-orphaned-photos.yml`). To it, every
photograph whose `images` row is gone is an orphan, deleted for good once it is
48 h old. Then find the cause.

**When a run refuses.** It fails and deletes nothing when more objects are
orphaned than max(50, 5 % of the bucket), because lost `images` rows look
exactly like mass orphaning. Disable it as above. A disabled workflow cannot be
run by hand, so to see the list, enable it, run it with the defaults (a dry
run), and disable it again. Only if every listed object is truly orphaned (no
row was ever meant to name it), run it by hand with `dry_run` off and
`allow_mass_delete` on. Each such run deletes at most 10,000 objects, and the
schedule keeps refusing while more than the ceiling remain, so repeat until the
dry run is under it, then enable the workflow again.

A change to the plan, its migration or the workflow runs CI's pgTAP job
(`080_orphan_sweep_test.sql`); after it merges, run the default dry run once
before the next 04:30 run.

## Honour an account deletion request

The collector's own **Delete account**, at the bottom of the account menu
([user guide](user-guide.md#delete-your-account)), is the way to go: it
removes the photographs first, then `delete_own_account()` (`0033`) deletes
the rows, the grants made to the collector's email and the Auth user. Reply to
a request by email with that, and delete by hand only when the collector
cannot sign in any more. Make sure the request comes from the account's own
address.

By hand, it is the same order: objects, grants to the email, then the user.
Every step runs against production, so it is the owner's, never an
assistant's.

1. **Find the user.** Dashboard → Authentication → Users, search the email,
   copy the user's UID.
2. **Remove the photographs from Storage.** Either way needs no secret key;
   never paste one into a shell or a chat (CLAUDE.md keeps service-role-level
   keys in CI only).
   - **Now:** list the user's photograph paths in the dashboard's SQL editor
     and delete them in the Storage browser (bucket `item-images`):

     ```sql
     select path
     from public.images as im
     cross join lateral unnest(array[im.path_full, im.path_thumb]) as path
     where im.user_id = '<uid>' and path is not null
     order by path;
     ```

     Do not delete the whole `<uid>/` folder: a photograph the user added as
     an editor to someone else's entry lies there and belongs to that entry.
     This must then return 0:

     ```sql
     select count(*)
     from public.images as im
     join storage.objects as o
       on o.bucket_id = 'item-images' and o.name in (im.path_full, im.path_thumb)
     where im.user_id = '<uid>';
     ```

   - **Or let the sweep do it:** skip to step 3. Deleting the user removes
     their photograph records (`0034`), and the daily orphan sweep deletes the
     objects once they are 48 hours old, so within about three days. If that
     is more than max(50, 5% of the bucket) objects, the scheduled run
     refuses: review its dry run and run it with `allow_mass_delete`
     ([above](#sweep-orphaned-photographs)).

3. **Delete the grants made to the email**, which nothing ties to the user,
   so no cascade reaches them:
   `delete from public.category_shares where invited_email = lower('<email>');`
4. **Delete the user**: Authentication → Users → ⋯ → _Delete user_. Since
   `0034` every row it owns cascades: collections with their shares and
   links, entries, including the ones it filed in other people's collections,
   and photograph records. Entries editors filed in its collections go with
   them, as a collection delete takes them.
5. **Leave the rest to the sweep.** The objects of those editors' entries, and
   anything step 2 missed, are unnamed now; the [sweep](#sweep-orphaned-photographs)
   deletes them 48 h later. A large account can push that over its
   mass-deletion ceiling, and the scheduled run then refuses: handle it as
   [When a run refuses](#sweep-orphaned-photographs) says.

Users deleted in the dashboard before `0034` left their rows behind; `0034`
deleted those rows when it deployed, so their photographs reach the sweep 48 h
later, possibly past the ceiling in the same way.

## Notice a failed production run

Nothing reports a failure beyond GitHub's own email
([why](../explanation/design-decisions.md#why-production-has-no-alerting)):
it goes to the account that triggered the run, and for a scheduled run to
whoever last changed its `cron` line, if their notification settings send
Actions email. So after merging, check that _Deploy Pages_ went green, and
look at the Actions tab now and then for `keep-alive.yml` and
`cleanup-orphaned-photos.yml`. A render error in a visitor's browser shows a
translated screen with a reload button (`error.tsx`, and `global-error.tsx`
when the root layout itself throws) and reaches only that browser's console.

## Keep the schedules alive

In a public repository, GitHub disables a workflow with a `schedule` trigger
once the repository has had no activity for 60 days; commits count, the
workflows' own runs do not. It disables the whole workflow, not only its
schedule, and `pages-deploy.yml`, `keep-alive.yml`,
`cleanup-orphaned-photos.yml` and `auto-merge.yml` all have one: a disabled `pages-deploy.yml` also
ignores CI's `workflow_run`, so the first merge after a quiet spell deploys
nothing. GitHub emails a warning some days before. With `keep-alive.yml`
disabled, Supabase pauses the Free project after 7 days of low activity, with
only Supabase's own email as a warning; restore it from the Supabase
dashboard.

What keeps them alive is any commit on `main`: a merged pull request,
Dependabot's monthly auto-merged bumps included. Nothing guarantees one,
so after a quiet spell, or on GitHub's warning:

```bash
gh workflow list --all                     # a disabled one shows disabled_inactivity
gh workflow enable keep-alive.yml          # likewise pages-deploy.yml, cleanup-orphaned-photos.yml, auto-merge.yml
```

or Actions → the workflow → _Enable workflow_. Re-enabling
`cleanup-orphaned-photos.yml` is safe only if it was not disabled on purpose
([Sweep orphaned photographs](#sweep-orphaned-photographs)).

## Migrate to publishable and secret keys

Supabase deprecates the legacy `anon` and `service_role` keys by the end of
2026; production must run on publishable and secret keys before then. The
repository already takes both ([API keys](../reference/configuration.md#api-keys)),
so this is dashboard and secret work only, and every step before the last is
reversible. Budget a quiet evening, well before December.

1. **Create the keys.** Supabase Dashboard → Settings → API Keys → tab
   **Publishable and secret API keys** → **Create new API keys**. That adds a
   `default` publishable and a `default` secret key; the legacy keys keep
   working.
2. **The sweep switches itself.** From its next run,
   `cleanup-orphaned-photos.yml` fetches the secret key instead of
   `service_role`.
3. **Swap the public key.** Repository Settings → Secrets and variables →
   Actions → `NEXT_PUBLIC_SUPABASE_ANON_KEY` → **Update**, paste the
   publishable key (`sb_publishable_…`). The name stays.
4. **Redeploy.** Actions → _Deploy Pages_ → _Run workflow_ from `main`.
   `build` calls `keepalive()` with the key it baked in and stops before
   publishing if the project rejects it. Then sign in on the live site, open a
   category and a photograph, and run Actions → _CollectionBuddy Keepalive_
   by hand.
5. **Look for other holders.** Nothing else in this project holds a legacy
   key: the `suggest` Edge Function passes on the key its caller sent and
   reads none of its own, and there is no `pg_net` or Database Webhook. A fork that
   added one follows [Supabase's migration guide](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys).
6. **Deactivate the legacy keys**, a day after step 4 so open tabs have
   reloaded the new bundle: Settings → API Keys → tab **Legacy API keys** →
   disable. Reversible from the same tab. Afterwards run _CollectionBuddy
   Keepalive_ again, and watch the next scheduled _Clean up orphaned
   photographs_ run.

Supabase's separate JWT signing-keys migration (the key that signs users'
sessions) is independent of this one and has no deadline attached here.

## Scope the Management API tokens

The workflows once shared one access token, most likely a classic one, which
reaches every project on its owner's account. This replaces it with the
scoped token in [Configuration](../reference/configuration.md#management-api-tokens).
Every step keeps the jobs running; do it after the change that added `0024`
has deployed.

1. **The sweep token.** Supabase Dashboard → Account → Access Tokens →
   **Generate new token**, named for its use, expiry 90 days, resource
   access this one project, with **Database**: Read, **API Keys**: Read and
   **API Key Secrets**: Read, and update `SUPABASE_ACCESS_TOKEN` with it.
2. **Prove it.** Run _Clean up orphaned photographs_ with the defaults (a dry
   run: the read-only query); the next scheduled run fetches the secret key.
3. **Revoke the classic token** on the Access Tokens page, once nothing else
   uses it. `supabase login` on a laptop stores its own token and is
   unaffected.
4. Put the expiry date a week early in a calendar: [Rotate a
   credential](#rotate-a-credential).

## Rotate a credential

Rotate after a suspected leak, when someone with access leaves, or when a
token nears its expiry. Fix the cause of a leak first. Each procedure keeps the
old credential working until the new one is proven, except the database
password, which Supabase replaces at once.

- **Publishable key** (`NEXT_PUBLIC_SUPABASE_ANON_KEY`). Public by design, so
  rotation only cuts off copies of old bundles. Settings → API Keys → add a
  publishable key, update the repository secret, run _Deploy Pages_ (its
  `build` step checks the new key), then delete the old key a day later. The
  legacy anon key cannot be rotated on its own: its JWT secret also signs
  `service_role` and every user session. Migrate instead.
- **Secret key.** Stored nowhere in GitHub. Settings → API Keys → add a
  secret key, then delete the old one; the workflows fetch whichever secret
  key exists on their next run. A deleted secret key cannot be restored. The
  legacy `service_role` key cannot be rotated on its own either: migrate, then
  deactivate the legacy keys.
- **Database password** (`SUPABASE_DB_URL`, a `production` environment
  secret). Only `migrate` uses it; the app never
  does. Wait until no _Deploy Pages_ run is in
  progress, then Dashboard → Database → Settings → **Reset database
  password**; it can take a few minutes to apply. Build the new session
  pooler string with the password percent-encoded ([Configuration](../reference/configuration.md#github-actions-secrets)),
  update the secret, and run _Deploy Pages_: `migrate` must pass.
- **Management API token** (`SUPABASE_ACCESS_TOKEN`, `production`). Every
  90 days, a week before it expires, with a calendar reminder for the next time. Supabase Dashboard
  → Account → Access Tokens → generate a scoped token with the same project,
  permissions and 90-day expiry ([Configuration](../reference/configuration.md#management-api-tokens)),
  and update its secret. Prove it with _Clean up orphaned
  photographs_ (a dry run by default); it must
  pass. Then revoke the old token on the same page. A classic token still in
  the secret: [Scope the Management API
  tokens](#scope-the-management-api-tokens).
- **Functions token** (`SUPABASE_FUNCTIONS_TOKEN`, `production`). Once a
  year, a week before it expires; Supabase offers no renewal, so generate a new
  one as in [Turn on photo suggestions](#turn-on-photo-suggestions), step 3, update the secret, run
  _Deploy Pages_, and once `deploy_function` is green revoke the old one. An
  expired token fails that job, and nothing is published until it is replaced
  or the secret is deleted.
- **Cloudflare token** (`CLOUDFLARE_AI_TOKEN`, an Edge Function secret in
  Supabase). It expires only if you set a date. Create a new one as in step 1 there, replace the
  value in Supabase, ask for a suggestion in the app, then delete the old token
  in Cloudflare ([API tokens](https://dash.cloudflare.com/?to=/:account/settings/profile/api-tokens);
  profile icon → Settings → User settings → API credentials → API tokens). No
  deploy is needed, but a function instance already running keeps the old token
  for a while.
- **Google OAuth client secret** (Supabase Dashboard → Authentication →
  Sign In / Providers → Google). Google Cloud Console → APIs & Services →
  Credentials → the OAuth client → **Add secret**; the old secret stays
  valid. Paste the new one into Supabase, save, and sign in on the live site.
  Then disable and delete the old secret in Google Cloud. A developer whose
  local stack uses this client updates `GOTRUE_EXTERNAL_GOOGLE_SECRET` and
  restarts it.
