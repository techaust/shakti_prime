# A call is saved on the lead it was made to

| | |
|---|---|
| Branch | `fix/fu-calling-lead` on GitHub, from `main` once fu-sales-assistants and fu-messaging-controls are on it |
| Tier | B: the call log, the import worker and its undo |
| Usage | drafted by seat 4 (lane 609), confirmed by the lead; both Opus 5.6 at high, 23-12-2026; built by seat 8 (lane 650), Opus 5.6 at high |
| State | built (points 1 and 2); points 3 to 10 are `fix/fu-calls-lists`' |
| Next step | the review |

## Brief
**Paths:** `components/`, `screens/` and `workers/` are under `apps/web/src/`; `commands/`, `queries/`, `imports/`, `ai/` are under `packages/domain/src/`; `schema/` is `packages/db/src/schema/`.

**Only points 1 and 2 are this slice,** with their tests, files and review lines; every other point is `fix/fu-calls-lists`'. It waits for fu-sales-assistants and fu-messaging-controls alone.

**Calling** (lines of `fix/fu-sales-assistants` at `24857d1c8`). `proposal-questions.txt` gives points 1 and 2 to `vs-leads`. That brief does not hold them, and an outcome saved on the wrong customer cannot be taken back, so they are here (the lead confirms it).
1. **Calling saves nothing on the lead being left.** `components/calling/calling-screen.tsx` has the fault mended on Converting: `open()` (`:228`) takes any answer that comes, and the keys (`:320`), Dial (`:252`) and the outcomes (`:303`) stay live for the old lead while the next one loads. A key pressed in that time saves the outcome on the customer just left.
   - Use Converting's `useCallLogging(lead, leaving, onSaved)` (`components/converting/use-call-logging.ts`) instead of a second copy. Only the last lead asked for opens; a load that fails gives the keys back.
   - The call bar is built afresh after each save (`key={saves}`, `:428`), which drops the calls of other leads. Pass it `saved` and `leaving`, as Converting does.
2. **The assistant's A and R wait too.** `screens/copilot/copilot-panel.tsx:249` approves or rejects the first suggestion of the open lead while another loads, on Calling and on Converting. While a lead is on its way neither key does anything and the buttons are off.

**Imports** (lines of `fix/fu-imports-truth` at `521cb3156`)

3. **An items file can be sent again after its undo.** The undo takes the new items out of sale, and the next check refuses each code: "This item is no longer sold … Use a new item code" (`imports/items.ts:234`). Do as vendors do (`archivedByRollback`, `imports/vendors.ts`): an item that an import's undo took out of sale is brought back; one a person took out is still refused. No command brings an item back today, so a new one is needed, for the import's use only (the lead confirms it).
4. **A record kept because it is in use is not counted as taken back.** After an undo every added row reads "Added, then taken back" (bucket `undone`, `queries/imports/import-queries.ts:89` to `:135`), also a lead with a quote or an item in a kit, which stayed. The undo marks each row it kept, for every kind of list; the count and the row say "Kept, because it is in use". It needs a column, so a migration.
5. **A name in Hindi script is compared too.** `matchKey()` (`imports/leads.ts:177`) and the stored `name_key` and `village_key` (`schema/contacts.ts:32`, `schema/accounts.ts:152`) keep only a to z and 0 to 9, so a Devanagari name leaves nothing and gives no warning of a twin. Keep the letters, vowel signs and digits of any script, the same in the code and in the database, in one Unicode form. A test compares both sides on one list of names. The columns are generated, so the migration writes the tables again: give the time at volume. fu-imports-truth's vendors use `matchKey()` as well.
6. **The warning of a twin is as fresh as the adding.** Two people check a file with the same new name; the first adds, and the second adds the twin with no word. When adding starts, look the names up again; if new ones are found, go back to the check with them shown (the lead confirms it).
7. **An index on `serials.vendor_id`** (`schema/stock.ts:145` has none): the undo of a vendors file asks it for each vendor. Only if its plan at volume needs it.

**Small ones of the office**

8. **An answered chat leaves the list past the fiftieth.** The list is read again at most 50 deep (`screens/messaging/waiting.ts:14`), and `refreshed()` (`:41`) keeps every older row on screen, so an answered chat further down stays until the page is loaded again. Take the open chat's row off when its thread is answered here, and read the rest in pages.
9. **The item picker says one thing.** `components/catalogue/item-picker.tsx:82` and `:85` show an error and "none found" from the search before it together. An error hides the old result. `vs-sales` leaves this file as it is.
10. **A build packs no `.env`.** 206 of 214 trace files of a build list the repository's `.env`, because `packages/db/src/env.ts` names its path. Leave it out through `outputFileTracingExcludes` in `apps/web/next.config.ts`, with a check that reads the trace files of a build made with one present. A hosted build has none today, so nothing is packed now.

**Early check:** points 3 to 7 with their migrations and tests. Then `report: fu-calling-lead early check`, and stop.

### Tests, each seen to fail on the old code first
- Calling: two loads answered in the wrong order, a key pressed during a slow load, an outcome waiting for its detail, a load that fails, a call on lead A kept while B's log is saved. The same for A and R on both screens.
- Imports: an items file undone and sent again, whole and with one item a person took out of sale; the counts of every kind with records in use; names in both scripts, with accents and joined letters; two people adding the same new name.
- 60 waiting chats with the fifty-fifth answered; an item search that fails after one that found nothing.
- Journeys `calling`, `converting`, `copilot`, `imports`, `messages`. The time of the migration and `EXPLAIN (ANALYZE)` of the look-ups by name at volume.

### Files owned
`components/calling/calling-screen.tsx`, `components/converting/use-call-logging.ts` (it may move), `converting-screen.tsx` and `lead-workspace.tsx` for the keys only, `screens/copilot/copilot-panel.tsx`; `packages/domain/src/imports/`, `commands/imports/`, `queries/imports/`, `commands/catalogue/items.ts`; the imports' contracts and screens for points 3 to 6; `schema/contacts.ts`, `accounts.ts`, `stock.ts` and `import-*` for these columns; `screens/messaging/waiting.ts`, `messages-screen.tsx`; `item-picker.tsx`; `next.config.ts` for point 10; their tests, help pages and document lines.

### Do not touch
`call-bar.tsx` beyond its two props; which company a list is read for (fu-customers-across); hours, consent and do-not-disturb (fu-messaging-controls); the look of Calling, Messages and Imports (`vs-leads`, `vs-stock`); price and vendor rates; joining customers (fu-joined-customers); a prompt or an agent's settings.

### Review checklist
- No key, press or late answer writes on a lead that is not the one shown.
- An import never brings back what a person took out of sale.
- The three numbers after an undo (taken back, kept, changed) add up to the rows added, for every kind.
- The key in the code and in the database is the same for every name tried, and names in Roman letters compare as before.
- Point 10 leaves the fonts, the guides and Chromium in the build.


## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: <slug> <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: <slug> blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.
## Report

### 23-12-2026, seat 8 (lane 650), done
Built in a worktree of the seat's cloud VM, on Postgres 54331 and the app on 3031. Points 1 and 2 only. Both faults were still in the code; neither had been fixed elsewhere.

**Merged first, each by a merge commit**
| Branch | Commit taken | Merge commit | Its migrations |
|---|---|---|---|
| `fix/fu-sales-assistants` | `60a8261ed` | `8fce22878` | moved on, now 0425 and 0426 |
| `fix/fu-messaging-controls` | `af8d97af1` | `0018b5b0e` | now 0422 to 0424 |
| `fix/fu-ci-journeys` (the queue, with `main` at `fcae5097c`) | `37654db71` | `a4383ef61` | 0417 to 0421, as they were |

- **Generated or list files:** the journal, the snapshots, the data dictionary and the ERD were made again. The two table rows both sides changed in `05-database.md` and `06-api.md` take each side's own row. The three values the messaging controls added went into the queue's `contract-values-by-area/`.
- **One conflict in code, for the review to read:** the assistants' slice moved Converting's call bar out of the calls tab, and the messaging controls' slice joined the bar to the call plan inside that tab (`LeadCall`). The bar stays above the tabs, and takes from the plan in the tab whether every rule is met (`usePlanAllowed()`, `call-plan.tsx`). So on another tab, before the plan of that lead was read, a company turned off says only that it is off, without "dial by hand".
- `pnpm db:generate` reports no change, and no function, check or trigger is defined by two of the moved migrations.
- During the lane `fix/fu-sales-assistants` moved to `59d2d5fbe` and `fix/fu-ci-journeys` to `40371372c`. They are not taken in; the first changes none of this slice's files. The prep renumbers again.

**Point 1**
- `components/calling/use-open-lead.ts` (new): the lead open and the one on its way. Only the last lead asked for opens, a load that fails gives the keys back, and reading a lead again never brings it back over another. It is Converting's own code moved out, and both screens use it.
- `components/calling/use-call-logging.ts`: moved from `converting/`, unchanged but for its imports and comments. `calling-screen.tsx` uses it in place of its own copy, so the outcomes, Dial and Call wait while another lead is on its way, and a number or an outcome waiting for its detail belongs to its own lead.
- The call bar on Calling is no longer built afresh after a save: it takes `saved` and `leaving`, now required on both screens.
- After a save the lead was opened again, which took the caller back from a lead opened meanwhile. It is now only read again.

**Point 2**
- `CopilotPanel` takes `leaving`, on both screens: A and R do nothing and every button of the panel is off, Dismiss and Ask for a brief too.

**Tests, each run on the old screens first** (the merged base's `apps/web/src`, built, desktop light)
| Test | What failed on the old screens |
|---|---|
| `calling.spec.ts` "saves nothing on the lead being left while another is on its way" | `expect(outcome).toBeDisabled()`: enabled. With the checks made soft, to see the later ones: the outcome of the lead being left was sent (`toEqual([])`); the save's answer brought the second lead back over the third; the first of two leads asked for opened; the outcome stayed live before a load that fails |
| `click-to-dial.spec.ts` "keeps each lead's own dialled call, and rings nobody on the lead being left" | `expect(ended).toBeVisible()` on the first lead after the second's dialled call was saved: gone. The run stopped there, so its last part (C while a lead is on its way) was not seen to fail |
| `copilot.spec.ts` "shows the brief and the call summary, marks the outcome, and A and R decide" (a step added) | the five buttons were enabled; the suggestion was approved on the lead being left (three buttons left of five) |
| `copilot.spec.ts` "decides nothing on the lead being left while another is on its way" (Converting) | three buttons enabled; two decisions sent for one |
| `copilot-panel.test.tsx` "turns every button off while another lead is on its way" | none of the four was disabled |

- Slow and failed answers are held by the test (`e2e/support/held-sends.ts`, taken out of `converting.spec.ts` and shared); there is no fixed sleep.
- The Converting case gives the panel its suggestion in the browser: a seeded one would show in other journeys' pictures.
- `copilot-panel.test.tsx` also holds that every button is offered while the lead stays open (2 tests in all).

**Checks**
- `pnpm typecheck`: 12 of 12. `pnpm lint` (whole repository) and `pnpm format:check`: clean. `pnpm copy-lint`: clean.
- `pnpm test`: 12 of 12 packages; web 1,969 passed and 1 skipped, domain 4,288 passed.
- `pnpm build`, then `js-budget`: every page within its budget (137 pages).
- Journeys `calling`, `copilot`, `click-to-dial` and `converting`, on desktop light, desktop dark and phone, no retries: 85 passed, the sign-ins among them.
- `channels`, `help` and `uat` on desktop light, two workers: 34 passed, 1 failed. `channels.spec.ts:124` and `:48`, both of fu-messaging-controls, change RCREF's one sales number at the same time. With one worker `channels` passes whole (23 with the sign-ins). CI runs two workers, so that file needs its tests in order (`mode: 'default'`); it is not this slice's to change.
- `check-doc-links.py`: no broken link; it names run files no document links to, this one no longer.

**Not run**
- The security suite: no schema, command, query or suite is touched. The merged migrations ran from empty on the slot's database.
- Screenshots: every journey ran with `--ignore-snapshots`, since only the Linux image's pictures count. No layout, wording or seed row changed, so no baseline should; the prep's run is the check.

**Assumptions**
- After a save the lead's name still takes the keyboard, as before, unless the caller is typing in a field.
- A number shown on a lead is still there when the caller comes back to it, as on Converting; before, Calling asked for it again.
- The detail dialog on Calling has a `loading` of its own, as on Converting: without one the whole page gives way to its loading screen while the dialog's code comes. No test holds it.
- Left as it was: a refusal of Show number, or of an approval, stays on the page when another lead opens, until the next one.

## Review checklist
- No key, press or late answer writes on a lead that is not the one shown.
- An import never brings back what a person took out of sale.
- The three numbers after an undo (taken back, kept, changed) add up to the rows added, for every kind.
- The key in the code and in the database is the same for every name tried, and names in Roman letters compare as before.
- Point 10 leaves the fonts, the guides and Chromium in the build.


## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: <slug> <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: <slug> blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.
## Report

## Review
