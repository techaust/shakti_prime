# fu-goods-parts: what leaves the store is what was asked for, at its true value

**Branch:** `fix/fu-goods-parts`, from `join/two` (Stock is there). **Tier A** (the e-way bill, stock), two reviews. **Model:** Opus 5.6 at high.

This is lane B of [fu-goods-and-money](fu-goods-and-money.md). Its early check of 25-12-2026 (seat 15, on `fix/fu-goods-and-money`) is the brief: read all of it, build **points 5, 7, 6 and 8** of its §8 as they are written there, with §5's table as the measure and the tests of §10 first. Everything marked "(lead to confirm)" is confirmed.

- **5, a kit's value:** `consignmentShares()`, pure, from the prices as they were when the order was made; a part without a price asks for the e-way bill by the whole kit. Build it first and push it as a commit of its own: lane A's point 2 changes the same command after you.
- **7, picking:** *Mark ready* names what is not picked and asks; leaving with scans asks; a code of another line chooses that line, on a counted line too.
- **6, put away:** the figure, the list it opens, one press for a receipt; the bin that holds the goods is offered first when moving.
- **8:** what waits in each company beside the choice of it; a cancelled order without cost and without revenue is no job.

Not yours: points 1 to 4, the payment gate, returns.

## Done when
- `report: fu-goods-parts done`; story 2 of [the walk](joined-walk.md) with a kit in three parts, in every order of sending: the values add up to the line.
- No page limit is raised.

## Report

### 25-12-2026, on the lead's VM

**Where it stands:** `join/two` (`b80598ef2`) is taken in as `0de14c430`; steps 1 and 2 are done on a new database, step 3 runs. In this order, all through `bash tools/integration/heavy.sh`:
1. `pnpm db:migrate`, `pnpm db:docs`, `pnpm --filter @shakti/domain machines:docs` (commit what they change; `docs/data` is `join/two`'s until then), `pnpm --filter @shakti/db exec vitest run`.
2. `pnpm --filter @shakti/db test:security`, the same for `@shakti/domain` and `web`: one by one, since turbo stops at the first red.
3. `NODE_OPTIONS=--max-old-space-size=4608 pnpm build`, `pnpm --filter web e2e:seed` once, then `pnpm --filter web exec playwright test --ignore-snapshots` with `kit-in-parts purchase-orders inventory-home dispatch dispatch-gates field-jobs returns labels reservations orders-without-prices inventory.spec collections reconciliation expense-approval job-costs margins finance.spec`.

**Two departures from the plan, for the lead**
1. **The dispatch gate keeps its own comparison.** §6 of the plan lets `app.dispatch_gate()` ask `app.dispatch_needs_eway()`. Built so, a caller outside the company was told of the e-way bill before anything else, and an existing test of the gate failed. The gate is as it was on `main`; both compare the same `consignment_value` with the same threshold.
2. **The count beside a company uses the rights its page is read with**, not those held in that company alone, so the number is what the page shows once opened. Nobody gets a number for a company or a list whose page they could not open there: `apps/web/tests/companies-waiting.test.ts` asks every pair of two staff roles in two companies, on all three pages, and finds none.

**For the CA:** whether several consignments of one kit on one day count together for the e-way bill; whether the services in a kit's price belong in the goods' value (they do today); the words on the challan of a kit in part.

**Pictures, new or changed (none made):** by this branch `print-challan-delivery`, `print-challan-cancelled`, `dispatch-picking`, `dispatch-sheet`, `inventory-home`, the money pages with a choice of company, the purchase order after a receipt. Seen to differ from their baselines on the host, so partly by the machine's own drawing: `inventory-home`, `inventory-home-section`, `inventory-reports`, `inventory-report-stock-on-hand`, `purchase-order-email-dialog`, `purchase-order-sheet`, `purchase-order-sheet-no-rates`, `purchase-orders-list`; the last five show nothing this branch changed.

**For lane A, point 5** (green: `e0f5d77ba`)
- `consignmentShares()` in `packages/domain/src/stock/consignment.ts` owns the value. *Mark ready* asks it through `dispatchShares()` (`commands/inventory/dispatch-consignment.ts`), which takes the order's lock before the challan's number is drawn. An event of point 2 goes after `app.dispatch_ready()`.
- Goods that come back: `returnedValue(sent, qty)` in the same file, never a sum of your own.
- A line keeps `value`, or `kit_value` where a part of its kit had no price; never add `kit_value` up over the lines of a kit.

**Built**
- **5:** `0526` (`dispatch_lines.kit_value`), `0527` (`app.dispatch_consignment()`, new; `app.dispatch_ready()` takes the shares; `app.challan_for_print()`). Prices are the order's list by the change log at the time the order was made. The rounding goes to the part with the greatest share; the last piece takes the paisa.
- **7:** *Mark ready* names items and quantities (`without`, refused when it is not what is left); a scanned code chooses its own line, over a counted item or no box too; leaving with scans asks.
- **6:** `inventory.receipt.put_away`, `listReceiptsToPutAway()`, the figure *Items to put away* and its list; *Move* starts at the bin that holds the goods.
- **8:** `CompaniesWaiting` on Payments due, Tally work and Expense claims; `jobsOf()` leaves out an order cancelled without cost and revenue.
- The journey `kit-in-parts.spec.ts` (six orders of sending) and its seed.

**Decided here**
- Several dispatches of one kit on one day: each is judged by itself, as before. A part without a price asks by the whole kits it can belong to.
- Goods in receiving without serial numbers are counted newest first, since the ledger keeps no pieces apart.
- *Papers and approvals* shows every company at once already, so it has no such line.
- Whole kits without part prices, sent one by one, can differ from the line by a paisa.

#### Checks

**On the merged tree, `0de14c430`**

| Check | Result |
|---|---|
| `db:generate` | "No schema changes" |
| typecheck of all eleven workspaces; copy-lint; format:check | passed |
| units: contracts, domain | 408; 4,958 passed |
| units of web | 6,704 passed, 2 failed, neither this branch's: `ask-start.test.ts` wants `leadsByStage` among the four questions Ask offers (test and code are `join/two`'s own); `doors.test.ts` ran over its 5 s once and passes alone |
| migrated from empty; units of db; `db:docs`, `machines:docs` (at `f1d37258a`) | passed; 259 passed; `docs/data` committed, `docs/state-machines` unchanged |
| the whole security suite of `packages/db` (`f1d37258a`) | 4,119 passed, none failed |
| the whole security suite of `packages/domain` (`f1d37258a`) | 5,652 passed, 1 failed, this branch's own: `dispatch-value.test.ts` took a return in without saying what its page showed, which `join/two` asks since. The test mended (`ef43276f8`: that file, `dispatch` and `returns` 86 passed); the base's 34 are gone |
| the whole security suite of `web` (`f1d37258a`) | 1,306 passed, 3 skipped, none failed |
| lint, 27 folders and files, one at a time | clean |
| build; js-budget | passed; 201 pages, all within |
| `kit-in-parts.spec.ts`: a kit in three parts, all six orders of sending, two on each of the three screens (app of `ef43276f8`, the journey of `af3c85ea9`) | 6 of 6 passed at the first try; an earlier start had stood still at its first step, since a dispatch is now made on the order's own view of them, and sent nothing |
| 17 other journeys, desktop light, pictures ignored (`ef43276f8`) | 118 passed (sign-ins among them), 3 failed, 11 not run behind them. `dispatch-gates.spec.ts:94` and `reconciliation.spec.ts:117` are `join/two`'s and on the lead's list of journeys to mend: they read an order's page as it was. `inventory-home.spec.ts:147` met two links named *Running low*, a figure and a view; mended here, proven on dark and phone below |

- **The merge:** 11 conflicts, each read on both sides; `join/two`'s text everywhere, with what this branch added put back (the company before the search box in `list-filters.tsx`, two button names, the figure *Items to put away*). The migrations moved unchanged to `0526` and `0527`. None of its 15 new ones redefines a function, trigger or check of theirs: `app.dispatch_ready()` was last written in `0316`, `app.challan_for_print()` in `0475`; only `app.stock_return_set_lines()` (`0521`) reads `dispatch_lines`, and no value of it.

**Before the merge, on Postgres**

| Check | Commit | Result |
|---|---|---|
| migrated from empty; `consignment.test.ts`; dispatch-value, dispatch, returns, field-jobs, dcr-loan-gates, phase3-isolation of the domain | `7f29c6b79` | 13; 137 passed |
| seven security files of db: dispatch, phase3-isolation, grants, dcr-loan-gates, right-deciders, shared-writes, enum-sync | `032422172` | 733 passed |
| typecheck contracts, db, domain, web | `7f29c6b79` | passed |
| units: contracts, domain, db (with `docs/data` made anew) | `7f29c6b79` | 403; 4,876; 259 passed |
| units of web | `7f29c6b79` | 5,161 passed, 8 failed (below) |
| copy-lint, format:check | `7f29c6b79` | passed |
| `companies-waiting.test.ts`, `stock-work-actions.test.ts` on Postgres | `7f29c6b79` | passed |
| `db:generate` ("No schema changes"), `db:docs`, `machines:docs` | `7f29c6b79` | passed; `docs/data` committed in `59e683183` |

| `picking-screen.test.tsx` and its folder; `put-away.test.ts` | `9507bebcc` | 44; 11 passed |
| `inventory-home`, `line-availability`, `reader-parity`, `several-company-reads` of the domain | `59e683183` | passed |
| lint, folder by folder (27 folders and files), 6 GB of heap | `59e683183` | 22 clean; four errors of this branch's tests and of `put-away.ts`, mended since; one of `join/two` (`record-search-candidates.test.ts`, its `187def5d7`) |
| the plan of the put-away list, 4,000 receipts of 5 lines in one bin | `9507bebcc` | 287 ms for the statement that counts; the statement timeout before the mend |
| typecheck domain, web; format:check; build; js-budget (199 pages, all within) | `e55ac64b9` | passed |
| units of `components/dispatch` and `components/inventory` | `e55ac64b9` | 111 passed |
| the whole security suite of `packages/db` | `9507bebcc` | 4,065 passed, 1 failed: `attendance-expenses.test.ts`, `join/two`'s, mended there by `187def5d7` |
| the whole security suite of `web` | `e55ac64b9` | 1,113 passed, 3 skipped |
| the whole security suite of `packages/domain` | `e55ac64b9` | 4,983 passed, 34 failed in 11 files, the same 34 as at `b59f00737`, where this branch was cut (below) |
| `kit-in-parts.spec.ts`: a kit in three parts, all six orders, on three screens | `041495935` | 6 of 6 passed at the first try |
| `purchase-orders.spec.ts`, `inventory-home.spec.ts`, three screens | `041495935` | 15 failed, every first attempt by its pictures alone |
| journeys with pictures ignored, desktop light: purchase-orders, inventory-home, dispatch, dispatch-gates, field-jobs, labels, inventory, orders-without-prices, collections, expense-approval, job-costs, margins, finance | `65d359471` | passed as far as they came before the VM started anew, but for the order sent by email: it can be sent once on a database, and an earlier run had sent it. The kit's journey was under way; `returns`, `reservations`, `reconciliation`, dark and phone did not start |

- **The domain's 34:** the same 11 files, run at `b59f00737`, fail in all 34 tests too, so they are the base's. `join/two` has since mended `inbox-reads` (a real fault: the inner condition compared two columns of `calls`), `agent-refusals` and `187def5d7`'s files. `shared-writes.test.ts` of the domain (`agents.inbox.complete` stands in no list) was still open there when looked at; the run on the merged tree will say.
- `check-doc-links.py`: this file's link to `fu-goods-and-money.md`, which stands on its own branch only.

**Each rule taken out, and its test seen to fail.** Done by a scratch script that changes one line in a copy, runs the test and puts the line back; it is not on the branch, so this is the list.

| Rule | What is taken out | Its test | Seen |
|---|---|---|---|
| a kit is shared by its prices | `consignment.ts`: price × needed becomes 1 | `consignment.test.ts` | 4 failed |
| a part without a price counts the kit | the `!parts.every(priced)` branch | the same | 3 failed |
| what came back is taken off | the subtraction of the returned value | the same | 2 failed |
| the remainder goes to one part | `rest` for the greatest share | the same | 8 failed |
| what stays behind is asked | `assertLeftAsAsked()` in `dispatch.ts` | `dispatch.test.ts`, W21 | 2 failed |
| a code finds its own line | the lookup narrowed to the open line | `dispatch.test.ts`, W22 | 1 failed |
| two at one receipt take turns | `lockSetting()` in `put-away.ts` | `put-away.test.ts` | 1 failed |
| a put-away names its line | `refType` and `refId` of the movement | the same | 1 failed |
| the quantity shown is what moves | the comparison with the shown quantity | the same | 1 failed |
| only a shelf of the hub | the check of the chosen shelves | the same | 1 failed |
| the newest goods are counted first | the order of the running total | the same | 1 failed |
| a cancelled order without cost is no job | the condition in `job-costs.ts` | `jobs-over-budget.test.ts` | 2 failed |
| a scan over no box is heard | the hand-over in `use-scanner-keys.ts` | `picking-screen.test.tsx` | 5 failed |
| a full line still looks a code up | `othersToo` | the same | 2 failed |
| the question sends what it named | `without` in `dispatch-dialogs.tsx` | `ready-dialog.test.tsx` | 1 failed |
| a shelf is never guessed | the check in `put-away-form.tsx` | `put-away-form.test.tsx` | 1 failed |
| other companies are named | `waits > 0` in `companies-waiting.tsx` | the page test of Payments due | 1 failed |
| prices of the day of the order | `l.created_at <= so.created_at` in `app.dispatch_consignment()` | `dispatch-value.test.ts` | 2 failed |
| the order is held while it is shared out | `app.dispatch_for_change()` in it | the same | 1 failed |
| leaving with scans asks | the condition of `useLeaveGuard()` | `picking-screen.test.tsx` | 1 failed, once the test kept one router (`9507bebcc`) |
| the bill is asked by the whole kit | `max(l.kit_value)` in the sum of `app.dispatch_ready()` | `dispatch-value.test.ts` | 2 failed |
| shares are those of what is picked | the refusal in `app.dispatch_ready()` | the same | 1 failed |

## Review
