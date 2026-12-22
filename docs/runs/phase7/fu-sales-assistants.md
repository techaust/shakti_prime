# A quote's sent time, the filter's look-alikes and the review sheet (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-sales-assistants` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): a report's figures and an assistant's safety filter |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
Three small gaps. Read the S3, RP1a, AG3 and G6 run files first. The items come from [STATUS's open follow-ups](../../10-status.md#open-follow-ups). **Needs:** nothing unmerged.

1. **Quotes record when they were sent.** Add `sent_at` to `quotes`, set once by `send-quote.ts` and by every other way a quote becomes sent, with the column grants of `0110`. The quote-to-order report uses it. Quotes sent before the change stay empty, and the report says how many it left out; it never guesses a date from another column.
2. **The Chief of Staff's filter sees through look-alike letters.** `packages/domain/src/ai/chief/filter.ts` strips accents only. Map the Cyrillic and Greek letters that look like Latin ones in `plainWordsOf`, and drop zero-width characters, with cases in `filter.test.ts`. The filter's words and thresholds do not change.
3. **The review sheet names the subsidy steps as the subsidy screen does:** `apps/web/src/components/agents/shadow-review-sheet.tsx` falls back to the key for PM Surya Ghar's steps; use the names already in `en.json`.
4. **A call that ended stays with its lead in Converting.** `lead-workspace.tsx` keys the calls panel by lead and tab, so the call bar is rebuilt on each switch. Lift the call bar out, as `calling-screen.tsx` does, so a live or just-ended call is neither lost nor shown on another customer.

**Early check:** point 1 with its migration and tests, and point 2.

**Files owned:** the files named above, their tests and the slice's migration.

**Do not touch:** `packages/domain/src/ai/**/prompt.ts` and every eval path; quote states; the calling screen.

**Review checklist:** every path that sends a quote sets `sent_at`, and re-sending never moves it; the filter still passes ordinary Hindi names in Roman script; the call bar never writes a call to the wrong lead.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-sales-assistants <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-sales-assistants blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
