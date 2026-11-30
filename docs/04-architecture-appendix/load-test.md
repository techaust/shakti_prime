# Load test: 10,000 leads a day and 100 concurrent users

> **Summary.** The load test of NFR-02 against NFR-01's targets (PRD §5, BLUEPRINT §6.4 and §17), built in slice LT1 ([phase7 §4](../03-roadmap-appendix/phase7.md#4-slices-in-detail)) with question 1 as decided: k6, started by hand in a workflow against staging, with staging's database compute raised for the hours it runs, on the owner's yes before each run.
> - **Built:** five scenarios (ingestion, callers working queues, quote and order creation, an import, ⌘K search) in `tools/load/`, a seed that reaches the volume through the domain commands and the import path (`tools/load/seed/`), and the workflow `.github/workflows/load-test.yml`.
> - **Where each runs:** ingestion on a developer machine only (a `next start` with Cloudflare's test keys), the other four on staging, as the owner decided on 30-11-2026 ([§5](#5-limits)).
> - **Still to run:** the first k6 run, the lead's, on a developer machine at integration ([§6](#6-a-run-on-this-machine)); the staging run, the owner's, with its results in [§7](#7-results).

**Contents:** [1. What it measures](#1-what-it-measures) · [2. Where a run may go](#2-where-a-run-may-go) · [3. The data](#3-the-data) · [4. The staging run](#4-the-staging-run) · [5. Limits](#5-limits) · [6. A run on this machine](#6-a-run-on-this-machine) · [7. Results](#7-results)

## 1. What it measures
Each scenario is a k6 scenario of `tools/load/run.js`, chosen with `LOAD_SCENARIO` (one, several separated by commas, or `all`) and run for `LOAD_DURATION` minutes.

| Scenario | Who | What each virtual user does | Measured against |
|---|---|---|---|
| `ingestion` (on a developer machine only) | The load website keys of the four companies | `POST /api/v1/ingest/leads` with the key and a Turnstile answer, at 10,000 leads a day over business hours (8 AM to 10 PM, about 12 a minute) with two bursts of `LOAD_BURST` (10) times that rate, each key below its 60 a minute | Ingestion → assignment < 10 s: the route makes the lead and gives it to a caller in the same request (`crm.lead.ingest`), so its answer time is that time, read at the longest |
| `callers` | Up to 100 load callers (`LOAD_CALLERS`), one per virtual user, brought in over the first tenth of the run | On the Cold Caller workspace: the queue, the lead, the call logged as unanswered (the lead returns on the retry rule), the workspace search every third call and the page every tenth, with a pause of about `LOAD_THINK_SECONDS` (5) | p95 interaction < 300 ms, for the run, the scenario and each action |
| `sales` | The load converters (`LOAD_CONVERTERS`) | A quote on one of their sized leads from the quote builder (preview, then save), and a draft order for their dealer from the order builder (preview, then save) | p95 interaction < 300 ms |
| `import` | The load importer, a General Manager | A made-up list of `LOAD_IMPORT_ROWS` (50,000) rows through Imports as the screens send it: the upload, the checks, start, map, preview, commit, and the job read until every batch is committed, `LOAD_IMPORTS` (1) times | 50k-row import < 5 min, from the first call to the last batch |
| `search` | Up to 100 load callers (`LOAD_SEARCHERS`) | ⌘K search (`searchPalette`) every `LOAD_SEARCH_SECONDS` (2) or so: a made-up name, surname, village or four digits | p95 interaction < 300 ms |

- **Thresholds** are k6 metrics named after their requirement (`tools/load/lib/nfr.js`): `nfr01_p95_interaction_under_300ms` (`p(95)<300`), `nfr01_ingestion_to_assignment_under_10s` (`max<10000`) and `nfr01_import_50k_rows_under_5min` (`max<300000`), and `checks` at `rate>0.99`, each answer checked as the screen would take it. A missed threshold fails the run. An import that fails, is refused or waits past 10 minutes records a failed check and a sample over its limit, so its threshold fails too.
- **What each figure measures, and where the runner is.** k6 times every call at its client. Before the scenarios start, `setup()` measures the network's share: the median of 20 round trips from the runner to the site's health route, which touches no database and no session (the trip there and back and the platform's own handling). Each interaction is recorded twice: its client time, as k6 measured it, in `load_interaction_client_ms` (reported, never held to a limit), and its client time less that baseline in `nfr01_p95_interaction_under_300ms`, which is held to NFR-01's 300 ms at the 95th percentile as the app's share of the interaction. The record names the runner (`LOAD_RUNNER`) and the baseline beside the table. The workflow runs on a GitHub-hosted runner, whose region GitHub chooses (usually the United States), while staging runs in Mumbai: its baseline is a long trip, and the figures net of it are what NFR-01 is read against; a person in India sees about the client time less the difference between the runner's trip and theirs. Ingestion → assignment and the import are client times, measured on this machine (ingestion) or where they are long enough for the trip not to matter (the import).
- **How the screens are driven:** a server action is called as the browser calls it, a `POST` to its page with the `Next-Action` header; its id is read from the page's own scripts when the run starts (`tools/load/lib/next-action.js`), so a page that stops calling an action fails the run at its start, not part-way.
- **The record** of a run is written by `handleSummary` to `tools/load/results/` (`LOAD_RESULTS_DIR`): k6's summary as JSON and a Markdown table, one row per requirement, scenario and action, with the value, the samples and whether it was met.
- **Not measured here:** WhatsApp's first response (NFR-01), which needs Meta's sandbox, and the JavaScript budget per route, which CI checks (`pnpm --filter web js-budget`).

## 2. Where a run may go
- `tools/load/lib/target.js` reads `LOAD_BASE_URL` as the scripts load and refuses everything but the staging site, `https://shakti-prime-staging.vercel.app`, and a `next start` on this machine (`http://localhost`, `127.0.0.1` or `[::1]` with a port). An address with production's domain anywhere in it is refused first. There is no flag that skips the check; `node --test tools/load/lib/*.test.mjs` holds it to these cases.
- k6 refuses production's domain by name (`blockHostnames`), follows no redirect, and the run checks the site's health route before its first scenario.
- The only address a run calls besides its target is the signed upload address the site gives the import, which must be the target itself or, for staging, staging's own files bucket (`shakti-prime-staging-files` in Mumbai) and no other S3 address.
- The accounts file names the site its sessions were made for, and a run against another site stops at once.
- The workflow names the staging site itself, takes no address as input, runs from `main` only, waits in the environment `load-test-staging` for the owner's approval, and holds no production secret.

## 3. The data
`tools/load/seed/load-data.ts` writes everything through the domain commands, as the first Executive, a load account or the platform, never with a raw insert. It refuses production as the demo data loader does (`apps/web/scripts/demo-data-target.ts`: a database on this machine, or the staging project named with `--staging-ref`), and its `BETTER_AUTH_URL` must be the matching site; for staging, the project must be staging's own, `azydxxvlboivablvvojp`, and `FILES_BUCKET` staging's bucket, `shakti-prime-staging-files`. It needs an active Executive with the authenticator app set up, and `LOAD_TEST_PASSWORD` (16 characters or more), the load accounts' password, which it sets and signs in with and never writes down. From the repository root:

```
pnpm --filter web exec tsx ../../tools/load/seed/load-data.ts prepare  [--callers 100] [--converters 8] [--sized-leads 20] [--email-domain example.com]
pnpm --filter web exec tsx ../../tools/load/seed/load-data.ts volume   [--leads 100000] [--import-rows 150000] [--drain-minutes 120]
pnpm --filter web exec tsx ../../tools/load/seed/load-data.ts accounts
```

- **`prepare`**, run again, changes only what is missing:
  - the load accounts, invited through `admin.user.invite` as `load.caller-001@…`, `load.converter-001@…` and `load.importer@…`, spread over the companies in turn, each given the password through the set-password flow (the mail is caught, never sent);
  - each caller's profile (`crm.caller_profile.set`: no cap on open leads, every language and line of business) and presence (`crm.caller_profile.set_presence`, in the caller's own session);
  - the importer's authenticator app, its secret kept in the seed's state;
  - on a developer machine only, where the ingestion scenario runs, a website key per company (`crm.ingest_key.create`, labelled `Load test website (load test)`);
  - two items of the load test (`LOAD-PUMP-5HP`, `LOAD-CABLE-4`, each marked `(load test)`) with a GST rate and prices on the shared Retail and Dealer lists, values of the load test and never a client figure;
  - for each converter, sized leads with the Retail tier (`crm.lead.create`, `crm.sizing.record`, `crm.account.tier.set`) and one dealer with the Dealer tier, made by the Executive (a new dealer needs `sales.credit.write`) and given to the converter.
- **`volume`** adds, on top of what is there:
  - website enquiries through `crm.lead.ingest`, the command behind the ingest route, spread over the load callers' companies (naming the company's load key on a developer machine, with none on staging); its own round-robin gives each lead to a present caller, so the queues fill as a day's work would;
  - lead lists through the import path as the importer: the upload recorded and stored, its checks (run on this machine as the dev server runs them, waited for on staging), then `imports.job.create`, map, preview, commit and the batches (`imports.job.commit_batch`, one transaction each, as the import worker runs them), in lists of at most 50,000 rows.
  - **No publisher runs in the seed.** No command it runs carries the outbox nudge (`tools/load/seed/options.ts`, held to it by `options.test.mjs`), so every event it writes waits in the outbox for the environment's own publisher: on staging, the minute schedule and QStash; none of staging's other events is ever claimed by the seeding machine, and the seeding machine needs no QStash settings.
  - **Triage is off while the volume is written.** Every enquiry sends `crm.lead.created` through the queue, which would start a Triage run against the company's daily spend cap. Before it writes, `volume` switches Triage off in the load companies where it is on, with the agents' own kill switch (`agents.killswitch.set`, as Admin › Agents does), and records which in its state; afterwards it switches them on again: at once on a developer machine, and on staging only once staging's queue has delivered every waiting `crm.lead.created` (it reads the outbox's backlog every 30 seconds for up to `--drain-minutes`). If the backlog is still there, Triage stays off, the state keeps the record, and `volume --leads 0 --import-rows 0` later finishes the job. A company whose Triage was already off is left as it was.
  - **The events of a full run:** one `crm.lead.created` per lead, about 250,000 for the default volume, and nothing else per lead. Only the enquiries' 100,000 go through staging's queue (QStash and the event route), each starting a Triage run unless Triage is off; the imports' 150,000 are written as already delivered (the catalogue's `undeliveredWhen: 'imported'`), so no worker sees them. Seen here on 30-11-2026: 800 enquiries and 2,500 imported rows wrote 3,308 `crm.lead.created`, of which the 808 of the enquiries and the converters' leads waited for a publisher and the 2,500 imported ones were written delivered. QStash's plan must take about 100,000 messages in the afternoon the volume runs.
- **The volume of the staging copy**, by default 100 callers holding 1,000 enquiries each and 150,000 imported leads: 250,000 leads, about the hot-read spike's 240,000 ([hot-reads.md](hot-reads.md)) and four months of the expected 750,000 a year (BLUEPRINT §6.4). On this machine on 30-11-2026 the commands took 125 enquiries a second across the four companies and committed a 5,000-row list in 50 seconds (§6).
- **`accounts`** signs every load account in afresh (a code from the importer's app included) and writes `tools/load/.out/k6-input-<local|staging>.json`: the site, each account's session cookie and company, the converters' leads and dealer, the load items and, on a developer machine, the website keys. A session lasts 12 hours from its last use, so the file is made just before a run.
- **What stays on the machine:** `tools/load/.out/` (ignored by git) holds the seed's state (the first Executive it acted as, which names the database, so a state from another database is refused; the accounts, the importer's authenticator secret, the keys, how far the volume has got, the companies whose Triage it switched off) and the accounts file. Both open the load accounts, so neither leaves the machine except the accounts file, as the workflow's secret.

## 4. The staging run
The owner's, on the owner's yes for each run, from a machine with staging's settings in `.env` (staging's database addresses and role passwords, its `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=https://shakti-prime-staging.vercel.app`, `BOS_ENVIRONMENT=staging`, and the files bucket's settings for the import, `FILES_BUCKET=shakti-prime-staging-files` with its key and AWS credentials; the seed refuses another project than `azydxxvlboivablvvojp` and another bucket).

Once, before the first run: create the GitHub environment `load-test-staging` (Settings › Environments › New environment), with the owner as its required reviewer and `main` as its only deployment branch, and the secret `LOAD_TEST_ACCOUNTS` inside it, left empty until step 4.

1. Raise staging's database compute to production's size in the Supabase dashboard (a cost for the hours it runs).
2. Before the volume: check that staging's QStash plan takes about 100,000 messages (§3), and make absent every Cold Calling Tele-Caller of the load companies who is not a load account: the ingest command gives each new lead to the present caller with the fewest open leads, so a person left present would receive load leads first.
3. Make the data: `prepare` and `volume` with `--staging-ref azydxxvlboivablvvojp`, once; `volume` again only to add more. `volume` switches Triage off for its writes and on again once the queue has delivered them (§3).
4. Just before the run, `accounts` with the same `--staging-ref`, and put the whole of `tools/load/.out/k6-input-staging.json` into the secret `LOAD_TEST_ACCOUNTS` of the environment `load-test-staging`.
5. Start **Load test** from `main` (GitHub › Actions › Load test › Run workflow) with the scenario and the minutes; `all` runs the four staging scenarios together, as a busy day. The workflow does not offer `ingestion`, and refuses it if it is asked for, with the reason.
   The run waits for the owner's approval in the environment before it starts.
6. Read the job summary; the artifact `load-test-<scenario>-<run id>` holds the JSON. Add the run's rows to [§7](#7-results), with the runner and the baseline the record names.
7. After the run, clear the secret: replace the value of `LOAD_TEST_ACCOUNTS` with an empty one, since it holds live sessions of the load accounts for up to 12 idle hours; make the load callers absent again if the staging team is to use the queues.
8. Lower staging's compute again.

The workflow's one secret, the owner's to add and clear: `LOAD_TEST_ACCOUNTS`, in the environment `load-test-staging` (steps 4 and 7).

## 5. Limits
- **Ingestion runs on a developer machine only** (the owner's decision of 30-11-2026, LT1's question 1). The ingest route checks every enquiry's Turnstile answer with Cloudflare, and the scripts send Cloudflare's published dummy answer, which only Cloudflare's test secret accepts: a `next start` on a developer machine holds that secret, while the staging site holds a real one and refuses to start with the test keys (`productionConfigProblems`), which stays as it is. So `tools/load/run.js` refuses `ingestion` against staging with that reason, `all` on staging is the other four, the workflow neither offers nor runs it, and the seed makes website keys only on a developer machine. Ingestion → assignment is therefore measured on the local stack, not the hosted one; on staging the queues still fill through the ingest command (§3).
- **Sign-in is not load tested.** The sessions are made by the seed, through the same Better Auth calls as the website without the bot check, since a run cannot answer Turnstile and the website caps sign-ins at 100 per address in 15 minutes.
- **Each website key takes 60 enquiries a minute;** the scenario refuses a burst above what the four keys take.
- **The checks of an upload** on staging wait for GuardDuty's scan of the object before the import can start, which is part of the import's measured time.
- **The calls** are logged with an unanswered outcome only, so no lead leaves the queues for good and no message is sent.
- **Vercel's firewall** may challenge a single runner's address at the burst rates; a run that sees `403` answers from Vercel's edge needs the runner's address allowed for its hours.

## 6. A run on this machine
On a `pnpm build` served by `next start` with `BOS_ENVIRONMENT=local` (the journeys' settings, `BETTER_AUTH_URL` the server's own address), with the local Docker Postgres:

1. An Executive with the authenticator app set up (`pnpm --filter web invite-executive -- --email <you> --name <name>`, then the set-password link and Profile).
2. `prepare`, `volume` and `accounts` as in §3, with small numbers for a short run (`--callers 8 --converters 2 --sized-leads 3`, `--leads 2000 --import-rows 5000`). A `tools/load/.out/` left from an earlier database is refused: move it aside first.
3. `mkdir -p tools/load/results && k6 run -e LOAD_BASE_URL=http://localhost:3000 -e LOAD_ACCOUNTS_FILE=$PWD/tools/load/.out/k6-input-local.json -e LOAD_SCENARIO=callers -e LOAD_DURATION=2 tools/load/run.js`, with the server's port.

The ingestion scenario needs the server to reach Cloudflare's verification address, as the journeys' server does. On 30-11-2026 the seed was run this way against an empty slot database (§3's figures), and each scenario's calls were walked once with Node against a `pnpm build` served by `next start`, with the scripts' own modules finding and reading the actions: every call was answered as the scenario expects (the 5,000-row import committed in 8.7 seconds from the upload). k6 itself was not run there, since the seat that built the slice has neither k6 nor Docker; the first k6 run, one short scenario on a developer machine, is the lead's at integration.

## 7. Results
One row per requirement and scope of each run, from its job summary, with the run's date, commit, staging compute size, and the runner and network baseline the record names (§1).

| Date | Commit | Compute | Runner and baseline | Scenarios and minutes | Requirement | Scope | Measured | Samples | Result |
|---|---|---|---|---|---|---|---|---|---|
