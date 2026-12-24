# The last gaps of what a customer is told on WhatsApp (fu-told-whatsapp)

| | |
|---|---|
| Branch | `fix/fu-told-whatsapp` on GitHub, from `fix/fu-visit-cancelled` (pull request 488) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): messages to customers |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from the last look at `fix/fu-visit-cancelled` |
| State | building: the server side is written with its tests |
| Next step | the full checks, then `done` |

## Brief
N1 to N5 stand with their cases in the last section of [fu-visit-cancelled](fu-visit-cancelled.md); each is low by itself, together they are the customers nobody tells.

1. **N1:** a visit booked again for its own time and cancelled again is told again, or the office is asked to call: silence only when the customer's last word is still true.
2. **N2:** a customer whose messages went to two chats is told in each chat that was told of that visit, once each.
3. **N3, for every message to a customer:** when the company's number is put out of use while a message waits, the message is refused and told like any other refusal; none hangs as *queued* for ever. Those that hang already are found once and refused.
4. **N4:** the last step before sending asks `app.visits_told()` again, and refuses a day that is no longer the last one told.
5. **N5:** the question knows of another visit at the same time and says that nothing is sent, and why.
6. **Payment reminders and requests for papers** choose a chat of their own and can pick one on a number out of use: they use the one shared choice (`app.whatsapp_customer_chat()`), and say "no chat" where there is none.

Consent, STOP and the 24 hours stay exactly as they are.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-told-whatsapp <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-told-whatsapp blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, seat 2: early check
A marker, as the lane asks; the build goes on to `done`. The migrations, contracts, commands, workers and the hourly sweep are written with their tests, and the tests of each file pass when the file is run by itself. The full suite, the build and the journeys have not run yet.

**Which tests were seen to fail first:** not all of them.
- Seen to fail against the code before the build: 17 cases of `apps/web/tests/visit-cancelled.test.ts`.
- Seen to fail with the new part taken out or the old function put back, after the build: 11 of the 26 cases of `whatsapp-out-of-use.test.ts` (the number's check taken out of `decideSend`), and three of the four point 6 cases (the old choice of chat put back). The fourth, a consent given from tomorrow, passes both ways, as a rule kept should.
- One race case failed on the build itself and led to the migration that holds the number before reading its state.
- The other new cases were written after the code and have only been seen to pass.

## Review
