# CI's journeys: steadier, longer-limited and truer (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-ci-journeys` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the checks every slice merges on |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
The journeys are the push's slowest check and fail a run on one flake. Read [TESTING §5 and §6](../../09-testing.md#5-end-to-end-and-later-layers) and [slice-integration §10](../../runbooks/slice-integration.md#10-lessons) first. The items come from [STATUS's open follow-ups](../../10-status.md#open-follow-ups). **Needs:** nothing unmerged.

1. **The time limit, in its three places.** `ci.yml`'s journeys job (25 minutes) and its journeys step (21), and `globalTimeout` in `apps/web/playwright.config.ts` (20 in CI), become 35, 31 and 30. Raising the job alone changes nothing.
2. **One journey posts to a real webhook.** Give the journeys' server its webhook phrases in every place it is started (`e2e/setup/server-env.ts`, `ci.yml`'s "Start the app" step, `snap-in-linux.ts` and the Playwright `webServer`): low-entropy test phrases, as `apps/web/src/webhooks/signed-deliveries.ts` has them. One spec sends one signed delivery to `/api/v1/webhooks/meta/whatsapp` and expects 200 and its message on the screen, and one with a wrong signature is refused.
3. **The load harness is checked in CI:** a job, run only when `tools/load` or what it calls changes, that loads its smallest set and runs each scenario once, briefly, against the local app. It judges that the harness works, not speed.
4. **Dependabot leaves React Native to Expo:** an `ignore` line for `react-native`, with its reason. The Radix packages stay as they are until the owner answers.
5. **An element's picture shows only its own masks.** In `e2e/support/snap.ts`, with `options.element`, the masked places are looked for inside the element. Two selectors start at `main` or a dialog and need rewording. Remake only the pictures this changes, and open each one.
6. **Two flakes, found and fixed at the cause:** `hr.spec.ts:221` (look first at a click right after `goto` with no `hydrated()`, and at two "Shift saved." notices matching one locator) and the phone's Tally "read again" contrast (look first at `waitUntilStill` giving up after 2 seconds). Show the cause by making each fail on purpose, then pass 20 times in a row. Never a retry or a longer wait as the fix.
7. **Rows seeded for "today" use India's day:** `e2e/setup/privacy.ts` and `e2e/setup/returns.ts` take the database's UTC `current_date`. The Executive home's "AI spending today" picture holds on both sides of 18:30 UTC.

**Early check:** points 1 to 4.

**Files owned:** `.github/workflows/ci.yml`, `.github/dependabot.yml`, `apps/web/playwright.config.ts`, `apps/web/e2e/support/**`, `apps/web/e2e/setup/**`, the specs named, the pictures point 5 changes, TESTING §5 and §6.

**Do not touch:** `automerge.yml` and `checks-ok-lapse.yml` (fu-merge-guard); `js-budget.json`; `tools/load`'s scenarios (fu-dev-scripts drains its seed); any product code, except a real defect behind a flake, which you report.

**Review checklist:** no journey, check or project was taken out; no retry was added; the phrases are plainly test values and gitleaks passes over the branch's commits; the full journey set passes per project on a fresh database; every changed picture was opened.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-ci-journeys <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-ci-journeys blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
