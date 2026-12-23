# The small faults found late on 23-12-2026: three fix slices, what goes to the visual build, and what is left

| | |
|---|---|
| Branch | `fu-late-finds` under `docs/` for this draft. The three slices: `fix/fu-visits-end`, `fix/fu-calls-lists`, `fix/fu-phone-keeps` on GitHub, from `main` (names: lead to confirm) |
| Runs on | seats of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A, B and A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)), with the reason in each brief |
| Usage | drafted by seat 4 (lane 609), Opus 5.6 at high, 23-12-2026 |
| State | draft, for the lead to read and edit |
| Next step | the lead confirms the split and the choices marked *(lead to confirm)*, and gives each slice a run file or its section here |

**How it was made.** Read: `seats/tools/proposal-questions.txt` on `ops/seats`, and the Report and Review of every `fu-*` run file. The blocks of checks, tests and plans in them were skimmed, not read line by line. A fault stands in a slice below only after its code was read on the branch named beside it. Nothing was run: every fault is confirmed by reading, or by the review that first ran it. The files read are [listed at the end](#the-run-files-read).

## The split
| Order | Slice | Holds | Tier | Waits for, on `main` |
|---|---|---|---|---|
| 1 | `fu-visits-end` | a visit outlives its project; two visits for one step; a thank-you for a time that was refused | A | fu-projects-truth |
| 2 | `fu-calls-lists` | a call's outcome saved on the lead being left; an import's undo, twins and counts; four small ones of the office | B | fu-sales-assistants, fu-messaging-controls, fu-sales-truth, fu-customers-across, fu-imports-truth, fu-page-weight, fu-files-guides |
| 3 | `fu-phone-keeps` | what the phone loses or cannot open again; files the office keeps that no record names | A | fu-phone-signout, fu-files-guides; never beside fu-phone-empty |

- **The order is by harm to a person:** an engineer sent to a customer who left; a customer given another's outcome, which cannot be taken back; an engineer's own work lost.
- **They share no file,** apart from the lists that are only added to (`en.json`, the registry, the testing lists, the event catalogue, `screens/audit.ts`, `redact.ts`, `coverage.ts`) and each slice's own rows in the module documents. Slices 1 and 3 both work in `packages/domain/src/commands/projects/`, on different files.
- **Paths:** in the briefs, `components/`, `screens/` and `workers/` are under `apps/web/src/`; `commands/`, `queries/`, `imports/`, `ai/` are under `packages/domain/src/`; `schema/` is `packages/db/src/schema/`.
- **Each is built before the visual slice of its screens:** 1 before `vs-projects`, 2 before `vs-leads` and `vs-stock` part B, 3 before `vs-field`.
- **Slice 2 waits longest.** Its point 1 matters most. If the wait is long, points 1 and 2 can go first as their own branch, waiting only for fu-sales-assistants, fu-messaging-controls and fu-customers-across *(lead to confirm)*.

---

## Slice 1: `fu-visits-end`, a visit ends with its project

| | |
|---|---|
| Branch | `fix/fu-visits-end` on GitHub, from `main` once fu-projects-truth is on it |
| Tier | A: a definer the workers call, and two AI agents' visits |
| State | draft |

### Brief
Found by fu-projects-truth's second review and by fu-visits-race's reviews. Lines are those of `fix/fu-projects-truth` at `89a8a3144`, except point 3's (`main` `fc61968fd`).

1. **The end of a project cancels its visits still to come.** Today none of the three ways a project ends touches `schedule_slots`: `moveProject()` (`commands/projects/move-project.ts:141`, complete and cancel), `moveStage()` (`subsidy-flow.ts:234`, the PM Surya Ghar flow's end) and `app.cancel_order_project()` (called at `cancel-for-order.ts:63`, when the order is cancelled). The visit stays on the board and on the engineer's Today, nobody is told, and they drive to a customer who left.
   - In the transaction that ends the project, every visit of it that is `proposed` or `confirmed` and starts after now becomes `cancelled`, with a reason in the platform's own code, shown as a plain sentence ("The project was cancelled" or "The project was completed").
   - Each confirmed one sends `projects.visit.cancelled`, so its engineer or crew is told as for a visit cancelled by hand. A proposed one tells nobody.
   - Each visit has its own audit row. A visit whose time has passed stays as it is, so it can still be recorded done *(lead to confirm)*.
   - **One function for the three ways** *(lead to confirm)*. `app.schedule_slots_guard()` lets only a person change a visit, and only with `projects.schedule.write`, so the workers' way fails without a definer. The definer checks the company and that the project has ended, changes only these columns, and answers the visits it cancelled. If the guard must be redefined, start from fu-projects-truth's version.
   - A cancelled visit the Orchestrator proposed is not counted as a person's correction (`recordReversal()`, `schedule-slots.ts:297`): nobody turned it down.
   - **A visit booked or confirmed while the project ends** must not be left behind. `requireOpenStep()` reads the project without a lock; hold the project's row on both sides, always in the same order.
   - **A project put on hold keeps its visits** *(lead to confirm)*, since it goes on later; its question says so.
2. **The questions and the page say it.** The two Cancel project questions end "Visits already booked stay until you cancel them on the visit schedule." (`en.json:10013` and `:12430`), and Complete project says nothing of visits (`:10016`). Say instead that the visits still to come are cancelled and their engineers told, with their number when there are any. The page of an ended project keeps naming visits still to come, for projects ended before this slice.
3. **A refused pick leaves no thank-you.** When a customer picks a visit time and the pick is refused, `useVisitTool()` hands the chat to people but keeps the model's reply (`ai/concierge/run-concierge.ts:245` and `:293`), so a draft that thanks the customer for the time waits for approval, and a person in a hurry sends it.
   - With a refused pick the run records no reply. The chat goes to people, as today.
   - Read the same for an offer with no free time (`:264`) and with words that fail the check (`:268`): a reply that promises times goes too *(lead to confirm)*.
   - Check a second delivery of the same message: it judges the kept answer again, without the refusal, so a first delivery that stopped before the hand-over may leave the chat with nobody.
   - `run-concierge.ts` is on no eval path. The prompt is, and it does not change.
4. **An agent proposes no visit for a step that has one.** The Orchestrator looks for a live visit only when it makes the suggestion (`ai/orchestrator/candidates.ts:189`). `proposeSlot` (`schedule-slots.ts:73`) checks only that the step is open, so a suggestion approved after the customer picked a time books a second visit.
   - `projects.slot.propose` run by an agent takes `lockVisitPicks()` (`visit-shared.ts:80`) before its first check and refuses when a visit that is not cancelled stands for the step. The person who approves reads a plain sentence.
   - **A person may still book a second visit for a step,** as today: some work takes two days *(lead to confirm)*.
   - Check as whom an approved suggestion runs, and place the rule so that it holds there.

**Not here:** WhatsApp offers no visit times for PM Surya Ghar projects (`app.visit_projects()` and `visit_offers` work on steps). It is a new function, not a fault; see [left over](#left-over-no-slice).

**Early check:** points 1, 3 and 4 with their migration and tests, before any sentence or screen. Then `report: fu-visits-end early check`, and stop.

### Tests, each seen to fail on the old code first
- Each way a project ends (cancel and complete of a standard project, cancel and the end of a PM Surya Ghar flow, the order cancelled by the worker): visits proposed, confirmed, done, cancelled, passed and of another project; what each becomes, who is told, once only, also when the event is delivered twice.
- A visit confirmed, moved or proposed at the same moment as the end, in both orders.
- The definer: each role, another company, a project still going on, a person without the right to end it, an agent, no context.
- The Concierge: a pick refused for each reason, no free time, the second delivery. No reply is recorded, and the chat is with people.
- The Orchestrator's suggestion approved after a pick, before one, and at the same moment; a person's second visit still goes through.
- Journeys: a project cancelled with a visit booked for tomorrow; the engineer's notice; the board without the visit. `EXPLAIN (ANALYZE)` of the look-up by project.

### Files owned
`packages/domain/src/commands/projects/` `move-project.ts`, `subsidy-flow.ts`, `cancel-for-order.ts`, `schedule-slots.ts`, `schedule-shared.ts`, `visit-shared.ts`; `ai/concierge/run-concierge.ts`, `ai/orchestrator/candidates.ts`; the schedule's contracts; one migration; the project page's end-of-project questions; their tests and the journeys `projects`, `subsidy`, `schedule`, `visits`; the `schedule_slots` lines of `docs/05-database.md`.

### Do not touch
Any prompt, `agent-defaults.ts`, an eval set or script; `visit-propose.ts`' order of checks (fu-visits-race); the schedule's look (`vs-projects`); `survey.ts` (slice 3); leave and time away (fu-hr-leave, fu-leave-cancel); `apps/field`.

### Review checklist
- No way of ending a project leaves a visit still to come, found by searching for every write of `projects.state`, not from this list.
- Nobody is told twice, and nobody who was not on a confirmed visit is told.
- The definer gives a worker nothing but this: no visit of a project still going on, no other column, no other company.
- No draft promises a customer a time that was not kept.
- The state machine, its document and the guard say the same.

---

## Slice 2: `fu-calls-lists`, a call saved on the right lead, and lists that say what happened

| | |
|---|---|
| Branch | `fix/fu-calls-lists` on GitHub, from `main` once its seven slices are on it |
| Tier | B: the call log, the import worker and its undo |
| State | draft |

### Brief
**Calling** (lines of `fix/fu-sales-assistants` at `24857d1c8`). `proposal-questions.txt` gives points 1 and 2 to `vs-leads`. That brief does not hold them, and an outcome saved on the wrong customer cannot be taken back, so they are here *(lead to confirm)*.
1. **Calling saves nothing on the lead being left.** `components/calling/calling-screen.tsx` has the fault mended on Converting: `open()` (`:228`) takes any answer that comes, and the keys (`:320`), Dial (`:252`) and the outcomes (`:303`) stay live for the old lead while the next one loads. A key pressed in that time saves the outcome on the customer just left.
   - Use Converting's `useCallLogging(lead, leaving, onSaved)` (`components/converting/use-call-logging.ts`) instead of a second copy. Only the last lead asked for opens; a load that fails gives the keys back.
   - The call bar is built afresh after each save (`key={saves}`, `:428`), which drops the calls of other leads. Pass it `saved` and `leaving`, as Converting does.
2. **The assistant's A and R wait too.** `screens/copilot/copilot-panel.tsx:249` approves or rejects the first suggestion of the open lead while another loads, on Calling and on Converting. While a lead is on its way neither key does anything and the buttons are off.

**Imports** (lines of `fix/fu-imports-truth` at `521cb3156`)

3. **An items file can be sent again after its undo.** The undo takes the new items out of sale, and the next check refuses each code: "This item is no longer sold … Use a new item code" (`imports/items.ts:234`). Do as vendors do (`archivedByRollback`, `imports/vendors.ts`): an item that an import's undo took out of sale is brought back; one a person took out is still refused. No command brings an item back today, so a new one is needed, for the import's use only *(lead to confirm)*.
4. **A record kept because it is in use is not counted as taken back.** After an undo every added row reads "Added, then taken back" (bucket `undone`, `queries/imports/import-queries.ts:89` to `:135`), also a lead with a quote or an item in a kit, which stayed. The undo marks each row it kept, for every kind of list; the count and the row say "Kept, because it is in use". It needs a column, so a migration.
5. **A name in Hindi script is compared too.** `matchKey()` (`imports/leads.ts:177`) and the stored `name_key` and `village_key` (`schema/contacts.ts:32`, `schema/accounts.ts:152`) keep only a to z and 0 to 9, so a Devanagari name leaves nothing and gives no warning of a twin. Keep the letters, vowel signs and digits of any script, the same in the code and in the database, in one Unicode form. A test compares both sides on one list of names. The columns are generated, so the migration writes the tables again: give the time at volume. fu-imports-truth's vendors use `matchKey()` as well.
6. **The warning of a twin is as fresh as the adding.** Two people check a file with the same new name; the first adds, and the second adds the twin with no word. When adding starts, look the names up again; if new ones are found, go back to the check with them shown *(lead to confirm: it is one more step for the person)*.
7. **An index on `serials.vendor_id`** (`schema/stock.ts:145` has none): the undo of a vendors file asks it for each vendor. Only if its plan at volume needs it.

**Small ones of the office**

8. **An answered chat leaves the list past the fiftieth.** The list is read again at most 50 deep (`screens/messaging/waiting.ts:14`), and `refreshed()` (`:41`) keeps every older row on screen, so an answered chat further down stays until the page is loaded again. Take the open chat's row off when its thread is answered here, and read the rest in pages.
9. **The item picker says one thing.** `components/catalogue/item-picker.tsx:82` and `:85` show an error and "none found" from the search before it together. An error hides the old result. `vs-sales` leaves this file as it is.
10. **A build packs no `.env`.** 206 of 214 trace files of a build list the repository's `.env`, because `packages/db/src/env.ts` names its path. Leave it out through `outputFileTracingExcludes` in `apps/web/next.config.ts`, with a check that reads the trace files of a build made with one present. A hosted build has none today, so nothing is packed now.

**Early check:** points 3 to 7 with their migrations and tests. Then `report: fu-calls-lists early check`, and stop.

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

---

## Slice 3: `fu-phone-keeps`, the phone loses nothing, and the office keeps no file nobody names

| | |
|---|---|
| Branch | `fix/fu-phone-keeps` on GitHub, from `main` once fu-phone-signout and fu-files-guides are on it |
| Tier | A: points 6 and 7 delete files. Without them it is B |
| State | draft |

### Brief
Lines are `main`'s at `fc61968fd`, unless a branch is named. **fu-phone-empty changes `sync/engine.ts` and `capture/drafts.ts` too:** never run both at once. Whichever comes second starts from the other.

1. **A check-in selfie and a signature are kept at the press.** After Check in the phone looks for its place, twice 15 seconds at most, before anything is kept (`screens/check-in-screen.tsx:86`). The selfie is only in memory (`:63`), so an app closed meanwhile loses the check-in. The signature waits the same way (`jobs/signature-screen.tsx:187`), though its drawing is in a draft.
   - The selfie becomes a draft at the shutter. The check-in and the signature are recorded at the press, with the time of the press; the place is added when it comes, or stays empty. This is how fu-field-jobs keeps a job's photo.
   - What is recorded goes to the office with its place, or once the search is over. An app opened again after a closing sends it without one.
   - The selfie's draft goes with the person's records, as every draft does (`forgetDrafts()`).
2. **A refused claim opens again.** Its draft leaves the phone when it is sent, and the only button on its refusal is OK, which deletes it (`screens/conflicts-screen.tsx:97`). The lines are gone. *Open the claim again* puts the lines, amounts and receipts back as the claim being filled, and names what was refused. If another claim is being filled, it asks first and loses neither. The two sentences that say to make the claim again change with it.
3. **Receipts of a claim left without saving go.** `leave()` (`screens/expenses-screen.tsx:92`) clears the draft and leaves the photos, which still go to the office. Drop those not sent yet (`engine.removePhoto()`); point 6 takes the others. Not for a claim the office already has.
4. **Survey remarks can be emptied.** `survey-screen.tsx:116` leaves an empty answer out, and `projects.survey.save` cannot be told of one (`commands/projects/survey.ts:61`; the contract's remarks need one letter). An emptied field is sent as emptied and merges by its time like any other. An older app that does not send it loses nothing.
5. **A checklist number takes a decimal comma.** `jobs/checklist-screen.tsx:122` reads it with `Number()`, so "1,5" is refused as missing. Use the survey's `numberOf()` (`capture/draft-kinds.ts:43`) in both, and try the claim's amounts too.
6. **The office drops field photos no record names.** "Remove this photo" acts on the phone only, so one already sent stays at the office; the sweep takes only uploads never finished (`commands/files/sweep-uploads.ts:31`).
   - A finished file of the app's purposes that no record names, 60 days after it came, is retired and deleted as fu-files-guides' replaced papers are, with one audit row a file. The 60 days are a named default *(lead to confirm)*: a phone can be weeks without a signal, and its record must still find its photo.
   - The records that name a file are found in the schema, by purpose, with a test that fails when a new column appears.
   - A record that arrives after its photo was dropped is refused with a sentence that says to take the photo again, and the phone keeps the rest.
   - A legal hold stops it, as it stops every other deletion of files.
7. **Printed papers whose record failed are found.** The worker stores a PDF before it records it (`workers/pdf/render-job.ts:246` on `fix/fu-files-guides`); if every try to record it fails, the bytes stay under a key no row names. The same hourly job lists the keys of the printed purposes, a page at a time, and deletes one older than a day that no file row names. It never deletes a key that has a row, whatever its state. fu-label-files (question 5) left this open.
8. **A changed clock does not lose the place** *(lead to confirm: only if it is small)*. A phone whose clock was changed by more than 30 seconds since its last sync finds no place until it syncs (`capture/position.ts:44`). It fails on the safe side: "No place was sent". Compare the fix with the time the phone has counted since the reading was asked for, which no change of clock moves.

**Early check:** points 4, 6 and 7 on the server, with their tests. Then `report: fu-phone-keeps early check`, and stop.

### Tests, each seen to fail on the old code first
- The app closed at each step between the shutter and the end of the search, for a check-in and a signature: one record, the time of the press, never two. `session-random.test.ts` gets both.
- A claim refused for each reason, opened again, corrected and sent; with another claim being filled; twice.
- A claim left before, during and after its receipt's upload.
- Remarks emptied on the phone while the office changed them, in both orders; an older app's save.
- "1,5", "1.5", "1,5,0", a blank and a number outside its limits.
- The sweeps: each purpose with and without a record, one day before and after the limit, a legal hold, two companies, a store that refuses, a run that stops half way, a record that arrives late. `EXPLAIN (ANALYZE)` at volume.

### Files owned
`apps/field/src/`: `screens/check-in-screen.tsx`, `expenses-screen.tsx`, `conflicts-screen.tsx`; `jobs/signature-screen.tsx`, `survey-screen.tsx`, `checklist-screen.tsx`, `job-actions.ts`; `capture/`; `sync/describe.ts`, and `sync/engine.ts` for these points; their tests. Server: `packages/contracts/src/projects/surveys.ts`, `packages/domain/src/commands/projects/survey.ts`, the sweep's command, query and worker beside `workers/files/sweep-retired.ts`, its line in the schedules, one migration; the lines of SECURITY and DATABASE on what is kept.

### Do not touch
Sign-in, sign-out, the lock and the emptying of a phone (`auth/`; fu-phone-signout, fu-phone-empty); how photos are sent (`uploads/uploader.ts`); package label sheets (fu-label-files); `render-job.ts` itself; WhatsApp media; the look of the app (`vs-field`).

### Review checklist
- No path deletes a file that a record names, or one whose record can still come within the limit.
- An app closed at any moment leaves one record or an open draft, never neither.
- A selfie stays on the phone no longer than the rule for drafts allows, and no other person sees it.
- An older app goes on working with the new server.
- The sentences are true: nothing says a photo is gone from the office before it is.

---

## Goes to a visual slice
Not held by the brief named, unless said. One line each for the lead to add.

| Slice | What | Found by |
|---|---|---|
| `vs-shell` | Leaving a claim or settings not saved by the search palette, the company switch or Sign out asks first (`leave-guard.ts`) | fu-money-confirm |
| `vs-shell` | The company switcher and the person's menu open late on their first press and take the focus; `deferred-menus.tsx` and `DeferredMenu` become one | fu-page-weight |
| `vs-leads`, part 2 (customers) | The page of a joined customer leads to the one that was kept: old notices link to it, and it is not found today | fu-joined-customers |
| `vs-stock`, part of returns and dispatch | Scanning a package's label answers that the code is unknown (`queries/inventory/labels.ts:66` on `fix/fu-papers`). [Phase 3 §7.4](../../03-roadmap-appendix/phase3.md) says a scan opens or selects the package | fu-papers |
| `vs-settings-people` | A shift changed from a date without touching past days, and HR told before the first salary sheet that new hours count for past days. The brief holds it as its question 5; the answer is still needed | the visual briefs |

## For the owner
Questions still open. None stops a slice above.

| # | Question | Advice |
|---|---|---|
| 1 | May a customer accept a handover with a tick and their name when they cannot sign? | Yes, with the photo and the place kept, if the electricity company and the bank take it |
| 2 | The Inventory Manager will open every order without prices (being built). Should a dealer's own order, which they open with prices today, lose its prices too? | Yes: one rule for all orders |
| 3 | A customer's WhatsApp video can show an Aadhaar card our masking cannot hide. Keep videos? | No. It is built so, with one switch |
| 4 | Do schedulers see everyone's leave dates, or only those of people who go on visits? | Only people who go on visits. Built: everyone |
| 5 | Leave cancelled after approval (fu-leave-cancel): who, until when, days already gone, the day itself | HR Admin and the Executive; any day; yes; HR chooses the last day kept |
| 6 | A lost phone (fu-phone-empty): do General and Project Managers open Phones for their companies; is it entered as a privacy incident; does a phone empty itself without contact? | Yes; yes; no |
| 7 | HR may ask for leave for someone and approve it alone. Keep it? | No: a second person approves, the Executive where there is no other |
| 8 | A person works in two companies and takes leave in one. Is it leave in the other? | No, as built: each company keeps its own record. The other company's board already shows them away |

**Told, unless they object:** a package label's file is deleted 30 days after printing; 15 quiet minutes before `checks-ok`. Both wait for their DECISIONS row.

## Left over, no slice
| What | Why, and my advice |
|---|---|
| WhatsApp offers no visit times for PM Surya Ghar projects, and the Orchestrator proposes none | New work on two agents. A brief of its own after slice 1, or the final phase |
| All 937 error sentences travel in every signed-in page (26 of 31 kB of words) | It needs a sure way to know which errors each action can give. A slice of its own after the visual build, or left. fu-page-weight asked |
| `payment_reminders_read` still calls its function once a row | Small lists today. `vs-home` reads this table (its M19 and M20): mend it there if the plan asks for it |
| Tests that fail on a database used before: `alert-counts` and `attendance-review` on rows of the journeys' seed, `sync.test.ts` past 99 pages, `orchestrator-scan` on its own earlier project, `salary-sheets` likely on a year picked at random | CI starts from an empty database, so none fails there. Each cost several lanes a run. One small tests lane, Tier C, once fu-test-suites is on `main` |
| Team members: pressing Actions right after *Move all leads* closes can lose the menu; `handover.spec.ts:65` missed a notice on the phone twice | fu-settings-safety is still being built and was told to mend or report them. `vs-settings-people` draws the screen again |
| A green Dependabot pull request whose run fails after this workflow took `main` in is left to a Dependabot that has stopped | fu-merge-guard's finding 11. slice-integration §8 says to comment `@dependabot recreate`; the look's summary (`automerge.yml:157`) does not. One sentence there with the next change to the workflow (`checks-ok`) |
| The English OCR model is not packed | Already a follow-up in [STATUS](../../10-status.md); the new deployment's |

**The lead's own documents:** slice-integration §5 step 3 could say that the renumbering may run again after `main` moves; "one project at a time" in `CLAUDE.md`, now one project and one part, once fu-ci-journeys is on `main`.

## Left out, with the evidence
| Fault | Where it is mended or held |
|---|---|
| Two companies enter the same new number | Mended on `fix/fu-messaging-controls`: `app.entity_channels_guard()` also runs on a new row (migration `0414_fu_msg_channel_restore`), and `commands/org/channels.ts:87` names the reason |
| Tax rates tells people to choose All companies when they cannot | Mended on `fix/fu-settings-safety`: `tax-settings-screen.tsx:118` |
| Two picks of a visit at the same moment | Merged, #446: `lockVisitPicks()` |
| The seven findings on the scripts (fu-dev-scripts R1 to R7) | Merged, #443: the renumbering, the load seed and the watchdog on `main` hold the fixes |
| A long project number widens the visit queue on a phone | `vs-projects`, its rule on long numbers and its journeys at 320 px |
| The list of imports does not show the kind of list | `vs-stock`, point 14: "*To finish* and *Added*, the kind first" |
| `listHubs()` takes 12.3 s with 300 hubs | `vs-stock`, its S16 |
| Customers, Duplicates, waiting chats and queues across companies | fu-customers-across; the search in fu-shell-search |
| `scope_ok()` answers null | fu-scope-null |
| `package.yaml` and `package.json5` | fu-close-out-ci |
| Approved leave cancelled, a request taken back, a sign-in linked late | fu-leave-cancel |
| Shared hubs, lead sources, price tiers and phones changed from one company | fu-group-writes |
| The controls of the Phase 4 and 5 sweeps | fu-test-suites, lane 599 |
| Package label sheets kept too long | fu-label-files |
| A lost phone; what a sign-out leaves | fu-phone-empty; fu-phone-signout |
| A in the Inbox approves another card than the one with the focus | fu-inbox-knowledge's review and fix round, before it merges |
| A Command talk's cards never show in a real room | fu-voice-fallbacks, lane 607 |
| Erasing a customer who was joined | fu-joined-customers, lane 587 |
| The voice line `voice_speech_failed` | `feat/ai-held`, whose brief is being drafted |

## The run files read
By the head of each branch when it was read. `ops/seats` at `05f1eb491`, `main` at `fc61968fd`. **A branch marked "open" can change after this.** Its later findings are not here.

| Run file | Branch head | State when read |
|---|---|---|
| `fu-ci-journeys` | `32d2ed667` | open: prep, lane 557 |
| `fu-close-out-ci` | `db6e611ee` | open: building, lane 597 |
| `fu-customers-across` | `420fc8a9e` | open: briefed, not started |
| `fu-dev-scripts` | `fa3fd86a1` | merged, #443 |
| `fu-field-jobs` | `0c880cd2c` | merged, #449 |
| `fu-files-guides` | `ab4afd32b` | open: prep, lane 577 |
| `fu-finance-speed` | `9a87bae79` | prepped, in the merge queue |
| `fu-group-writes` | `033c7a46e` | open: building, lane 591 |
| `fu-hr-leave` | `bfa8964db` | open: prep, lane 567 |
| `fu-imports-truth` | `521cb3156` | open: fixed, prep lane 595 |
| `fu-inbox-knowledge` | `e74b809ca` | open: building, lane 537; its report is a draft |
| `fu-joined-customers` | `025086150` | open: building, lane 587 |
| `fu-label-files` | `7fe65f06f` | open: briefed, not started |
| `fu-leave-cancel` | `8fa8d9bc5` | open: briefed, not started |
| `fu-merge-guard` | `6731c954a` | merged, #447 |
| `fu-messaging-controls` | `e5eb88f21` | open: fix round, lane 604 |
| `fu-money-confirm` | `056e64895` | open: fix round, lane 601 |
| `fu-orders-without-prices` | `99fcbe561` | open: building, lane 606 |
| `fu-page-weight` | `012e96f5c` | prepped, for the lead |
| `fu-papers` | `51395fac3` | open: prep, lane 559 |
| `fu-phone-empty` | `edcc969c7` | open: briefed, waits for the owner |
| `fu-phone-signout` | `70199113f` | open: building, lane 593 |
| `fu-projects-truth` | `89a8a3144` | prepped, in the merge queue |
| `fu-sales-assistants` | `24857d1c8` | open: prep, lane 603 |
| `fu-sales-truth` | `90e2b00dc` | open: prep, lane 580 |
| `fu-scope-null` | `bf206cc55` | open: building, lane 581 |
| `fu-settings-safety` | `fafd5b05a` | open: building, lane 535 |
| `fu-shell-search` | `5fbd3d8a7` | open: building, lane 531 |
| `fu-stock-truth` | `c6bfbcc52` | open: building, lane 532 |
| `fu-test-suites` | `62bdb4cce` | open: fix round, lane 599 |
| `fu-visits-race` | `b901eb3e8` | merged, #446 |
| `fu-voice-fallbacks` | `334a876f4` | open: review, lane 607 |

- **On `main`:** the copies of fu-dev-scripts, fu-field-jobs and fu-merge-guard differ from their branches; the branches' were read.
- **Review branches seen, not compared line by line:** `review/fu-test-suites-2` (`8d8a8a4ef`), `fu-merge-guard-2` to `-4` (`e1ec4e1d1`, `cfcb1f7e9`, `e6b27d35e`), `fu-page-weight` (`d0f4e49d8`), `fu-ci-journeys-2` (`7203ee0f4`), `fu-field-jobs-2` (`15ccf7478`), `fu-finance-speed-2` (`050298add`). The Review sections of the fix branches appear to hold them.
- **To read again before the slices start:** fu-inbox-knowledge, fu-settings-safety, fu-shell-search, fu-stock-truth, fu-money-confirm (its low findings 9 and 10), fu-voice-fallbacks and fu-phone-signout. Their last reports were not written.

## Assumptions
- Three slices are the limit, so slices 2 and 3 hold faults of more than one area. They are grouped by the files they need.
- "Goes to a visual slice" holds only what changes how a page looks or moves. A fault that writes something wrong is in a fix slice, also where `proposal-questions.txt` names a visual one: Calling, the survey's remarks and the decimal comma.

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
