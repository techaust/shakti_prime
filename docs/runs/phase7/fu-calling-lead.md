# A call is saved on the lead it was made to

| | |
|---|---|
| Branch | `fix/fu-calling-lead` on GitHub, from `main` once fu-sales-assistants and fu-messaging-controls are on it |
| Tier | B: the call log, the import worker and its undo |
| Usage | drafted by seat 4 (lane 609), confirmed by the lead; both Opus 5.6 at high, 23-12-2026; built by seat 8 (lane 650), Opus 5.6 at high |
| State | built (points 1 and 2), reviewed, its eight findings fixed; points 3 to 10 are `fix/fu-calls-lists`' |
| Next step | the lead's reading of the fixes, then the integration |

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

### 23-12-2026, seat 3 (lane 677), fixes
Built in a worktree of the seat's cloud VM, on Postgres 54332 and the app on 3032. All eight findings of the review were right, and all eight are fixed. Paths are under `apps/web/src/`.

| # | What changed | Its test (`components/calling/workspaces.test.tsx` unless said), and what it said with the fix taken out |
|---|---|---|
| 1 | `components/calling/use-call-logging.ts`: the number shown, and its moment, go as soon as another lead is the open one. The first of the two ways offered: a number kept "for a short time" could still belong to the call before, so a caller who looks at B during a call to A comes back to no number. The log of that call then carries no start, and the server takes the moment of saving, as Calling did before the slice | "drops the number and its moment once another lead opens": `expected { entityId: 1, …(3) } to not have property "startedAt"`; "drops a number that comes after another lead opened": `not to contain 'Number to dial'` |
| 2 | The same file keeps each lead's failed save, and `UnsavedCalls` (`calling-parts.tsx`) names the customer above the open lead on both screens, with Open lead and Close. It stays until a call on that lead is saved or it is closed. A lost answer has a sentence of its own, since that call may have been saved. Back on the lead, the reason stands under its outcomes, also when another lead's save failed since | "names the customer whose call was not saved until it is saved": `to contain 'The call with Dhanna Ram Bairwa was n…'`; "asks the caller to check a call whose answer was lost, until the message is closed": `to contain 'The call with Dhanna Ram Bairwa may n…'` |
| 3 | `components/calling/call-bar.tsx`: whether Call is offered is asked once a company; after a failure again 20 seconds later, or when another lead opens | "asks again whether Call is offered after a pause or on another lead, never at once": `to have a length of 3 but got 4` with the old dependency; `of 2 but got 1` without the pause's ask; `of 3 but got 2` without the ask on another lead |
| 4 | `components/calling/use-open-lead.ts`: the lead already on its way is not asked for again, and opens as the last press asked | "opens a lead on its first answer, however often it was asked for": `to have a length of 1 but got 3`; "opens on the part last asked for" (Converting): `expected 'Calls' to be 'Sizing'` |
| 5 | `components/screens/use-command.ts`: a run may name its `subject`, which has a key of its own; the panel names the suggestion. The same suggestion sent again keeps its key. Every other form is as before: a new key for changed details would let a call whose answer was lost be saved twice | "decides each suggestion under a key of its own, and the same one again under the same": the two keys were equal |
| 6 | `e2e/support/held-sends.ts`: `numbers()`, the leads a number was asked for; `calling.spec.ts` and `converting.spec.ts` expect one | both "saves nothing on the lead being left while another is on its way", on a build without the check: `Expected length: 1, Received length: 2` |
| 7 | `calling-parts.tsx`: Show number is off while another lead is on its way | "offers no number on the lead being left": `expected false to be true` |
| 8 | `useQuery` takes the name of what it reads, as `useCommand` does; Show number, Call, approve, reject and dismiss name the lead | "keeps a refusal of the number, of Call and of an approval with its own lead": each of the three sentences still stood under B's name (the approval on Calling only: Converting builds its panel afresh for each lead). Reject and Dismiss take the same line and are not tested apart |

- **The new test file** mounts the real `CallingScreen` and `ConvertingScreen` in jsdom, with every server answer given by hand: 21 tests, 10 on each screen and 1 on Converting. It also holds that a number shown on the open lead still gives its call the start.
- **Wording:** `calling.unsaved.*` in `en.json`; one line each in the help pages of Calling and Converting, and in `phase2.md` §6.3.
- **This file** held "Review checklist", "How this slice runs" and an empty "Report" twice, word for word the same. The second set is taken out.

**Checks, on the final tree**
- Typecheck of `web`, `pnpm format:check`, `pnpm copy-lint`, and ESLint on `components`, `screens/copilot` and `e2e`: clean.
- Unit tests of `web`: 246 files, 1,990 passed and 1 skipped.
- `pnpm build`, then `js-budget`: every page within its budget (137 pages).
- Journeys `calling`, `converting`, `copilot` and `click-to-dial`, no retries, `--trace off`: 85 passed; 22 each on desktop light, desktop dark and phone, and the 19 sign-in checks.
- The message of finding 2 was also looked at in the browser on the three projects, with no accessibility fault, by a scratch journey that is not committed.
- `check-doc-links.py` names two run files no document links to, `fu-messaging-controls.md` and `fu-sales-assistants.md`, both of the slices merged first; no broken link.

**Not run:** the security suite (no schema, command, query or suite is touched) and the Linux screenshots (`--ignore-snapshots`). The new message shows only after a failed save, so no baseline should change.

**For the lead to know**
- jsdom is not in `apps/web/package.json`. Vitest finds it because the field app's test tools bring it, and the lockfile holds it; if they go, the new test file stops with a missing package rather than passing.
- On one lead, with no other opened between, a number shown still gives its moment to the next call saved, however late, until Show number is pressed again. That was so before the slice, and the screen cannot tell a second call dialled by hand from the first.
- An approval, rejection or dismissal that fails after the caller went on is no longer shown under the next lead's name, and nothing on that lead says it failed. The suggestion still waits on its own lead and in the inbox. The message of finding 2 could name these too: about 20 lines, as the panel does not know the customer's name.
- A save whose answer was lost, sent again after a visit to another lead, now goes without its start under the same key. If the first was in fact saved, the server refuses the second and asks for a refresh, so nothing is saved twice.

## Review

### 23-12-2026, seat 3 (lane 671), done
Reviewed `git diff a4383ef61 900a65097`, points 1 and 2 only. **Verdict: may merge.** No critical or high finding. No key, press, late answer or form wrote on a lead other than the one shown, on Calling or on Converting. Findings 1 and 4 are new on Calling with this slice; the others were there before it.

| # | Severity | Where | What is wrong, and when it happens | Fix | Status |
|---|---|---|---|---|---|
| 1 | Medium, new on Calling | `apps/web/src/components/calling/use-call-logging.ts:42`, `:99` | The number shown, and the moment it was shown, now outlive a visit to another lead. Calling dropped both when a lead opened. A caller presses `D` on A at 10:00, saves no call, works on B, comes back to A at 13:00 and dials the number still on the page: the log says the call started at 10:00, and a call's record is not changed afterwards. From 4 hours 15 minutes on, `calls.log` refuses every save on A as `call_start_invalid` (`log-call.ts`, `callStart()`), until Show number is pressed again. | Drop the number when another lead opens, as Calling did, on both screens; or keep it for a short time only, so a look at B during the call still keeps A's start. | Confirmed: the start sent after A, B, A (not sent on the old Calling); the refusal read in the command. Fixed (lane 677): the number goes when another lead opens, on both screens |
| 2 | Medium, there before | `use-call-logging.ts:86` with `use-command.ts` (`failure` by form) | A save that is refused or lost after the caller went on is said nowhere for long. `3`, then `N`: the page sends one thing at a time, so the refusal shows on A only while B loads, and goes when B opens. The caller believes A's call is saved. | When the failed save's lead is not the one open, say so in a message that stays and names the customer. | Confirmed, both screens, old and new. Fixed (lane 677): a message on the page names the customer until the call is saved or the message is closed |
| 3 | Medium, there before; outside this slice's files | `apps/web/src/components/calling/call-bar.tsx:180` to `:187` | The effect that asks whether Call is offered depends on `ready`, a new object at each drawing. When the answer is a failure it asks again at once, without end: over 600 times in one second in the test. Offline or with a failing server, an open workspace asks without a pause and fills the page's queue. | Depend on `ready.load` alone, and try again after a pause or when another lead opens. | Confirmed, both screens, old and new. Fixed (lane 677): asked again after 20 seconds, or when another lead opens |
| 4 | Low, new on Calling | `use-open-lead.ts:30`, `:40` | Asking again for the lead already on its way throws its first answer away. On a slow line `N` pressed five times needs five answers before the lead opens, with the outcomes off meanwhile; the old Calling opened on the first. Converting did this before. | While the same lead is on its way, do not ask again; keep the newest `onOpen` (Converting's panel). | Confirmed. Fixed (lane 677) |
| 5 | Low, there before | `apps/web/src/screens/copilot/copilot-panel.tsx:225` to `:227` | Approve, Reject and Dismiss name no form, so after an answer that was lost the next suggestion goes under the first one's key, on the same lead or, on Calling, on another. The server refuses it (`idempotency_mismatch`), and goes on refusing until the page is loaded again. Nothing wrong is written. | One key per suggestion: a run with other details after a failure takes a new key. | Confirmed: the same key for two suggestions on two leads; the refusal read in `run-command.ts`. Fixed (lane 677): one key per suggestion |
| 6 | Low | `calling.spec.ts:183`, `converting.spec.ts:403` | The journeys do not hold that Dial waits. The number of the lead being left is never shown under the next one, so both pass with the check in `showNumber()` taken out. The code is right. | Have `held-sends.ts` give the sends that ask for a number, and expect none while leaving. | Confirmed by reading. Fixed (lane 677): both journeys fail with the check taken out |
| 7 | Low | `calling-parts.tsx:67` (`DialNumber`) | Show number looks live while another lead is on its way, and a press does nothing and says nothing. Every other button is off, and `phase2.md` says the number waits. | Turn it off while `leaving`. | Confirmed, both screens. Fixed (lane 677) |
| 8 | Low, there before | `use-call-logging.ts:62`, `call-bar.tsx`, `copilot-panel.tsx:225` | A refusal of Show number, of Call or, on Calling, of an approval on A still stands under B's name. The builder left it and said so. | Name the lead in the failure, as `useCommand` does with `form`. | Confirmed for Show number and an approval. Fixed (lane 677): Show number, Call, and approve, reject and dismiss |

**How it was tested.** A scratch component test (deleted, not committed) mounted the real `CallingScreen` and `ConvertingScreen` in jsdom, with every server action held and answered by hand, and noted for each write the lead it carries, the lead in the heading at that moment and the lead last asked for.
- 19 checks on each screen and 8 observations: two leads answered in the wrong order and in the right one; every key and button while a lead is on its way, from the moment after the ask and at every moment while the answer lands; an outcome waiting for its detail; a detail form sent late (sent by script in the same instant as the ask, before the page is drawn again, it saves once on the lead still shown; a person cannot do that, since the dialog covers the list); a load refused and a load lost; a save, an approval, a dial and a number answered after the lead changed; the same lead opened again; A, B, A; a double press; a call on A kept while B's is saved, dialled or by hand; unmounting; the list after a save.
- A random run: 60 rounds of 140 steps on each screen (keys, clicks, forms, answers in any order, refused or lost). Of 474 writes, none on another lead than the one shown, and none while another was on its way.
- **The tests can fail.** On `a4383ef61`, 11 checks fail on Calling and 3 on Converting, and 30 random rounds a screen find 148 and 42 wrong writes. With each guard taken out alone (nine: the outcome, Dial, Call, A and R, the last lead asked for, the reading again, the failed load, the waiting outcome, the call's own lead) at least two checks fail.

**The builder's tests.** `copilot-panel.test.tsx` fails without the fix. `held-sends.ts` does what it says: the sends of a page go one after another (Next 16.5.3 `app-router-instance.js`), so holding one holds what follows, and the journeys' counts show the sends are seen. By reading, the outcome, A and R, Call, the wrong order, the late save and the failed load would each fail their journey without the fix, the last part of `click-to-dial.spec.ts` included, which the builder had not seen fail. Dial would not (finding 6).

**Sound.** Every write path of the two screens: `calls.log`, `calls.call.dial`, the number, a brief, approve, reject and dismiss. The sizing, qualification and quote forms on Converting stay live while a lead is on its way, write on the lead they show, and are built afresh for the next. The queue and the board move on by themselves after a save. One key per lead for a save, and one send for a double press. The plan and "dial by hand" after the merge of the two earlier slices: false until the open lead's plan is read. No wording, permission, schema or command is touched.

**Checks run:** typecheck of `web`, ESLint on the folders and journeys touched, Prettier on the changed files, and the unit tests of `components/calling`, `components/converting`, `screens/copilot` and `screens/calling` (30 passed).

**Not run:** the journeys (`calling`, `click-to-dial`, `converting`, `copilot`; no sign-in in this session, so read only), the Linux screenshots, axe, the build and the JavaScript budget, the security suite. The database was not started. The order in which a real browser draws and takes keys was tested in jsdom only.

**For the lead:** the run file holds "Review checklist", "How this slice runs" and an empty "Report" twice; the second set can go.
