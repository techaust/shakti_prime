# Returns, leftovers and warranty claims (vs-returns)

| | |
|---|---|
| Branch | `feat/vs-returns` on GitHub, from `main` after `feat/vs-stock` has merged |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | the brief drafted by seat 5 (lane 544) as part A2 of [vs-stock](vs-stock.md), Opus 5.6; moved here by seat 17 (lane 746); the early check built by seat 10 (lane 822), Opus 5.6 at high; the commands, the screens and the journeys built by seat 10 (lane 840), Opus 5.6 at high; the reads with no screen removed by seat 10 (lane 886), Opus 5.6 at high |
| State | built to its end on 24-12-2026: the reads, two command changes, one policy, the screens and the journeys; the reads with no screen are gone |
| Next step | a review by another seat, then the pictures in the Linux image |

## Brief
This is part A2 of the brief of [vs-stock](vs-stock.md), moved here word for word; the points and the reads keep their numbers. What all parts share stays in that file and binds this slice too: what to read first, the split and its addresses, what it waits for, the rules for every screen, what a read must keep to, the early check, the journeys and their weight, the files two slices use, what not to touch, the review checklist, what is built beside it and how the slice runs. Its reports are `report: vs-returns <stage>`, in this file. The marks **(lead to confirm)** are answered by [visual-borders §2](visual-borders.md#2-the-marked-choices), the rows `stock`, which hold where this brief says otherwise.

### Part A2, screen by screen

6. **Returns and leftovers** (`/inventory/returns`, `/[id]`, `/new`, `/inventory/surplus`, `/surplus/log`). Inventory 1 to 3, 12, 24, 27, 30, 37, 39.
   - **One page, three tabs:** *To do*, *Leftovers*, *Finished*. `/inventory/surplus` leads to its tab, so old links hold. A return's row says from whom, why, since when and what it waits for, with one button.
   - **Record a return**, started here. **New:** the last deliveries to choose from, with a search, in place of a delivery's number known by heart; and from a purchase receipt for goods that go back to a vendor.
   - **The return:** items are decided one at a time: back on the shelf (and its bin), to leftovers, or written off (and why), for a part of the quantity too. `DisposeReturnInput` already takes this line by line, so nothing is written in a new way. A wrong number is answered beside its box. Finished lines fold up.
   - **New:** a tip on a line when an order waits for the same item in that hub. It says so and links to the item; it sets nothing aside.
   - **Leftovers:** where each came from, what is left, and **new:** which dispatch being picked could use it. *Write off* is under the row's menu, with a question. Logging leftovers uses the same form as a return's lines.
   - **Kit:** tabs with counts, the list with one button a row, radio buttons, number with minus and plus, the question.
   - **Reads:** S9, S12 to S14.

7. **Warranty claims** (`/inventory/warranty`, `/[id]`). Inventory 11, 12, 14, 16.
   - **The list:** *With us*, *With the vendor*, *Finished*; the oldest first; what each waits for, what is wrong, since when.
   - **Start a claim** from here. **New:** today it starts on a customer or a serial. The customer is searched, then their products with the last day of each warranty; one out of warranty is shown with its date and cannot be chosen; *I do not know which one yet* is a choice, as the command allows (`RaiseWarrantyClaimInput`).
   - **The claim:** the band with its next step, the steps bar, what happened as a log, the product. Costs for a cost reader. *Turn down* is under More, with its reason.
   - The vendor's answer is a credit note with its amount, the one settlement the command takes (`SettleWarrantyClaimInput`). The drawing's "a new one in its place" is not built: a replacement comes in as a goods receipt, and the form says so. (lead to confirm)
   - The drawing turns the band yellow after ten days without an answer. Nobody set that limit, so the page shows the days and no colour. The number is a question for the owner. (lead to confirm)
   - **Reads:** S15.

### The reads that are missing
| Read | What it answers | Built on | Cost (estimate) |
|---|---|---|---|
| S12 returns with names and what they wait for | customer or vendor, reason, lines to decide | `listReturns()` | under 20 ms (open returns were 5.7 ms on fu-stock-truth's branch) |
| S13 deliveries and receipts to start a return from | the last ones with customer and first item | S9 | under 50 ms |
| S14 leftovers that a dispatch can use; an order waiting for a returned item | a link, never a hold | `listSurplusSuggestions()` turned round; `reservation_needs` | under 50 ms |
| S15 claims of several states, oldest first; products of a customer with ended warranties | the list and *Start a claim* | `listWarrantyClaims()`, `listClaimSerials()` | under 20 ms |

### Journeys
| Part | Spec | The main work it does |
|---|---|---|
| A2 | `returns.spec` | started from the last deliveries, each item decided, leftovers logged and used; back to a vendor |
| A2 | `warranty.spec` | started from the list, to the vendor, credited; turned down |

### Files owned
Paths under `apps/web/src` unless they start with `packages` or `apps`.

| | Files |
|---|---|
| Pages, `app/(bos)/` | `inventory/` `returns`, `surplus`, `warranty` |
| Components, `components/` | the rest of `returns`; `inventory/` `warranty-*`, `raise-claim-button` |
| `screens/` and `actions/` | `returns`, `warranty` |
| `packages/domain/src/` and the contracts beside them | new files in `queries/inventory` |
| Journeys and help, `apps/web/` | its specs; `help/inventory-{returns,surplus,warranty}.md` |

### Questions for the owner
1. After how many days without an answer from a vendor does a warranty claim need a person? The drawing shows ten; nothing is set.

## Report

### 24-12-2026, seat 10 (lane 822), in the cloud: early check
The reads S12 to S15, with their contracts, server actions, tests and plans. **No screen, no command, no migration and no words in `en.json`: none was needed.** The branch stands on `main` at 4ca005c5c (#475) and on `feat/vs-stock` at 54faade6e, merged in at the start. What vs-stock pushed since is screens only, so I did not take it in again.

**For the lead first: where the brief does not hold**
1. **A vendor who sends a new product in place of the failed one leaves the claim open for ever.** `SettleWarrantyClaimInput` takes a credit note and nothing else, and no goods receipt closes a claim: nothing writes `supplier_serial_id`. The brief's words, that such a product comes in as a goods receipt and the form says so, are true of the stock, but the claim stays under *With the vendor* and its days go on. It needs a decision: a second settlement, or a receipt that names its claim. I built neither.
2. **Starting a claim on a chosen product takes two commands.** `RaiseWarrantyClaimInput` takes a product, leaves the claim at *raised* and does not look at the warranty; `inventory.warranty.identify_serial` does. The screen must send the second after the first, and say what to do when only the first went through. Otherwise a claim on a product out of warranty can be started by the first alone. A command that does both is the cleaner way, if you want it.
3. **"An order waits in that hub" cannot be answered.** What an order waits for has no hub (`reservation_needs`). The tip is told for the company.
4. **The policy of leftovers does not keep a count blind.** `listSurplus()` and `listSurplusSuggestions()`, which are there today, tell a Store Manager how much lies in a leftovers bin while he counts it. The new list hides those lots and names the hubs it hides. The two old reads and the policy of `surplus_pool` are as they were: the policy is yours to decide.

Points 1 and 2 are for the claim's screen, so they are needed before that lane starts. For the rest the brief holds: `DisposeReturnInput` takes a part of a quantity, one line at a time, for each of the three decisions, and its refusals name the item, so a wrong number can be answered beside its box.

**The reads** (`packages/domain/src/queries/inventory`; contracts in `packages/contracts/src/inventory/{return,claim}-work.ts`; actions in `apps/web/src/actions/return-work.ts`)

| # | Read | What it answers | Who | p95 at volume, the worst measured |
|---|---|---|---|---|
| S12 | `listReturnWork` | *To do*, the oldest first, and *Finished*, the last ended first: from whom, why, since when, the first item, how many lines are still to decide, what it waits for | `inventory.stock.read` | 17 ms; Finished 24 ms |
| S12 | `readReturnTabs` | the three numbers, up to 99 and one more | the same | 7 ms |
| S13, S9 | `listReturnSources` | the last deliveries or receipts, or those a text finds; whether anything is left to return, and whether the order still takes a return | `inventory.stock.read`, and `inventory.stock.adjust` for deliveries or `procurement.grn.write` for receipts | 48 ms; a search 179 ms; receipts 8 ms, a search 52 ms |
| S14 | `readReturnWaiters` | which items still to decide other orders wait for, how many orders and how much | `inventory.stock.read` | 10 ms |
| S14 | `listLeftovers` | where each lot came from, what is left, up to three dispatches being picked that could use it, and the one that took it | the same | 67 ms; 95 ms for a Store Manager while hubs are counted |
| S15 | `listClaimWork` | *With us* and *With the vendor*, the oldest first, and *Finished*: what each waits for, since when and the days | the same | 13 ms; Finished 17 ms |
| S15 | `readClaimTabs` | the three numbers | the same | 4 ms |
| S15 | `listCustomerProducts` | a customer's products with the last day of each warranty, and why one cannot be chosen | `inventory.stock.read` and `inventory.warranty.write` | 5 ms; a dealer of 3,000 products 19 ms |
| S15 | `readClaimLog` | what is recorded of a claim with its times, and the delivery the product came with | `inventory.stock.read` | 23 ms |

All are for people: an agent and a voice session are refused. S12 and S15 stand at the brief's 20 ms but for the Finished lists' and the log's worst; S14's leftovers are over its 50 ms. All are far under 300 ms. **No index was asked for by a plan, so there is no migration.** The method, the data, every figure and the index each read goes by are in [stock](../../04-architecture-appendix/stock.md#the-returns-leftovers-and-warranty-claims-screens-reads-vs-returns).

**What each role is told**
- **No answer has a field for a rate, a value or a cost.** The costs of a claim stay in `readWarrantyClaimCosts()` for `finance.cost.read`, and the value of a return to a vendor in the return's sheet for `procurement.rate.read`; both are as they were. The Phase 3 sweep takes all nine reads, over every role.
- **A customer's name on a claim** follows who may read the customer, so a Store Manager sees none there. On a return and on a leftover he sees the customer of the dispatch, as he does on the dispatch itself.
- **A leftover logged from an order** shows a Store Manager neither the order's number nor its customer.
- **Nothing is held by a tip or a link.** The test compares what waits before and after the read. The dispatches named are those `app.surplus_reuse()` lets take the lot, for no more than it lets them; the test then takes just that.

**Tests added:** `tests/queries/return-work.test.ts` (25) and `claim-work.test.ts` (17); `apps/web/tests/return-work-actions.test.ts` (5); each read in the reader parity and in the Phase 3 sweep, whose fixture has one more return, still to receive, of an item another order waits for. There was no behaviour to change, so no failing test was committed first: the tests came with the reads.

**Checks**

| Check | On | Result |
|---|---|---|
| The whole security suite and `dbverify`, by `integrate.sh` on its own database, the first time | 93ff2ded4 | **four of my own tests failed**, all because they looked for their rows on a first page that other suites' later deliveries and claims had filled; the web suites did not start. I made the tests page on to their rows (no read changed) and checked them against 120 later deliveries and 130 other claims, which I took out of the database again |
| The same, a second time | e12f9ce58 | db 3,904 in 120 files and domain 3,413 in 207, all passed; web 877 passed, 3 skipped, **1 failed**: in `actions.test.ts`, the palette's search for a stock reader found a customer of another suite. It looks for six random letters, and customers are matched by likeness, so I take it for chance; the search and that test are as on `main`, and the file passed alone right after (47) |
| The same, a third time | e12f9ce58 | **INTEGRATION PARTIAL, both steps rc=0**: db 3,904 in 120 files, domain 3,413 in 207, web 878 in 81 (3 skipped, the ones that need the real OCR) |
| Unit tests of contracts and domain | 7296d5e5a | 382 and 4,423 passed |
| Unit tests of web | 7296d5e5a | 2,898 passed, 1 skipped, **5 failed, all vs-stock's**: `unused-keys` (1), `dispatch-gates` (3), `page-actions` (1). The same five fail on 54faade6e without my commits |
| Typecheck of contracts, db, domain and the rest | 93ff2ded4 | clean, 11 of 12 workspaces |
| Typecheck of web | 93ff2ded4 | **fails, all in vs-stock's unfinished screens**: `components/inventory/counts`, `item-parts.tsx`, `dispatch-list.test.tsx` and their pages; none in a file of mine |
| Lint of contracts; of web's `src/actions` and `tests` | 7296d5e5a | clean |
| Lint of domain, whole; its typecheck again | e12f9ce58 | clean |
| `pnpm format:check` | 93ff2ded4 | **22 files of vs-stock's screens** want Prettier; every file I touched is clean |
| `pnpm build` | e12f9ce58 | **fails** at the type check, on the same files of vs-stock's screens. So `js-budget` was not run. My part of the app is one actions file that no page imports yet |
| `check-doc-links.py` | 93ff2ded4 | one bad path, in `fu-label-files.md`, which was there before |
| `copy-lint`, `db:docs`, `machines:docs` | | not run: no copy, schema or state machine changed |

**How it was measured:** as in vs-stock, in a database of its own (`vs_vol`) on this slot's Postgres, dropped after. The one migration that needs `pg_cron` ran there without it, from a copy of the folder outside the repository.

**Assumptions**
- **The return's own order gives no tip.** Receiving a return puts its goods back on the order they came from, which then waits for them itself. A return to a vendor gives none either.
- **What cannot be returned is listed, and says why** (`nothingLeft`, `orderTakesReturn`), so nobody fills a form that is then refused: a delivery that came back whole, an invoiced or closed order, a closed purchase order. Leftovers can be logged from such a delivery all the same.
- **The days** of a claim go by the dates in India, since it was raised (*With us*) or sent (*With the vendor*). There is no limit in the read, as `visual-borders` §2 row 16 says.
- **A customer's products** are at most 200, those a claim can be started on first; the answer says when there are more. The last day of a warranty still counts, as in the command.
- **A claim's log** leaves out who took a step and when the failed product was found: neither is recorded with the claim.
- **A search of deliveries** takes the 200 closest dispatches and then leaves transfers out.
- **The claims and the leftovers have no search**, since the brief asks for none.

**Files changed that were there before:** `queries/inventory/returns.ts`, where the rule of what is left of a line, the customer of a dispatch and the check of who reads stock were taken out so that one rule serves the sheet and the lists. None of vs-stock's files. `actions/return-work.ts` repeats two small functions of vs-stock's `actions/stock-work.ts` that narrow a request to one company; they can become one in `actions/support.ts` once both slices are on `main`.

**For the owner:** the brief's question stands, after how many days without an answer from a vendor a claim needs a person; and point 1, how a claim ends when the vendor sends a new product.

### 24-12-2026, the lead's answers to the early check

Approved: the reads stand, and all four of your points are true.
1. **A new product in place of the failed one ends the claim.** *Settle* takes either the vendor's credit note or the product that came: its serial number, received from that vendor by a goods receipt after the claim was sent and not the answer to another claim. It is recorded as `supplier_serial_id`, append-only like the rest, and the claim stands under *Finished* with what came. Nothing is posted to stock by it, since the receipt did that. Tier A by it: tests by role, company, another vendor's product, one already used, twice at once.
2. **One command starts a claim on a chosen product and judges its warranty,** in one transaction, by the rule `identify_serial` has. What a person may still start without a product stays as it is.
3. For the company, as you have it.
4. **The policy keeps the count blind:** `surplus_pool` and the two older reads hide a leftovers bin from whoever counts it, as `stock_balances` does. Tests as its own.
Then the screens. `feat/vs-stock` goes on beside you: agree with its parts, and take `feat/vs-shell` through it.

### 24-12-2026, seat 10 (lane 840), in the cloud: the slice to its end

**Stands on** `feat/vs-stock` at 37b78a1ce, its finished state, which holds `feat/vs-shell` at b53d380c0, and `main` at 740c52083 (#478), which came after the checks and holds only the secret scan's list. Skills loaded: `add-command`, `vercel-react-best-practices`, `web-design-guidelines`. The last one reads its rules from a site this session may not reach, so I went by the design system and by axe.

#### The commands and the policy, by the lead's answers
| | What it does now | Refuses |
|---|---|---|
| `inventory.warranty.settle` | takes the vendor's credit note or the serial number of the product that came, never both; the product is kept on the claim as `supplier_serial_id`, and no stock moves | another item, a product not received from this vendor, received before the claim was sent, or that answers another claim; two people at once: one is told so |
| `inventory.warranty.raise` | on a chosen product it judges the warranty in the same transaction, by the rule `identify_serial` has, and the claim is at once *Replacement to give*; without a product it is as it was | a product with no warranty, one that ended, one with an open claim, another customer's |
| policy `surplus_pool_count_blind` | hides a leftovers bin from whoever counts it, so `listSurplus()` and `listSurplusSuggestions()` hide it too | |

- **Two migrations**, to be numbered again at the merge: a unique index, so that one product answers one claim; and the policy with two functions.
- **One safeguard you did not ask for:** a goods receipt whose product answered a claim cannot be reversed (`goods_receipt_moved_on`). Without it the claim would end with a product that never came.
- **What the policy brings with it:** while a hub's leftovers bin is counted, a Store Manager who counts does not see on a dispatch what its line already took from that bin.
- **Tests changed because the behaviour did:** three tests in `job-costs.test.ts` and `warranty.test.ts` sent `identify_serial` after a claim on a product; that second step is gone.

#### The screens
| Page | What it does |
|---|---|
| `/inventory/returns` | *To do*, *Leftovers*, *Finished*, each with its number; one button a row, which opens the return with its question; a filter by kind; old addresses lead to their tab |
| `/inventory/returns/new` | the last deliveries, or the last receipts for goods that go back to a vendor, with a search; then what came back, by a tick for each serial number or an amount, and why |
| `/inventory/surplus/log` | the same finder and the same form for leftovers |
| `/inventory/returns/[id]` | *Take it in*; then one item at a time: back on the shelf and its bin, to leftovers, or written off and why, for a part too; the tip when an order of the company waits for the item; the vendor's send; *Cancel this return* under More |
| `/inventory/warranty` | *With us*, *With the vendor*, *Finished*, the oldest first |
| `/inventory/warranty/new` | the customer, then the product with the last day of its warranty; one that cannot be chosen says why; *I do not know yet* |
| `/inventory/warranty/[id]` | the one next step, the steps, what happened so far, the product, what was given in its place, what it cost for a cost reader; *Turn down* under More |

The components are `components/returns/*` and `components/inventory/{claim-*,new-claim-form,product-options,raise-claim-*,form-failure,list-day,use-in-browser}`. The old lists, sheets and dialogs are deleted. Five web actions went with them: `listReturns`, `listSurplus`, `findDeliveredDispatch`, `listWarrantyClaims`, `listClaimSerials`. **Their five reads in the domain have no screen any more**, only tests; whether they go is for the lead.

#### Beside the drawing: what differs, and why
| The drawing | Built | Why |
|---|---|---|
| *From a customer / Back to a vendor* as a two-part switch | tabs of the page | the shell has tabs and no such switch |
| a search above each list | none; the finder has one | the brief asks for none |
| three cards for where an item goes, and cards for products | the kit's radio list with its second line | the kit has no card choice |
| the item's button pinned at the foot of a phone | in the item's box | pinned is for a page's one form; here other items can be taken first |
| a form's buttons under it | in the header, and a bar on a phone | the shell's form page |
| compact rows on a phone | the kit's cards with their labels | the shared list |
| *Cancel* | *Not now* | a rule of the kit, with its own test |
| a unit beside each amount | none | the reads do not carry it |
| *3 lines to decide* | *3 items to decide* | plain words |
| the vendor's name on a claim still with us | *Faulty one to send* | the vendor is chosen when it is sent; nobody knows it before |
| the day and the name of who found the product or gave the replacement | the day where it is recorded | the claim does not record the rest |
| the bin a decided item went to | how many went where | the return does not record it |
| *Left with us* as a sum | not shown | it would mix the new one's cost with a credit; no rule says how |
| yellow after ten days without an answer | the day, no colour | nobody set the limit: the owner's question |
| the company under each row | only while the list covers several companies | otherwise it repeats the header |
| every product as a tick | more than 12 serial numbers are scanned or typed | a list of 200 ticks is no help |

*Start a claim* does not ask for the site: the command takes it from the product. A claim started from the customer's page asks for it.

#### The 10/10 checklist
Scored by the builder; a reviewer scores again. The design critique skill is not in this session, so line 10 is by the audit's questions and my own eyes, on pictures in light and dark on a computer and a phone.

| | Returns and leftovers | Record a return, log leftovers | One return | Warranty claims | Start a claim | One claim |
|---|---|---|---|---|---|---|
| 1 Tokens, shared parts | 10 | 10 | 9 | 10 | 10 | 10 |
| 2 The one layout | 10 | 10 | 9 | 10 | 10 | 10 |
| 3 Actions | 9 | 10 | 10 | 9 | 10 | 10 |
| 4 Way in, way back | 10 | 10 | 10 | 10 | 10 | 10 |
| 5 Words and states | 9 | 9 | 9 | 9 | 10 | 9 |
| 6 Accessibility | 10 | 10 | 10 | 10 | 10 | 10 |
| 7 Weight | 9 | 9 | 9 | 9 | 9 | 9 |
| 8 Journey, pictures | 9 | 9 | 9 | 9 | 9 | 9 |
| 9 Beside the drawing | 9 | 9 | 9 | 9 | 9 | 9 |
| 10 Critique | 9 | 9 | 9 | 9 | 9 | 9 |

What keeps each from 10:
- **1 and 2, one return:** the box in which an item is decided is this page's own part, since no other page decides item by item.
- **3, the lists:** on a phone the row's button stands on the left under the card, as the kit draws it.
- **5:** amounts have no unit; an item name and its serial number break over two lines on a phone; a Store Manager reads *Name not shown to you* down the whole list of claims, which is right by the rules and says little.
- **7:** inside the limits, but Lighthouse did not run here, and a return's page has 1 kB left.
- **8:** the baselines are made in the Linux image by the lead's prep; I looked at pictures of my own.
- **9:** the table above.
- **10:** the finder shows deliveries with nothing left to return among the others; and no colour tells an old claim from a new one until the owner sets the days.

#### The figures of the policy
Measured with the early check's data (10,000 leftovers, a count open at every hub), 100 times each, two rounds; the rows are in [stock](../../04-architecture-appendix/stock.md#the-returns-leftovers-and-warranty-claims-screens-reads-vs-returns).

| Read | Who | p95 |
|---|---|---|
| `listSurplus` | an Inventory Manager; a Store Manager while hubs are counted | 7.1 ms; 14.2 ms |
| `listSurplusSuggestions`, 40 items | the same | 8.9 ms; 13.2 ms |
| the first page of leftovers | the same | 55.4 ms; 94.3 ms, as before |

They go by `surplus_pool_hub_item_idx`, `surplus_pool_suggest_idx` and `surplus_pool_bin_item_idx`; no plan asked for another index.

#### Tests
- `warranty-product-came` (10), committed failing first: the settlement and the start of a claim by role and company, another vendor's product, one already used, one received too early, two people at once, and the receipt that cannot be reversed.
- `leftovers-blind` (3), committed failing first: the policy, the two older reads, and who still sees the bin.
- Web: `screens/returns` (10), `screens/warranty` (5), `returns-screens` (10), `claim-screens` (9). `return-list.test.tsx` went with its component.
- Journeys: `returns.spec` (8) and `warranty.spec` (5) in each of the three projects, with refusals beside their boxes, a question before unsaved work is lost, a save with no signal, where the keyboard goes after each step, and axe on every page and dialog.

#### Checks
On 969169e51, each through the lock. After it came one sentence of the form (03cd1b124: too much of a receipt said *went out*, the words of a delivery), with its folder's lint, the web's typecheck, copy-lint, the whole web unit suite, the build and the page weights run again. **The security suite did not run again after that sentence**, which touches no domain or database code:

| Check | Result |
|---|---|
| `pnpm typecheck`; lint of contracts, db, domain and web, one at a time | passed |
| `pnpm format:check`, `pnpm copy-lint` | passed |
| Unit tests | contracts 382, db 240, domain 4,423 passed; web 2,953 passed, 1 skipped, **1 failed, not mine**: `page-actions.test.ts` names `orders/order-without-prices-screen.tsx`, which came with `main`; vs-stock's report has it as its point 2. The web suite ran again on 03cd1b124 with the same result |
| `pnpm db:docs`, `machines:docs` | nothing left to commit |
| Security suite and dbverify by `integrate.sh`, on its own database | INTEGRATION PARTIAL, both rc=0: db 3,904 in 120 files, domain 3,426 in 209, web 878 passed, 3 skipped in 81 |
| `pnpm --filter web build`, `js-budget` | passed; all 139 pages within their limits |
| Document links | none of mine; two are of run files already written: `fu-label-files.md`, and `vs-stock.md`, which quotes it |
| Lighthouse | not run: CI runs it |

**The final checks found one fault of mine, now mended:** the event of a product found was sent from a helper, so the catalogue named one command where two send it. Both send it themselves now, and `docs/data/events.md` names both.

**Journeys**, on the production build of 03cd1b124, the last commit with code. One run per project, each on a newly seeded database of its own, retries off, pictures not compared:

| Specs | desktop-light | desktop-dark | phone |
|---|---|---|---|
| `returns` (8) and `warranty` (5), whole, in one run with the 19 sign-ins | 32 passed | 32 passed | 32 passed |
| `inventory-home`, `inventory`, `dispatch`, `dispatch-gates`, `procurement`, `customers`, `orders`, `labels`, `job-costs` | 86 passed | 84 passed, 2 skipped | 84 passed, 2 skipped |
| CI's whole second half, `loans` to `whatsapp-quotes`, with both specs of this slice in it | 341 passed, 9 skipped | not run here | not run here |

- **Skipped:** by the specs' own rules, as the two printing tests of `labels`, which run in one project alone.
- **How each run got its database:** one was migrated and seeded, then copied inside the same Postgres before each run. The copies cannot hold `pg_cron`, which lives in the database `postgres` alone, so there two tables and three functions stand in for it, as in the plans' measurements. The run of the second half used the database `postgres` itself, newly seeded, with nothing stood in.
- **No journey needed a second try.** The failures of the runs before were used-up goods: on a new database the same specs passed at the first.

#### Pictures for the lead's prep
- **New:** `return-form`, `return-to-decide`, `return-send-dialog`, `leftovers-list`, `warranty-start`, `warranty-send-dialog`, `warranty-answer-dialog`.
- **To make again:** `returns-list`, `warranty-list`, `warranty-replace-dialog`, `warranty-raise-dialog`, `warranty-claim-closed-gm`.
- **Deleted, in the three projects:** `returns-sheet-received`, `surplus-list`, `warranty-identify-dialog`, `warranty-settle-dialog`, `warranty-rma-dialog`.

#### Open
- **For the owner:** after how many days without a vendor's answer does a claim need a person?
- **For the owner, `checks-ok`:** `js-budget.json` has one new line, `/inventory/warranty/new` at 200 kB: the page is new and weighs 189.7. No other limit changed. `/inventory/returns` stands at 182.7 of 184, so the next thing added there needs a look.
- **For the lead:** whether the five reads with no screen go; the safeguard on a receipt's reversal; the small helpers `companyOf` and `read`, which `actions/return-work.ts` repeats from `actions/stock-work.ts`.
- **For vs-stock, seen in passing:** *Adjust stock* asks for a serial number if *Save* is pressed while a scanned one is still being looked up. A page opened with `?act=` drew its form on the server, which React reports as an error in the browser; claims and returns now open it in the browser alone (`use-in-browser.ts`), and dispatch may have the same.

### 24-12-2026, the lead's answers

The reads with no screen go: nothing is kept for later. The helpers are shared from one place. The days without a vendor's answer are asked of the owner; until then no claim is marked by days. The review follows.

### 24-12-2026, seat 10 (lane 886), in the cloud: the reads with no screen are gone

**For the reviewer:** the five reads are gone from **`d5d6446da`** on, in one commit. After it come two comments on indexes, the way four tests search for a cost (`bb51785ca`, under Checks) and this entry. Nothing a screen shows changed. No migration, and no sentence a person reads.

#### What went, and what took its place
| Gone | What reads it now |
|---|---|
| `listReturns` | `listReturnWork`; the counts are in `readReturnTabs` |
| `listSurplus` | `listLeftovers` |
| `findDeliveredDispatch` | `listReturnSources`, whose search takes a delivery's number |
| `listWarrantyClaims` | `listClaimWork`; the counts are in `readClaimTabs` |
| `listClaimSerials` | `listCustomerProducts` |

With them went their contracts, their exports, the helpers only they used and their entries in the two lists of every read (`reader-parity`, `phase3-isolation`), where the new reads already stood.

**What stayed, and why:** `listSurplusSuggestions`, which the dispatch, its picking and the order page read; `getWarrantyClaim` and `readReturnSheet`, the two pages' own reads; `claimInState()`, by which the Inventory home counts its two claim figures.

**One copy of the helpers:** `narrowedRead()` in `actions/support.ts` narrows a request to the company its input names, and `return-work.ts` and vs-stock's `stock-work.ts` both use it. In `stock-work.ts` only the import and its own copy changed.

#### Where each assertion moved
| It guarded | It was in | It is now asked of |
|---|---|---|
| A new return is in the list, and not among those of the other kind | `commands/returns` | `listReturnWork`; its quantity and lines also of `readReturnSheet` |
| Leftovers of an item, with their source and bin | `commands/returns` | `listLeftovers` |
| A delivery is found by its number | `commands/returns` | `listReturnSources` |
| Open returns: oldest first, each once, by kind, with their count | `dispatch-return-lists` | `listReturnWork`, `readReturnTabs` (up to 100, as the tab shows) |
| Ended returns: newest first, the oldest still reached | `dispatch-return-lists` | `listReturnWork`, by the time they ended |
| Another company is refused | `dispatch-return-lists`, `warranty` | `listReturnWork`, `getWarrantyClaim`; `listClaimWork` had its own in `claim-work` |
| No price in what a dispatcher reads | `orders-without-prices` | `listReturnWork` |
| Two rows made within one millisecond are both reached | `phase3-cursors`, `warranty` | `listReturnWork`, `listLeftovers`, `listClaimWork`, all in `phase3-cursors` |
| The new list holds what the old one held | `return-work`, `claim-work` | the table itself, read beside the policies |
| A count stays blind on leftovers | `leftovers-blind` | `listLeftovers`, `listSurplusSuggestions`, which stood there already |
| A figure of the Inventory home equals its list | `inventory-home` | `listClaimWork`, in the tab `?state=` opens |
| A claim's row: customer, products, vendor, and no cost, for an Executive too | `warranty` | `getWarrantyClaim`; the list's own is in `claim-work`, for every role |
| Claims in order, and the count by state | `warranty` | `claim-work` had both, for `listClaimWork` and `readClaimTabs` |
| Roles that read no stock are refused a claim | `warranty` | `getWarrantyClaim`; the list's own is in `claim-work` |
| A delivered product names its open claim | `warranty` | `listCustomerProducts` |

**One thing no read does any more:** a list of a company's claims in every state at once. No screen asked for it.

#### Two indexes no read needs now
- `warranty_claims_entity_created_idx` was made for the claims of every state, and `stock_returns_entity_created_idx` for the returns by time. Neither is in any plan of the early check's figures, and no other read asks for that order. I dropped neither: the lead decides.
- `surplus_pool_hub_item_idx`, `surplus_pool_entity_state_idx`, `stock_returns_entity_kind_state_idx` and `warranty_claims_list_idx` are each in the plan of a read that stays.
- No statement of a read that stays was changed. The two scripts of plans now ask the new reads, and both ran to their end on a copy of the test database, as the Inventory Manager under the policies. `returns-explain`, over 60,000 returns and 60,000 leftovers: to do 2.9 ms, the next page 1.6 ms, finished 14.1 ms, leftovers 14.0 ms, of one hub and item 4.3 ms. `warranty-explain`: claims with us 10.4 ms, the next page 12.6 ms, turned down 7.9 ms, a customer's products 3.2 ms. Neither of the two indexes above is in a plan. Another check was running beside them, so the times are not to be read closely.

#### Documents
[phase3](../../03-roadmap-appendix/phase3.md) and [stock](../../04-architecture-appendix/stock.md) name the removed reads no more, and the two rows of figures of `listSurplus` are out. Run files of earlier slices, and the entries above, keep the names: they say what was so then.

#### Checks
| Check | Result |
|---|---|
| typecheck, format, copy-lint | pass; domain's typecheck and lint again after the change of the tests |
| Lint of contracts, db, domain, web | pass, one package at a time |
| The 11 test files I touched in domain, on a copy of my database | 141 passed |
| Unit tests | contracts 382, db 240, domain 4,423 passed; web 2,955 passed (two of them new, for `narrowedRead()`), 1 skipped, **1 failed, not mine**: `page-actions.test.ts`, as in the entry above |
| `db:docs`, `machines:docs` | no change |
| build, js-budget | pass, 139 pages within their budget |
| `returns.spec` and `warranty.spec`, desktop-light, on the empty database, seeded once, no retries | 32 passed |
| check-doc-links | 1 finding, not mine: `fu-label-files.md` |
| Security suite in full, the first run | db 3,904 passed; domain 3,425 passed, **1 failed, my own test**; web did not start; dbverify pass |
| Security suite in full, dbverify, the second run, on bb51785ca (only this file changed since) | both rc=0, INTEGRATION PARTIAL: db 3,904, domain 3,426 passed; web 878 passed, 3 skipped |

**The failure was chance, not a cost that leaked.** The search for a claim's amounts (`6321`, `7654`) in the answers of `claim-work` met `7654` inside a random id (`…18765444561a`). It could have failed on any day, in CI too. `withoutIds()` (`tests/fixtures/without-ids.ts`) takes the ids out before such a search, and the four of this slice that look for digits use it: one in `claim-work`, one in `queries/warranty`, two in `commands/warranty`. Every amount and every word is searched for as before. Tried by hand: the id of the failure no longer matches, and an answer that does carry `7654.32` or a `cost` still does.

#### Open
- **The owner's 15 days** for a vendor's answer are decided and not built here: they come with the fix round or a lane of their own.

#### Seen, not touched
- `listDispatches` (vs-stock's area) and its web action have no page that calls them. The Inventory home's test still counts by it.

### 24-12-2026, the owner: 15 days

A claim that waits 15 days for the vendor's answer asks for a person: one named default in `workshop-defaults.ts`, shown on the claim, first in the list *With the vendor* and among what waits. No notice every day.

## Review
