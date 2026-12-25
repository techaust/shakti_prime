# Returns, leftovers and warranty claims (vs-returns)

| | |
|---|---|
| Branch | `feat/vs-returns` on GitHub, from `main` after `feat/vs-stock` has merged |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | the brief drafted by seat 5 (lane 544) as part A2 of [vs-stock](vs-stock.md), Opus 5.6; moved here by seat 17 (lane 746); the early check built by seat 10 (lane 822), Opus 5.6 at high; the commands, the screens and the journeys built by seat 10 (lane 840), Opus 5.6 at high; the reads with no screen removed by seat 10 (lane 886), Opus 5.6 at high; the fixes built by seat 10 (lane 903), Opus 5.6 at high; the last mends built by seat 10 (lane 1090), Opus 5.6 at high; joined with `join/two` by seat 19 (lane 1174) |
| State | built to its end on 25-12-2026: the reads, two command changes, one policy, the screens and the journeys; the review's fifteen findings, the rulings and the owner's 15 days; and the last mends A, B, D and E with the quantity that cannot be read; joined with `join/two` at `b8442f5e3` the same day, with C and what the pages showed (`seen`) |
| Next step | the journeys on the joined build and the pictures in the Linux image; then `join/two` takes it, and `fix/fu-goods-and-money` goes on with its point 3 |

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

### 24-12-2026, the lead: the review is in, and what to mend

A strong review. **All fifteen are mended in one round,** 1 first, and the owner's 15 days with them. Rulings:

1. **Finding 1:** a product ends a claim only while it is ours and free: in stock in a hub of the claim's company, on no draft return, dispatch or order, neither written off nor sent back. The state and the place are read under the serial's lock, in the function and not only in the command. A test for each: scrapped, back with the vendor, on a draft return, given to a customer.
2. **Finding 2:** as the reviewer says, one rule for the item over its lines, and the same rule in the form and the command.
3. **Finding 3:** every question of this slice opens as *Turn down this claim* does. The rule for all areas goes to `fix/fu-early-press`.
4. **Finding 6:** a save acts in the record's company with the rights held there, as the page that offered the button read them. *All companies* never gives more than the record's company gives, and never less. A test with a person who has two roles in two companies, for each action of the slice, and one that the right of one company does nothing in the other.
5. **Finding 8:** both start empty.
6. **Finding 11:** a search in the list of products, so that every product can be found, and the sentence while there are more.
7. **A search over each list** (the score's note): yes, for *Returns and leftovers* and *Warranty claims*: customer, serial number, or the return's or claim's number, in the frame's filter row. With 99 claims at a vendor nobody finds one by eye.
8. **What went to leftovers while the bin is counted** stays shown on the return: it is part of what came in and does not tell what the bin holds.
9. **The two indexes no read needs** go, in this slice's migration.
10. **The five reads without a screen** are gone; good.

Then `report: vs-returns fixes`, with the scores you would now give. The same reviewer looks again.

### 24-12-2026, seat 10 (lane 903), in the cloud: the fifteen findings, the lead's rulings and the 15 days

Built and checked on **7ad670d47**; the commits after it change only this file, or nothing. On `feat/vs-stock` at 126b5b3c6, taken in once by a merge commit, with `main` as it holds it (63a819c69) and nothing beyond. This slice's five migrations stand after vs-stock's last, with journal times after it. The failing tests were committed first, finding 1 before the rest.

#### Finding by finding
| No. | Mended | Tested |
|---|---|---|
| 1 | `app.warranty_product_came()` takes the serial's lock and then asks where it is: in stock in a hub's bin of the claim's company, on no draft return, picked for no dispatch that is not delivered, held as leftover for none. Else *This product isn't free in your stock*, beside its box, with the keyboard there. | written off, back with the vendor, on a draft return and one given up, picked, given to a customer, held as leftover; straight at the table, past the command; six races against the write-off and the vendor's return |
| 2 | One rule over an item's lines: what is left of the item is handed down its lines in order, in the read the forms use; the command's bound is the same sum | one item on two lines, by quantity and by serial number: what is offered is taken, one more is refused |
| 3 | Every form of the slice that is fetched opens through one part (`asked-form.tsx`), as *Turn down this claim* does: the page stays, *The question did not open. Check your signal and try again.*, and the next press fetches again. Also *Use leftover stock* and *Start a warranty claim* on a customer's page | a fetch that fails and one that comes; Escape; both journeys press with the network off, then on |
| 4 | The products are read by a part of their own, keyed by the customer, so its failure is its own: said, with *Try again*. *Start the claim* says to wait for them and the keyboard goes to *Try again* | a failed first read, then the claim |
| 5 | The day is the day the claim went to the vendor, from the claim itself, in the band and on the steps | no log at all |
| 6 | Each action takes the rights held in the record's company, and nothing outside it. A read that names a company does the same; the customers and products of *Start a claim* are looked for in each company the person starts claims in | every one of the 16 changes and 20 reads, for a person with two roles in two companies, over all companies and with each chosen; a company not viewed; signed out |
| 7 | The claim's forms read their own products, hubs, bins and vendors, and say when one did not come, with *Try again* | each of them failing |
| 8 | Hub, then bin, both empty. The faulty one's hub follows the new one's until it is chosen; its bin never does | nothing is sent without them |
| 9 | *Decide this first: {item}*, and a return of two items in the journey | axe on it |
| 10 | The order is a link only for whoever opens orders | both |
| 11 | A search by serial number or name over all of a customer's products, shown when there are more than eight; the sentence while there are more; the chosen one stays in sight; the list slides inside itself, so the button stays near | the 201st product, by its number |
| 12 | The step, on a claim the seed made 20 days ago: one written off since is refused, the one that came ends it | the journey |
| 13 | No ring while the place is empty | by eye |
| 14 | The claim's page reads no hub, bin or vendor; a form reads the hubs' names, then one hub's bins | |
| 15 | The search box takes the room there is on a phone | by eye at 320 px |

**The rulings beside them.** Search over both lists (7) by the customer, a serial number or the number, in the filter row; also by the vendor for goods that go back, and by the item among leftovers. What went to leftovers during a count stays on the return (8), unchanged. The two indexes are dropped (9).

**The owner's 15 days.** `WORKSHOP_DEFAULTS.warranty.vendorAnswerDays`, counted in days of India: 14 days say nothing, 15 do. The claim's band and its row then say to ask the vendor; the tab *With the vendor* counts those claims in the colour of what waits, for whoever records the answer. Such a claim is first in the list since the list stands by the day it was sent. No notice is sent.

#### What a search tells
- **A customer's name finds only rows that name the customer to the same person.** Accounts row security keeps customers from a Store Manager, though a return's row names its customer to them, so the returns' search asks a definer, `app.returned_from_customer(text)`: for whom `app.dispatch_order_facts()` is, only customers of dispatches that returns and leftovers came from, and orders only for who sees them. The policies' own answers are its oracle, for each staff role in each company, on both pools. Claims are searched under the customers' own policy, so a role that reads *Name not shown to you* finds nothing by a name.
- A lot of leftovers hidden by a count is found by nothing. No amount is searched.

#### The blind count, company by company
vs-stock found that a person who counts in one company and has another role in the next read, over *All companies*, what is being counted. **Leftover stock had the same leak:** its policy asked the rights of the request, which holds only those of every company. It now asks `app.stock_count_blind()`, once a statement, as the four other tables do, in a migration of its own.
- **The test failed first** (`leftovers-two-roles.test.ts`, 15 cases on both pools): a Store Manager of one company who is General Manager, Project Manager or in Accounts in the next, or Inventory Manager. The table, the list, the lots offered to a dispatch, the tab's number, and the goods that came back (where they stand, and the search by their serial number), over both companies, with one named, and once the count ends. The goods that came back were mended by vs-stock's own migration already; the leftovers were not.
- **Looked for elsewhere:** no function, policy or read of this slice asks that condition any more, and none of its migrations redefines a function vs-stock redefined. `app.returned_from_customer()` answers ids alone, and the rows are read under the policies after it.
- **The guard of reads over several companies** lists the 19 of this slice, each judged by what row security asks of its rows: 13 of whole-company grants alone; *Claims*, one claim, a customer's products, leftovers and the deliveries to start from also read an order or a customer by its own rule; the customers to start a claim for are read company by company. Three entries of reads that are gone were taken out.
- **One helper for a read that names a company:** `readAsHeld()` in `actions/support.ts`. vs-stock's 16 reads use it in place of their own copy, the same lines; `narrowedRead()`, which nothing called any more, is gone.

#### Decided here
- A search holds the text as typed, in any case, and does not guess at spelling, so the rows keep the list's order. The numbers beside the tabs stay those of the whole lists.
- A serial number is looked for from three characters.
- A list over *All companies* still takes the rights held in every one of them. A person who reads stock in some alone gets the first of those, named in the filter, as the finder does.
- The search over a customer's products shows from the ninth, and *I do not know yet* then stands first, since below 200 products nobody would find it.
- The empty search box holds *Name, serial, number*, which fits it on a phone and on a computer; its name to a screen reader is the whole sentence. The list's filter row has a word for that (`hint`), for whichever list needs it.

#### Found and mended beside the findings
- **The number boxes, tried one by one** (`number-boxes.test.tsx`, 42 cases): record a return, log a leftover, decide an item, write a leftover off, use a leftover, each with 12.5, 0.125, a number that is none, one too many. **Use leftover stock left a lot out in silence** when its number could not be read ("1,5"), took the others, and sent one past what the lot holds. Now it says so at the box, keeps what was typed and takes nothing. The other four were right. All five now ask the kit's `numberProblem()`, and a number with four decimals is told so (*Write a number with up to three decimals.*), where it was asked for a number above zero. The picking screen's own box is vs-stock's and does the same.
- **A search of returns by whoever counts stock took 0.6 seconds** at volume, since every serial number of the companies was asked whether a count hides it. Only the returned ones are asked now. **The used leftovers were worse, 1.4 seconds,** found when everything was measured again: they and the claims look their serials up the same way now.

#### Plans at volume
The volumes of the early check, 100 runs of each on both pools under the viewer's policies, on 24-12-2026; all 24 rows are in [stock](../../04-architecture-appendix/stock.md#the-returns-leftovers-and-warranty-claims-screens-reads-vs-returns).

| Read | Who | p95 (`app_user`, `app_reader`) |
|---|---|---|
| Leftovers, first page | an Inventory Manager | 57 ms, 66 ms |
| the same, while hubs are counted | a Store Manager; one who counts in one company of four | 107 ms, 146 ms; 86 ms, 95 ms |
| The three tab numbers, while hubs are counted | the same two | 22 ms, 23 ms; 26 ms, 25 ms |
| Leftovers for 40 items of a dispatch, counted | the same two | 16 ms, 14 ms; 25 ms, 26 ms |
| Finished returns, a word 2,000 customers have | an Inventory Manager | 105 ms, 96 ms |
| the same, while hubs are counted | a Store Manager | 183 ms, 188 ms (591 ms and 613 ms before) |
| Leftovers, a customer | an Inventory Manager | 158 ms, 170 ms |
| Leftovers that were used, nothing found | a Store Manager | 179 ms, 195 ms (1,403 ms and 1,384 ms before) |
| Finished claims, nothing found | a Store Manager | 187 ms, 168 ms |

The rows of the open tab go by `stock_returns_entity_kind_state_idx`, `surplus_pool_entity_state_idx` and `warranty_claims_list_idx`, a returned serial by its key, a customer's products by `serials_account_idx`; no plan asked for an index. **Once, before that last mend, one connection answered a Store Manager's first page of leftovers in 436 ms** at p95; five later runs stayed at 95 to 146 ms. The cause was not proven: most likely the plan `app.stock_count_hidden()` keeps for each connection, which is vs-stock's function and was left as it is. The lists with no search, their tab numbers and their first pages stand as before without the two indexes that went.

#### Checks
On **7ad670d47** unless a commit is named; each heavy one through the lock.

| Check | Result |
|---|---|
| Typecheck, whole | clean, all 12 packages, nothing from the cache |
| Lint, one package per command, `web` in four parts | clean in every part, on 16e2a38c6; what changed after it (one unit test, the two folders of the certificate's form) linted again, clean |
| Format, copy lint, generated documents, documents' links | clean; nothing to generate; one broken link, not this slice's (*Open*) |
| Unit tests | contracts 382, ui 256 (both on 16e2a38c6); db 249; domain 4,466; web 3,632 passed, 1 skipped |
| Security suite whole, on the integration script's own database | on 91260b77c: db 3,975 and domain 3,832 passed, web 987 passed, 3 skipped, **1 failed by chance** (*Open*); `dbverify` clean. The script therefore ended INTEGRATION FAILED |
| The web part whole again | **988 passed, 3 skipped**, all green, on the slot's own Postgres. A run before it, on a scratch database, had one red case: that database has a stand-in for `pg_cron` without the column `tests/jobs-check.test.ts` writes; the palette's case passed in both |
| Build and page weights | clean; 140 of 140 pages |
| Journeys `returns.spec` and `warranty.spec`, retries off, axe on each page and question | on 91260b77c: 34 of 34 on a computer in light, in dark and on a phone |
| The eleven older specs around them (`customers`, `dispatch`, `dispatch-gates`, `inventory`, `inventory-home`, `job-costs`, `labels`, `orders`, `procurement`, `purchase-orders`, `stock-counts`) | on 91260b77c: 98 of 98 on a computer in light; 96 passed and 2 skipped, as they are written, on a phone |
| `dispatch-gates`, `orders` and `dispatch` once more, after the certificate's form | 45 of 45 on a computer in light, 45 of 45 on a phone |

Each run of the journeys started from its own copy of one newly seeded database. Two unit cases were red on the first go and are mended: the approved defaults did not hold the 15 days yet, and the generated documents were older than the last migration. **Not run:** the older specs in dark, Lighthouse, and the pictures against the Linux baselines, which the lead's prep makes.

#### My scores now
| | Returns and leftovers | Record a return, log leftovers | One return | Warranty claims | Start a claim | One claim |
|---|---|---|---|---|---|---|
| 1 Tokens, shared parts | 10 | 10 | 9 | 10 | 9 | 9 |
| 2 The one layout | 10 | 10 | 9 | 10 | 10 | 10 |
| 3 Actions | 9 | 10 | 10 | 9 | 10 | 10 |
| 4 Way in, way back | 10 | 10 | 10 | 10 | 10 | 10 |
| 5 Words and states | 9 | 9 | 9 | 9 | 9 | 9 |
| 6 Accessibility | 9 | 10 | 9 | 9 | 10 | 9 |
| 7 Weight | 9 | 9 | 9 | 9 | 9 | 9 |
| 8 Journey, pictures | 9 | 9 | 9 | 9 | 9 | 9 |
| 9 Beside the drawing | 10 | 9 | 9 | 10 | 9 | 9 |
| 10 Critique | 9 | 9 | 9 | 9 | 9 | 9 |

What keeps each from 10:
- **1 and 2:** the box in which an item is decided is that page's own; the list of products that slides inside itself is the claim's own, since the kit's radio buttons have no long list.
- **3, the lists:** on a phone the row's button stands on the left under the card, as the kit draws it.
- **5:** a quantity has no unit; a date can break over two lines on a narrow phone; a Store Manager reads *Name not shown to you* down the list of claims.
- **6:** the names in a phone's list and the links beside a record are 22 and 19 px high, the kit's.
- **7:** inside the limits, but Lighthouse did not run here.
- **8:** the baselines are made in the Linux image by the lead's prep; I looked at pictures of my own.
- **9:** *what the drawing shows and is not built*, in the table of the first report, without its line on the search and the one on the days.
- **10:** the finder still shows deliveries with nothing left to return among the others, and the sentence *Ask {vendor} for an answer* fills two lines of its column.

#### Open
- **For vs-stock, which has said the same of its area:** nothing here sends what a person last read (`seen`); the helper of `fix/fu-read-then-done` is reported and reviewed on its branch, but not on `main` or on vs-stock, and taking that branch in was no small step. What this slice's commands take is bound by what is left at the moment of saving, and a step a claim or a return is past is refused (*Refresh the page to see where it stands*). Two people who each decide 2 of the same 5 metres still do so twice: that is what `seen` would catch. Left to it: *update*, *receive*, *send* and *decide* of a return, and *put back* of a held leftover.
- **For the lead:** `app.stock_count_hidden()` and its plan for each connection, above, should a counter's page be slow one day.
- **For the lead, a test of `main` that fails by chance:** `apps/web/tests/actions.test.ts`, *search the palette for a stock reader*, was the one red case of 991 in the web suite's first run. It searches by the last six letters of its random tag and expects no customer. The customer search also finds a name that resembles the text (`pg_trgm` word similarity of 0.4 or more), and three shared runs of letters are enough: tried with 200,000 random tags, about 2 in 10,000 resemble one given name of the suites, and 6 of 1,000 resembled one of the 22 seed customers. With some hundreds of customers that other suites make in company 1 that is a few in a hundred runs. **No read opened too much:** an Inventory Manager holds `crm.account.read` for the company, so the customer is theirs to read. Neither this slice nor vs-stock touched the search, its definer, the policy or the test. The mend is one line: search by the whole tag.
- **For the lead, the order page's weight** (`/orders/[entityId]/[orderId]`, limit 212 kB): 210.9 kB on vs-stock, 212.1 kB here, with **the very same 61 modules** on the page and not one of this slice. The bundler put them in two files instead of one, and two compress worse than one by 1.2 kB. The form that records a DCR certificate number is therefore fetched when it is asked for, as on a serial number's page; the page is at 210.6 kB, 140 of 140 pages are within their limits and no limit was changed; that part is vs-stock's (`serial-dcr.tsx`), its button now stands in a file of its own.
- **A link in another run file is broken** (`fu-label-files.md` names a branch as if it were a document); not this slice's.
- **The lead's prep:** the Linux pictures of both specs. The new and changed ones: the two lists (their search box), `warranty-replace-dialog` (the hub, then the bin) and the first return, now of two items.
- *Usage:* Opus 5.6 at high, seat 10 (lane 903).

### 25-12-2026, the lead: a line whose quantity cannot be read

Found by seat 19: the return's form skips a line whose quantity it cannot read and says nothing (`typedQty` in `apps/web/src/screens/returns.ts`; it takes no comma at all). It names the line and what to write instead, and nothing is saved without it. When `feat/vs-stock` is on `main`, it takes the whole product's rule (`packages/ui/src/commas.ts`); until then the sentence alone. With the next round of mends.

### 25-12-2026, the lead: the last mends, after seat 9's check

**A, B and E** as the check proposes, each test seen to fail with its rule taken out. **C:** the rule of the comma for the whole product comes with `feat/vs-stock` (`packages/ui/src/commas.ts`, `typed-money.ts`); this branch takes it when that is on `main`, with a case for the credit note's amount and for the return's form (the entry of 25-12-2026 above). **D:** as the claim's own page does: `app.dispatch_order_facts()` names the customer to whoever may read that company's claims, in the list and in the search, with a case for a person of two roles.

Do A, B, D and E now. Then lint, types, the unit tests, the suites and the journeys of the area, and `report: vs-returns ready`; C comes with the merge of `main`, which the lead calls. No further review.

### 25-12-2026, seat 10 (lane 1090), in the cloud: the last mends

A, B, D, E and the quantity that cannot be read are built, each with a test seen red without its rule. One migration goes after the last (`0485_vs_returns_claims_and_drafts_rls`); `main` and vs-stock were not taken in. No skill of the brief's list applied to the change. C waits for the merge of `main`.

#### The points
| No. | What changed | Where | Test |
|---|---|---|---|
| A | nothing in the code: the lock is held by a test now. A write-off's transaction is kept open, the claim's end is started, seen to wait in `pg_stat_activity`, and refused as *not free* once the write-off is saved | `app.warranty_product_came()`, as it was | `packages/domain/tests/commands/warranty-product-came.test.ts:487` |
| B | **a draft return locks its serial numbers** before it reads them, in making it and in changing it, so a claim's end, a write-off and another order's draft wait for it or are seen by it | `app.stock_return_set_lines()`, which `app.stock_return_create()` and `app.stock_return_update()` both call; the new migration, line 51 | the same file, `:498` and `:509`; `packages/domain/tests/commands/returns.test.ts:1398`, four cases |
| D | **a claim names its customer to whoever reads that company's claims,** in the list and by the search | `app.warranty_claim_customers()` and `app.warranty_claims_of_customer()`; `packages/domain/src/queries/inventory/claim-work.ts:70` and `:112`, `warranty.ts:91` | `packages/domain/tests/queries/claims-two-roles.test.ts`, 7 cases; `claim-work.test.ts`; `record-search-candidates.test.ts`, 5 |
| E | nothing in the code: the direct write tries another company's product too | the condition on the company, as it was | `warranty-product-came.test.ts:288` |
| The quantity | **the return's form names the item and what to write:** *Write the quantity of Pipe 2 inch in digits, with a point for a part, like 2.5, or leave it empty.* Nothing is saved, the box keeps what was typed and the keyboard goes to it | `apps/web/src/components/returns/source-form.tsx:224`, `returns.form.noNumber` in `en.json` | `apps/web/src/components/returns/number-boxes.test.tsx:195`, for a customer's return, one to a vendor and leftovers |

**Seen red with the rule taken out,** in a scratch database, 47 cases each time, then put back and all green:

| Taken out | Red |
|---|---|
| A: `for share` | 3: the write-off that came first, the draft that came first, and the other two after the claim |
| E: the company's condition | 1: the row's own policy refuses it then, and not the rule that names why |
| B: the lock of the draft's numbers | 4, among them two on the return itself |

The form's three cases and the cases of D were red on the code as it was.

#### Decided here
- **B, the order of the locks.** The order, then the return, then the numbers in the order of their ids: as every movement takes them after its balances, so nobody waits in a ring. The claim's end holds its claim and one number and then waits for nothing. Tried: the claim's end against a draft and against a write-off, and a write-off against a draft, each in both orders with one transaction held open; and a draft and a write-off that name the same three products the other way round, six times at once.
- **B closes a little more than was asked.** A draft that came while a write-off was being saved took the written-off product, and so did a changed draft what another order's draft had just taken. Both are refused now (*return_serial_invalid*). Two new drafts of a company already waited for each other, on the return's number.
- **D, not `app.dispatch_order_facts()` itself.** It answers by dispatch, and a claim need not know its product, nor so a dispatch. Two functions beside it answer by claim, with the same rule: a person, the claims' own read rights, the companies asked for. `app.dispatch_order_facts()` is as on `main`, so nothing that reads it changed.
- **D opens this much and no more:** the customer's name and the site's village, to who reads the claim. **A Store Manager therefore reads whose claim it is,** where *Name not shown to you* stood down the whole list; the returns and the dispatches told them already. Two cases that held the old rule were turned round for it. Without the claims' right in a company, or of another company, no name comes; an agent, a voice session and the platform are refused, on both pools.
- **The claim's own page says the same as the list,** or a Store Manager would read the name in the list and lose it on the page. *Open the customer* there stays for who reads the company's customers.
- **Six readers in the tests** were made up without a row among the people; the function asks for one, as D2's does. They are real test people now (`warranty.test.ts`, `inventory-home.test.ts`).
- **The other three number boxes** (decide, write off, use a leftover) ask about one item, named above the box, and keep their sentence.

#### Plans at volume
The volumes of the early check, 100 runs on both pools under the viewer's policies, on the code of c89e314ff; the rows are in [stock](../../04-architecture-appendix/stock.md#the-returns-leftovers-and-warranty-claims-screens-reads-vs-returns).

| Read | Who | p95 (`app_user`, `app_reader`) | Before |
|---|---|---|---|
| Finished claims, first page | an Inventory Manager | 11 ms, 14 ms | 14 ms, 13 ms |
| Finished claims, a word 2,000 customers have | an Inventory Manager | 82 ms, 69 ms | 93 ms, 110 ms |
| the same, while hubs are counted | a Store Manager; one who counts in one company of four | 150 ms, 127 ms; 92 ms, 80 ms | |
| Finished claims, nothing found, counted | a Store Manager | 166 ms, 163 ms | 187 ms, 168 ms |
| One claim | an Inventory Manager | 9 ms, 8 ms | |

The lock of a draft's 15 numbers takes 0.7 ms, by `serials_entity_item_idx` and then the key. No plan asked for an index.

#### Checks
The code is that of **d9e24e1e0**; **538a8e98c** before it differs by comments in three files and by two test files. Each heavy one ran through the lock.

| Check | Commit | Result |
|---|---|---|
| Typecheck, whole, nothing from the cache | 538a8e98c | clean, 12 packages; contracts and domain again on d9e24e1e0, clean |
| Lint, one package per command, `web` in four parts | 538a8e98c | clean; the folders changed after it again on d9e24e1e0, clean |
| Format, copy lint | 538a8e98c; format again on the last tree | clean |
| `pnpm db:generate`, `pnpm db:docs`, `machines:docs` | d9e24e1e0; 538a8e98c | nothing to generate, nothing left to write |
| Documents' links | 538a8e98c, and the last tree | one broken, `fu-label-files.md`, not this slice's |
| Unit tests | 538a8e98c | contracts 382, ui 256, db 249, domain 4,466, web 3,635 passed and 1 skipped |
| Security, `db`: the 13 files that touch returns, claims, stock, grants or the readers | 538a8e98c | 1,297 passed |
| Security, `domain`: the 49 files that use the stock area's commands, reads or fixtures | d9e24e1e0, a new database | 771 passed |
| Security, `web`: the four files of the area | 538a8e98c | 25 passed |
| Build and page weights | d9e24e1e0 | clean; 140 of 140 pages, `/inventory/warranty/new` 190.7 of 200 kB, `/inventory/returns/new` 191.4 of 205 kB |
| Journeys `returns.spec` and `warranty.spec`, retries off, axe on each page and question | d9e24e1e0 | 34 of 34 on a computer in light, in dark and on a phone, each on its own copy of a newly seeded database |

**Red on the way, and mended:** the `domain` files ran first on 538a8e98c with 4 of 771 red. Two were the Inventory home's readers with no row among the people. One was a search by a claim's number that met the digits in the names of my new customers; those hold letters alone now. One was the report of orders waiting for stock, which lists 100 and had more than that in a database the files had filled several times; on a new one it is green.

**Looked at,** on the production build: the return's form with "1,5" on a computer and a phone, and a Store Manager's finished claims, each with its customer. **Not run, as the lead said:** the whole security suite (no function that others stand on changed), the older journeys, Lighthouse, and the pictures against the baselines.

#### Open
- **For the merge of `main`:** C, the whole product's rule of the comma, with a case for the credit note's amount and one for the return's form: its sentence says *with a point for a part*, which stays right only if the rule refuses "1,5" as well. And `fix/fu-read-then-done`: nothing here sends what a person last read (`seen`), as said on 24-12-2026.
- **`checks-ok`, the owner's:** `apps/web/js-budget.json` has one new line, `/inventory/warranty/new` at 200 kB. No limit was raised.
- **The lead's prep, the Linux pictures** of both specs in the three projects: `return-form`, `return-to-decide`, `return-send-dialog`, `returns-list`, `leftovers-list`, `warranty-list`, `warranty-start`, `warranty-replace-dialog`, `warranty-send-dialog`, `warranty-answer-dialog`, `warranty-raise-dialog` and `warranty-claim-closed-gm`. This round changed none of them.
- **For the lead to know:** a Store Manager reading a claim's customer is the consequence of the ruling on D; say so if it was meant for people of two roles alone, which the database cannot tell apart from a Store Manager over *All companies*.
- *Usage:* Opus 5.6 at high, seat 10 (lane 1090).

### 25-12-2026, 17:15, the lead: Stock is on the collecting branch; now the returns

`join/two` holds `feat/vs-stock` (`025369ede`) since 17:15. Take `origin/join/two` into this branch by one merge commit:

1. **Drop the six migrations of Stock** that stand here under other numbers, and move only the returns' own behind the last one there.
2. The commands of `join/two` win (`counts.ts`, `dispatch.ts`, `returns.ts`: they are held to what the page last read, `seen`), with this branch's own pieces put in whole; `dispatch.ts` and `returns.ts` join without a clash and must be read all the same. The lines of `feat/vs-returns` in `as-read-list.test.ts` move to ASKS.
3. Its words win for what it renamed. "On the staff" is `app.on_staff()`. No limit is raised.
4. The whole checks, the suites, the journeys of returns, leftovers, warranty and dispatch. `report: vs-returns joined`. `fix/fu-goods-and-money` waits for this one with its point 3.

### 25-12-2026, seat 19 (lane 1174), in the cloud: joined with `join/two`

**Taken in:** `join/two` at `6333f82e7` by one merge commit (45befb593); then, on the coordinator's word, two small ones: `187def5d7`, five test files (a748dffb1), and `b8442f5e3`, the assistants' mended suites (c2a81bc84). Nothing of `join/two` after that.

#### Point 1, the migrations
- Stock's six stood here as 0474 to 0479 and there as 0505 to 0510, byte for byte the same, so they went. The returns' six are now 0511 to 0516 (`vs_returns_product_came` to `vs_returns_claims_and_drafts_rls`), their SQL unchanged. `db:generate` finds nothing; `db:docs` and `machines:docs` have nothing left to write.
- Of what the six redefine, `app.stock_return_set_lines()` and three dropped indexes alone stood before, and no migration of `join/two` touches one of them. Nothing of the returns asks who is on the staff.
- One meeting to know: the reversal of a receipt is refused by the same name (`goods_receipt_moved_on`) when its product ended a claim. That refusal names no movement, so the page says the plain sentence and offers no movement to reverse, which is right.

#### Point 2, what the page showed
- This branch had changed nothing in `counts.ts`, `dispatch.ts`, `returns.ts` and `surplus.ts`, so `join/two`'s stand whole. I read `returns.ts`, `surplus.ts` and `dispatch.ts` line by line; `counts.ts` is the very file of `join/two`, and I did not read it again. The sheet that `returns.ts` compares with is read by this branch's `readReturnSheet()`, which gives the reason, the lines, their bins and their serials as before.
- The four lines of `feat/vs-returns` stand on ASKS, and `seen` is required in their contracts.

| Command | Screen | What it sends | When it changed |
|---|---|---|---|
| `inventory.return.receive` | the question *Take these goods in?* | the lines: item, quantity, bin, serials | the question shows the goods as read and as they are now; the next press is of those |
| `inventory.return.send` | the form *Send these goods to …?* | the same | the same, above the form's buttons; what was typed stays |
| `inventory.surplus.unhold` | *Put back* on a dispatch and on its picking | how much the line holds | the line shows both quantities; the other lines keep theirs |
| `inventory.return.update` | none | its reason and lines | no screen edits a return, so only the action and the tests send it |

An item that came on the return since has no name on the page. It is then only said that the goods changed, with *Open this page again*, and no press agrees to them.

#### Point C, the comma

| Box | Reader | Taken | Refused, with its sentence |
|---|---|---|---|
| a return, goods back, leftovers | `lineQty()` | 1,200 | 1,5 and 1,2,3 |
| how much of an item to decide | `lineQty()` | 1,200 | the same |
| how much to write off | `lineQty()` | 1,200 | the same |
| how much of a lot to use | `lineQty()` | 1,200 | the same |
| the credit note's amount | `moneyFromTyped()` | 1,200 and ₹ 1,25,000.5 | 1,5 and 12,50 |

Four sentences did not say where the point goes and now do: *Write a number above zero, with a point for a part, like 2.5* (three) and *Write an amount above zero, with a point for the paise, like 1200.50*. `typed-commas.test.ts` holds them, the return's own sentence and the reader.

#### Point 3 and the sweep
- Of the 581 sentences that this branch brings or changes, none holds a word that `join/two` gave up; *supplier* is *vendor* in all of them. `en.json` and the copy lint's list hold no key twice. Two sentences are new (*The goods on this return*, *from bin …*) and one is gone.
- Every spec was compared with the 1,632 sentences that are gone or reworded: none names one.
- The questions *Use leftover stock*, *Write off* and *Start a warranty claim* come through `usePartOnPress()`, as Stock's do. `AskedForm` stays for a return's and a claim's page, whose forms an address can open too, with no press.
- `searchParam()` stood twice; the returns' own is gone. Three casts of an address went, and two branches of a search test that nothing reached any more.
- No limit in `js-budget.json` is raised. `/inventory/warranty/new` at 200 kB is this branch's own new line, as before, and needs the owner's `checks-ok`.

#### Tests added
`as-read.test.tsx` 8 and `late-parts.test.tsx` 3; 5 cases of the credit note; two more values in each number box's cases; the reader and its five sentences in `typed-commas.test.ts`. The domain's cases of `seen` are `join/two`'s, with every caller now sending what it read (`returnSeen()` in `tests/fixtures/seen.ts`).

#### Checks

| Check | On | Result |
|---|---|---|
| Format, copy lint | 7f5aba427 | clean |
| Typecheck, all workspaces | 7f5aba427; `db` again on 12db85773 | clean, 12 tasks |
| Lint, whole | 7f5aba427, then 12db85773 | two errors in `record-search-candidates.test.ts`, mended; then clean |
| Unit tests | 7f5aba427 | contracts 403, ui 309, db 259, domain 4,863, tokens 218, voice 51, voice-agent 72, copy-lint 20, tally-connector 151 passed and 1 skipped, web 5,269 passed and 1 skipped |
| Security, `db`, whole, on the new database | 7f518a072 | 4,076 passed |
| Security, `domain`, whole | 7f518a072 | **33 of 5,103 red**, in 10 files: see below |
| Security, `domain`: those 10 files, `phase4-sweep` and every file of returns, leftovers, warranty, dispatch and counts (44) | c2a81bc84 | **908 of 909 passed, one timed out**: see below |
| Security, `web`, whole | c2a81bc84 | 1,119 passed, 3 skipped |
| Build and page weights | 7f5aba427 | clean, 200 pages |
| Documents' links | the last tree | two broken, `fu-label-files.md` and `vs-assistants.md`, neither this slice's |

- **The 33.** The ones of `agent-refusals.test.ts` were mine in part: the four commands had no `seen` in `command-inputs.ts`; they have it now. The others were `join/two`'s, and its `b8442f5e3` mended them. The whole `domain` suite did not run again after that merge.
- **The one that timed out:** `order-views.test.ts`, *count as many as they list, for each reader over what they read*, over its 20 s. It failed again run alone. With a longer limit on the command line it passes in 38 s, so its numbers are right. It passed within the limit in the first whole run, when the database was newer. No limit is raised in the code. **The message of the empty commit 7f5aba427 says that the domain's files pass; this one did not.** On a new database (e47154292) the file passes, 8 of 8, and that case takes 4.2 s: the list's cost grows with what a day of suites leaves behind, 38 s against 4, which is worth a look before the orders are many.
- `record-search-candidates.test.ts`, after its two mended lines, on a new database: 38 of 38.

Sizes in kB, of the limit: `/inventory/dispatch/[id]/pick` 195.6 of 206, `/inventory/warranty/new` 191.8 of 200, `/inventory/returns/[id]` 191.6 of 210, `/inventory/returns/new` 191.2 of 205, `/inventory/surplus/log` 191.2 of 205, `/inventory/dispatch/[id]` 189.1 of 211, `/inventory/serials/[id]` 183.3 of 211, `/inventory/warranty/[id]` 183.2 of 188, `/inventory/returns` 181.9 of 184, `/inventory/dispatch` 181.0 of 184, `/inventory/warranty` 181.0 of 191, `/inventory/surplus` 176.4 of 210.

#### Journeys and pictures
Run by the seat on the build of 7f5aba427, in the Linux image, each project on a new database of its own: `returns`, `warranty`, `dispatch`, `dispatch-gates`, `inventory-home`, `labels`, `inventory`, `orders`, `customers`, `job-costs`, `handover` and `stock-counts`.

| Project | Passed | Failed |
|---|---|---|
| desktop-light | 111 | 0 |
| desktop-dark | 109 | 0 |
| phone | 109 | 0 |

- **Pictures:** twelve in each project, seven new and five changed, all of `returns` and `warranty`: `return-form`, `return-to-decide`, `return-send-dialog`, `returns-list`, `leftovers-list`, `warranty-list`, `warranty-start`, `warranty-replace-dialog`, `warranty-send-dialog`, `warranty-answer-dialog`, `warranty-raise-dialog`, `warranty-claim-closed-gm`. Each was looked at; a further run of `returns`, `warranty`, `inventory-home` and `dispatch`, on new databases, matched every one. No other picture of these journeys changed.
- **Two would not have held, mended in the journeys:** `warranty-start` showed serial numbers and a run's number that are new every time, since its cover looked for a `radiogroup` and the page has a `group`; on a phone the cover now hides the two buttons of the bar too. `warranty-replace-dialog` on a phone held the fading message *The question did not open*; it and `return-send-dialog` now wait until no message stands.
- The journeys not named here were not run on the joined tree.

#### Open
- **For the lead:** `inventory.return.update` has no screen. The lines of `feat/vs-stock` in the list (a dispatch's *Ready to go* and *Cancel*, the counts, *Adjust*, a hub and a bin) still wait: their `seen` is optional, and they are Stock's. `fix/fu-goods-and-money` can go on with its point 3.

## Review

_Lane 885, seat 2, on `a47bc90f1`, and lane 886's change to it up to `6d06b8b57`: the slice's diff on `feat/vs-stock`, the cases by data on the slot's Postgres through the real commands and queries, and the production build in the browser with the journeys' own people._

**Verdict: not ready to merge. One high finding blocks it: number 1.** No critical one. Numbers 2 to 7 are medium; I would fix them in the same round, since each is small and four of them are what a person meets on a weak signal or during a count.

Lane 886 changed nothing a screen shows, so all 15 findings stand, with the lines as they are at `6d06b8b57`. Findings 1 and 2 came back the same on it, on a new database.

#### Findings

| No. | Severity | Where | What is wrong, and the case that shows it | Fix |
|---|---|---|---|---|
| 1 | **High**, confirmed by data | `0458_vs_returns_product_came_rls.sql`, `app.warranty_product_came()`; `settleWarrantyClaim` in `packages/domain/src/commands/inventory/warranty.ts` | **A product we no longer have ends a claim.** The receipt, the vendor, the day and one claim a product are checked; where the product is now is not. I received a pump from the claim's vendor, wrote it off as a loss, then ended the claim with it: the claim closed, its product `scrapped`. The same after the pump was sent back to that vendor (`with_supplier`): closed. The same while it stood on a draft return to that vendor: closed. One sent back is the plain case: the vendor owes us one again, and nothing says so any more. One written off did come, so it is the lead's word that decides it; the note for this review names both. | In the trigger, under the lock it already takes: refuse a serial that is scrapped or with the vendor, and one on an open return to the vendor, with a reason and a sentence of its own. A product since sold or delivered did come, so it should still count. Tests for the three cases, and twice at once against the write-off and the return's sending |
| 2 | Medium, confirmed by data and in the browser | `DISPATCH_LINE_LEFT`, `packages/domain/src/queries/inventory/returns.ts:220`; `sourceLines()`, `apps/web/src/screens/returns.ts:175` | **The form offers more than the command takes** when a delivery holds one item on two lines. 5 and 5 delivered, 8 logged as leftovers: *Log leftovers* says "At most 4." I typed 4, and it was refused: "That is more than was delivered and not yet brought back." 2 were left. *Record a return* offers 2 on each line and refuses 2 with 2. | Bound the item over its lines, not each line alone: hand what is left down the lines in order, so that they add up to it |
| 3 | Medium, confirmed in the browser | `claim-tasks.tsx:19-24`, `return-tasks.tsx:18`, `leftover-more.tsx` | **With no signal, pressing a step loses the page.** The first press on *Record the answer*, *Send it* (a return) or *Write it off* fetches the form's code; with the network off the whole page becomes "Something went wrong on our side". With the signal back, *Try again* shows the page, and the next press breaks it again (*Record the answer*): only a reload helps. *Turn down this claim* beside it does it right: "The question did not open. Check your signal and try again." The same way of fetching stands in vs-stock's `item-tasks.tsx`, `hub-tasks.tsx` and the counts, which are that slice's | Catch the failed fetch, keep the page, say the sentence that is there already, and fetch again at the next press |
| 4 | Medium, confirmed in the browser | `new-claim-form.tsx:75` and `:102` | **Start a claim goes silent when the products do not load.** `read()` runs in the same press as `setCustomer`, so the failure is kept under the customer before and never shown. I chose a customer with the network off, waited, put the network back, wrote what is wrong and pressed *Start the claim*: no products, no sentence, no *Try again*, nothing happens. Only choosing another customer helps. | Give the failure the account it was asked for, or use `useQuery()` without a key; and let *Start the claim* say the product is missing while none are loaded. A test with a failed first read |
| 5 | Medium, confirmed by data and in the browser | `claim-record.tsx:94-98` | **"Sent: . Their number: VE-200."** The day comes from the stock movement, which a live count hides from whoever counts. A claim sent through the commands, a count of that item started: the Store Manager's log holds *Reported* alone and the band has no day, while their list of claims gives the day for each one at a vendor. A log that did not load gives the same. | Take the day the claim reached its state, as the list does |
| 6 | Medium, confirmed in the browser | `narrowedRead()`, `actions/support.ts:140`, and the commands' actions of returns, leftovers and claims | **A person with different roles in two companies cannot work in either from *All companies*.** An Inventory Manager of company 1 who is Store Manager in company 2: the rows and pages offer *Decide*, *Send*, *Give a replacement*, *Record the answer* (each company's own rights), and *Save* and *Close the claim* answer "You don't have access to this" (the rights held in both). *Record a return* says "The list did not load", with company 1 chosen too. *Start a claim* finds no customer. Choosing the company in the header helps, and nothing says so. The pattern is vs-stock's; the finder and the claim form are this slice's. | Where an input names a company, act with `signedInIn(entityId)` (`actions/support.ts:40`), which is there for this |
| 7 | Medium, confirmed by reading | `inventory/warranty/[id]/page.tsx:101-103` and `:122-124`; `claim-dialogs.tsx:74` | **A failed read is told as nothing.** Products, hubs and vendors that did not load become empty lists: *Find the product* then says the customer has none, and *Send it* has no vendor to choose. The rule is that a failed read keeps the page and offers *Try again*. | Hand the failure on, and show it in the form |
| 8 | Low, confirmed | `BinSelect`, `claim-dialogs.tsx:33` | The faulty one's quarantine bin, and the new one's, stand chosen already: the first of any hub ("CA-01, Back store, dark"). The new one is checked by its serial number; the faulty one is not, so it lands in another town's bin without a word. A return's *Which bin?* starts at "Choose a bin". | Start both empty, or at the hub of the other |
| 9 | Low, confirmed by axe | `en.json:15700` | *Decide this first* is read out as "Decide {item} first" (WCAG 2.5.3): who speaks the words on the button is not understood. `label-content-name-mismatch` on every size. The journey's return has one item, so its check never meets it. | "Decide this first: {item}", and a second item in the journey |
| 10 | Low, confirmed in the browser | `sourceHref()`, `leftover-list.tsx:19` | A leftover logged from an order leads a Store Manager to "We couldn't find this screen". The return's page checks `crm.account.read` first. | The same check |
| 11 | Low, confirmed by reading | `claim-dialogs.tsx`, `new-claim-form.tsx` | More than 200 products: the read says there are more (`more`), and neither form tells. A pump beyond them cannot be found. | One sentence, or a search |
| 12 | Low, confirmed | `e2e/warranty.spec.ts` | No journey ends a claim with a product that came: it types one wrong number and goes on with the credit note. I did it by hand; it works. | The step, once 1 is fixed |
| 13 | Low, confirmed in the browser | `claim-tasks.tsx:160`, `return-tasks.tsx:172` | After the last step the keyboard's place is an empty box, so a stray blue dot stands above the way back. | No ring while it is empty |
| 14 | Low, confirmed | `inventory/warranty/[id]/page.tsx:102` | Still reads every hub with every bin (`listHubs({})`) to replace or send, which vs-stock's shared rules end. Its slow copy is gone, so only the weight is left. | The hubs' names, then one hub's bins |
| 15 | Low, confirmed in the browser | the finder's search, at 320 px | "Customer or dispatch" is cut off in its box, with room beside it. | Let it fill the row on a phone |

**For the lead to decide, no finding.** While a bin is counted, the return's page still tells the counter how much of that return went to leftovers (4.375 of the 11.5 the bin held), though the movement itself is hidden from them. The delivery's sheet tells what was picked in the same way, and `main` does both. It is a part of what came in, never what the bin holds.

#### By data
On two real connections where it says so; every case through the commands, under each role's own rights.

| Case | What came back |
|---|---|
| Ended with another vendor's product, or one received before the claim was sent | refused, by the builder's tests, which I ran |
| With the faulty one's own number, or the one the customer was given | refused: "didn't come from the claim's vendor" |
| With one already used | refused: "Another claim already ended with this product" |
| Written off, sent back, on a draft return | **taken: finding 1** |
| One product, four claims at once, 15 times | one claim ended each time |
| A credit note and a product on one claim at once, 15 times | one of the two each time, never both |
| The claim ended while its receipt is taken back, 100 times (22 won by the receipt) | never both |
| A receipt taken back, then the product received again | refused, then taken |
| A claim on a warranty that ended yesterday, or with none, by the customer or by the serial alone, or named later | refused each time, and no claim is left; the last day itself is taken |
| The same product claimed three times at once, 20 times | one claim each time |
| A serial of another company, or not with a customer | refused |
| Every role and agent starting a claim | the Executive and the Inventory Manager; every other refused |
| The leftovers' bin under a count, 20 reads on both pools | no lot, balance, movement or number of it reaches the Store Manager, and the tab says 0 as the list does; the Inventory Manager still sees all |
| Six tabs against their lists, page by page, 19 roles and agents, four sets of companies | every number is its list's; no row of a company not asked for; who may not read is refused both |

#### In the browser
As the Inventory Manager, Store Manager, General Manager, Accounts, Executive and Project Manager, who each see what they should: buttons for the first and the Executive alone, the costs for Accounts and the Executive alone. The tele-caller, Team Lead, Lead Converter, HR and the Field Engineer get no screen. At 1280, 400 and 320 px, in light and dark: nothing runs past the page, axe finds number 9 alone. By keyboard, in the forms I opened: the focus goes in, round, back to its button on Esc and to what waits after a step. A double press acts once. A save with no signal keeps what is typed and goes through later.

**My scores**

| | Returns and leftovers | Record a return, log leftovers | One return | Warranty claims | Start a claim | One claim |
|---|---|---|---|---|---|---|
| 1 Tokens, shared parts | 10 | 10 | 9 | 10 | 10 | 10 |
| 2 The one layout | 10 | 10 | 9 | 10 | 10 | 10 |
| 3 Actions | 9 | 10 | 10 | 9 | 10 | 9 |
| 4 Way in, way back | 9 | 10 | 10 | 10 | 10 | 10 |
| 5 Words and states | 7 | 7 | 7 | 9 | 6 | 6 |
| 6 Accessibility | 9 | 9 | 8 | 9 | 10 | 9 |
| 7 Weight | 9 | 9 | 9 | 9 | 9 | 9 |
| 8 Journey, pictures | 8 | 8 | 8 | 8 | 8 | 7 |
| 9 Beside the drawing | 9 | 9 | 9 | 9 | 9 | 9 |
| 10 Critique | 8 | 8 | 9 | 9 | 7 | 7 |

Line 5 is findings 2 to 5 and 7; line 4 is 10; line 6 is 9, 13, and the names in a phone's list and the links beside a record, 22 and 19 px high against the 44 of the rules (the kit's, so vs-stock's too); line 8 is 9 and 12, and the pictures the lead's prep still makes. The drawing has a search over each list and the builder says why there is none; with 99 claims at a vendor I missed it.

#### Sound
- The two trigger functions: `search_path`, no execute for anyone, the serial's lock against the receipt's, the index behind one claim a product, the receipt that cannot be taken back once its product ended a claim.
- The rights, `peopleOnly`, the audit fields and the two events of the commands; the reads through `executeQuery()` by name; `screenAccess()` on every page; no cost to who may not read it.
- The leftovers' policy has the shape of the ones beside it. DATABASE, SECURITY and the design's record say what the code does.
- The old addresses lead on: `/inventory/surplus` and `view=cancelled`, by the code and the journeys' steps.
- Run here: the production build; the product-came, warranty, returns, leftovers-blind and Phase 3 isolation tests, all passed; the web tests of `returns`, `inventory` and `screens`, 698 passed; the page weights, all inside; the copy check. Five tests of `tests/queries` failed on the database that held the journeys' records and mine; on a new one the three files pass, 48 of 48.

#### Lane 886, `a47bc90f1..6d06b8b57`
- **The five reads are gone**, with their contracts and exports, and nothing calls or names them outside the older entries and run files.
- **`narrowedRead()` is as strict as the two copies it replaced:** the same lines, signed in first, a wrong company refused before anything is read. Finding 6 is no worse and no better for it.
- **No assertion is lost.** I read each test's change against the report's table. Two are asked in another way: a cursor's microseconds by the second page alone, which skips or repeats a row without them; and a tab's number up to 100, as the tab shows it.
- **`withoutIds()` still catches a cost:** a `7654.32` or a word beside the id of the failure is found, the digits inside the id are not.
- Run on `6d06b8b57`, on the new database: the test files it touched with the other warranty tests, 166 passed; the web tests of `actions/support`, `returns`, `inventory` and `screens`, 703 passed.
- The two indexes that no read needs now are for the lead, as the report says.

#### The owner's 15 days
Not built: no default in `workshop-defaults.ts`, nothing on the claim, in the list's order or among what waits. It was decided after the build, so it is no fault of this slice. It touches the same band as finding 5 and the same list, so the two go well together.

#### Migrations
0457 and 0458, and vs-stock's 0455 and 0456, have the numbers of `main`'s; `main` now ends at 0460. Nothing the slice's two create is redefined by another branch I read.

#### Not checked
- **No journey was run.** I read `returns.spec.ts` and `warranty.spec.ts` and did their steps by hand in part; `order cancelled after a whole return`, the delivery's *Use leftover stock* and the customer page's *Start a warranty claim* I did not open.
- Whether every function of the old screens is in the new ones: I did not compare them one by one. The Inventory home's figures under a count: my call to it was wrong, and I did not repeat it.
- The baselines, Lighthouse, real phones, a screen reader, the whole security suite.
- Findings 7 and 11 are read, not seen: I had no fair way to make a read fail on the server.

### 25-12-2026, seat 9 (lane 1071), in the cloud: the check of the fixes

**Verdict: ready to merge. No critical or high finding is open.** All fifteen findings are closed. One medium (a rule no test holds) and four low ones are new. Checked on `a4071d455` with new databases on the slot's Postgres, the real commands and queries, and the production build. The first review was another seat's.

#### Open, by rank
| No. | Severity | Where | What, and when | Fix |
|---|---|---|---|---|
| A | Medium, confirmed | `packages/domain/tests/commands/warranty-product-came.test.ts:451`; migration 0481 | **The lock of finding 1 is held by no test.** With `for share` taken out of `app.warranty_product_came()`, all 31 cases stay green, and a product written off in the same moment ends the claim, 3 of 3 on two connections. The code is right; a later migration that redefines the function can lose the lock unseen. The case *in the same moment* accepts a claim that ended, so it cannot tell a wait from a miss. | Hold the write-off's transaction open, start the claim's end, let go, and ask for *not free* |
| B | Low, confirmed | `packages/domain/src/commands/inventory/returns.ts`, `app.stock_return_create()` | **A return drafted in the same moment is not seen.** The draft takes no lock on its serial numbers, so the claim does not wait and ends with a product that stands on a draft return, 3 of 3. No money or stock is wrong: a claim ended first and a return drafted after it leave the same, which is allowed. | Lock the serial numbers when they go on a draft |
| C | Low, confirmed | `apps/web/src/screens/format.ts` `moneyFromTyped()` (`main`'s), `claim-dialogs.tsx:436` | **The credit note's amount reads "1,5" as ₹15.00** and closes the claim for good. The Inventory Manager who typed it cannot see the amount afterwards; Accounts can. | Refuse a comma that parts no group of an Indian number |
| D | Low, confirmed | `packages/domain/src/queries/inventory/claim-work.ts:106` | **Under *All companies* the claims name no customer** to a person who is Inventory Manager in one company and Store Manager in the next, and a search by a name finds none. The claim's own page and the returns' list name them. Nothing leaks; they read less than with the company chosen. The rule is the shell's (rights held in every company), named by the builder under *Decided here*. | With the shell's rule, or name them as `app.dispatch_order_facts()` does |
| E | Low, confirmed | the same test, migration 0481 | **The trigger's company condition is held by no test** when the table is written directly. I tried it by hand: another company's product is refused. | One line in the case of the direct write |

#### The fifteen findings
| No. | State | How I saw it |
|---|---|---|
| 1 | closed; A, B and E beside it | below |
| 2 | closed | 5 and 5 delivered on two lines: the leftovers' form says *At most 10*; 8 logged; the return's form then says *At most 2* on the first line and *All of it is back already* on the second, and takes 2 |
| 3 | closed | network off, first press on *Find the product*, *Give a replacement*, *Send it*, *Record the answer*, the vendor's *Send it*, *Write it off*, *Use leftover stock*, and *Start a warranty claim* on a customer's page: the page stays and it says so, or the question opens and says it inside; the next press or *Try again* goes on |
| 4 | closed | customer chosen with the network off: *The answer did not arrive*, *Try again*, then the products |
| 5 | closed | a Store Manager reads *Sent: 10-12-2026, 05:36* on a claim with no movement shown |
| 6 | closed for every save; D for the claims' list | an Inventory Manager of company 1 who is Store Manager of company 2, really signed in: saves in company 1 from *All companies*. Eight saves sent with company 2's records in their place (decide, take in, settle, start a claim, log leftovers over all companies; the first three with company 1 chosen) were refused and changed nothing there |
| 7 | closed | hubs and vendors that did not come say so in their own place, each with its *Try again* |
| 8 | closed | hub, bin, quarantine bin and vendor all stand empty |
| 9 | closed | axe with `label-content-name-mismatch` on, on ten pages and four questions: none; the name in both journeys |
| 10 | closed | every link on the leftovers' list opened as both roles: none is lost |
| 11 | closed | 231 products: the first 200, a sentence, *big0225* found, kept in sight while another is looked for, and the claim started on it |
| 12 | closed | both journeys end a claim with the product that came |
| 13 | closed | by eye after the last step |
| 14 | closed | the page logs no read of a hub or bin |
| 15 | closed | ten pages at 400 and 320 px: no hint is cut off, nothing runs over the edge |

#### Finding 1 under the lock
One transaction held open while the other starts, on two connections, three times in each order:

| Against the claim's end | It goes first | The claim goes first |
|---|---|---|
| the write-off, a return sent, a pick, the receipt taken back | the claim waits and is refused | the other waits and goes on; the receipt is refused |
| a move to another bin | the claim waits and ends | the other waits and goes on |
| a return already drafted | refused | |
| a return drafted in the same moment | the claim ends (B) | both go on |

- **Straight at the table as eleven roles:** another company's product, one written off, the number without the step, a claim inserted finished: refused, or no row reached. Nobody may run the definer, and the reader writes nothing.
- An order's hold names an item, a bin and a quantity, never a product, so it stops no claim. A product in a quarantine bin counts as ours and free.

#### The search
- Every customer's and vendor's name of the database, and `%`, `_`, `\` and quotes, over the six lists, as thirteen roles and agents, in company 1, 2 and both, on both pools: over 6,000 searches found exactly the rows that show the text to the same person. A Store Manager finds a return by the name its row shows them, and no claim by a name.
- An empty text and one over 80 signs are refused by the read (the page cuts it first); one letter finds nothing; 80 signs, Hindi and an emoji find nothing, with no error. A NUL sign in the address shows *did not load* with its number, as on the finder of `main`.
- **At 20,000 returns, customers and claims, 25 runs each, both pools, p95:** finished returns 75 ms at most, finished claims 133 ms, leftovers 128 ms (few lots), the definer alone 60 ms with every row found. No live count ran on that database.

#### Two roles in two companies
Every pair of seven roles in three views, before and during a count of a hub in both companies, on both pools (147 readers): counted leftovers are hidden from whoever counts in that company and from nobody else, but for one who counts in one and corrects stock in the next, who is blind in both under *All companies* (vs-stock's rule, stricter than needed). Nobody reads less than before 0484.

#### The 15 days
14 days say nothing and 15 do, in the row, the band and the page's label, for all four roles; the longest wait stands first; the tab is coloured for the Inventory Manager alone, who records the answer. A claim sent at 23:59 turns at the midnight of its 15th day in India, one sent a minute later a day after. The row and the tab's number agree at 17,440 moments around midnight.

#### The number boxes
Record a return, log leftovers, decide an item, write a leftover off, use a leftover: "1,5" and "1,2" are refused with a sentence and nothing is written. The credit note's amount is the one box left (C).

#### Rules taken out, one at a time
35 breaks (two of them of a pair), each undone, on a copy of the database: **23 seen by a test, 12 not.** Of the 12, A and E matter. The other ten are second guards of one rule, or no guard at all: *in stock*, the bin's kind and the open pick cover each other (a picked product is not in stock), the three company conditions of 0483 stand twice each, a trigger's function cannot be called, and `readAsHeld()` narrows a principal that is narrow already. Seen: the unique index, the draft return, the held lot, the receipt's trigger, both rules of who may search, both forms of the old policy (nine cases each), `signedInIn()` in the changes and in the reads, the 15 days in three ways, the two lines, the wildcard.

#### The five migrations
- **0480** makes the product that ended a claim unique, so one product ends one claim.
- **0481** asks, under the product's lock and at the write itself, that it came from the claim's vendor after it was sent and is ours and free, and keeps its receipt from being taken back afterwards.
- **0482** takes away two indexes no read uses.
- **0483** tells a person who may read the rows which returns and leftovers came from a customer of that name, ids only.
- **0484** hides counted leftovers company by company from whoever counts there.

#### My scores
| | Returns and leftovers | Record a return, log leftovers | One return | Warranty claims | Start a claim | One claim |
|---|---|---|---|---|---|---|
| 1 Tokens, shared parts | 10 | 10 | 9 | 10 | 9 | 9 |
| 2 The one layout | 10 | 10 | 9 | 10 | 10 | 10 |
| 3 Actions | 9 | 10 | 9 | 9 | 10 | 9 |
| 4 Way in, way back | 10 | 10 | 10 | 10 | 10 | 10 |
| 5 Words and states | 9 | 9 | 9 | 9 | 9 | 9 |
| 6 Accessibility | 9 | 10 | 9 | 9 | 10 | 9 |
| 7 Weight | 9 | 9 | 9 | 9 | 9 | 9 |
| 8 Journey, pictures | 9 | 9 | 9 | 9 | 9 | 8 |
| 9 Beside the drawing | 10 | 9 | 9 | 10 | 9 | 9 |
| 10 Critique | 9 | 9 | 9 | 8 | 9 | 8 |

They are seat 10's but in five places:
- **One return, 3:** *Back on the shelf*, the whole quantity and the usual bin stand chosen, as drawn, so one hurried press puts a broken pump up for sale.
- **One claim, 3 and 10:** C, on the step that cannot be taken back. **8:** A.
- **Warranty claims, 10:** D.
- **Start a claim, 5, stays at 9:** the list inside itself ends flush after six products, so it does not look as if it slides.

#### Ran, and not run
- **Ran:** the build; the slice's tests on real Postgres (eight domain files 132, the two db files 455, two web files 9), before the breaks and, for domain, after them. Two cases were red before any break, both from my copies: one reads "cost" in the name of a journey's own item, one asks for a right that a copied database does not carry over. `returns.spec` and `warranty.spec`, retries off, axe in them, on a new copy each: 34 of 34 on a phone, 34 of 34 on a computer in light. 18 pages as an Inventory Manager and seven as a Store Manager at 1280, 400 and 320 px, in light and dark, and at doubled text: axe clean, nothing over the edge. Every answer of ten pages as four roles: no amount for the Store Manager or the General Manager, no name of the other company.
- **Not run:** the journeys in dark, the older specs, the full security suite (the builder's run stands), typecheck and lint, Lighthouse, pictures against the baselines, a real phone, the lists' speed during a live count.
