# Production is the only environment

| | |
|---|---|
| Branch | `feat/production-only` on GitHub, from `main`; the lead merges `main` into it by a merge commit before the build lane opens |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the release, the migrations and who may start them |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 24-12-2026; brief drafted by seat 14 (lane 788), Opus 5.6 at high, 23-12-2026 UTC |
| State | part one is built (seat 12, lanes 962 and 991), reviewed by seats 18, 1 and 14; the first round of mends (E1, E2, E6 to E11, E14, E16) is built and reported (seat 12, lane 1130, Opus 5.6 at high, 25-12-2026 UTC); the second round (N1 to N9, R1 to R9, the legal hold, the scope pack) is built by seat 12 (lane 1137, Opus 5.6 at high, 25-12-2026 UTC); part two is still to come |
| Next step | seats 18 and 14 look once more, each at its own findings; the owner reads the checks files; part two after the last area has merged |

**Contents:** [Brief](#brief) · [How this slice runs](#how-this-slice-runs) · [Built beside you](#built-beside-you) · [Report](#report) · [Review](#review)

## Brief
**The owner, 20-12-2026:** production is the only environment: no trial on Amplify, no dev, staging or preview; the trial's checks run on production's first deploy, and the pentest, UAT and load test on production, before any of the group's staff use it ([DECISIONS](../../11-decisions.md)).

This slice makes the code, the workflows and the documents say that, and writes down how production is opened, tested, emptied and opened to the group. **It runs none of it:** no account, run, release or hosted service. Everything below was established by reading; nothing was run, tested or measured. Line numbers are those of 23-12-2026 (`f0ea7098f`): read each place again at the build.

**In one paragraph.** Production is opened once, on a database made for testing (the *pre-launch project*). The trial's checks, UAT, the load test and the pentest run there on made-up data. Then production is given a new, empty database (the *live project*) by an ordinary release with new values: the *clean start*. Nothing in the repository can empty a production database, before or after.

**Words used here.** *Pre-launch project*: the first Supabase project behind `https://shaktiprime.com`, holding made-up data only. *Live project*: the empty one that replaces it before the first real row. Both serve the one environment `production`: the same address, Amplify environment, GitHub environment and `BOS_ENVIRONMENT=production`.

**Needs:** every other slice but G7 on `main` (point 0). **Holds up:** G7, and production itself.

| Point | Settles |
|---|---|
| [0](#0-what-it-waits-for) | What it waits for |
| [1](#1-every-place-that-names-another-environment) | Every place that names another environment: goes, stays or changes |
| [2](#2-what-the-code-becomes) | What the code becomes |
| [3](#3-the-order-to-go-live-and-where-every-check-goes) | The order to go live, and where every check of preview's goes |
| [4](#4-the-clean-start-how-production-is-emptied) | How production is emptied, and why it cannot be repeated on real data |
| [5](#5-the-first-release-step-by-step) | The first release: who acts, what they see, how it is stopped and undone |
| [6](#6-a-release-that-goes-wrong) | A release that goes wrong; the copy before each release |
| [7](#7-the-checks-files-for-the-owner) | The checks files, for `checks-ok` |
| [8](#8-the-owners-choices) | The owner's choices |
| [9](#9-decisions-that-disagree) | Decisions and documents that disagree |
| [10](#10-assumptions-to-check) | What the repository does not show |

### 0. What it waits for
- **Every other slice but G7 merged,** the visual ones, `fix/fu-lockfile-judged` (`automerge.yml`) and the slices that edit the pages of this one: on 23-12-2026 `fu-teams`, `fu-team-day` and `fu-visit-cancelled` change `pentest-scope.md`, `cutover.md`, DEPLOY, the UAT sheets or exit-gate-actions; `vs-field`, `vs-money`, `vs-projects`, `vs-shell`, `fu-phone-signout` and `fu-settings-safety` change INCIDENTS; `vs-public` and `vs-labels-mail` change DEPLOY.
- **Not CL1** (the client's answers): [phase7 §3](../../03-roadmap-appendix/phase7.md#3-slices) and G7's point 0 do not wait for it, while the [push plan](push-plan.md) (step 5) and STATUS's row of G7 say "CL1 included". **(lead to confirm)** Recommended: do not wait; a rule of the client's reaches production by a release like any other. Cost: UAT is repeated for what CL1 changes.
- **Not `feat/ai-held`:** it waits for `ANTHROPIC_API_KEY`, which is set at production's set-up (DECISIONS, 20-12-2026), so it merges between the first release and UAT (point 3, stage 4).
- **The owner's answers to O1 to O3** (point 8) before the load and demo guards are built. Without them the builder does points 1 and 2 apart from those guards and reports `blocked` on the rest.

### 1. Every place that names another environment
**The search.** `git grep` over every tracked file, the hidden folders included (`.github`, `.claude`), in `apps`, `packages`, `infra`, `tools`, `docs`, `turbo.json`, `.env.example` and the root files. Terms: `preview`, `staging`, `trial`, `dev environment`, `dev` in lists of environments, `BOS_ENVIRONMENT`, `BOS_HOSTING`, `load-test-preview`, `_STAGING`, `_DEV`, `--env preview`, `-Environment preview`, `shaktiprime.com`, `amplifyapp`, `cloudfront`, `vercel`; and every `environment:` of `.github/workflows`, by reading them. The builder runs it again and adds what the merged slices brought.

**Workflows and actions** (checks files, point 7)

| Place | Verdict | Why |
|---|---|---|
| `.github/workflows/migrate.yml` 24, 55-82 (the choice and the job `migrate-preview`), comments 7-19 | goes | no such database; the workflow keeps production alone, for a password rotation (point 2) |
| `migrate.yml` 84-136, the production job: the newest `release-<n>` tag, the concurrency group, the owner's approval | stays, word for word | it is the only way to production's database between releases |
| `.github/workflows/load-test.yml` 5-22, 32-43, 63, 84-93, 108-118 | changes | the only hosted site is production (point 2, O2) |
| `.github/actions/migrate-database/action.yml` 12 | changes | a description names preview |
| `.github/workflows/release.yml` | changes by one input, if L3 is confirmed | its header (3-7) already says there is no other environment |
| `agent-evals.yml`, `tally-connector-release.yml` 85, `ci.yml` 448, 516, 617 (`BOS_ENVIRONMENT=local`), `automerge.yml` | stays | none names a hosted environment of ours but the connector's own signing environment |
| `.github/pull_request_template.md` 17 | changes | asks for a copy of preview; point 6's rule replaces it |

**The app**

| Place | Verdict | Why |
|---|---|---|
| `apps/web/src/auth/deps.ts` 65, 122-124 (`BOS_ENVIRONMENTS`) | changes | `production` is the only hosted name; `dev` and `staging` make a hosted runtime refuse to start |
| `deps.ts` 133-144 (`MAILER=log` off production), 145-156, 179-189 (Sentry, `BACKUP_BUCKET`, the phone keys "on production") | changes | every hosted runtime is production, so the softer branch has no user; the requirements stay |
| `deps.ts` `hostedRuntime()`, `localRuntime()`; `hosting.ts`; `config/hosted-secrets.ts`; `turbo.json`'s `BOS_*` lines | stays | they tell hosted from local, not one hosted environment from another |
| `workers/qstash-schedules.ts` 24, `scripts/qstash-schedule.ts` 7-8, 33-35 | changes | one environment; **every schedule id keeps its `-production` ending and every route its cron**, since QStash updates a schedule by its id; `qstashSchedules()` keeps its arguments, since G7's test calls it |
| `observability/sentry-options.ts` 10-18, 34, 61 (one error in five) | goes | only dev and staging were sampled; production sends every error, unchanged |
| `observability/check-ins.ts` 9, 18; `workers/backup-age.ts` 77, 83 | changes | comments |
| `integrations/dnd/registry.ts` 5, 10, 16 | changes | the fixture register answers on local runtimes only; a hosted one has none, as production today, so a stale check still refuses a promotional dial |
| `packages/domain/src/ports/dnd.ts` 5, 35; `packages/contracts/src/api/health.ts` 6 ("staging serves the commit") and `api/fixtures.ts` 313, 431, 436 (`shakti-prime-staging-files`) | changes | comments and sample names |
| `packages/domain/src/ai/agent-defaults.ts` 457 | stays, reported | a comment names dev and staging, but the file is on the agents' eval path (a stop trigger); the lead puts it on `feat/ai-held` |
| `apps/web/amplify.jsonc` 23 | changes | `"env": { "production": {} }` |
| `apps/field/eas.json` 13-16 | changes | the internal test build calls `https://preview.shaktiprime.com/api/v1`; it calls production, under the name `internal` (L6) |
| `scripts/demo-data-target.ts` and its users (`demo-data.ts`, `stock-audit-rehearsal.ts`, the load seed) | changes | point 2: the pre-launch project in place of `--staging-ref` |
| `packages/domain` and `apps/web` measures with `--hosted-run-approved` (`g2.ts` 17, `g4.ts` 19, `field-measures.ts` 564) | changes | wording; the flag stays |

**AWS, scripts and tools**

| Place | Verdict | Why |
|---|---|---|
| `infra/aws/app.yaml` 20, 32, 49, 76-95 and the trial's notes 24-28; `infra/aws/files.yaml` 7, 17, 29, 180 | changes | `EnvironmentName` allows `production` only; no trial app; the bucket's browser origin is production's |
| `infra/aws/backups.yaml` 39 | changes | a description speaks of preview's role; the rule itself (one role, production's) stays |
| `tools/secrets/set-production-secrets.ps1` 1, 16-18, 21, 113; `production-lib.ps1` 2; `check-ai-keys.ps1` 14 | changes | `-Environment` goes |
| `set-production-secrets.ps1` 216-229, its read-back | changes | it can answer "has every secret" while the first release would not start: it does not look for `MOBILE_JWT_PRIVATE_KEY` and `MOBILE_JWT_PUBLIC_KEY` (`deps.ts` 185 needs both), nor name `SENTRY_ORG`, `SENTRY_PROJECT` and `WEBHOOK_RECEIVER_PASSWORD`. It asks for the first four and lists the last as optional |
| `set-production-schedules.ps1` 1 ("the eight QStash schedules") | changes | says a number that is no longer right: "each schedule of `qstashSchedules()`" |
| `tools/load/lib/target.js`, `run.js` 3, 64, `lib/k6.js` 218, `seed/*.ts` (`kind: 'local' \| 'staging'`), `scenarios/ingestion.js` 9-10 | changes | point 2 |
| `tools/ops/restore-drill.sh` 25-26, 225-235, 622 (`PREVIEW_PROJECT_REF`) | goes | it names a project that will not exist; the refusal of production by reference, `BOS_ENVIRONMENT=production` and the need for `--scratch` stay |
| `.env.example` 57, 64, 87, 91, 103; `apps/voice-agent/.env.example` 4 | changes | comments |
| `.claude/skills/migrate-hosted/SKILL.md` | goes (L7) | it migrates preview; production migrates by a release |

**Documents that say how things are** (each line made true; a step for preview goes, a shared step keeps production's half)

| Document | Lines on 23-12-2026 |
|---|---|
| [DEPLOY](../../runbooks/deploy.md) | 3, 8, 14-16, 23, 26-41, 43-94 (each Sentry rule "twice, once with each environment" becomes once), 97, 98, 104-107, 112, 115, 122, 124, 126, 133-135, 140-185, 205, 207, 217, 219-224, 251, 272-277 |
| [The design](../../03-roadmap-appendix/new-deployment.md) | 12, 19-24, 31, 73-79, 88, 93-94, 97-103, 131; §5 (105-120) becomes "The first release's checks" and points to point 3's table in DEPLOY |
| [cutover](../../runbooks/cutover.md) | 3, 7, 9, 27-30, 34-42, 45 (the words only; G7 owns the plan) |
| [INCIDENTS](../../runbooks/incidents.md) | 3, 14, 69, 71, 94-97, 109 |
| [exit-gate-actions](../../13-client-packs/exit-gate-actions.md) | 5, 32, 33, 41, 44, 45, 58, 81, 117, 142, 202, 224 |
| [pentest-scope](../../13-client-packs/pentest-scope.md) | 3, 16-19, 24, 28, 33, 39-62, 67, 79, 88, 94-98 |
| [load-test](../../04-architecture-appendix/load-test.md) | 3-9, 25-88 |
| [accounts](../../runbooks/accounts.md), [files-setup](../../runbooks/files-setup.md) | 3, 8, 12, 14, 25, 50, 65; and 3, 5, 7-8, 22, 33, 38, 48, 58 |
| Other runbooks | [slice-integration](../../runbooks/slice-integration.md) 70; [tooling](../../runbooks/tooling.md) 33-34 |
| Numbered documents | [00](../../00-start-here.md) 7; [BLUEPRINT](../../01-blueprint.md) 10, 288, 429, 558; [PRD](../../02-prd.md) 271; [ARCHITECTURE](../../04-architecture.md) 5, 348; [DATABASE](../../05-database.md) 1041, 1057, 1060; [API](../../06-api.md) 179; [SECURITY](../../07-security.md) 92, 616, 620; [TESTING](../../09-testing.md) 206-208 |
| Phase designs | [phase7](../../03-roadmap-appendix/phase7.md) 10, 15, 24, 35, 40; [phase3](../../03-roadmap-appendix/phase3.md) 315 |
| Appendix | `asvs-l2.md` 320, 328; `restore-drill.md` 15; `exotel.md` 70-71; `field.md` 57, 65-66; `finance.md` 101; `import-scale.md` 64; `stock.md` 35, 37; `tally.md` 23, 26; `voice.md` 30, 105; `webhooks.md` 101-105; `readme.md` 5, 23 |
| Client packs | `readme.md` 22; `wireframe-review.md` 8-9; `vendor-quotes.md` 64 |
| [ADR 0022](../../adr/0022-amplify-hosting-mumbai.md) | 3, 11, 18, 22: a dated note under its status, "since 20-12-2026 there is no trial and no `preview`"; its text of 19-12-2026 stays |

**Stays, everywhere.** History: `CHANGELOG.md`, `docs/11-decisions.md`, `docs/14-reviews`, the run files, ADR 0002 and 0017, the migrations, `tools/pc-setup/claude-memory`. Other meanings of the words: an import's, a quote's, an order's and a design's *preview*; Exotel's *trial* account; the projects' *trial run*; `TALLY_CONNECTOR_DEV`; the copy lint's banned words; `.gitignore`'s `.vercel/`.

### 2. What the code becomes
1. **One hosted name (L1, lead to confirm).** `BOS_ENVIRONMENTS` is `['production']`; a hosted runtime with any other value refuses to start and says so. `local` keeps its meaning and its limits. Recommended over keeping `staging` "in case": an unused name keeps the softer rules (no Sentry, no backup check, mail to a log) reachable on a hosted site. Cost: a future second environment has to add its name again, in a reviewed change.
2. **`migrate.yml` keeps production alone.** The `environment` choice goes and the workflow has one job after the guard. The inputs `seed` and `rotate_passwords`, the guard, the tag check-out, the refusal before the first release and the concurrency group do not change. INCIDENTS and DEPLOY §5 lose `-f environment=…` in the same commit.
3. **The mark of the pre-launch project (L2, lead to confirm; needs O1).** Today `demoTarget()` refuses `BOS_ENVIRONMENT=production` and production's project by name, and `checkTarget()` refuses production's site. Once production is the only site, a name cannot tell the pre-launch project from the live one. So a hosted database takes made-up data only when it says so itself:
   - the owner runs one line in the pre-launch project's SQL editor: `comment on database postgres is 'shakti pre-launch: made-up data only';`. The live project never gets it, no migration, seed or script ever writes it, and a missing or different mark refuses;
   - a helper in `packages/db` reads it (`shobj_description`), so no new raw client leaves that package;
   - `demoTarget()` allows a database on this machine as today, or a hosted one when **all** hold: the project is named on the command line (`--pre-launch-ref`, in place of `--staging-ref`), every address is on that project, `BOS_ENVIRONMENT` is not set to `production` in the shell (so an environment file copied whole from production is still refused), and the mark is read. `PRODUCTION_PROJECT_REF` is still refused by name wherever it is set, and is required once the live project exists;
   - the loader says the project's reference and the mark before it writes, and a wrong one stops with nothing written.

   Alternative: a row in a settings table. Not chosen: it needs a migration, and a restored copy would carry it into another project.
4. **The load test's target (O2).** `target.js` allows a `next start` on this machine as today and one hosted address, `https://shaktiprime.com`; every other name under the domain and the hosting's default addresses stay refused. A run against it needs an accounts file made **after** the mark was read. The seed writes into the file the project's reference, the site and the time it was made; `run.js` stops before its first scenario when the file is older than 12 hours, names another site, or its first session is refused by the site. After the clean start each of the three stops it: no file can be made (no mark), an old one is out of date, and its sessions are unknown to the new database. k6's `blockHostnames` keeps the other names. The files bucket becomes production's, `shakti-prime-production-files`.
   - `load-test.yml`: the input `site` goes (the address is written in the file); the GitHub environment is `load-test`, with the owner as reviewer and `main` only, made for the test and deleted after it with its one secret. Ingestion stays refused on a hosted site.
   - This loosens a guard that says "never production, no flag". It is built only on the owner's O2, and the builder says so at the top of the report.
5. **One test that keeps it so.** A new `apps/web/src/one-environment.test.ts` reads the living files (the tables of point 1, without the history) and fails on the exact strings of a dropped environment: `preview.shaktiprime.com`, `shakti-prime-preview`, `shakti-prime-trial`, `load-test-preview`, `--env preview`, `-Environment preview`, `environment=preview`, `BOS_ENVIRONMENT=staging`, `BOS_ENVIRONMENT=dev`, `(staging)` in a Sentry rule's name. Never the bare word *preview*. If Turbo would replay it from the cache after a change to a document, say in the report which files its inputs lack: `turbo.json` is a checks file and is changed only if there is no other way.
6. **Not built here:** a screen, a command, a table or a migration. If one seems needed, stop and report.

### 3. The order to go live, and where every check goes
Every stage waits for the one before. The owner gives a go-ahead for each; the lead prepares, reads back and records. The builder writes this into DEPLOY as "Before the group uses production", with a page for the results, `first-release.md` in the architecture appendix (in place of the trial's `amplify-trial.md`), its fields empty and each saying "not run yet". **(L4, lead to confirm: the order)**

| Stage | What happens | On what data | Who |
|---|---|---|---|
| 1 Set-up | point 5, steps 1 to 6 | none | owner; the lead reads back |
| 2 First release | point 5, steps 7 to 9 | the seed's reference data | owner approves |
| 3 The trial's checks | the table below, the same day; the EC2 fallback is decided here (O6) | generated files, one made-up customer | owner in the consoles, lead reads |
| 4 The first copy and the restore drill; the live AI check | the backup login, a copy by hand, the drill on a scratch project; `ANTHROPIC_API_KEY`, the first *Agent evals* run; `feat/ai-held` merged and released | made-up | owner runs; lead records |
| 5 Demo data, screen review, UAT | one account per role; the seven UAT sheets; the stock-audit rehearsal; the cutover's first rehearsal with anonymised copies; the vendors' test accounts (O9) | made-up or anonymised | the group's testers per role (O4); the lead developer |
| 6 The load test | with production's plans (O8); outside UAT's hours | the load seed, on the pre-launch project | owner approves each run |
| 7 The pentest | after UAT's and the load test's fixes are released, so the auditor tests what goes live; fixes, a release, the retest | made-up | the auditor; owner; lead answers |
| 8 The clean start | point 4 | none | owner; the lead reads back |
| 9 Go-live | the real set-up, the rehearsal with the real files, the go or no-go, the weekend: [cutover](../../runbooks/cutover.md) and G7 | real | cutover lead, data owner |

**The load test never runs while testers or the auditor are on the site,** no release is started during either, and the pentest keeps its pace limit and its ban on denial of service.

**Each check preview would have made**

| Check | Its old place | Its place now | Passes when | Again on the live project |
|---|---|---|---|---|
| Start-up with the secret, and refusal without the role's read | the trial, [design §5](../../03-roadmap-appendix/new-deployment.md#5-the-trial-nd5) | stage 3 | the instance starts; with the read taken from the role a new start refuses; the read is put back | start-up only |
| `after()` | the trial | stage 3 | the sign-in mail and an error report arrive after the response | no |
| Chromium | the trial | stage 3 | a quotation prints with the expected pages | one print |
| OCR | the trial, DEPLOY §2 step 10 | stage 3 | a generated card is stored masked, then removed (never a real document) | no |
| Request id; the runtime marker | the trial | stage 3 | a log line carries CloudFront's id and a caller's own is not taken; whether `AWS_LAMBDA_FUNCTION_NAME` is set is written down | no |
| The visitor's address | the trial | stage 3 | what `X-Forwarded-For` holds is written down; a chain opens ND6 **before UAT**, since the sign-in caps count by it | no |
| Build and deploy time and cost | the trial | stage 2 | written down | no |
| A changed secret picked up without a new build | the trial, STATUS's row of ND4's M2 | stage 3 | the console starts the current deployment again; if it cannot, the follow-up for `release.yml` is opened | no |
| A rollback in the console | none was planned | stage 3, on the second release | the earlier deployment serves, then the newer one again | no |
| Source maps against the JavaScript budget | the first release | stage 2 | `pnpm --filter web js-budget` on that build | no |
| Direct database port closed, TLS required | STATUS, SR1-M4 | stage 1 | the lead's written steps read back | yes |
| The five database jobs; the schedules; the uptime and cron monitors | preview, then production | stage 2 | DEPLOY §2 steps 5 and 6, §1 step 8 | jobs and schedules, yes |
| The webhook, dial and screen-pop measures, voice delay (G2, V1), consent routing | staging, the sandboxes | stage 5, with the vendors' test accounts (O9) | each page's own limits | no |
| The field app and the photo and map measures (G4, G5) | preview | stage 5, with the `internal` build | the same | no |
| First live eval run | preview's key | stage 4, on GitHub: it needs no hosted site | *Agent evals* passes on `main` | no |
| A migration tried on a copy of preview | exit-gate-actions §3, DATABASE §8 item 5 | point 6: a copy of production on a scratch project | the release's migrations run on it | from go-live on |

No check is dropped. **None of them can be done safely on the live project once it holds real rows:** the load test, the pentest, demo data and UAT belong to stages 5 to 7 only. If one has to be repeated after go-live, it needs a decision of the owner's first, since no place for it is planned.

### 4. The clean start: how production is emptied
**Recommended (O1): production is not emptied; its database is replaced once.** The alternatives:

| | How | Safe against running after real data? | Cost |
|---|---|---|---|
| **A. A new, empty project (recommended)** | the environment's values name a new Supabase project; the next release migrates, seeds and serves it | yes: no step deletes a row, and pointing back undoes it | the owner's set-up of one more project and a second project's price while both exist |
| B. A copy of the empty database put back over it | DATABASE §10, *Putting a copy back over production* | no: the same command after go-live wipes real work and cannot be undone; copies are kept about a day, so the empty one is gone by then, and migrations have moved on | a restore under a freeze |
| C. A script that deletes the made-up rows | new code | no: the ledgers refuse deletion by design, and a tool that could do it would stay a danger for ever | never built |
| D. Keep the made-up data | nothing | nothing is deleted | false customers, stock and activity in the group's figures for good |

**The steps of A,** which the builder writes into DEPLOY as "The clean start (once, before the first real row)". Each is the owner's, the lead reading back:
1. The retest is closed, UAT signed, the load test's results recorded. The lead reads the live project: no customer, no lead, no mark.
2. QStash: every schedule paused, the queue empty, the dead letters cleared, so no old event reaches the new database.
3. **While the site still serves the pre-launch project:** the bucket `shakti-prime-production-files` is emptied by hand in the S3 console. This is the one step that deletes, it is done now or never: if it is missed, the made-up files stay (nothing in the new database points at them) and nobody empties the bucket later, since files have no other copy.
4. New values: the live project's (`SUPABASE_PROJECT_REF`, the migrator's address, new role passwords, the certificate, the pool addresses, `SUPABASE_URL` and its public key), a new Upstash Redis database, a new `BETTER_AUTH_SECRET`, new field app keys, the backup stack's `ProjectRef`; the vendors' test values taken out. `set-production-secrets.ps1` sets them.
5. A release, as in point 5 steps 7 to 9. It must carry a commit newer than the one served: with the same commit, *Production serves this commit* is true before the new deployment is live, so the owner would have to read the deployment's time in Amplify.
6. Checks: ready answers 200; the five database jobs; the first Executive; the backup login and a copy by hand; one print and one upload; every schedule started again; customers, leads and files count 0. The lead checks that the demo loader refuses the live project.
7. Every note of a copy made before this day is struck out in the record: a pre-launch copy is never put back over the live project.
8. The pre-launch project is deleted by the owner after the go-live sign-off. This cannot be undone.

**Undo:** until the first real row, the old values are put back and released again. From the first real row on there is no way back to the pre-launch project, and the section is taken out of DEPLOY (a STATUS row for the lead, closed by G7's sign-off).

### 5. The first release, step by step
The lead approves no run, makes no tag and changes no environment, secret or ruleset (DECISIONS, 17-10-2026). DEPLOY §1 keeps its step numbers and loses preview's half; it says at its top that step 4 a to c, the GitHub environment and its reading back, is done before anything else ([STATUS](../../10-status.md#hosted-environments)). In DEPLOY §2, steps 2 to 4, preview's today, become the three things before a release (the lead's note, the copy by hand, the owner's go), so steps 5 to 10 keep the numbers other pages cite.

| # | Who | What | What they see | Stop | Undo |
|---|---|---|---|---|---|
| 1 | Owner | GitHub: **New environment** `production`; the owner as required reviewer, no bypass, the one branch `main`, no tag rule (DEPLOY §1 step 4 a and b). It does not exist today | the environment's page | — | delete the environment |
| 2 | Lead | reads it back with DEPLOY's two `gh api` reads; no secret goes in before that | reviewer and the one branch | a wrong reading stops here | — |
| 3 | Owner | the accounts, each on a go-ahead: Supabase (the pre-launch project, then its mark, point 2), Upstash, Turnstile, Sentry | each service's page | before any of them | close the account or project |
| 4 | Owner | AWS: the files, app and backup stacks; the Amplify app with one environment, its role, the domain and its records. The backup stack comes before the release, since production does not start without `BACKUP_BUCKET` | `CREATE_COMPLETE`, the certificate issued | before any stack | delete the stack; the buckets, keys and the secret are kept on purpose and removed by hand |
| 5 | Owner | the values, with `set-production-secrets.ps1` | its read-back, corrected (point 1) | any part | run the part again |
| 6 | Lead | reads: the environment's settings again, CI green on `main`'s newest commit, `release.yml` unchanged since the last `checks-ok` | a short note to the owner: the commit and what it migrates | the owner does not start | — |
| 7 | Owner | **Run workflow** on `main`; *Ready to release*, then the first approval (*Production's variables*) | *Review deployments* | not approving, rejecting, cancelling | nothing changed |
| 8 | Owner | the second approval: *Build, then migrate production* | the build, then the migrations, `db:verify`, the seed | **the last stop before the database changes is not giving this approval;** a failed build also leaves it as it was | migrations are not undone; on the pre-launch project a new project is the way back |
| 9 | Owner | the third approval: *Deploy production*; the workflow, not a person, makes the tag `release-<n>` | the site names the commit and answers ready | not approving: the old commit stays served, or none on the first release | on the first release there is no earlier deployment: the fix is the next release |
| 10 | Owner, then lead | the schedules, the first Executive, the backup login, a copy by hand, the Sentry monitors; the lead reads them back and records them | DEPLOY §2 step 10, *After the first release* | each on its own | each on its own |

**Cannot be undone:** a migration (only a copy put back, with the work since lost), a copy put back over production, an emptied bucket, a deleted project, mail that was sent, a published release tag (which nobody moves or reuses).

### 6. A release that goes wrong
**Who decides:** the owner. The lead says what it reads and what it recommends; a rollback is the owner's, in the Amplify console.

| It stops at | Production | What to do |
|---|---|---|
| *Ready to release*, *Production's variables*, the install or the build | unchanged, its database too | fix, start a new release |
| The migrations | unchanged: they run in one transaction | a new migration, merged, released; never an edited one |
| `db:verify` or the seed | migrated, serving the earlier commit | read the log ([INCIDENTS §3](../../runbooks/incidents.md#3-a-migration-failed)); re-run the failed job |
| The deploy | migrated, serving the earlier commit, which expand/contract allows | re-run the failed job within a day, while the build is kept, or start a new release |
| *Serves this commit* or *Is ready* | may serve the new commit, badly | roll back in Amplify at once, then find out |
| Nothing, and a fault shows later | serves the new commit | roll back in Amplify; the fix is a new release |

- **A migration does not go back.** Rolling the app back leaves the database, so the older code must run on it: a column is dropped in a later release than the code that stopped reading it (DATABASE §8 item 4). The lead's note of step 6 names every migration that drops, renames or rewrites rows; such a release is started outside office hours **(lead to confirm)**.
- **When data is damaged,** the ways back are a copy put back over production (everything since the copy is lost, and it cannot be undone) and Supabase's daily backup, 7 days. The owner decides, after the lead has shown the damage and what would be lost, and after the drill's command has worked on a scratch project.
- **The copy before each release (L3, lead to confirm; O10).** Today no step of `release.yml` takes or asks for a copy; the newest can be about 7 hours old. Recommended: the owner starts one by hand (CodeBuild › **Start build**) and pastes its last line, `Kept <key>, version … (SHA-256 …)`, into a new required input `backup` of the release. *Ready to release* checks its form and that the time in the key is under two hours old, and writes it into the run's summary; `none` is accepted only while no `release-*` tag exists. It proves that somebody looked, not that the copy can be restored. No AWS right is added. Cost: one more step before every release. Alternatives: the rule in DEPLOY alone (nothing enforces it), or the workflow starting the copy itself (the deploy role would need new rights on the backup: not recommended).
- **A restore that has been tried once:** stage 4's drill on the pre-launch project, then by the quarter as today. No release after go-live before it has passed. No drill has ever run on a hosted copy (STATUS).
- **A migration tried first (L5, lead to confirm).** In place of "a copy of preview": from go-live on, a release whose migration drops, renames or rewrites rows of a table in use is first run on a scratch project restored from the newest copy with the drill's script, by the owner; the scratch project is deleted the same day, since it holds real data. Other releases rely on CI's fresh databases. Cost: one restore for each such release.

### 7. The checks files, for the owner
`checks-ok` is the owner's, after reading. The builder puts this table into the pull request's description with the final line counts, keeps these files in commits of their own and changes nothing else in them.

| File | The change in one line | Look for |
|---|---|---|
| `.github/workflows/migrate.yml` | preview's choice and job are gone | the production job, its environment, its tag check and its concurrency group are the same lines as before |
| `.github/workflows/load-test.yml` | goes to `https://shaktiprime.com` only, in the environment `load-test` | `main` only, the environment named, ingestion refused, no other secret than the accounts file |
| `.github/workflows/release.yml` (only with L3) | one input, `backup`, and one check in *Ready to release* | no other job, permission, environment or step changed; the input is read through `env:`, never written into a script |
| `.github/actions/migrate-database/action.yml` | one description | nothing else |
| `.github/pull_request_template.md` | one line | nothing else |

No `package.json` script, `turbo.json`, lint, test or lockfile setting is meant to change. If one has to, the builder stops at the early check and says why.

### 8. The owner's choices
Each is **(owner)**. The recommendation stands as a proposal until the owner answers.

| # | Question | Recommended | Its cost |
|---|---|---|---|
| O1 | How is production emptied after the tests? | A, the clean start on a new project (point 4) | one more project to set up, and its price while both exist |
| O2 | The load test on production? | Yes, on the pre-launch project only, behind the mark, before the pentest; never on the live project | a guard that says "never production" is replaced by a narrower one. Otherwise: a hosted site made for a few days (against 20-12-2026), or on a developer's machine only, which says nothing about Amplify and Supabase |
| O3 | The pentest on production? | Yes, on the pre-launch project, the retest too, before the clean start | go-live waits for the auditor's retest. Otherwise: after go-live on real data (not recommended), or a site made for it |
| O4 | "Before any of the group's staff use it", while UAT's testers are the group's staff | Read "use" as working in it: named testers sign in at stage 5, on made-up data | the testers are told that nothing they enter is kept |
| O5 | Point-in-time recovery: bought (27-11-2026) or not (11-12-2026)? | Not, as decided last; phase 7's design, the drill's page and G7's brief are corrected | up to about 7 hours of work can be lost |
| O6 | When is the EC2 fallback decided, now that no trial decides it? | At the end of stage 3, before any tester signs in | if Amplify fails there, go-live waits for another build of the hosting |
| O7 | "Different accounts" (17-12-2026), while the Supabase organisation and the AWS account with SES's identity were kept | Use the kept ones: SES's identity and its production access are there | the new deployment shares an account with the old one's remains |
| O8 | From when are Amplify Pro and Supabase's Small compute paid? | From stage 5 (UAT is staff; a load test on smaller plans measures the wrong thing) | the monthly plan prices ([accounts](../../runbooks/accounts.md#productions-stack-and-monthly-budget)) start some weeks before go-live |
| O9 | The vendors' test accounts (Exotel, WhatsApp, LiveKit) on production, which phase 2's question 13 left unset until the final phase | Yes, in stages 5 to 7, taken out at the clean start; the live values at go-live | the group's accounts are needed earlier |
| O10 | A copy by hand before every release | Yes (point 6) | one more step before every release |

**For the lead:** L1 one hosted name; L2 the mark; L3 the input `backup`; L4 the order of the stages; L5 a scratch copy for a migration that rewrites rows; L6 the field app's test build named `internal` (cost: one word in the pilot's steps; keeping the name `preview` would need an exception in point 2's test); L7 the skill `migrate-hosted` deleted, with its lines in `CLAUDE.md` and DEPLOY (cost: a rotation run is read from DEPLOY §5 alone). Recommended: yes to each.

### 9. Decisions that disagree
Quoted for the lead and the owner, with the line on 23-12-2026 after each document's name ("DECISIONS 30" is line 30 of `docs/11-decisions.md`); the builder settles none of them. `CLAUDE.md`, `docs/10-status.md` and `docs/11-decisions.md` are the lead's to change.

| # | One says | The other says | What the brief assumes |
|---|---|---|---|
| 1 | `CLAUDE.md` 17: "no account of it is opened before the owner's go-ahead, **the trial first**"; the same in DEPLOY 3, accounts 3, the design's §5, ADR 0022 | DECISIONS 30 (20-12-2026): "There is **no trial on Amplify** (ND5 is dropped)"; 12: "as production alone: no trial, dev, staging or preview" | the later: no trial. The lead changes `CLAUDE.md` |
| 2 | DECISIONS 39 (19-12-2026): "one EC2 server in Mumbai is the fallback **if the Amplify trial fails**"; 16 keeps the fallback | DECISIONS 30: no trial | O6 |
| 3 | DECISIONS 37 (20-12-2026): "the release **and the preview build** run it with `pnpm exec adapter-nextjs build`" | DECISIONS 30, the same day: no preview | the release alone |
| 4 | DECISIONS 40 (17-12-2026) keeps "the empty Supabase organisation" and "SES's verified identity" | DECISIONS 41, the same day: "in **different accounts**, and new deployments start from nothing there" | O7 |
| 5 | DECISIONS 83 (27-11-2026) and phase 7 §2: load tests "on staging"; `load-test.md` and `target.js`: never production | DECISIONS 30: "the pentest, UAT and **load test on production**" | O2 |
| 6 | `pentest-scope.md` 16 "**Preview only**"; its §5, production: "no request of any kind" | DECISIONS 30 | O3 |
| 7 | phase 7 §2 question 2: "**Decided: (a)** buy Supabase's point-in-time recovery"; G7's brief lists it | DECISIONS 45 (11-12-2026): "Production keeps **no point-in-time recovery**" | O5 |
| 8 | DECISIONS 30: "before any of the group's staff use it", with UAT in the same sentence | UAT's testers are the group's staff | O4 |
| 9 | DEPLOY 32: "`production` exists already"; accounts 50 the same | DECISIONS 34 (20-12-2026): every environment deleted, "`production`, which DEPLOY's first step makes again" | it does not exist: point 5 step 1 |
| 10 | DEPLOY 140: "Always preview first"; 217: "once preview serves the commit to release" | `release.yml` 3-7: "There is no other environment on the way"; DECISIONS 30 | CI, then production |
| 11 | BLUEPRINT 288, SECURITY 616, cutover 7: preview holds made-up data only, "A real customer file never goes to preview" | no preview | the rule moves to the pre-launch project, word for word |
| 12 | push plan, step 5, tier **B**; STATUS 48: G7 waits for "CL1 included" | this header, tier **A**; G7's brief, point 0: CL1 is not waited for | tier A; not waiting |

DECISIONS 22 (23-12-2026) agrees with 30: "production only after all of it", and "no check, budget or rule is skipped or weakened to save time".

### 10. Assumptions to check
None of these is shown by the repository. Each is checked against the service's own documentation before the step that rests on it, and DEPLOY says so until it is.
- **GitHub:** an approval is asked for each of the release's three jobs (DEPLOY already says the first release confirms the count); rejecting one leaves the later jobs unrun.
- **Amplify:** the domain can be connected before the first deployment; how many earlier deployments are kept, and what the way back is called; whether the current deployment can be started again with a changed secret; whether Basic allows what stages 2 to 4 need.
- **Supabase:** the `postgres` role may set the database's comment, and a restored copy does not carry it; the price of a second project in the organisation; what remains of its backups after a project is deleted.
- **Upstash:** pausing every schedule, and seeing that the queue is empty.
- **AWS:** emptying a versioned bucket in the console removes every version.
- **Every vendor's rules on load tests and pentests,** read before stages 6 and 7: the auditor for the pentest (`pentest-scope.md` §8), the lead for the load test.
- **SES:** whether demo, load or test accounts at made-up addresses are ever sent mail; a bounce counts against the group's own domain. The builder reads the loaders and reports which address each uses.

### Early check (Tier A)
There is no schema, migration or command here. The first layer is the guards: commit in this order, then push `report: production-only early check` and stop. The documents come after the lead has read the diff.
1. **The tests first, failing:** `release-workflows.test.ts` (`migrate.yml` offers no environment and its production job is unchanged; `load-test.yml` names one address and the environment `load-test`; with L3, the forms of `backup` accepted and refused); `deps.test.ts` (a hosted runtime called `staging`, `dev` or nothing refuses to start; `production` starts; `local` as before); `demo-data-target.test.ts` (no mark, a wrong mark, another project, production's name and `BOS_ENVIRONMENT=production` each refused; the marked project and this machine allowed); `target.test.mjs` and `guard.test.mjs` (an old file, a file without the project, a refused session, another name under the domain); `infra-template.test.ts` (one environment); `one-environment.test.ts` over the code.
2. **Then the change:** the workflows in commits of their own, the app's guards, the scripts, the tools.
3. **Tests removed with what they tested** (preview's job in `release-workflows.test.ts` 148-243, the sampling cases of `sentry-scrub.test.ts` 281-334) are listed one by one in the report with the test that covers the rule now. No other test is deleted or loosened.

### Files owned
- `.github/workflows/migrate.yml`, `load-test.yml`, `release.yml` (the input alone), `.github/actions/migrate-database/action.yml`, `.github/pull_request_template.md`.
- `infra/aws/app.yaml`, `files.yaml`, and `backups.yaml`'s description; `tools/secrets`; `tools/load`; `tools/ops/restore-drill.sh` and its test (that one variable); `apps/web/amplify.jsonc`; `apps/field/eas.json`; `.env.example` and `apps/voice-agent/.env.example` (comments); `.claude/skills/migrate-hosted`.
- In `apps/web`: `src/auth/deps.ts`; `src/workers/qstash-schedules.ts` (the environments alone) and `backup-age.ts` (comments); `src/observability/sentry-options.ts` and `check-ins.ts` (comments); `src/integrations/dnd/registry.ts`; `scripts/qstash-schedule.ts`, `demo-data-target.ts`, `demo-data.ts`, `stock-audit-rehearsal.ts` and the measures' wording; `src/release-workflows.test.ts`, the new `src/one-environment.test.ts`, and the tests of each.
- In `packages`: the helper that reads the mark in `packages/db/src` with its test; the comments in `packages/domain/src/ports/dnd.ts`, `packages/contracts/src/api/health.ts` and the sample names in `api/fixtures.ts`.
- The documents of point 1's table, and the new page `first-release.md` in `docs/04-architecture-appendix`, with its row in that folder's readme.

### Do not touch
- `docs/10-status.md`, `docs/11-decisions.md`, `CHANGELOG.md`, `CLAUDE.md`, `AGENTS.md`: the report gives the lead the exact lines to change, `CLAUDE.md` 17 first.
- G7's: the plan, roles and hours of `cutover.md`, `parallel-run.md`, the UAT sheets, its new sections of exit-gate-actions and INCIDENTS. **Keep every schedule id, every alert name and the numbering of DEPLOY §1 step 8 and §2 step 6,** which G7's test reads. The report lists the lines of G7's brief this slice makes untrue (its points 2, 3, 4 and 12, and the anchor of cutover §2.1).
- Every AI agent file (`agent-defaults.ts`, the prompts, models, eval sets); `ci.yml`, `automerge.yml`, `agent-evals.yml`, `tally-connector-release.yml`, `audit.yml`.
- Any migration, table, policy, command, permission, screen or message; the backup's schedule, lock and retention; `restore-drill.sh`'s refusal of production.
- History, wherever it is. Any GitHub setting, environment, secret, tag or hosted service.

### Review checklist
**The guards**
- [ ] No workflow, script or test reaches a hosted database or site but `migrate.yml` (production), `release.yml` and `load-test.yml`; each still starts by hand, from `main`, in a GitHub environment that asks the owner.
- [ ] `migrate.yml`'s production job and `release.yml`'s jobs, permissions and environments are line for line what they were, but for the change of point 7.
- [ ] A typed input reaches a shell through `env:` only, and its form is checked before use.
- [ ] A hosted runtime with any name but `production` refuses to start; nothing production required before is now optional.
- [ ] Made-up data reaches a hosted database only with the mark, the project named and every address on it. No mark, an unreadable one or a lost connection refuses. Nothing in the repository writes the mark.
- [ ] The load run stops before its first scenario with an old file, a file for another project or a refused session; ingestion is still refused on a hosted site.
- [ ] No code, script or step in the repository can empty, truncate or replace production's database, and no document gives a command for it outside DATABASE §10.
- [ ] No test is skipped or loosened; each removed test is in the report with what covers its rule now.

**The documents**
- [ ] The search of point 1 is run again: every hit is changed, or stays for a reason in the table; the history is untouched.
- [ ] Every check of point 3 has a place, a role, its data and a pass line in DEPLOY and `first-release.md`; nothing reads as already run.
- [ ] The clean start is in DEPLOY as a one-time section, its single deleting step comes before the switch, and its undo ends at the first real row.
- [ ] Each step of the first release says who acts, where it stops and how it is undone; those that cannot be undone say so.
- [ ] DEPLOY starts with the GitHub environment (the owner as reviewer, `main` only, read back before any secret).
- [ ] The lead approves nothing, tags nothing and changes no setting, in any step.
- [ ] Every schedule id, alert name and heading that another page or G7's test reads still exists; `check-doc-links.py` passes.
- [ ] No secret, account number, project reference or person's name is in any file; roles only. Every word is plain English.
- [ ] An answer of the owner's is quoted with its date; where there is none, the text says the choice is open.

**The pull request**
- [ ] The checks files are in commits of their own, and the description carries point 7's table with the final line counts.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: production-only <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: production-only blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Built beside you
Nothing is built beside this slice: it changes what every other one stands on. In the queue around it:

| Slice | Branch | Its place |
|---|---|---|
| Every open slice of the push (the visual ones, the `fu-*` ones) | `feat/vs-*`, `fix/fu-*` | merged before the build lane opens (point 0) |
| The merge workflow's lockfile rule | `fix/fu-lockfile-judged` | merged first: it owns `automerge.yml`, and its rules judge this slice's checks files |
| CL1, the client's answers | none yet | whenever they come; not waited for (lead to confirm) |
| The held AI change | `feat/ai-held` | after `ANTHROPIC_API_KEY` is set at production's set-up; it takes the comment in `agent-defaults.ts` |
| G7, the go-live pack | `feat/g7-go-live` | after this slice; the lead corrects its brief first (preview, staging, point-in-time recovery) |
| ND6, the visitor's address | none | only if stage 3 finds a chain |

## Report

### 24-12-2026, the lead's answers

Read whole: this is how we go live. L1 to L7: yes to each, as recommended. Point 0: CL1 is not waited for, as the owner's plan has it ("whenever the client's answers arrive"). Point 6's release outside office hours for a migration that drops, renames or rewrites rows: yes. Point 9's lines in `CLAUDE.md`, STATUS and DECISIONS are the lead's, with the day's documents.
O1 to O10 are with the owner; nothing of O1 to O3 is built before the owner's answer.

### 24-12-2026, the owner decides O1, and what it changes

**The owner, 24-12-2026:** production is the only environment and has one database, never a second project. All testing happens on it, and then every made-up record is cleaned out, so that the group starts fresh. This takes the place of alternative A in point 4 and of every line that names a *live project*.

**How it is built, so that it can never run on real work (the lead):**
1. **The clean start empties the whole database in place:** in the same project, everything the app has made is dropped, and the migrations and the seed run again, as on the first day. It is not a script that deletes rows by choice: the ledgers refuse that by design, and a row picked wrongly would stay or go unseen. After it nothing made-up can be left, accounts of testers among it.
2. **The mark of point 2.3 is what allows it.** The owner sets it by hand on the empty database on the first day. The clean start refuses without it, removes it as its last step, and nothing in the repository can set it. So once the group has started, neither the clean start, nor the demo data, nor the load test can run again.
3. **It refuses besides:** while the site serves (the app is put on its maintenance answer first), without a copy made within the hour and named by its key, without the project's reference typed by the owner, and when a mark of go-live stands. It says first how many customers, leads, orders, payments and files it will remove, and by whom the last ones were made.
4. **What goes with it, in order:** the schedules paused and the queue emptied, the files bucket emptied, the Redis store emptied, new secrets for sign-in and the field app (every tester's session and phone ends), the vendors' test values taken out, the copies of the test time deleted or struck out in the record.
5. **The owner runs it once;** the lead prepares and reads back: migrations and seed as expected, no customer, no lead, no file, no person but the first Executive, the mark gone, each of the three tools refusing. The code of the clean start is taken out of the repository with the first release after it.
6. **Its rehearsal** runs on the local Postgres and in CI: a database with demo, load and test rows, emptied, compared table by table with a fresh one; and each refusal of 2 and 3.

`O2` to `O10` wait for the owner's word; what they say of the *live project* is read as "after the clean start".

### 24-12-2026, the owner: O2 to O10 as recommended

All as advised, read with one database (above): the load test and the pentest on production behind the mark, before the clean start; named testers of the group on made-up data; no point-in-time recovery; the EC2 fallback decided at the end of stage 3; the kept accounts; Amplify Pro and Small compute from stage 5; the vendors' test accounts in stages 5 to 7; a copy by hand before every release. Rows in DECISIONS, 24-12-2026. Nothing is open for the build but that every other slice merges first.

### 24-12-2026, the lead: the code opens now, the documents at the end

The areas are still merging, but nothing they touch is here, so this slice is built in two halves:

**Now (part one):** section 2, points 1 to 5, with the early check of its own section; and **the clean start** as the owner's decision and the lead's six points above say it: the tool, the mark, every refusal, what goes with it in its order, and its rehearsal on the local Postgres and in CI. It is the one tool that can empty the group's database, so the refusals are built and tested first, each alone and each in the wrong order: no mark; the site still serving; no copy within the hour, or one whose key does not open; another project's reference; a mark of go-live; two people at once; the tool stopped in the middle (the site must stay shut, and a second run must end it). It says what it would remove before it asks, by number and by the last person who made one. Nothing in the repository, no workflow and no secret of CI can set the mark or start it by itself.
**At the end (part two):** the documents of section 1, and what the last merges bring.

A change to a workflow is in commits of its own, for the owner's `checks-ok`. No hosted service is touched. Take `main` in first. `report: production-only early check` with part one's refusals and their tests, then `report: production-only part one`.

### 24-12-2026, seat 12 (lane 962): part one, early check

#### The clean start's shape, decided before the code
**Where it lives.** `packages/db/src/clean-start/`, a folder that nothing else imports, so the first release after the clean start can delete it whole. The mark's reader is outside it (`packages/db/src/database-marks.ts`), because the demo data and the load test need it too. The raw database client stays inside `packages/db`.

**How it is started.** By the owner, in a terminal, by typing. It takes no argument and has no "yes" switch; it has no `package.json` script, no workflow and no variable that starts it. At this stage it has **no command at all, and the part that empties has no code**: the order takes it as a port (`CleanStartWork`), and only the tests' stand-in fills it. So nothing in this commit can empty a database.

**What it reads.** The environment of its own shell (`DATABASE_URL_MIGRATOR`, `DATABASE_CA_CERT`; never a `.env` file), what is typed, the database's own marks and clock, the site's health address, and the copy itself. No clock but the database's is believed.

**Its order.**
1. *Who starts it:* a person at a terminal; no sign of CI, a hosted runtime or an agent. Nothing is opened before this holds.
2. *The environment:* no `BOS_…` name and none of the app's settings (a whole file was copied), every database address readable and on one project, all of them on this machine or none. The transaction pooler (port 6543) is refused, with the words of what to use instead.
3. *The project's reference,* typed by the person and compared with every address. The tool never shows it.
4. *The database:* one session, proved by the same session number over two transactions, and in it a lock that a second person cannot take. A migration that runs at the same time refuses it too.
5. *The marks:* a mark of go-live is looked for first and refuses whatever else is there; then the pre-launch mark, letter for letter. After them, still before anything is asked:
   - *what is not the app's:* a schema, a login, a table, view, function or type in the app's schemas, or a scheduled job that is on no list refuses the run. "Everything the app has made" is what the migrations' own text creates by name (`known.ts`), and nothing else makes any; Supabase's own schemas and logins are a second list, and are neither counted, dropped nor barred;
   - *the rights:* the owner of every object that will be dropped, the right to make a schema and a table and to end other sessions are read in the catalogue; the mark is taken off and the logins are barred and let back in for real, with the run's own statements, inside a transaction that takes it back at once. No run can find out after the emptying that it may not.
6. *The site:* its health address must give the maintenance answer, made in the last minute. Any other answer, and none, counts as serving.
7. *The copy,* named by the line its build printed: there, opened, the same bytes, whole, of this database, started within the hour, and started after the last thing written.
8. *The count:* customers, leads, orders, payments, files, team members and every record together, with who made the last of each. Then the question; the answer has to repeat the number.
9. *Everything once more:* 5, 6, the copy's age and the count. A changed count is shown and asked again, three times at most.
10. **The emptying, one transaction:** the lock, the marks and the count again with every table locked; then the app's logins are barred (`nologin`), everything is dropped, and the mark is replaced by a note that a clean start is under way, with the copy's name. All of it or none.
11. The sessions still open for the app's logins are ended.
12. The migrations, then the seed, as on the first day.
13. **The end, one transaction:** the database is as on the first day and the site is still shut; the note is taken off, and the logins may sign in again.

**Stopped in the middle.** Before 10 is committed nothing has changed. After it the app's logins cannot sign in, so the site stays shut even if somebody opens it, and only 13 gives them back. A second run reads the note, asks for the project, checks the marks, the lock and the site, and goes on from 10. It asks for no new copy (of an empty database it would be worth nothing) but **it refuses if the database holds one customer, lead, order, payment, file or person again**: somebody put a copy back, and a run that skips the copy must never remove records.

**Where it keeps this.** In the database's own comment, the place of the mark: it survives the emptying, changes in the same transaction as the emptying, comes back with no copy (the archive carries it, but only `pg_restore --create` writes it, and no document may use that), and leaves nothing behind.

**The mark of go-live** has a place of its own, the comment on the schema `public`, so the wrong mark set by hand on a live database does not take it away. A copy carries it, so a live database put back stays live. Any words there but PostgreSQL's own count as a mark of go-live.

**Two people at once:** the session's lock, then the same lock and the same session's number again inside each transaction, so a connection lost and made again in between cannot go on.

**What the tool does not do.** It never shuts or opens the site, never sets a mark, and touches nothing but the database. The schedules, the files bucket, the Redis store, the secrets and the vendors' values are the owner's steps around it, and come with the next stage.

#### What was built
Seat 12, Opus 5.6 at high, 24-12-2026 UTC, in the cloud. This is part one as far as the early check: the refusals, the mark with its reader, and the order that holds them.

**The seat session's three points** (one real session, the rights checked first, what is not the app's) are built in. They came from the seat session, not from the lead, whom the subject of `e8146d7f3` wrongly names: they are for the lead to confirm.

- `packages/db/src/database-marks.ts`: the pre-launch mark's words, the place of the mark of go-live, and their reader, for the clean start now and for the demo data and the load test next.
- `packages/db/src/clean-start/`: `refusal.ts` (every reason, in words that say what is so, what to do and what stands in the database), `starter.ts`, `address.ts`, `site.ts`, `copy.ts` with `copy-store.ts` and `pg-tools.ts`, `known.ts` (what the app has made), `database.ts` (session, lock, count, rights, logins, note) and `run.ts` (the order).
- `packages/db/src/project-address.ts`: what an address names, moved out of `demo-data-target.ts`, which now takes it from there; `login-roles.ts`, moved out of `migrate.ts`. Neither changes what those two do.
- `packages/contracts/src/api/health.ts`: `ClosedResponse`, the maintenance answer's exact form.

No migration, table, command, screen, workflow or other checks file changed. `packages/db/package.json` gained one line under `exports`.

#### The refusals: 40, each taken out once
Each stands in a test that runs the whole tool with everything else in order and checks that nothing was emptied; the pure parts have unit tests besides. For this table one line of the code let the refusal named pass, all else as it was, and the tests ran. Where another refusal stopped the run instead, two stand behind each other.

| | Refusal | The case | Tests that fail without it | What stopped the run instead |
|---|---|---|---|---|
| Who starts it | `no-person` | No person at a terminal: a pipe, a file, another program | 1 | `address-unreadable` |
|  | `automated` | A sign of CI, a build, a hosted runtime, a test run or an assistant (20 names), at a terminal too | 27 | nothing stopped it |
| The environment | `environment-named` | `BOS_ENVIRONMENT` set, whatever it says | 4 | `app-settings` |
|  | `app-settings` | A settings file copied whole; certificate checks switched off | 5 | nothing stopped it |
|  | `address-missing` | No database address | 1 | `database-unreadable` |
|  | `address-unreadable` | Not the owner's session address: two hosts, settings of its own, another login or server | 2 | nothing stopped it |
|  | `address-pooled` | The transaction pooler, port 6543 | 2 | `address-mixed`, `address-unreadable` |
|  | `address-mixed` | A local run that would reach a hosted address, a hosted run a local one | 2 | `address-unreadable`, nothing stopped it |
|  | `project-not-typed` | No reference typed | 2 | `project-differs` |
|  | `project-differs` | Mistyped, or not the project of every address | 5 | `database-unreadable`, `not-agreed`, nothing stopped it |
| The database | `database-unreadable` | Not reached, not signed in to, or an answer that failed | 1 | nothing stopped it |
|  | `not-the-owner` | A login that the policies hide rows from | 1 | `rights-missing` |
|  | `session-not-one` | Another session for each transaction | 1 | nothing stopped it (a unit test) |
|  | `rights-missing` | A right the run will need is not there | 3 | `database-unreadable` |
|  | `stranger` | Something neither the app nor Supabase made, also when it appears behind the question | 7 | `copy-incomplete`, `work-failed`, nothing stopped it |
|  | `not-the-app` | The app's tables are not there | 1 | `database-unreadable` |
|  | `someone-else` | Two people at once | 1 | `connection-changed` |
|  | `release-running` | A release migrates now | 1 | nothing stopped it |
|  | `connection-changed` | The connection was lost and made again behind the question | 1 | nothing stopped it |
|  | `database-busy` | Something holds a table | 1 | `database-unreadable` |
| The marks | `live` | A mark of go-live, the pre-launch mark beside it or not | 3 | `other-mark`, nothing stopped it |
|  | `no-mark` | No mark; a second run after the end | 3 | `other-mark` |
|  | `other-mark` | Another mark, a letter off, or a note that is not whole | 2 | `database-unreadable` |
| The site | `site-serves` | It serves: at the start, behind the question, before the end, or in one of three answers | 5 | `site-unreadable` |
|  | `site-unreadable` | An answer that cannot be read, is a minute old, or does not come | 1 | `site-serves` |
| The copy | `copy-not-named` | None named, or a line no copy printed | 1 | `work-failed` |
|  | `copy-too-old` | Kept or started over an hour ago, also when the hour passes behind the question | 2 | nothing stopped it |
|  | `copy-missing` | Not there | 1 | `work-failed` |
|  | `copy-does-not-open` | No right to it, a key that does not open, other bytes, damaged further in, from the future | 3 | `work-failed`, nothing stopped it |
|  | `copy-other-project` | Of another database | 1 | nothing stopped it |
|  | `copy-incomplete` | A table missing from it | 1 | nothing stopped it |
|  | `written-since-copy` | Something written after it was started | 2 | nothing stopped it |
|  | `tools-missing` | No PostgreSQL 17 tools | 1 | nothing stopped it |
| The question | `not-agreed` | Any words but the ones asked for | 1 | nothing stopped it |
|  | `still-changing` | The numbers changed three times | 1 | `other-mark` |
| In the middle and at the end | `records-came-back` | A second run finds records: a copy was put back | 1 | nothing stopped it |
|  | `records-left` | The emptying left a record | 1 | `not-first-day` |
|  | `logins-open` | A login not barred, or a session that stays | 1 | nothing stopped it (a unit test) |
|  | `not-first-day` | Not as on the first day, or a record there already | 1 | nothing stopped it |
|  | `work-failed` | A step of the work failed | 2 | nothing stopped it |

`database-unreadable`, `not-the-owner`, `logins-open` and `work-failed` had no test that noticed at the first run of this table; they have one now, and it was run again for them.

**In the wrong order.** 14 checks of `run.ts` were taken out one at a time in the same way: the site after the answer (first and second run) and before the end; the marks, the unknown objects, the copy's age and the count again inside the emptying; the tables held while they are counted; the logins barred; the records before and inside a second run; the sessions ended; the marks and the records at the end. Six of them were noticed by no test at first; each of the 14 is noticed now.

**Stopped in the middle.** Seven points, each by ending the tool's process with SIGKILL: at the answer; inside the emptying; after its commit; after the sessions end; after the migrations; after the seed; inside the last transaction. At the first two nothing has changed. At the other five the app's logins cannot sign in, the pre-launch mark is gone, and a second run ends it without asking for a copy.

**The repository.** `clean-start-repository.test.ts` reads every file, new ones too, and runs with the security suite, which Turbo never replays. By list: the mark's words are in the reader and this page alone; a comment on a database is written in one file, twice (the note, and its end); a comment on a schema in none; the tool is named in its folder and this page alone, so by no workflow, action, script, seed, migration or setting; no file of it drops, truncates or deletes, reads its arguments or loads a `.env`.

#### The checks
| Check | On | Result |
|---|---|---|
| `pnpm test:security` in full, run by the seat session on `adc09c256`, each part on a fresh database of its own | db | 125 files, 4,055 passed |
| | domain | 214 files, 3,635 passed |
| | web | 80 files, 918 passed, 3 skipped (the three STATUS already counts) |
| The clean start's own three files, part of the db count | 54331 | 92 passed |
| Unit tests | `@shakti/db`, `@shakti/contracts` | 287 and 382 passed |
| Unit tests: scripts, lint fences, release workflows, error catalogue | web | 117 passed |
| Typecheck | every workspace | 12 of 12 |
| ESLint, no warnings | `packages/db`, `packages/contracts/src/api`, `apps/web/scripts` | clean |
| Prettier | `packages/db`, `packages/contracts/src`, `apps/web/scripts` | clean |
| Links of the documents | all | one bad link, in `fu-label-files.md`, which came with `main` |

This lane's own run of the db part counted 4,018: it was ended on the seat session's word inside its last file, `role-editor.test.ts` (124 of 125 done), so the count above is the one that holds. The rights trial and the count also ran once against the whole migrated schema on 54331 (229 tables, 0.2 s), and left every login and comment as it was. Not run: the whole-repository lint, a build, the journeys (no screen or route changed). No list or search is new, so there is no `EXPLAIN`.

#### What it cannot promise
- **A person.** A program can open a terminal and clear its environment. What stands against it is the reference typed, the copy's line and the number in the question; no code proves a person.
- **A mark built from pieces.** The repository test finds words, not a text put together while a program runs. Behind it stands a test that the migrated and seeded database carries no mark.
- **A change that leaves no trace.** The count sees records added and removed, and the activity log's lines for every command. A record changed by hand in the SQL editor, after the copy and with no line in the log, is not seen before the question. Once the tables are held nothing can change.
- **A real copy, not yet.** The tests read a copy through stand-ins for `pg_restore` and the AWS command line, which answer in the form their documents and `restore-drill.sh` show. It can be proved in this VM in the next stage, through the seat session: the slot's containers hold PostgreSQL 17.6's own `pg_dump` and `pg_restore`. The AWS side stays a stand-in until the bucket exists.

#### For the lead to read back on the pre-launch database, before the clean start is needed
Nothing here can be established without the hosted project; each one fails closed if it is otherwise.
1. `select rolname from pg_roles where rolcanlogin` and `select nspname from pg_namespace`: a login or schema of Supabase's that is not on the lists of `known.ts` is refused as unknown until it is added.
2. `select datdba::regrole from pg_database where datname = 'postgres'`, and the owner of `public`: the mark can be set and taken off only by the database's owner.
3. `select pg_has_role('pg_signal_backend', 'usage')` as `postgres`: needed to end the app's sessions.
4. That `postgres` may change `app_user` and the other four logins to `nologin` and back (inside `begin` and `rollback`).
5. That two statements through the session pooler have one `pg_backend_pid()`, and that the lock lasts while a question stands for some minutes.
6. `obj_description('public'::regnamespace)`: "standard public schema" or nothing; any other words count as a mark of go-live.

#### Open
**For the owner or the lead** (each built in the reading that refuses):
1. *The hour.* The owner's rule is a copy made within the hour. Built stricter: it must also be started after the last thing written, or up to an hour of work would be in no copy. **Confirm.**
2. *The mark of go-live* is a comment on the schema `public`, any words, set by the owner by hand at go-live. **Confirm the place;** the step belongs to G7's go-live list.
3. *The files bucket.* A copy holds the database, not the files. Proposed: it is emptied after the database, while the site is still shut, and the tool does not end while a file is left. The brief's older text empties it before. **The lead decides** before the next stage.
4. *The unknown.* A table or login made by hand on the pre-launch database stops the clean start until it is taken away or listed. Meant so; it can cost an hour on the day.

**Not there yet, so the tool refuses everywhere today:** the app has no maintenance answer, no code empties, and there is no command.

**Assumptions.** The address given is the owner's session pooler address alone, not `db.<ref>.supabase.co`. A local run names its site and copies in `CLEAN_START_LOCAL_SITE` and `CLEAN_START_LOCAL_COPIES`. Words on the terminal stand in the code, as the demo loader's do.

**Skills:** none is named by the brief, and none of the listed ones covers a tool like this.

#### Next
The maintenance answer in the app, on every route; the part that empties, migrates and seeds, with its rehearsal against a fresh database table by table; the command and the owner's steps around it; section 2, points 1 to 5, with the demo data and the load test behind the mark. Then `report: production-only part one`.

### 24-12-2026, the lead: the early check of part one, answered

The order and the refusals are right, and so is building them before anything can empty. The seat session's three points are the lead's now.

1. **The hour:** confirmed as built. The copy is started within the hour and after the last thing written.
2. **The mark of go-live:** confirmed, the comment on `public`, set by the owner by hand; the step goes into G7's go-live list with its exact words and the line that reads it back.
3. **The files:** after the database, while the site is shut, by the owner's own step; the tool then counts what is left in the bucket, by the same way it reads the copy, and does not call the clean start done while one file is there. Emptied first, a run that is refused afterwards would leave a database whose papers are gone.
4. **The unknown** refuses, as meant. So that it never costs an hour on the day, add **a look**: the same tool, asked to look only, goes through steps 1 to 8 and says everything it would refuse, all of it and not the first alone, and ends there. It asks no copy to be made, takes no lock for longer than its reading and changes nothing. The owner's list has it a week and a day before.

Another seat now tries to get past the refusals, while you build the next stage. **The part that empties comes last of that stage,** after the review's findings are in, and its rehearsal runs on local databases only. `report: production-only part one`.

### 24-12-2026, seat 12 (lane 991): part one

Opus 5.6 at high, in the cloud, 24-12-2026 to 25-12-2026 UTC. Built on the early check, with the lead's four answers and seat 18's review in. No hosted service was touched, and nothing was emptied but this lane's own databases on 127.0.0.1:54331 and 54336.

#### For the lead first
1. **The way back that DATABASE §10 gives for a database in use does not work.** `pg_restore --clean --if-exists --single-transaction` stops at a partitioned table's inherited key (`cannot drop inherited constraint "whatsapp_messages_default_pkey"`), and nothing is put back. **Confirmed twice, the second time by the seat session,** on another database, with PostgreSQL 17.6's own tools and the known entries taken from the list as the page says. **On it rests the cutover's way back** ([cutover](../../runbooks/cutover.md) §2.2 step 6), for a database the group works in, and for that a way is still to be decided. The clean start has its own (below). A warning stands in DATABASE §10.
2. **H1, another way than the note's.** The writes that PostgreSQL counts are not used. Every row of every table is compared with the copy by a sum over its text, before the question and again with the tables held. That sees each added, changed or removed row; the counters arrive seconds late and would refuse a good run. **Confirm.**
3. **Asked again when the numbers change** (lane 962) is now a refusal: a database that changed is no longer what the copy holds, so a new copy is needed first.
4. `infra/aws/backups.yaml` has a second rule: what the owner puts under `clean-start/` is kept 30 days; the rule of one day now names `backups/`. The owner sees that file.
5. **The checks files,** each in a commit of its own, for `checks-ok`: `migrate.yml` with the action, `load-test.yml`, `release.yml`, the pull request template.
6. `CLAUDE.md`, line 137, and the skill `migrate-hosted` go together (L7): the skill stands until the lead changes that line.

#### The mark of go-live, for G7's list
The owner, in the SQL editor of the database, as the last step before the group's first real record:

```sql
comment on schema public is 'shakti live: the group works here';
```

It is read back with `select obj_description('public'::regnamespace);`, which must answer those words. From then on the clean start, the demo data and the load test refuse, whatever other mark is there. Any other words stop them too, so a slip of the pen does no harm; an empty comment does not stop them.

#### What was built
- **The look** (`look.ts`): every refusal of steps 1 to 8 at once, in transactions that cannot write; it takes none of the run's locks, and tries the rights in a transaction that is taken back. A snapshot of the whole database before and after is the same, line by line, on the bench and on the migrated schema.
- **Section 2.** One hosted name: any other refuses to start, and nothing production needs is optional. `migrate.yml` with production alone. The demo data, the stock audit's rehearsal and the load seed ask the database itself for the mark (`made-up-data.ts`). The load test goes to the one site with a file that names the project, is at most 12 hours old, and whose first session the site must know. `release.yml` asks for the copy made just before (L3). `one-environment.test.ts` keeps the dropped names out. The owner's scripts read back what the first release needs (the field app's keys, `SENTRY_ORG`, `SENTRY_PROJECT`).
- **The maintenance answer** (`site-shut.ts`, `closed-answer.ts`, `app/closed`). The owner's plain variable `BOS_SITE_SHUT`: anything but nothing or `no` shuts the site. The proxy gives the closed answer before any route runs, so a late delivery writes nothing. No script, name or number is in it. The health address answers in the exact form the tool reads, with the commit.
- **The command** (`command.ts`, `tools/secrets/clean-start.ps1`): one word, `look`, `empty` or `back`; no switch, no answer given for the person.
- **What empties** (`work.ts`). One transaction holds every table, compares the copy, bars the logins, takes every row out and leaves the note. Then the objects are dropped a few at a time, the migrations and the seed run, the first day is checked, the files are asked for, and a last transaction checks again, leaves the day behind and lets the logins in.
- **The way back** (`back.ts`): `back` makes room, only where a clean start was and not one record is; then a plain `pg_restore`, then five kinds of statement.
- **The owner's steps** are [DEPLOY §6](../../runbooks/deploy.md#6-the-clean-start-once-before-the-groups-first-real-record), each with what reads it back.

#### How it knows everything the app has made
What a migration's own text creates by name is the app's (`madeByMigrations`), with the migrator's table, partitions, and a column's own sequence. It is held to a migrated database by a test: nothing there is unknown, and without the list everything is. To be checked by hand on a first day:

| Schema | What stands in it |
|---|---|
| `public` | 208 tables, 1 view |
| `app` | 5 tables, 1 view, 710 functions, 2 types of several parts |
| `audit_partitions`, `crm_partitions`, `messaging_partitions` | 5 tables each |
| `drizzle` | 1 table, 1 sequence |
| `audit_archive` | nothing |
| pg_cron | 9 jobs |

**Neither counted, dropped nor barred:** Supabase's schemas and logins (two lists in `known.ts`), and the extensions `pg_trgm`, `btree_gist` and `vector` in `public`. Anything else refuses, by name. Rows on a first day stand in 15 tables (`FIRST_DAY_TABLES`); a row in any other is somebody's work.

#### The rehearsal
- **Committed** (`clean-start-rehearsal.test.ts`), on databases of its own, made by every migration, with a stand-in for the scheduler alone: a full one is emptied and compared with a fresh one, line by line, in structure, rights, rules, functions, seed rows, comments, sequences, extensions, default privileges, publications, jobs and logins. Two fresh ones are compared first, so the comparison's own noise is known.
- **Cut by SIGKILL at nine points,** between every two steps, inside the dropping and inside the real migrator: the logins stay barred, the note stands, and the next run ends it.
- **By hand on 54331,** in the database `postgres` with the real scheduler, full of the journeys' seed, the demo set and the load seed (8,231 records, 165 tables): 8,611 lines against 8,611 of a fresh 54336. Four differ, as they must: the two comments, two random ids, the scheduler's own counter. The same seeds went in again after it.
- **A real copy,** made by `pg_dump` 17.6, was read, and the way back went from its first line to its last: every row to the microsecond. CI has no PostgreSQL 17 tools: there these two tests say `NOT PROVED HERE` and are skipped, not passed.
- **M6:** the one transaction takes about 2,100 locks, of 6,400 planned for; dropping all at once took 11,313. The look says which setting to raise, and to what.

#### Seat 18's findings
| | Mended by | Test |
|---|---|---|
| H1 | every row compared, twice | 12 cases of `written-since-copy`; the real copy |
| H2 | the day left in the go-live mark's place; words on any schema of the app count | the mark set again by hand on 500 new customers refuses |
| H3 | on a second run the note's hash decides | a failed migration; the real migrator cut inside |
| M1 | the marks read last; `live-too-early` | set inside the emptying, and after the seed |
| M2 | migrations both ways, and the commit the site runs | one more, one fewer, another commit, a changed folder |
| M3 | `address-tunnel`, percent-coded too | four forms |
| M4, M8 | first day before the files; the store names itself | order of the questions; a local run never names the bucket |
| M5 | 30 days, the way back, the warnings | rehearsed with the real tools |
| M6 | cleared in one step, dropped in many | locks measured against the number it says |
| M7 | one reader for all three | `?host=` in each |
| L1 to L7, L9 to L11 | as proposed | each has one |
| L8 | not mended: see below | — |

#### The refusals
48 now. The 39 of the early check that still stand keep their tests; `still-changing` went. The new and changed ones, taken out once more:

| Refusal | Tests that fail without it |
|---|---|
| `live` | 8 |
| `live-too-early`, `other-migrations`, `files-unreadable`, `copy-incomplete` | 2 each |
| `other-commit` | 3 |
| `files-left`, `locks-few`, `not-emptied`, `copy-missing` | 1 each |
| `written-since-copy` | 12 |

The refusals of the start and the address, whose code changed, were taken out again as well: a test fails for each. So it does for each of ten repeated checks (the copy compared before the question and with the tables held; the marks read last; the session proved before the migrations and before the seed; the first day before the files; the day left behind; the files counted before the emptying; no record before the question and with the tables held, on the way back). Two of the ten had no test at first. `stopped` is asked for by its own unit test.

#### Tests removed, with what covers the rule now
| Removed | Now |
|---|---|
| `sentry-scrub.test.ts`: the share of errors from dev and staging, four cases | every error is sent, from every environment |
| `deps.test.ts`: the log mailer, no Sentry and no field keys on dev and staging | those names refuse, and get no softer rule |
| `registry.test.ts`: the fixture register on dev and staging | a hosted runtime has none, whatever its name |
| `release-workflows.test.ts`: preview's job, the site typed for a load test | production's job alone; the address is in the file |
| `target.test.mjs`: any other hosted site | every other address refuses |
| `clean-start-refusals.test.ts`: asked again, given up the third time | the copy's comparison |
| `release-workflows.test.ts`: "no word backup" | kept for `migrate.yml` and the action; in `release.yml` no backup login or secret |

#### What it cannot promise
- What the early check says of a person, and of a mark built from pieces.
- **L8.** Unknown things are found by name: a second function of a known name, a column or a rule made by hand is dropped with the rest, and the copy holds it. A table somebody made in Supabase's own schemas is neither seen nor removed.
- **The clock of the hour** on a large database: the copy travels to the owner's computer, and every row is read twice. Time it after the load test.

#### Only the pre-launch database can show
The six readings of the early check, and besides: that Amplify hands a changed plain variable to a deployment started again; that its adapter runs the proxy before the API routes; that QStash can be paused and emptied; that `copy-object` keeps a copy locked for 30 days; that the Redis store is emptied by `FLUSHDB`. The PowerShell scripts were read and tested as text: no Windows machine is here.

#### The checks
| Check | On | Result |
|---|---|---|
| `pnpm test:security` in full, by the seat session on `7a296c303`, each part on a fresh database | db | 129 files, 4,109 passed, 2 skipped (the two that need PostgreSQL 17's tools) |
| | domain | 214 files, 3,635 passed |
| | web | 80 files, 918 passed, 3 skipped (the three STATUS already counts) |
| The five rehearsal tests with the real tools | 54331 | 5 passed |
| Unit tests | `web`, `@shakti/db`, `@shakti/contracts` | 3,478 passed and 1 skipped; 299 passed; 382 passed |
| Unit tests | the field app (after the one hosted name); the load test | 591 and 48 passed |
| The restore drill's tests; copy-lint; the page budgets | | pass; clean; 139 pages within theirs |
| Whole-repository lint, typecheck, format | | clean; 12 of 12; clean |
| The built server with the switch on | 213 addresses by five methods | no route ran; programs get the error envelope, people the page; the database the same before and after, and a delivery that writes when open wrote nothing |
| Links of the documents | all | one bad link, in `fu-label-files.md`, which came with `main` |

`one-environment.test.ts` stands among the unit tests of `web`, whose Turbo inputs lack `tools`, `apps/field`, `apps/voice-agent`, `.env.example` and the root's files: a change there alone can be answered from the cache. **Not run:** the journeys.

### 24-12-2026, the lead: the review that tried to get past it

Exactly what was asked for. **Every high and medium finding, and L2 to L5, go into part one before the part that empties is called done;** the other low ones may follow. What was for the lead:

- **H1.** The copy is counted table by table from its own stream, against the database, before the question and again with the tables held; one row's difference refuses, with the table named. The writes counted by PostgreSQL are compared too.
- **H2.** Confirmed: the last transaction leaves `shakti: started fresh on <date>` in the place of the go-live mark, so one clean start is all this database can ever have, whatever the owner forgets. The owner's own words replace it at go-live. Any comment on a schema of the app counts as a mark of go-live.
- **M1.** The marks are the last thing read before the emptying is kept, and the two marks together have a refusal of their own that says which to take off.
- **M2.** The migrations and the commit it runs from are compared in both directions.
- **M4.** Yes: the check of the first day comes before the files are asked for, and the store is named whole.
- **M5.** "The way back" is part of the owner's steps, rehearsed once from its first line to its last, and the copy of the clean start is kept for 30 days and not one: the time it is kept is said at the question and at the end. The day of the clean start goes into INCIDENTS and DATABASE as the day before which nothing is ever put back.
- **M6.** The look measures both settings and says what to raise.
- **M7.** `readAddress` in one place for all three.

If keeping the copy for 30 days needs a line in `infra/aws/backups.yaml`, write it and name it in the report: it is a file the owner sees. Seat 18 looks at part one with the same eyes.

### 25-12-2026, the lead: part one, answered

- **H1 as built is confirmed.** Comparing every row's text with the copy, before the question and with the tables held, is stronger than PostgreSQL's counters, and a good run is not refused by a late one. The same for a changed database: refused, and a new copy first.
- **DATABASE §10 is wrong today and is corrected in part two:** a copy goes back into an empty database, never over one in use. Part two writes the way that was walked from its first line to its last, and the monthly drill's page says the same.
- **`infra/aws/backups.yaml`'s second rule stands** (`clean-start/`, 30 days). The owner reads it with the pull request.
- **The two tests that need PostgreSQL 17's tools** print `NOT PROVED HERE` in CI. That is right as long as DEPLOY §6 names them as a step before the clean start, run on the computer that does it. If it does not, part two adds the step.
- **`CLAUDE.md` line 137 and the skill `migrate-hosted`:** the lead changes them with this slice's pull request.
- **Now:** seats 18 and 1 review part one, each with their own half. Nothing more is built here until both are in. Part two (the documents of section 1, and what the last merges bring) comes after the last area has merged.

### 25-12-2026, the lead: seat 1's review, ruled

The way of testing is exemplary. **All of E1 to E17 are mended in this slice,** in two rounds.

**Now (nothing of what empties is touched; seats 18 and 14 are still at that):**
- **E1.** The release's build alone installs its packages flat (`nodeLinker: hoisted`, given to that one install; the lockfile, the repository's own install and every other job stay as they are). Show it in a clean copy: the frozen lockfile, the adapter's build to its end, the packed server started and asked for the health address, a page and an API route, with the same versions as the ordinary install (list the two and compare). If the flat install changes a version or lets a package import what it does not declare, say so and stop.
  **And it is seen before a release:** a job of its own in CI makes that build whenever `package.json`, the lockfile, `next.config`, `proxy.ts`, `amplify.jsonc`, `release.yml` or the job itself changes, and on `main` once a day by the clock and not at every push, since the minutes and the machines are few. It is no required check at first: say in the report what would make it one.
- **E2** first of the rest. **E6** with the look before the migration. **E7** whole: the list names everything the server cannot work without, trimmed first, and the address must be the one site. **E9:** all twelve guards get their case. **E10:** the proxy gives the answer itself, and `/closed` goes. **E11, E14, E16** (the measure belongs to the load test, the line to the design). **E8:** the field app's words too, and for a save on the website a sentence of its own, *The site is closed for a short while. What you typed is still here. Try again in a few minutes.*

**With part two (the documents, and what the last merges bring):** E3, E4, E5, E12, E13, E15, E17, the two PostgreSQL 17 tests as a step, and DATABASE §10. E3: part 4 asks *make a new one?*, and the step reads back that the version is newer. E12: no password on a command line, ever.

The changed workflow files stand each in a commit of its own, with one line that says what the owner reads in it.

### 25-12-2026, seat 12 (lane 1130): the first round of mends

Opus 5.6 at high, in the cloud. No hosted service was called; no workflow was started. `clean-start/{work,back,look,command}.ts` are as they were. **All of the ruling's "Now" is built.**

#### For the lead first
1. **No PDF could have been printed on production, on `main` neither.** Chromium's driver reads `playwright-core/browsers.json` by a path it puts together itself, and no build packed it. Found by the packed server when it was asked for a document. Packed now, and the build stops without it.
2. **The OCR's language file was in no build** (the open line of STATUS). The release fetches the model CI's masking tests read, checks its checksum and packs it. **The owner sets `OCR_LANG_PATH` to `./ocr-model`** (DEPLOY §1 says so); without it, scanned pages and photos stay refused.
3. **A mistake of mine, put right:** commit `1aa335e0e` cut the lead's ruling on E1 out of this file while it replaced my own section. It stands again word for word (`7e5807d35`).
4. **SUITE PLEASE:** `packages/db/tests/security/clean-start-made-up-data.test.ts` and `packages/db/src/made-up-data.ts` changed.
5. **The checks files, for `checks-ok`:** `release.yml` (two commits), the new `release-build.yml`, and `.gitignore` (one line, the folder of the OCR model). `automerge.yml` does not name `apps/web/scripts/packed-build.ts` as a program of a check, although it can stop a release: the lead decides.

#### E1: the release's build
**The smallest way does not hold** (one build, pnpm's own install). `apps/web/node_modules/@opentelemetry/api` does not exist: the link the adapter names stands beside `next` in pnpm's store, one of eight there. With a real copy in its place the adapter took it and stopped at the next, `@swc/helpers`. And no number of copies is enough: the app's own server is packed with 384 links, and by the adapter's own words Amplify's packing keeps files and folders only. Without its links the packed server ends at once: `Cannot find module 'next'`.

**So the flat install, on that job's `env` alone.** Run in a clean copy of `a463ec2fb` by the job's own commands: the frozen lockfile, the model, the adapter's build to its end (8 minutes), the look, the start.
- **Versions:** the same 1,599 packages, and all 4,815 declared dependencies find the same version, as in the ordinary install.
- **What it lets through:** of 544 undeclared imports that find a package, 29 find another than before; none is code the server runs but `debug`'s optional colours for a terminal.
- **Size:** 227.5 MB of 250, **22.5 MB left.** The ten largest: Chromium 73.0, the server's code 32.0, its pages 22.5, `sharp` 19.0, the OCR's engine 18.6, PDFium 13.5, `next` 12.2, `playwright-core` 11.1, the browser's code 8.3, its fonts and pictures 5.3. The build writes this into its log every time.
- **The source maps** (141.7 MB; with them it was 364.5 MB and refused) go after Sentry's own hook (`src/server-maps.ts`). Sentry deletes the browser's alone.
- **Named files** (`scripts/packed-build.ts`): Chromium and its driver's list, its fonts and the documents', the PDF reader, the OCR's engine and its language file. One that is missing or empty, a link, a map or a file of settings stops the build.
- **The start** (`scripts/packed-app.ts`), outside every folder with a `node_modules`, without links, with a hosted server's settings, all made up, and every service a stand-in on this machine: the health address with the commit, a page, an API route, **one PDF by the packed Chromium** through the signed print route, the proxy's way to sign-in, and its closed answer.
- The migration in the same job runs on the flat install too: `db:migrate`, `db:verify` and `db:seed` ran so, on a database that had nothing left to apply.

**The CI job is a workflow of its own, `release-build.yml`,** and no job of `ci.yml`: with a clock in `ci.yml`, a run with that one job would be the newest run of CI on `main`'s commit, and the release and the merge workflow take the newest one as CI's verdict.
- It runs when what a release is built of changes, and once a day on `main`. It may read the repository and nothing else: no secret, no environment, no kept credentials.
- **Minutes:** about 12 to 15 a run, so about 360 to 450 a month by the clock, of the free 2,000, and as many again for each pull request that touches the files. An estimate from this VM; it has not run on GitHub.
- **To make it required:** it would have to run on every pull request and answer at once where nothing it is made of changed, since a required check that does not run holds a pull request for ever; then the owner adds it to the ruleset `main`.

#### The other points
Each was seen to fail first, or its guard was taken out and the test failed.

| | Mend | Test | Seen |
|---|---|---|---|
| E2 | Every database at an address of this machine is asked whether the group works in it (`made-up-data.ts:57`, `demo-data-target.ts:152`) | 3 cases on a stand-in, 4 on real databases | Before: with the go-live mark on 54332 the target was let through. After: the demo data, the stock audit's rehearsal, the load seed and the measures refused, no row written |
| E6 | The same look by the same script right before the migration (`release.yml`) | the two scripts are equal; three hours later it refuses | 2 tests fail without it |
| E7 | Trimmed first; the two addresses, the certificate, the files bucket and its key are asked for; a value under 8 characters is no value; the address is the one site; Cloudflare's other test keys (`auth/deps.ts:124`) | 52 cases | The built server with blanks for a secret, `https://localhost`, one letter for Redis and no database: 500, and the log names each |
| E8 | The website's own sentence, word for word the lead's (`settle.ts:22`); `site_closed` in the field app's words | `settle`, `settle-form`, a journey in three sizes | A real page open while the server was shut: the sentence, the name still in its box, no lead saved |
| E9 | One case for each of the twelve | `site-shut` (every address by 7 methods and 8 callers), `release-workflows`, `tools/load/lib/run.test.mjs`, `tools/load/seed/where.test.mjs` | Each guard taken out: a test fails, 12 of 12 |
| E10 | The proxy answers itself (`proxy.ts:43`); `/closed` and its header are gone | 9 cases | `next start -H 127.0.0.1`, shut: every address answers in under a second, 503; the packed proxy too |
| E11 | The health address is read without `-f`; the last step says "shut" and ends there | 3 cases with a stand-in that throws a 503 away as `curl -f` does | each `-f` put back fails a test |
| E14 | Every G2 measure that writes asks the database first (`scripts/measures/target.ts`) | 3 cases | |
| E16 | The measure is in the load test's page, the line in the design §3.5 | | The proxy's time is inside the baseline, which each interaction is less: read it there |

**Decisions the ruling did not settle.** `DATABASE_URL_READER`, the webhooks' login and Supabase's address are not asked for at the start: the app works without them. A test that said a hosted server starts without file storage now says the opposite. The closed sentence is also said for a search or a list that a screen asks for by an action. `g4.ts` still writes its made-up records on a local database without asking.

#### The checks
| Check | Result |
|---|---|
| Lint of the whole repository, typecheck, format, copy-lint | clean; 12 of 12; clean; clean |
| Unit tests: `web`, `@shakti/db`, `@shakti/contracts`, the field app | 3,509 passed and 1 skipped; 299; 382; 591 |
| The load test's own tests, and its seed's types | 54 passed; clean |
| `clean-start-made-up-data.test.ts` on 54332 | 8 passed |
| The full security suite on `4dd7208d0`, each part on a fresh database, side by side, by the seat session | db 129 files, 4,113 passed, 2 skipped; domain 214 files, 3,635 passed; web 80 files, 918 passed, 3 skipped; all exit 0 |
| Build; page budgets | built; 139 pages within theirs |
| Journeys `error-words` and `ocr-trace`, three sizes | 49 passed, 4 skipped (`ocr-trace` reads its one build in one size) |
| Document links | two bad, neither of this round: `fu-label-files.md`, and the lead's own note of 15:50, whose file is on another branch |

The two lines of `release-workflows.test.ts` that the new job setting moved were put right after that run, and `web`'s unit tests, its typecheck and the file's lint were run again: these are the figures above.

**Not checked:** `release-build.yml` on GitHub; Sentry's upload before the maps go (read in its code and tested with a stand-in: no token is here); Amplify's own packing.

#### Left
- **The owner:** reads the checks files; sets `OCR_LANG_PATH`.
- **The lead:** the suite on the tip; `docs/10-status.md`'s line on the OCR model.
- **With part two:** E3, E4, E5, E12, E13, E15, E17, the two PostgreSQL 17 tests as a step, DATABASE §10. **Lane 1137:** the second round.

### 25-12-2026, the lead: E1, and the second round

**E1. You were right to stop.** Try the smallest thing first, for one build: keep pnpm's own install and, in the release alone, right before the adapter's build, put a real copy of the one package it cannot follow (`apps/web/node_modules/@opentelemetry/api`) in the place of its link. Then nothing can be imported that is not declared, and the two patterns of `next.config.ts` hold. If `pnpm exec` lays the link again, call the adapter's program by its path.
- **If the adapter then builds:** that is the way.
- **If it asks for more than two or three such copies, or packs a server that does not start: the flat install,** for that job alone, is allowed. Your points 1 and 2 are accepted: CI's ordinary install has already refused every undeclared import of that same commit. The setting stands on the job (`env`), so install and build agree.
- **In both ways:** the server's source maps are deleted once Sentry has them, and the size stands in the log with its limit, so that we see it coming (say what the largest ten parts are, and what is left under 250 MB); **a pattern of `outputFileTracingIncludes` that finds no file stops the build,** by a test of the packed output that names Chromium, its fonts, the PDF reader and the OCR's language file; the packed server starts and answers the health address, a page, an API route, and **renders one PDF.**
- The CI job as said: when those files change, and once a day on `main`.

**The second round, once E1 and the first round are reported:** all of seat 18's and seat 14's findings, N1 to N8 and R1 to R8, each with the test that fails without it, by the fix each proposes. To be exact:
- **N1/R1:** `bos_realtime` is the app's own and stays; and the rehearsal's database gets Supabase's stand-ins, so that every migration does there what it does on a hosted project. Search the migrations for every other `if exists` or `to_regclass` that a local database skips, and list them in the report.
- **R2:** as proposed, and `look` opens a copy when one is named. The owner opens a real copy on the real computer a week before: a step of DEPLOY.
- **N2/R6:** strangers and the migrations are looked at again as the last thing inside the transaction, at the head of `clear`, and in `firstDay`.
- **N3/R4:** one rule for both: behind the note, whoever the owner's own login wrote is named with its number and asked for, never called a copy put back. The way back ends with step 11, the runbook says so, and everything that can fail comes before it.
- **N4/R3, N5, N7, N8/R5, R7, R8:** as proposed. **N6:** step 3 before step 2, and `back` asks for the copy's line and opens it before it drops anything.
- A stopped run and then a release: the way out stands in the runbook.

Seats 18 and 14 look once more afterwards, each at its own.

### 25-12-2026, the lead: seat 18 has ended

Its verdict stands as the measure of the second round: **no way was found to empty the wrong database or to lose a record** but N2, and the owner may press it once the two things it names are mended. **N9** joins the second round. Whatever its last text adds to N1 to N8 beyond the ruling above is part of the round too.

### 25-12-2026, 15:50, the lead: the scope pack comes with the second round

The owner sends the enquiry letter for the outside security test now, for a start on about 19-01-2027 (`docs/13-client-packs/pentest-enquiry.md`, on the documents' branch). So `docs/13-client-packs/pentest-scope.md` is rewritten in your second round, as your proposal lists it: the site is production while it holds made-up data only, behind the mark; its accounts, addresses, window, stop call and ban on load; what ends the test (the clean start); the retest before it. No real name, address of a project or key.

### 25-12-2026, 15:52, the lead: one more line for the second round

The clean start refuses while a legal hold is on for any company or the group (the flag `files.legal_hold`), and says which. The owner's decision of 25-12-2026 is that a hold stops every clean-up that no customer asked for; `fix/fu-hold-stops` builds the rest.

### 25-12-2026, seat 12 (lane 1137): the second round of mends

Opus 5.6 at high, in the cloud. No hosted service was called, and no checks file is changed. The code is that of `ea3557ee6`. **All of N1 to N9 and R1 to R9 is mended,** with the legal hold and the scope pack for the outside security test.

#### For the lead first
1. **The full security suite passed** on `04bc46ab2`, each part on a fresh database, side by side, by the seat session: db 129 files, 4,159 passed, 2 skipped (they need the PostgreSQL 17 tools); domain 214 files, 3,635 passed; web 80 files, 918 passed, 3 skipped; all exit 0. `ea3557ee6` differs from it by one unit test file as Prettier writes it.
2. **A project restored from a copy lacks the live screens' rules** ([DATABASE §10](../../05-database.md#10-backups-and-recovery), *A restored project becomes production*). The copy does not hold the schema `bos_realtime`, and its record of migrations says that the one that makes it has run. Readiness does not notice. That section is part two's: it needs a step that runs the text of `…_sr1_realtime_policies.sql` again. The test of the backup's schemas could not see it and now names it.
3. **The way back may end before the first Executive.** The runbook closes it with step 13. I read the list of the schedules but did not run them on an empty database: one of the night's jobs may write a record itself, and then `back` refuses. So the runbook says to do steps 12 and 13 one after the other.
4. **One point stands otherwise than the ruling's words.** The migrations are looked at with the tables already held, right before the emptying, and not as its last statement: by then their own table is emptied. Nobody can change it in between. The strangers are looked at last, as ruled.

#### What was mended
Each was seen on the first round's code by the new tests: 56 failed there (4 unit, 52 on databases), two of them (R7 and the logins of R9) also through a slip in the test itself; those two were seen afterwards, by taking the guard out. Line numbers are in `packages/db/src/clean-start/`. Tests: *R* refusals, *I* interrupted, *B* back, *L* look, *H* rehearsal, *U* unit.

| Finding | Mend | Test | Seen before |
|---|---|---|---|
| N1, R1 | `bos_realtime` is the app's own and stays (`known.ts:30`); anything else in it is a stranger. The rehearsal's databases have stand-ins of Supabase's `auth` and `realtime` | R, H, U | the rehearsal refused `stranger`, as production would have |
| N2 | Strangers are looked for as the last thing in the emptying, with every new table (`run.ts:217`), and before each step of the dropping (`run.ts:136`). No table is dropped with a record in it (`work.ts:64`) | R, five ways; H | the table went, nothing was said |
| R6 | The first day asks for strangers and for the migrations in both directions, twice (`run.ts:252`) | I, five ways | "as on its first day" with each of them in it |
| N3, R4 | Behind the note, what the owner's own login wrote is named by table with its number and asked for, in `empty` and `back` (`database.ts:251`). A copy put back is told by its rows' times and refused. After an ended clean start `back` has words of its own (`back.ts:51`) | I, B, L | `records-came-back` for the first Executive, and no way on |
| N4, R3 | A view, key, trigger, column or publication outside the app's schemas that stands on something in them is a stranger, by name (`known.ts:170`). The look refuses without a company too | R, five kinds; L | the look: ready; the run: `work-failed`, or gone in silence |
| R3, the rest | A record at `infinity` and another way of writing dates are read as anywhere (`database.ts:175`) | R, L | a bare error |
| N5 | The look ends its questions at the first lost connection (`look.ts:122`) | L | 19 s and three reasons; now one |
| N6 | `back` asks for the copy's line and opens it to its end before it touches anything. It takes only the copy that the note names, or one of the clean start's day (`back.ts:104`) | B, seven ways | it dropped without asking |
| N7 | Every login barred and no note: words of its own (`database.ts:120`) | I, three ways; B | "a database that is whole" |
| N8, R5 | `back` says that the bar may stand when that commit's answer is lost (`back.ts:131`) | B, through a proxy that loses it | "Nothing was changed", all logins barred |
| R2 | A time without its zone and Windows' line ends are read (`copy.ts:80`, `contents.ts:21`). `look` opens a copy when one is named, one that goes after a day too (`look.ts:97`) | R, U, L | `copy-does-not-open` |
| R7 | Every transaction reads committed rows, whatever the database's setting (`database.ts:450`) | R | with the setting alone put back, the colleague's row went |
| R8 | The 30-day copy is named; a full disk has its own words; a release behind the question is called one | I, R, U | each in the wrong words |
| N9 | none: the filter was right | U: stand-ins of `aws` and `pg_restore` write down what they are given | each filter taken out is noticed now |
| R9 | none: the six guards were right | H (the jobs, three), R (the logins), B (two) | each taken out is noticed now |
| The hold | `files.legal_hold` on for a company or the group refuses, with whose it is (`database.ts:313`), at the start, with the tables held, in `back` and in the look | R, L | it went by |

**Found on the way:** a run cut while the companies' table was gone and the flags' was not could not be ended by the next one, in my own first version of the hold. The rehearsal showed it.

**What a local database skips.** All 472 migrations were read for `to_reg…`, `if exists` and their like.
- **Only where Supabase's own stands:** the whole of `…_sr1_realtime_policies.sql`; and inside two functions, at the time they are called, the wake-up of a ringing call (`…_t4_ringing_signal.sql`, `…_t4_fix_round.sql`), which does nothing without `realtime.send()`.
- **Only in the rehearsal's databases:** the one line that makes the scheduler, which PostgreSQL allows in `postgres` alone. The run by hand below had the real one.
- **The same everywhere:** the roles `anon`, `authenticated` and `service_role`, the partitions by month, the extensions.

A test fails when a migration asks for something of Supabase's that the rehearsal lacks, and another when one makes a schema that the tool does not know.

#### The runbook
- **Order:** the lead's look and the copy by hand come before the site opens, and the first Executive is last (step 13).
- **New:** the copy opened a week before on the owner's own computer; the copy's line kept in the record; no legal hold; nobody goes on before *The clean start is done*; nobody touches the two comments in between; the way out of a stopped run with a release over it; the way back with the copy first.
- `pentest-scope.md` is rewritten for production behind the mark, with its window, stop call, ban on load, the retest and the clean start as its end. It names `pentest-enquiry.md` without a link, since that file is on the documents' branch.

#### The checks
| Check | Result |
|---|---|
| The clean start's seven files on 54332 | 196 passed, 2 skipped (they need the PostgreSQL 17 tools, next line) |
| The rehearsal on 54336 with PostgreSQL 17.6's own tools | 8 passed, none skipped |
| The checks of this round taken out one at a time | 42 of 43 noticed. The 43rd did nothing (a line end JavaScript already takes) and is gone |
| The refusals whose code changed, taken out one at a time | 25 of 25 noticed |
| Unit tests of `@shakti/db`; `one-environment` and `release-workflows` in `web` | 305 passed (305); 52 passed (52) |
| Lint, typecheck, format | the whole repository clean; 12 of 12; clean |
| Document links | two bad, neither of this round: `fu-label-files.md`, and the lead's note of 15:50 |

**The whole way once more, by hand,** on 54336's own database `postgres`, with the real scheduler, Supabase's real schemas, PostgreSQL 17.6's own tools and rows in 196 tables, texts of tabs, `\.` and a false `COPY` line and a time at `infinity` among them:
- The look: nothing, and the copy opens. **Cut after each single step of the dropping, one run after another:** 36 runs, each ended by the next, the look clean after each.
- Against a first day made beside it no table, right, rule, function, job or row of the app differs, but for the one migration the rehearsal changes. What differs is Supabase's own set-up of that database, and its schemas are line for line as before.
- **The way back:** 8,618 lines, 0 differ; the look finds nothing.
- **A run stopped before its seed, with a row by the owner's own login:** `back` names it, asks for its number, and the copy brings everything back but the nine jobs, which the look now names.

#### Not checked
Windows itself, PowerShell and the AWS command line: a stand-in writes as PostgreSQL's source says Windows does. `realtime` of a real project: stand-ins. The schedules on an empty database (point 3). Journeys: no screen is changed.

#### Where it stands
- **Done and pushed:** all code, tests, the runbook and the scope pack of the round, on `ea3557ee6`. Every commit after it changes this file alone.
- **On which commit the checks ran:** all of the table on `79779a576`; `ea3557ee6` differs from it, in code, by one test file as Prettier writes it, and nothing else.
- **Left, in this order:** (1) seats 18 and 14 look once more, each at its own; (2) part two, with point 2 of "For the lead first".
- **Seen and not mended:** points 2 and 3 of "For the lead first".
- **How to go on:** nothing is missing from the branch. `packages/db/tests/security/clean-start*` runs on any throwaway database; the rehearsal's two tests with a real copy need the folder of the PostgreSQL 17 tools in `PG_TOOLS`.

## Review

### 24-12-2026, seat 18 (lane 992): review of the early check

Reviewer: Opus 5.6 at high. Read at `14636e1c6`; the code reviewed is the early check, `bc6b77273`. Trials ran on databases of the slice's own bench inside this worktree's Postgres (54332), with no AWS name in the shell and no request leaving the VM. The ranking as it stands is at the end; the findings are in the order they were found.

**H1, high. The emptying removes rows that the copy does not hold** (`packages/db/src/clean-start/run.ts`, `firstTime`; `database.ts`, `countIn`; `copy.ts`, `checkCopy`).
`written-since-copy` compares one time only: the newest `created_at` anywhere with the time in the copy's head. The copy's rows are never counted, so "is in no copy" is not established. *Tried, whole tool, each one went through to the end:*
- three rows added after the copy was started to `stock_movements`, which has no `created_at`. On the migrated database 36 of 229 tables have none, among them `stock_movements`, `documents`, `webhook_inbox`, `tally_vouchers`, `eway_bills` and `salary_sheet_lines`;
- a customer whose transaction began before the copy's snapshot and ended after it (`now()` is the start of the transaction, for its line in the activity log too): an import or a worker that was still running when the site was shut;
- a customer written now, with a copy whose maker's clock runs 100 seconds fast (two minutes are allowed);
- a release that migrated while the question stood and rewrote rows.

For whom: the owner, on the one day when the copy is the only way back. Left behind each time: an ended clean start, no mark, 0 rows, and a copy without the rows.
A copy of a scratch database that was itself restored from an earlier copy passes `copy-other-project` for the same reason (*read*): a restore keeps the companies' `created_at`, so "no two databases share these times" (`copy.ts`, `companiesIn`) does not hold.
*Smallest fix:* `checkCopy` already streams the whole archive to nowhere. Count the rows of each `COPY … FROM stdin` block in that stream, and refuse unless every table has exactly the number that `countIn` finds, again inside the emptying. For changes that add no row, read each table's `n_tup_ins + n_tup_upd + n_tup_del` before the copy is asked for and again with the tables held.

**H2, high. After a clean start nothing in the database says so, so one mark set by hand empties the group's real work** (`run.ts`, the last transaction; `database-marks.ts`, `readDatabaseMarks`).
What keeps the tool off a live database is one comment that a person sets by hand, in the one right place. *Tried:* a clean start, then 500 customers, the go-live step forgotten, the pre-launch mark set again by hand (somebody wants the demo data once more): the run went through, 0 rows left. *Tried too:* the go-live words on the schema `app`, or on a table, in place of `public`, with the pre-launch mark still there: both went through. (On the database itself they replace the pre-launch mark, and the run is refused.)
It takes two slips, a shut site, a fresh copy and the number typed. The copy then lives for a day, and the files, which the tool asks the owner to empty, have no copy at all.
*Smallest fix:* the last transaction writes a trace of its own in the place of the go-live mark, for example `shakti: started fresh on <date>`. Any words there already refuse, so no reader changes, and the owner's own words still replace it. Beside it, any comment on any schema of `APP_SCHEMAS` counts as a mark of go-live: no migration writes one, which the repository test holds. **For the lead to confirm,** since "the tool never sets a mark" was meant for the pre-launch one.

**M1, medium. A mark of go-live set during a run does not stop it, and then nobody can end it** (`run.ts`, `empty`; `database.ts`, `phaseIn`).
*Tried:* (a) a colleague sets it while the emptying's transaction is open: the marks were read at its start, so the emptying is kept beside a mark of go-live; (b) the owner sets it after the seed, thinking it is over. Both times the run stops and says "Nothing may empty this database" and, below it, "Start again to end it". Every later run refuses with `live` and "Nothing was changed", with no word of the run that is still open. Left behind: the note, both logins barred, 0 rows, for good.
*Fix:* read the marks once more as the last statement before the emptying commits; and where the note and a mark of go-live stand together, a refusal of its own that says which to take off and then to start again.

**M2, medium. The tool does not check that its own migrations are the ones this database has** (`run.ts`; `known.ts`, `migrationTexts`).
Started from another worktree or a branch ahead of the release, it empties production and builds it from migrations that no release carried; once the mark is off there is no second run. *Tried:* a database whose record of migrations holds a hash that no file here has went through. A checkout that is *behind* is mostly caught as `stranger`; one that is *ahead* never is.
*Fix:* with the rights, compare `drizzle.__drizzle_migrations` with the journal's hashes in both directions (`migrationHash`, `readJournal`) and refuse on any difference; say the commit it runs from.

**M3, medium. A tunnel to the hosted database counts as this computer** (`address.ts`, `cleanStartTarget`).
*Tried with the functions alone:* `postgres.<ref>` at `localhost:5432/postgres` is `kind: local`. The run then asks a site of this computer whether it is shut, takes a copy from a local folder and checks no certificate, while the group's site may serve. The marks and the typed name still stand, but the name to type is `127.0.0.1:5432/postgres`, which says nothing.
*Fix:* a local run refuses a login with a dot in it and a database called `postgres`; the bench and any rehearsal have databases of their own names. That also keeps it off a developer's own working database.

**M4, medium. The files go before the database is known to be good** (in the builder's `585b5c659`, which answers the lead's point 3; *read*).
`filesGone()` asks the owner to empty the store before `work.problems()` runs for the first time. The files are the one thing here with no copy. If the check then says `not-first-day`, or the owner wants the copy put back, the papers are already gone.
*Fix:* run the check of the first day once before the files are asked for, and again in the last transaction. Say in the question which store is meant by its whole name: `…-backups`, which holds the way back, stands beside `…-files` in the console, and its lock is GOVERNANCE, which an administrator can pass.

**M5, medium. The way back is not written, ends by itself after a day, and has a trap beside it** (*read*; `infra/aws/backups.yaml` lines 124 to 165, DATABASE §10, INCIDENTS §6).
1. A copy put back after the emptying leaves the note, the barred logins and no pre-launch mark; the tool says `records-came-back`, "Ask the lead developer", and no document says what the lead does.
2. The copy is locked for one day and then removed. The note names it, also to a person who ends the run two days later, and nothing says that it is gone by then.
3. Supabase's own daily backups go back 7 days. For a week after the clean start that list holds days of the test time, and INCIDENTS names it as a way back: one of them put back over the group's real work brings the made-up data, with the pre-launch mark and without the mark of go-live. They cannot be struck out as the S3 copies can.

*Fix:* a "way back" of a few lines in the clean start's section (put the copy back, let the logins in, take the note off, which mark to set) and one case of it in the rehearsal; the time until which the copy is kept, said at the question and at the end; the moment of the clean start written into the record and into INCIDENTS: "never put back a day before it".

**M6, medium, for the part that empties. One transaction that drops everything needs about twice the locks the server plans for.**
*Tried* on the whole migrated schema, rolled back: 242 locks once the tables are held, 11,313 after the drop, against 64 × 100 = 6,400 planned for (`max_locks_per_transaction` × `max_connections`). It passed here in 0.6 s, alone, on spare shared memory. A smaller hosted server may answer "out of shared memory": the run fails closed, but it fails on the day, every time.
*Fix:* read both settings with the rights and refuse below what the drop needs, or have the owner raise the setting before; measure on the hosted plan with the look. Two more facts from the same trial: `pg_trgm`, `btree_gist` and `vector` stand in `public` and go with it, and the 9 scheduled jobs stay and run on the emptied database.

**M7, medium, another door. `?host=` sends the demo data and the test suites elsewhere** (`apps/web/scripts/demo-data-target.ts`; `packages/db/src/connection.ts`, `isLocalDatabase`; `packages/db/src/testing/local-database.ts`).
*Tried with the functions alone:* `postgres://…@127.0.0.1:54332/postgres?host=db.example.com` is `local` for all three, and the driver's own options say `db.example.com`, without TLS. The clean start refuses this form (`readAddress`). Older than this slice, which rewrites the demo loader's guard next.
*Fix:* move `readAddress` to `project-address.ts` and use it in all three.

**Low findings.** L1 to L9: follow-ups, but L2 to L5 are a line or two each.

| | What | Where | How confirmed, what is left | Smallest fix |
|---|---|---|---|---|
| L1 | Ctrl-C while the copy is fetched or checked leaves the whole database in a file on the owner's computer | `copy-store.ts`, `bucketCopies` | Tried with a stand-in for the AWS program, twice: one folder `copy-…` (only its owner may enter it) with the whole file each time | On SIGINT and SIGTERM remove it; at the start remove folders of an earlier run |
| L2 | A run that lost its session goes on to migrate and seed, on connections of their own, also after a second run has ended the clean start | `run.ts`, after `signOut` | Tried: second run ended, then the first migrated and seeded a finished database, and only then stopped. No row was lost: both steps may be repeated | Prove the session (`database.now()`) before each of the two |
| L3 | "The app's logins are barred until a run ends this" is said when the end was kept: the answer to the last commit was lost, or a second run had ended it | `run.ts`, `standing` | Tried: 0 logins barred, no note, and that sentence. Starting again answers `no-mark`, which is right | Set `standing` to `unknown` before the last commit too, with words for the end |
| L4 | A person's own frozen or forgotten window is called "another person" | `refusal.ts`, `someone-else` | Tried: the lock lasts as long as the first window | "Another person, or another window of yours" |
| L5 | Ctrl-C and Ctrl-D at a question are "A step of the clean start failed … ask the lead developer"; at the first question a bare `AbortError` | `run.ts`; `starter.ts` | Tried on a real terminal; nothing left, no lock, no session | A refusal of its own: stopped by you |
| L6 | "No copy holds" the pre-launch mark is not so for an archive | `database-marks.ts`; this page, *Where it keeps this* | Read, from what PostgreSQL documents of `--create`: an archive carries the database's comment, and `pg_restore --create` writes it. The documented put-back does not use `--create`. Not tried: the VM's own `pg_dump` is 16 | Correct both sentences; never `--create` in a document |
| L7 | A second run looks for records in six tables only; anything put back into the others is dropped unmentioned | `database.ts`, `recordsIn` | Read | Refuse when any table holds more than the seed makes, or show the count |
| L8 | Unknown objects are found by name alone: a second function of a known name, a column, a policy, a table in `storage` pass | `known.ts`, `strangersIn` | Tried: went through. The first three are in the copy; the table in `storage` stays | Say so in *What it cannot promise* |
| L9 | An assistant is known by exact names: with the listed ones taken out, this session passed with 86 other names that begin with or hold `CLAUDE` or `CCR` | `starter.ts`, `AUTOMATION` | Tried with the function alone | Match `CLAUDE` and `CCR_` by their beginning |

**The accidents of the lead's note, each through the whole tool**

| Who or what | What stops it | Left behind |
|---|---|---|
| A tired owner: wrong words, wrong project, lines pasted ahead | `not-agreed`, `project-differs`; of lines pasted at once only the first is taken | nothing |
| A wrong window or shell: a copied `.env`, `BOS_…`, addresses of two places, port 6543, `127.1`, `0.0.0.0`, coded commas and slashes, `?host=` | `environment-named`, `app-settings`, `address-…`. `PGHOST`, `PGSERVICE`, `PGOPTIONS` and six more change nothing | nothing |
| A tunnel | nothing: M3 | — |
| Another worktree or branch | nothing when it is ahead: M2 | — |
| An agent, a pipe, a workflow | `automated`, `no-person`; L9 | nothing |
| A live database marked by hand | `live`, if the mark of go-live is in its place; else nothing: H2 | — |
| A mark missing, a letter off, on the database in place of the schema | `no-mark`, `other-mark` | nothing |
| A copy of another database | `copy-other-project`; not one that was itself restored from an earlier copy: H1 | nothing |
| Two people, two windows, a release | `someone-else`, `release-running` | the first one's lock, while it lives |
| A colleague with a table open | `database-busy`, after 10 s | nothing |
| The connection cut at the copy, at the question, inside the emptying | `connection-changed`, `database-unreadable` | nothing: the mark, the rows and the logins as before; 0 sessions, 0 locks |
| The wire cut at the commit of the emptying, arrived or not | `database-unreadable`, "not known" | the note and barred logins, or nothing; a second run ends either |
| The connection cut after the emptying, after the sessions end, after the migrations, the seed, the last check | `connection-changed`, `database-unreadable` | the note, barred logins, 0 sessions, 0 locks; a second run ends each |

**The order: where something is gone and cannot come back**

| # | The moment | The way back | What stands before it | Enough? |
|---|---|---|---|---|
| 1 | The queue and the dead letters emptied | none | the owner's step | yes, on made-up data |
| 2 | The commit of the emptying | the copy, for a day | every refusal | no: H1, H2, M2, M5 |
| 3 | The app's sessions ended | not needed | the commit | yes |
| 4 | The files' store emptied | none, ever | the database emptied, made again and seeded; not yet checked | no: M4 |
| 5 | The Redis store emptied, new secrets for sign-in and the field app | the old secrets, if kept; without them a copy put back lets no one with a second factor in | nothing in the brief | keep the old ones until the lead has read back |
| 6 | The note taken off, the logins let in | none: no second run | the last transaction | yes, once M1 is closed |
| 7 | The S3 copies gone, by the owner or by themselves after a day | Supabase's daily backups, 7 days | nothing | only after the lead's reading back: M5 |

**The builder's fixes, looked at again** (`796021fcc` and `8a2904df3`, each in a copy of its own; only what answers a finding was read)

| Finding | State | Evidence |
|---|---|---|
| H1 | fixed, `796021fcc` | The copy's rows are now compared with the database's by a sum for each table, again with every table held. The four cases of H1 refuse with `written-since-copy` and leave 0 sessions, 0 locks, the mark and all rows; so do a row changed by one microsecond and an undated row. Tabs, line ends, `\.`, a 300 kB text, json, `NaN`, bytes, a generated and a dropped column do not refuse by mistake. 500,000 rows of 200 bytes take 3 s here; on the hosted database the whole of it travels to the owner's computer twice, once with the tables held: time it with the load test's rows, since the copy may be an hour old at most. Still to prove with a real `pg_dump` 17: the bench writes the copy itself |
| H2 | fixed, `8a2904df3` | After a clean start `public` says `shakti: started fresh on …`, and the pre-launch mark set again by hand refuses with `live`; so do the go-live words on the schema `app` or on a table. The lead's word is still needed for the trace |
| M1 | fixed, `8a2904df3` | Set inside the emptying: refused, all put back. Set after the seed: `live-too-early` says how to take it off, and the next run ends |
| M2 | fixed, but see H3 | |
| M3 | fixed but for one form | `localhost:5432/postgres` and `postgres.<ref>` refuse with `address-tunnel`. Percent-coded (`/%70ostgres`, `postgres%2E<ref>`) they still pass as local: decode both before they are compared. Low |
| M4 | fixed, but see M8 | The first day is checked before the files are asked for |
| M5 | partly | The time until which the copy is kept is said. The way back itself and Supabase's daily backups are still to be written. A copy put back now stands under `started fresh`, so the lines must say how that is taken off |
| M7 | fixed for the suites and the connection's own check | read; `demo-data-target.ts` still takes `?host=` |

**H3, high, new with `8a2904df3`. After a migration that fails, no run can ever end the clean start** (`database.ts`, `assertOwnMigrations`).
The migrator makes the schema `drizzle` and its table of applied migrations *before* the transaction that applies them (`drizzle-orm`, `pg-core/dialect.js`, `migrate`). When a migration fails, or the process or the connection ends inside it, which is the likeliest accident after the emptying, the table stays and is empty. The next run finds the table, reads 0 hashes and refuses.
*Tried* with the table left as the migrator leaves it: the first run says "Start again to end it"; the second and the third refuse with `other-migrations` ("0 only there, 472 only here. Start this from the commit that production runs"), which is not what is wrong. Left behind for good: the note, the logins barred, no tables. The bench's stand-in migrates in one piece, so no test sees it.
*Fix:* in the phase `again` the note's own hash decides; there, take an empty table as no table, and refuse only for hashes that this folder does not have. Add the point "inside the migration" to the interrupted runs, with the real migrator once it is plugged in.

**M8, medium, new with the same commit. A rehearsal on this computer tells the owner to empty production's bucket** (`run.ts`, `filesGone`).
*Tried:* a local run with one file in its own folder asks: "Empty the bucket shakti-prime-production-files in the S3 console now, with every earlier version." The store of a local run is `CLEAN_START_LOCAL_FILES`. A tired person at a rehearsal empties the real files, which no copy holds, while the testers work on them. `files-left` names the S3 console too.
*Fix:* the words come from the target: the folder's path for a local run, the bucket's name for a hosted one alone. One line, to be done now.

**Guards taken out one at a time** (in a copy of `bc6b77273`; the 80 tests of the refusals and the interrupted runs, and the folder's 36 unit tests)

| Guard | Tests that fail without it |
|---|---|
| From the builder's lists: the mark of go-live | 4 |
| The site after the answer; the tables held; the same session; the unknown objects again inside; whose copy it is; the records before the second question | 1 each |
| Written since the copy | 2 |
| Of my own choice: the site asked three times | 1 |
| The session never closed by age | 1 |
| The note kept by a second run | 9 |
| **A redirect of the site is not followed** (`site.ts`, `redirect: 'manual'`) | **none** |
| **A copy started after it was kept** (`copy.ts`, `checkCopy`) | **none** |

L10, low: the last two need a test each (a stand-in site that answers 307 to a page that says it is shut; a copy whose head is later than its name). The builder's table holds for the 8 of its guards that I tried.

**The second look at the fixes** (`fe09536ee` and `bda033719`)

| Finding | State | Evidence |
|---|---|---|
| H3 | fixed, `bda033719` | Tried: the migrator's record left empty, the second run ends the clean start. The real migrator is still to be put through the same |
| M8 | fixed, `bda033719` | Tried: a local run names its own folder; the bucket's name is asked for by a hosted run alone |
| M3 | fixed, `bda033719` | Tried: the two percent-coded forms refuse with `address-tunnel` |
| L2 | fixed, `fe09536ee` | Tried: cut inside its migration, the first run no longer seeds after the second has ended |
| L1, L4 to L7, L9 | fixed, `fe09536ee` | Read, each with a test where one is possible, not run by me |
| L3 | partly | Tried: the first run of L2's case still says "the app's logins are barred" when a second run has ended it: `connection-changed` cannot know. Say "Start again: the tool reads it from the database", as `unknown` does |
| L8 | open | a line for *What it cannot promise* |

**L11, low, new with `fe09536ee`. A missing note is read as an end** (`run.ts`, the last `catch`). *Tried:* the note taken off by hand after the seed. The run says "Another run has ended this clean start in the meantime: nothing is left to do", while both logins are barred and nothing was started fresh; every later run answers `no-mark`. Since H2 an end always leaves `started fresh`, so only `live` can mean one. *Fix:* take `no-mark` out of that list.

**The ranking as it stands at `bda033719`**

| | Open | For whom |
|---|---|---|
| Critical, high | none. H1, H2 and H3 are fixed; **H2's trace needs the lead's word** | the lead |
| Medium, before the part that empties is written | **M6**, the locks: nothing in the code yet. **M5**, the way back and Supabase's daily backups: to be written with the owner's steps | the builder |
| Medium, with the demo loader's guard | **M7**, the rest: `demo-data-target.ts` line 60 still reads `?host=` as this computer | the builder |
| Low | L3 in part, L8, L10, L11 | the builder |

**Found sound.** Each cut of the connection and of the wire, before and after both commits: nothing half done, no session, lock or login left over, and a second run ends it. Two runs at once, a run beside a release, a person with a table open. `PGHOST`, `PGSERVICE` and seven more names lead nowhere else. The question takes no answer but its own. The logins' list and the reading of an address were moved without a change of what `migrate.ts` and the demo loader do. No workflow, seed, migration or package script changed in the early check, and none drops or empties a table. The slice's 92 tests of the clean start pass here.

**Not done, and why**
- The journeys: not run and no sign-in tried; no screen or route changed in the early check.
- The full security suite, lint and typecheck: not run by this lane; the builder's counts were not repeated.
- Three guards of my own choice were not taken out, since the shared lock was held by another slice: the certificate of a hosted address, the copy read to its last block, and the database's address kept from the AWS program.
- A real copy: the VM's PostgreSQL tools are 16 and the server is 17, and this lane runs no container. It is the first thing to prove: a `pg_dump` 17 of the migrated and seeded database, read by the tool, must be found the same.
- Kills of the process at each step: the builder's seven points were run as part of its tests, not repeated by other means; my own cuts were of the connection.
- The builder's *look* (`look.ts`) and the files' store were read only where a finding led there; they need a review of their own with the part that empties.
- Anything hosted: no request was made. What Supabase allows its `postgres` login stays with the six readings of the report.

### 25-12-2026, seat 18 (lane 1116): part one, what empties

Reviewer: Opus 5.6 at high. The code reviewed is `199ba1e29`; what came after it on this branch is not judged here. Every trial ran on databases of my own on 127.0.0.1:54331, with PostgreSQL 17.6's own tools; no request left the VM. "Tried" means that the whole tool ran, with the real `work.ts`, on a database made by every migration, with rows in 174 tables.

**Verdict: no, the owner may not press it yet.** Not because it could empty the wrong database or lose a record: I found no way to do either by a cut, a kill, a second run or a bad copy; the one way to lose a row is N2. Two things stand in the way:
1. **On production it would only refuse** (N1; and on Windows perhaps also over the copy, seat 14's R2).
2. **On a bad day it leaves the owner stuck or misinformed:** a way back that ends earlier than promised (N3) and that drops before it has seen the copy (N6), and rows of a table made during the comparison that go unsaid (N2).

**First to be changed:** N1, N2, N3 and N6, with seat 14's R2 and R4. The lead has ruled on all of them already. **And before the day itself:** `look` on production without `stranger`, one real copy opened on the owner's own computer, the two tests that say `NOT PROVED HERE` run there, and the way back walked once more after these changes.

| | Severity | What | State |
|---|---|---|---|
| N1 | high | On production the tool always refuses: a schema of the app's own is on no list | tried |
| N2 | medium | A table made while the copy is compared goes with its rows, in silence | tried |
| N3 | medium | The way back is shut from step 11 on, with words that are not so | tried |
| N6 | medium | The way back drops the tables before the copy was seen | tried |
| N4 | low | Things in Supabase's schemas that stand on the app's tables go unnamed | tried |
| N5 | low | A look without a network goes on for 20 seconds and says one reason eight times | tried |
| N7 | low | A note written over by hand leaves a state that no word ends | tried |
| N9 | low | No test notices when the database's address is given to the AWS program | tried |
| N8 | low | "Nothing was changed" when the logins were just barred (seat 14's R5, medium there) | tried |

#### The findings
**N1, high. On production the tool always refuses: it does not know a schema that the app itself makes there** (`packages/db/src/clean-start/known.ts`, `strangersIn`; `packages/db/src/app-schemas.ts`).
Migration `0411_sr1_realtime_policies.sql` makes the schema `bos_realtime`, with two functions and two rules on `realtime.messages`, but only where Supabase's `realtime.messages` exists: on a hosted project, never on a local Postgres. The schema is in neither `APP_SCHEMAS` nor `SUPABASE_SCHEMAS`, so no test here could show it. *Tried,* with stand-ins for Supabase's three schemas and the migration's own text: `look` and `empty` both stop with `stranger … (the schema bos_realtime)`. Nothing is changed. The refusal then tells the owner to find out who made it and "take it away by hand", which would cut the live screens' channels off.
*Smallest fix:* name it in `known.ts` as the app's own schema that stays (its migration replaces everything in it when it runs again), and give the rehearsal's database the stand-ins of `realtime.messages`, `realtime.topic()` and `auth.jwt()`, so that this migration does its work there too.

**N2, medium. A table that somebody makes while the copy is being compared is emptied and dropped with its rows, in silence** (`run.ts`, `empty`; `work.ts`, `emptyTables` and `dropNext`).
In the emptying's one transaction the strangers are looked for first, then every row is compared with the copy, then `emptyTables` reads the list of tables anew and empties whatever stands in the app's schemas. The tables are held, but a new one can still be made, for as long as the comparison takes (minutes on a full database). *Tried, five ways, the whole tool on a migrated database:* a table with one row, made by hand in another session. Before the strangers are looked for: refused, by name, twice of two. After it, while the comparison runs, at the logins' bar, or right after the emptying is kept: gone, three times of three, and nothing said. No copy holds that row, which is what H1 was about.
*Smallest fix:* `assertNoStrangers` once more at the end of that transaction, beside the marks that are read last (a refusal there takes everything back), and once at the head of `clear`.

**N3, medium. The way back is shut from step 11 on, and says something untrue** (`back.ts`, `noWork`; [DEPLOY §6](../../runbooks/deploy.md#6-the-clean-start-once-before-the-groups-first-real-record), step 11 and *The way back*).
The runbook promises the way back "until the group's first real record". Step 11 invites the first Executive, which is a row in `users`, and from then on `back` refuses. *Tried:* after a clean start with one user in it, `back` answers `records-came-back`: "A clean start was stopped in the middle here, and the database holds records again: a copy was put back (public.users). Do not go on." None of that happened. So what steps 12 to 14 are there to find (the site does not open, a schedule does not run) is found when there is no way back any more. Nothing is lost; the person is stuck.
*Smallest fix:* say in the runbook that the way back ends with step 11, move everything that can fail before it, and give `back` words of its own ("somebody has begun to work here: ...").

**N6, medium. `back` takes the tables away before anybody has seen that the copy is there and whole** (DEPLOY §6, *The way back*, steps 2 and 3; `back.ts`).
Step 2 drops everything, step 3 then fetches the copy and compares its SHA-256. *Tried:* after `back`, `empty` answers `live` and `back` finds nothing more to do, so if the copy is gone (30 days), damaged or its line not at hand, production has no tables, its logins are barred, and none of the three words helps. Until then it had a good first day's database. Nor does a step say to keep the line of step 3 of the clean start, which alone names the SHA-256 once the note is off.
*Smallest fix:* put step 3 before step 2, and "the line goes into the record" into the table's step 3.

**N4, low. A thing of somebody's in one of Supabase's schemas that stands on the app's tables goes with them, unnamed** (`work.ts`, `dropNext`, `cascade`; `known.ts`, `strangersIn`). Seat 14's R3 has the view and the foreign key; *tried besides:* a trigger on `auth.users` that calls a function of the app, and a column of `storage.objects` with a type of the app, **with what stood in it.** Both gone, nothing said. The rows of the tables themselves, in `auth`, `storage` and `vault`, all stayed. *Fix:* as R3.

**N5, low. A look that loses the network keeps on for 20 to 25 seconds and then gives the same reason eight times** (`look.ts`, `check`). *Tried,* cut for good at the 8th to the 11th statement. *Fix:* end after the first `database-unreadable`.

**N7, low. A stopped run whose note is written over or taken off by hand cannot be ended by any word, and is told untrue things** (`database.ts`, `phaseIn`). *Tried,* 12 ways (emptied, dropped or made again; the owner's mark set over the note, or no comment; `empty` and `back`): all 12 refuse, with every login barred. After the owner's mark, `back` says "this would remove the tables of a database that is whole", and with no comment both say "if it was emptied already, there is nothing to do". *Fix:* one line in the runbook, "between a stopped run and its end nobody touches the comments", and words for a database whose logins are barred: "a clean start was stopped here and its note is gone; ask the lead developer".

**N8, low. "Nothing was changed" when `back` has just barred the logins** (`back.ts`, `standing`). *Tried:* the connection cut at the answer of the commit that bars them: the logins barred, and that sentence. The site would answer nobody and no one would know why. *Fix:* set `standing` before that commit, as `run.ts` does with `unknown`.

**N9, low. The filter that keeps the database's address from the AWS program has no test** (`files-store.ts`, `awsAnswer`; `pg-tools.ts`, `settings`). *Tried:* taken out, every test passes. *Fix:* one test with a stand-in named `aws` on the PATH that writes down the names it is given, and the same for `pg_restore`.

#### The findings of the early check, again
| | State | How, this time |
|---|---|---|
| H1 | settled | Run: a row changed, a row removed, a new row dated last year, one letter changed with every date kept, a row written between the question and the held tables: 5 of 5 refuse `written-since-copy` with the table named. N2 is what is left of it |
| H2 | settled | Run: after a clean start 500 new rows and the owner's mark set again by hand: `live`. Only the day itself taken off by hand opens it again |
| H3 | settled | Run: cut and killed inside the real migrator, the next run ends it |
| M1 | settled | Run: the go-live mark set while the copy is compared: `live`, all put back. Set just before the note is written: `live-too-early`, with the way out |
| M2 | settled | Run: one migration more, one fewer, a changed folder, another commit: 4 of 4 refuse |
| M4 | settled | Run: with the roles' rights lost after the seed, `not-first-day`, and the files are not asked for |
| M5 | in part | Run: the way back works, from its first line to its last. N3 and N6 are open |
| M6 | settled | Run: the committed test: the one transaction stays within the number `look` names, the dropping below it |
| M7 | settled | Run: `?host=`, `?hostaddr=`, two hosts, a percent-coded host, no host: the suites, the connection and this tool refuse 5 of 5. `demo-data-target.ts` takes the same reader (read) |
| L2, L3 | settled | Run: the first run loses its session inside its migration, a second ends the clean start; the first does not seed, and says that it cannot know |
| L4 | settled | Read, and seen in 24 refusals of a second window |
| L5 | settled | Read, with its unit test; not run on a terminal again |

#### What held, and with how many trials
- **The two tests that print `NOT PROVED HERE` in CI ran and passed here.** All seven files of the clean start's tests: 148 of 148 (two of the files in the worktree, since they ask git).
- **The connection cut, 2,450 times,** the statements numbered from what the tool sends:

| Part | Statements | Cuts | What was left, and the next run |
|---|---|---|---|
| The emptying's transaction | 263, all | 526, before and after each | 525 as before, whole; one (the commit's answer) emptied, noted and barred, and ended by the next run |
| The dropping | 1,208, every third | 419 | 36 states, each with the note, all logins barred, no row, no lock, no session; **each** ended by a next run, line for line a first day |
| Seed, first day, files, the last transaction | 93, all | 98 | the note, or ended; 52 states ended by a next run |
| `back` | 1,275, all | 1,323 | 37 states; each ended by `back` again |
| `look` | 84, all | 84 | the database as it was, line for line |

  The migrator's 7,300 statements are one transaction; I cut there with SIGKILL only (below), seat 14 at 194 places.
- **The process killed with SIGKILL, 29 times** on one database, one after another, 21 in `empty` and 8 in `back`: the same states, and in the end a first day, 0 lines of difference.
- **Two at once:** `look`, `back` and `empty` started beside a run at 12 places, inside the emptying and inside a drop too: 24 of 24 of `back` and `empty` refuse `someone-else`, and the first run ends as if alone.
- **Real copies:** 29 bad ones of 29 refused with nothing changed: 17 lengths from nothing to one byte short, a wrong byte in the data, 4 kB of it zeroed with the list whole, no data, a table's rows or the whole table missing, the head of version 16 or of a later one, another project's of the same shape, one row less, one row changed, yesterday's, a wrong SHA-256. A byte changed in the copy's *structure* is seen by the SHA-256 alone, and so is a copy replaced in the store after the question: the way back compares it.
- **Marks of go-live, 24 forms:** any word on `public` or on another schema of the app stops it, whatever its case or language, one space too. Not an empty comment, as the report says; nor a word on a single table other than `shakti live`; nor `shakti live` on a login.
- **Supabase's own,** in the database `postgres` with the real scheduler and Supabase's real schemas, a made-up user in `auth` and a made-up secret in `vault`: 113 lines of its tables, rows, rights, rules and extensions are the same after `empty` and after `back`, but for the scheduler's own counter; nine jobs before and after. The dropping holds none of its tables. The **migrations** hold `auth`'s and `storage`'s tables for as long as they run, because Supabase's own extension does so at each `create policy`; every release does the same.
- **The way back walked by the runbook's words,** with a real copy and PostgreSQL 17.6's own tools (`pg_restore` on Linux, not PowerShell): from an ended clean start every line of the database is back as at the copy, 0 of 8,500 differ, nine jobs, and `look` finds nothing. From a clean start that was stopped before its migrations, everything but the jobs: **none of the nine stands,** step 6 says to schedule them by hand, and `look` says "Nothing here would stop the clean start now" without a word of it. Nine slips tried (a step left out, done twice, done out of order, cut off in the middle, the list not made): each is refused by `pg_restore` or by the tool, or does no harm.
- **A stopped run, then a release with one migration more:** `empty` refuses for good, `back` goes through. The way out is the copy, the release, a new clean start.
- **Memory and time:** 1 GB of rows is read with 120 MB above rest, 6 seconds each way. One row of 50 MB takes 23 seconds, and it grows with the square of its length; the app has none like it.

#### The three guards not taken out before
The certificate: three ways out of it (not checked, not asked for, a hosted address taken for a local one), each noticed by `connection.test.ts`. The reading to the copy's last block: its program's failure not read, a copy that ends inside a table, its SHA-256 not compared, each noticed by one test. **Not noticed (N9):** the address kept from the AWS program (`awsAnswer`: the whole filter taken out, and the small letters alone), and this shell's settings kept from `pg_restore`; 89 security tests and the unit tests pass without them.

#### Not tried
Anything hosted. Windows and PowerShell (seat 1's half). A copy made by a real server of version 16: `pg_dump` 16 refuses to read this one, so only the copy's head was changed. Ctrl-C on a terminal, which was tried in the early check. Two thirds of the single statements inside the dropping.

### 25-12-2026, seat 14 (lane 1059): part one

Reviewer: Opus 5.6 at high. The code judged is that of `98777b708`. **Seats 18 and 1 work beside me.** Left to seat 18 (lane 1116): its own findings again, the emptying's one transaction, the way back by the runbook's words. Left to seat 1 (lane 1117): the one hosted name, the shut site, the workflows, the made-up data's loaders, DEPLOY on Windows, the removed tests. All trials ran on databases of my own on 127.0.0.1:54331, with PostgreSQL 17.6's own tools; nothing left the VM.

**Verdict: no, part one is not done yet.** What empties is sound: no cut, colleague, release or worker made it lose a record that no copy holds, but for seat 18's N2 and R7 below, nor stop half done. What fails is at its edges: **on production it cannot run at all (N1, and R2 on the owner's Windows), and one slip on the day leaves a state that neither `empty` nor `back` can end (R4).** To be mended before part one is called done: N1, N2, R2, R4, R5, R6 (each a few lines).

**Before the owner ever runs it,** besides: a real copy of production opened by this tool on the owner's own computer (Windows, its PostgreSQL 17); `look` on production without `stranger`; the six readings of the early check; the hour timed with the load test's rows, since every row is read twice.

| | Severity | What | State of the evidence |
|---|---|---|---|
| R1 | high | seat 18's N1: the schema `bos_realtime` | tried |
| R2 | high | On Windows no real copy opens | the tool's part tried; what Windows prints, from PostgreSQL's source |
| R4 | high | The first Executive invited before the run has ended: nothing can end it any more | tried |
| R5 | medium | `back` says "Nothing was changed" with every login barred | tried |
| R6 | medium | What is made after the emptying is not seen: "as on its first day" is then untrue | tried |
| R3, R7, R8, R9 | low | the look; repeatable read; three sentences; six guards that no test holds | tried; R8's first read |

**R1, high, is seat 18's N1,** found apart from it: that schema, made by migration `0411` on a hosted project alone, stands on no list of `known.ts`, and every run and every look refuses with `stranger`.

**R2, high. On Windows no real copy opens** (`copy.ts`, `startedAt`; `contents.ts`, `eachLine`).
The owner starts the tool on Windows. PostgreSQL's own source (`src/bin/pg_dump` of 16.16, looked up after the review; 17's was not at hand) settles one half and leaves the other open:
- **The time, certain.** `dumputils.h`, lines 21 to 36: "We don't print the timezone on Windows"; the format there is `"%Y-%m-%d %H:%M:%S"`, without `%Z`. `pg_backup_archiver.c`, line 1210, writes "Archive created at" with it. `startedAt` asks for ` UTC` at the end of that line, so it refuses every copy there. This alone is the finding.
- **The line ends, not shown.** `SetOutput()` opens the output for binary writing (`PG_BINARY_W`), standard output too, so a carriage return at each line's end is rather unlikely. The one place that sets standard output itself to binary on Windows (line 2332) is for writing an archive, not for reading one, so it is not ruled out either. To take one off is a precaution.

*Tried,* with the real tools behind a filter that makes these differences: each alone and both together refuse with `copy-does-not-open`, "Do not go on without a copy that opens". Nothing is changed, but it happens on the day, inside the hour, and `look` says before that nothing would stop the run.
*Fix, tried in a throwaway copy:* ` UTC` may be missing (the tool sets `TZ` itself), and one carriage return is taken off a line's end (one inside a value is written as `\r`, so none is lost). With it the whole way goes there **and back** with such tools, a list made with Windows line ends among them: 0 of 8,497 lines differ from the database before, to the microsecond.
*And:* `look` should open a copy when one is named (any of the 6-hourly ones), so that this is known a week before. The two tests that need the tools do not show it on Windows as they stand: the last step of the second takes the bench's stand-in for `pg_restore`, a bash script (*read*).

**R4, high. One row written before the run has ended, and nothing can end it** (`run.ts`, `firstDay`, `secondTime`; `back.ts`, `noWork`).
While the run waits for the files to be emptied, which can take long, the owner goes on to step 11 in another window. The script that invites the first Executive signs in as the database's owner, whom the bar does not stop. *Tried:*
1. The run refuses with `not-first-day` and says "Start again, which empties it once more".
2. Started again, twice: `records-came-back`, "a copy was put back … Do not go on". No copy was put back.
3. `back` refuses in the same words.
4. By hand it does not go either: `delete` is refused by `team_membership_changes is append-only`, and with it the row in `users`.

Left behind: the note, every login barred, the site shut, until a developer turns off a ledger's guard by hand. Any other row written then does the same.
*Fix:* behind the note nobody of the app can sign in, so what stands there was written by the owner's own login since: name it with its number, ask for that number, and empty again. The refusal stays for a copy that was put back, which can be told by the companies' times. In DEPLOY, step 11 says "only after *The clean start is done*".

**R5, medium. The way back says "Nothing was changed" when every login is barred** (`back.ts`, `standing`).
*Tried:* the connection lost at the commit that bars the logins, after an ended clean start. The words are `database-unreadable … Nothing was changed.`; five of five logins may not sign in. A person who then thinks better of it and opens the site opens one in which nothing works, and `empty` answers only that the database was started fresh.
*Fix:* as in `run.ts`, another standing before that commit, with words of its own.

**R6, medium, the like of N2 in what is no table. Nothing looks for strangers once the database is emptied** (`run.ts`, `firstDay`).
*Tried,* made by hand while the run asks for the files: a function, a view, a schema, a login, a job every minute, a rule that lets `anon` read every customer, and the forced row security of `accounts` taken off. The run ends with "The database is as on its first day" and all seven stand in the group's database. *Tried too:* a release with one migration more, started as the tables are made again: the run ends as done, with a table of another commit. Made while the copy is compared, the function and the view go in silence, the schema and the login stay.
*Fix:* `assertNoStrangers` and the migrations in both directions in `firstDay`, which runs twice. It does not see a rule or a right of a known table; the rehearsal's comparison does.

**R3, low. The look says "Nothing here would stop the clean start now" where the run refuses** (`look.ts`). 51 states of the bench, each through the look and then the run: they agree on 44, and for 2 more the look says that it cannot know (a colleague's open transaction). The other five:

| State | The look | The run |
|---|---|---|
| A table in one of Supabase's schemas points at one of the app's | ready | `work-failed` (0A000) every time, nothing changed |
| A view in one of Supabase's schemas reads a table of the app | ready | on the bench it stops after the emptying (2BP01); `work.ts` drops with `cascade`, so there the view goes unmentioned (*read*) |
| No company in the database | ready | `not-the-app` |
| A record made at `infinity`; the database set to write dates another way | ends in a bare error, which the command words as "Keep the site shut and ask the lead developer" | `work-failed`, nothing changed |

*Fix:* look, with the strangers, for what stands on the app's tables from outside its schemas; catch the last two.

**R7, low. With `default_transaction_isolation` set to repeatable read the held tables prove nothing** (`database.ts`, `transaction`). *Tried:* a colleague's row, kept while the run waits for the table: under PostgreSQL's own setting `written-since-copy`; under that one the run goes through and the row, which the colleague was told is kept, is in no copy. The first statement fixes what is seen before the lock is there. Nobody sets this today. *Fix:* `begin isolation level read committed`, one line.

**R8, low, words.** (a) A second run says "Its copy is backups/production/…", which is gone after a day; the one kept for 30 days is `clean-start/production/…` (`keptKey`; *read*). (b) A full disk while the copy comes down is "Check that you are signed in to AWS, or make a new copy" (*tried*; the half file is removed). (c) A release that ran behind the question is "find out who still writes" (*tried*).

#### What held
**The copy, H1, with the real tools.** A dump made as the backup makes it, by `app_backup` with the build's own arguments, of a database with rows in 189 tables and about 2,960 odd values (texts of a megabyte, tabs, `\.`, a whole false `COPY` line, `infinity`, years before Christ, `NaN`, the largest whole numbers, arrays with nothing in them, addresses, vectors of 1,024 numbers, json): found the same. Then one change at a time, each named by the right table and no other: a row taken out of each of the 189; one microsecond in 172; a row added in 50 (the rest do not take a second row, or have no key of that form); one change for each of 17 types. `xid8` stands only in tables without rows. Of 30 copies cut short, 30 were noticed without their SHA-256. A changed byte in the copy's structure is seen by the SHA-256 alone.

**The way back,** cut inside it four times, begun twice, begun by two at once, its `pg_restore` killed in the middle, and walked to its end by the runbook's commands: every row, object, right, rule, job and login as before. PostgreSQL's own comment on `public` alone is not put back.

**The cuts,** on a whole database of the app, the whole tool behind a proxy that counts what it sends. A run sends 9,225 statements. Another session, asked before **each** of them, saw 36 states and no other: full and marked; emptied, noted and barred; the steps of the dropping; the migrator's empty table; made again. Cut for real:

| Part | Cuts | After it |
|---|---|---|
| The 605 statements up to the emptying's commit | 1,210: each before it was sent and each right after its answer | 1,209 as before, compared line for line each hundredth; one emptied, noted and barred |
| The start of a second run (117), and each statement of the 33 transactions of the dropping | about 1,300 | the note, the logins barred; the next run went on from there, as each cut run was itself the next one |
| The migrator: its first 90 statements, then one in 40, its last 7 both ways | 194 | no table, or all of them |
| The seed, the first day, the files, the last transaction: each statement but 23 alike | 79 | open and barred; the last commit's lost answer: ended, "whether this was kept is not known", and the next start says that it was |
| `back.ts` | 704 | as before, or the next step; R5 |

No session, lock or half step was left after any of them, no run hung, and the last run of each series left a first day, line for line. So the migrator's one transaction was watched at each statement and cut at a sample; its commit was cut both ways.

**Colleagues, the whole tool on a whole database.** A row kept behind the question, or while the run waits for the table: `written-since-copy`. A transaction left open: `database-busy` after 10 s, before the emptying and after it. A release at the question: refused, a new copy needed; as the tables are gone: `release-running`, and the next run ends it. The nine jobs run while the files are asked for: no harm. Five workers that sign in without end: refused 28000 every time from the emptying to the end, in again after it.

**Clocks, commits.** This computer's clock 3 hours before, 3 behind and 400 days off changes nothing. The site's may be 50 s from the database's and not 90; a copy of 59 minutes goes and one of 61 does not. A branch ahead of the site, a site without a commit, a new or changed file in the folder: `other-commit`.

**`main`'s seven new migrations** (`0472` to `0478`, one new table), in a trial merge without a conflict: nothing is unknown to the tool, a first day holds no work, and a full database emptied is a first day, line for line. What a migration of tomorrow can break: a row it writes into a table that is not in `FIRST_DAY_TABLES` ends every run in `not-first-day`, after the emptying; the rehearsal shows that in CI. What a migration does on a hosted project alone shows nowhere, which is N1.

#### Guards taken out one at a time (addendum)
35 of my own choice, one line each, in a throwaway copy of `98777b708`: the folder's unit tests (without `commit.test.ts`, which needs this repository's own git), then the refusals, the interrupted runs, the way back, the look and the rehearsal, until one failed. With nothing taken out all of them pass there.

| Noticed by | The guards: 29 |
|---|---|
| The unit tests | the owner's exact address; more files than one page |
| The refusals | the copy compared, and its hour asked, with the tables held; the marks read last; the first day looked at in the last transaction; the day left behind; the files read before the question; a release beside the run; the same session; the sum over the rows; the columns; the SHA-256; whose copy it is; every table in it; `pg_restore` ended well; version 17; a tunnel; the owner of every object; a login nobody knows; go-live words on any schema; a changed folder |
| The interrupted runs | the tables held; no record before a second emptying, and none left after one; the site asked before the end; the sessions ended |
| The way back | no record, asked again with the tables held |
| The rehearsal | the ledgers' guard let go, without which nothing can be emptied |

**R9, low. Six are noticed by no test:**

| Guard | Where | Without it |
|---|---|---|
| A scheduled job that nobody knows | `known.ts`, `strangersIn` | it is no stranger, and goes on running in the group's database |
| The app's jobs taken off in the emptying's transaction | `work.ts`, `emptyTables` | they run on tables that are going |
| The nine jobs asked for on the first day | `work.ts`, `problems` | a clean start ends as done with none of them; seat 18's N3 is the like on the way back |
| The logins read back once they are barred | `database.ts`, `setLogins` | a login that stayed open is not seen |
| A clean start asked for again with the tables held, on the way back | `back.ts` | a mark that changes behind the question is not seen; the look for records still stands beside it |
| The site asked again behind the question, on the way back | `back.ts` | a site that was opened meanwhile |

*Fix:* a case each. The bench has no `cron.job`, which is why the first two pass; the rehearsal has one, and needs a job by hand, and one job less after the migrations. `clean-start-repository.test.ts` and `clean-start-made-up-data.test.ts` were not run in this series.

#### Not checked
- Windows itself, PowerShell, the AWS command line, Supabase's pooler and its rights: stand-ins or reading alone.
- The files' store on S3; a database of production's size, and with it the hour.
- The full security suite, the typecheck and the lint: the builder's counts were not repeated. The rehearsal's five tests passed here with the real tools, none skipped.
- **Asked by the lead:** DEPLOY §6 does not name the two PostgreSQL 17 tests as a step.

### Part one, one hosted name, seat 1, lane 1117, 25-12-2026

Reviewer: Opus 5.6 at high. Read at `2caa9e3b2` against `main` (`f89d5d880`). Everything ran on 127.0.0.1, with the slice's own database on 54331 and a built server on 3031; no request left the VM. *Run*, *looked at* or *read* says how each finding was established. The trials were made in a throwaway copy; no file of the slice was changed but this section.

**Verdict.** The one hosted name, the shut site, the workflows and the guards on a hosted database hold. **E2 is mended before part two is called done**; E3 to E5 are lines of DEPLOY and one script, and go with part two. None of these holds up the documents part. **E1 is older than this slice and does not block its merge, but no release can be built until it is solved:** the lead decides where.

#### Findings, ranked

| | Severity | Where | What is wrong, and how it shows | Fix | Evidence |
|---|---|---|---|---|---|
| E1 | high, older than the slice | `release.yml`, step *Build* (`pnpm exec adapter-nextjs build`); `apps/web/src/proxy.ts` as a Node proxy | Amplify's adapter stops after `next build`: "middleware asset … `@opentelemetry/api` is a directory link the middleware compute cannot package: the package sits in … a pnpm store". The first release would stop at *Build*, with production's database untouched, and nothing could ever be deployed | A choice for the lead: a flat install for the release's build alone (`nodeLinker: hoisted`), or an adapter that packs pnpm's links. Then CI runs the adapter's build, so it is seen before a release | Run twice, on this branch and on `main`: the same error. In a copy whose `node_modules` came from this worktree; not run in CI |
| E2 | medium, **mend first** | `apps/web/scripts/demo-data-target.ts`, `madeUpDataTarget()` (the `local` branch) | A database at a `localhost` address is never asked for its marks. With the mark of go-live on it, the demo data went in whole (11 people, 5 customers, 6 leads) and so did the load seed (3 people), also through a tunnel with the login `app_user.<project>`. The lead's rule is that neither can run once the group has started. For whom: the owner or the lead with a tunnel to production, or with a copy of it on this computer | Read the marks for a local address too and refuse when `live`; the pre-launch mark stays unasked there. One call and one test | Run |
| E3 | medium | DEPLOY §6 steps 9 and 10; `set-production-secrets.ps1` | (a) "The vault's own value is taken out first": no script can take a value out of the vault. If it is left, part 4 puts the **old** sign-in secret back and says *done*, and step 9's reading back (*closed* still) does not notice. (b) The script reads back the field app's two keys but no part makes or asks for them; point 1 of the brief says it does. By hand, a key must be written as escaped text inside the JSON file of part 9. The first release meets the same. (c) Part 9 refuses an empty value, so it cannot take the vendors' values out; the step does not say where that is done | Part 4 asks "make a new one?" and keeps the old value under another name in the vault; a part that makes the field app's pair; step 10 names the Secrets Manager console. Read back that the secret has a newer version than step 1 | Read |
| E4 | medium | DEPLOY §6, steps 1 and 12 | `aws amplifygen3 var set …` is given with no folder. The command reads the app from `apps/web/amplify.jsonc`, as `production-lib.ps1` and `release.yml` say, and both run it there. In a new PowerShell window it does not know the app | "In the folder `apps\web`", or a small script that shuts and opens through `Set-PlainVariable`, which also keeps the 3 KB check | Read |
| E5 | medium | DEPLOY §2 steps 2 and 10, §5; DATABASE §10; the skill `migrate-hosted` | The commands for the workflows no longer fit them: a release started with `-f seed=true` alone lacks the required `backup`, and `-f environment=…` names an input that is gone, so GitHub refuses each. `release.yml` sends the owner to DEPLOY §2 for the copy, and §2 says nothing of it. The brief wanted §5 changed in the same commit | Part two, before the first run of either | Read |
| E6 | low | `release.yml`, *A copy made just before this release* | The copy's age is looked at once, before the first approval. The approval of the migration may come a day later, and "re-run the failed job within a day" migrates without a new look. Copies are kept about a day, so the way back may be gone by then | The same look again just before the migration, or a line in DEPLOY: older than two hours at the second approval, start again | Read |
| E7 | low, older | `apps/web/src/auth/deps.ts`, `productionConfigProblems()` | A hosted server starts with `DATABASE_URL`, `DATABASE_URL_AUTH`, the certificate or the files bucket missing; with a blank or one letter in the Redis, QStash or Turnstile values; with forty blanks as the sign-in secret; with Cloudflare's other published site keys (those that end in `AB`, `BB` and `FF`); and with `https://localhost` or the dropped site as its address. *Production is ready* then stops the release for the database, not for the rest | Trim before looking; add the two addresses, the certificate and the bucket to the list; the site key's pattern takes `[ABF]{2}`; the address must be the one site | Run, table below |
| E8 | low | `closed-answer.ts`; `apps/field/messages/en.json` | Not everybody is told that the site is closed. A signed-in person who saves a form reads "Something went wrong on our side. Please try again in a minute."; so does a phone, since the field app's words have no `site_closed`. Nothing is lost: the form keeps what was typed | `site_closed` in the field app's words; for the website, say in DEPLOY that the testers are told before | Run; looked at |
| E9 | low | `site-shut.test.ts`, `release-workflows.test.ts`, `tools/load` | 12 guards that no test notices when they are taken out (list below) | One case each; the two of the shut site first, since their test says "whatever the method or headers" | Run |
| E10 | low | `proxy.ts`, `closedAddress()` | The closed answer is a rewrite to a whole address. With `next start -H 127.0.0.1` Next.js takes it for another site and asks itself without end: every page and route hangs, and only the health address answers. Not so without `-H`, nor in Amplify's adapter, which takes the path alone | Let the proxy give the answer itself; the route `/closed` and its header then go | Run |
| E11 | low | `release.yml`, *What production serves now* and *Production serves this commit* | Both read the health address with `curl -f`, which gives nothing for 503, though the shut site names its commit on purpose. A release made while the site is shut skips the look for a commit nobody approved, waits 20 minutes and ends red | Without `-f`; the last step may then say "shut" and stop there | Run against a stand-in |
| E12 | low | DEPLOY §6, for Windows PowerShell 5.1 | (a) The way back puts the database password on a command line, where the window's history keeps it; the scripts promise never to. (b) `pg_restore` and `pnpm` as typed: PostgreSQL's installer adds no PATH, and `pnpm` is a `.ps1`, which Windows refuses until the owner allows it. (c) Step 5 installs packages inside the hour that began at step 3. (d) `clean-start.ps1` takes a path in quotation marks for no file; `set-production-secrets.ps1` strips them | A hidden prompt into `$env:PGPASSWORD`; `pnpm.cmd` and the tools' folder; step 5 before step 3; one `.Trim` | Read |
| E13 | low | DEPLOY §6 step 14 | "The lead: the demo data's loader and the load seed refuse it": the lead holds no address of production. And to try the loaders is to rely on the guard under test | The lead reads the two marks in the SQL editor | Read |
| E14 | low | `apps/web/tests/measures/g2.ts` | `webhooks` sends up to 500 made-up deliveries a second to the hosted site on a flag alone. There is no other hosted site now, so after go-live it would fill the group's inbox. It needs the vendors' values, which few hold | Refuse the site unless its database carries the mark, or leave `webhooks` to this computer | Read |
| E15 | low | DEPLOY §6 | A tester's phone keeps the work of the test time. After the clean start it is never sent, since it belongs to a person who is gone, and the phone says for good that another person's changes wait | A step: each tester removes the app and installs it again | Read |
| E16 | low | `proxy.ts`, `matcher` | On Amplify the proxy is a server of its own that loads the secrets when it starts. From now on every API call, delivery and job passes through it, with its body; on `main` only pages did | Measure it with the load test; a line in the design | Read in the adapter |
| E17 | low | `infra/aws/backups.yaml` | On `main` the rule of one day covered the whole bucket. A copy put under a mistyped name in place of `clean-start/` is now kept for good | Step 4 reads back the key as well as the day | Read |

**Asked by the lead:** DEPLOY §6 does not name the two tests that need PostgreSQL 17's tools as a step. Part two adds it.

#### The start, on the built server
Each value alone, all others good; a refusing server answers 500 to every request.

| Refused | Started |
|---|---|
| The names dev, staging, preview, trial, prod, test, Production, PRODUCTION, `production` with a blank after it, a blank, nothing, and `local` on a hosted platform or with an https address | `production` alone |
| Missing: the sign-in secret, the address, both Turnstile values, both Redis values, the mailer, the sender, Sentry, the copies' bucket, either field key, the outbox address, the three QStash values | Missing: the app's, the sign-in's and the reader's database address, the certificate, the files bucket and its key, Supabase's address |
| Published or test values: the example's and CI's sign-in secret, Cloudflare's keys that end in `AA`, the example's WhatsApp phrase, the development field key, the fake AI | Cloudflare's other site keys; the example's sign-in secret with a blank after it |
| Short or odd: a short sign-in secret, a short Google phrase, field keys of two pairs, an http address, a wrong name of the secret; mail to a log or to the console | One letter for Turnstile, Redis, QStash, Sentry, the bucket, the sender or a database address |

Nothing that `main` required of production is optional now: the list is the same and four conditions became stricter.

#### The shut site
213 addresses, eleven methods, five callers (nobody, a signed-in person, a signed delivery of QStash, a screen's action, a part of a page): 11,715 requests.
- **No route ran and the database counted no write.** A person gets the page, a program the envelope with `Retry-After: 600`, the health address its own form. Unknown methods get 400 or 500 from Next.js itself. A request for a part of a page is first sent to its own address, and is closed there.
- A real form of Google's: 503 and no row while shut, 200 and one row when open.
- 43 ways round it: 36 addresses (other spellings, `..`, doubled strokes, coded letters, the image service, the static folder, the local file store) and seven headers, most of them ones that Next.js uses inside itself. None got through. The build's static files and the icon are served, as meant.
- **Amplify's own code,** given the built proxy: every address by seven methods goes to `/closed`, but for the health address. So the proxy does stand before the API routes there, once E1 is solved.
- A phone keeps its work: `site_closed` ends no sign-in, and it asks again after ten minutes. The Tally connector and the voice worker try again on any 5xx.
- The page was looked at on a phone's width, light and dark: in order.

#### The workflows against `main`, line by line

| File | What changed | Weaker? |
|---|---|---|
| `migrate.yml` | The choice and preview's job are gone. Production's job keeps its environment, its group, its tag check, its pinned action and its secrets; `if:` lost only the choice | no |
| The action, the pull request's template | Words | no |
| `load-test.yml` | The address is in the file and no input; environment `load-test`; `main` only, ingestion refused, one secret, `contents: read`, the same pins. It now goes to production, as the owner decided (O2) | the guard on the address is replaced by the file's age, project and first session; each refuses |
| `release.yml` | One required input, read through `env:`, and one step in *Ready to release*. No job, right, environment, group or pin changed | no; see E6 |
| `app.yaml`, `files.yaml` | Preview's values, rule and address are gone. Both roles are as they were | narrower |
| `backups.yaml` | The rule for `clean-start/`; the copying role may not write there and the app's role may not list it | no; see E17 |

Who may start them is as on `main`: by hand, and nothing on a push. GitHub makes an environment that is missing, without a reviewer: a run of `load-test.yml` after its environment is deleted stops at the empty accounts file, before any request.

#### The demo data and the load seed
Through a stand-in for the hosted address (encrypted, with its own certificate) to the local database: no mark, the live mark beside the pre-launch one, *started fresh* with the pre-launch mark set again, words on the schema `app`, and the live mark alone each refused the demo data, the stock audit's rehearsal, `prepare` and `accounts`, with no row written. With the pre-launch mark alone the demo data and `prepare` went in, so the refusals were the mark's. Another project and another certificate refused. The accounts file: old, from the future, without its project or time, or for another site, each refused.

#### Guards taken out one at a time
Noticed, 30: the four of the start (another name, Sentry, the bucket, mail to a log); six of the shut site; the six of the demo data; the file's age and project; the copy's age and *none*; approval, `main` and environment of the three workflows; the backups' lock, days and role; preview back in `app.yaml`; a second environment in `amplify.jsonc`.

**Noticed by no test, 12:** the shut site open for one method, or for a part of a page; the load seed that asks for no mark, or takes any bucket; the load run without its look at the file, its first session, its ban on other names or on redirects; `load-test.yml` started by a push, with more rights, or with an action that is not pinned; `migrate.yml` with more rights.

**The tests removed:** each row of the report's table was compared with what stands now, and each rule is covered. Not in that table: the cases for preview's stack in `infra-template.test.ts` and for a malformed `PREVIEW_PROJECT_REF` in the drill's test, whose subject is gone.

#### Not checked
- The journeys: not run and no sign-in tried. No journey covers the shut site; `uat.spec.ts` and `fixtures.ts` changed in words only.
- The full security suite, the whole-repository lint, the typecheck and the page budgets: the report's counts were not repeated. 142 unit tests of the files that bear on these points passed, before the trials.
- PowerShell: no Windows here. The scripts and DEPLOY's commands were read against the rules of 5.1. No `&&`, no `curl`; the scripts are plain ASCII with Windows line ends, `list.txt` is written as ASCII, and the date and the quoting of step 4 are right.
- k6 is not in this VM: its scripts were read, and their checks run in Node.
- Anything hosted, and what empties the database, which is seat 18's.
