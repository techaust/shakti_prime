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
