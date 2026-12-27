# Configuration reference

## Web app environment variables

`web/.env.local`, from `web/.env.example`. The two Supabase variables are required: the Supabase client throws at import time without either, and the root layout fails the build without the URL, each naming the missing variable (`lib/env.ts` `requireEnv()`).

| Variable                              | Local                                                                                                            | Production                                                                                                                                                                                                                                                                          |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`            | `http://127.0.0.1:54321`                                                                                         | The project's API URL                                                                                                                                                                                                                                                               |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`       | Supabase's well-known local anon key; the `npm run` scripts that read `supabase status` pass its publishable key | The project's publishable key (`sb_publishable_…`), or its legacy anon key until [migrated](../how-to/developer-guide.md#migrate-to-publishable-and-secret-keys)                                                                                                                    |
| `NEXT_PUBLIC_DEMO_MODE`               | `true` signs every visitor in anonymously; `npm run demo` sets it                                                | unset                                                                                                                                                                                                                                                                               |
| `NEXT_PUBLIC_SEGMENTATION_MODEL_PATH` | unset: the background removal and photo lookup models load from the site's own `models/` folder                  | unset, the same. Set to a folder URL ending in `/` to serve both models from elsewhere; its origin is added to `connect-src` ([background removal](../how-to/developer-guide.md#the-background-removal-model), [photo lookup](../how-to/developer-guide.md#the-photo-lookup-model)) |
| `PAGES_BASE_URL`                      | unset: the export is served under `/CollectionBuddy`                                                             | Build only: `pages-deploy.yml` sets it to the Pages site URL (`actions/configure-pages`), whose path becomes `basePath`, empty on a custom domain                                                                                                                                   |

Place search uses the public [Photon](https://photon.komoot.io/) API unauthenticated; there is no key.

## Google OAuth

`supabase start` reads `GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID` and `GOTRUE_EXTERNAL_GOOGLE_SECRET` into `supabase/config.toml`'s `[auth.external.google]` block. Setup: [CONTRIBUTING.md](../../CONTRIBUTING.md#local-development).

## Local Supabase stack

From `supabase/config.toml`: API `54321`, Postgres `54322`, Studio `54323`, Mailpit `54324`. Anonymous sign-ins are enabled for demo mode, and the email provider without confirmations for the password test accounts; production has neither ([Hosted Auth settings](#hosted-auth-settings)). The project-level storage limit is 50 MiB; the `item-images` bucket is further restricted to 5 MiB per file and `image/webp`, `image/jpeg`, `image/png` ([Architecture](architecture.md#storage)).

## Photograph storage ceilings

Sized to the hosted project's plan, Supabase Free, whose 1 GB of Storage is for the whole project (`storage.size` in Supabase's [`pricing.ts`](https://github.com/supabase/supabase/blob/master/packages/shared-data/pricing.ts)). They are constants in [`0046_bound_text_and_photo_count.sql`](../../supabase/migrations/0046_bound_text_and_photo_count.sql), the bucket's two unchanged since `0025`; on another plan, a new migration replaces `tg_images_quota()` and `photo_upload_has_room()` with other numbers, and `item_list.photo_quota_error` and `category_select.import_partial_quota` in both dictionaries and `PHOTO_BYTES_PER_OWNER` in `web/src/app/data/photoUsage.ts` name the new owner's share ([why](../explanation/design-decisions.md#why-quotas-are-counted-in-the-database)).

| Ceiling              | Counted                                                               | Checked when           | Refused with                                                                                                                                         |
| -------------------- | --------------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 512 MiB per owner    | the sizes the owner's `images` rows recorded, full size and thumbnail | recording a photograph | `PT507`; the app shows `photo_quota_error`, and an import stops its photographs and shows `import_partial_quota`                                     |
| 10,000 per owner     | the owner's `images` rows                                             | recording a photograph | as 512 MiB per owner                                                                                                                                 |
| 768 MiB              | every object in `item-images`                                         | recording a photograph | `PT507` with detail `project`; the app shows `photo_storage_full_error`, and an import stops its photographs and shows `import_partial_storage_full` |
| 832 MiB              | every object in `item-images`                                         | uploading              | Storage's policy refusal; the app shows `upload_error`                                                                                               |
| 576 MiB per uploader | every object under the uploader's uid prefix                          | uploading              | Storage's policy refusal; the app shows `upload_error`                                                                                               |
| 25,000 per uploader  | every object under the uploader's uid prefix, thumbnails included     | uploading              | Storage's policy refusal; the app shows `upload_error`                                                                                               |

## Photo suggestions

The `suggest` Edge Function ([Architecture](architecture.md#photo-suggestions)) reads these from its environment: on the hosted project **Edge Function secrets** in the Supabase dashboard ([how](../how-to/developer-guide.md#turn-on-photo-suggestions)), locally `supabase/functions/.env`, git-ignored, from [`.env.example`](../../supabase/functions/.env.example). They are neither GitHub secrets nor part of the web app's environment.

| Variable | Value |
| --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Required. The Cloudflare account that runs the model |
| `CLOUDFLARE_AI_TOKEN` | Required, secret. A Cloudflare API token with **Workers AI** Read and Edit and nothing else |
| `CLOUDFLARE_API_URL` | Optional, for a local stand-in for Cloudflare; empty means `https://api.cloudflare.com/client/v4` |

Without the first two the function answers 503 `not_configured`, and the app says suggestions are not available. Supabase adds `SUPABASE_URL`, which the function reads, and the project's secret keys, which it never touches.

| Limit | Value | Where |
| --- | --- | --- |
| Suggestions per account and UTC day | 150 | `take_suggestion()`, `suggestions_left()` (`0048`) |
| Suggestions for everyone per UTC day | 600 | the same two |
| Cloudflare's free allowance per UTC day | 10,000 neurons, about 1,000 photos | Cloudflare's plan |
| Photo sent | 1,000 px on the longer side; 1 MiB | `data/suggestions.ts`; `photo.ts` in the function |
| Collection name, tags sent | 200 characters; 100 tags of up to 100 characters, of these the most used ones that fit into 2 KiB as JSON | `request.ts` in the function |
| Answer | 30 s for the model, 45 s for the app; 5 tags, 3 titles | `model.ts`, `data/suggestions.ts`; `prompt.ts` |
| Reading or saving the switch, asking whether a photo may be sent | 10 s, then nothing is sent | `data/suggestionOptIn.ts` |
| Reading what is left today | 5 s, then the button goes on without it | `data/suggestionsLeft.ts` |

The first two are numbers in SQL: a new migration replaces both functions together, or the app would announce another limit than the one enforced. `SUGGESTIONS_PER_DAY` in `data/suggestionsLeft.ts` repeats them for the texts and changes with them. The model is named once, in `model.ts` ([changing it](../how-to/developer-guide.md#change-the-model)).

The account's switch is a row in `suggestion_opt_ins`, absent for off; the browser stores no copy. `sessionStorage['suggestionsSpentUntil']` is the midnight UTC, in milliseconds, until which this tab was told that everyone's suggestions are used up.

## Hosted Auth settings

The hosted project's Auth configuration lives in its dashboard, so the values sharing depends on are pinned in [`supabase/hosted-auth.json`](../../supabase/hosted-auth.json), keyed by their [Management API](https://supabase.com/docs/reference/api/v1-get-auth-service-config) field names, and compared with the dashboard by hand ([why](../explanation/design-decisions.md#why-the-hosted-auth-settings-are-pinned); [how](../how-to/developer-guide.md#check-the-hosted-auth-settings)).

| Dashboard setting                                                  | Field                                                                     | Production                                                             | Local stack (`config.toml`)                                 |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------- |
| Allow anonymous sign-ins                                           | `external_anonymous_users_enabled`                                        | off                                                                    | on, for demo mode                                           |
| Email provider                                                     | `external_email_enabled`                                                  | off                                                                    | on, for password test accounts                              |
| Confirm email                                                      | `mailer_autoconfirm` (its inverse)                                        | on (`false`)                                                           | off                                                         |
| Allow unverified email sign-ins                                    | `mailer_allow_unverified_email_sign_ins`                                  | off                                                                    | off                                                         |
| Allow manual linking                                               | `security_manual_linking_enabled`                                         | off                                                                    | off                                                         |
| Google, and its nonce check                                        | `external_google_enabled`, `external_google_skip_nonce_check`             | on, nonce checked                                                      | same                                                        |
| Every other provider: phone, Web3, other OAuth, SAML, custom OAuth | any other `external_*_enabled`, `saml_enabled`, `custom_oauth_enabled`    | off                                                                    | off                                                         |
| Third-party auth                                                   | `/config/auth/third-party-auth`                                           | none                                                                   | none                                                        |
| Customize access token hook                                        | `hook_custom_access_token_enabled`                                        | off                                                                    | off                                                         |
| Refresh token rotation, reuse interval                             | `refresh_token_rotation_enabled`, `security_refresh_token_reuse_interval` | on, 10 s                                                               | same                                                        |
| Passkeys: on, relying party name, ID, origins                      | `passkey_enabled`, `webauthn_rp_display_name`, `_id`, `_origins`          | on, `CollectionBuddy`, `nobuddy.org`, `https://collection.nobuddy.org` | on, `CollectionBuddy`, `localhost`, the dev and e2e origins |
| Site URL                                                           | `site_url`                                                                | `https://collection.nobuddy.org/`                                      | `http://localhost:3000`                                     |
| Redirect URLs                                                      | `uri_allow_list`                                                          | empty                                                                  | the two local dev origins                                   |

- **The passkey RP ID stays `nobuddy.org`.** A passkey works only for the RP ID it was saved under, so changing it strands every saved passkey; `nobuddy.org` also covers `collection.nobuddy.org`, the only allowed origin ([why](../explanation/design-decisions.md#why-fingerprint-sign-in-is-a-passkey-on-the-google-account)).
- **Redirect URLs stay empty.** Sign-in returns to the site's own URL, and GoTrue admits any redirect with the Site URL's scheme, host and port without an entry. A wildcard matching a host nobody here controls would let a sign-in hand its code to that host.
- **One setting is recorded, not checked**: Data API → exposed schemas is `public` only, as in `config.toml`'s `[api]`. Reading it through the Management API also returns the project's JWT secret.
- **Site URL follows the Pages URL.** A custom domain changes both in one PR ([Move to a custom domain](../how-to/developer-guide.md#move-to-a-custom-domain)).
- **Changing a value** is a PR to the file, reviewed like a policy change, with the dashboard changed as it merges. For a fork, `site_url` is its own Pages URL.

## GitHub Actions secrets

`SUPABASE_DB_URL`, `SUPABASE_ACCESS_TOKEN`, `SUPABASE_FUNCTIONS_TOKEN` and
`SUPABASE_PROJECT_REF` are secrets of the `production` environment, not
repository secrets: that
environment's deployment-branch policy allows only `main`, so a workflow run
on any other branch cannot read them. `migrate`, `deploy_function` and
`cleanup` reference it and also run from no ref but `main`. The
`github-pages` environment is restricted to `main` the same way. The other
secrets are repository secrets. A run Dependabot starts reads Dependabot
secrets only, so `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
and `CODECOV_TOKEN` are set there too, or every Dependabot PR fails
`build_and_test`; no `production` value ever goes there.

| Secret                          | Used by                                                                                                                     | Notes                                                                                                                                                                                                                                                                                                                          |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`      | `ci.yml`, `pages-deploy.yml`, `keep-alive.yml`, `cleanup-orphaned-photos.yml`; `k6-load-test.yml` with `target=hosted` only | Required                                                                                                                                                                                                                                                                                                                       |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `ci.yml`, `pages-deploy.yml`, `keep-alive.yml`; `k6-load-test.yml` with `target=hosted` only                                | Required. Either key format ([API keys](#api-keys)); `pages-deploy.yml`'s `build` calls `keepalive()` with it and publishes nothing if the project rejects it                                                                                                                                                                  |
| `SUPABASE_DB_URL`               | `pages-deploy.yml` (`migrate`)                                                                                              | Required. The **session pooler** string (`aws-0-<region>.pooler.supabase.com`), password percent-encoded. The direct `db.<ref>.supabase.co` host is IPv6-only and unreachable from GitHub runners; `supabase link` reports success anyway and the push fails. `migrate` also sends PostgREST's schema-cache reload through it. |
| `SUPABASE_ACCESS_TOKEN`         | `cleanup-orphaned-photos.yml`                                                                                               | Required. Scoped Management API token: runs a read-only query and fetches a fresh secret key ([Management API tokens](#management-api-tokens)).                                                                                                                                                                                |
| `SUPABASE_FUNCTIONS_TOKEN`      | `pages-deploy.yml` (`deploy_function`)                                                                                      | Optional. Scoped Management API token: deploys the `suggest` Edge Function and nothing else ([Management API tokens](#management-api-tokens)). Without it the deploy says so in a notice and goes on, and photo suggestions stay unavailable.                                                                                  |
| `SUPABASE_PROJECT_REF`          | `cleanup-orphaned-photos.yml`, `pages-deploy.yml` (`deploy_function`)                                                       | Required                                                                                                                                                                                                                                                                                                                       |
| `CODECOV_TOKEN`                 | `ci.yml` (`build_and_test`)                                                                                                 | Required: the repository's upload token from codecov.io; a refused upload fails the job (`fail_ci_if_error`)                                                                                                                                                                                                                   |
| `STRYKER_DASHBOARD_API_KEY`     | `ci.yml` (`mutation_test`, on `main` only)                                                                                  | Optional; without it Stryker writes a local HTML report only                                                                                                                                                                                                                                                                   |

None of these may appear in the repository. gitleaks
([`.gitleaks.toml`](../../.gitleaks.toml)) flags a JWT, a secret key
(`sb_secret_…`), a Management API access token (`sbp_…`) or a
password-bearing `*.supabase.co` / `*.pooler.supabase.com` connection string.
JWTs whose payload carries `"role":"anon"` are allowlisted and no rule matches
a publishable key, because both are public by design; a `service_role` key
still fails. It runs twice:

- **Commit hook**: the staged changes, before anything leaves the machine.
- **`ci.yml`'s `prek` job**: every commit the checked-out `HEAD` reaches —
  each commit of a pull request, even one whose secret a later commit
  removes, and commits made without the hook. Findings are redacted in the
  log. It runs after the push, so a secret it finds is already public:
  [rotate it](../how-to/developer-guide.md#rotate-a-credential), then drop the
  commit from the pull request's branch. The job pins the gitleaks release by
  version and SHA-256; bump both with the hook's `rev`.

Only a reviewed false positive, or a leak already rotated on `main`, goes in
[`.gitleaksignore`](../../.gitleaksignore), by fingerprint; never widen an
allowlist for it. GitHub push protection also refuses a push carrying a secret
key or a classic access token, but has no pattern for a legacy JWT or a
connection string.

### Management API tokens

Each is a **scoped** personal access token (`sbp_fc…`) reaching this one
project and nothing else, never a classic token
([why](../explanation/design-decisions.md#why-the-management-api-tokens-are-scoped-per-job)).
`migrate` holds none: it reloads the schema cache over `SUPABASE_DB_URL`.

| Secret                     | Permissions, on this project only                                 | Endpoints                                                                                         | Used by                       |
| -------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------- |
| `SUPABASE_ACCESS_TOKEN`    | **Database**: Read; **API Keys**: Read; **API Key Secrets**: Read | `POST /v1/projects/{ref}/database/query/read-only`, `GET /v1/projects/{ref}/api-keys?reveal=true` | `cleanup-orphaned-photos.yml` |
| `SUPABASE_FUNCTIONS_TOKEN` | **Edge Functions**: Read and write                                | `POST /v1/projects/{ref}/functions/deploy`                                                        | `pages-deploy.yml`            |

- **Names** are the dashboard's, from Supabase's [permission
  table](https://supabase.com/docs/guides/platform/personal-access-tokens#permission-scopes);
  the Management API spec calls them `database_read`,
  `api_gateway_keys_read` and `api_gateway_keys_secret_read`, and for the
  functions token `edge_functions_read` and `edge_functions_write`. Grant
  nothing else, and no organization or account access.
- **Database: Read, not Read-write.** The read-only endpoint runs as
  `supabase_read_only_user`, which reads every table past RLS and writes
  nothing; `0024` lets it execute `orphan_sweep_plan()`.
- **Both key permissions.** `reveal=true` returns the secret key only with
  API Keys and API Key Secrets together ([API keys](#api-keys)).
- **The functions token is as sensitive as a secret key.** Whoever may
  replace a function's code can read the keys Supabase puts in its
  environment
  ([why it is a token of its own](../explanation/design-decisions.md#why-the-management-api-tokens-are-scoped-per-job)).
- **Expiry: 90 days** for `SUPABASE_ACCESS_TOKEN`, the longest preset; a year
  for the functions token, which needs **Custom** and its last date. Rotate
  each a week before it expires: [Rotate a
  credential](../how-to/developer-guide.md#rotate-a-credential). An expired
  token fails its job with a 401; nothing retries.
- **Scoped tokens are in public alpha.** If the token form offers no
  permissions, the account has no access yet; Supabase support grants it.
  Until then a classic token works in the secret, with the shortest expiry
  you will keep rotating.
- **The creating account's role caps the token**, re-checked on every
  request: both key permissions need at least the Developer role.

### API keys

Supabase deprecates the legacy JWT `anon` and `service_role` keys by the end
of 2026 in favour of publishable (`sb_publishable_…`) and secret
(`sb_secret_…`) keys. Both kinds work side by side until the legacy ones are
deactivated, and every workflow here takes either, so the switch is a
dashboard and secret change with no code change: [Migrate to publishable and
secret keys](../how-to/developer-guide.md#migrate-to-publishable-and-secret-keys).

- **The public key keeps its name.** `NEXT_PUBLIC_SUPABASE_ANON_KEY` holds
  the publishable key once migrated: both map to the `anon` Postgres role,
  supabase-js takes either, and one secret swapping its value avoids a
  rename across every workflow and script.
- **No secret key is stored.** `cleanup-orphaned-photos.yml` fetches one
  per run through the Management API
  (`SUPABASE_ACCESS_TOKEN`): the first key of type `secret`, else the legacy
  `service_role` key while the project has no secret key. Rotating it
  therefore changes nothing in GitHub.
- **Header rule.** A new-format key is not a JWT: it goes on the `apikey`
  header alone. A legacy key also rides as `Authorization: Bearer`. The
  workflows' `curl` calls branch on the `sb_` prefix; supabase-js handles
  both on its own.
- **Local stack.** `supabase status` prints both kinds. `web/.env.example`
  holds the legacy anon key; `npm run e2e:local`, `demo`, `lighthouse` and
  `load`, and CI's `zap_baseline`, pass the publishable key (`e2e:local` and
  `lighthouse` the secret key too, to create their password users), so CI
  covers the new format while production may still run the old one.
  The local stack accepts an unknown `apikey` as `anon`; only the hosted
  project rejects a wrong key.

Rotating any credential in this section: [Rotate a
credential](../how-to/developer-guide.md#rotate-a-credential).

## Coverage and mutation thresholds

| Gate                       | Where                                                    | Value                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit coverage, global      | `web/vitest.config.mts` `GLOBAL_COVERAGE_THRESHOLDS`     | 99% statements, branches, functions, lines                                                                                                                                                                                                                                                                                                                                                                                         |
| Unit coverage, per file    | same file, `PER_FILE_FLOOR`, over `mutation-targets.mjs` | 100%                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Unit coverage, what counts | same file, `coverage.exclude`                            | Product code only: `*.test.*` (Vitest's own rule) and `*.test-support.*`, the fixtures and fakes a family of test files shares, are test code. Also left out: type-only and generated files (`types.ts`, `database.types.ts`, `*.d.ts`, the dictionaries), and the routing and auth glue and Leaflet wrapper that Playwright verifies (`layout.tsx`, `page.tsx`, `login/page.tsx` and its three hooks, `components/Map/index.tsx`) |
| Mutation score             | `web/stryker.config.mjs` `BREAK_THRESHOLD`               | 99 — one below the measured 100, so a single new equivalent mutant cannot block unrelated work                                                                                                                                                                                                                                                                                                                                     |
| E2E JS/CSS coverage        | `web/e2e/coverage.ts` `COVERAGE_THRESHOLDS`              | One floor, on `npm run e2e:local` only (every Chromium project, source-mapped); a subset run, or one that collected nothing, fails it; `npm run e2e` and the smoke test collect nothing                                                                                                                                                                                                                                            |
| Lighthouse                 | `web/lighthouserc.signed-out.json`, `.signed-in.json`    | Performance, best-practices and SEO scores plus LCP, TBT, CLS, set from a measured baseline with margin; accessibility at exactly 1.0                                                                                                                                                                                                                                                                                              |

Every floor is raised by hand when a real run reports a higher number, and never lowered to make a change fit. The global unit floor sits one point under the measured 100% because CI's pinned Node measures about 0.1 pp lower than a local run. `autoUpdate` is off in Vitest: it wrote the local measurement back into the config after every run, so a green local run produced a red PR.

Stryker runs incrementally (`incremental: true`, reusing `web/reports/stryker-incremental.json`); CI caches that file keyed on `package-lock.json` and the Stryker and Vitest config, and `main` passes `--force` for a full run. CI runs it as four `mutation_shard` jobs whose reports `mutation_test` merges, saves as the next cache and, on `main`, publishes to the dashboard. k6's p95 thresholds (`web/load/lib/options.js`) are calibrated from two `normal` runs per script with a 3× margin ([Load testing](../how-to/load-testing.md#read-the-results)).

Stryker runs Vitest through `web/vitest.mutation.config.mts`, which changes two things. It sets `test.reporters`: Vitest adds a `github-actions` annotation reporter under `GITHUB_ACTIONS`, and a killed mutant is an expected test failure that would otherwise become a workflow annotation. And its `stryker-test-name-separator` plugin lets each space in Stryker's test-name filter also match `' > '`: Stryker's Vitest runner (up to 10.0.0) filters a mutant's tests by their suite path joined with spaces, Vitest 5 matches the path joined with `' > '`, and without the plugin every test inside a `describe` is skipped, so nearly every mutant survives. Drop the plugin once the runner builds `' > '`-joined names itself.

## CI job summaries

Each job writes its report to its own Actions summary (`$GITHUB_STEP_SUMMARY`); nothing posts a PR comment, and Codecov's comment is off in [`codecov.yml`](../../codecov.yml).

| Job                                      | Summary                                                                                                                                                                                                                                 | Source                                                                                                                                                                   |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `build_and_test`                         | Coverage against the thresholds above                                                                                                                                                                                                   | `davelosert/vitest-coverage-report-action` over the `json-summary` reporter                                                                                              |
| `build_and_test`                         | Signed-out e2e results                                                                                                                                                                                                                  | `daun/playwright-report-summary` over the `json` reporter                                                                                                                |
| `build_and_test`                         | `depcruise` and `knip` output                                                                                                                                                                                                           | The step's text, `tee`'d into the summary; Knip prints nothing when clean, so the summary says so                                                                        |
| `e2e_local_stack`                        | pgTAP results; signed-in e2e results                                                                                                                                                                                                    | `pg_prove` output; the same Playwright action                                                                                                                            |
| `mutation_test`                          | Mutation score, overall and per file                                                                                                                                                                                                    | `web/scripts/mutation-summary.mjs` over Stryker's `json` reporter                                                                                                        |
| `opengrep`                               | Finding count, total and by rule; every partially analyzed file                                                                                                                                                                         | `jq` over the uploaded SARIF; `jq` over the same scan's `--json-output` `errors[]`                                                                                       |
| `lighthouse`                             | Scores, LCP, CLS against each page's thresholds                                                                                                                                                                                         | `web/scripts/lighthouse-summary.mjs` over each target's `manifest.json`                                                                                                  |
| `build_and_test`, `e2e_local_stack`      | Non-blocking accessibility findings                                                                                                                                                                                                     | `web/e2e/axe.ts` `reportNonBlockingFindings`, from inside the test, CI only                                                                                              |
| `zap_baseline`                           | Every alert with its verdict, per pass; an alert `.zap/rules.tsv` ignores shows its reason                                                                                                                                              | `web/scripts/zap-summary.mjs` over `report_json.json` from `zaproxy/action-baseline`                                                                                     |
| `load_test` (`k6-load-test.yml`, manual) | Per scenario: requests, rate, failures, p50/p95/p99; every threshold. On the local stack, also Postgres's view: top statements by time and by calls, scans per table, use per index. Charts over time are in the artifact's HTML report | `handleSummary` in `web/load/lib/summary.js`; `web/scripts/load-db-report.mjs` over `pg_stat_statements` and the table and index statistics; k6's `web-dashboard` output |

## End-to-end tests

[`web/playwright.config.ts`](../../web/playwright.config.ts), specs in `web/e2e/`. Projects: `chromium` (Desktop Chrome), `mobile` (Pixel 7), `firefox`; with a local stack also `setup` and `signed-in`.

| Variable                   | Effect                                                                                                                                                                                                                                             |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| _(unset)_                  | Serves `web/out` under the base path and tests it                                                                                                                                                                                                  |
| `E2E_BASE_URL`             | Tests that origin instead; starts no server; `retries: 2`                                                                                                                                                                                          |
| `E2E_PORT`                 | Local server port, default `4173`                                                                                                                                                                                                                  |
| `E2E_SUPABASE_URL`         | Enables the `setup` and `signed-in` projects                                                                                                                                                                                                       |
| `E2E_SUPABASE_ANON_KEY`    | Signs the test user in                                                                                                                                                                                                                             |
| `E2E_SUPABASE_SERVICE_KEY` | Creates the test users and, in the account-deletion specs, lists and removes Storage objects and deletes an Auth user; never seeds rows — the `service_role` role it maps to holds no `SELECT`, `INSERT`, `UPDATE` or `DELETE` on the app's tables |
| `E2E_COVERAGE_SOURCEMAPS`  | `true` makes `next build` emit source maps so the coverage report maps to `src/app/**`                                                                                                                                                             |

`npm run e2e:local` sets the three `E2E_SUPABASE_*` values from `supabase status` (the publishable and secret keys) and builds the bundle against the local stack; nothing reads them from a deployed project's secrets, because the suite seeds whatever database it is pointed at. Retries are `0` locally: a page that fails one run in ten fails for a tenth of visitors.

## i18n

German (`de`, default) and English (`en`): [`web/src/app/i18n/de.json`](../../web/src/app/i18n/de.json), `en.json`, keys grouped by area (`brand`, `page`, `header`, `account`, `category_select`, `item_create`, `item_list`, `google_sign_in_button`, `login_page`, `help`, `common`, `app_error`, `background_removal`, `lookup`, `suggestions`, `sharpness`, `passkeys`, `impressum`, `privacy`). The language is a stored choice (`lang` in `localStorage`), else the browser's, else German; `pickLanguage()` in `I18nProvider.tsx` and `LANG_INIT_SCRIPT` in `layout.tsx` decide alike, so `<html lang>` is right before first paint. Dates and numbers are formatted in `useI18n().locale`: the app language, in the browser's regional form of it when the browser speaks it (`en-GB` writes 31/12/2099), else the bare language. A `{name}` placeholder is filled through `t(key, { name })`, never `String.replace`, so user text such as `US$$` lands verbatim. `tCount(key, { count, …values })` picks `key_one` when the locale's plural rule says one, else `key`, and fills every placeholder as `t()` does. A number filled in, a count through `tCount()` included, is written in that locale's digit grouping (1.000 Einträge, 1,000 entries). `web/src/app/i18n/parity.test.ts` scans every `t('…')` call site and fails on a key missing from either file or on the two files declaring different key sets.
