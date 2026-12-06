# Next lead session (the owner's PC), written 06-12-2026

start the day. This is a PC day: every rule of CLAUDE.md's PC day applies, at most two agents, one browser, every heavy command through the lock.

## 1. Sync, and prove it before any work
1. `git fetch origin` then bring the main checkout to `origin/main`. Confirm PR #401 (documents, the last of the cloud push) has merged; if it is still open, drive it to merge first.
2. Confirm the latest CI run on `main` is green, and that dev and staging are migrated through 0409 with `/api/v1/health` and `/api/v1/health/ready` at 200 (STATUS, Hosted environments).
3. Read, in order: `docs/10-status.md`, `docs/11-decisions.md` (the rows of 05-12-2026), `CHANGELOG.md` (#395 to #401), and `seats/lead-handover.md` on the branch `ops/seats` (its last two entries). The cloud sessions' memory does not reach the PC: these files are the whole state.
4. Check the PC's local state and report it in one table: Docker Desktop and the local Postgres up (`docker compose up -d --wait`), `.env` against `.env.example` (no missing lines), `pnpm install` clean, `pnpm db:migrate` to 0409 on the local database, no stale `~/.shakti-heavy.lock`, and any old worktrees under `D:/shakti-wt` (remove only those whose branch is merged and pushed).
5. Run the tooling check for the PC (plugins and MCP servers) and tell me in one message only what is missing.
6. State the counts you see: 96 of 100 slices merged; left: SR1 part two (#348), SR1 sessions-lockout, CL1, G7. If anything you read disagrees with this, stop and tell me before doing anything else.

## 2. Finish everything pending, in this order. Start nothing new beyond it.
1. **Ask me, in one message, for every item STATUS lists under "Waiting on the owner"** that unblocks work: the GitHub secrets `ANTHROPIC_API_KEY` and `SENTRY_DSN`; the four Sentry alert rules per environment (DEPLOY §1 step 8); my decisions closing the gates of Phases 3 to 6 (then move `currentPhase` and record it in DECISIONS); my word on the lead's calls of 05-12-2026; the named defaults to confirm; the SR1 part two dev check. Keep working on what does not wait for me.
2. **Vercel's build bill (first, it costs money on every push):** the invoice of 05-12-2026 was $659.12, of which $510.30 was Build CPU Minutes, because `apps/web/scripts/vercel-ignore.ts` makes the dev and staging projects build every push on every branch (its test builds a `feat/x` preview), while DEPLOY §1 step 10 says every push to `main`. Change `decide()` so dev and staging build only `VERCEL_GIT_COMMIT_REF === 'main'` (production's release rule unchanged, the script still failing closed), update `vercel-ignore.test.ts` and DEPLOY §1 step 10, and drive it to merge. Ask me whether I have set Vercel's Spend Management cap, the dev and staging Build Machine to Standard, and a shorter deployment retention.
3. **The group's progress page** (`docs/13-client-packs/progress-for-client.md`, last updated 07-10-2026): replace it in plain words with what is built through Phase 6, what Phase 7 leaves and what the group must do (STATUS's first open follow-up). Documents PR.
4. **SR1 part two (#348):** once I have done the dev check and removed `hold`, take `main` into it by a merge commit, renumber its migrations after 0409, run every `integrate.sh` part and its journeys, and drive it to merge; migrate dev and staging.
5. **SR1 sessions-lockout** (`feat/sr1-sessions-lockout`, briefed): build, independent review, one fix round, integrate, merge, migrate dev and staging.
6. **Dependabot and security alerts:** merge #399 if green; take the majors #377 (esbuild) and #322 into PRs of their own; resolve the six moderate alerts, including the `glob` ones Dependabot cannot update itself (an override in `pnpm-workspace.yaml` needs my `checks-ok`).
7. **STATUS's open follow-ups that are engineering work** (for example G5's two missed measures, the shared definer prober's refusal codes, `readonly_reporter` passing vacuously, the `checks-ok-lapse.yml` startup failure, the midnight-IST picture): list them with a size each, then do them one PR at a time. List separately every follow-up that waits on me or the client.
8. **CL1:** it needs the client's answers. If they are not in `docs/13-client-packs/checklist-answers.md`, tell me exactly which answers are missing and stop that item; do not invent values.
9. **G7, the go-live pack:** only after CL1 and every item above has merged.

After each merge: CI on `main` green, dev and staging migrated where there are migrations, health 200, and one line to me. At the end of the day: the `end-session` skill (STATUS replaced, CHANGELOG, DECISIONS, run-file headers set to merged, link check at bad 0).

## 3. Then guide me through the production release
Only when everything above has merged, or I tell you what to leave: walk me step by step through `docs/runbooks/deploy.md` §2 (exit-gate action 19, the backup stack, first; then point-in-time recovery; then *Release to production* through `release.yml`, migrations 0160 onwards). You prepare and check every step; I approve the production run, make the `release-*` tag and change any GitHub environment or secret myself. After it: production's health checks, Sentry, and the post-release checks of DEPLOY §2.

## Standing rules, unchanged
Never push to `main`, force-push or delete a branch; the merge workflow merges; changes to the checks wait for my `checks-ok` (only I add it); dev and staging are covered by the standing go-ahead; only I release to production; nothing else on a hosted service and no installs without my yes. Secrets go in only through each service's own console or the hidden-prompt scripts, never into chat. Report merges, decisions, stops, limits and risks; ask when something needs me; never guess.
