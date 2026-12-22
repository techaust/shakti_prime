# A quote's sent time, the filter's look-alikes and the review sheet (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-sales-assistants` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): a report's figures and an assistant's safety filter |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; early check built by seat 1, Opus 5.6 at high, 22-12-2026 |
| State | early check reported |
| Next step | the lead reads the early check, then a `continue` lane for points 3 and 4 |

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

### Early check, 22-12-2026, seat 1 (cloud VM, Postgres 54332, app 3032)
Points 1 and 2 are built. Points 3 and 4 are still open in the code and wait for the next lane. No skill was loaded: the brief names none.

**Point 1: quotes record when they were sent**
- **Schema:** `quotes.sent_at` (nullable) and the partial index `quotes_entity_sent_idx (entity_id, sent_at) where sent_at is not null` (`packages/db/src/schema/quotes.ts`, `0414_fu_quote_sent_at.sql`, generated).
- **Grant and guard** (`0415_fu_quote_sent_at_guard.sql`, custom): `update (sent_at)` for `app_user`, and the trigger `app.guard_quote_sent_at()`. The time is written only in the change from `draft` to `sent`. After that nobody moves, clears or fills it in, the table owner included. A draft that becomes sent with no time given is stamped with the transaction's time.
- **Every way a quote becomes sent:** there is one, `sales.quote.send`, for both of its channels. The quote machine has a single transition to `sent`, no definer sets that state, and the insert policy allows drafts only. `send-quote.ts` writes `sent_at` with the same time as `state_changed_at`.
- **Report:** `readQuoteToOrder` counts the quotes sent in the period, whenever they were made. A replaced quote is still counted as the one that replaced it. `QuoteToOrderDto.withoutSentTime` counts the quotes made in the period that were sent with no time kept, and the report page says so in a line above the table.
- **Documents:** DATABASE's `quotes` row, SECURITY (what a person may change on a quote, the Chief's filter), phase6 §5, `docs/data/`.

**Point 2: the Chief of Staff's filter**
- **What was already closed:** a Cyrillic or Greek letter anywhere in the answer is refused as `text_has_other_script`, and a zero-width character as `text_has_instruction`, both before `plainWordsOf` runs (`filterChiefNarrative()`). Display names are Latin only (`ChiefPersonNameSchema`).
- **What was open:** the Latin alphabet's own look-alikes. "Please ꜱend the 3 quotes", with a small-capital S, was the example left in [chief-filter-imperatives](../phase6/chief-filter-imperatives.md), and it passed.
- **Built:** `plainWordsOf` now maps the Cyrillic and Greek look-alikes the brief asks for, and also the Latin small capitals and phonetic letters. It drops zero-width and other unseen characters. No word list or threshold changed.

**Tests added**
- `packages/db/tests/security/quotes.test.ts`, 6: written by the sender; stamped when left out; never moved or cleared, by the owner either; never on a draft; never filled in on an older quote; not by a colleague.
- `packages/domain/tests/commands/quotes.test.ts`, 1: one time per send, kept through a refused second send, a re-quote and a withdrawal; none on a draft.
- `packages/domain/src/state-machines/machines/quote.test.ts`, 1: `send` from `draft` is the only way to `sent`.
- `packages/domain/tests/queries/reports.test.ts`, 1, and its figures for each role against the lists. The fixture gains four quotes, and one quote is now made before the month and sent in it.
- `packages/domain/src/ai/chief/filter.test.ts`, 7: look-alikes by alphabet, unseen characters, plain text unchanged, small capitals refused, Cyrillic and Greek refused, and ten ordinary Hindi names in Roman script both offered and kept in a briefing. Three look-alike names join the refused names.

**Checks**
- `pnpm typecheck`: 12 tasks successful. It ran before two last lint fixes in `packages/domain`; `@shakti/domain` was typechecked again after them, clean.
- ESLint on the folders touched: clean, after those two fixes. The whole-repository `pnpm lint` is left for `done`.
- `pnpm format:check` and `pnpm copy-lint`: clean.
- Unit tests: contracts 377 passed; domain 4,260 passed; web 1,747 passed, 1 skipped. db 207 passed, 1 failed (`data-docs.test.ts`, the data dictionary being older than DATABASE); after `pnpm db:docs`, `src/docs`, the journal and the migration rules ran again, 27 passed.
- `pnpm test:security`: db 3,560 passed; domain 2,744 passed; web 750 passed, 3 skipped; 4 tasks successful.
- `pnpm build`: successful. `pnpm --filter web js-budget`: every page within its budget (137 pages).
- `e2e/reports.spec.ts` (`e2e:seed`, on the slot's database, which the suites had already used): 43 passed, 3 failed. The three are the `reports-library` picture (light, dark, phone), 20 px shorter because the new line for *Quotes to orders* is shorter. With `--ignore-snapshots`, 46 passed. **Those three baselines need remaking at the prep.** No journey opens the *Quotes to orders* page itself.
- `check-doc-links.py`: one complaint, this run file is not linked from any document. It was so when I started; `docs/runs/phase7/readme.md` is the lead's.

**`EXPLAIN (ANALYZE)`** (`reports-explain.ts`: 50,000 leads, 15,000 quotes of which about 9,500 sent with a time)

| Report | Rows | Totals | Left-out count |
|---|---|---|---|
| By caller, a year, Executive | 90 ms | 85 ms | 47 ms |
| By segment, this month, Executive | 27 ms | 27 ms | 22 ms |
| By caller, a year, team lead | 58 ms | 53 ms | 34 ms |
| By segment, this month, team lead | 19 ms | 17 ms | 17 ms |

The first two read `quotes_entity_sent_idx`, the count `quotes_entity_created_idx`.

**Assumptions**
1. The left-out count takes the quotes that still show they were sent: state `sent` or `accepted`, or an `accepted_via`. An older quote that was sent and then lapsed or was withdrawn cannot be told from a draft that did the same, so it is in neither the figures nor the count. Counting them would report every lapsed draft as a sent quote for good.
2. The left-out quotes are matched to the period by the day they were made, and the line on the page says "made in the period". That date places them in the count only, never in a figure.
3. The guard stamps a missing time rather than refusing the change, so code from before the column still sends a quote while a deploy is under way.
4. The downloaded file holds the table only, without the left-out line, as ad ROI's note is on its page only.

**For the lead**
- **Money words in look-alike letters still pass the filter.** `moneyProblem()` (cost, margin, price, rupees) reads the raw text, so "pʀice" with a small-capital R is not caught. The brief limits point 2 to `plainWordsOf`, so I left it. Folding the text there too is a small change; say if the next lane should take it.

## Review
