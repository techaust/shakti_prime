# Two flaky tests found (tooling)

| | |
|---|---|
| Branch | `fix/test-flakes` on GitHub, from `main` `de62def1f` |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (the push of 01-12 to 07-12-2026) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): tests only, unless the cause is in the product |
| Usage | briefed at lead, 04-12-2026 18:45 UTC (the last usage reading is from 03-12 09:00) |
| State | briefed |
| Next step | build (seat 1), review (another seat) |

## Brief
Two tests fail now and then on CI, and every failure costs a re-run of the pull request's CI (about 18 minutes) in the merge chain of the push. Find each one's cause and fix the cause. A longer timeout, a retry or a skip is not a fix.

1. **`packages/domain/tests/commands/duplicates.test.ts`, `crm.customer.merge and crm.customer.unmerge`.** It fails now and then with the domain error 'the duplicate names another pair' (`packages/domain/src/commands/crm/merges.ts:151`, reason `duplicate_missing`). The test helper `pair()` (about line 371) names both leads `Mohan ${RUN} ${number.slice(-2)}` with the village `Pali ${RUN} …`. So two pairs in one run whose phone numbers end in the same two digits share a name and a village, and the duplicate finder can pair one pair's lead with the other pair's. `candidatesOf(id)` (about line 145) orders by `created_at`, so the test can take that cross candidate first. Confirm this is the cause by making it happen on purpose (two pairs with the same last two digits), then fix it so each pair's name and village are unique within a run, and so the test takes the candidate between the pair's own two accounts. Before you fix only the test, decide whether the command is right to refuse there: if a real user could reach that refusal with a candidate the screen offers, say so in the report as a product question and do not change the command.
2. **`apps/web/e2e/click-to-dial.spec.ts:92` (T3 re-check 12) and `:140`.** The first failed on desktop-dark once because the workspace search found no lead it had just added (#310). The second failed once on line 209's count (#326). Both passed on retry. Read both tests and the failed runs' traces if you can still reach them (`gh api` on the runs named in docs/10-status.md's open follow-ups may be gone; then reason from the code). Find what the search or the count can race against: the search index, another test's rows, or a clock. Fix it in the test or the code it waits on, with a wait on a visible state rather than on time.

**No early check**: build the whole slice, then report `done`.

Files owned: `packages/domain/tests/commands/duplicates.test.ts`, `apps/web/e2e/click-to-dial.spec.ts`, and the e2e helpers they use only where the fix needs them (name each in the report).

Do not touch: any checks file (no vitest or Playwright config, no `package.json`, no `js-budget.json`), `merges.ts` or any product code unless the report shows the cause is there, and any other spec.

Review checklist: each fix removes its cause, not the symptom (no added retry, timeout or skip); the duplicates test still checks the merge and unmerge it checked before; the click-to-dial journeys still check what they did.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push (`seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit at least every 20 minutes and push after every commit (`git push origin HEAD`).
- **Your checks before the report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 packages/domain apps/web`; the duplicates test run 20 times in a row on your database, all passing (`pnpm --filter @shakti/domain exec vitest run tests/commands/duplicates.test.ts`, in a loop), plus once with your forced collision before the fix (failing) and after it (passing); `pnpm format:check`; the click-to-dial journeys run as far as a seat can (`pnpm build`, then `pnpm --filter web e2e -- click-to-dial --repeat-each 5` on a fresh database on each of the three projects if the seat can drive a browser; otherwise name what was not run).
- **Reporting:** write the report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: test-flakes done` (or `blocked`, `fixes`) and push.
- **Questions:** nobody answers in the session. Take the reasonable call for a minor gap and record it under "Assumptions"; push `report: test-flakes blocked` with the question when there is none.
- **Never:** a `package.json` script change, a new package, a lockfile edit, a budget file edit, or an edit to a file another slice owns.

## Report

### 04-12-2026, seat 1 (cloud VM, worktree `test-flakes`, Postgres 54331, app 3031)

**1. `duplicates.test.ts`, `crm.customer.merge and crm.customer.unmerge`: cause confirmed.**
- `pair()` named both customers `Mohan <run> <last two digits>` with the village `Pali <run> <last two digits>`. `testPhone()` counts up from the clock in milliseconds, so two pairs of one run can end in the same two digits. Then the second pair's customers share a name and a village with the first pair's, and lead creation records cards between the pairs as well as within each.
- The cards one lead creation records share one `created_at` (the transaction's `now()`), so the first row of `candidatesOf()` (ordered by `created_at` only) could be a card between two pairs. The merge then names one pair and a card of another, and `crm.customer.merge` refuses it (`duplicate_missing`).
- Forced on purpose: `pair()`'s number from `testPhoneEnding('37')`, so every pair ends in 37. Before the fix: 3 of 3 runs failed, each with `DomainError: the duplicate names another pair` in "moves everything to the kept customer, archives the other and undoes it all" (the CI failure). After the fix, the same forced endings: 32 of 32 passed. With the fix's card choice alone and every pair given one name and village (`Mohan <run>`, `Pali <run>`): 32 of 32 passed, so each half of the fix holds on its own.
- **The command is right to refuse.** The merge dialog (`apps/web/src/components/duplicates/merge-dialog.tsx`) takes the kept and merged customers from the card's own two (`row.first`, `row.second`) and sends that card's id, so no card the screen offers can reach `duplicate_missing`. No product question.

**2. `click-to-dial.spec.ts` (:92, T3 re-check 12, and :140): two causes, each reproduced.** Both are the journey acting while a saved call is still settling. A save (`saveCall` in `calling-screen.tsx`) reads the lead and the queue again (`open(lead)`, `refreshQueue()`), and the call bar mounted afresh reads whether it can dial.
- **:140, line 209's count (#326).** React 19 entangles every async transition that starts while another is pending, and `isPending` of each turns false only when the last one answers. The save's own `pending` therefore stays true through the reads it started, the fresh call bar's `dialReadiness` reads (four of them after each save: the bar's effect depends on the `useQuery` object, which is new on every render), a dial (`D`) pressed meanwhile, and the Co-pilot's 20-second read when it falls in the window. While `save.pending` is true the outcome buttons are disabled and `pick()` ignores an outcome key. The journey pressed `3` as soon as "Number to dial" showed, and so pressed it now and then while the buttons were still disabled. Nothing was saved, and the count stayed at 1. The `Call saved.` check before the count passes on the first save's toast, which is still on screen.
  - Reproduced with the browser slowed four times (`E2E_CPU_THROTTLE=4`) and every server action delayed by a random 0 to 300 ms (a temporary route in the fixture, not committed). Before the fix: 1 of 20 runs failed at the same line with `Expected: 2, Received: 1`. Its page showed the number, one `Outcome: Not reachable`, no failure message, and `3 Not reachable` enabled again by then. A probe on the outcome button recorded it still disabled when "Number to dial" was visible in the failing run, and enabled in the passing ones.
  - After the fix, under the same load: 20 of 20 passed.
- **:92, the search finding no lead (#310).** The save's reread of the lead gives the lead's heading the keyboard when it arrives (`workspaceRef.current?.focus()` in `open()`). The journey switched leads as soon as the `Call saved.` toast showed, typing the name into the search and pressing Enter. When the reread arrived between the press's focus and its key, the Enter went to the heading, so the search was never sent: no list, and no "No lead matches".
  - Reproduced by delaying only the lead's reread after a save by a random 0 to 200 ms (a temporary route, not committed). Before the fix: 1 of 20 runs failed at `switchTo`'s `toContainText` with `element(s) not found` (the CI failure, line 65). Its page held the typed name in the search box, with no list and the other lead still open.
  - After the fix, under the same delay: 20 of 20 passed.
- **The fix (journey only):**
  - `outcomesTakeKeys(page)` waits for the outcome button `Not reachable` (key 3) to be enabled before each of the five outcome key presses in the spec.
  - In :92, after the other lead's save, the journey waits for that lead's `Outcome: Not reachable` in Recent activity, the visible sign that the reread has arrived and moved the focus, before it searches.
  - No retry, timeout or skip was added, and every step and assertion the journeys had is kept.
- The failed CI runs: the job logs and annotations were read through `gh api` (#310: run 46176740623, job 141077132397; #326: run 46357936714 attempt 1, job 141646824675). The reports and traces could not be fetched: their storage host is outside this VM's allowed sites.

**Files changed:**
- `packages/domain/tests/commands/duplicates.test.ts`: `pair()` names each pair by a count of the run's pairs, and the new `cardOf(first, second)` picks the customer card between the pair's own two customers, in `pair()` and in the three later reads of the pair's card.
- `apps/web/e2e/click-to-dial.spec.ts`: `outcomesTakeKeys()`, and the waits above.
- No e2e helper, product code or checks file changed.

**Tests:** none added. The duplicates file has 32 tests, as before, and the click-to-dial spec has 5.

**Checks:**
- Duplicates, on this database: 20 runs in a row, each `Tests 32 passed (32)`. The forced collision: 3 of 3 failed before the fix, and passed after it (above).
- Click-to-dial, a local production build (`pnpm build`, run on the host), `e2e:seed` before each project, `--workers 1 --retries 0 --repeat-each 5 --ignore-snapshots`, no added load: desktop-light `44 passed (3.8m)`, desktop-dark `44 passed (3.9m)`, phone `44 passed (3.7m)` (the counts include the setup project's sign-ins).
- `pnpm typecheck`: 12 of 12 tasks successful. `pnpm lint` (the whole repository): exit 0. `pnpm format:check`: "All matched files use Prettier code style!". `pnpm --filter web typecheck` and eslint on both edited files: clean.
- No list or search changed, so there is no `EXPLAIN (ANALYZE)`.
- Skills loaded: none (the brief names none).

**Assumptions:**
- The journeys ran on this slot's database after `e2e:seed`. It was migrated and seeded empty at the start, and the duplicates runs and the reproduction runs had used it since. A fresh database per project was not made, since a builder may not run `fresh-db.sh`.
- The repeats ran with one worker. With two, the repeats of the serial describe run beside each other as the same tele-caller and refuse each other's dial ("Your last call is still being placed."). My first baseline run hit that once. That is not the CI flake: CI runs each project once.
- The pictures were not compared (`--ignore-snapshots`). The wait in :140 comes after `call-bar-ended` is taken, so the picture's moment is unchanged.

**Product questions and follow-ups (nothing changed):**
- **The focus moves after a save, even while the caller types.** When the lead's reread after a save arrives, the heading takes the keyboard wherever the caller is. A caller who has pressed `/` and started typing a name on a slow connection would have the rest of the name go to the workspace keys. `C` places a call to the open lead, `D` shows its number, and `N` opens the next lead; the outcome digits are held back only while the save settles. The lead or the owner should decide whether a reread of the same lead may move the focus at all.
- **The fresh call bar reads `dialReadiness` again on every render until the first answer arrives.** The effect's dependencies include the `useQuery` object `ready`, which is new on every render, so each save sends four reads in place of one. That also keeps the save's outcome buttons disabled longer. Depending on `ready.load` (stable) would send one; it is a change to `call-bar.tsx`, for a slice of its own.
- In :140, the `Call saved.` check after the second save can match the first save's toast, which is still on screen, so it proves nothing about the second save. The count of two that follows does; the check was left as it was.

## Review

### 04-12-2026, cloud VM lane, reviewer (Opus 5.5 at high), Tier B, at `154789a9`

**Verdict:** no critical, high or medium finding. Both fixes remove their causes, with no retry, timeout or skip, and every assertion is kept. The low findings are follow-ups; none blocks the merge.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| L1 | low | `apps/web/e2e/click-to-dial.spec.ts:93-99` (`outcomesTakeKeys`); `apps/web/src/components/calling/calling-screen.tsx:303-341` | The workspace's key handler reads `save.pending` through a closure, and the closure is only replaced by the `useEffect` that runs after the commit. The button's `disabled` attribute changes at the commit itself. Between the commit that enables `Not reachable` and that passive effect, the old handler still holds `save.pending === true` and drops an outcome key. The window is a single task, much narrower than the one this slice closes. | Under heavy CPU load, the poll in `toBeEnabled` sees the button enabled, and Chromium's input task runs before React's passive-effect task. The `3` is dropped and the count reads 1 again. This was not reproduced; the builder's 20 runs under load passed. | Product side, with the builder's follow-ups: have the key handler read the current pending state, through `useEffectEvent` or a ref, so a key cannot meet a stale guard. Nothing in the journey has to change. | plausible |
| L2 | low | `apps/web/src/components/calling/call-bar.tsx:129-137` | `[entityId, readiness?.entityId, ready]`: `ready` is the object `useQuery()` returns, which is new on every render. Until the first answer arrives, each render starts another `dialReadiness` read. The builder reported this; it is confirmed here. Each read joins the save's transition and keeps the outcome buttons disabled longer, so it widens the window L1 and this slice's fix are about. | Every remount of the call bar (after each dialled call is saved) sends several readiness reads instead of one. | Depend on `ready.load`, which is stable from `useCallback`, in a product slice of its own. | confirmed (code read) |
| L3 | low | `apps/web/e2e/click-to-dial.spec.ts:233` | After the second save in the C test, `getByText(/^Call saved\. /).first()` can match the first save's toast, which is still on screen, so it proves nothing about the second save. The `toHaveCount(2)` two lines later does. The builder flagged this; it is older than this slice. | It never fails wrongly. A regression that dropped the second save's toast would pass this line, but would still fail the count. | Leave as is, or make it count the toasts, in a later journey change. | confirmed |

**On the brief's checks:** the duplicates command in the brief, `pnpm --filter @shakti/domain exec vitest run tests/commands/duplicates.test.ts`, runs nothing ("No test files found", exit 1), because the default config includes only `src/**`. The working command adds `--config vitest.security.config.ts`. The builder's counts (32 tests each run) show they used that command. Later briefs should carry it.

**Checked and sound:**
- **Duplicates, the cause.** `app.duplicate_facts()` (`0113_duplicates_rls.sql`) pairs customers by phone, or by an exact `app.match_text()` name together with an exact village. `match_text` only lower-cases and collapses spaces. Before the fix, two pairs of one run whose numbers ended in the same two digits had equal keys, so one lead creation recorded cross cards that share its `created_at`. After the fix, `Mohan <RUN> <n>` and `Pali <RUN> <n>` differ for every `n` of a run, since the prefix is fixed and the decimal suffixes differ. `cardOf()` chooses the card by kind and by both ordered account ids. It uses the same `.sort()` as the existing test at `duplicates.test.ts:217-222`, and lowercase uuid text sorts as Postgres orders uuids. A card it cannot find fails loudly: `pair()` throws, `?.state` gives `undefined` against `'open'`, and `toMatchObject` fails on `undefined`. The three replaced `[0]` reads are stricter now, not weaker.
- **Duplicates, the reproduction (rerun here on 54331, through `heavy.sh`, with probes reverted before this commit):**
  - `origin/main`'s test file with `pair()` drawing `testPhoneEnding('37')`: 3 of 3 runs failed, each `1 failed | 31 passed`, with `DomainError: the duplicate names another pair` in "moves everything to the kept customer, archives the other and undoes it all";
  - the branch's file with the same forced endings: 5 of 5 runs, 32 passed;
  - the branch's file, forced endings, and every pair named `Mohan <RUN>` / `Pali <RUN>` (the card choice alone): 3 of 3 runs, 32 passed;
  - the branch's file unchanged: 11 runs in a row, each 32 passed.
- **The command is right to refuse.** `merges.ts:151` refuses a card that does not name the two customers sent. The merge dialog sends the card's own two customers with its id (`merge-dialog.tsx:87-88, 117-119`), so no screen can reach the refusal with a card it offers.
- **Click-to-dial :92, the cause.** The only focus moves in `components/calling` are `open()`'s `workspaceRef.current?.focus()` (`calling-screen.tsx:238`) and the `/` key's. `open()` calls `setLead(loaded)` and `focus()` in one callback, and Recent activity renders from `lead.recentActivity`. So `Outcome: Not reachable` in the other lead's activity (a fresh lead from `addLead()`, named with a time suffix) appears only after the focus has moved. Waiting on it closes the window in which `search.press('Enter')` could lose its key to the heading. Hand dialling (`D`) leaves `linked` undefined, so the call bar is not remounted and nothing moves focus again.
- **Click-to-dial :140, the cause.** `Outcomes` disables each button on `!lead.canLog \|\| lead.consentWithdrawn \|\| pending` (`calling-parts.tsx`), the same guard `pick()` applies to a key (`calling-screen.tsx:305`). So "`Not reachable` enabled" is the visible form of "a key is taken", apart from L1. `useCommand` and `useQuery` each use `useTransition` (`use-command.ts:99, 142`), and the save starts `open()` and `refreshQueue()` from inside its own transition, which fits the builder's account of a pending state held across the reads.
- **Nothing weakened.** The spec's diff only adds lines: one helper, five `outcomesTakeKeys()` calls and one visible-state wait. No retry, `timeout`, `skip`, `waitForTimeout` or `setTimeout` was added. The duplicates diff replaces `[0]` reads with an exact choice. The test count is 32 and the spec still has 5 tests. Only the two owned test files and the run file changed; no product code, e2e helper or checks file.
- **Other checks run here:** eslint on both files is clean; `prettier --check` on both and on the run file is clean; `pnpm --filter @shakti/domain typecheck` and `pnpm --filter web typecheck` (whose include covers `e2e/**`) both exit 0.
- **Not applicable:** schema, policies, definers, commands, queries, permissions, events, copy, screenshots, `EXPLAIN`, the JS budget and the documents. Nothing in them changed.

**Not checked:**
- **The journeys were not run.** Sign-in is not reachable in this session. All five click-to-dial tests (:107, the brief's :92, T3 re-check 12; the profile refusal; :163, the brief's :140, C with the recording; the clock running fast; and outside calling hours) were read, not run, as were the builder's load reproductions (`E2E_CPU_THROTTLE=4` and the delayed server actions, which were not committed). For the lead on the PC: `pnpm --filter web e2e -- click-to-dial --repeat-each 5`, one project at a time on a fresh database. The pictures are unchanged: `call-bar-ended` is taken before the first new wait.
- **The CI runs of #310 and #326** were not opened, because this lane has no network beyond the push. The builder's statement that #310 failed in the second `switchTo` (back to the dialled lead, after a save) is taken from the report. The first `switchTo` comes before any save, and nothing on the screen moves focus before it.
- `pnpm build`, the whole-repository `pnpm lint` and `pnpm test:security` were not rerun. Only test files changed, and the one domain file was run here.

## Integration

### 04-12-2026, the lead (cloud VM, worktree `/home/user/shakti-wt/test-flakes`; `integrate.sh` on 54340)
- **Merge:** `main` `9b5416f72` (HP1, J11, AG2, RP1b and F5) by `dd6d559f7`, with no conflict. No migration, no copy, no screen and no checks file changed, so nothing was renumbered and no redefinition applies.
- **`integrate.sh`, in parts through the lock:**
  - `install lint format copylint generated typecheck`: every step rc=0, `=== INTEGRATION PARTIAL`.
  - `unit`: rc=0, `=== INTEGRATION PARTIAL`.
  - `security dbverify`: rc=0, `=== INTEGRATION PARTIAL`: db 99 files, domain 162 files (the duplicates file among them), web 60 files, every file passed; `db:verify` clean. The first run of this part stopped before any test because the worktree had no `.env`; it ran again with the main checkout's `.env` on port 54340.
  - `audit build jsbudget gitleaks`: every step rc=0, `=== INTEGRATION PARTIAL`: every page within its budget (121 pages); no leaks.
- **Journeys and baselines:** no screen changed, so no picture is made. The click-to-dial journeys run in CI on the pull request; the builder ran them five times each on all three projects (Report).
- **Follow-ups from the review:** L1 and L3 (the journey), L2 (`call-bar.tsx`'s `ready` dependency) and the brief's vitest command, which needs `--config vitest.security.config.ts`.
