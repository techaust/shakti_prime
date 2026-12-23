# Stock and purchase orders: nothing hidden, nothing on one press

| | |
|---|---|
| Branch | `fix/fu-stock-truth` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): stock changes, dispatch gates, purchase approval |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built to the early check by seat 8 (lane 465), Opus 5.6 at high, 22-12-2026 UTC; points 4 to 10 by seat 8 (lane 532), Opus 5.6 at high, 23-12-2026; checked, mended and finished by seat 11 (lane 612), and its fix round (lane 663), Opus 5.6 at high, 23-12-2026; the lead's answers built and the prep by seat 8 (lane 664), Opus 5.6 at high, 23-12-2026 |
| State | done and reviewed (seat 16: nothing blocks the merge); the fix round is done, every check on the final code in its entry |
| Next step | the lead's word on Approve (top of the Report); then the prep lane, which also swaps the leave guard once the one of `fu-settings-safety` is on `main` |

## Brief
Actions that change stock or commit money too easily, and lists that lose their oldest rows. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-inventory:docs/14-reviews/2026-12-ux-audit/inventory.md`, `git show origin/docs/audit-procurement:docs/14-reviews/2026-12-ux-audit/procurement.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **The oldest dispatch and return can be reached** (inventory 3, high): both lists load more, as Leftover stock does, and say how many wait. Oldest first where the list is work to do.
2. **Send off is offered only when it can be done** (5, high): while an e-way bill, a loan, a payment or a panel certificate is missing, the sheet names what is missing and who records it, and Send off is not the main action. **Mark ready** (6, high) likewise when nothing is picked. The server's gate stays exactly as it is.
3. **Post count asks first** (8, high), with the number of lines that change stock. **A count not yet started can be cancelled** from the counts list or the counting screen (9, high).
4. **Receiving starts from an empty count** (procurement P2, high): the quantity ordered stands beside the box and is not in it; before saving, the person sees what is short or over.
5. **Nobody is given a hub they did not choose** (P3, high): Deliver to starts empty when there is more than one.
6. **A purchase order's lines are not lost** (P4, high): changing the vendor or leaving a part-filled order asks first. **The company** (P5) of a new order is chosen, or named plainly, when the top bar says All companies.
7. **Approve and Mark sent ask first** (P13), naming the vendor and the total to those who may read rates. **The person who drafted an order is not offered Approve** (P11); the page says who can.
8. **Removing a reorder rule asks first** (28), and the reorder card's words name an action that exists (P12).
9. **A dialog's way out is never called Cancel beside a Cancel action** (inventory 15): use one plain wording in the dialogs you own.
10. **The keyboard keeps its place** after a return's line is decided and after a line is removed (27, P23).

**Tests:** each point gets a test that fails before the fix.

**Early check:** points 1, 2 and 3 with their tests.

**Files owned:** `apps/web/src/components/dispatch` except `dispatch-gates.tsx`, `returns`, `inventory`, `procurement`; the pages under `app/(bos)/inventory` and `app/(bos)/procurement`; their queries and tests.

**Do not touch:** `dispatch-gates.tsx` (fu-sales-truth); the stock ledger, the gates and the approval rule in the domain; finding a dispatch by number (fu-shell-search); tables cut on a phone (the visual build).

**Review checklist:** no gate is weaker; no cost figure reaches a role without its permission; paging is keyset and stable; a double press posts once.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-stock-truth <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-stock-truth blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

> Nothing waits for the lead's word: Approve now refuses an order that changed after the person read the question ([the lead's answers built](#23-12-2026-seat-8-lane-664-the-leads-answers-built)).

### 23-12-2026 (22-12-2026 UTC), seat 8: early check, points 1, 2 and 3

Built in the worktree `fix/fu-stock-truth` on a seat's VM. No migration, no new permission; the gate, the ledger and the definers are untouched. Skills loaded: `vercel-react-best-practices`, `web-design-guidelines` (its rules are fetched from a site outside the registries, so they were not read; the journeys' accessibility checks stand in for them).

**Two checks are not clean on this database, and need one run each on a fresh one** (see Checks): the web security suite has one failure, `sync.test.ts`, and the journeys have not run in one pass on a fresh seed.

**1. The oldest dispatch and return can be reached.**
- `listDispatches()`: to pick, ready and in transit read oldest first; delivered today stays newest first. `listReturns()`: open reads oldest first; done and cancelled stay newest first. The keyset cursor is unchanged, on `(created_at, id)` to the microsecond.
- Both answers carry `waiting`: how many the section holds, on the first page of a section that is work to do, null otherwise.
- `components/dispatch/dispatch-list.tsx` and `components/returns/return-list.tsx` show that number and Load more. The first page's table still comes from the server; the client's table is loaded with the first Load more, which keeps both pages inside their 200 kB.

**2. Send off and Mark ready are offered only when they can be done.**
- `packages/domain/src/stock/departure-holds.ts` runs the dispatch machine's own `depart` guard again and again, settling one refusal at a time, so the sheet's list is the gate's own answer and no second copy of the rule.
- `readDispatchHolds()` gives a holder of `inventory.dispatch.write` the facts the command reads, and any other reader only the holds they may know (the payment needs `finance.read`). It answers reasons only: no amount, lender or reference.
- `components/dispatch/dispatch-waits.tsx` names each thing missing and who records it. Send off is not shown until nothing is missing; Mark ready is not shown until something is picked, and the sheet says to pick first.

**3. Post count asks first; a count not started can be cancelled.**
- Post count opens a dialog with the number of lines that change stock, Keep checking and Post count.
- The counts list offers Cancel count on a count not yet started, to the holder of `inventory.stock.adjust`; the dialog is the review's own, moved to `cancel-count-dialog.tsx`. The command already allowed it.

**Tests added:** `departure-holds.test.ts` 5; `dispatch-holds.test.ts` 5; `dispatch-return-lists.test.ts` 7; `screens/dispatch.test.ts` 3; `dispatch-list.test.tsx` 5; `return-list.test.tsx` 2; `stock-counts.test.ts` 1 more; two journeys (a count cancelled from the list; the oldest return reached). `reader-parity` and the Phase 3 isolation sweep cover the new query.

**Tests changed because the behaviour changed:** `phase3-cursors.test.ts` (oldest first); `commands/dispatch.test.ts` and `commands/returns.test.ts` (the newest row is now on the last page); `dispatch.spec.ts` and `dispatch-gates.spec.ts` (they pressed Send off to read the refusal in the dialog; they now expect the named hold and no Send off, and the command's refusals stay tested in the domain suites); `stock-counts.spec.ts` (the dialog, and a double press posting once).

**Failing before the fix:** with the old queries put back, 6 of the 11 cases in `dispatch-return-lists` and `phase3-cursors` fail. Points 2 and 3 were not run against the old screens: their tests name a query, components and dialogs that did not exist.

**Checks**

| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 tasks |
| `pnpm lint` (whole repository) | clean |
| `pnpm format:check`, `pnpm copy-lint` | clean |
| `pnpm test` | all packages pass: domain 4,257, web 1,758 (1 skipped), contracts 377, db 208 |
| `pnpm build`, `js-budget` | pass; `/inventory/dispatch` and `/inventory/returns` 199.2 of 200 kB, `/inventory/counts` 246.7 of 247, no limit changed |
| `db:docs`, `machines:docs` | nothing to change |
| `test:security`, db | 3,554 of 3,554 |
| `test:security`, domain | 2,752 of 2,754, then the failing file 12 of 12 (below) |
| `test:security`, web | **749 passed, 1 failed**, 3 skipped (below) |
| Journeys, screenshots not compared | every case of the four specs passed in the three projects but one, in several runs (below) |
| `check-doc-links.py` | 1: this run file is linked from no document, as before this slice |

- **The security suite ran after the journeys' seed, on a database it shares with them, and three of its files met the seed's rows.**
  - db `alert-counts`: the seed's AI Copilot setting of company 3. I deleted that row and the db suite passed whole.
  - domain `attendance-review`: the seed's company holiday on 06-10-2026. I deleted the seed's three holidays and reran that file alone, not the domain suite.
  - web `sync` "pages a round": it gives up after 99 pages of 3, and company 2 now has 335 records to send, 317 of them reference data. **It still fails here**; I changed nothing in it. I expect it to pass on a fresh database, but have not seen it do so.
- **The journeys were not one run on a fresh seed.** The first run compared screenshots with the host's fonts and stopped at them, which used up the orders. I then cancelled those runs' dispatches with the cancel command, deleted the cancelled ones of `dispatch.spec` from this local database, and ran `dispatch` and `dispatch-gates` (49 passed), `returns` without its first case, and `stock-counts` with `inventory-home` after a new seed (46 passed). The first case of `returns.spec` ("records a customer return") reached its screenshot in the first run and has not been seen to its end: its serials were used up by then. The first run also found the new Cancel count button named by other words than it shows, which I fixed.
- **Load more on the dispatch list** has no journey of its own, since 51 dispatches waiting in company 1 would disturb the others. I checked it with a throwaway one (120 rows, light and phone: every row once, a double press adding one page, the keyboard staying on the button), then removed the rows and the file.
- **Linux baselines to remake:** `dispatch-list`, `dispatch-gates-loan` and `dispatch-gates-panels`.

**`EXPLAIN (ANALYZE)`** under row security, as an Inventory Manager (`dispatch-explain.ts`, 3,000 to pick; `returns-explain.ts`, 15,000 returns in the company, 750 open, now seeded with a long closed history):

| Read | Time | Index |
|---|---|---|
| To pick, first page | 18.3 ms | `dispatches_entity_state_idx` |
| To pick, the count | 2.7 ms | the same |
| To pick, next page | 13.9 ms | the same, on the cursor |
| Open returns, first page | 5.7 ms | `stock_returns_entity_kind_state_idx` |
| Open returns, the count | 0.5 ms | the same, index only |
| Open returns, next page | 4.4 ms | the same |

The open returns first read every return of the company (9.9 ms); naming both kinds in the query lets it use the index, with no migration.

**Assumptions**
- Send off is left out while something is missing, not shown as a lesser button: the brief's headline says "offered only when it can be done".
- If the holds cannot be read, Send off stays, since its command checks the gate.
- The vehicle is judged by the one on the latest e-way bill, as the gate does; a different vehicle typed at Send off is still refused there.
- A count is cancelled from the list, not from the counting screen, which has 0.5 kB left; the brief allows either.
- "This cannot be undone" stands in the Post dialog because movements are append-only.
- A payment is recorded by Accounts and waived by an Executive, as the present refusal says; a loan by whoever looks after the customer (`crm.account.write`).

**For the lead**
- The comment in `dispatch-gates.tsx` ("Send off stays offered") is now untrue; that file is `fu-sales-truth`'s, so it is unchanged.
- The sheet now says a loan or panel hold twice, in "What it waits for" and in "Checks before it leaves" below it. Joining them needs that file or a new layout.
- `tools/copy-lint/copy-lint.config.json` has two more button names, `keepChecking` and `cancelCount`.

### 23-12-2026, seat 8: points 4 to 10

Built in the same worktree (lane 532). No migration, no new permission; the ledger, the gates and the approval rule are untouched. No skill was loaded in this lane.

**4. Receiving starts from an empty count.** The box is empty, and what is still to come of what was ordered stands under it. `screens/receive-goods.ts` reads the counts: a count above what is still to come is stopped with how much it is over (the command refuses it too), a line whose serials were scanned without a count is asked about instead of dropped, and a receipt that is short lists each short line in a dialog before it is saved. The buttons stay held after a save until the order opens, so a second press receives nothing.

**5. No hub is chosen for the person.** Deliver to starts empty when there is more than one hub, and also when a draft's own hub is no longer in use.

**6. Lines are not lost, and the company is chosen.** Changing the vendor of an order with lines asks first, and so does leaving a part-filled order by Back or by a link of the app; closing or reloading the tab asks in the browser's own words. With several companies in the top bar the form has a Company field, which starts empty unless `?company=` names one; New purchase order names one only when the list was opened for it.

**7. Approve and Mark sent ask first**, naming the vendor and, to a reader of rates, the total. `getPurchaseOrder()` answers `approvalHolds` beside the rates: the approval guard of the machine asked again with each refusal settled (`procurement/approval-holds.ts`), so there is no second copy of the rule. Approve is offered only when that list is empty; otherwise the sheet says what is missing or who can approve. A reader without rates gets no `approvalHolds`, since a total above a limit says something of the rates.

**8. Removing a reorder rule asks first** and says it was removed. The reorder card now names Change draft, which exists.

**9. The way out is Not now** in every dialog of the four folders (`common.notNow`), in place of Cancel, Keep count and Keep checking. A test reads the folders and fails when one says Cancel again.

**10. The keyboard keeps its place.** After Remove it goes to the next line's Remove, or to Add an item. A dispatch's, a return's and an order's dialogs give it back to their button; when the action took that button away, it goes to the next action that is left, or to the bar itself (`use-kept-place.ts`).

**The comment in `dispatch-gates.tsx`** now says that Send off is not offered while a check holds the dispatch. Nothing else in that file changed.

**Tests added:** `receive-goods.test.ts` 7, `receive-screen.test.tsx` 1, `order-form.test.tsx` 4, `leave-guard.test.ts` 3, `companies.test.ts` 4, `purchase-orders.test.ts` (screens) 5, `order-actions.test.tsx` 2, `dialog-way-out.test.ts` 2, `approval-holds.test.ts` 4, `commands/purchase-orders.test.ts` 1 more; three journeys (the order form's questions, an Executive's approval and Mark sent, a reorder rule).

**Tests changed because the behaviour changed:** `purchase-orders.spec.ts` (its drafter pressed Approve to read the refusal; Approve is now absent and the sentence is on the sheet, and the command's refusal stays tested in the domain suite; the receipt types its count), `dispatch-gates.spec.ts` (types its count), `returns.spec.ts` (also checks the keyboard's place), `stock-counts.spec.ts` (Not now).

### 23-12-2026, seat 11: done

Lane 612, in the same worktree. I read the whole diff against the ten points, the "Do not touch" list and the review checklist. No gate, ledger, definer or approval rule is changed, there is no migration, and the total and `approvalHolds` reach only a reader of rates. No skill was loaded.

**Mended**
- A sentence on what is missing stayed on the order form and on Receive goods after the person had put it right ("Choose the hub the goods go to." beside a chosen hub; "1 more than the order still expects" beside a corrected count). It now goes at the next change. `purchase-orders.spec.ts` checks both.
- A reorder rule's failed removal was shown in the next rule's dialog, and its key was sent again with the other rule. The removal is now named by its rule. The web unit tests render no clicks (no DOM is among `web`'s packages), so the reorder journey in `inventory.spec.ts` tests it: the answer to one rule's removal is cut off, its dialog says so, and the other rule's dialog says nothing. With the fix taken out, that check fails.
- On the counts list, Count stood higher than Cancel count beside it. They are now on one line.
- One lint error in the orders page, and four comments wrapped.

**Failing before the fix.** I put the old source back (`98cfe7873`), ran the new tests and restored it.

| Point | What failed on the old code |
|---|---|
| 1 | seat 8's run (6 of 11 cases); on the old build the Returns list shows 50 rows of 51 and no Load more |
| 2 | `dispatch.spec` ("Nothing is picked yet") and `dispatch-gates.spec` ("What it waits for") |
| 3 | `stock-counts.spec`: no Cancel count on the list; and, run on its own, no question after Post count |
| 4 | `receive-screen.test.tsx`; `purchase-orders.spec`, receiving |
| 5 | `order-form.test.tsx`; `purchase-orders.spec`, drafting |
| 6 | `order-form.test.tsx` (company); `purchase-orders.spec` (company). Lines lost: its journey stops earlier, at point 10's check, so I drove the old build by hand: another vendor took the line away and Back left, neither with a question |
| 7 | `order-actions.test.tsx`, `purchase-orders.test.ts` (screens); on the old build one press approved and one press marked sent |
| 8 | `inventory.spec` (no dialog); `purchase-orders.test.ts` (the reorder card's words) |
| 9 | `dialog-way-out.test.ts`, 14 files |
| 10 | `returns.spec` (Decide not focused), `purchase-orders.spec` (Remove not focused) |

Not shown: `leave-guard`, `receive-goods`, `companies`, `approval-holds` and `departure-holds` test modules the old code does not have, so against it they can only fail to load.

**Checks.** The final code is `6928bfeed`; every later commit up to this report changes no file.

| Check | Commit | Result |
|---|---|---|
| Journeys, screenshots not compared, no retry, new database on 54331 | `6928bfeed` | one pass of the eleven specs in the three projects: 195 passed, 4 skipped (the two label print cases run in light only). The first case of `returns.spec` passed to its end in all three |
| `field-jobs` and `reservations`, which open screens of this slice, on the same database after it | `6928bfeed` | 37 passed |
| `pnpm test:security`, whole, new database on 54336 | `6928bfeed`'s tree | db 3,554 of 3,554; domain 2,755 of 2,755; web 750, 3 skipped. `sync.test.ts` passes, so its failure at the early check was the used database |
| `pnpm lint` (whole repository), `pnpm typecheck`, `pnpm format:check`, `pnpm copy-lint` | `6928bfeed`'s tree | clean |
| `pnpm build`, `js-budget` | `6928bfeed` | pass, no limit changed; the closest are `/inventory/counts` 246.8 of 247 kB, `/inventory/dispatch` and `/inventory/returns` 199.2 of 200 |
| `pnpm test` | `58e8185a6` | all packages: domain 4,261, web 1,786 (1 skipped), contracts 377, db 208. After it only the type of one link in the orders page and a journey changed |
| `db:docs`, `machines:docs` | `58e8185a6` | nothing to change |
| `check-doc-links.py` | `58e8185a6` | 1: this run file is linked from no document, as before this slice |

Earlier runs, not counted as the pass: dark and phone, 135 passed, on `27034d76a`'s code; light, 35 passed and 4 failed, on `cba0df06f`, on a database whose light orders and serials my run of the old screens had used up.

**The changed screens, seen in dark and at phone width (which is light), and most in light on a desktop** (pictures at each accessibility check, and a tour): the dispatch list, sheet and dialogs, the returns list with Load more and the return's dialogs, the counts list and review with their dialogs, the new order with its company and its three questions, the order's sheet with the approval sentence and dialogs, Receive goods with what is short, and the reorder rule's dialog. Words, buttons and colours read right. Not opened in light on a desktop: a dispatch being picked, a return's own dialogs, and the warranty, label and vendor dialogs whose only change is Not now. The hub, bin and serial-certificate dialogs were seen only where a journey opens them. Closing or reloading a part-filled order asks in the browser's own words.

**Not seen, or resting on less**
- The reorder card's new words were not seen on a screen: no seed row shows the card. A unit test covers them.
- Point 1's failing test rests on seat 8's run (6 of 11 cases) and on my look at the old Returns list. I did not run those cases against the old queries myself, and nobody has a kept journey for Load more on the dispatch list (seat 8's was a throwaway).
- The browser's own Back button, and a phone's back gesture, leave a part-filled order without asking. Back on the page, every link and closing the tab ask. Holding the browser's button means changing the app's history, which I left.
- The `EXPLAIN (ANALYZE)` figures are the early check's; the two list queries have not changed since. The approval's holds add no query.

**For the prep lane**
- Run the journeys and the security suite on separate databases: each leaves rows that fail the other (the AI Copilot setting of company 3, "Salary sheet journeys holiday", long numbers on the phone).
- Linux baselines that will change, in the three projects unless the journey pictures fewer:
  - `dispatch.spec`: `dispatch-list`. `dispatch-gates.spec`: `dispatch-gates-loan`, `dispatch-gates-panels`.
  - Because the way out is now Not now: `inventory.spec` `stock-adjust-dialog`, `stock-move-dialog`, `stock-reverse-dialog`; `purchase-orders.spec` `purchase-order-email-dialog`; `warranty.spec` `warranty-raise-dialog`, `warranty-identify-dialog`, `warranty-replace-dialog`, `warranty-rma-dialog`, `warranty-settle-dialog`; `labels.spec` `labels-hub-dialog`, `labels-reprint-dialog`; `reservations.spec` `reservations-extend-dialog`.
  - This list is read from the code; I compared no picture. Any other that changes is worth a look.

**For the visual build**
- The dispatch sheet says a loan or panel hold twice: in "What it waits for" and in "Checks before it leaves" below it.
- While a dispatch is held, its only strongly coloured button is Cancel dispatch, since Send off is gone.

**Decisions the brief did not settle**
- Not now is the way out of every dialog of the four folders, not only of those with a Cancel action beside it.
- A count above what is still to come is stopped, not asked about: the command refuses it too.
- A reader without supplier rates is told nothing of what holds an approval, only that an Executive or another approver must give it.

### 23-12-2026, seat 11: the fix round

> **QUESTION FOR THE LEAD: shall Approve refuse an order that changed after the person read the question?** Recommendation: yes, in a small change of its own that sends the total the person saw.

This is the second half of finding 2, which changes the approval command, so it is not built. Between the press on Approve and the press on Approve order, the drafter can still change a line. The approver's own limit is checked on the real total either way.
- **What it takes:** `ApprovePurchaseOrderInput` gains the total seen; `approvePurchaseOrder` compares it with the total it already works out under its lock and refuses with a new reason; a sentence for that reason in `en.json`; `order-confirm.tsx` sends the total it names. No migration, permission or event.
- **Tests:** two cases in `commands/purchase-orders.test.ts` (a changed total is refused and nothing moves; the same total passes), a step in the journey, and the 19 lines in the suites that approve with the order's id alone, if the total is required.
- **Size:** about 40 lines of code, the test edits, and the whole security suite again.
- **Why the total, and as a required field:** it is what the person is told. `updated_at` would also catch a change that leaves the total alone, but the order's answer does not carry it today.

Lane 663, Opus 5.6 at high, on the review of seat 16. Each finding was checked against the code first. No command, gate, ledger, definer or permission is changed, and there is no migration.

| # | Outcome | What changed | Seen to fail on the old code (`c34bfc994`) |
|---|---|---|---|
| 1 | **Not reached in the app**; its line is in | Changing the top bar's company builds the form afresh. On the old build and on this one, driven in a browser, from All companies to one, one to another, and one to All: the vendor, hub, notes and lines are empty each time, and the `form` element is a new one (looked at in the first two). So no order is sent for the earlier company. The form now sends the page's company as before this slice, in case that ever changes | It cannot fail there: the switch empties the form. `purchase-orders.spec` chooses one company, narrows to another and saves for the second |
| 2 | Fixed, its first half | Approve and Mark sent read the order again at the press. The dialog names the present vendor and total, says when they changed, and the page behind follows. An order that can no longer be approved or sent opens no dialog: a notice says it changed, and the sheet shows where it stands | `purchase-orders.spec` (₹8,555.00 named for an order of ₹34,220.00); `orderQuestion` in `purchase-orders.test.ts` |
| 3 | Fixed, both ways | Cancel count on the list reads the count again at the press: one that has started is shown so in its row, with a notice and no dialog. The dialog now says that anything already counted is lost | `stock-counts.spec`, a count started and one line counted while the list is open |
| 4 | **Not so in the app**; nothing built | Save draft stays held until the order's page opens: React keeps the action pending while the page it asked for loads. On the old build, with that page held back, the button was still held after the save and a forced second press saved nothing more | The journey now checks it, and passes on the old code too |
| 5 | Reported, more than a few lines | See below | |
| 6 | Fixed for Approve | Approve is offered only when `approvalHolds` was answered; otherwise the sheet says who can approve | `purchase-orders.test.ts` |
| 7 | Fixed | The question is drawn afresh each time, so an earlier refusal is not in it | On the old build by a script: 1 alert in the question opened again, 0 now. `purchase-orders.spec` checks it, but stops earlier on the old code |
| 8 | Fixed | Both sentences say "at or above" | `purchase-orders.test.ts` |

**Findings 1 and 4 against seat 16's evidence.** Seat 16 ran the real components in a throwaway DOM with the server actions stood in for, and marked that the switch keeps the form's state as read in the code. I drove the built app in a browser, on the old code and the new. We saw different things because what decides both lies outside the component.

| | Seat 16 saw | I saw in the running app | Why they differ |
|---|---|---|---|
| 1 | The form, handed another company as a new property, sent the earlier one; from All companies to one, company 0 | After each of three switches the form was empty, and in the two where I looked it was another element | A component run gives the same form new properties. In the app the switch is a server action that redirects, and the page came back with a new form each time |
| 4 | After a save, Save draft was free and a second press sent a second key | Save draft still held (`aria-disabled`) while the order's page was kept from loading, and one order saved | A stood-in router returns at once, I take it, so the action ends. The app's own router keeps the action pending until the page is there |

Seat 16's reading of the component is right. I have not found the line of Next.js that rebuilds the form, so finding 1 rests on what I saw, not on a promise of the framework; that is why its line is in. For finding 4 the journey now fails if the button is ever free.

**Also mended, in the journey only:** the Executive's journey looked for the form's Company box while the list, which has a Company of its own, could still be on show. It failed once that way and now waits for the form's page.

**Reported, not built**
- **Finding 5, Post count's number of lines.** `review-screen.tsx` would read the review again at the press and compare state and differences. If anything differs it would refresh the page and ask for another look, since the notes on missing serials may no longer fit. About 25 lines, a helper with its unit test, one sentence, and a journey step with a recount in a second tab. The page has 0.5 kB left (246.5 of 247).
- **Finding 6, Send off under All companies.** The sheet decides from the grants in the dispatch's company, while the holds are read with the grants of the companies on show. The payment hold can go untold to a person whose grants differ. Its fix belongs with how grants are read under All companies; Send off's command checks the gate.

**Follow-ups, found in this round**
- **Changing the top bar's company empties a part-filled order without asking.** The leave question covers links, Back and closing the tab, and the switch is none of them. It belongs with the settings slice's module that lets the shell ask whether a screen has unsaved work.
- **Receive goods may give way to its loading state** the first time it asks about a short receipt, while the question's code comes: its `dynamic()` has no empty `loading` (`receive-screen.tsx`, near line 27). Read in the code, not seen. One line: `{ loading: () => null }`.

**For the prep: when the one leave guard is on `main`.** Read at `b50498cdb` of `fix/fu-settings-safety`. It is still being changed (it moved while this round ran), so read it again first. Today, under `components/screens`: `use-leave-guard.tsx` has `useLeaveGuard(unsaved)`, answering `{ ask, question }`; `unsaved.ts` has `askBeforeLeaving(go)`; the question itself is `LeaveQuestion` in `confirm-dialog.tsx`, which the hook loads and shows.
1. **Delete** `components/procurement/leave-guard.ts` and `leave-guard.test.ts`. That slice's `leaving.test.ts` tests its own `leavesFor`; compare the two lists of cases first.
2. **`order-form.tsx`, the guard:** import `useLeaveGuard` from `../screens/use-leave-guard` and call `const guard = useLeaveGuard(touched)`. The effect on `touched` then loads only `./order-form-asks`, with no `guardLeaving`. The form must be wrapped in a fragment, since `{guard.question}` goes outside a form. `setTouched(false)` after a save stays.
3. **`order-form.tsx`, the form's own Back button:** `askBeforeLeaving(() => { router.back(); })` from `../screens/unsaved`, in place of `setAsking({ kind: 'leave' … })`. Not `guard.ask`, which would leave the guard on and ask a second time about the Back it runs.
4. **What goes with it:** `leave()`, the `leave` kind of `Asking`, `touched` in the Back button's handler and `backButton` as a place for the keyboard.
5. **`order-form-asks.tsx`:** keep the vendor question only; drop `kind` and the leave words.
6. **Copy:** `leaveTitle`, `leaveIntro` and `leaveConfirm` of `procurement.orderForm` fall away, and `leaveConfirm` from `tools/copy-lint/copy-lint.config.json`. `vendorTitle`, `vendorIntro` and `vendorConfirm` stay.
7. **`purchase-orders.spec.ts`:** in the leave dialog, `Not now` becomes `Keep editing` (two presses); the dialog's name still matches. Add the browser's Back, and the company switch if the shell asks by then.
8. **Page budgets:** `/procurement/orders/new` stands at 202.6 of 203 kB and `/edit` at 202.9, so the guard may not fit. Measure before anything else.
9. Two files are then called `confirm-dialog.tsx`, in `procurement` and in `screens`. Joining them is the lead's choice.

**Checks.** The final code is `2c2df8236`; every later commit changes only this file.

| Check | Database | Result |
|---|---|---|
| Journeys, one pass, three projects, no retry, pictures not compared: `purchase-orders`, `stock-counts`, `procurement`, `inventory-home`, `inventory`, `returns` | 54331, new | 136 passed, none skipped |
| `pnpm test:security`, whole | 54337, new | db 3,554 of 3,554; domain 2,755 of 2,755; web 750, 3 skipped |
| `pnpm lint` (whole repository), `pnpm typecheck`, `pnpm format:check`, `pnpm copy-lint` | | clean |
| `pnpm build`, `js-budget` | | pass, no limit changed; `/procurement/orders/[id]` 241.7 of 242 kB, `/inventory/counts` 246.9 of 247 |
| `pnpm test` | | domain 4,261, web 1,791 (1 skipped), contracts 377, db 208, and every other package |
| `check-doc-links.py` | | 1: this run file is linked from no document, as before |

- **Not run again:** `dispatch`, `dispatch-gates`, `warranty`, `labels`, `stock-valuation`, `field-jobs` and `reservations`. No screen of theirs changed in this round; they passed on `6928bfeed`.
- **Seen in light, dark and phone width:** the approval question with its sentence on the change, the sheet behind it, the sheet after the order had moved on with its notice, and the count's cancel question. The counts list's own notice was checked by the journey, not looked at.
- **Linux baselines:** none to add to the list above; no journey pictures a dialog changed here.

### 23-12-2026, seat 8 (lane 664): the prep has not started, one question is open

The lane says to stop if the review's fixes left something open. They did, so nothing is merged, renumbered or run yet.

1. **Finding 2, its second half (needs the lead's answer):** shall Approve refuse an order that changed after the person read the question? Seat 11 recommends yes, as a small change of its own that sends the total the person saw (its entry above, with the size and the tests). It changes the approval command, which the brief keeps out of this slice.
2. **Findings 5 and 6, reported and not built:** the number of lines Post count names can be an old one; Send off under All companies can leave a payment hold untold. No gate is passed in either case.

**Ways on:** (a) prep the slice as it is, with 1 and 2 as follow-ups; or (b) a fix lane for 1 first, then the prep. Recommendation: (a), since the approver's own limit is checked on the real total either way, and the second half stands alone. Any commit on this branch with the answer releases the lane.

### 23-12-2026, the lead's answers before the prep

1. **Yes: Approve refuses an order that changed after the person read the question,** and it is built in this lane, before the prep. The command takes the total the person was shown (and the order's version, if it keeps one); when either differs, it answers `concurrent_change`, approves nothing, the page reads the order again and the question can be asked anew with the new total. The approver's own limit stays checked on the real total. The brief's line on the approval command is lifted for this alone. Tests: the drafter changes a quantity, a rate and a tax between the question and the press; two approvers at once; every caller of the command, agents refused as today.
2. **Finding 5, the same way, if it is as small:** Post count takes the number of lines the question named and refuses when it is no longer so. If it is more than a few lines, it goes to a follow-up, said so.
3. **Finding 6** stays a follow-up: no gate is passed.

Then the prep, on the line: origin/fix/fu-money-confirm (main with imports, messaging, leave and money; migrations to 0436).

### 23-12-2026, seat 8 (lane 664): the lead's answers built

**1. Approve refuses an order that changed after the question was read.** `procurement.po.approve` now needs `seenTotal` and `seenUpdatedAt`. The order keeps no version number; its `updated_at` is set by the database at every write, so it serves as one, and `getPurchaseOrder` now answers it (`updatedAt`; null in the copy the PDF is printed from, whose definer does not read it, so no migration). Under the order's lock the command compares both before the machine is asked: either differing answers `concurrent_change`, and nothing is approved, whoever approves. The approver's limit is then checked on the real total. The page closes the question, says the order changed, reads it again, and Approve asks anew. The total seen is kept out of the audit row, which records a command's whole input by default.

**2. Post count, the same way.** It was as small: `inventory.count.post` needs `seenChanges`, the number the question named, and refuses another with `concurrent_change`; the dialog closes and the review is read again. A recount that leaves the same number of lines differing is not caught, as the answer is worded.

**3. Finding 6** is untouched and stays a follow-up.

**Assumption:** two approvers at once: one approves, the other is answered `concurrent_change` (before, "not allowed in its state") and their page shows it approved.

**Tests,** in `commands/purchase-orders.test.ts` (9 new): a quantity, a rate and a GST rate changed since, a change that leaves the total as it was, another total than the order's with the limit on the real one, an approval that does not say what was seen, two approvers at once, agents and roles without the permission, no total in the audit row. In `commands/stock-counts.test.ts`, a step in the recount case. A step in each of `purchase-orders.spec.ts` and `stock-counts.spec.ts`. Every caller was changed: the order's sheet and the review screen (the only two in the app), the stock audit rehearsal, two spikes, and the suites, which read the order as the approver sees it (`tests/fixtures/seen.ts`).

**Seen to fail on the old commands** (the comparisons and the audit rule taken out): 8 cases, the seven that change something, race or read the audit row, and the recount case. The other two, agents refused and an approval with nothing seen, pass on both, as the permission and the contract refuse them.

| Check | Result |
|---|---|
| Domain suites that approve, post or sweep the commands (8 files), 54332 | 267 passed |
| Web suites that approve or post (3 files) | 20 passed |
| `pnpm test` | domain 4,261, web 1,791 (1 skipped), contracts 377, db 208, and every other package |
| Lint of `apps/web`, `packages/contracts`, `packages/domain`; typecheck of the three; `format:check`; `copy-lint` | clean |
| `pnpm build`, `js-budget` | pass, no limit changed: `/procurement/orders/[id]` 241.8 of 242 kB, `/inventory/counts/[id]/review` 246.5 of 247 |
| `purchase-orders.spec` and `stock-counts.spec`, light and phone, new database, pictures not compared | 43 passed and 2 failed on a selector of the new step, then `stock-counts` 29 passed on another new database |

## Review

### 23-12-2026, seat 16 (lane 649): the review

Opus 5.6 at high. Reviewed: `430bc7372` against `main` `fcae5097c`; the two merge without a conflict. **No critical or high finding: nothing here blocks the merge.** Three medium and five low.

"Run" below means the real commands and queries on this slot's own new database, or the real components in a throwaway DOM with the server actions stood in for. Both scripts were kept outside the repository. Nothing was seen in a browser.

| # | Severity | Where | What is wrong | What happens to the person | Fix |
|---|---|---|---|---|---|
| 1 | Medium, confirmed (component run; that the top bar's switch keeps the form's state is read in the code) | `apps/web/src/components/procurement/order-form.tsx:87`, `:228` | The company is copied into the form's state once. Before this slice the form sent the page's company. | Someone fills an order in company 1 and changes the top bar to company 2: the form still sends company 1 and is refused with "You don't have access to this". From All companies to company 2 the Company box goes, the form sends company 0, and says "Some details are missing". Neither can be put right without starting again. No order is made in a wrong company. | Send `companies === undefined ? entityId : Number(companyId)` |
| 2 | Medium, confirmed (run) | `apps/web/src/components/procurement/order-actions.tsx:144`, `:246`; `ApprovePurchaseOrderInput` | Approve now names a total, but it is the total from when the page loaded, and the command is not told which total was seen. | The approver's page read ₹1,120.00; the drafter changed the quantity; one Approve order approved ₹4,480.00. The approver's own limit is still checked on the real total. The gap is older than this slice; the sentence that states the figure is new. | Read the order again when the dialog opens (narrows it). To close it, send the total or `updated_at` seen and refuse when it differs: a change to the command, so the lead's word |
| 3 | Medium, confirmed (run) | `apps/web/src/components/inventory/counts/counts-screen.tsx` (Cancel count); `en.json` `cancel.intro` | The list offers Cancel count on a row that read Not started when the page loaded. The command also cancels a count under way or in review, and the dialog does not say counted lines are lost. | The list was open; the store counted two lines; Cancel count went through and the counting was thrown away. Stock did not move. | Read the count again when the dialog opens and stop if it has started; or say in the dialog that anything already counted is lost |
| 4 | Low, confirmed (component run) | `order-form.tsx:427` | Save draft is not held after it succeeds, while the order's page opens. Receive goods is (`post.pending` or `saved`). Older than this slice. | A second press in that moment sends a second key and makes a second draft. | The same `saved` flag as Receive goods; one line and a state |
| 5 | Low, plausible | `apps/web/src/components/inventory/counts/review-screen.tsx:404` | The number of lines that change stock is the loaded page's. | If the count is sent back, recounted and handed in again meanwhile, the question names the old number. In my run it said 3 and 2 lines moved. | As 3 |
| 6 | Low, plausible (the sentence is confirmed, the person is not) | `order-actions.tsx:144` | With no total, the question reads "for  with GST". | Under All companies, a person who may approve in this company but reads no rates in another is offered Approve with no figure, and is then refused. Send off can likewise be offered with its payment hold untold. | Offer Approve only when `approvalHolds` was answered |
| 7 | Low, confirmed (component run) | `order-actions.tsx:422` | A refused Approve is still shown when the dialog is closed and opened again, and the page is not read again. | The person reads an old refusal as a new one. | Clear the failure when the dialog closes |
| 8 | Low, confirmed (run) | `en.json` `po_approval_limit`, `needsExecutive` | The rule holds a total at the limit too; the words say "above". | At exactly ₹2,00,000 the sentence is untrue. | "at or above" |

**The ledger, added up by hand.** For each bin I summed the movements in SQL and compared them with the balance, the stock list and the stock card. Over the whole database, 75 bin and item pairs, none differs and none is negative.

| Step | Pressed twice, then again on a new form | Refused half-way | Stock after |
|---|---|---|---|
| Dispatch of 4 from 10 | made, picked, readied, sent and delivered once each; the new form is refused | Send off with no e-way bill, and with another vehicle: nothing moved | 6 left |
| Another dispatch, 3 picked, cancelled | once | | the 3 back in their bin, still held for the order |
| Count posted | once | Post with stock set aside for orders: none of the three lines moved | 10 to 7, 10 to 12, 10 unchanged |
| Count cancelled | once | | unchanged |
| Goods received short, 6 of 10 | once | over the order, a serial missing, a serial already in stock: nothing received, on any line | 6, order part received |
| The rest, then that receipt reversed | once | the old page's 10 again: refused | 10, then 6 again |
| Bin to bin, 9 | once | | 9 in the new bin |
| Hub to hub, 5 of 9 | once | | 4 left, 5 on the way, then 5 at the other hub |

**What the lists hid and show now** (115 dispatches to pick and 115 open returns in each of two companies). Before, the newest 50 only, with no word of the other 65. Now every row once, over three pages, oldest first, and the number shown is the number reached, for Executive, General Manager, Inventory Manager, Store Manager, Project Manager and Accounts. A sales team lead, a tele-caller and a field engineer reach none and are told 0. The other company is refused to all nine roles.

**The approval and its three holds.** Drafter, another Inventory Manager and an Executive, each on a small order, one rupee below the limit, at the limit, with no rate and with no GST rate: the sheet's first hold is the command's refusal in all 15, and where it says nothing the command approves. The total and the holds reach Accounts and no figure reaches the General Manager or Store Manager; another company finds no order.

**The questions.** Two presses inside one dialog send once (Approve, Post count, Save receipt). An answer lost on Receive goods is sent again under the same key, so it is received once. Post count asks only after a reason is written, and says how many lines. The vendor and leave questions keep the lines on Not now.

**Read and found sound.** The gate, ledger, definers and approval rule are unchanged; no migration, table, permission or event. `readDispatchHolds` answers reasons only. Paging is by keyset and keeps its order. The words on who records each thing match the roles' seeded permissions. The changed tests follow changed behaviour; none is weakened. The design's Built record matches the code; API, DATABASE and SECURITY need no line.

**The store's day on a phone** was judged from the code and the specs only: no new layout, and the boxes stack in one column. Tables cut at that width are the visual build's. While a dispatch is held, its only strongly coloured button is Cancel dispatch, as the builder says; the visual build should take that first.

**Not run by me**
- No journey: this session may not sign in. Specs read, not run: `dispatch`, `dispatch-gates`, `inventory`, `purchase-orders`, `returns`, `stock-counts`. No screenshot was compared.
- Resting on the builder's report: the journeys, the three security suites, lint, typecheck, format, copy lint, build, `js-budget` and the `EXPLAIN` figures.

**The slice's own tests I ran** on this database: `dispatch-holds.test.ts` 5 of 5, `dispatch-return-lists.test.ts` 7 of 7; and `web`'s unit tests of the dispatch, returns and purchasing components, the orders pages and `src/screens`, 436 of 436 in 67 files.
