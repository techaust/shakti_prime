# LT1 Load test harness and the staging run (Phase 7)

| | |
|---|---|
| Branch | `feat/lt1-load-test` on GitHub, from `main` `4534c16e` (last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | briefed 30-11-2026 06:45 UTC; builder on Opus 5.5 at high effort (the seat's own account), started 30-11-2026 06:35 UTC by the VM's clock; early check 07:50 UTC, Opus 5.5 at high; done 08:27 UTC, Opus 5.5 at high; fix round 11:05 UTC (slot 2), Opus 5.5 at high; last fix round (slot 2), Opus 5.5 at high; integration 30-11-2026 12:55 to 14:10 UTC (the lead's VM, an integration agent), Opus 5.5 at high |
| State | integrated |
| Next step | the lead: the pull request (the owner's checks-ok for the workflow) |

## Brief
Build [phase7 §4 LT1](../../03-roadmap-appendix/phase7.md#4-slices-in-detail)'s harness with question 1 as decided (k6, a workflow started by hand against staging). The staging run itself is the owner's: it needs the owner's yes and staging's compute raised for its hours. Points settled here:

1. **Scenarios** in `tools/load/` as k6 scripts:
   - ingestion: 10,000 leads a day with bursts, through the website lead route with its signature;
   - callers working queues: 100 users;
   - quote and order creation;
   - an import;
   - ⌘K search.
   Thresholds come from NFR-01 as k6 checks, each named after its requirement.
2. **Safety:** the scripts refuse any base URL other than the staging site or a local `next start` (a check at start, not a flag), and use their own test accounts. No production run, ever.
3. **Volume:** a seeding script reaches the target volume through the domain commands and the import path, never raw inserts. Run it locally against your slot database to prove it. Its staging run is the owner's, with the load run.
4. **The workflow:** `.github/workflows/load-test.yml`, `workflow_dispatch` only, inputs for the scenario and the duration, the staging environment's URL and test-account secrets (the owner's to add; list their names), and k6 from its official action or image pinned by commit SHA. Results go to the job summary and an artifact. It is a checks change.
5. **Local proof:** the lead runs one short scenario locally at integration, since a seat cannot run Docker or install k6. Validate the scripts with `node --check` and the repository's typecheck where it applies. Write `docs/04-architecture-appendix/load-test.md` with how to run each scenario, and leave its staging results table empty for the owner's run.

**Early check (Tier B):** once the scenarios, the URL guard and the seeding script (proven locally) are committed, push `report: lt1-load-test early check` and stop.

Files owned: `tools/load/`, the load-test workflow, the load-test appendix page.

Do not touch: application code. A regression the scenarios find becomes a follow-up in the report.

Review checklist: no run can reach production; the volume goes through commands; the thresholds are NFR-01's; the secrets are named, never written.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 7 design](../../03-roadmap-appendix/phase7.md) (§1 to §6, and your slice's lines in §4) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the seven-day push (seats protocol v2, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: <slug> <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: <slug> blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0291 on 30-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (from 30-11-2026):** Phase 6's AU1 and Phase 7's DP1, HP1, LT1 and SR1, each on its own seat; the integration queue of Phases 3 to 5 merges meanwhile (J3, H3, FN3, J6, FN4, F4, D2, TC3, J9, TC4), so `main` moves under you: touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 30-11-2026, seat (cloud VM shared with two agents): early check
**Built** (the brief's points 1 to 5; the workflow and the appendix page are drafted too, for the next lane to finish):
- `tools/load/run.js`: the k6 entry. `LOAD_SCENARIO` picks `ingestion`, `callers`, `sales`, `import`, `search`, several, or `all`; `LOAD_DURATION` in minutes; `handleSummary` writes the record (JSON and Markdown) to `tools/load/results/`.
- `tools/load/scenarios/`: `ingestion.js` (the website route with each company's key and a Turnstile answer, 10,000 a day over business hours with two bursts of 10 times that, kept under each key's 60 a minute), `callers.js` (up to 100 load callers on `/calling`: queue, lead, call logged as unanswered, search, page), `sales.js` (quote preview and save, dealer order preview and save), `import.js` (50,000 rows through the upload, checks, start, map, preview, commit and the worker), `search.js` (⌘K, `searchPalette`).
- `tools/load/lib/`: `target.js` (the address check: the staging site or a loopback `next start` with a port, production refused by name first, no flag; `blockHostnames` for production's domain), `next-action.js` (server action ids read from the page's scripts and the scripts they load later; the flight answer decoded), `k6.js` (the check at load time, the health check in `setup()`, sessions, action calls with no redirect followed and a cookie jar per call), `nfr.js` (NFR-01's thresholds as metrics named after each requirement), `summary.js`, `made-up.js` (invented syllables, numbers in a block of their own).
- `tools/load/seed/`: `load-data.ts prepare | volume | accounts`, all writes through domain commands (and the auth module's set-password and sign-in calls), the target refused as the demo loader refuses it (`demoTarget`, reused) plus `BETTER_AUTH_URL` through `checkTarget`; `tools/load/tsconfig.json`; `tools/load/.gitignore` (`.out/`, `results/`).
- `.github/workflows/load-test.yml` and `docs/04-architecture-appendix/load-test.md` (drafts; see "Still to do").

**Tests:** `node --test tools/load/lib/*.test.mjs`, 18 tests in three files (`target.test.mjs` 6: the address check; `next-action.test.mjs` 8: script and action discovery, flight decoding, argument encoding; `summary.test.mjs` 4: the thresholds are NFR-01's and the record's rows).

**The seed, proven on the slot database (Postgres 54333, empty, migrated and seeded by me):** with a local Executive made by `invite-executive` and set up through the auth API by a scratch script (deleted, never committed), `prepare --callers 8 --converters 2 --sized-leads 3` made 11 accounts, 4 keys, the load items with their rates, prices and pump curve, and the converters' sized leads and dealers; a second `prepare` changed only the callers' profiles and presence (upserts). `volume --leads 2000 --import-rows 5000`: 2,000 enquiries in 16.0 s (124.6 a second, 250 to each of the 8 callers), 5,000 rows imported in 50.0 s. `accounts` signed all 11 in, the importer with its authenticator code.

**The scenarios' calls, walked once with Node** (k6 cannot be installed here) against `pnpm build` served by `next start` on 3033 with `BOS_ENVIRONMENT=local`, using the scripts' own `next-action.js` and the accounts file: every action was found on its page and answered `ok` (listCallQueue 73 ms, loadCallLead 75, logCall 99, searchCallLeads 94, searchPalette 85 to 240, previewQuote 64, createQuote 855 then 312, previewOrder 37, createOrder 89; the 5,000-row import from the upload to committed in 8.7 s), and the ingest route answered `200 created` with Cloudflare's dummy answer, the server reaching Cloudflare's test check as the journeys' server does.

**Checks** (all through `heavy.sh`): `pnpm typecheck` "Tasks: 12 successful, 12 total"; `tsc -p tools/load --noEmit` exit 0; `pnpm exec eslint tools/load --max-warnings 0` exit 0; `node --test` "tests 18, pass 18, fail 0"; `pnpm format:check` "All matched files use Prettier code style!"; `pnpm --filter web build` passed; `pnpm --filter web js-budget` "Every page is within its budget (87 pages)"; `node --check` on every k6 file. Not applicable: the security suite, `db:docs`, `machines:docs`, `copy-lint` (no schema, command, query or copy touched). No `EXPLAIN`: the slice adds no list or search.

**Questions for the owner (not blocking the harness):**
1. **Ingestion on staging.** The ingest route verifies every Turnstile answer with Cloudflare; staging holds a real secret and refuses to start with Cloudflare's test keys (`productionConfigProblems`), so the ingestion scenario on staging is answered `turnstile_failed`. Options: (a) Cloudflare's test keys on staging for the hours of a run, which needs a change to the start check (an app change, so a follow-up slice, Tier A); (b) ingestion measured locally only, the other four on staging. The workflow already passes an optional `LOAD_TEST_TURNSTILE_TOKEN_STAGING`.

**Decisions the brief did not settle (Assumptions):**
- **Sessions, not passwords, reach k6.** Sign-in needs a Turnstile answer (and the website caps sign-ins at 100 per address in 15 minutes), so the seed signs each load account in through the same Better Auth calls the e2e seed and the demo loader use (no request headers, so no bot check) and hands k6 the session cookies in one file. The workflow's secret is that file (`LOAD_TEST_ACCOUNTS_STAGING`, remade before each run, 12 hours of idleness); the password (`LOAD_TEST_PASSWORD`) never leaves the machine that seeds. The importer (a General Manager) has an authenticator app set up by the seed, its secret kept only in `tools/load/.out/`.
- **Server actions are called as the browser calls them** (`Next-Action` header, ids read from the page's scripts at the start of the run), since the screens have no `/api/v1` routes; a renamed or moved action fails the run at its start.
- **Volume default:** 100 callers × 1,000 enquiries (`crm.lead.ingest`, the website route's command, which assigns by its own round-robin) plus 150,000 imported rows = 250,000 leads, near the hot-read spike's 240,000. The owner can change both numbers.
- **Test values:** the load items' GST rates (12 %, 18 %), prices and pump curve are values of the load test, marked `(load test)` / `Load test rate (load test), not a client figure`, as the journeys' and the demo loader's are. They sit on the shared Retail and Dealer lists, as the demo loader's do.
- **Dealers** are made by the Executive (a new dealer needs `sales.credit.write`) and given to the converter (`crm.opportunity.assign`).
- **Staging secrets** follow `migrate.yml`'s convention (repository secrets with `_STAGING`); the workflow names the staging site itself, takes no address, and runs from `main` only.
- **Pinned:** `grafana/setup-k6-action@c47136d33d365efbeb9ae7266908b5dcf98cdece` (v1.3.0, read with `git ls-remote`), k6 1.8.3.
- **`eslint-disable no-restricted-syntax`** at the top of each k6 file, with the reason written: k6 and Node load ES modules by file name, so the imports carry `.js`; Turbopack never builds `tools/load` (as `apps/field/metro.config.js` does for its own reason).
- **The seed imports the packages by relative path** (`../../../packages/domain/src/index`), since `tools/load` is no workspace (a `package.json` would change the lockfile); run with `pnpm --filter web exec tsx ../../tools/load/seed/load-data.ts`.

**Still to do (next lane):** finish and review the workflow and the appendix page (both committed as drafts); the appendix index row in `docs/04-architecture-appendix/readme.md` and NFR-02's traceability row in `docs/02-prd.md` §8 are shared documents outside the brief's files, left to the lead.

**Follow-ups for the lead:** createQuote answered in 855 ms and then 312 ms in the single-user walk (one call each, not a p95), above NFR-01's 300 ms; the callers' and sales scenarios at load will say whether it holds. Each `prepare` writes the callers' profile and presence again (two audit rows a caller); harmless, could be skipped when unchanged.

### 30-11-2026, seat (cloud VM shared with two agents): done
**The lead's answer to question 1, (b), applied:** ingestion is measured on a developer machine only (a loopback `next start` with Cloudflare's test keys); the other four scenarios run on staging; the start check is unchanged.
- `tools/load/run.js` refuses `ingestion` against staging with the reason ("runs on this machine only: staging checks every enquiry with a real Turnstile secret, which a load run cannot answer"), and `all` on staging is the other four.
- `.github/workflows/load-test.yml`: `ingestion` is no longer offered; the first step refuses it with the same plain sentence if it is asked for (an API dispatch), beside the from-`main` check. The optional Turnstile secret is gone: the one secret is `LOAD_TEST_ACCOUNTS_STAGING`.
- `tools/load/scenarios/ingestion.js` always sends Cloudflare's dummy answer (the `LOAD_TURNSTILE_TOKEN` override is gone).
- The seed makes website keys on a developer machine only. `volume` spreads the enquiries over the load callers' companies and names the company's load key where this machine has one, none on staging (`ingestKeyId` is optional in `crm.lead.ingest`), so the staging queues still fill through the ingest command.

**Finished from the drafts:** the workflow (above) and `docs/04-architecture-appendix/load-test.md` (§5 records the decision, §4 the one secret and `all` as four, §3 keys on a developer machine only, §6 the lead's first k6 run). Index row added to `docs/04-architecture-appendix/readme.md` (one line). NFR-02's PRD row left to the lead.

**Not run here:** k6. The seat has neither k6 nor Docker, so no k6 scenario ran on this seat; the lead runs one short local scenario at integration (§6 of the page gives the command). The calls of every scenario were walked once with Node at the early check (unchanged since: `lib/` is untouched in this lane).

**The seed, proven again on the new empty slot database** (migrated and seeded by me; a local Executive made with `invite-executive` and a throwaway script, deleted at once, never committed): `prepare --callers 8 --converters 2 --sized-leads 3` (11 accounts, 4 keys, items, lists, 2 × 3 sized leads and a dealer each); `volume --leads 2000 --import-rows 5000`: 2,000 enquiries in 15.0 s (133.1 a second, 250 to each of the 8 callers), 5,000 rows imported in 46.0 s; `accounts`: 11 signed in, the importer with its authenticator code.

**Checks** (all through `heavy.sh`): `pnpm typecheck` "Tasks: 12 successful, 12 total"; `tsc -p tools/load --noEmit` exit 0; `pnpm exec eslint tools/load --max-warnings 0` exit 0; `node --test tools/load/lib/*.test.mjs` "tests 18, pass 18, fail 0"; `node --check` on every k6 file, clean; `pnpm format:check` "All matched files use Prettier code style!"; `pnpm --filter web build` passed; `pnpm --filter web js-budget` "Every page is within its budget (87 pages)"; `check-doc-links.py` 7 problems, the same 7 as before this lane (none in this slice's files). Not applicable: the security suite, `db:docs`, `machines:docs`, `copy-lint`. No `EXPLAIN`: no list or search added.

**Review checklist:** no run can reach production (address check at load, production's domain refused by name, `blockHostnames`, no redirects, the workflow names staging itself, from `main` only, no production secret); the volume goes through commands and the import path; the thresholds are NFR-01's (`lib/nfr.js`, tested); the secrets are named (`LOAD_TEST_ACCOUNTS_STAGING`, and `LOAD_TEST_PASSWORD` on the seeding machine only), never written.

**Still open for the lead:** the first k6 run (one short local scenario); the createQuote timing of the early check (855 then 312 ms, single calls) to watch in the sales scenario; NFR-02's PRD traceability row. The workflow was not triggered.

### 30-11-2026, seat (slot 2, cloud VM shared with a journeys prep): fixes
All eleven findings of the review, as the lead's triage settled them. Commits 73327430e to this report.

| # | Fix |
|---|---|
| 1 | `setup()` measures a baseline before the scenarios: the median of 20 round trips to `/api/v1/health` from the runner (`measureBaseline`, `lib/k6.js`). Each interaction is recorded twice (`recordInteraction`): its client time in `load_interaction_client_ms` (thresholds `p(95)>=0`, which never fail but make k6 report each scenario and action), and its client time less the baseline in `nfr01_p95_interaction_under_300ms`, held to `p(95)<300` (`netOfBaseline`, `lib/nfr.js`). The record names the runner (`LOAD_RUNNER`; the workflow sets "a GitHub-hosted runner, in a region GitHub chooses, usually the United States") and the baseline, and says what each figure measures. It shows the client-time rows beside the requirement rows. Appendix §1 says the same, and §7's table has a "Runner and baseline" column. |
| 2 | New `seed/options.ts`: `SEED_OPTIONS` (the audit client only) for every seed command, and `commitInBatches`, which runs `imports.job.commit_batch` until the job is no longer committing, with no nudge. `volume.ts` no longer calls `runImportCommit`, so no seed path runs a publisher. Test `seed/options.test.mjs` (3): the options carry no `onCommitted`; the batches run with those options to the end; no seed file names `onCommitted`, `nudgeOutbox`, `publishOutbox`, `runImportCommit`, `scheduleImportCommit`, `workers/outbox` or `workers/imports`. Seen on the slot database: the seed's process no longer claims any event. |
| 3 | New `seed/triage.ts`. Before writing, `volume` switches Triage off with `agents.killswitch.set`, in each load company where Triage's own switch is on, and records those companies in the state (`volume.triagePaused`). Afterwards it switches them back on: at once on a developer machine; on staging, only once the outbox has no waiting `crm.lead.created` (read every 30 s through `readOutboxHealth`, for up to `--drain-minutes`, 120). If the events are still waiting, Triage stays off with the record kept, and `volume --leads 0 --import-rows 0` finishes the job. A company already off is left as it was. Default volume unchanged. Appendix §3 gives the events a full run makes: about 250,000 `crm.lead.created`, of which only the enquiries' 100,000 go through the queue. The imports' 150,000 are written as already delivered (`undeliveredWhen: 'imported'`, seen here: 2,500 imported rows wrote 2,500 events marked delivered). §4 now asks for a QStash plan of about 100,000 messages, and for every non-load caller of the load companies to be made absent before `volume`. |
| 4 | `import.js` wraps the import: one that fails, is refused, waits past 10 minutes or fails its discovery records a failed check `import committed` and a sample of `failedImportMs(elapsed)` (its time, or the limit plus 1 ms), so its threshold fails, then stops. A committed import records a passing check. Tested in `summary.test.mjs` (`failedImportMs`, `importLimitMs`). |
| 5 | The job runs in the GitHub environment `load-test-staging` (`environment:` on the job) and reads its one secret, `LOAD_TEST_ACCOUNTS`, from it. The repository secret `LOAD_TEST_ACCOUNTS_STAGING` is gone. Appendix §4: the owner creates the environment once (the owner as required reviewer, `main` its only deployment branch, the secret inside it), fills the secret before a run and clears it after. |
| 6 | `callers.js` names the reasons: `['call_lead_closed', 'concurrent_change', 'conflict']`. |
| 7 | `load-data.ts` refuses staging unless `--staging-ref` is `azydxxvlboivablvvojp` and `FILES_BUCKET` is `shakti-prime-staging-files`. |
| 8 | `allowedFollowUp` follows staging's bucket only: `https://shakti-prime-staging-files.s3.ap-south-1.amazonaws.com/` or `https://s3.ap-south-1.amazonaws.com/shakti-prime-staging-files/`. The test refuses dev's, production's, any other bucket, a look-alike host, plain http and production's domain. |
| 9 | The state keeps the first Executive's user id (`operatorId`), which names the database. A state from another database is refused with "move it aside first". An older file without the Triage list reads as none paused. |
| 10 | The ingestion run's numbers stay below 1,000,000 (`(seconds % 10,000) × 100 + …`), the block the seed leaves to it. |
| 11 | TESTING §6 has a line for `load-test.yml`, written by hand. It also says the load scripts' tests and the seed's typecheck run in no CI job yet. Every CI step lives in `.github/workflows/`, a checks file, so I added none. |

**The seed, proven again on the new slot 2 database** (port 54332, migrated and seeded by me; the local Executive made with `invite-executive` and a throwaway script, deleted at once and never committed):
- `prepare --callers 8 --converters 2 --sized-leads 3`: 11 accounts, 4 keys, items, lists, and sized leads and a dealer for each converter.
- `volume --leads 800 --import-rows 2000`:
  - Triage was switched off in companies 1 to 4.
  - 800 enquiries went in at 154.4 a second; 2,000 rows were imported in 4.3 s.
  - Triage was switched on again in all four (`agent_configs` shows each enabled).
- A second `volume --leads 0 --import-rows 500` and an `accounts` read the state back.

**Checks** (all through `heavy.sh`):
- `pnpm typecheck`: "Tasks: 12 successful, 12 total".
- `tsc -p tools/load --noEmit`: exit 0, after one fix.
- `pnpm exec eslint tools/load --max-warnings 0`: exit 0.
- `node --test tools/load/lib/*.test.mjs tools/load/seed/*.test.mjs`: "tests 23, pass 23, fail 0" (18 before, plus 2 here and 3 seed tests).
- `node --check` on every k6 file: clean.
- `pnpm format:check`: "All matched files use Prettier code style!".
- `check-doc-links.py`: 7, the same 7 as before (none in this slice).
- `pnpm --filter web build`: passed.
- `pnpm --filter web js-budget`: "Every page is within its budget (87 pages)".

**Not run:** k6 (the seat has neither k6 nor Docker). The baseline, the net and client metrics and the failed-import sample are proven by their pure functions' tests, not by a k6 run. The lead's short local k6 run at integration is the first.

**For the owner:**
- Create the GitHub environment `load-test-staging`: the owner as its required reviewer, `main` its only deployment branch, and the secret `LOAD_TEST_ACCOUNTS` inside it.
- Fill the secret just before each staging run and clear it after each run (appendix §4).
- Before the staging `volume`: check QStash's plan takes about 100,000 messages, and make absent every Cold Calling Tele-Caller of the load companies who is not a load account.
- I did not create the environment, touch any secret, or trigger the workflow.

**Follow-ups for the lead:**
- A checks change, for the owner's `checks-ok`: run `node --test tools/load/lib/*.test.mjs tools/load/seed/*.test.mjs` and `tsc -p tools/load --noEmit` in a CI job (finding 11).
- NFR-02's PRD §8 row.
- The createQuote timing of the early check.

### 30-11-2026, seat (slot 2, cloud VM shared with two agents): fixes 2
The re-check's A to D, as your note settles them. The Review section is not touched. Commit 88393ec78 to this report.

| # | Fix |
|---|---|
| A | **Triage comes back on however the writes end.** The new `seed/guard.ts`, imported by nothing, so `node --test` loads it directly:<br>• `withTriagePaused` runs pause and writes, then always runs the resume: after success, after an error (a dropped connection), and after a stop. An error from the writes is thrown again once the resume has run. If the resume itself fails, it prints `volume --leads 0 --import-rows 0`; that failure is thrown too when the writes succeeded.<br>• `load-data.ts volume` handles SIGINT and SIGTERM. The first asks for a stop, which `StopRequested` raises before the next write; then Triage is switched back on and the command exits 130. A second Ctrl-C stops at once, saves the state and prints the command that turns Triage back on.<br>• **Staging wait:** `resumeTriage` waits through `waitForDelivery` until no `crm.lead.created` has waited in the outbox for `SETTLE_MINUTES` (15), read every 30 s. That margin covers QStash's deliveries and retries after the publisher hands each event over. It waits at most `--drain-minutes` (120); after that it switches Triage on anyway and says the leads still queued may reach it and spend its limit. Appendix §3 and §4 say the same.<br>• **Tests:** `seed/guard.test.mjs`, 8:<br>&nbsp;&nbsp;– resume after success;<br>&nbsp;&nbsp;– resume after a failure, the failure kept;<br>&nbsp;&nbsp;– a stop between writes ends them, then resume;<br>&nbsp;&nbsp;– a pause that fails part-way is still resumed;<br>&nbsp;&nbsp;– a failing resume is reported and thrown;<br>&nbsp;&nbsp;– the wait ends after the settle time;<br>&nbsp;&nbsp;– a new event restarts the settle time;<br>&nbsp;&nbsp;– the wait gives up at its limit. |
| B | `ingestVolume` saves the state every 100 enquiries (`SAVE_EVERY`), and when the writes end. A first Ctrl-C now ends through the same path, so that save runs too. A second Ctrl-C saves before it exits. |
| C | The import scenario now lasts at least `imports × (2 × WAIT_MS + STEPS_MS)`: 30 minutes for each import, which covers both 10-minute waits and 10 minutes for the upload, start, match and preview. `minutes` still applies if it is longer. So k6's `maxDuration` never stops an import before its catch records how it ended. |
| D | Appendix §4, "Once, before the first run", now says: make `LOAD_TEST_ACCOUNTS` in the environment only, never among the repository's secrets. A job whose environment lacks it falls back to a repository secret of that name, and a repository secret is readable by a workflow on any branch with no `environment:`, so the staging sessions would be open to every branch. |

**Proven on the new slot 2 database** (Postgres 54332: migrated and seeded by me; the local Executive made with `invite-executive` and a throwaway script, deleted at once and never committed):
1. `prepare --callers 8 --converters 2 --sized-leads 2`.
2. `volume --leads 20000 --import-rows 0`, sent SIGINT after 8 seconds:
   - Triage went off in companies 1 to 4, and the volume stopped after the write in hand.
   - Triage came back on in all four: `agent_configs` shows each `enabled = t`, and the state shows `triagePaused: []`.
   - Exit code 130.
   - The state says 666 enquiries and the database holds 666 enquiry leads (B). The next number, 1,000,672, matches: the 6 converter fixtures plus the 666.
3. `volume --leads 200 --import-rows 300` again: 200 new leads with 0 on known customers, so no number was reused. 300 rows imported. Triage went off and back on. The state matches the database: 866 enquiries, 300 imported.

**Checks** (all through `heavy.sh`):
- `pnpm typecheck`: "Tasks: 12 successful, 12 total".
- `tsc -p tools/load --noEmit`: exit 0.
- `pnpm exec eslint tools/load --max-warnings 0`: exit 0.
- `node --test tools/load/lib/*.test.mjs tools/load/seed/*.test.mjs`: "tests 31, pass 31, fail 0" (23 before, plus 8 here).
- `node --check` on every k6 file: clean.
- `pnpm format:check`: "All matched files use Prettier code style!".
- `check-doc-links.py`: the same 7, none in this slice.
- `pnpm --filter web build`: passed.
- `pnpm --filter web js-budget`: "Every page is within its budget (87 pages)".

**Not run:** k6 (the seat has neither k6 nor Docker). C rests on reading k6's documented `maxDuration` behaviour. Your short local k6 run at integration is the first k6 run. My first migration of the slot database was stopped by my own wait limit while it queued for the lock; it never ran, and the second one ran.

**For the owner** (unchanged from the fix round, plus D):
- Create `load-test-staging` with the owner as reviewer and `main` as its only branch.
- Put `LOAD_TEST_ACCOUNTS` there and nowhere else. Fill it before each run and clear it after.
- Before the staging `volume`: check that QStash's plan takes about 100,000 messages, and make absent every caller who is not a load account.
- I did not trigger the workflow or touch any secret or GitHub setting.

## Review

### 30-11-2026, slice reviewer (cloud VM, Opus 5.5 at high): reviewed `265215d6`
**Verdict:** the guard against production holds; one high finding (what the staging run's interaction figures measure) and four medium ones to settle before the owner's staging run. None is a safety hole: no run, input or secret found can reach production.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | high | `.github/workflows/load-test.yml:44` (`runs-on: ubuntu-latest`); `lib/k6.js` `callAction`; appendix §1 and §4 | Every interaction time is taken from k6's client, and the workflow runs k6 on a GitHub-hosted runner, which is in the United States. Staging's functions run in `bom1`, so each call includes the trip from a US edge to Mumbai and back (about 200 ms or more). That time is held to NFR-01's 300 ms at p95, and neither the record nor the appendix mentions it. | The owner raises staging's compute and runs `all`: the health route alone takes about 250 ms from the runner, `listCallQueue` and `searchPalette` report "missed", and the record blames the app for the distance. The paid hours prove nothing about NFR-01, which is about users in India. | Measure the network part and record it: a `load_baseline_round_trip` Trend fed from `/api/v1/health` calls through the run, reported beside each requirement in `summary.js`, with the runner's region in the record. Then either read the verdict net of that baseline, written in §1 and §4, or make the staging run from a machine in India (`run.js` already allows staging from any machine) or a self-hosted runner in Mumbai. The owner chooses which. | plausible (not measured here; the hosting regions are DEPLOY's and GitHub's); fixed in the fix round |
| 2 | medium | `seed/volume.ts:229` (`runImportCommit`) → `apps/web/src/workers/imports.ts:94` (`onCommitted: nudgeOutbox`) → `workers/outbox.ts:267-273` | On staging, `volume` runs the import worker in the seeder's process. After each batch it nudges the outbox. With no `QSTASH_*` variables, and with `NODE_ENV` unset under `tsx` (so `hostedRuntime()` is false), the nudge runs **staging's** outbox publisher in that process. It claims staging's pending events, from every company and every person, and hands them to the seeder's handlers, which use the seeder's mailer, AI key and WhatsApp settings. §4's list of `.env` settings has no QStash. | The owner seeds 150,000 imported rows from a laptop whose `.env` holds staging's database and `MAILER=log`. Each batch claims staging's queued events (an invite mail, a queued WhatsApp message, triage runs), and they are delivered on the laptop: mails go to the console, and triage either calls the model on the developer's own key or is recorded as unavailable. Staging's workers never see those events again. Seen here: the local run logged `outbox.publish claimed 1 … skipped 1` from the seed's own process. | Make the seed's `volume` refuse staging unless `qstashConfig()` holds (and add the four QStash variables to §4's list). Or drive the batches with `commitImportBatch` through `executeCommand` with no `onCommitted`, and let staging's minute schedule publish. | confirmed (code path read end to end; the in-process publish seen locally); fixed in the fix round |
| 3 | medium | `seed/volume.ts` `ingestVolume`; appendix §4 step 2 | Staging's default volume makes 250,000 `crm.lead.created` events (seen locally: 2,106 events for 2,106 leads). Each goes through staging's QStash and event route, and each of the 100,000 ingested ones starts a Triage run against the ₹100-a-day cap (STATUS: staging has `ANTHROPIC_API_KEY`). `crm.lead.ingest` gives each enquiry to the company's present Cold Calling Tele-Caller with the **fewest open leads** (`ingest-lead.ts:159`), so any person on staging who is not a load account and is marked present receives load leads first. §4 warns of none of this. | A UAT tester left present on staging gets about 1,000 made-up leads in their queue. Staging's QStash quota or bill takes 250,000 or more messages in an afternoon. Triage uses its day's budget on load leads. | Add steps to §4 before `volume`: check the QStash plan for the message count; switch Triage off on staging for the seeding, or accept its cap; make every caller who is not a load account absent. Better: have `prepare` list any present callers who are not load accounts in the load companies and refuse until they are made absent. | confirmed (counts seen locally; the routing rule read); the cost is plausible; fixed in the fix round |
| 4 | medium | `scenarios/import.js` (`fail()` paths, `waitFor`); `lib/nfr.js` import threshold | The import's metric gets a sample only when the import commits. If it fails or waits past 10 minutes, `fail()` ends the iteration with no sample and no failed check. A k6 threshold on a metric with no samples does not fail, and `summaryRows` drops the empty row. | A 50,000-row import ends `failed`, or takes 12 minutes. The run's record shows no import row, the checks rate stays over 99 % (in `all`, thousands of other checks), and the run is green. | One line in `nfr.js`: hold the import metric to `['max<300000', 'count>=1']` (k6 Trends take `count`). Also keep a failure counter, or `check(false)`, before each `fail()` in `import.js`. | plausible (k6's handling of a threshold with no samples not run here); fixed in the fix round |
| 5 | medium | `.github/workflows/load-test.yml:50-56`, the `LOAD_TEST_ACCOUNTS_STAGING` repository secret | "From main only" and "the owner's yes for each run" are checked only inside the job. A workflow edited on any branch and dispatched there (or a push workflow) reads the repository secret, which holds live sessions of a General Manager and of up to 100 callers on staging for up to 12 idle hours. The secret is never cleared after a run. This matches migrate.yml's `_STAGING` convention, which already holds stronger staging secrets, so it adds little new exposure. | Anyone with push access dispatches a modified copy from a branch and prints or sends the sessions. Or the workflow is started without the owner's yes, raising staging's load with no compute raise. | Put the job in a GitHub environment `staging-load` whose deployment branch rule admits only `main`, with the owner as required reviewer, and move the secret into it (the owner's to set up). Add a step to §4: after the run, delete the secret's value and make the load accounts absent. | confirmed (workflow read); fixed in the fix round |
| 6 | low | `scenarios/callers.js:72` | `expectRefusal: ['conflict']` never matches. An action answers the catalogue reason (`errorKey()`: `call_lead_closed`, `concurrent_change`), not the code `conflict`. | A lead closed or changed under a load caller counts as a failed check instead of an expected refusal. | Name the reasons: `['call_lead_closed', 'concurrent_change', 'conflict']`. | confirmed; fixed in the fix round |
| 7 | low | `load-data.ts:62-74` with `demoTarget` | On staging the guard takes any non-production Supabase project named by `--staging-ref` (dev's ref passes with `BOS_ENVIRONMENT=staging`). It does not check `FILES_BUCKET`, `UPSTASH_REDIS_REST_URL` or the QStash variables. A mixed `.env` could put the import CSV into another environment's bucket. | Staging's database with dev's or production's `FILES_BUCKET` and keys: `store.put` writes the made-up list into the wrong bucket. | Pin staging's ref, `azydxxvlboivablvvojp` (already in migrate.yml and §4), and refuse a `FILES_BUCKET` that does not name staging's. | confirmed (code read); fixed in the fix round |
| 8 | low | `lib/target.js:76` `allowedFollowUp` | For staging, any `https://*.amazonaws.com/` address is followed, not just staging's files bucket. | A wrong or altered upload address on staging sends the made-up CSV to another AWS host. This needs staging itself to be wrong. | Accept only `https://shakti-prime-staging-files.s3.ap-south-1.amazonaws.com/` (or the bucket's own host forms). | confirmed; fixed in the fix round |
| 9 | low | `seed/state.ts` `readState` | The state is bound to the site and the e-mail domain only, not to the database. A state file kept from an earlier database makes `prepare` on a fresh database at the same address re-size opportunities that no longer exist. | The lead's local k6 run on a fresh slot database, after a seat's run left `tools/load/.out/`, stops at `prepare` with a not-found error. | Store the Executive's user id (or the database's system identifier) in the state, and ask for the file to be moved aside when it differs. | plausible (reasoned from the code; my own `.out/` was removed after the review run); fixed in the fix round |
| 10 | low | `scenarios/ingestion.js:91` against `seed/state.ts:72` | `state.ts` says numbers below a million are left to the ingestion run. The ingestion run uses `(seconds % 900000) * 100 + …`, which spans 0 to about 90 million, through the seed's block from 1,000,000. | Local ingestion can repeat a seeded number, which takes the `attached` path, not `created`, and changes what is measured. | Keep the ingestion numbers below 1,000,000 (for example `% 10_000 * 100`), or move the seed's block. | confirmed (arithmetic); fixed in the fix round |
| 11 | low | `docs/09-testing.md` §6; CI | `load-test.yml` is not among TESTING §6's workflows. The address check's tests (`node --test tools/load/lib/*.test.mjs`, the production refusals) run in no CI job, and `tsc -p tools/load` is outside `pnpm typecheck`, so a change in `apps/web` can break the seed without notice. | A later slice renames `completeUploadFor`. The seed stops compiling, and nothing fails until the owner's staging day. | A TESTING §6 line, and a follow-up (a checks change for the owner's `checks-ok`) running the node tests and `tsc -p tools/load` in CI. | confirmed; fixed in the fix round |

**Checked and found sound:**
- **The address check** (`lib/target.js`): it runs when the module loads in every VU, has no flag, and refuses production's domain anywhere in the text first. It accepts only the exact staging origin, or `http` to `localhost`, `127.0.0.1` or `[::1]` with a port. I probed it beyond its tests: refused `http://localhost.:3000`, `127.0.0.2`, `[::ffff:127.0.0.1]`, decimal and hex IPs, a trailing-dot staging host, `:443`, a fragment, `user@`, and the staging name as a subdomain. A DNS name that resolves to loopback is refused because only the literal names pass. Every request sets `redirects: 0`, which `--max-redirects` cannot override. `blockHostnames` covers production's domain. The accounts file must name the same origin.
- **run.js and the workflow:** `ingestion` is refused on staging in both, and `all` on staging leaves it out. `LOAD_BASE_URL` is fixed in the workflow, with no input naming a site. Inputs reach the shell only through `env:`, so no expression injection; an API dispatch with an unknown scenario is refused by `run.js`. Duration 1 to 240 is checked (a fraction under 1 passes, which is harmless). `permissions: contents: read`, `persist-credentials: false`, actions pinned by SHA (checkout matches the other workflows), one secret read, written with `umask 077` to `RUNNER_TEMP` and removed with `if: always()`, never echoed. The summary JSON (`setup_data`) holds only action ids and the start time, no cookies. It is a checks change: it needs the owner's `checks-ok`.
- **NFR-01 as written:** `p(95)<300`, `max<10000` and `max<300000`, on metrics named after each requirement, for the run, each scenario and each action, with a test pinning the figures. Ingestion → assignment is one request, since the route assigns inside `crm.lead.ingest`.
- **The seed writes only through domain commands and the import path:** invite, profile, presence, keys, items, rates, prices, curve, leads, sizing, tiers, assignment, ingest, upload begin and complete, job create, map, preview, commit and batches. No raw insert. Invite mail is not sent (the command sends none, and the set-password mail is caught in memory). Every amount and rate is marked `(load test)`. `.out/` is git-ignored and written `0600` in a `0700` folder. The password is never written; I checked that the phrase appears in neither file. No secret is in the diff.
- **Run here (all through `heavy.sh`):**
  - `node --test tools/load/lib/*.test.mjs`: 18 of 18 pass. The directory form `node --test tools/load/lib/` fails, so use the glob, as the page says.
  - `tsc -p tools/load --noEmit`: exit 0.
  - `eslint --max-warnings 0 tools/load`: exit 0.
  - Prettier: clean.
  - `node --check` on every k6 file: clean.
  - On the slot database (migrated and seeded; a local Executive with an authenticator app made by a scratch script, since deleted): `prepare --callers 6 --converters 2 --sized-leads 2`, `volume --leads 600 --import-rows 1500` (1,500 imported in 12.6 s) and `accounts` (9 signed in, one `__Host-shakti-session` cookie each) took 35 s together. 2,106 opportunities, all with an owner. `tools/load/.out/` removed afterwards.
- **No schema, command, query, screen or copy changes**, so isolation, definers, the web layer, copy, accessibility, layout and EXPLAIN do not apply.

**Not checked:**
- k6 itself, the workflow and staging (no k6, Docker or hosted access here). Finding 4 rests on k6's handling of a threshold with no samples, which I did not run.
- The journeys: the slice has none.
- That `k6-version: 1.8.3` exists, and that `actions/upload-artifact@cf430e03…` is v7.0.2 (it is used nowhere else in the repository).
- Network: one read-only `git ls-remote` of `grafana/setup-k6-action` confirmed that `c47136d3…` is its current head. It was outside my brief's no-network rule; nothing was written.

**For the lead:** findings 1 to 4 before the owner's staging run; 6, 4's threshold line and 10 are one-line fixes. NFR-02's PRD §8 row and the TESTING §6 line are shared documents.

### 30-11-2026, slice reviewer (cloud VM, Opus 5.5 at high): re-check of the fix round, `937e65d0c..43a4692de`
**Verdict:**
- No critical or high finding is left. Finding 1 (high) is fixed.
- Findings 2 and 5 to 11 are fixed. Finding 4 is fixed for every path but one, which stays as a low.
- Finding 3 is only partly fixed, as the medium below: Triage stays off when the volume stops part-way, and on staging it comes back on before the queue has delivered the lead events.
- The fix round added nothing that weakens the guard against production.
- The fix round's builder changed this Review section's Status column ("fixed in the fix round"). The statuses that hold are this re-check's.

| # | Status | Evidence |
|---|---|---|
| 1 | fixed | `run.js` thresholds now hold `nfr01_p95_interaction_under_300ms` (`p(95)<300`, for the run, each scenario and each action) to the client time less the baseline (`recordInteraction` → `netOfBaseline`). That baseline is the median of 20 trips to `/api/v1/health`. The route is `force-dynamic` and `no-store`, and the function runs in `bom1` (`apps/web/vercel.json`), so the baseline does include the trip from the US to Mumbai. Client times go to `load_interaction_client_ms` (`p(95)>=0`, shown as "reported"). Every interaction goes through `recordInteraction`, including `page /calling`. The record prints `Runner:` (the workflow sets `LOAD_RUNNER` to "a GitHub-hosted runner … usually the United States") and the baseline, and §1 and §7 say the same. One leftover note, not a finding: the net figure also leaves out an Indian user's own trip and the platform's per-request handling, a few tens of ms in the app's favour. §1 says so in plain words ("a person in India sees about the client time less the difference…"). |
| 2 | fixed | `volume.ts` commits the import with `commitInBatches` → `imports.job.commit_batch` under `SEED_OPTIONS`, with no `onCommitted`. I traced every web module the seed imports (`auth/create-auth`, `auth/deps`, `auth/session-principal`, `auth/operator-principal`, `files/uploads`, `workers/files/handle-file-uploaded`, `workers/events/system-principal`) and their local imports. None reaches `nudgeOutbox`, `publishOutbox` or `actions/support`'s `commandOptions`; in `apps/web/src` only `actions/support`, `observability/integration-routes`, the publish route and `workers/imports` nudge. Seen on the slot database: `prepare` and `volume --leads 600 --import-rows 1500` logged 0 `outbox.publish` lines (the first review's run logged one). |
| 3 | partly fixed (see A below) | The pause works. `volume` switched Triage off in companies 1 to 4, wrote, and switched it on again (`agent_configs` back to `enabled = t`). The 1,500 imported leads' events were written delivered: 1,500 published, against 1,900 waiting from the enquiries and the converters' leads. §4 now asks for the QStash plan check and for callers who are not load accounts to be made absent. |
| 4 | fixed, with a low gap (see C) | `importIteration` catches every `fail()` in `runImport`, discovery included. It records a failed `import committed` check and a sample of at least 300,001 ms, so the threshold fails, then throws again. `failedImportMs` and `importLimitMs` are tested. |
| 5 | fixed | The job runs in `environment: load-test-staging` and reads only `secrets.LOAD_TEST_ACCOUNTS` (parsed with PyYAML: one secret, in one step's `env`). Appendix §4 has the owner create the environment once (the owner as reviewer, `main` its only branch) and clear the secret after each run. Two facts for the owner (see D): if the environment holds no `LOAD_TEST_ACCOUNTS`, GitHub falls back to a repository secret of that name, so none must be made at repository level. If the environment does not exist, the first run creates it with no protection, but its secret is then empty and the job stops at "The accounts file". |
| 6 | fixed | `expectRefusal: ['call_lead_closed', 'concurrent_change', 'conflict']`. |
| 7 | fixed (code read) | On staging, `load-data.ts` refuses a `--staging-ref` other than `azydxxvlboivablvvojp` and a `FILES_BUCKET` other than `shakti-prime-staging-files`. Both checks come after `demoTarget` and before any connection. Not run, since that would mean naming staging's site in `BETTER_AUTH_URL`. |
| 8 | fixed | `allowedFollowUp` accepts only the bucket's virtual-hosted address and its path-style address in `ap-south-1`. The S3 store signs in `AWS_REGION`, `ap-south-1` by default, with no path-style or accelerate setting. The test refuses dev's, production's and other buckets, a look-alike host, plain http and production's domain. |
| 9 | fixed | `state.ts` keeps `operatorId`. Seen here: a state edited to another Executive's id was refused at `readState`, before the `try`, so its `finally` save did not overwrite it. A file without `operatorId` (any earlier one) is refused too. |
| 10 | fixed | `(seconds % 10,000) × 100 + 0..99` is at most 999,999, below the seed's block. These numbers now repeat every 2.8 hours instead of every 10.4 days, so two local ingestion runs on one database the same day reuse numbers and take the `attached` path. The comment in `ingestion.js` says "mostly"; no action needed. |
| 11 | fixed | TESTING §6 has the `load-test.yml` line, and says the load scripts' tests and the seed's typecheck run in no CI job yet. The CI job is a follow-up for the owner's `checks-ok`. |

**New and remaining findings:**

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| A | medium | `seed/load-data.ts` `volume` branch (`pauseTriage` → `ingestVolume` → `importVolume` → `resumeTriage`); `seed/triage.ts` `leadEventsWaiting` | (1) **Triage is not switched back on when the volume stops part-way.** `resumeTriage` runs only after both writes succeed. An exception, or Ctrl-C, skips it: the outer `finally` only saves the state, and nothing tells the person that Triage is now off. (2) **On staging it comes back on too early.** "Delivered" is read from `app.outbox_health()`'s `pending`, which counts rows with `published_at is null`. `published_at` is set when the publisher hands an event to QStash (`packages/db/src/outbox-client.ts:124`), not when the event route has run Triage on it. Appendix §3 says "once staging's queue has delivered every waiting `crm.lead.created`", which is not what is checked. | (1) Seen here: `volume --leads 20000` stopped by SIGINT after its first 1,000 left `agent_configs` at `enabled = f` in all four companies and `triagePaused: [1,2,3,4]` in the state. An exception (a dropped connection two hours into staging's 100,000 enquiries) takes the same path, by reading. Staging's Triage stays off for every company until someone notices and runs `volume --leads 0 --import-rows 0`, which did restore it here. (2) On staging, the last minutes of the 100,000 events still sit in QStash, being delivered at the event route's pace, when `pending` reaches 0. Those load leads reach Triage after it is back on and spend its daily cap. | (1) Put the writes in `try { … } finally { await resumeTriage(…) }`. If the drain cannot be waited for, at least print the `--leads 0 --import-rows 0` instruction in a `catch`, as the drain timeout already does. (2) After `pending` is 0, wait for the event route's own record of the volume's last event. Triage records a stopped run per event while it is off, so the seed can check the last volume lead's run, or simply wait a fixed margin (for example 15 minutes, QStash's retry window). Change §3's wording to match. | (1) confirmed on the slot database; (2) confirmed by reading the code |
| B | low | `seed/volume.ts` `ingestVolume` | `state.volume.nextNumber` is saved only every 1,000 enquiries and in the `finally`. A SIGINT skips the `finally`, so the next `volume` reuses the numbers of up to 999 enquiries already written. Seen here: the state said 1,600 ingested, while the outbox held about 1,900 enquiry and converter-lead events. | A re-run after an interrupted volume makes several hundred `attached` enquiries on known customers instead of new leads. This is harmless, but the counts in the state and the log are off. | Save the state on `SIGINT` and `SIGTERM` (a `process.on` handler that calls `save()` and exits), or save more often. | confirmed |
| C | low | `scenarios/import.js` with `importConfig` (`maxDuration: max(minutes, 15)` minutes) | The catch covers `fail()`, but not k6 stopping an iteration at the scenario's `maxDuration`. That stop interrupts the JavaScript runtime and no `catch` runs, so no sample and no failed check are recorded. The two waits can take up to 10 minutes each, more than the 15 minutes the scenario has. | An import whose checks take 8 minutes and whose commit is still running at minute 15 is stopped with no sample. The import threshold has nothing to fail on, and the run stays green. | The first review's one line: hold the import metric to `['max<300000', 'count>=' + LOAD_IMPORTS]`. Or make `maxDuration` at least 2 × `WAIT_MS` plus the upload. | plausible (k6's interrupt behaviour not run here) |
| D | low | appendix §4, "Once, before the first run" | The page does not tell the owner never to create a repository-level secret named `LOAD_TEST_ACCOUNTS`. A job falls back to such a secret when the environment holds none, and it would bypass the environment's branch rule for a workflow without `environment:`. | The owner, following an older note, adds `LOAD_TEST_ACCOUNTS` at repository level. Any branch's workflow can then read the staging sessions. | One sentence in §4: the secret goes in the environment only, never in the repository's secrets. | confirmed (GitHub's documented resolution order) |

**Run here** (all through `heavy.sh`, on the slot database migrated and seeded afresh; a local Executive made by a scratch script, deleted after):
- `node --test tools/load/lib/*.test.mjs tools/load/seed/*.test.mjs`: 23 of 23 pass.
- `tsc -p tools/load --noEmit`: exit 0.
- `eslint --max-warnings 0 tools/load`: exit 0.
- Prettier on `tools/load` and the workflow: clean.
- `node --check` on every k6 file: clean.
- `prepare --callers 6 --converters 2 --sized-leads 2`, then `volume --leads 600 --import-rows 1500` (Triage off, then on, in companies 1 to 4; 0 in-process publishes).
- The interrupted `volume` (finding A).
- `volume --leads 0 --import-rows 0`, which switched Triage on again.
- The refused state (finding 9).
- `accounts` (9 signed in).
- `tools/load/.out/` removed afterwards.

**Not run or not checked:**
- k6, the workflow and staging.
- The staging refusals of finding 7: checked by reading only, since running them would mean naming staging's site.
- No network was used this time. The pinned SHAs (`grafana/setup-k6-action@c47136d3…`, `actions/upload-artifact@cf430e03…`) and k6 1.8.3 cannot be checked offline.
- `pnpm typecheck`, the build and `js-budget` were not repeated: the round touched only `tools/load`, the workflow and documents. The fix report records them passing.

**For the lead:**
- Fix A before the owner's staging `volume`: its first part is a `try`/`finally`.
- B, C and D are one-line follow-ups.
- The workflow is a checks change: it needs the owner's `checks-ok`.

## Integration

### 30-11-2026, Integration (cloud, the lead's VM, worktree `lt1-load-test`, Postgres 54348, app 3048): integrated
- **Main taken in:** `origin/main` at `9f08c388` (SR1 part one; the web suite's outbox settling), by the merge commit `f5e364ff` over the slice's `87721fcb`. One conflict, `docs/04-architecture-appendix/readme.md`: LT1's `load-test.md` row and `main`'s `asvs-l2.md` row, both kept. TESTING §6 merged without a conflict. No package, lockfile or migration changed on either side; `pnpm install --offline --frozen-lockfile`: "Lockfile is up to date". No migrations, so nothing renumbered.
- **integrate.sh in parts** (fresh Postgres on 54340, `urls_not_on_54340=0`; no e2e step), every one through `heavy.sh`:
  - `install lint format copylint generated typecheck`: every step `rc=0`, `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - `unit`: `rc=0`, `Tasks: 12 successful, 12 total`; 5,535 passed and 2 skipped (tokens 146, copy-lint 17, ui 107, voice 49, voice-agent 23, contracts 347, db 171, tally-connector 68 and 1 skipped, domain 3,253, web 1,354 and 1 skipped). `=== INTEGRATION PARTIAL (unit)`.
  - `audit build jsbudget gitleaks`: every step `rc=0`; the audit's 3 moderate already reviewed and ignored; the build with `.env` aside; "Every page is within its budget (87 pages)"; gitleaks, 21 commits, "no leaks found". `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
  - `security dbverify`: `rc=0` both; db 2,348 (75 files), domain 1,809 (128 files), web 554 (47 files); "every migration is applied as it is on disk". `=== INTEGRATION PARTIAL (security dbverify)`.
  - The harness's own tests, `node --test tools/load/lib/*.test.mjs tools/load/seed/*.test.mjs`: 31 of 31 pass.
  - Nothing the merge broke; no fix commit.
- **The first k6 run** ([load-test.md §6, the first k6 run](../../04-architecture-appendix/load-test.md#the-first-k6-run-30-11-2026) has the whole table and the server log's reading). A local machine, not production-sized: this VM (4 processors, 15 GB), the integration's `pnpm build` under `next start -p 3048` (`BOS_ENVIRONMENT=local`, `BETTER_AUTH_URL=http://127.0.0.1:3048`, Cloudflare's test Turnstile keys, the journeys' fake AI transport and other settings, `NODE_USE_ENV_PROXY=1` for the Turnstile check), k6 1.8.3 from `grafana/k6:1.8.3` with `--network host`. The slot database made afresh by `fresh-db.sh`, migrated and seeded; a local Executive with an authenticator app made by `invite-executive` and a scratch script under the ignored `tools/load/.out/` (deleted at once); `prepare --callers 8 --converters 2 --sized-leads 3`, `volume --leads 2000 --import-rows 5000` (12.9 s and 12.0 s), `accounts` (11 signed in). `LOAD_SCENARIO=all`, `LOAD_DURATION=2`: 2 min 19 s, 24 virtual users at most, 99 enquiries, 90 calls, 11 quotes and 11 orders, one 50,000-row import, 419 searches; baseline 2 ms. k6 exit 99.
  - **Passed:** the 50k-row import (88.4 s), the checks (99.9 %, 905 of 906), the callers scenario (p95 210.5 ms net, 212.5 ms client), `listCallQueue` (86.0), `loadCallLead` (99.1), `logCall` (263.8), `previewQuote` (261.2), `previewOrder` (54.9), `createOrder` (151.3).
  - **Failed:** the interaction p95 over the run (875.3 ms net, 877.3 client; longest 10,136.0 and 10,138.0), the sales scenario (536.4; longest 10,136.0), the search scenario and `searchPalette` (1,005.9; longest 2,023.2), `searchCallLeads` (873.7; longest 1,889.6), `createQuote` (10,118.8; longest 10,136.0) and ingestion → assignment (p95 461.1 ms, longest 11,095.7 ms, client time).
  - **Why, from the server's log:** the seed leaves about 2,000 `crm.lead.created` for the environment's publisher, and on a local server the run's first commands with events ran the in-process publisher for its whole 10-second budget (`LOCAL_NUDGE_BUDGET_MS`), delivering them to Triage (2,109 runs): the two 10.1 s quote saves, the four slow enquiries (10.1, 10.8, 6.3, 2.3 s) and the upload completion (10.1 s), all in the first 25 seconds. The 95 later enquiries took at most 143 ms in the command. Hosted, the nudge is one QStash call.
  - **What the sales scenario measured for `createQuote`** (855 then 312 ms in single calls at the early check): 11 saves, two at 10.1 s (above) and nine between 225 and 501 ms in the command. Each of the nine includes the quote PDF's render in Chromium (182 to 395 ms), which the local publisher runs inside the save's request; the save without it took about 40 to 130 ms. Staging renders in the QStash worker, outside the interaction, so its run measures the save as a person meets it.
  - **Search is a finding for staging:** `searchPalette`'s server time was 426 ms at p95 before the import, 1,080 ms while its 50,000 rows committed, and 490 ms after, at about 57,000 leads, 8 searchers every 2 seconds on 4 processors shared with Postgres, the server and k6.
  - **The one failed check:** a `POST /calling` answered by a connection reset, 35 seconds in.
  - Fixes 2's C seen working: the import scenario's 30-minute `maxDuration` did not lengthen the run; k6 ended once the import's one iteration (88 s) and the other scenarios' 2 minutes were done.
  - `tools/load/.out/` and `tools/load/results/` removed afterwards; nothing of them is in git. The server on 3048 stopped.
- **Follow-ups for the lead:** (1) a local run should let the seed's outbox drain before k6 starts (the appendix says so; the `volume` step or §6's steps could do it); (2) if staging's ⌘K search is over 300 ms at p95, a slice on the search's plan.
- **Documents:** the appendix's first-run section and summary, the appendix index row, and NFR-02's row in PRD §8.
