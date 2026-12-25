# fu-seen-buying: purchasing's and the imports' forms do what they showed

**Slice:** a follow-up of `fix/fu-read-then-done`. **Branch:** `fix/fu-seen-buying`, from `join/two`, which holds the areas joined so far and `feat/vs-buying`. **Tier:** B, one review by a seat that built none of it. **Model:** Opus 5.6 at high.

## Why
Part one gave each command `seen` and left it optional where the area's screens were still being drawn (`WAITS['feat/vs-buying']` in `packages/domain/src/command/as-read-list.test.ts`). Those screens stand now.

## What to do
1. Each command of that list: its form sends what it showed, `seen` is required (or optional with its line in `ALSO_WITHOUT_A_PAGE`, where it also runs with no page), and the line moves to `ASKS`.
2. **The preferred vendor:** marking one takes the mark from another. The form shows who has it now and sends it; `ItemVendorAsRead` holds it, so nobody takes a mark a colleague moved meanwhile without being told.
3. **Rates of a draft whose writer may not read them:** the command keeps the rate of a line whose item and vendor stay, and the trail says that rates were kept. A changed line has none, as now. The person is never told a rate.
4. *Add it* beside an item only a quote names: held to a code or a mark a colleague gave meanwhile.
5. `fix/fu-seen-areas` (seat 9) does the same for prices and projects: read its report for the way it is said on a page, and touch none of its files but the list, where each takes its own lines.

## Done when
- Each command has the test of two people on two connections, in both orders, seen to fail before; a refused press writes nothing.
- The form says what changed, by whom where the page may say so, keeps what was typed, and the next press goes through. One journey for purchasing and one for an import, in three projects.
- No page limit is raised: the order's forms stand 0.2 and 0.3 kB under theirs, so what is asked comes when it is asked for.
- `report: fu-seen-buying done`, with what did not run.

## Report

### 25-12-2026, the lead: the order's two forms need room first

On `join/two` with everything joined, `/procurement/orders/[id]/edit` weighs **188.1 kB over its limit of 188**; a new order stands just under. No limit is raised. So before anything else on this branch, one commit of its own (`perf(web): …`) that brings both forms at least 0.8 kB under, and then what this slice adds stays inside it. You know these pages: what is wrong in a line, what is sent and the reading of a typed number belong to the lines' own part, which is fetched anyway; what only a new order needs should not reach the draft's page. Push that commit as soon as it stands and passes its tests: the lead takes it into `join/two` at once.

### 25-12-2026, seat 17, in the cloud: built

**For the lead first**
- **The room in the order's two forms is one commit, `63ec0ca95`** (`perf(web): a purchase order's two forms weigh 1.4 kB less`). Its parent is the start of this branch, nothing of the slice is in it, and it merges into `join/two` without a conflict: take it at once. With this whole slice on top a draft's form is **186.8 of 188 kB** and a new order's **186.6 of 188** (188.2 and 188.0 before it). The person's page, 210.2 of 210 on the join before, is 209.5. What is wrong in a line, what it sends and the reading of a typed number come with the lines' part (`order-line-rules.ts`), and a failure's sentence stands in `form-error.tsx`, as `feat/vs-assistants` and `feat/vs-customers` already have it: keep one of the three.
- **One command stays in `WAITS`: `procurement.reorder_rule.set`.** Its screen is drawn by `feat/vs-stock` and `feat/vs-returns` (`components/inventory/level-dialogs.tsx`), not by purchasing. Whoever ends that area sends `seen: {reorderLevel, reorderQty}`, makes it required and moves the line.
- **There is a migration**, `0495_fu_seen_buying_rates_kept.sql`, with one definer. It was needed: somebody who may not read supplier rates can neither read nor write one, so only the database can keep them.
- **One case of the whole suite failed, and not by this slice:** `hr-settings.test.ts`, the people without a shift. The base counts by `employees.active`; `join/two` has the mend since (`360301992`, `4b87cb68b`).

**What was built**

| Point | Now |
|---|---|
| 1 | `seen` is required for changing and cancelling an order, an item's vendor, matching an import and adding its rows. For a vendor and its people it stays optional, since an import and its undo run them with no page (`ALSO_WITHOUT_A_PAGE`). Nine lines moved to `ASKS`, `procurement.grn.post` with them, whose form sent it already. A page that sends nothing, or another form of it, is asked to refresh, and nothing is written |
| 2 | *Add an item* says who the item is bought from first once it is chosen, and sends it. A mark a colleague moved is told with both names, and only a press that takes the mark is held to it. Changes of one item's vendors take turns under the item's lock, a first link too, which has no row to lock |
| 3 | `app.po_lines_replace()` keeps the rate of each line whose item stays in the same purchase unit, its amount made again from the new quantity. The trail says that rates were kept (`poRatesKept`), never which; the person is told neither a rate nor that one exists |
| 4 | *Add it* and *Take off the list* send what the page showed of the pair; a code or a mark given meanwhile is told beside the item, and the page is read again |

- **The forms.** A refused draft, vendor or list of people says what changed, by whom and when. A box nobody wrote in follows the colleague, one a person wrote in stays, a line or a person taken off here stays off, and the next press is of what is shown. The cancel question names the order's place in the page's own words (*To approve*, *To send*). An import's columns say which details are matched another way; of an import nobody had matched yet, against what the page had guessed. *Add the rows* counts again and asks about the rows there are now.
- **Files.** Contracts `procurement/orders.ts`, `procurement/vendors.ts`, `commands/imports/jobs.ts`; domain `procurement/orders.ts`, `po-shared.ts`, `vendor-links.ts`, `imports/map-job.ts`, `commit-job.ts`, `queries/procurement/vendor-read.ts`, `vendor-queries.ts`; web `order-form.tsx`, `order-lines.tsx`, `order-start.tsx`, `order-moved.tsx`, `order-questions.tsx`, `order-tasks.tsx`, `vendor-form.tsx`, `vendor-links-form.tsx`, `vendor-tasks.tsx`, `link-moved.tsx`, `match-step.tsx`, `check-step.tsx`, `adding-step.tsx`, `mapping-facts.ts`, `use-as-read.ts` and, under `screens/`, `order-moved.ts`, `order-line-rules.ts`, `vendor-people.ts`, `import-wizard.ts`. All callers are mended: the suites, the load tool, the spike, the agents' refusals. The documents are 05, 07, the phase 3 design and the generated data dictionary.

**Tests**
- `packages/domain/tests/commands/buying-seen.test.ts`, 52 cases: two people on two connections, in both orders, the first change open, committed and taken back; a refused press writes nothing (the record, its events, its trail and the numbers); the same press sent twice is answered, not refused; the four cases of the mark; the kept rates.
- **Seen to fail before:** without the check 17 of the 52 fail (each "waits and is told", in both orders, the import's and the mark's); without the item's lock 2 (the first link, both orders); with a definer that keeps no rate 3.
- The database's own cases of the definer: who may call it, another company, an order that is no draft, an item that cannot be bought (`purchase-orders.test.ts`, `phase3-isolation.test.ts`, `right-deciders.test.ts`).
- Web: `seen-forms.test.tsx` 9, `import-seen.test.tsx` 3, `order-moved.test.ts` 8, `vendor-people.test.ts` 3 are new; more in `import-wizard`, `order-draft` and `audit`.
- Journeys, two new: *two people on one order* (a draft, then the cancel question) and *two people on one import* (the columns, then *Add the rows*).

**`EXPLAIN (ANALYZE)`** as `app_reader`, 40,000 links of 5,000 items and 400 vendors: the pair by `item_vendors_item_vendor_unique`, 4 buffers, 0.09 ms; the preferred vendor by `item_vendors_one_preferred` and `vendors_pkey`, 6 buffers, 0.13 ms. No list or search is new.

**Checks**

| Check | Answer |
|---|---|
| `test:security` whole, on the untouched `postgres`, final migrations, before any seed | db 4,039 passed; domain 4,662 passed, 1 failed (above); web 1,066 passed, 3 skipped. Its first run stopped at the db's `right-deciders.test.ts`, whose list lacked the new definer; mended, and the whole run again. After it only suites' types, web's `mapping-facts.ts` and `match-step.tsx` and journeys changed; the four domain suites touched ran again on a copy: 203 passed |
| Typecheck, all twelve | exit 0; `web` and `domain` again on their last code |
| Lint | the whole run stopped twice at a part with errors (seven parts, one after another); mended, and every part since passed, the last ones run by themselves with the script's own arguments. Not one unbroken `pnpm lint` |
| `format:check`, `copy-lint` | exit 0 |
| Unit tests, all workspaces | exit 0: domain 4,816, web 4,589 (1 skipped), contracts 398, ui 306, db 250, tokens 218, tally connector 151 (1 skipped), voice agent 72, voice 51, copy-lint 20. The imports' folder again on the last code: 127 |
| Build, `js-budget` | pass, every page inside, no limit raised |
| Journeys, `purchase-orders`, `procurement`, `imports`, `returns`, `error-words`, `leave-guard`, three projects, after a seed, pictures not compared | 177 passed, 2 flaky (below), 3 failed: the import's new journey in each project, whose file named no kind of site. Mended: it passed in all three |
| The first three again, on the last code and the same database | 100 passed, both new journeys in each project; 6 failed: *sends an approved order by email* and *receives the sent order*, in each project. They use up a seeded order, and the first run, where they passed, had sent and received them (read in the database); another seed does not bring them back |
| `catalogue`, `uat`, `profile`, `public`, `settings-safety`, `shell`, `home`, three projects, on the same database | 414 passed, 6 failed: Home's two counts of late projects, in each project. The whole suite before had left more than the 50 a list shows at once (61). Not run on a fresh database |
| `db:docs` | made again |
| `check-doc-links.py` | 3 bad links, the same as before, none here |

**Looked at** on the built app at 1280, 400 and 320 px, light and dark, and with double text at 1280 and 400 px: every notice, with no accessibility finding and no notice wider than its page, the keyboard on the notice each time. One thing is the import page's own and stands there before any press: 4 px over at 400 px with double text.

**Pictures:** none compared. No committed Linux picture should change: every new part shows only after a refused press, and none is of *Add an item* or a question.

**What did not run:** the Linux pictures; the other areas' journeys; the field app's and the agents' live checks.

**Decisions I took**
- A changed line of point 3 is one of another item, or bought in another pack since; another quantity keeps its rate.
- The import's question reads its counts again and changes its own title, so nobody agrees to a number that is gone.
- A page of an older form is refused with *refresh*, not as a wrong entry.
- Home no longer says that an order of an archived vendor may be decided: `queries/home/goods.ts` lacked `vendorActive`, a miss of the base that failed the typecheck.

**Found, and left**
- `order-lines.tsx` writes a quote's rate with `formatRupees()`, which fails for one of three or four decimals.
- `procurement.spec.ts`, *changes a vendor, adds a quote…*: passed at its second try in two projects, because the quote's form opened before the item stood on the page. `join/two` has the mend (`ee60fd698`).

**Who else changes the same**
- `feat/vs-home-work` (`imports/jobs.ts`, `commit-job.ts` in `commitImportBatch`, most of the purchasing and import components, `failure.tsx`); `feat/vs-settings` (`vendor-form.tsx`, `procurement/vendors.ts`, `held-command.ts`, the list); `feat/vs-stock` and `feat/vs-returns` (`vendor-queries.ts`, `reader-parity`, `phase3-isolation`); `fix/fu-commas`, `fix/fu-other-person` and `fix/fu-two-tabs` (purchasing's and the imports' components, `en.json`); `fix/fu-seen-areas` (the list, `command-inputs.ts`, documents 05 and 07; its helper is `as-shown.ts`, mine `shown-now.ts`). No other branch changes one of these commands' `seen`.

**Skills:** `add-command`.

### 25-12-2026, 17:30, the lead: read; the join now, two reviews beside it

The definer that keeps the rates is the find of this slice. The room in the forms is in `join/two` already. Take `origin/join/two` in by one merge commit (`187def5d7` or later); ten files clash, few with thought:
- `queries/home/goods.ts`: the archived vendor is mended there too; keep one. `form-error.tsx` stands there in one copy.
- **`procurement.reorder_rule.set`:** Stock is in `join/two` (`components/inventory/level-dialogs.tsx`), so its line leaves WAITS here: the dialog sends `seen: {reorderLevel, reorderQty}`, required, with the test of two people.
- your migration moves behind the last one there; no other writes `app.po_lines_replace()`. Your `shown-now.ts` and `as-shown.ts` of `fix/fu-seen-areas`: whichever comes second keeps one.
- **`formatRupees()` on a rate of three or four decimals** (`order-lines.tsx`): mend it here, with `rupeesOfRate()` as Stock has it.
- Send the reviews' findings through the same round. `report: fu-seen-buying joined`. No limit is raised.

### 25-12-2026, 17:59, the lead: seat 11's first findings, into the same round

Seat 11 is still writing; what stands so far is ruled, so that seat 17 does not wait. All in this branch, before or after the join as it falls:

1. **1, high:** the unit and its factor belong to what the page showed: `seen` holds them for each line, a line whose item is bought in another pack since is told ("was 10 pieces, is now bought in sets of 6"), and it is written only as the person then says. `writeLines()` lets a rate go with the unit, as `app.po_lines_replace()` does, and says that the rate is to be typed again. The same where the unit changed **before** the form was opened: the line shows the pack it was ordered in beside today's. Look at the other places that turn a typed quantity into packs: the receipt, a vendor's quote, the reorder draft. Say which hold and mend those that do not.
2. **2 and 3** as proposed; for 3 the form goes on when the matching now is the one it sends.
3. **4, 5, 6** as proposed: they are small, and each says something untrue.
4. **7** is the whole app's. `feat/vs-sales` brings the cure for a lost answer (`record-watch`, `use-press`); the rest of the forms follow it in a slice of its own, not here.

### 25-12-2026, seat 17, in the cloud: joined with `join/two`, both reviews' findings mended

**`join/two` was taken in at `187def5d7`, by one merge commit, `85588e27c`.** No other branch was merged but this one's own reviews.

**What was compared at the join**
- `en.json` by its keys: 13 of ours added, none lost. `order-form.tsx` is ours. `queries/home/goods.ts`, `form-error.tsx`, `failure.tsx` and `form.tsx` stand in one copy, `join/two`'s. `vendor-queries.ts` holds both sides' reads; documents 05 and 07 both sides' lines; the data dictionary is made again. The list of commands holds both sides, and `procurement.reorder_rule.set` left `WAITS`.
- `shown-now.ts` falls through to `join/two`'s `schedule-shown.ts`. `fix/fu-seen-areas` was not in `join/two` at that commit, and is by now: the next take keeps one of `shown-now.ts` and its `as-shown.ts`.
- The migration `0495` is `0511` now, and `0512` is new. None of `0495` to `0510` there writes `app.po_lines_replace()` or `app.reorder_draft_po()`, or changes a check of `po_lines`, `po_line_rates`, `purchase_orders` or `vendor_quotes`. The lockfile is unchanged.
- One clash that no conflict showed: a GSTIN left out of a vendor's save stays (`procurement/vendors.ts` there), while this form compared with the page as it opened. A GSTIN typed back over a colleague's was dropped. Mended: it compares with what was last told.
- Two misses of `join/two` itself: `command-inputs.ts` had no `seen` for `knowledge.playbook.edit` and `knowledge.transcript.correct`, which failed 19 cases of `agent-refusals.test.ts`. Mended here.

**The lead's own points**
- *Set a reorder level* sends `seen: {reorderLevel, reorderQty}`, required, held under a lock that also covers a first level, which has no row. Two people in both orders, and a journey.
- A quote's rate of three or four decimals is said to the paisa (`rupeesOfRate()`), as in Stock. To know: the other purchasing pages say the third and fourth decimal (`formatRate()`), so one rate can read `₹41.35` here and `₹41.3456` there.

**Seat 11's findings**

| # | Answer |
|---|---|
| 1, high | **Mended.** `seen` holds the pack of each line and how each item is bought now (`packs`), for a new order too. An item bought in another pack since is told ("10 metres at ₹68.00", now "… Now bought in sets, 6 in each"), its boxes are empty again and say what stood in them; nothing typed for one pack is saved for another. The same when the pack moved before the form was opened. A kept rate and a vendor's quote count only in their own pack. The trail names the items (`poPacksChanged`) |
| 1, the other places | **The receipt holds:** it counts by the order line's own pack. **A vendor's quote did not:** it kept no pack, so each old quote changed its meaning with the item. `0512` keeps it, the form is held to it, the vendor's page and the comparison say when a quote is for another pack, and such a quote is never the lowest, nor offered on an order. **The reorder draft had a small gap** between two statements: it is written in the pack its shortfall was worked out in |
| 2 | Mended: the day's box is made anew each time it follows |
| 3 | Mended: the same matching goes on without a question |
| 4 | Mended: a question closed after a refusal reads the page again, for an order and an import |
| 5 | Mended: an order that can no longer be changed or cancelled says that, and asks for no press |
| 6 | Mended: the line says what its rate was, and to enter it again |
| 7 | Not here, as ruled |
| 8, high | **Mended:** the number of rows that may already be on the list is part of what the question showed (`suggested`) |
| 9 | Mended: a number alone is no longer the same person; it takes the email address or the role too |
| 10 | Mended: told that this vendor has the mark, the form takes it from nobody |
| 11 | Mended: a PAN that is not the one inside the GSTIN is asked about, never dropped |
| 12 | Mended: the hub the draft was moved to is offered |
| 13 | Mended: the keyboard goes to the new page's own button, or to the page |
| 14 | Mended: a check with another count, and one with other likenesses, each with the same matching. The hub's guard was a second one for a case that cannot come about any more, and is gone |
| Cancelling holds the order's place only | **For the lead**, as the review says; left as it is |

**Seat 2's findings**

| # | Answer |
|---|---|
| 1, high | **Mended in the definer:** a kept rate whose amount has no room is left out, so no quantity is refused where a rate stands. Four drafts, with no rate, `0.0001`, `1000.01` and `9999999999.9999`, give one same answer and one same trail |
| 2 | Mended: `poRatesUnseen` stands on every change of lines by somebody who may not read rates, whether a rate stood or not; `poRatesKept` is gone |
| 3 | Mended: `poPacksChanged` in the trail names the items, and the draft says beside the line, only to who reads rates, that its rate is to be entered again. The trail does not say that a rate went with the pack, since that would tell its reader that there was one |
| 4 | Mended: a reader's kept rate goes with its pack |
| 5 | Mended: who entered a kept rate stays |
| 6 | No change needed, as the review says |
| 7 | Mended: quantities, factors and rates come whole through the masker, for orders and quotes |
| 8, high, older than this slice | **Not mended here, and it should not wait long.** A supplier list's rows need the row policy an opening stock has (`import_rows_opening_cost`, `files_opening_cost`), which is a migration of its own; the review gives it to a slice of its own too |
| 9 | Mended: the draft's form shows rate boxes only where the order was read with its rates, so all three go by the same rights |
| 10, 11 | **For the lead and the owner,** as the review says; not of this slice |

**The new tests were seen to fail before.** `buying-seen.test.ts` has 76 cases: without the check 28 fail, without the lock 4, with the definers as they were 2 (one more case failed each time and is not counted, as it was itself wrong then and is mended since; and the reorder draft's own in the database's suite). Then 31 mends were taken out one at a time, 9 in the commands and 22 in the web app: each failed a test. One was missed at first because the planted fault changed nothing; planted properly, it is noticed.

**Checks**

| Check | Answer |
|---|---|
| `pnpm test:security` whole, on the untouched `postgres`, final migrations, before any seed (`17d8730e1`; only web's files changed after it) | **It failed, by cases that are `187def5d7`'s own.** db 4,068 passed. domain 5,055 passed, 14 failed and one unhandled error, in nine files this slice does not touch (`handover`, `knowledge-audio`, `playbook`, `playbook-check`, `teams`, `teams-work`, `inbox-reads`, `order-views`, `shared-writes`). Those nine files on the code of `187def5d7` alone, on a database of its own: the same 14 and the same error. web did not start in that run, which stops at a failure; by itself, on the same database after it: 1,110 passed, 3 skipped |
| Typecheck, all twelve | exit 0; `web` again on the last code |
| `pnpm lint`, whole and unbroken; `format:check`; `copy-lint` | exit 0. After it only `inventory.spec.ts` changed: `apps/web/e2e` and `format:check` again, exit 0 |
| Unit tests, all workspaces | exit 0: domain 4,875, web 5,209 (1 skipped), contracts 403, ui 309, db 259, tokens 218, tally connector 151 (1 skipped), voice agent 72, voice 51, copy-lint 20 |
| Build, `js-budget` | pass, every page inside, no limit raised: a draft 187.0 of 188 kB, a new order 186.8 of 188 |
| Journeys, three projects, each line on a database of its own, pictures not compared | `procurement` 55 passed, twice; `purchase-orders`, which holds receiving, 55; `inventory` 61, twice; `home` 79; `imports` 52; `inventory-home`, `returns`, `error-words`, `leave-guard` 122 and 2 skipped; `catalogue`, `labels`, `warranty` 85 and 6 skipped. The last four lines ran on `17d8730e1` |
| `db:generate`, `db:docs` | no change; made again |
| `check-doc-links.py` | 2 bad links, in two other run files |

**What the journeys found, both mended:** a rate typed just after an item was searched for was taken away when the item's pack arrived (`quote-form.tsx`, mine, now with a test); and two journeys set a level of one item at the same time (`inventory.spec.ts`, they take turns now).

**What did not run:** the Linux pictures, the other areas' journeys, the live checks of the agents and the field app. No committed picture should change.

**`EXPLAIN (ANALYZE)`** as `app_reader`, 5,000 items, 400 vendors, 80,000 quotes: the comparison's first page 4.4 ms, 2,364 buffers, each item by `vendor_quotes_item_idx`; one item's rates 0.1 ms, 19 buffers, by the same index (all 16 quotes of that item had ended, so it answered none). No index is new.

**Decisions I took**
- Quotes recorded before `0512` take the pack the catalogue has on the day it runs, which is what each of them says until now. `updated_at` stays. Tried on a copy with two older quotes.
- No lock on the item: who writes orders may not lock a catalogue row. An order and a change of the pack at once: the order is what its page said, whoever is first (proved in both orders).
- `suggested` is a number, not a mark over the rows: the notice can say it. Two checks with the same number of other likenesses are not told apart.
- An empty hub (the draft's own was no longer in use) follows a colleague who gives another.
- The load seed reads the number through `suggestedRows()` in `commit-job.ts`, so CI's list of its files needs no change.
- No journey changes a pack: it would have to add an item, which the catalogue's pictures would show. It was walked once by a script instead, at 1280 and 400 px: a new order, a draft, a draft opened after, a quote, the vendor's page and the comparison, with no accessibility finding.

**Skills:** none loaded this round; `add-command` in the round before.

**Where it stands**
- **Built and checked:** all of it, on this branch, last code `231e25d15`. Both reviews stand on the branch in their final form, and every finding has its answer above; seat 2's 8, 10 and 11 are left to others.
- **Not ready to go into `join/two` as it is now.** It went on by more than 1,500 commits after `187def5d7` and has its own `0511` to `0525`. A trial merge with `b80598ef2`, not kept, clashes in 14 files: `en.json`; `check-step.tsx`, `match-step.tsx`, `sent-back.tsx`, `order-form.tsx`, `quote-form.tsx`; document 07 and the data dictionary; the journal and the two snapshots; `as-read-list.test.ts` and the domain's `phase3-isolation.test.ts`. The two migrations move behind the last one there (none there writes the two definers), and `fix/fu-seen-areas` is in it by now, so `shown-now.ts` folds into `as-shown.ts`. Only one take of `join/two` was asked of this round, so no second one was made.
- **Next step:** that next take of `join/two`; and a slice for seat 2's finding 8.

## Review

### 25-12-2026, seat 11 (lane 1180): two people on the built app, at `364d311fa`

**Verdict: not yet. Two high findings block: 1 (the buying unit) and 8 (customers added twice). The lead's ruling of 17:59 came before 8 to 14: 8 is high and 9 and 14 are medium, so they need a look before seat 17 closes the round.** With those mended, and the rest as ruled, nothing here stands against the merge: two people on one draft, one vendor or one import are told, keep what they typed, and go on.

Run: driven on the built app (port 3032, its own new database), one browser context for each person, the rows read after each press. Read: from the code alone. At 1280 and 400 px, light; the notice also at 320 px, with double text at 400 px, and dark.

Pictures are in this seat's scratchpad, `seen-buying-review/shots`, and go with its VM.

**Findings**

1. **High, run. An item's buying unit changed in the catalogue changes what a draft orders, with no word to anybody** (`orders.ts` `updatePurchaseOrder`, `po-shared.ts` `writeLines`, `contracts/procurement/orders.ts`). All through the pages; the Executive changes the item in the catalogue's own form (*Bought in: Set*, *How much one bought unit holds: 6*). That form saves with no word that an open draft has the item (`Journey pump 5 HP is saved.`). Three cases, each on a draft of 10 pieces at 500:
   - **While the form stands open.** The form shows *10 pieces*, *500 each*. The Inventory Manager writes a note and saves: no notice. Row before `10 nos @500`, after `10.000 set @500.0000`; the order's page then says *10 sets, ₹500.00*. Sixty pumps where the page said ten, at the rate of one. The trail names the note alone: neither the unit nor the quantity.
   - **With nobody else about.** The unit changed first, the draft opened after: the form still shows *10 pieces*, *500 each*, since it shows the line's own unit. A plain save with nothing written makes the same `10.000 set @500.0000`.
   - **A writer who reads no rates.** The same silence: `10.000 set`, and the rate is gone (the definer lets it go for another pack, as decided). Neither the person nor the trail is told either.
   **On `origin/main`:** the same, read: `writeLines()` there writes the item's unit of now and keeps a reader's rate by the item alone. So this slice did not bring it. It does leave it: `seen` holds an item, its quantity and its rate, not its unit, and the slice's own decision (*a changed line is one bought in another pack since*) is held by `app.po_lines_replace()` only, not for whoever reads rates. Mend: the unit of each line in `PurchaseOrderAsRead`, held against the item's unit now, told as any other change (*10 pieces*, now *sets*), and a reader's rate kept only in the same unit and pack.
2. **Medium, run. The day's box shows one day and the save writes another** (`order-form.tsx`, `key={expected.from}` of `DateInput`; `order-moved.ts` `followed`). A draft with no day; the Inventory Manager types 30-12-2026 and the Executive saves the same day; told, not yet pressed; the Executive takes the day off again; told *30-12-2026, now Not set*. The box still shows 30-12-2026, and the next press writes `expected_at null`. The box is made anew only when `from` differs, and it was empty before and after. Mend: a new key each time the box follows.
3. **Medium, run. Two people who accept the same guessed columns: the second is told that something changed, and nothing is listed** (`match-step.tsx`, `onFailed`). Both open a new file, the Executive presses *Check the rows*, then the General Manager: *This changed while it was open on your screen … Read what is new*, and no line under it, since the matching is the one on the page. A needless question with nothing to read. Mend: where the matching now is what this form sends, go on with it, or say that it is matched the same way.
4. **Low, run. After a told change the page behind keeps the old standing** (`order-tasks.tsx`, `close`; `check-step.tsx`, `AddQuestion`). Told *Now: On its way*, *Keep the order*: the page still says *To approve* and *This order waits for approval*. The same after an import a colleague added or threw away: *Nothing is added yet* and *Add 2 customers* stay. Mend: read the page again whenever a question that was refused is closed.
5. **Low, run. The notice asks for a press that cannot pass.** A draft changed and then approved, an order a colleague cancelled, or one with goods in since (*Partly received*, which can only be closed): *press the button again if it is still right*, and that press answers *This purchase order cannot do that now*. Nothing is written. Mend: `readMoved()` and the cancel question know the state; say that it can no longer be changed.
6. **Low, run. A line I wrote in that a colleague took off stays, and its rate goes blank without a word.** Quantity 150 typed, the line's 72.50 never touched: after the notice the line stands with an empty rate, and the save writes it with none. The notice says only that the line is *Not on the order*.
7. **Low, run, of the whole app and not of this slice. A save whose answer was lost, then one more box typed:** *This form was already sent with different details. Refresh the page and try again*, at every press, and the refresh loses what was typed.

8. **High, run. Customers a colleague's re-check found to be on the list already are added twice, with no word to the one who presses** (`contracts/commands/imports/jobs.ts` `ImportCheckAsRead`, `commit-job.ts`). The General Manager's question stands: *Add 2 customers? Every row of the file is added.* Another file brings the same two names and village onto the list. The Executive presses *Check the rows* on the first import with the same matching: their page says *On the list already? 2*, *Look at each one first, so that nothing is entered twice* (picture `m7ex-1280.png`). The General Manager presses *Add 2 customers*: both go in, no notice. Rows: both `committed`, each with `dedupe_json.existing` naming the customer of the same name and village; the names stand twice. Without the re-check `rowsMatchedSince()` would have sent the rows back; the re-check writes the likenesses into the rows, so they are no longer news, and `seen` holds the count of ready rows (2 and 2) and the matching (the same) only. Mend: the number of likenesses the question showed (`suggested`) as a fact of `ImportCheckAsRead`; better a mark over the ready rows and their likenesses.

9. **Medium, run. What was typed about one person is written on another** (`vendor-people.ts`, `placeOf`). The vendor's one person is Ramesh Jain with the shop's number. The Inventory Manager gives him an email address and *Owner, call after 5*. The Executive puts Vikas Soni in his place, on the same number. After the notice the form holds `Vikas Soni, Owner, call after 5, +91 98290 11111, ramesh@x.in`, and the next press writes that: Ramesh's email on Vikas, who is then offered as the person an order is emailed to (read). The two are taken for one because a number is alike, and a shop's people share one number. The notice lists both lists, but not that the boxes moved to another person. Mend: another name with the same number is the same person only where the email or the role is alike too; else what was written stays as a person of its own.
10. **Low, run. A mark the colleague gave this same vendor is told twice, with a sentence that is not so** (`vendor-links-form.tsx`, `ItemLinkDialog`). The Executive adds the item to this vendor first, marked, code EX-9. Told; the tick and the code follow, and under the tick stands *B is the first choice for it now. Tick this to buy it here first instead*, though it is ticked and B has it no more. The next press is refused again (*First choice: B, now A*), and then the line says *A is the first choice for it now. Tick this to buy it here first instead* on A's own form. The third press passes. Mend: read who has the mark again when a refusal says the link itself moved, and say nothing of another vendor where this one has it.
11. **Low, run. A PAN typed here is dropped without a word when a colleague gave a GSTIN** (`vendor-form.tsx`). The box says `ABCDE1234F` at the press, the row has `AAACR5055K`. The notice does show the PAN of now. The form drops a typed PAN beside a GSTIN in any case; here it was not the person who gave the GSTIN.

12. **Low, run. A draft moved to a hub that is new since the page was opened cannot be kept there.** Told *Deliver to: Journey godown, now Review godown*; the box then says *Choose a hub*, and Review godown is not among those offered. The person can only move the order back or lose what they typed. Mend: the hubs read again with the order, or the order's own hub added to the list.

13. **Low, run. After a told change of an import, *Not yet* leaves the keyboard nowhere.** The page is read again and made anew, so the button the focus should return to is gone and the focus is on the page's body (computer and phone). Mend: the focus to the new page's own button.

14. **Medium, run. Nothing notices when the count of ready rows is no longer held** (`buying-seen.test.ts`, the import's cases). With `readyRows` taken out of the comparison in `commit-job.ts`, all 52 pass: the re-check of the test changes the matching too, so the count is never what refuses. Mend: a re-check with the same matching that leaves another count, and with 8 mended the same count with another likeness. In the same way nothing in `order-moved.test.ts`, `seen-forms.test.tsx` and `order-form.test.tsx` notices when a hub no longer offered is left in the box (`order-moved.tsx`).

**For the lead to decide, run:** cancelling holds the order's place only. A draft whose quantity a colleague raised from 100 to 9,000 while the question stood was cancelled without a word. That is as written (`PurchaseOrderStateAsRead`), and the question names no line.

**Holds, run**
- A draft: the colleague first, the colleague while the press is on its way (also what was typed meanwhile), both at once three times, a colleague's change between two presses three times over. The boxes written in stay, the rest follow and are named, one of two at once is told, and the rows are what the page showed. A line both added keeps my quantity. A quote taken here stands over a rate typed there. No accessibility finding, nothing wider than the page, the focus on the notice.
- The usual press asks nothing. A double click, and a lost answer pressed again, write once (rows and trail).
- An order approved or cancelled meanwhile, an item or a vendor archived: refused with a sentence, nothing written, the boxes kept.
- The cancel question: approved, then sent, between presses, each told, the reason kept; both cancel at once, one cancels and the other is told; a page that was old before the question was asked.
- An import: matched another way, a second refusal after the first, both check at once, both add at once, a double click, thrown away or added by a colleague; what was chosen stays and rows go in once.
- An item's vendors: the mark moved to a third vendor (told by both names, the code and the tick stay); two who mark at once (one mark, the other told); a mark that moved but is not taken asks nothing; a double click writes one row of the trail; the item or the vendor archived meanwhile, refused with a sentence; *Take off the list* after a code and a mark were given, and after it was taken off.
- A vendor's people: renamed here and there, one taken off there and one added on each side, one taken off here and changed there, both at once. A vendor's details: every box followed or stayed as it should, but the PAN (11).
- The writer without rates (the General Manager given *Purchase orders*, not the rates): neither the form nor the order's page says that a rate exists.
- The phone (400 px): the draft's cases of the first line, the lost answer and the double click, the cancel question (dark), a vendor's items and people, and every case of an import again: the same answers and the same rows, no accessibility finding, nothing wider than the page. The notice on a draft and in the cancel question at 320 px, with double text, and dark: no accessibility finding, nothing past its box; the question scrolls (`n-320.png`, `n-400x2-q.png`, `n-dark.png`).
- The keyboard: Enter in a box saves, the notice takes the focus, a hurried second Enter writes nothing, Enter in a box again saves.
- The writer without rates, a colleague changing the rate alone: the save passes, the colleague's rate stays, and nothing is said. A rate changed with a quantity or a line: only the quantity or the line is told. No answer to that person's browser carries a rate (every answer of the purchasing pages searched). The reader of rates is told of that writer's quantity, with the rate as it stands.
- The Executive's order of another company: not found for the Inventory Manager of company 1. The same person on a computer and on a phone: told *by you*.
- Goods received while the cancel question stands: told *On its way*, now *Partly received*, and the order is not cancelled. An import added and then undone by a colleague while a matching and a question stand: both refused, nothing added.

**The new tests with a mend taken out** (each planted alone, the file put back after; the untouched ones passed first: web 27, domain 52)

| Taken out | Noticed |
|---|---|
| A draft: a typed quantity stays; the boxes follow; the next press sends the new reading; the day's box made anew | yes, each |
| A vendor: the mark is not taken while nobody read who has it; people carried over; the page read again beside a refused row | yes, each |
| The cancel question sends what was told; an import's counts read again; a first matching told against the guess | yes, each |
| A hub no longer offered is taken out of the box | **no** (14) |
| Commands: the cancel held; the order's lock; the mark held; the turn under the item's lock; the matching held | yes, each |
| Commands: the count of ready rows held | **no** (14) |

**Not checked**
- On the phone: an order approved or cancelled under a draft's form, an item or vendor archived, the day of finding 2, the vendor's details changed by both.
- The import of vendors, leads, items and opening stock; only customers were driven. More than two people at once. A slow line other than a lost answer and a held press.
- Whether `join/two` as seat 17 has it now behaves the same: everything was judged at `364d311fa`. Two of seat 17's commits on the branch, by their subjects, touch *a GSTIN typed back* and *a quote's rate to the paisa*; I read neither.
- The definer, the trail's rights and the rates in general, which are lane 1179's.

**Set-up, and what was left:** no role but the Executive and the Inventory Manager writes orders as seeded, so the General Manager was given `procurement.po.write` in this database, and that was taken back at the end. The pump *JRN-PMP-5* got its missing measures and has its own unit again; one hub, *Review godown*, stays, since an order names it. Planted faults are put back and the worktree is clean; the server is stopped.

### 25-12-2026, seat 2 (lane 1179): rates and rights

**Verdict on `364d311fa`: not ready to merge. One high finding of this slice blocks (1); the rest does not.** On the branch as it stood at `17d8730e1`, 1 is mended; that was read, not run (see the mends below). Finding 8 is high as well, but older than this slice: it needs a slice of its own soon and does not hold this one. The review ran in two parts, the second on the code of `364d311fa` unpacked beside the branch, since the branch had moved on.

| # | Rank | Where | What, the case that shows it, the fix |
|---|---|---|---|
| 1 | **High, blocks**, confirmed | `packages/db/migrations/0495_fu_seen_buying_rates_kept.sql:62` (`round(l.qty * k.unit_rate, 2)` into `amount numeric(14,2)`), reached by `procurement.po.update` | **A writer without `procurement.rate.read` can read a kept rate exactly.** A quantity may have nine digits, so quantity × rate can pass what `amount` holds. The save is then refused (22003, `database_rejected`) only where a rate stands. At quantity 999,999,999.9 a line with no rate and one at 900 were saved; lines at 1,000.01, 4,321.50 and 98,765.4321 were refused. Halving the quantity gave back 1000.0100 in 34 saves and 98765.4321 in 33 (4,321.50 was not read to the end: finding 7 got in the way of the script). A rate from about ₹1,000 up can be read; a lower one is known to be below that or absent. No seeded role writes orders without the rate right, so it takes a role changed in Admin; that is the very person the definer was written for, and before this slice they could not reach a rate. **Fix:** no answer may depend on the rate: leave out a rate whose amount does not fit, together with the fix of 2. Test: the largest quantity, with no rate, a small one and a large one, gives one and the same answer |
| 2 | Medium, confirmed | `packages/domain/src/commands/procurement/orders.ts:338` | **The trail tells people without the rate right that a rate stands.** `poRatesKept` is written only where a rate was kept. A General Manager, who holds `audit.read` and no rate right, reads it for the draft with a rate and not for the one without. It never says which line or how much. **Fix:** the same words on every change of lines by somebody who may not read rates |
| 3 | Medium, confirmed | `0495…:66-68`, `orders.ts:338` | **A rate is lost without a word when the item's pack changed since.** One line kept its rate, the other (pack of 100, now 50) lost it; the trail said only that rates were kept. An order with a line without a rate cannot be approved, so no wrong amount goes out. **Fix:** say it where only readers of rates see it |
| 4 | Medium, confirmed, older than this slice | `orders.ts:307`, `po-shared.ts:423` | **For a reader of rates the opposite happens:** 900.50 for a pack of 100 was carried to a pack of 50 by a save that did not touch the rate, and the trail said nothing. **Fix:** keep a rate only for the same unit and factor |
| 5 | Low, confirmed | `0495…:62` | The kept rate's `created_by` becomes the person who may not see it. **Fix:** carry over who entered it |
| 6 | Low, confirmed | the same | **Time hints that a long order has rates.** 200 lines, 150 saves each, quartiles in ms: with rates 66.5 / 73.1 / 82.7; without 61.3 / 68.1 / 77.8; a second draft without 60.5 / 66.8 / 80.1. One line, 600 saves each: with 12.6 / 14.3 / 16.5; without 12.5 / 14.0 / 16.3 and 12.7 / 14.1 / 16.5, no difference to tell. No change needed |
| 7 | Low, **proved**, not of this slice | `packages/domain/src/command/run-command.ts:364` | A draft holding the quantity 218750000.000 cannot be saved again by anybody, for its notes or its lines. The identity mask takes the twelve digits of `seen.lines.qty` for an identity number and makes them `XXXXXXXX0.000`. 10.1 % of random quantities from 200,000,000 up are taken so, none of 20,000 below 100,000,000. **Fix:** name the quantities in `unmaskedFields` |
| 8 | **High, not of this slice, does not block it**, confirmed | `packages/domain/src/queries/imports/import-queries.ts`, `listImportRows()`; the row policy hides an opening stock's rows alone (`import_rows_opening_cost`) | **A General Manager reads the suppliers' rates in an uploaded supplier list.** The Executive's file held a column with a rate that no detail was matched to. The rows sent to the General Manager held it (2 of 2, as the Executive's), and so did the page of the checked import (46173.29, over HTTP). He is refused every press on that import, and holds no rate right. It ends when the rows are added: then the other columns are cleared. **Fix:** as for an opening stock: a supplier list's rows, or their unmatched columns, only for a holder of `procurement.rate.read` |
| 9 | Medium, confirmed, older than this slice | `apps/web/src/app/(bos)/procurement/orders/[id]/edit/page.tsx`, `canRate` | **Somebody with the rate right in one company, looking at both, gets a draft's form with rate boxes and no rates.** The form asks the right of the order's company, the read and the save act with the rights held in both. The page was sent `canRate` true and no rate, so a rate that stands looks missing, and typing one is refused (`procurement_rate_required`). Nothing leaks and an untouched rate stays. **Fix:** one of the two for all three, the order's company being the better |
| 10 | Medium, confirmed, not of this slice | `app.dispatch_needs_eway()`, shown as `needsEwayBill` by `readDispatchSheet()` | **Whether a transfer needs an e-way bill tells what the goods cost.** An Inventory Manager, who holds no cost right, worked out 1,234.5678 as 1,234.5374 from 22 transfers of different length. The chief and sizing agents are sent the same yes or no. A General Manager may not make a transfer. The law's threshold makes some of it unavoidable. **For the owner:** accept it in SECURITY, or keep the answer from agents and from who has no part in the dispatch |
| 11 | Low, confirmed in part, not of this slice | `app.job_budget_take()`, from `sales.order.confirm` | The same family as 1: an order is confirmed, or refused with 22003, by what its goods cost (at 999,999,999 pieces: no cost and 900 confirmed, 1,234.5678 refused). The order was put in by the test at a total of 1,000; a real one should pass its own total's limit first unless the item is sold below cost (read). **Fix:** a budget that does not fit is left out |

**The mends on the branch at `17d8730e1`: read, not run**

| # | Now |
|---|---|
| 1 | Mended: a rate whose amount does not fit is left out, and the definer answers nothing at all |
| 2 | Mended: `poRatesUnseen` on every change of lines by who may not read rates, whether a rate stands or not |
| 3 | Mended another way: the page shows the pack and is held to it, and the trail names the items in another pack. That a rate went with it is not said |
| 4 | Mended: a rate is kept, and a quote taken, only for its own pack |
| 5 | Mended: `created_by` is carried over |
| 7 | Mended for changing an order (`unmaskedFields`) |
| 8 | Not yet: nothing there asks the rate right of an import's rows |
| 9 | Not yet: the edit page's `canRate` line is as it was |

**The tables, written before they were run** (rates 100 and 900.50)

| Change | Expected | Found |
|---|---|---|
| Without the right: another quantity | rate stays, amount made again | yes |
| Lines moved, a new one between | each its own, the new one none | yes |
| Notes and day, no lines | untouched | yes |
| Line taken out, saved, put back | none | yes |
| Pack changed since, without the right | none, and said | none, not said (3) |
| Pack changed since, a reader of rates | not carried over | carried over (4) |
| The same press twice, one key, at once | one change | the lines and rates of one change; the trail's rows were not counted |
| Order approved meanwhile | refused, nothing changed | yes |
| An item twice, straight to the definer | refused, nothing changed | yes (23505); the command refuses it by its input (read) |
| Two people at once on two connections, 120 rounds, who starts first taking turns | the last saved rate, none lost | 58 times both saved, with the new 123.45; 62 times the reader of rates was told; none lost or moved |
| A colleague changes the warehouse, lines open | told, the next press goes through; rates stay, tax by the new state | yes: 252.09 + 252.09 became IGST |
| Without the right: the warehouse changed in the same press | rates stay, tax by the new state | yes |
| The vendor's or the warehouse's own state changed, lines open | rates stay, tax by the states at the save | yes. Nobody is told; after the vendor's change, the draft not yet saved again still showed the old split |

**Two companies**, two people as the app itself resolves them: Inventory Manager in one, in the other a Store Manager given the order right for the test, and the other way round

| Acts in | Order of the company with the right | Order of the other |
|---|---|---|
| the company with the right | rates shown, a rate can be typed | not found |
| the other | not found | no rate shown, typing refused, a save keeps both rates |
| both | no rate shown, typing refused, a save keeps both rates | the same |

**The whole answers searched**
- **Every read:** figures of my own in 17 rate and cost columns of a company, and 5,280 answers taken before and after: the purchasing, stock, home, search, job cost and trail reads, and the downloads' own reads, as every role, agent, voice session and the writer without the right, on both pools. None differs by itself. Nobody without the rate right was sent a rate, nor did one of their answers change, but the workers' print of an order, which is meant to. No cost figure either; only the yes or no of 10 changed.
- **The search finds them for those with the right** in 13 of the 17 columns. `goods_receipt_line_rates`, `tally_purchase_vouchers`, `dispatch_costs` and `last_positive_avg_cost` are written out by none of these reads, so for them the empty search alone shows nothing.
- **Pages over HTTP**, the built app of `364d311fa` on 3031, five people signed in, 17 addresses. Executive and Inventory Manager: found on the order, its form, the vendor, the comparison and the purchase report. Writer without the right, and the person with the right in one company looking at both: nowhere. General Manager: only 8.
- **Paper:** an approved order's PDF answers 404 to the three without the right and "being prepared" to the two with it.
- **Notices, events, trail, kept answers:** no figure.

**Other places like 1, looked for** in every definer that reads a rate or a cost, and in the columns, checks and unique rules they write
- Found: 10 and 11.
- Read and sound: a goods receipt (it copies the rate, and an average lies between its parts), approving (needs the rate right), quotes (need it too), vendor links (hold no figure), a warranty's cost (one unit's).
- Tell something, but only to roles that hold the right as seeded (read): sending goods back to a supplier asks for an e-way bill by the rate; undoing a supplier list removes a vendor or keeps it, by whether a quote stands.

**Checked and right besides**
- The definer called directly by 11 people's roles, 6 agents and 2 system principals. In company 1 only the two that write orders pass. All are refused for company 2 and on `app_reader`. Refused too: an agent given the right, a voice session, a writer of company 2, somebody of both companies working in the other one, an unknown order, a connection with nothing set. The slice's own test refuses an order that is no draft. `search_path` is empty; only `app_user` and the owner may execute it.
- A guessed rate sent in `seen` answers the same whether right, wrong or empty.
- Time, a colleague's rate changed or not changed before the save, 500 each: 13.3 / 14.5 / 16.7 ms against 13.5 / 14.6 / 16.5 and 13.3 / 14.5 / 16.5. Nothing to tell.
- Import commands (match, check, add, throw away) on an opening stock and a supplier list: seven people's roles besides the Executive, two agents and the workers are all refused. To a General Manager an opening stock is not there at all.
- Vendor commands (link, people, details, archive) and cancelling an order: Executive, Inventory Manager and a writer pass; everybody else is refused, agents and workers as "people only".
- Suites: domain `phase3-isolation` and `buying-seen` 62 passed; db `purchase-orders`, `right-deciders` and `phase3-isolation` 164; web `phase3-isolation` and `purchase-order-render` 15.

**Not checked**
- Any mend by running it.
- The PDF's file itself, printed by the worker; the downloads as files (their reads were searched).
- With my figures: the notices' list, one job's cost sheet, and the whole-file reads of stock ageing and stock value, which refused my call.
- Adding a supplier list's batch, or undoing it, as anybody but the Executive.
- The rights of matching and adding for the other kinds of import; a person with the write right and a user but no company (read only); the documents; the screens in a browser (lane 1180).

One `docker ps` ran by my mistake, against the brief: it only lists, and nothing changed. No other docker command ran.

**Where it stands** (16:30 UTC): of the seven points, 1 to 7 are done, but for what "Not checked" names. Next step, for whoever takes the mended branch: run finding 1's case against it, on a database migrated to the branch (this slot's stands at `0495` of `364d311fa`, where the branch's `0511` cannot be put on top). Its script is `tests/zz-review-a.test.ts` beside these notes, whose `seen` must first name the packs the branch now asks for.
