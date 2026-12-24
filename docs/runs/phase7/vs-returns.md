# Returns, leftovers and warranty claims (vs-returns)

| | |
|---|---|
| Branch | `feat/vs-returns` on GitHub, from `main` after `feat/vs-stock` has merged |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | the brief drafted by seat 5 (lane 544) as part A2 of [vs-stock](vs-stock.md), Opus 5.6; moved here by seat 17 (lane 746); the early check built by seat 10 (lane 822), Opus 5.6 at high |
| State | early check reported on 24-12-2026: the nine reads, no screen |
| Next step | the lead's reading of the early check, then the screens |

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

## Review
