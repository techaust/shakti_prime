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

### 25-12-2026, on the lead's VM: a fresh database needed

All four points are written and pushed as `wip`; **none is proven on Postgres yet**. The first draft of `0512` ran on this slot's database and the file was corrected afterwards, so the migrator refuses it ("edited after it ran"), as it should. With a new database on 54333 the checks go on where they stopped.

**For lane A, point 5.** `consignmentShares()` in `packages/domain/src/stock/consignment.ts` owns the value.
- *Mark ready* asks it through `dispatchShares()` (`commands/inventory/dispatch-consignment.ts`), which takes the order's lock before the challan's number is drawn. An event of point 2 goes after `app.dispatch_ready()`.
- Goods that come back: `returnedValue(sent, qty)` in the same file, never a sum of your own.
- A line keeps `value`, or `kit_value` where a part of its kit had no price; never add `kit_value` up over the lines of a kit.

**Built**
- **5:** `0511` (`dispatch_lines.kit_value`), `0512` (`app.dispatch_consignment()`, new; `app.dispatch_ready()` takes the shares; `app.challan_for_print()`). Prices are the order's list by the change log at the time the order was made. The rounding goes to the part with the greatest share; the last piece takes the paisa.
- **7:** *Mark ready* names items and quantities (`without`, refused when it is not what is left); a scanned code chooses its own line, over a counted item or no box too; leaving with scans asks.
- **6:** `inventory.receipt.put_away`, `listReceiptsToPutAway()`, the figure *Items to put away* and its list; *Move* starts at the bin that holds the goods.
- **8:** `CompaniesWaiting` on Payments due, Tally work and Expense claims; `jobsOf()` leaves out an order cancelled without cost and revenue.
- The journey `kit-in-parts.spec.ts` (six orders of sending) and its seed; not run.

**What ran, and on which commit**

| Check | Commit | Result |
|---|---|---|
| typecheck contracts, db, domain, web | `48243817f` (point 5) | passed (contracts and db on `c5f87fc5a`) |
| `consignment.test.ts`; print and dispatch units of web | `48243817f` | 13 passed; 318 passed |
| `dispatch.test.ts` and `returns.test.ts` on Postgres | `48243817f` | passed (71 of the run's 79) |
| `dispatch-value.test.ts` on Postgres | `48243817f` | **8 failed**: the test gave `1` where a pick takes `1.000`. Mended, not run again |
| five security files of db | `48243817f` | 586 passed, **14 failed**, two causes, below. Mended, not run again |
| units of contracts, domain, web, db | `e98036151`, with the tests and the registry mended in `7e1f3d837` | 403; 4,875 and 1 failed; 5,157 and 12 failed; 258 and 1 failed |
| format:check, copy-lint | the same | passed |
| lint of the folders | the same | **no result**: it ran out of memory; its exit code said 0. To be run folder by folder |

- **The 14:** 13 were the sweep's own call, which gave ₹1.00 for a line of ₹0.00, and the new guard refused it. One was a real fault of mine: I had let `app.dispatch_gate()` ask `app.dispatch_needs_eway()`, as §6 of the plan says, and a caller outside the company was then told of the e-way bill first. An existing test holds the gate to an answer that does not hang on the caller's rights, so **the gate keeps its own comparison**. That is a departure from §6; both read one threshold and one stored value.
- **The unit failures:** registries that lacked the new command, figure and action (mended), `docs/data` not regenerated (needs the database), one test that did not wait for the question's code (mended), and **seven of `receive-screen.test.tsx`**, a file and a screen this branch did not touch: `scrollIntoView` is missing in its jsdom. Not compared with `join/two` yet.

**Not run:** the database tests of points 6, 7 and 8, the whole security suite, `db:docs`, `machines:docs`, build, js-budget, journeys, doc links, the plans of the new list, and the proof that each rule's test fails without it (a script is ready; its first run told nothing, since there was no database under it).

**Decided here**
- The counts beside a company use the rights its page is read with, not those held in that company alone, so that the number is what the page shows once opened.
- Several dispatches of one kit on one day: each is judged by itself, as before. A part without a price asks by the whole kits it can belong to.
- Goods in receiving without serial numbers are counted newest first, since the ledger keeps no pieces apart.
- *Papers and approvals* shows every company at once already, so it has no such line.

**For the CA:** whether several consignments of one kit on one day count together for the e-way bill; whether the services in a kit's price belong in the goods' value (they do today); the words on the challan of a kit in part.

**Pictures, new or changed (none made):** `print-challan-delivery`, `print-challan-cancelled`, `dispatch-picking`, `dispatch-sheet`, `inventory-home` and `inventory-home-gm-view`, the money pages with a choice of company, the purchase order after a receipt.

## Review
