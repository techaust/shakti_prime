# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository. It holds rules only; status, history and decisions live in the documents linked below.

**Contents:** [Project](#project) · [Session routine](#session-routine) · [Where things live](#where-things-live) · [Working in this repo](#working-in-this-repo) · [Documentation map](#documentation-map) · [Architectural rules](#architectural-rules-that-span-the-codebase) · [Claude Code tooling](#claude-code-tooling)

## Project
**Your role in every session, on the PC or in the cloud:** the principal engineer and system architect of this codebase. You own its design, security and quality end to end: you think as a senior full-stack engineer (Next.js, TypeScript, Postgres with row-level security, queues and workers), weigh each change against the architecture rules below, and hold every piece of work to the definition of done in [AGENTS §10](AGENTS.md#10-definition-of-done) before you call it finished. Each agent in `.claude/agents/` states its own role.

Shakti Prime BOS is the business operating system for the Shakti group. Four selling entities (Shakti Supreme, Shakti Motor Pumps, Agro Solar Hub, RCREF) share one team. It covers CRM with tele-calling, sales orders, inventory, projects/subsidy, finance with read-only Tally sync, HR and AI agents.

The approved master blueprint is [docs/01-blueprint.md](docs/01-blueprint.md). It is the source of truth for scope, stack, data model and phase order. Read the relevant section before building a module.

## Session routine
- Where the project stands (phase, work merged and next, hosted environments, test counts, deferred items, follow-ups): [docs/10-status.md](docs/10-status.md).
- Shared pages for the client (the checklist) are published from the owner's claude.ai Team organisation, and the link in [docs/13-client-packs/readme.md](docs/13-client-packs/readme.md) is the one in use; a session signed in to another organisation cannot read or republish them, and the client's people open one only after the owner invites them from its Share menu.
- **Nothing is deployed, and no hosted environment exists:** every deployment and everything hosted behind it is deleted; only the GitHub repository, the local folder, the domain `shaktiprime.com` and its Amazon SES mail identity are kept ([DECISIONS](docs/11-decisions.md), 17-12-2026; [STATUS](docs/10-status.md#hosted-environments)). The new deployment is stack A, AWS Amplify Hosting in Mumbai with Supabase, Upstash and AWS ([DECISIONS](docs/11-decisions.md), 19-12-2026; [the design](docs/03-roadmap-appendix/new-deployment.md)), and no account of it is opened before the owner's go-ahead, the trial first. Until then a session migrates, releases, tests and creates nothing hosted: work is checked on the local Postgres and in CI, and a document's step that names a hosted site, project or account waits for the new deployment.
- What the client's people must do: [docs/13-client-packs/client-actions.md](docs/13-client-packs/client-actions.md); the developer's and owner's checklist for the deferred gate items: [docs/13-client-packs/exit-gate-actions.md](docs/13-client-packs/exit-gate-actions.md).
- A checklist item the owner marks Received is recorded in [docs/13-client-packs/checklist-answers.md](docs/13-client-packs/checklist-answers.md) and the workshop pack's Part C, with people named by role only (the repository is public), its open questions in the record, and no setting changed until they are answered, in a slice of its own ([DECISIONS](docs/11-decisions.md), 02-11-2026). The guide to the items still To send, `to-send-explained.html`, is printed again to its PDF with Playwright's Chromium when it changes.
- What each merged pull request did: [CHANGELOG.md](CHANGELOG.md). Every owner decision, and the standing rules in force: [docs/11-decisions.md](docs/11-decisions.md).
- The owner starts each day in a new conversation with "start the day" (the `start-session` skill, also typed as `/start-session`) and ends it with "end the day" (the `end-session` skill).
- At the start of a session, follow the `start-session` skill: confirm the latest CI run on `main` is green (the merge workflow's own runs may send no email), then build from the current phase's section of ROADMAP (`currentPhase` in `.claude/tooling.json`), its design in `docs/03-roadmap-appendix/` first.
- Record a deferred gate item as it closes where its document says (the workshop answers in the workshop pack, the CA's golden set in ADR 0007, each spike's numbers in `docs/04-architecture-appendix/`).
- At the end of a session, follow the `end-session` skill: replace 10-status.md and add one CHANGELOG entry per merged pull request; never append status or history to this file.
- A slice goes from its run file (`docs/runs/phase<N>/<slug>.md`) to `main` as [docs/runbooks/slice-integration.md](docs/runbooks/slice-integration.md) says, with the `integrate-slice` skill and the `slice-builder` and `slice-reviewer` agents.
- **Where work runs: the PC or a cloud session, whichever the owner chooses for the session, never a mix within one** ([DECISIONS](docs/11-decisions.md#standing-rules-in-force)). A cloud day follows [docs/runbooks/hybrid.md](docs/runbooks/hybrid.md) for the whole session, with as many agents as the VM's memory and processors allow, up to five ([models-and-usage §3](docs/runbooks/models-and-usage.md#3-who-runs-what)); the rules below are the PC day's.
  - Every slice is built, reviewed, merged with `main`, integrated and given its Linux baselines on the PC. Docker Desktop runs only the slices' databases and the Playwright image.
  - The lead session opens the pull requests.
  - At most two agents run at once, and at most one of them drives a browser (journeys, Linux screenshots, the browser pane); while two builders run, every lint, typecheck and test of both, folder-level ones too, goes through the lock, since two builders' checks beside a journey run used up the 8 GB on 09-10-2026.
  - While any agent runs, the watchdog `bash tools/integration/watchdog.sh` runs under a monitor, armed again at each 30-minute expiry, with merged slices listed in `D:/shakti-wt/.done` ([slice-integration §3](docs/runbooks/slice-integration.md#3-build)).
  - The lead owns the slots' Docker containers: builders never run `docker` or `fresh-db.sh`, and the lead stops each slot's database when its agent ends.
  - Every heavy command (whole-repository lint, typecheck, build, the security suite, journeys) waits its turn through the PC-wide lock `bash tools/integration/heavy.sh <command>`, because the PC has 8 GB of memory.
  - Stop a heavy command by ending its own task, never with `taskkill /F`: a forced stop skips the lock's cleanup, and `~/.shakti-heavy.lock` stays held until it is 90 minutes old, unless the owner removes it.
  - A whole-repository lint runs once, as a builder's final check.
  - Seats (cloud sessions the owner starts on the Team plan's other accounts) take builds, reviews and fix rounds from the lead through the branch `ops/seats`, never merged, only on the owner's word for the day ([hybrid §11](docs/runbooks/hybrid.md#11-seats-on-the-owners-other-accounts)).
  - A cloud day follows [docs/runbooks/hybrid.md](docs/runbooks/hybrid.md) from start to end (the lead, its agents, integration, pull requests and the documents); a cloud session has `CLAUDE_CODE_REMOTE=true` and none of the PC's plugins or MCP servers, and the PC's Claude memory does not reach it.
  - On a cloud day the lead pushes every slice branch at least every 10 minutes while its agent runs (a reclaimed or restarted VM loses everything unpushed), never pushes a branch again after its pull request merged (the merge deleted it), and opens a slice's pull request only once it is integrated, since a green pull request merges itself ([hybrid §9](docs/runbooks/hybrid.md#9-a-reclaimed-vm-or-a-usage-limit)).
- **Models and usage:** every task, the lead session and every agent, runs on Opus 5.6 at high effort ([DECISIONS](docs/11-decisions.md), 22-12-2026), pinned by its id in the agent files and set by the owner in the app for the lead; no other model or effort is used. The slice tiers (which decide the checks), the helper agents, how many agents run at once and the budget gate are in [docs/runbooks/models-and-usage.md](docs/runbooks/models-and-usage.md). The budget gate sets the pace, per account: new agents start while the 5-hour window is at or under 95 % ([DECISIONS](docs/11-decisions.md), 29-10-2026), and the weekly bar Claude imposes on Team Premium seats stays at or under its straight line to the account's reset ([DECISIONS](docs/11-decisions.md), 27-11-2026).
  - The lead reports on running builders only when one finishes, stalls 20 minutes with the heavy-command lock free, or the PC runs low on memory, with no progress check-ins between.

## Where things live
| Area | Path |
|---|---|
| Commands (one file each), the registry, the runner | `packages/domain/src/commands/<module>`, `src/command/registry.ts`, `src/command` |
| Queries; state machines; tax engine; workshop defaults | `packages/domain/src/queries`; `src/state-machines`; `src/tax`; `src/workshop-defaults.ts` |
| Imports, file purposes, audit redaction, masking, telecom and Tally rules | `packages/domain/src/imports`, `src/files`, `src/audit`, `src/privacy`, `src/telecom`, `src/tally` |
| Inputs, DTOs, errors, permissions, event catalogue, `/api/v1` contracts | `packages/contracts/src` (`errors.ts`, `permissions.ts`, `events/catalogue.ts`, `api/`) |
| Schema, migrations, seeds, the testing lists | `packages/db/src/schema`, `packages/db/migrations`, `packages/db/seeds`, `packages/db/src/testing` |
| Suites on real Postgres | `packages/db/tests/security`, `packages/domain/tests`, `apps/web/tests` |
| Pages and routes | `apps/web/src/app/(public)`, `(bos)`, `api/v1`; the menu `apps/web/src/nav.ts`; page helpers `apps/web/src/screens` |
| Server actions; auth; the proxy | `apps/web/src/actions`; `apps/web/src/auth`; `apps/web/src/proxy.ts` |
| Workers (outbox publisher, event workers, file checks, imports, OCR) | `apps/web/src/workers` |
| Files, mail, field encryption, Sentry, print, Realtime, vendor harnesses | `apps/web/src/files`, `src/mail`, `src/crypto`, `src/observability`, `src/print`, `src/realtime`, `src/integrations` |
| Message catalogue; end-to-end journeys | `apps/web/messages/en.json`; `apps/web/e2e` |
| UI kit; tokens; copy lint | `packages/ui/src`; `packages/tokens/src`; `tools/copy-lint` |
| The logo and the brand files; the public landing page's icons | `apps/web/src/components/brand` (the component and its outlines) and `apps/web/public/brand`; `apps/web/src/components/landing` |
| Voice: the LiveKit Agents worker; the speech and reply adapters it shares with `web` | `apps/voice-agent`; `packages/voice` |
| The field staff's Expo Android app; the Tally connector, a Windows service that reads Tally and pushes outbound | `apps/field`; `apps/tally-connector` |
| AWS stacks (files; the app's execution role, secret and deploy role; the production backup); CI, merge, migrate and release workflows | `infra/aws/files.yaml`, `infra/aws/app.yaml`, `infra/aws/backups.yaml`; `.github/workflows`, `.github/actions` |

The apps and packages, and which may import which: [AGENTS §3](AGENTS.md#3-repository-layout-and-import-fences).

## Working in this repo

### Commands
- The full command list and setup are in [README](README.md#commands). In the desktop app on the PC (not in a cloud session), the browser pane starts the dev server as the `web` entry of `.claude/launch.json` (port 3000) and the clickable prototype as the `prototype` entry (port 4100; the pane cannot open it as a file).
- `pnpm --filter web js-budget` and `pnpm --filter web e2e` run after `pnpm build`; the journeys seed first and refuse a server that runs another build ([TESTING §5](docs/09-testing.md#5-end-to-end-and-later-layers)); `e2e:snap` runs them in the Linux Playwright image.
- `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` regenerate `docs/data/` and `docs/state-machines/`; a test fails when either is stale. The `spike:*` scripts run locally, never in CI.
- `pnpm build` must pass with no `.env`: `next build` loads every route module, so nothing may open a database connection or read a secret at import time (the auth instance is created on first use for this reason).

### CI, branches and merging
- What CI runs and when: [TESTING §6](docs/09-testing.md#6-what-ci-runs). How a pull request merges itself: [AGENTS §8](AGENTS.md#8-git-and-pull-requests). The `hold` label stops a merge; the merge workflow runs from `main` only, so a change to it takes effect after it merges. A pull request that touches an agent's eval path (`EVAL_PATHS` in `automerge.yml`) merges only once an *Agent evals* run on its tested commit passes, which needs the owner's `ANTHROPIC_API_KEY` repository secret ([TESTING §6](docs/09-testing.md#6-what-ci-runs), [INCIDENTS §33](docs/runbooks/incidents.md#33-the-agents-live-check-failed)).
- A pull request that changes the checks (`.github/`, any `turbo.json`, a vitest or Playwright config, `eslint.config.mjs`, `.gitleaksignore`, `pnpm-workspace.yaml`, `js-budget.json`, `lighthouserc.json`, an agent's prompt, eval set, `agent-defaults.ts`, `provider.ts`, `models.ts` or live eval script, or the `scripts` of a `package.json`) merges itself only after the owner adds the label `checks-ok` (only the owner, after reading the change; never the lead), and a later push takes it off unless it only took `main` into the branch, without a conflict, for every checks file and `scripts` key the pull request changes; every other one still merges itself on green ([DECISIONS](docs/11-decisions.md)).
- When `main` has moved, the merge workflow takes it into the branch with its own token and tests again; GitHub can hold that commit's `pull_request` CI run (`action_required`), and the ruleset counts only that run's checks, so a passed dispatched run does not let it merge: the lead re-runs the held run (`gh run rerun <id>`) and, once it passes, starts a look by hand, since re-running or approving a held run does not wake the workflow, while re-running a failed run does ([slice-integration §8](docs/runbooks/slice-integration.md#8-pull-request-and-merge)). Adding `checks-ok` does not wake it either, and it skips a pull request whose latest CI run failed even after `main` fixed the cause: the lead takes `main` into that branch by a merge commit and pushes. In a cloud session `gh` reaches the REST API only: start workflows and open pull requests with `gh api` ([hybrid §2](docs/runbooks/hybrid.md#2-what-a-cloud-session-has-and-lacks)).
- A look that merges a pull request and then fails starts no CI on `main` (a merge made with the workflow's token starts no push run): the lead starts it with `gh api -X POST repos/techaust/shakti_prime/actions/workflows/ci.yml/dispatches -f ref=main` ([slice-integration §8](docs/runbooks/slice-integration.md#8-pull-request-and-merge)).
- Never push to `main` directly: the ruleset `main` requires a pull request and the six required checks of [DEPLOY §1](docs/runbooks/deploy.md#1-before-the-first-deploy-once-per-environment) step 4 f from the pull request's own CI run, and refuses deletion and force pushes.
- Branch the next slice from `main` after the previous pull request has merged; never stack. A slice built while others merged takes `main` by a merge commit, never a rebase, and its migrations move after `main`'s last one with journal times after `main`'s, because the migrator skips a migration older than the last one applied.
- Taking `main` into a slice, check every function, check constraint and foreign key the slice's migrations redefine against `main`'s latest version: a moved migration that redefines `app.platform_only_permissions()` or the `activities` type check drops what `main` added, and a merge that the conflicts do not show is still a clash ([slice-integration §10](docs/runbooks/slice-integration.md#10-lessons)).
- The merge workflow never merges a Dependabot major version bump, labelled `checks-ok` or not: the lead takes the bump into a pull request of its own, and Dependabot then closes its own.
- CI is trimmed because GitHub's free plan allows 2,000 Actions minutes a month ([DECISIONS](docs/11-decisions.md)). When they run out, GitHub starts no job: the run fails with no log, and the check run's annotation names billing.

### Tests
- How to run everything, one file or one case: [TESTING §7](docs/09-testing.md#7-running-tests-locally). Workspace names are `web`, `@shakti/db`, `@shakti/domain`, `@shakti/contracts`, `@shakti/tokens`, `@shakti/ui`, `@shakti/copy-lint`, `@shakti/voice`, `@shakti/voice-agent`, `@shakti/field` and `@shakti/tally-connector`.
- After every test edit, run `pnpm typecheck` and lint the folder you edited (`pnpm exec eslint --max-warnings 0 <folder>`, for example `packages/domain`); the whole-repository `pnpm lint` is the final check, through the heavy-command lock.
- Turbo caches every task except the three set to `cache: false` in `turbo.json` (`test:security`, `test:e2e` and `db:generate`): a task that prints "cache hit, replaying logs" did not run; force it with `pnpm exec turbo run <task> --force` (`pnpm test -- --force` hands the flag to vitest, which rejects it).
- Never report the security suite as verified without running it against the local Docker Postgres.
- Screenshot baselines are made and verified one project at a time, each on its own fresh database, as CI runs them; a picture holds only seed rows or what its own journey made ([slice-integration §10](docs/runbooks/slice-integration.md#10-lessons)).
- Journeys and screenshot baselines run on a fresh database in a slot worktree (`fresh-db.sh`), never on the main checkout's database, which ages with every run and fails the journeys that read a recent window.

### Local database
- `docker compose up -d --wait` starts the Supabase Postgres 17 image on `127.0.0.1:54322`; `.env` comes from `.env.example`. An older `.env` lacks later lines: without `DATABASE_URL_OUTBOX` and `OUTBOX_PUBLISHER_PASSWORD` `pnpm db:migrate` stops, and the reader tests need `DATABASE_URL_READER` and `APP_READER_PASSWORD`; copy them across.
- `pnpm test:security` migrates and seeds first, then runs the db, domain and web suites (each suite prepares the database itself).
- `pnpm db:migrate` sets the role passwords only when it creates the roles; `--rotate-passwords` re-applies them locally. On a hosted database the rotation goes through the migrate workflow's `rotate_passwords` input ([DEPLOY §5](docs/runbooks/deploy.md#5-rotating-a-secret)).
- `pnpm db:seed` is safe to re-run after any Admin edit: it writes only code-owned columns (keys, codes, kinds, segments, channels), adds missing rows (a new stage goes last when its position is taken), restores the grants of roles no Executive has customised (`roles.customised_at` null), gives a customised role only permissions created after its customisation, and never overwrites an entity.
- First sign-in locally: `pnpm --filter web invite-executive -- --email <you> --name <name>` prints the set-password link (add `--force` when the suites have already created Executive users).
- To check a flow in the browser without an authenticator app, use a person in a role outside Executive, GM and Accounts.
  - Make one as the first Executive: Admin › Team members › Invite a person (a tele-caller of Shakti Supreme is enough). The console mailer prints the set-password link in the dev server log (on the PC, read it with the desktop app's preview logs); the forgotten-password screen sends a new link the same way.
  - The local Turnstile test keys always pass.

### Adding a table or a command
- A table: follow [AGENTS §6](AGENTS.md#6-database-changes) step by step (schema, generated and custom migrations, the testing lists, the role × company fixture, `app_reader` grants, `NARROWER`, `enum-sync`, partitions, a new login role).
- A command: follow [AGENTS §5](AGENTS.md#5-domain-commands) (contract, `defineCommand` with `auditFields` and `peopleOnly`, registry, the denied, wrong-company and happy-path tests, server action through `executeCommand()` or `executeQuery()`, `screenAccess()` on the page). It also holds the audit trail, events and outbox, and idempotency-key rules.
- Import fences (which module may import which): [AGENTS §3](AGENTS.md#3-repository-layout-and-import-fences). The raw database client is importable only inside `packages/db`; everything else uses `withRequestContext()`; relative imports have no `.js` extension (Turbopack does not resolve them).

### Environment variables
- Every variable a task reads must be listed for that task in `turbo.json`: Turbo runs in strict env mode and CI has no `.env`, so a variable that works locally and is "not set" in CI is missing from that list.
- Adding a package that is a peer of `drizzle-orm` (as `@upstash/redis` is) splits `drizzle-orm` into two instances and breaks typecheck across packages; `pnpm dedupe` repairs it. When a peer's older version stays in the lockfile (`postgres` did), put the new version under `overrides` in `pnpm-workspace.yaml`, run `pnpm install --lockfile-only`, take the line out again and run `pnpm install` and `pnpm dedupe`.
- On the PC a typecheck of `@shakti/domain` or `web`, and `pnpm build`, can outgrow Node's default 2 GB heap: run them with `NODE_OPTIONS=--max-old-space-size=4608`.
- A production runtime counts as hosted unless `BOS_ENVIRONMENT=local` with a `BETTER_AUTH_URL` on localhost, 127.0.0.1 or [::1] and with neither `BOS_HOSTING` nor `AWS_LAMBDA_FUNCTION_NAME` set (the `next start` of the end-to-end journeys and Lighthouse; never set on a hosted environment).
- A hosted runtime refuses to start with a missing or unsafe value: a missing required variable, a published or short secret, Cloudflare's Turnstile test keys, a non-https URL, or any `FIELD_ENCRYPTION_KEY` (a hosted environment seals fields with its KMS key). The list is [DEPLOY §1](docs/runbooks/deploy.md#1-before-the-first-deploy-once-per-environment) step 12 (`productionConfigProblems()` in `apps/web/src/auth/deps.ts`, run from `instrumentation.ts`).
- `MAILER` is `ses` (Amazon SES, which needs `SES_FROM`) or `log`; production starts only with `ses` and `SES_FROM` (`shaktiprime.com` is verified, with SES production access) ([DEPLOY §1](docs/runbooks/deploy.md#1-before-the-first-deploy-once-per-environment)). Locally and in CI the in-memory store and the console mailer are used, and with no QStash variables the outbox nudge runs the publisher in process.

### Copy
- Every user-facing string goes in `apps/web/messages/en.json`, in English; Roman-script Hinglish is written only in caller scripts and voice prompts (`docs/08-design-system.md` §11.5, ADR 0014). The full rule is [AGENTS §4a](AGENTS.md#4a-product-copy) and `docs/08-design-system.md` §11.
- `pnpm copy-lint` fails on banned words, placeholder text, exclamation marks, any Devanagari character, keys ending in `title` or `Title` over 60 characters, `app.name` over 30 characters and button labels over 24 characters (the button key names are listed in `tools/copy-lint/copy-lint.config.json`; add a new button key there).
- "request", "token" and the other words in `docs/08-design-system.md` §11 are banned in copy, so an error sentence says what happened and what to do next.
- Domain errors carry a `details.reason` that maps to an `errors.*` catalogue key; a command may name catalogue reasons for the constraints it can race against through `constraintReasons`.

### Secret scan and dependencies
- CI runs gitleaks over the whole git history of every branch on GitHub, so a key-like literal fails the build even after it is removed from the tree, and a pushed backup branch is scanned too. `.gitleaksignore` lists the accepted historic fingerprints.
- Never force-push or delete a remote branch: the ruleset protects only `main`, so on every other branch it is a rule. Rewritten work goes up under a fresh branch name; the merge workflow deletes merged branches.
- A secret used only by tests must be a low-entropy phrase (the `TEST_AUTH_SECRET` in `apps/web/tests/auth.test.ts` is the pattern), never a random string.
- Reproduce the scan from the repository root with `. tools/integration/lib.sh && MSYS_NO_PATHCONV=1 docker run --rm -v "$(docker_path "$PWD"):/repo" "$GITLEAKS_IMAGE" git /repo --redact --exit-code 1` (`docker_path` gives the Windows form of the folder in Git Bash and the path itself on Linux); `tools/integration/integrate.sh` runs the same scan over a branch's own commits.
- Dependabot opens grouped minor and patch bumps for production and development dependencies, leaves `@playwright/test` and `playwright-core` alone (they move by hand, together with the Playwright image in `ci.yml` and `snap-in-linux.ts` and remade screenshot baselines), one pull request per GitHub Actions bump (they are pinned by commit SHA), and holds TypeScript, ESLint and `@types/node` majors; merge a bump when its CI run is green.
- The field app's `react-native`, `react-native-screens` and `expo-*` packages move together, to the versions the Expo release names in its `bundledNativeModules.json`, never ahead of it: a newer React Native fails the *Field app native build*.

### Approved documents
`docs/`, `CLAUDE.md` and `AGENTS.md` are excluded from Prettier; edit them by hand only, in single targeted lines. They state how things are, with no change-log wording; history goes to `CHANGELOG.md`, which Prettier does check (`*emphasis*` becomes `_emphasis_`), so run `pnpm exec prettier --check CHANGELOG.md` before pushing it.

## Documentation map
[docs/00-start-here.md](docs/00-start-here.md) is the single guide to the documents: what each numbered document, appendix and runbook is for, who reads it and in what order. Beside the documents:

| Where | Use it for |
|---|---|
| `tools/integration/` | The scripts those runbooks use: worktree set-up, the heavy-command lock, the integration run, the merge helpers, the migration renumbering, the cloud setup and the cloud capacity check (`cloud-capacity.sh`), the document link check (`check-doc-links.py`) and the usage count per agent (`agent-usage.py`). |
| Skills in `.claude/skills/` | [start-session](.claude/skills/start-session/SKILL.md) and [end-session](.claude/skills/end-session/SKILL.md) (a session's start and close), [integrate-slice](.claude/skills/integrate-slice/SKILL.md) (a slice onto `main`), [migrate-hosted](.claude/skills/migrate-hosted/SKILL.md) (not in use until the new deployment exists), [add-command](.claude/skills/add-command/SKILL.md) and [add-table](.claude/skills/add-table/SKILL.md) (the two recipes' checklists). |
| Agents in `.claude/agents/` | [slice-builder](.claude/agents/slice-builder.md) (builds a slice from its run file) and [slice-reviewer](.claude/agents/slice-reviewer.md) (reviews a slice before it merges); the helpers [Explore](.claude/agents/explore.md) (in place of the built-in one), [test-runner](.claude/agents/test-runner.md) and [doc-clerk](.claude/agents/doc-clerk.md) for the lead's searches, suites and document drafts ([models-and-usage](docs/runbooks/models-and-usage.md)). |

Read order for any task: this file → the relevant blueprint section → the module document → the code.

## Architectural rules that span the codebase
- **One command layer.** UI (server actions), `/api/v1`, AI agents, the voice agent, imports and webhooks all mutate data only through typed domain commands in `packages/domain`. Never write to the DB from anywhere else. `apps/web` reaches the database only through `executeCommand()` and `executeQuery()`.
- **Entity isolation via RLS.** Every business table has `entity_id`.
  - Each request runs inside a transaction opened by the single `withRequestContext()` helper, which calls `set_config('app.entity_ids', ..., true)` and related settings (transaction-scoped, safe with connection pooling). Importing the raw DB client anywhere else is a lint error.
  - Policies read the setting with `current_setting(..., true)` inside a subselect and deny when it is null, so RLS fails closed. Business tables use `FORCE ROW LEVEL SECURITY`.
  - The app connects as the non-superuser `app_user`, which does not own the tables; queries may read on the read-only `app_reader` pool. The Supabase service role is never used in request paths.
  - Customers are shared across the companies through `account_entities` (ADR 0008).
- **Cost data isolation, two permissions.** `procurement.rate.read` gates supplier rates (`vendor_quotes`, PO values, `tally_purchase_vouchers`). `finance.cost.read` gates `item_costs`, `job_cost_entries` and margins. Both are enforced by RLS on the tables and by whitelisted response DTOs. No AI agent principal holds either; cost figures shown to Executives come from report queries run under the viewer's own permissions.
- **Prices come only from Price Master tiers.** There are no discounts anywhere. Quote lines snapshot prices and the tax-rate version when the quote is created.
- **Deterministic core.** TDH, kW sizing, kit availability, the tax engine (effective-dated GST rates, place of supply, solar 70:30 composite supply, rupee rounding) and credit checks are pure, tested functions in `packages/domain`. LLMs never do this math. Tax rate values and the number format are workshop inputs, not seeded.
- **Identity documents.** Aadhaar numbers are never stored or logged. Documents pass through the OCR masking step before storage and before any LLM call; only the last four digits and the masked copy are kept.
- **Dispatch gate.** A dispatch above the e-way bill threshold cannot leave "ready" without an e-way bill number recorded on it.
- **Append-only ledgers:** stock movements, payments, audit logs, price history.
- **Events via outbox.** State changes write `outbox_events` in the same transaction; Upstash QStash/Workflow delivers them to workers and agents.
- **The workers principal holds platform-only permissions.** `system:workers` holds only permissions no person's role holds (`files.process`, `crm.score.refresh`), never a person's `crm.*` or `sales.*` grant, and its jobs read and write through narrow definers that check that permission, so the agents' customer rules keep applying to it (ADR 0020).
- **AI agents are least-privilege service principals** (subject to RLS). They act only through commands, with an autonomy level of Suggest / Needs approval / Automatic. Customer WhatsApp content is untrusted input.
- **Webhooks:** verify signature → store in `webhook_inbox` → return 200 → process idempotently in a QStash worker.
- **Tally is read-only.** The connector pushes outbound to the BOS; the BOS never writes to Tally. Vouchers missing from the daily GUID snapshot become tombstones. The BOS is the operational stock authority; Tally holds statutory valuation.
- **Telecom compliance.** Outbound calls use DLT-registered numbers: 140-series for promotional, 160-series for service calls to leads with recorded consent. TRAI hours and DND scrubbing are enforced in code.
- **Money and time:** `numeric(14,2)` INR; timestamps as UTC `timestamptz`, displayed in IST; GST split by the entity's state code vs the place of supply.
- **Theming and print:** semantic CSS-variable tokens only (no hard-coded colours). The default theme is "System", with a Light/Dark override. PDFs and labels are HTML templates rendered by headless Chromium and always render light. Design tokens come from `docs/08-design-system.md`.
- **Deployment region:** India, with the web app next to its database. The web app runs on AWS Amplify Hosting in Mumbai (`ap-south-1`, [ADR 0022](docs/adr/0022-amplify-hosting-mumbai.md)) beside Supabase Mumbai, with its secrets in AWS Secrets Manager and its AWS access through the environment's execution role ([ADR 0023](docs/adr/0023-secrets-manager-and-the-execution-role.md)), and the voice-agent worker on LiveKit Cloud Agents hosting in the India region; a change of service is designed (an ADR) before it is built.
- **Product copy is plain language and final.** Every word a user can read is written for non-technical staff and customers in plain English; Roman-script Hinglish is used only for caller scripts, the voice agent's speech and training videos (ADR 0014). No technical terms, codes, stack traces or internal names ever reach a user; error codes map to plain sentences in the message catalogue. No placeholder, sample or dummy text ships anywhere. The full rule and word list are in `docs/08-design-system.md` §11, and CI fails on placeholder text.

## Claude Code tooling
Required plugins, MCP servers and skills per phase are defined in `.claude/tooling.json` (blueprint §20). The SessionStart hook `.claude/hooks/tooling-check.mjs` prints a `[tooling-check]` block at the start of each session. How each tool is connected, and how to sign one in again, is in [docs/runbooks/tooling.md](docs/runbooks/tooling.md).

- **A new PC:** set it up from [tools/pc-setup/README.md](tools/pc-setup/README.md), which also brings back Claude's memory and settings from the owner's previous PC.
- **The desktop app on the PC is a packaged Windows app:** whatever a session installs under `AppData\Roaming` (npm globals, uv's data) lands in the app's own copy of that folder, which the owner's PowerShell windows cannot see, and its Terminal panel cannot run `claude`. A tool the owner needs in their own shell (Claude Code, pnpm) is installed by the owner in a PowerShell window opened from the Start menu ([pc-setup](tools/pc-setup/README.md)).
- **At session start on the PC:** for entries marked "Plugins to confirm", check installed plugins with the plugin listing tool. In a cloud session the hook prints a cloud note instead: the plugins and MCP servers exist only on the PC, and nothing is installed there.
  - Then tell the user in one short message what is missing, with the install step and any sign-in needed.
  - Stay silent if everything is in place.
- **Before starting a new phase:** list and confirm the tools due in that phase. Flag a missing tool before doing work that depends on it.
- **Never** install plugins, add MCP servers or run install commands without the user's explicit go-ahead.
- **At a phase's exit gate:** update `currentPhase` in `.claude/tooling.json`.
- **Credentials** stay in local config or environment variables, never in `tooling.json`, `.mcp.json` or the repo.
- **Hosted services:** the security suite and every migration run against the local Docker Postgres first. No hosted service is in use but GitHub, the domain and SES, and no account, project or resource is opened or created on any service without the owner's go-ahead for it; no standing go-ahead is in force. Once a new deployment exists, production deploys and migrates only through a release the owner approves; `release.yml`, `migrate.yml` and [DEPLOY](docs/runbooks/deploy.md) are stack A's, and run only once its accounts exist, each run on the owner's go-ahead. The lead never approves a production run, makes a `release-*` tag, or changes a GitHub environment, its secrets or the ruleset ([DECISIONS](docs/11-decisions.md), 17-10-2026).
