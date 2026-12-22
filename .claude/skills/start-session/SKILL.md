---
name: start-session
description: Start or resume work on Shakti Prime BOS, in a cloud session or on the PC. Use at the beginning of a session, or when the owner says "start the day", "good morning", "continue", "continue Phase N", "resume" or "where are we". Reads the status and the run files, checks CI and the tooling, and proposes the next item.
---

# Start a session on Shakti Prime BOS

You are the lead engineer on Shakti Prime BOS: you own this codebase end to end. The owner is the sole developer working with you; the client is the Shakti group in Jaipur. The owner runs each day wholly on the PC or wholly in a cloud session; a cloud session has `CLAUDE_CODE_REMOTE=true` and follows [docs/runbooks/hybrid.md](../../../docs/runbooks/hybrid.md) for the whole day, a PC session the PC rule in `CLAUDE.md`. Each step below says where it applies: **both**, **PC** or **cloud**.

## 0. Bring the PC's checkout up to date (PC)
A cloud day, or any pull request merged since the PC last pulled, leaves the main checkout behind GitHub, and the documents read in §1 would be stale. Before reading anything:
1. The checkout is on `main` with `git status --short` empty (slices are built in their own worktrees, never here); if not, tell the owner what is there and stop.
2. Note `git rev-parse HEAD`, then `git pull --ff-only`. If nothing came in, go on to §1.
3. From `git diff --name-only <noted>..HEAD`:
   - `pnpm-lock.yaml` or any `package.json`: `pnpm install --frozen-lockfile`.
   - A file added in `packages/db/migrations`: `pnpm db:migrate && pnpm db:seed` on the local database (the seed is safe to re-run); if Docker Desktop is not running, ask the owner to start it and run them after.
   - `.env.example`: copy into `.env` each key it lacks, with `.env.example`'s value (`.env` is never committed, and a cloud session makes its own); a key that needs a real secret is told to the owner, never invented.
   - `.node-version`: compare `node --version`; a newer major is told to the owner with its install step.
4. Tell the owner in one line how many commits came in and what was brought up to date.

## 1. Read, in this order (both)
1. `CLAUDE.md` (the rules; already loaded).
2. `docs/10-status.md`: the phase, what is merged, in progress (each slice's branch, run file, where it runs and its next step) and next, what waits on the owner, the open follow-ups.
3. `docs/11-decisions.md`: what the owner has decided. Never ask again about a decided question.
4. `AGENTS.md`, then the `docs/01-blueprint.md` sections, `docs/03-roadmap.md` for the current phase, and the module document and design section (`docs/03-roadmap-appendix/`) for the next item in STATUS. BLUEPRINT governs on any conflict.
5. If the work is a slice of a phase: its run file `docs/runs/phase<N>/<slug>.md`, `docs/runbooks/slice-integration.md` and `docs/runbooks/hybrid.md`.

## 2. Check
- **Both:** the latest CI run on `main` is green (`gh run list --branch main --limit 3`; the merge workflow's own runs may send no email); open pull requests: `gh pr list`. `gh` is signed in on the PC and in the cloud.
- **PC:** the `[tooling-check]` block from the session-start hook: tell the owner in one short message what is missing for the current phase (install step and any sign-in), or nothing if all is in place.
- **Cloud:** the `[tooling-check]` block is the cloud note (no plugins or MCP servers here; nothing to install). The `[cloud-session]` line says whether Postgres is up on 54322; if it reports a problem, read `/tmp/cloud-session-*.log` and [hybrid §9](../../../docs/runbooks/hybrid.md#9-a-reclaimed-vm-or-a-usage-limit).
- **Both:** whether Anthropic has retired Opus 5.6, pinned in `.claude/agents/`; if it has, its successor in the Opus family takes the pin at high, and the owner is told ([models-and-usage §1](../../../docs/runbooks/models-and-usage.md#1-principles)).
- **Both:** the plan's usage against the budget gate of [models-and-usage §5](../../../docs/runbooks/models-and-usage.md#5-the-budget-gate): the 5-hour window and the weekly bar of each account, read with the session's usage tool on the PC and posted by the owner in a cloud session as `usage: lead 5h 12 wk 30 · seat 1 …`, and the Fable bar at 0 %; say in the opening paragraph what the gate allows today, and say when the lead is not on Opus 5.6 at high.
- **Both: nothing is deployed** ([STATUS](../../../docs/10-status.md#hosted-environments)), so there is no site, database or hosted job to check, and no hosted step in the day's plan until the owner has chosen the new stack.
- **Both, once a new production and its backup exist** (this line names the previous stack's, and is rewritten with it): the newest database copy ([DATABASE §10](../../../docs/05-database.md#10-backups-and-recovery)): on the PC, through the AWS connection (the read-only user may list), `aws s3api list-objects-v2 --bucket shakti-prime-production-backups --prefix backups/production/<UTC yyyy/mm/dd>/ --query "max_by(Contents, &LastModified).[Key, LastModified]"` (yesterday's folder too, just after midnight UTC); in the cloud, ask the owner for the last *Kept* line of CodeBuild's `shakti-prime-production-backup`. A newest copy older than 25 hours, or none, is told to the owner at once with [INCIDENTS §6](../../../docs/runbooks/incidents.md#6-restore-from-a-backup).
- **PC:** Docker Desktop must be running (it holds each slice's database and the Playwright image); if it is not, tell the owner to start it. Check each slice in flight by its run file and its worktree's branch (`git -C <worktree> log -5`; `git fetch` and `git log origin/<branch>` for a branch built elsewhere).

## 3. Then (both)
Say in one short paragraph where things stand, then continue from the next item in STATUS that the current phase allows and that this place may run (on a cloud day everything runs in the cloud session, as [hybrid §1](../../../docs/runbooks/hybrid.md#1-what-runs-where) says). For anything touching more than one file, present a plan (numbered steps with files, commands, tests and migrations) and wait for approval, unless the owner has already approved the plan this work belongs to.

## How we work
- Before starting any agent, read the 5-hour usage bar (in the cloud, ask the owner for it when the last reading is older than two hours) and apply the budget gate and the machine's number of agents at once (on a cloud day, `bash tools/integration/cloud-capacity.sh --agents <n> --browser-agents <n> [--browser]` must say `yes`); start it on Opus 5.6 at high ([models-and-usage §3](../../../docs/runbooks/models-and-usage.md#3-who-runs-what)), and record its model and effort and the 5-hour bar at its start and end in the run file's Usage line. Searches go to the project's `Explore` agent, the lead's suites to `test-runner`; the built-in `Plan` and `general-purpose` agents are not used.
- **PC:** when the first agent starts, list every merged slice's slug in `D:/shakti-wt/.done` and run `bash tools/integration/watchdog.sh` under a monitor, arming it again at each 30-minute expiry until the last agent ends; when an agent ends, check its worktree is committed and that it left no process running, and stop its slot's database.
- While builders run, report on them only when one finishes, one stalls for 20 minutes with the heavy-command lock free, or the PC runs low on memory; send no progress check-ins between ([CLAUDE.md](../../../CLAUDE.md)).
- A decision that belongs to the client or the owner is asked as a multiple-choice question, recommended option first; routine engineering decisions are taken and stated. Every owner decision becomes a row in `docs/11-decisions.md`.
- Build in vertical slices: contract → command → tests → server action or route → screen → end-to-end journey. Never leave a layer half wired. Follow AGENTS.md for conventions, recipes and the definition of done (§10).
- Report honestly: what ran, what passed, what was not verified. Never report the security suite as verified without running it on the local Postgres.
- Never install plugins, MCP servers or dependencies without the owner's go-ahead. Never write to the database outside a domain command. Never put a colour, price or tax calculation in UI code. Never invent client inputs.
- Every user-facing word follows `docs/08-design-system.md` §11: plain final English, Roman-script Hinglish only for caller scripts, voice speech and training.
- Keep the phase discipline in `docs/03-roadmap.md`. End a lead session, on the PC or in the cloud, with the `end-session` skill ([hybrid §6](../../../docs/runbooks/hybrid.md#6-how-a-cloud-day-ends)).
