# CI's journeys: steadier, longer-limited and truer (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-ci-journeys` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the checks every slice merges on |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 6, Opus 5.6 at high |
| State | prepped on the merge queue (seat 6, 23-12-2026): `fix/fu-page-weight` `815253ef1` is in, with `main` and the three slices before this one |
| Next step | the lead opens the pull request once #451 to #453 have merged; it needs the owner's `checks-ok`, at least 15 minutes after the last push |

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

### 22-12-2026, seat 6: early check (points 1 to 4)
Built in a cloud VM (worktree slot 54332 and 3032). None of the four points was already fixed. Points 5 to 7 are not started. No brief skill applied (the brief names none), so none was loaded.

**Built**
1. **The time limit.** `ci.yml`'s journeys job is 35 minutes and its step 31; `globalTimeout` is 30 in CI. TESTING §6 says so.
2. **The webhook phrases and one real delivery.** `e2e/setup/server-env.ts` holds a phrase for each of the seven webhook settings that had none (LiveKit's were there), and `ci.yml`'s *Start the app* the same ones. `snap-in-linux.ts` and the Playwright `webServer` already spread `JOURNEY_SERVER_ENV`, so they needed no change. The new `e2e/webhooks.spec.ts` posts Meta's recorded message, signed, to `/api/v1/webhooks/meta/whatsapp`: 200, a repeat 200, and one message in the customer's chat. Three deliveries that do not fit (another phrase, changed after signing, unsigned) get 401, and nothing of them shows even once a later good one does.
3. **The *Load harness* job.** `LOAD_PATHS` in *What changed* decides whether it runs. It runs the harness's own 40 tests and the seed's typecheck (in no CI job before), the build, `e2e:seed`, the smallest load data, then all five scenarios for half a minute with k6 1.8.3. `tools/load/check-harness.mjs` (`lib/harness.js`) judges the record: each of the 17 actions, the ingest route, the upload and the import answered as expected, every time. k6's exit code 99 (a missed threshold) passes.
4. **React Native** is ignored in `dependabot.yml`, with its reason. The Radix packages are untouched.

**Found on the way**
- **The harness fails at night.** `logCall` is refused outside 9 AM to 9 PM in India, so a run at 02:21 IST failed all 8 of its calls. `tools/load/inside-calling-hours.mjs` moves the callers of a local accounts file to 11 AM with the journeys' own test clock; the job and load-test.md §6 use it. No scenario was changed.
- **`e2e:seed` needs Chromium:** without a browser it stops at the WhatsApp quotes (`quote_pdf_missing`). The job therefore runs in the journeys' Playwright image.

**Tests added:** `e2e/support/ci-journeys.test.ts` (6: the limits' order, `ci.yml`'s settings equal to `server-env.ts`, `LOAD_PATHS` covering every module the seed imports and every action and page the scenarios call, and not the rest of the app, the exit codes), `tools/load/lib/harness.test.mjs` (4), `calling-hours.test.mjs` (3), `e2e/webhooks.spec.ts` (2 journeys per project). `src/ci-images.test.ts` counts the job's Postgres and Playwright images.

**Checks**
| Check | Result |
|---|---|
| `pnpm typecheck`; `tsc -p tools/load --noEmit` | 12 of 12 tasks; clean |
| `eslint --max-warnings 0` on `apps/web/e2e`, `playwright.config.ts`, `ci-images.test.ts`, `tools/load` | clean |
| `web` unit tests | 1,753 passed, 1 skipped |
| `node --test tools/load/lib/*.test.mjs tools/load/seed/*.test.mjs` | 40 passed |
| `pnpm build` | passed, before these changes, which touch no page |
| `webhooks.spec.ts`, `messages.spec.ts`, three projects | 34 passed, 3 failed: the `messages` picture in each project, by 2,635 to 3,181 pixels. I opened desktop-light's difference: text edges alone, this machine's Chromium against the Linux image |
| The same two specs 7 times over, `--ignore-snapshots`, no retry | all passed (`webhooks.spec.ts` 42 of 42). `integrations.spec.ts`, run with them, passed but for *Send again*, 18 of 21: each run uses up one of the seed's three held-back updates, so only the first three can pass |
| *What changed*'s script, run on this branch, a dispatch, a documents-only range and a push to `main` | `load` true, true, false, unset |
| `check-doc-links.py` | one line: this run file is in no index on this branch (`main`'s phase 7 index names the `fu-*` slices) |

**Not verified**
- **k6 itself was not run,** and neither was the job: this VM has no k6, and a builder installs nothing and runs no `docker`. I drove the real `run.js`, its scenarios and `handleSummary` with a stand-in for k6's modules (not committed), one virtual user at a time, against `next start`: 64 of 64 answers as expected with the clock moved, and the check failed as it should without it. The first pull-request run is the real proof, above all that `setup-k6-action` works inside the Playwright container and that k6's record holds `root_group.checks`.
- **gitleaks was not run** (it needs `docker`). The phrases are plain words with no digit.
- `pnpm test:security` was not run: no schema, command or suite changed. `js-budget` was not run: no page changed.
- The full journey set per project, which the review checklist asks for, waits for the end of the slice.

**Assumptions**
- "What the harness calls" is the modules its seed imports, and the actions, pages, routes and input contracts its scenarios use; not the components of those pages, nor everything the domain index re-exports, which would run the job on most pull requests.
- The job is not a required check, runs on pull requests and their branches only, and fails on a single unexpected answer, stricter than the harness's own 99 %.
- `react-native` alone is ignored, as the brief says; `react-native-screens` and `expo-*` are still proposed.

**For the next lane:** slot 54332's database holds the load accounts and leads (callers marked present in all four companies, who would take other journeys' leads), so it needs a fresh database before any picture or full run.

### 22-12-2026, seat 6: done (points 5 to 8)

**Point 8, the lead's addition (lane 486), in its words:** "8, because about 22 slices merge one after another and each waits 22 to 26 minutes for the journeys and the security suite: split both in CI so that each part takes about half, with every test still run once in every pull request. (a) The journeys: two parts per project by whole spec files, each part with its own database, seed and sign-in, balanced by the measured time of each file; a test in ci-journeys.test.ts proves that the parts together are every spec, none twice. A picture that depended on a file of the other part is a fault of the journey: make it hold only its own rows, never remake it to fit. (b) The security suite: its db, domain and web parts as jobs of their own, with a last job that keeps the exact name Security suite (real Postgres), since the ruleset asks for that name: it runs always and passes only when every part succeeded, so a part that is skipped, cancelled or failed fails it. No more than 20 jobs at once is GitHub's limit for this account: count them and say the number for one pull request. The merge workflow reads the whole run's result, so a part that fails still stops the merge; prove it from automerge.yml's own lines. If (a) needs more than six journeys mended, build (b) alone and report the list. Tier B, but it changes how the checks run: two reviews follow."

**Point 5: an element's picture shows only its own masks**
- `snap()` keeps, for an `element`, the masks inside it (`place.and(element.locator('*'))`), so the two selectors that start at `main` or a dialog need no rewording. The fixed widths still go on every changing value of the page: without them the phone's page widened and two dialogs with it.
- I compared 255 element pictures (41 specs, three projects) under the old masks and the new in the same moment. In 32 a block of the page behind has gone; none has a new block and none changed size. I opened all 32 beside their old form: each shows its whole dialog or panel, and no changing value came out from under a block.
- **To remake in the Linux image (I may not run `docker`):**
  - all three projects: `help-panel`, `quote-send-dialog`, `reconciliation-find-order`, `schedule-visit-clash`, `subsidy-return-dialog`, `visit-book-from-free-times`;
  - both desktops: `copilot-panel`, `labels-reprint-dialog`, `project-hold-dialog`; desktop-dark: `schedule-time-away`;
  - phone: `order-loan-paid-out`, `project-start-dialog`, `reservations-extend-dialog`, `schedule-time-away`, `stock-adjust-dialog`, `stock-move-dialog`, `stock-reverse-dialog`.
  - **Delete these four first:** `labels-reprint-dialog` and `quote-send-dialog`, in desktop-light and desktop-dark. They change by 200 pixels or fewer, under the limit of 300, so they would pass and stay as they are.
  - With point 6's six below, the prep remakes **38 pictures**.

**Point 6: the two flakes.** Neither was the brief's first guess about the two-second limit.
| Journey | Cause | Made to fail | Fix | After |
|---|---|---|---|---|
| Tally "read again", phone | The page was still, and *then* the notice reached its four seconds and faded out while axe measured. CI's two failures carry no "still moving" note, with contrasts of 3.63 and 1.81 on the notice's title | The same wait and check, back to back over the notice's life: 1 of 10 failed, contrast 3.16, the wait answering "still" | `expectNoAxeViolations` takes the notices' fade off while axe measures: a notice is opaque and checked, or gone | 40 of 40 under the same loop; 20 of 20 plain |
| `hr.spec.ts:221` | Two "Shift saved." notices on the page at once | With the axe checks left out, as on a fast machine: 4 of 4 failed, "strict mode violation: resolved to 2 elements" | The first notice closes before the picture, as slice-integration §10 asks | 10 of 10 with both faults forced; 20 of 20 plain |
| the same | The last click after `goto` came before React had the button | Scripts held back 1.5 s: 2 of 2 failed, the dialog never opened | `hydrated()` | as above |
- The one flake noted for `hr.spec.ts:221` left no log, so which of its two faults it was is not known; both are mended.
- **Six more pictures to remake:** `hr-shifts` and `hr-leave-types` in each project, whose baselines hold the notice.

**Point 7: India's day**
- `privacy.ts` and `returns.ts` use `(now() at time zone 'Asia/Kolkata')::date`.
- The Executive home adds up agent spending from the start of the Indian day, with no end. The seed now dates the snapshot company's agent runs to the start of tomorrow in India, so they count today and this month before midnight and after it. `homeAgents()` a minute before and a minute after the midnight that follows the seed: ₹0.36 and ₹0.36; with `main`'s seed, ₹0.36 and ₹0.00. (₹0.30 on a database seeded once, as in the picture.)

**Point 8 (a): the journeys in two parts**
- `e2e/support/parts.ts` cuts the spec files once, in their alphabetical order, before `loans.spec.ts`. By the medians of eight green CI runs of 22-12-2026 each part holds half of every project within half a percent. A new spec falls in one part by its name, so no slice in flight has a list to add to or conflict over.
- Part 1 is the first half of today's order, so only part 2's pictures can miss a row another file made.
- **Part 2 alone on a fresh database, desktop-light, no retry: 225 passed** (19 sign-ins, 206 journeys). **No journey needed mending for the split.**
  - I saved its 145 pictures and compared each with its committed baseline, blurred so that this machine's letter edges do not count. None changed size. The only differences beyond letter edges are the mask blocks point 5 takes off.
  - The comparison does see one changed digit: planted in the Executive home, it left 31 strong pixels where the picture as taken left none.
  - Desktop-dark and phone were not run this way: they open the same rows in another theme and layout, and the prep runs them.
- `playwright test --list`: 194 and 206 tests make the 400, none in both, on desktop-light and phone.
- **Time:** a job's journeys took 11 to 17 minutes and its set-up about 5, so a part should take about 11 to 14 where a job took 15 to 25.

**Point 8 (b): the security suite in three parts**
- **Each part alone, as its job runs it** (`pnpm test:security --filter=<workspace>`), on an empty database of its own (db is the first to run on CI's fresh database today):
  - domain: 180 files, 2,742 tests passed, CI's own count;
  - web, first run: 749 passed, 1 failed, 3 skipped (the identity tests that need the OCR model, which CI has). **The failure was real:** `orchestrator-scan.test.ts` expects a scan to stop in company 1 and leaned on projects the domain suite left there. It now makes its own; no assertion changed.
  - web, mended: 70 files, 750 passed, 3 skipped. This second run was on the same database, after I deleted that file's rows, so company 1 again had no project. The mended web part has not run on an empty database.
- `security-part` runs db, domain and web on a database each. In CI they took 4, 9 to 12 and 5 to 6 minutes of tests, so the longest should end in about 10 to 13 where the suite took 16 to 27. `db:verify` runs once, after db.
- `Security suite (real Postgres)` is the last job, `if: always() && needs.changes.outputs.code != 'false'`, and its one step is `test "$PARTS" = success` on `needs.security-part.result`. The test runs that step: `success` passes; `failure`, `cancelled`, `skipped` and nothing fail.
- **One case differs from "it runs always":** a pull request of documents only has no parts. There the job is skipped, which GitHub counts as passed, exactly as today; run always, it would fail and no documents pull request could merge.

**Jobs for one pull request:** 17, and 19 with the load harness and the field app's build. At most 17 run at once (15 without those two), under the limit of 20. **Two runs together pass it:** `main`'s run after a merge has 10 jobs, 8 at once, so beside the next pull request's 15 three wait for a place; a held run that is re-run beside its dispatched twin makes 30. The short jobs free places within minutes. Minutes a pull request: about 110 measured, about 125 now, for the set-up each new part repeats; free while the repository is public.

**A failed part stops the merge, from `automerge.yml`'s lines:** the look starts only on `github.event.workflow_run.conclusion == 'success'`, the whole CI run's conclusion; `run_state` answers `passed` only for `.conclusion == "success"` of that run, else `failed`; only `passed) judge` reaches `gh pr merge`, and `failed)` says it did not pass. A failed or cancelled job in any part makes the run's conclusion other than success.

**Tests added:** `ci-journeys.test.ts` 5 (the parts are every spec, none twice; every project runs every part, through the real config; a wrong part name stops the run; the security parts are every workspace with a suite; the last job's step), `axe.test.ts` 1.

**Checks**
| Check | Result |
|---|---|
| `pnpm typecheck`; `pnpm lint`; `pnpm format:check` | 12 of 12 tasks; clean; clean |
| `web` unit tests | 1,759 passed, 1 skipped |
| Part 2 of the journeys, desktop-light, fresh database | 225 passed |
| Security suite, domain and web parts | above |
| The 41 specs with element pictures, three projects, no retry | 470 passed, 1 failed, 2 not run. The one: `tally.spec.ts` could not see its connector, since my repeats had made 64 and the page lists 50 |
| The same again on the same database | 461 passed, 12 failed: four journeys that find their own first run's notice, history or message beside the second's. Not a fault on a fresh database |

**Not verified**
- Part 1 of the journeys alone: its files run first today, before any of part 2's, so I ran only part 2.
- The CI jobs themselves, gitleaks (`docker`), and the full journey set per project with pictures (the prep's, in the Linux image). `js-budget` was not run: no page changed.

**A slip, mended:** commit `7a2388a08` took in a temporary `snap.ts` that compared no picture, from a check still running in the background as I edited; `1c76c30f0`, straight after, put the real one back.

**Assumptions**
- `turbo.json` gains `E2E_PART` for `test:e2e`: outside the files the brief names, but the repository's rule for a variable a task reads.
- `apps/web/tests/orchestrator-scan.test.ts` is outside the brief's files too; the split needs it. Run twice on one database, its last test still finds the first run's project before its own, as on `main`; left alone.
- The time limits of point 1 stay at 30, 31 and 35 minutes for the halves.
- "Quotes accepted this month" on the same home page still turns to 0 when a month ends between the seed and the picture; the brief names the day alone.

### 23-12-2026, seat 6: the fix round for both reviews (lane 556)
`main` `ae5d8a047` is in by a merge commit, without a conflict; neither side has a migration to move. Every finding of both reviews held when I checked it, and all eight are fixed; none is left.

| Finding | What was done |
|---|---|
| Seat 3's 1, seat 12's 1: `LOAD_PATHS` misses the outbox worker | The workers line is `^apps/web/src/workers/(outbox\|events/system-principal\|files/handle-file-uploaded)\.ts$` |
| Seat 12's 2: the limits do not hold in time | `globalTimeout` 25, the step 26, the job 35. The longest measured set-up, 7.4 minutes, and the step make 33.4, so Playwright always ends first, with its report. The test asks for that order, at least 8 minutes between the step and the job, and at least 20 for the run. This replaces point 1's 30 and 31 |
| Seat 12's 3: `LOAD_PATHS` misses what the job is made of | It names `ci.yml`, `pnpm-lock.yaml` and `apps/web/src/test-clock.ts`, and a test holds the list. Another test holds the clock's cookie name equal in `calling-hours.js` and `test-clock.ts`. Of the last 58 merges on `main`, the job would have run on 23, where the list without these three gives 16 |
| Seat 12's 4: one dropped connection fails the job | By the lead's rule: every action, the ingest route, the upload and the import must be answered as expected at least once, and no more than one answer in a hundred may be unexpected. An answer let pass is a warning on the run. `ci.yml` and TESTING say that a failure still stops the merge |
| Seat 3's 2: a spec under another name runs in no part | The test reads the folder by Playwright's own rule and expects the parts' list. **It found a slip of mine:** `specFiles()` also listed the screenshot folders, which are named after the specs. It lists files only now; the parts' tests are the same 194 and 206 |
| Seat 3's 3, seat 12's 5: `slice-integration.md` says one job per project | Both lines say one project and one part at a time, each on a fresh database |
| Seat 3's fault in `node_modules` | Not in this worktree: `playwright-core` 1.64.1, `typescript-eslint` 8.76.0 and `@sentry/nextjs` 11.28.0 are the only copies and are the lockfile's, and `.modules.yaml` is of 22-12-2026. `pnpm install --frozen-lockfile` with `main`'s pnpm 12.10.1 had nothing to do, and the typecheck passes. A worktree of this branch on seat 3's own machine may still need the repair |

**The smallest load data, with `main`'s `drain.ts`,** run here as the job runs it, on a fresh database after `e2e:seed`: `prepare` 6.6 s, `volume` 7.5 s (of which it delivered the waiting events in 0.9 s), `accounts` 5.3 s. The step's 3 minutes are ample.

**Checks**
| Check | Result |
|---|---|
| `pnpm typecheck`; `tsc -p tools/load --noEmit` | 12 of 12 tasks; clean. `web`'s again after the last edit: clean |
| `pnpm lint` | clean, before the last edit (`parts.ts`); `eslint --max-warnings 0` on `apps/web/e2e`, `tools/load` and `playwright.config.ts` after it: clean |
| `pnpm format:check`; `pnpm db:generate` | clean; no schema changes |
| `web` unit tests | 230 files, 1,762 passed, 1 skipped |
| `node --test tools/load/lib/*.test.mjs tools/load/seed/*.test.mjs` | 49 passed |
| Each new test with its fault put back (a spec under another name, the step at 31, each of the four `LOAD_PATHS` entries left out, another cookie name) | 7 of 7 failed as they should, on the one test each |
| `playwright test --list`, parts 1 and 2, desktop-light | 194 and 206 journeys, with 19 sign-ins each |

**Tests added:** `ci-journeys.test.ts` 3 (14 in all) and the limits' test rewritten; `harness.test.mjs` 3 (one runs `check-harness.mjs` itself).

**Not verified**
- The CI jobs themselves, the *Load harness* job with real k6 above all (no k6 here), gitleaks (`docker`), and part 1 alone and the full journey set with pictures (the prep's). No journey was run in this round: `parts.ts` changes no test's part, and the limits act in CI alone.
- Seat 12's run closes one line of the entry above: the mended web security part passes on an empty database (750 passed, 3 skipped).

**Decisions the brief did not settle**
- **The job imports two lists (`LOAD_IMPORTS: '2'`), not one.** With one import each of its calls is made once, so a connection dropped there would leave a call "never answered" and fail the job, against the lead's intent. No scenario changed.
- **What a dropped connection can still fail:** the reads of the pages in the run's `setup()`, a handful, where k6 stops the run (exit 107). Mending that means changing the harness's own code for k6, which the brief leaves alone.

**For the lead**
- `CLAUDE.md` (Tests) still says baselines are made "one project at a time"; with the parts it is one project and one part. I left it, since it is not a builder's file.
- `check-doc-links.py` names this run file as an orphan until the phase 7 index links it, as it links fu-dev-scripts.
- Slot 54332 holds the journeys' seed and the load data: it needs a fresh database before any picture.

### 23-12-2026, seat 6: Integration prep (lane 557)
**`main` `abe37e9fa` (#444 sr1-sessions-lockout, #446 fu-visits-race) is in** by the merge commit `a39c152b2`, without a conflict.

- **Migrations:** the slice has none, so `renumber-migrations.mjs` had nothing to move ("no branch-only migrations"); `main`'s last is 0414. `pnpm db:generate`: no schema changes. `pnpm db:docs` changed nothing.
- **Redefinitions:** none to check. The slice's diff against `main` touches nothing under `packages/db`: no function, check constraint, key or policy.
- **The files the slice and `main` both changed since the last merge:** none. `ci.yml` and `turbo.json` are byte for byte the slice's own, and `main` changed no workflow, `turbo.json`, Playwright or vitest config, journey or lockfile. No setting is named twice in `server-env.ts`, and `E2E_PART` stands once in `turbo.json`.
- **The parts:** `main` added no spec. The 93 spec files are `main`'s 92 and `webhooks.spec.ts`, 44 in part 1 and 49 in part 2; `ci-journeys.test.ts` passes on the merged tree, so `LOAD_PATHS` still covers all the harness reaches.
- `pnpm typecheck` straight after the merge: 12 of 12 tasks.

| `integrate.sh` part | Verdict line | Counts |
|---|---|---|
| install, lint, format, copylint, generated, typecheck | `INTEGRATION PARTIAL (install lint format copylint generated typecheck)` | every step rc=0, no Prettier finding |
| unit | `INTEGRATION PARTIAL (unit)` | `web` 1,772 passed, 1 skipped; domain 4,266; contracts 378; db 208; field 185; tally-connector 148, 1 skipped; tokens 146; ui 110; voice-agent 62; voice 51; copy-lint 20 |
| security, dbverify | `INTEGRATION PARTIAL (security dbverify)` | db 110 files, 3,555 passed; domain 180 files, 2,746 passed; web 70 files, 779 passed, 3 skipped (the OCR model) |
| audit, build, jsbudget, gitleaks | `INTEGRATION PARTIAL (audit build jsbudget gitleaks)` | 137 pages within budget; 20 commits scanned, no leaks |

**The journeys and the Linux baselines.** Each project's one run was made as its two parts (`E2E_PART=1`, then `2`), each after its own `fresh-db.sh` on 54332, with `--update-snapshots=changed`, as CI will run them: every spec ran once, and no picture can hold a row the other part made. The comparing run is CI's, so none was made here. The four baselines that change too little to fail (`labels-reprint-dialog` and `quote-send-dialog`, both desktops) were deleted first.

| Project | Part 1 | Part 2 | Pictures updated |
|---|---|---|---|
| desktop-light | 211 passed, 2 skipped | 225 passed | 11 (5 and 6) |
| desktop-dark | 204 passed, 9 skipped | 211 passed, 14 skipped | 11 (5 and 6) |
| phone | 205 passed, 8 skipped | 211 passed, 14 skipped | 15 (7 and 8) |

- **No journey failed and none needed its retry.** This is the first proof of part 1 alone, and of part 2 on desktop-dark and phone. The passes count the 19 sign-ins of each part. The skips are the specs' own conditions: light only (prints, connector versions and others), phone only (the top bar), and the masking upload, which needs the OCR model (`OCR_LANG_PATH`).
- **37 pictures changed, none is new, and none changed size.** I opened every one beside its old form. None shows a row of the other part, and no menu entry changed.
  - Desktop-light and desktop-dark, 11 each: `copilot-panel`, `help-panel`, `hr-shifts`, `hr-leave-types`, `labels-reprint-dialog`; `project-hold-dialog`, `reconciliation-find-order`, `schedule-visit-clash`, `subsidy-return-dialog`, `visit-book-from-free-times`, `quote-send-dialog`.
  - Phone, 15: `help-panel`, `hr-shifts`, `hr-leave-types`, `incentive-rule-publish`, `stock-adjust-dialog`, `stock-move-dialog`, `stock-reverse-dialog`; `project-start-dialog`, `reconciliation-find-order`, `reservations-extend-dialog`, `schedule-time-away`, `schedule-visit-clash`, `subsidy-return-dialog`, `visit-book-from-free-times`, `quote-send-dialog`.
  - **Why:** in `hr-shifts` and `hr-leave-types` the "saved" notice is gone (point 6). In all the others the mask blocks of the page behind the dialog or panel are gone (point 5), and the dialog's own words show in their place. On the desktops `copilot-panel` also shows the lower edge of the top bar's search box a few pixels to the left, in the strip above the panel.
- **Against the builder's 38,** three differences:
  - `incentive-rule-publish`, phone, is not on the list. Its change is point 5's too: the block over the first line of the dialog was the mask of the top bar's button behind it.
  - `schedule-time-away`, desktop-dark, and `order-loan-paid-out`, phone, are on the list and did not change. I opened both committed baselines: neither holds a block from behind, so there was nothing to take off.
- The financial year in `reconciliation-find-order`, now uncovered, is the seed's fixed text (`SS/SO/2026-27/912n`), so it does not turn with the year.

**For the lead**
- **`main` moved during the prep** to `fcae5097c` (#447 fu-merge-guard, #449 fu-field-jobs, #450 fu-finance-speed), and I kept to the `main` I started from. Taking it now conflicts in `docs/09-testing.md` alone. It changes `automerge.yml` and `checks-ok-lapse.yml`, `attendance.spec.ts` with its seed (part 1) and the team attendance screen, and adds migrations 0415 and 0416; not `ci.yml`, `turbo.json` or the Playwright config.
- `check-doc-links.py` gives one line: this run file is not linked from the phase 7 index, which the lead's merge-queue line does for each slice.
- Not proved here: the CI jobs themselves, the *Load harness* job with real k6 above all, whose first pull-request run is its proof.
- No finding of either review was left open.

### 23-12-2026, seat 6: Integration prep on the merge queue (lane 623)
**`origin/fix/fu-page-weight` `815253ef1` is in** by the merge commit `c20cd0943`: `main` `fcae5097c` and the three slices queued before this one (fu-projects-truth, fu-files-guides, fu-page-weight; #451 to #453).

- **Conflicts:** `docs/09-testing.md` §6, the merge workflow's paragraph: it keeps all of the queue's words on `checks-ok` and the looks, with this slice's minutes for the split jobs. And the eleven pictures below. Nothing else.
- **Migrations:** the slice has none; `main` and the queue bring 0415 to 0421. `pnpm db:generate`: no schema changes. `pnpm db:docs` changed nothing. No redefinition to check.
- **`ci.yml` and `turbo.json`** are byte for byte the reviewed ones; the queue changes neither, nor the Playwright config.
- **The parts:** the queue adds three specs, which take their place by name: `deferred-menus` in part 1, `ocr-trace` and `project-visits` in part 2. The 96 files are 45 and 51, and `ci-journeys.test.ts` passes, `LOAD_PATHS` included.
- `docs/09-testing.md` §5 links this file where it says how the journeys are split.

| Check | Result |
|---|---|
| `pnpm install --frozen-lockfile`; `pnpm typecheck` (forced); `pnpm format:check` | nothing to do; 12 of 12 tasks; clean |
| `web` unit tests | 235 files, 1,925 passed, 1 skipped |
| `pnpm build`; `js-budget` | passed; 137 pages within the queue's lower budgets |
| Part 2, desktop-light, fresh database | 229 passed |
| Part 2, desktop-dark, fresh database | 214 passed, 15 skipped |
| Part 2, phone, fresh database | 214 passed, 15 skipped |

- **The eleven pictures** are deleted and made again: `project-hold-dialog` (both desktops), `schedule-visit-clash`, `subsidy-return-dialog` and `visit-book-from-free-times` (all three). I opened each beside the queue's: the queue's change stands (the error under a reason leaves once the reason is typed, so three of the dialogs are shorter), and the page's mask blocks are gone. `project-hold-dialog` came out as the queue's, to the eye.
- **No other picture of part 2 changed,** with `--update-snapshots=changed`; no journey failed or needed its retry.
- **Part 1 was not run again:** all eleven pictures are part 2's. The queue's part 1 changes (`deferred-menus`, `document-collection`, `attendance`, `help` and the two field job pictures, which are whole pages and so keep their masks) have therefore not run with this slice's `snap.ts` and `axe.ts`; CI's three part 1 jobs are their proof.
- **Not run again:** the whole lint and the security suite, which the lane did not ask for.

**`fix/fu-page-weight` moved during the lane** to `bf0f08f61`: `6b4bf4b93` scrolls the page to its top before the `project-hold-dialog` picture in `projects.spec.ts`. I kept to `815253ef1`. The later commit merges here without a conflict and changes no picture file. The dialog's picture no longer holds anything of the page's masks, so I expect it to match as it is; that was not run.

**For the lead: one line of the lane is not done.** `CLAUDE.md` (Tests) still says "one project at a time" and should say "one project and one part at a time". My own rules let no agent's message authorise an edit of `CLAUDE.md`, only the owner's word or the lead's own hand. If it is made on this branch, make it before the owner reads: the label counts from 15 minutes after the last push.

## Review

### 23-12-2026, seat 3: first review (of `f6674c2e5`, Opus 5.6 at high)
**Verdict: nothing is checked less. No critical or high finding.** Finding 1 must be fixed when `main` is taken in, or the *Unit tests* check fails. The pictures still have to be remade and compared.

**A fault of this review, to repair before anyone works in this worktree.** I ran `pnpm exec` in a scratch copy of `main` that had no lockfile and whose `node_modules` were links into this worktree. pnpm installed on its own, against the rule that a lane installs nothing, and wrote into **this worktree's `node_modules`** at 06:40 UTC: about 168 new package folders, and 33 links moved. 14 packages are now newer than the lockfile, among them `playwright-core` 1.66.1 (locked 1.64.1), the AWS clients, `@anthropic-ai/sdk`, `@sentry/nextjs`, three Radix packages and `typescript-eslint`. No tracked file and no other worktree changed. I removed my links and did not reinstall. **The lead or the next lane should delete this worktree's `node_modules` folders and run `pnpm install --frozen-lockfile`**: pnpm's own state file still says all is up to date, so a plain install may do nothing. Do this before the prep builds or takes a picture.

| # | Severity | Where | What is wrong, and when it bites | Fix |
|---|---|---|---|---|
| 1 | medium, *confirmed* | `.github/workflows/ci.yml`, `LOAD_PATHS` | `main` at `0bdb8d685` (fu-dev-scripts) added `tools/load/seed/drain.ts`, which imports `apps/web/src/workers/outbox.ts`. The merge has no conflict, but on the merged tree `ci-journeys.test.ts` "runs for every file of the app its seed imports" fails, 1 of 11. *Unit tests* is one of the ruleset's six, so the pull request would stop | With the merge of `main`, make the workers line `^apps/web/src/workers/(outbox\|events/system-principal\|files/handle-file-uploaded)\.ts$` |
| 2 | low, *confirmed* | `apps/web/e2e/support/parts.ts` `specFiles`; `ci-journeys.test.ts` "together are every spec" | The parts take only `*.spec.ts`, while Playwright's own rule also takes `*.test.ts`, `.mjs`, `.tsx` and so on. The test compares `specFiles()` with itself, so it cannot see the gap. With `probe.test.ts` and `probe.spec.mjs` put in `e2e/`, the whole run lists both, parts 1 and 2 list neither, and the test passes. No such file exists today; a later one would never run in CI | In the test, read the folder for `/\.(test\|spec)\.[cm]?[jt]sx?$/` outside `support/` and expect the same list |
| 3 | low, *confirmed* | `docs/runbooks/slice-integration.md:95` (and line 90) | It still says CI runs each project as one job on one database, and to verify baselines that way. A new picture in part 2 that holds a row made in part 1 passes there and fails in CI | Say that baselines are verified with `E2E_PART=1`, then `2`, each on a fresh database |

**Proved by data**
- **Every journey once, none twice.** Playwright's `--list`, compared by file and title:

| Project | `main` (`59924ec2a`) | Branch, whole | Part 1 | Part 2 | In both | Of `main`'s, missing | New |
|---|---|---|---|---|---|---|---|
| desktop-light | 398 | 400 | 194 | 206 | 0 | 0 | 2 |
| desktop-dark | 398 | 400 | 194 | 206 | 0 | 0 | 2 |
| phone | 398 | 400 | 194 | 206 | 0 | 0 | 2 |

  The two new ones are `webhooks.spec.ts`. The files are 92 on `main`, and 44 and 49 in the parts, none shared. The 19 sign-ins run in each part.
- **The security suite once.** Turbo's dry run gives each part its own workspace's suite alone, and the three make the whole. The test files are 110, 180 and 70, as on `main`.
- **The gathering job's own script,** taken from `ci.yml`: `success` exits 0; `failure`, `skipped`, `cancelled`, `timed_out`, an empty result and no result each exit 1. No job or step has `continue-on-error`. A failed *What changed* leaves `code` empty, so the job now runs and fails, where before the suite was skipped and counted as passed.
- ***What changed*, run on three cases:** this branch gives `code` and `load` true; `main` gives `code` true and no `load`; a documents-only merge gives `code` false, the one case that skips the gathering job, as before.
- **The ruleset,** read from GitHub, names six checks, and all six are job names here, once each. No journey job is among them, on `main` or here, so their new names lose nothing.
- **`automerge.yml` is unchanged and reads the whole run.** Its own jq: `success` gives `passed`; `failure`, `cancelled`, `timed_out`, `startup_failure` and `skipped` give `failed`; a running one `running`. So a failed journey part or load job stops the merge.
- **The masks hide no more.** The new list is the old one cut to what is inside the element. On a probe page the old masks took 7 places and the new the dialog's 4, all among the 7. A whole page's masks are unchanged.
- **The contrast flake.** On a probe page whose notice fades at 16 different moments, `main`'s check failed 1 of 16 (contrast 3.19) and the branch's 0 of 16, and the branch's still fails a notice with truly low contrast. No wait was added.
- **The `hr.spec.ts` flake.** The causes read true in the code: the same words on two notices, and a click before `hydrated()`. No retry and no fixed sleep. The first fix does wait, for the notice to be gone (30 seconds at most), as 12 specs on `main` do and slice-integration §10 asks. I count that as the condition itself and not a longer wait; the lead may see it otherwise.
- **The web security part on this slot's database** (given to me as empty; my own look at it failed): 70 files, 750 passed, 3 skipped for want of the OCR model. It ran on the drifted packages above, so CI's run is still the proof for the locked ones.

**Also read and found sound:** the time limits and their order; the webhook phrases, equal in both places, and a refusal test that can fail; India's day in the two seeds; the agents' runs dated tomorrow, which no bounded report of that company's asserts or pictures; the React Native line; the job counts, 17 and 19.

**Checks:** ESLint on the touched folders and Prettier, clean (`typescript-eslint` was the drifted 8.77.0); 60 of 60 unit tests in `e2e/support`, `ci-images` and `merge-workflows`; the load harness's 40, on the branch. **`pnpm typecheck` failed in `web`** with one error, `e2e/support/axe.ts:134`, two versions of `playwright-core`: that is my drift, not the slice's, but I have no clean typecheck of my own. `check-doc-links.py` gives the one line the builder reported.

**Not run**
- **Any journey:** I cannot sign in here. I read `webhooks.spec.ts`, `hr.spec.ts`, `concierge.spec.ts`, `triage.spec.ts` and `agent-traces.spec.ts`, and ran none. So the builder's 20-in-a-row counts, part 2's 225, and part 2 on desktop-dark and phone are not confirmed by me.
- The 38 pictures: not remade, and I opened none.
- The db and domain security parts, the *Load harness* job with real k6, gitleaks, `pnpm build`, and the load harness's tests and types on the merged tree. The pinned commit of `setup-k6-action` was not looked up.

### 23-12-2026, seat 12: second review (the workflow, the load job, the webhook phrases, Dependabot, what the journeys lean on)
Read at `4799af1f6` against `main` `59924ec2a`, and once more with today's `main` (`0bdb8d685`) merged in a throwaway copy. The other review was not read. No critical finding, one high, two medium, two low.

| # | Rank | Where | What is wrong | What happens | Fix |
|---|---|---|---|---|---|
| 1 | High, confirmed | `.github/workflows/ci.yml:55` (`LOAD_PATHS`) | `main` has merged fu-dev-scripts (#443) since the branch was cut. Its new `drain.ts`, in the load test's seed, imports `apps/web/src/workers/outbox.ts`, which `LOAD_PATHS` does not name. The text merges without a conflict | *Unit tests* goes red as soon as `main` is in the branch. In the merged copy, `ci-journeys.test.ts` "runs for every file of the app its seed imports" failed with `apps/web/src/workers/outbox.ts` (1 of 11) | Take `main`, and write the line as `^apps/web/src/workers/(outbox\|events/system-principal\|files/handle-file-uploaded)\.ts$`. With that change all 11 pass in the copy |
| 2 | Medium, confirmed | `.github/workflows/ci.yml:350-353` and `:450`, `apps/web/playwright.config.ts:52-54`, `ci-journeys.test.ts:48`, TESTING §6 | The three limits are in order as numbers but not in time. The job's 35 minutes count its set-up too, which took 4.4 to 7.4 minutes (median 5.8) in 30 green journeys jobs of 21 and 22-12-2026. Set-up and Playwright's 30 pass 35 in about three of every four of them (22 had a set-up over 5 minutes), so the job's limit comes first, and the step's 31 can never be reached. The comments and TESTING say the opposite, and the test compares only the three numbers | A run that hangs is cut by the job and leaves no report and no app log, since a cancelled job skips its `if: failure()` steps. The old limits had the same five minutes between them, and it happened: jobs 157566298318, 146317457758 and 145617369851 were cut at 25 minutes with Playwright only 16 to 17.6 minutes in, below its own 20, and *Keep the report* skipped | Lower the inner two: 25 in `playwright.config.ts` and 26 for the step, with the job at 35 (25 + 7.4 = 32.4). Half of the journeys needs about 9 minutes at most, so 25 still leaves ample room. Let the test ask for at least 8 minutes between the step and the job. The brief names 35, 31 and 30, so the lead decides |
| 3 | Medium, confirmed | `.github/workflows/ci.yml:49-69` | `LOAD_PATHS` leaves out what the job itself is made of: `ci.yml`, the lockfile and `apps/web/src/test-clock.ts` (run through the job's own `grep`, none of them is picked) | A Dependabot bump of `grafana/setup-k6-action`, or an edit of the job, runs no *Load harness* and reads as green. So does a Next upgrade, the change most likely to break it: `tools/load/lib/next-action.js` reads Next's built scripts and React's answer format. The clock's cookie name is written twice (`calling-hours.js:6`, `test-clock.ts:16`), and nothing holds the two equal | Add `^\.github/workflows/ci\.yml$`, `^pnpm-lock\.yaml$` and `^apps/web/src/test-clock\.ts$`. The job then runs on somewhat more pull requests than the 16 of the last 57 its present list would have picked |
| 4 | Low, plausible | `tools/load/lib/harness.js:50`; `.github/workflows/ci.yml:532`, TESTING §6 "not a required check" | One unexpected answer among the run's roughly 250 fails the job. The only real k6 run on record had one dropped connection in 906 answers (load-test.md §6, point 4), and each enquiry also asks Cloudflare. The job is not required by the ruleset, but the merge workflow merges only when the whole CI run succeeded, so its failure does stop the merge | A dropped connection holds up a pull request that has nothing to do with it until its failed jobs are run again. The shorter pauses here (1 second against 5) make a dropped connection less likely than in that run | Keep "every action answered at least once" strict, and let a check that also passed fail once, printed as a warning. Add to the "not a required check" sentences that a failure still stops the merge |
| 5 | Low, confirmed | `docs/runbooks/slice-integration.md:95` | It still says CI runs each project as one job, and to verify pictures "the same way" with `--project` alone | A picture in a part 2 file that holds a row from a part 1 file passes the prep's full run and fails in CI. Many slices are in flight | One line: verify each project as `E2E_PART=1` and `E2E_PART=2`, each on a fresh database |

**Places, one pull request and three.** The account's limit is 20: over the overlapping runs of 22-12-2026 the most jobs running at one moment was exactly 20, for 11 minutes. The report's counts are right (17 jobs on every code change, 19 at most; 15 or 17 at once). A simulation that starts jobs in order in 20 places, with the measured median times and no load or field job:

| Runs started together | Last one done, before the split | After it |
|---|---|---|
| One pull request | 22.6 min | 14.0 |
| `main` after a merge, and one pull request | 22.6 | 16.1 |
| Two pull requests | 22.6 | 19.5 |
| `main`, and a branch's started run beside its re-run held run | 24.6 | 23.4 |
| Three pull requests (45 jobs want a place at once) | 26.5 | 27.6 |
| Five pull requests | 38.4 | 41.0 |

So the split pays while at most two runs overlap. For the train of merges, cancel the run the merge workflow started once the held one runs again; otherwise the pair takes back nearly all the gain. This is advice to the lead, not a fault of the slice.

**Checked and found sound**
- **The security check.** `always()` with `code != 'false'` is right: when *What changed* fails, its output is empty, the check runs and fails. A failed, cancelled or skipped part gives a result other than `success`. A re-run of failed jobs runs the check again with its part. `always()` has one cost: a superseded run still needs a place for this short job before it ends and the new run can start. `!cancelled()` would be worse, since a run cancelled by hand would leave the required check skipped, which counts as passed.
- **The parts' time limit.** In 13 CI runs the suite's own times were 3 to 5.4 minutes (db), 7.4 to 13.5 (domain) and 4 to 6.9 (web), so 25 minutes is enough.
- **The web part on an empty database,** which the report had not run: `pnpm test:security --filter=web` on this slot's database, with no table in it before: 70 files, 750 passed, 3 skipped (the OCR model). `orchestrator-scan.test.ts` passes there.
- **Shell.** Steps in a container run under `sh`: every script of the load, journeys and security jobs parses under `dash` and uses no bash form. The k6 line, under `dash -e`, passes on 0 and 99 and stops on 107 and 1. The one bash form (`<(…)`) is in *What changed*, which runs on the runner itself.
- **Permissions and pins.** The workflow holds `contents: read` alone and no secret. Every action is pinned by commit, and `setup-k6-action` and k6 1.8.3 are the ones `load-test.yml` names. Both images are pinned by digest and held equal by `ci-images.test.ts`.
- **The load job's paths.** The accounts file, the results folder and `run.js` resolve from the checkout as the container sees it. The seed's typecheck runs before the build and needs no built file: all 1,064 repository files it reads are in git. The callers' clock is up to a day ahead, inside the server's two-day limit, and moves only the call rules. `tools/load`'s tests: 40 passed, and 46 with `main` in.
- **The webhook phrases.** Only the webhook routes and click-to-dial read them, and click-to-dial also needs Exotel's account, so no screen changes. Plain words with no digit, which gitleaks' general key rule leaves alone by my reading of it; the scan itself was not run.
- **Dependabot.** `react-native` is ignored whole, security updates included; `pnpm audit` still reports an advisory.
- **What the journeys lean on.** The two parts are 44 and 49 files. No file of part 2 names a row that a file of part 1 makes: the words they share are headings, roles and the seed's own names. Part 1 is the first half of today's order, so nothing before it changes. `webhooks.spec.ts` adds messages to the chats `messages.spec.ts` opens, and both find their own words. The one picture there is of another company's chat.
- **Unit tests** of `e2e/support`, `ci-images` and `merge-workflows`: 60 passed.

**Not run, and why**
- **No journey was run,** since this session cannot sign in. I read `webhooks` and `messages` whole and the changed lines of `hr`, and searched the other specs of both parts for words they share. Part 1 alone, and part 2 on desktop-dark and phone, are still unproved; the prep's runs prove them.
- **The *Load harness* job.** No k6 here, and GitHub holds no run of `load-test.yml`, so `setup-k6-action` has never run in this repository. Its first pull-request run must show that the action installs inside the Playwright container, that k6's record holds `root_group.checks`, and, with `main` in, that `volume` also delivers its events (`drain.ts`) within the step's 3 minutes.
- gitleaks (it needs `docker`), and the pinned commits against the actions' own repositories (outside the network I may use).
