# LT1 Load test harness and the staging run (Phase 7)

| | |
|---|---|
| Branch | `feat/lt1-load-test` on GitHub, from `main` `4534c16e` (last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | briefed 30-11-2026 06:45 UTC; builder on Opus 5.5 at high effort (the seat's own account), started 30-11-2026 06:35 UTC by the VM's clock; early check 07:50 UTC, Opus 5.5 at high; done 08:27 UTC, Opus 5.5 at high |
| State | done |
| Next step | the lead, to review and integrate, with one short local k6 scenario |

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
