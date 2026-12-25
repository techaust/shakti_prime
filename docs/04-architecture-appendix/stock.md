# Stock: the Phase 3 exit measures and the audit rehearsal

**Question.** Do the stock ledger's write path, the stock list and card, a large receipt, availability and the nightly ledger check hold at the volumes of [phase 3 design §5](../03-roadmap-appendix/phase3.md#5-the-stock-model) (20,000 items, 200 bins, two million movements), against NFR-01's 300 ms where it applies; and does the count tool reconcile a whole-hub count with the ledger ([phase 3 design §9.2](../03-roadmap-appendix/phase3.md#92-g3-phase-3-exit-pack))?

**State (05-12-2026).** Measured locally. Met: availability for a 40-line order, the stock card, the stock list of one hub or bin (a counter's too, during a live count), a receipt of 500 serials, the ledger check inside its 4.5-second limit, and 50 writers on one item with no deadlock and the balance equal to its movements. The first page of a company's whole stock list, 2.9 s as the Inventory Manager and 7.5 s as the Store Manager on the builder's aged database, is met on a fresh database holding H1's data only (p50 4.6 ms as either; 48.9 ms as the Store Manager during a live count). Missed: the 95th percentile of a write under 50 writers on one item (600 ms). The audit rehearsal reconciled all four counts. The hosted measures and the preview rehearsal are still to run.

## How it was run
- **Machine.** The cloud VM of the day: 4 processors (Intel Xeon at 2.10 GHz), 15 GB of memory; PostgreSQL 17.6 (the Supabase image) on the slot's port, `shared_buffers` 128 MB, `work_mem` 4 MB, two parallel workers per gather. Another agent's suites ran beside it on their own database.
- **Commit.** `26d8644ab` of `feat/g3-phase3-exit` (the measures); the rehearsal at `1f3b60f13`.
- **Data.** The slot's database after the whole security suite, then H1's spike (`packages/domain/tests/spike/stock-explain.ts`, unchanged): 20,000 made-up items under `STX-`, two hubs of 100 bins, a million company, bin and item pairs, each with a gain of 10 and a loss of 3, then `ANALYZE`. In all: 2,009,146 movements, 1,021,844 balances, about 20,600 items, 266 hubs and 33,522 bins, since the suites' fixtures leave their own hubs and bins. That is far more hubs and bins than §5's volumes, and it matters for the first reading below.
- **Method.** `packages/domain/tests/spike/stock-measures.ts`, beside H1's spike, run once (`pnpm --filter @shakti/domain exec tsx tests/spike/stock-measures.ts` after H1's); no `package.json` script. Every read and write runs under the policies as the principal named, through the domain's own queries and commands; a read is run once to warm the cache, then five times. Its full output is in [results/g3-2026-12-05/measures.txt](results/g3-2026-12-05/measures.txt) and H1's plans of the same database in [results/g3-2026-12-05/stock-explain-plans.txt](results/g3-2026-12-05/stock-explain-plans.txt).

## Results
| Measure | Figures | Target | Met or missed |
|---|---|---|---|
| `app.stock_move()`, 50 concurrent writers on one item: five processes of ten connections, 20 transfers of 1 each, between two bins in either direction (1,000 calls) | each call p50 107 ms, p95 600 ms, longest 1,266 ms; 1,000 moves in 4.0 s, 249 a second; no deadlock, nothing refused; the item's balances equal their movements afterwards | NFR-01's 300 ms at p95; no deadlock; balances equal | p50 met, p95 missed; no deadlock and balances equal, met |
| Stock list of company 1, first page of 50, Inventory Manager | p50 4.6 ms (4.3 ms with a count live) on a fresh database holding H1's data only; on the builder's aged database p50 2,889 ms, and H1's spike there 6,723 ms first page, 9,014 ms next page under `EXPLAIN (ANALYZE)` | 300 ms | Met on a fresh database |
| The same, Store Manager | p50 4.6 ms (48.9 ms with a count live) on a fresh database; p50 7,536 ms (6,851 ms with a count live) on the aged one | 300 ms | Met on a fresh database |
| Stock list of one hub, Inventory Manager / Store Manager | p50 5.9 / 6.7 ms; with a count of ten of its bins live, 6.4 / 174 ms | 300 ms | Met |
| Stock list of one counted bin, Inventory Manager / Store Manager | p50 9.0 / 33.9 ms; with the count live, 8.8 / 29.1 ms | 300 ms | Met |
| Stock card of an item in a counted bin, Inventory Manager / Store Manager | p50 10.0 / 11.5 ms; with the count live, 7.9 / 12.1 ms | 300 ms | Met |
| A count of ten bins started (`inventory.count.start`, 12,548 lines) | 492 ms | none set | Recorded |
| A receipt of 500 serials (`procurement.grn.post`), end to end with its audit and event | 680 ms | none set for a write of 500 serials; inside the route's limit | Recorded |
| `app.line_availability()`, an order of 40 lines, eight of them kits of six items | draft p50 8.7 ms; confirmed and reserved p50 6.3 ms; `sales.order.confirm`, which reserves it, 1,116 ms | 300 ms for the read | Met |
| The ledger check (`checkStockLedger`, the jobs check's read of `app.stock_balance_check()`), as the workers principal on `app_user`, over 2,009,146 movements | p50 2,935 ms, longest 3,097 ms (three runs); `EXPLAIN (ANALYZE)` of its statement 3,619 ms: a hash full join of the balances with the movements summed per company, bin and item, sorted and hashed on disk; it found 20 rows, which the suites' fixtures leave by writing balances directly | 4.5 s, the statement limit inside the jobs check's 5 seconds (G3's decision) | Met, with about 1.4 s to spare |
| H1's valuation of company 1 today, Accounts | 2,169 ms under `EXPLAIN (ANALYZE)` (H1: 2,237 ms) | as H1 recorded it | Unchanged |

**The stock list of a whole company.** H1 measured 0.9 ms for the first page on a database with 214 bins: an index scan in the balance key's order, stopping at 51 rows. Here the planner walks every one of the 266 hubs over the company's 250,000 balances (a nested loop with 53 million rows removed by its join filter, then a sort), so the page waits for the whole company. The hubs and bins the suites leave behind are a likely cause, the policies' added filters since H1 (H2's held stock, H3's blind count) another. The lists people filter by hub or bin are fast, and so is the card. On a fresh database holding H1's data only (migrated, seeded, then H1's spike and these measures, 05-12-2026, after G3 merged), the first page is an index scan in the balance key's order stopping at 51 rows again (0.6 ms under `EXPLAIN (ANALYZE)`, p50 4.6 ms through the query), so the suites' leftover hubs and bins were the cause and the policies' added filters are not; the output is `results/g3-2026-12-05/stock-list-fresh.txt`.

**Fifty writers on one item.** Every call locks the same two balance rows, in the same order, so the calls queue: about 4 ms each in turn, which puts the 95th percentile at 600 ms when 50 wait at once. Fifty people moving the same item in the same second is far beyond the two sites' use; nothing deadlocked and the ledger stayed exact.

## Hosted measures, still to run
| Measure | Waits on |
|---|---|
| The same reads and writes on preview (Supabase Mumbai, Amplify in Mumbai) | The owner's yes for a preview run with made-up stock, the same go-ahead as the demo data on preview |
| The ledger check inside the deployed jobs check, at production's volume | Production's first months of stock movements |
| The audit rehearsal on preview | The owner's yes; the lead runs it and records it below |

## Audit rehearsal (G3)
`apps/web/scripts/stock-audit-rehearsal.ts run` on the slot's database (local only; the script's target guard refuses production and any other host but the staging project named), on 05-12-2026 at `1f3b60f13`, as a local Executive, for companies 1 and 2: two hubs `RH-MFUGI-A` and `RH-MFUGI-B` marked (rehearsal), each with two storage bins and a quarantine bin; 40 items, eight tracked by serial; 12 items of stock in each hub and company. Each of the four whole-hub counts recorded a gain of 2, a loss of 1, a serial missing (written off with its reason), a serial found in the other bin, a line counted wrongly then counted again, and a transfer into a counted bin while the count was live; each was sent for review and posted.

| Hub | Company | Lines counted | Lines with a difference | Differences by item | Ledger after posting equals the count | Ledger check for these bins |
|---|---|---|---|---|---|---|
| Site A (rehearsal) | 1 | 18 | 5 | +2, −1, −1 (a serial) | Yes | Nothing |
| Site B (rehearsal) | 1 | 18 | 5 | +2, −1, −1 (a serial) | Yes | Nothing |
| Site A (rehearsal) | 2 | 18 | 5 | +2, −1, −1 (a serial) | Yes | Nothing |
| Site B (rehearsal) | 2 | 18 | 5 | +2, −1, −1 (a serial) | Yes | Nothing |

The five lines with a difference include the found serial's two lines (−1 in its recorded bin, +1 where it was found), which net to nothing for its item. The full output, each line's bin, item, serial, ledger quantity when counted, count and difference, is in [results/g3-2026-12-05/audit-rehearsal-local.txt](results/g3-2026-12-05/audit-rehearsal-local.txt). `remove` then wrote off the 56 balances left with its reason and archived both hubs and the 40 items; the movements and the Activity log keep the rows. The same core runs in `apps/web/tests/stock-audit-rehearsal.test.ts` on every security suite run.

**Preview:** not run; the lead runs it once the owner says yes.

## The stock, dispatch and count screens' reads (vs-stock)

**Measured on 24-12-2026 in a cloud VM** (4 processors, 16 GB), with the heavy-command lock held. Each read is timed over 100 runs after a warm-up, without `EXPLAIN`; the plans were read apart. The data was in a second database on the slice's own Postgres, with the same migrations and policies, and was dropped with it, so the database the suites run on never held it. The scripts are not in the repository. The code is that of 8b416f8d7.

**The data, over four companies and ten hubs:** 20,000 items, 200 bins, 1,000,000 balances and 2,020,000 movements; 24,000 reorder levels, 2,400 of them not met; 2,000 lines of orders waiting for stock and 12,000 holds; 12,000 purchase orders, 1,200 of them open or drafted; 10,000 customers and 70,000 orders; 68,000 dispatches, 400 to pick, 1,200 ready, 400 on the road and 66,000 delivered; 4,000 posted counts and 8 live ones, two in each company.

| Read | As | p50 ms (`app_user`, `app_reader`) | p95 ms (`app_user`, `app_reader`) | 300 ms at p95 |
|---|---|---|---|---|
| All items, first page, four companies | an Inventory Manager | 11.8, 11.5 | 16.1, 14.9 | met |
| The same, one company | an Inventory Manager | 11.0, 11.1 | 13.4, 16.3 | met |
| The same, a later page | an Inventory Manager | 11.1, 11.3 | 14.5, 17.4 | met |
| The same, four companies, while two hubs of each are counted | a Store Manager | 23.1, 24.2 | 26.5, 27.6 | met |
| All items, one company, while two of its hubs are counted | a Store Manager | 26.3, 26.3 | 33.3, 32.6 | met |
| All items, one hub and one category | an Inventory Manager | 7.9, 7.9 | 9.5, 9.6 | met |
| All items, a word searched (2,500 items match) | an Inventory Manager | 69.0, 68.5 | 73.4, 73.9 | met |
| All items, a longer text searched | an Inventory Manager | 32.1, 31.9 | 36.0, 36.3 | met |
| Running low, first page with its number, four companies | an Inventory Manager | 181.7, 185.3 | 190.6, 193.4 | met |
| The same | the Executive | 184.0, 186.9 | 191.9, 201.0 | met |
| The same, one company | an Inventory Manager | 62.8, 64.1 | 69.5, 72.7 | met |
| The same, the next page | an Inventory Manager | 181.3, 176.2 | 190.3, 181.7 | met |
| Running low at one hub | an Inventory Manager | 32.9, 34.0 | 35.2, 36.4 | met |
| Running low, a word searched | an Inventory Manager | 182.9, 188.3 | 190.4, 194.5 | met |
| Running low, one company, while two of its hubs are counted | a Store Manager | 190.5, 193.0 | 199.4, 198.1 | met |
| The same, four companies, 24,000 levels | a Store Manager | 669.8, 656.2 | 687.7, 676.3 | **not met** |
| The same, four companies, 8,000 levels | a Store Manager | 258.8, 246.6 | 267.5, 260.0 | met |
| Running low, first page, four companies, 8,000 levels | an Inventory Manager | 80.7, 83.6 | 84.8, 89.6 | met |
| The same | the Executive | 78.4, 85.2 | 83.4, 91.1 | met |
| Stock's two tab numbers | an Inventory Manager | 4.6, 4.7 | 5.3, 5.5 | met |
| The same | a Store Manager | 18.4, 19.1 | 19.9, 20.8 | met |
| Who waits for an item, who holds it, what is due | an Inventory Manager | 12.5, 13.8 | 15.3, 15.7 | met |
| An item's vendors | an Inventory Manager | 2.2, 2.4 | 3.0, 2.9 | met |
| An item's live quotes | an Inventory Manager | 2.5, 2.5 | 3.5, 3.4 | met |
| An item's value at each hub | Accounts | 2.8, 2.7 | 3.7, 3.6 | met |
| Dispatch, To do, first page | an Inventory Manager | 43.3, 43.3 | 46.8, 46.2 | met |
| The same | the Executive | 40.4, 41.3 | 43.4, 50.7 | met |
| The same, one company | a Store Manager | 34.4, 37.2 | 37.4, 43.5 | met |
| Dispatch, 50 ready ones with everything each waits for | an Inventory Manager | 65.5, 65.9 | 71.5, 70.1 | met |
| Dispatch, On the road, first page | an Inventory Manager | 49.7, 47.5 | 52.8, 51.1 | met |
| Dispatch, Delivered, first page | an Inventory Manager | 30.8, 31.1 | 33.0, 33.7 | met |
| The same, up to a day long past | an Inventory Manager | 31.1, 31.6 | 33.4, 34.4 | met |
| Dispatch, Delivered, the next page | an Inventory Manager | 31.1, 31.1 | 33.2, 33.3 | met |
| Dispatch, Delivered, one hub | an Inventory Manager | 32.0, 32.5 | 34.4, 34.2 | met |
| Dispatch's three tab numbers | an Inventory Manager | 12.3, 12.3 | 13.7, 13.2 | met |
| Dispatches found by a customer's name | an Inventory Manager | 56.8, 56.3 | 61.5, 59.0 | met |
| The same, the name misspelt | an Inventory Manager | 59.8, 62.0 | 63.8, 66.9 | met |
| The same, a word 2,000 customers have | an Inventory Manager | 151.6, 153.8 | 162.2, 160.2 | met |
| Dispatches found by an order's number | an Inventory Manager | 47.6, 47.4 | 52.7, 51.2 | met |
| Dispatches found by a part 68,000 numbers hold | an Inventory Manager | 250.8, 261.1 | 259.7, 279.9 | met |
| Dispatches found by a dispatch's number, one company | an Inventory Manager | 30.8, 36.7 | 33.0, 39.9 | met |
| Dispatches searched, nothing found | an Inventory Manager | 23.6, 31.5 | 24.7, 33.8 | met |
| A dispatch's bins to pick from | an Inventory Manager | 12.4, 15.7 | 13.6, 17.6 | met |
| Stock counts, the open ones with their progress | an Inventory Manager | 12.8, 12.9 | 14.3, 14.5 | met |
| Stock counts, the finished ones with their results | an Inventory Manager | 11.4, 11.3 | 12.6, 12.8 | met |
| The same | a Store Manager | 17.1, 16.3 | 18.5, 17.8 | met |
| How many items differ in a count of 2,500 lines | an Inventory Manager | 97.5, 97.6 | 102.8, 105.4 | met |
| Stock counts' two tab numbers | an Inventory Manager | 1.4, 1.6 | 1.7, 2.1 | met |
| The hubs in use by name | an Inventory Manager | 0.9, 1.1 | 1.4, 1.7 | met |
| One hub with its bins | an Inventory Manager | 2.3, 2.2 | 2.8, 3.2 | met |

- **Running low misses the target for one reader: a Store Manager over four companies with 6,000 reorder levels in each.** While counts are blind to a person, the policy `stock_balances_count_blind` asks `app.stock_count_hidden()` of every balance read, about 15 microseconds each, and a level needs its hub's balances. In one company the same reader waits 199 ms, and with 2,000 levels a company 268 ms over all four. A policy that asks the function only where a hub has a live count should take most of it away (not tried); that is a change of the policy, not of this read, and is not made here.
- **Three indexes were added, each asked for by a plan.** The figures before a change, here and below, are the worse pool's in shorter measures of 5 to 20 runs.
  - `items (name, id)`: a page of All items is read in order and stops, where it sorted 80,000 pairs of company and item before (p95 229 ms; 1,528 ms for a Store Manager).
  - `stock_balances (entity_id, item_id, warehouse_id)`, in place of `(entity_id, item_id)`: a level's stock is one probe at its hub, where every hub's balances of the item were read (Running low, p95 317 ms before it and 201 ms after).
  - `dispatches (entity_id, delivered_at, id)` where delivered: the newest deliveries are read backwards and stop, where every delivery of a company was sorted (p95 101 ms before, and growing with each day).
- **What is below its level (`belowReorder`) looks the storage bins up** where it joined them again for every level (p95 641 ms before, 317 ms after). It is the rule the reports and the overview use, and its answers are unchanged.
- **A part that thousands of numbers hold** ("26-27") takes the 500 newest of them, the number itself before all, since weighing 136,000 numbers took 779 ms. It is the read nearest the target after the one above: 280 ms over the 100 runs, and 302 ms in a shorter measure of 20.

### The reads changed in the fix round

**Measured on 24-12-2026** in the same way and the same place, on the code of 6b634cd5e, with data of the same size made again: 1,043,200 balances, 1,898,600 movements, 24,000 levels (2,400 not met, spread over the ten hubs), 68,000 dispatches, 800 items a company in quarantine, 14,292 items of a company without a movement in 180 days, and eight counts of 2,500 lines in review, two in each company, which hide their two hubs from a Store Manager. A read that takes over 400 ms was timed over 12 runs, the others over 100.

| Read | As | p50 ms (`app_user`, `app_reader`) | p95 ms (`app_user`, `app_reader`) | 300 ms at p95 |
|---|---|---|---|---|
| All items, first page, four companies | an Inventory Manager | 12.3, 12.8 | 17.2, 16.3 | met |
| The same, while eight hubs are counted | a Store Manager | 27.1, 27.6 | 34.5, 34.6 | met |
| All items without movement, one company | an Inventory Manager | 13.9, 13.9 | 18.4, 18.0 | met |
| The same, counted | a Store Manager | 50.0, 58.2 | 67.0, 93.4 | met |
| All items in quarantine, one company | an Inventory Manager | 36.2, 35.6 | 46.9, 44.0 | met |
| The same, counted | a Store Manager | 59.0, 59.3 | 70.7, 76.1 | met |
| The same, four companies, counted | a Store Manager | 80.0, 75.9 | 96.2, 95.6 | met |
| Stock's two tab numbers, four companies, counted | a Store Manager | 21.0, 21.1 | 24.5, 25.5 | met |
| The overview's stock health, one company | an Inventory Manager | 201.8, 197.3 | 211.4, 216.4 | met |
| The same, counted | a Store Manager | 2,311, 2,278 | 2,581, 2,388 | **not met** |
| Dispatch, To do, first page | a Store Manager | 47.7, 46.4 | 58.0, 58.7 | met |
| Dispatch, 50 ready ones with everything each waits for | a Store Manager | 114.6, 122.7 | 138.6, 144.8 | met |
| Dispatch, On the road, only bills that run out | an Inventory Manager | 63.2, 64.3 | 73.5, 78.1 | met |
| What holds one dispatch | a Store Manager | 42.1, 45.0 | 54.1, 63.0 | met |
| A dispatch's checks | a Store Manager | 31.1, 27.9 | 44.4, 38.7 | met |
| A dispatch's bins to pick from, counted | a Store Manager | 20.5, 19.6 | 26.2, 33.2 | met |
| How many items differ, eight counts of 2,500 lines | an Inventory Manager | 339.0, 351.9 | 376.8, 384.1 | **not met** |
| *Stock on hand*, first page | an Inventory Manager | 126.5, 127.4 | 138.0, 140.4 | met |
| The same, counted | a Store Manager | 978, 976 | 1,137, 1,047 | **not met** |

- **The overview's stock health for a counter** waits for one figure of its three, *No movement in 180 days* (2.1 s of it), which asks the counter's policy of the movements and the balances of 20,000 items. Its rule is unchanged, and the figure is read after the page (phase 3 design §8.2). *In quarantine* reads the quarantine bins' balances alone; asked item by item it took 2.8 s for one company.
- **A person who counts in one company and has another role in the next**, over four companies with the counts live in all (24-12-2026, the same data, p95 of the worse pool over 12 to 40 runs, since the policies of the blind count now ask each company's own role): All items 29 ms, Running low 463 ms (**not met**), Stock's tab numbers 48 ms, a dispatch's bins 34 ms, *Stock on hand* of the company they count in 3.3 s and its overview's stock health 6.1 s (**not met**, as for every counter while a count is live). In the same run the readers nobody hides anything from kept their figures (a General Manager: All items 16 ms, Running low 246 ms, *Stock on hand* 149 ms, stock health 240 ms) and the Store Manager stayed where they were (Running low over four companies 669 ms, *Stock on hand* 1.2 s, stock health 2.7 s).
- **The differences of the counts in review** are one statement for all of them, and a count's review no longer calls a function for each line (634 ms before that second change, on the same data). What is left is the review itself, 45 ms for a count of 2,500 lines: 300 ms holds up to six such counts waiting at once.
- ***Stock on hand* for a counter** took 4.8 s; each item is now a probe that stops at its first balance. It still weighs all 20,000 items to sort them. With an index on `items (category, sku, id)` the page is read in order and stops: 27 ms for the Store Manager and 17 ms for the Inventory Manager, tried on the same data and taken out again, since it is a second change to a report this slice does not own. Filtered to quarantine or to a hub that is all counted it stays slow with the index too (450 ms).

## The returns, leftovers and warranty claims screens' reads (vs-returns)

**Measured on 24-12-2026 in a cloud VM** (4 processors, 16 GB), with the heavy-command lock held, the way the section above was: 100 runs of each read after 5 to warm up, without `EXPLAIN`, each in its request's transaction under the viewer's policies; the plans were read apart. The data was in a second database on the slice's own Postgres and was dropped with it. The scripts are not in the repository. The code is that of 7296d5e5a.

**The data, over four companies and ten hubs:** 20,000 items, 10,000 customers, 70,000 orders and 68,000 dispatches (62,700 delivered ones to customers, 3,300 arrived transfers, 400 to pick, 1,200 ready, 400 on the road); 500 vendors, 12,000 purchase orders and 24,000 receipts, 480 of them reversed; 8,400 returns, 400 of them to do; 10,000 lots of leftovers, 2,000 of them free, all of items a dispatch being picked may need; 60,000 numbered products with customers, 3,000 of them with one dealer; 8,000 claims, 300 with us and 200 with a vendor; 2,000 lines of orders waiting for stock and 12,000 holds; 2,018,600 movements; 8 live counts, two in each company, and 4,000 posted ones.

| Read | As | p50 ms (`app_user`, `app_reader`) | p95 ms (`app_user`, `app_reader`) | 300 ms at p95 |
|---|---|---|---|---|
| Returns, To do, first page, four companies | an Inventory Manager | 12.5, 12.6 | 14.3, 14.7 | met |
| The same | the Executive | 13.8, 13.7 | 17.2, 16.9 | met |
| The same | a Store Manager | 13.3, 12.9 | 15.8, 15.7 | met |
| The same, one company | an Inventory Manager | 11.5, 12.1 | 13.9, 14.8 | met |
| Returns, To do, next page | an Inventory Manager | 12.9, 12.2 | 15.3, 15.3 | met |
| Returns, Finished, first page | an Inventory Manager | 17.0, 17.0 | 20.9, 24.0 | met |
| The same, a page 4,000 returns further | an Inventory Manager | 18.0, 17.3 | 22.1, 20.1 | met |
| Returns, Finished, one hub | an Inventory Manager | 12.6, 12.5 | 14.7, 16.2 | met |
| The three tab numbers of Returns and leftovers | an Inventory Manager | 2.7, 2.6 | 3.9, 3.9 | met |
| The same, while hubs are counted | a Store Manager | 5.1, 5.5 | 6.9, 6.3 | met |
| The last 20 deliveries to start a return from | an Inventory Manager | 39.6, 39.6 | 45.9, 48.0 | met |
| The same | the Executive | 38.4, 37.8 | 43.8, 41.1 | met |
| The same, 2,000 deliveries further | an Inventory Manager | 38.7, 39.7 | 42.6, 43.8 | met |
| Deliveries found by a customer's name | an Inventory Manager | 73.9, 77.4 | 80.8, 85.0 | met |
| Deliveries found by a word 2,000 customers have | an Inventory Manager | 127.1, 125.9 | 138.1, 138.8 | met |
| Deliveries found by an order's number | an Inventory Manager | 56.3, 58.3 | 62.5, 64.5 | met |
| Deliveries found by a part 70,000 order numbers hold | an Inventory Manager | 157.6, 163.5 | 171.0, 178.9 | met |
| The last 20 receipts to start a return from | an Inventory Manager | 5.2, 5.7 | 6.5, 7.5 | met |
| Receipts found by a word of 125 vendors' names | an Inventory Manager | 42.6, 42.7 | 51.6, 47.3 | met |
| Receipts found by a part of their number | an Inventory Manager | 37.6, 37.9 | 42.2, 42.7 | met |
| Receipts searched, nothing found | an Inventory Manager | 45.9, 45.8 | 49.9, 52.2 | met |
| Who waits for a return's items | an Inventory Manager | 7.7, 8.1 | 9.4, 10.4 | met |
| Leftovers, first page with the dispatches that could use them, four companies | an Inventory Manager | 52.0, 55.6 | 57.5, 62.8 | met |
| The same | the Executive | 49.8, 58.2 | 54.7, 66.9 | met |
| The same, while hubs are counted | a Store Manager | 79.0, 80.4 | 94.9, 89.6 | met |
| Leftovers for 40 items of a dispatch (`listSurplusSuggestions`) | an Inventory Manager | 5.1, 5.0 | 8.9, 6.7 | met |
| The same, while hubs are counted | a Store Manager | 9.9, 10.2 | 12.7, 13.2 | met |
| Leftovers, one hub | an Inventory Manager | 51.1, 54.2 | 58.4, 59.4 | met |
| Leftovers that were used | an Inventory Manager | 37.1, 41.7 | 40.7, 47.0 | met |
| Claims, With us, first page | an Inventory Manager | 6.4, 6.2 | 10.5, 8.7 | met |
| The same | a Store Manager | 9.2, 9.7 | 12.9, 12.2 | met |
| Claims, With the vendor, first page | an Inventory Manager | 6.9, 6.3 | 12.1, 11.2 | met |
| Claims, Finished, first page | an Inventory Manager | 9.3, 10.2 | 11.2, 13.5 | met |
| The same, a page 4,000 claims further | an Inventory Manager | 11.9, 11.0 | 20.4, 17.2 | met |
| The three tab numbers of Warranty claims | an Inventory Manager | 2.8, 2.9 | 3.6, 4.2 | met |
| A customer's products to start a claim on | an Inventory Manager | 4.0, 4.2 | 4.6, 5.3 | met |
| The same, a dealer with 3,000 of them (200 shown) | an Inventory Manager | 14.8, 14.9 | 18.8, 17.7 | met |
| A claim's log | an Inventory Manager | 15.6, 16.7 | 18.5, 22.5 | met |

- **The policy that keeps a count blind on leftovers** (`surplus_pool_count_blind`) was measured the same day with the same data: the two rows of `listSurplusSuggestions` above are with it, and the first page of leftovers and the tab numbers stay as they were (p95 94.3 ms and 8.1 ms for a Store Manager while hubs are counted). Whoever may correct stock pays nothing for it. It asks the companies in which the counts are blind once a statement, as the policies of the other four tables do; the figures since are below.
- **No index was added: no plan asked for one.**
  - What is to do is found by `stock_returns_entity_kind_state_idx`, or by reading the 8,400 returns through, which the planner finds as cheap (1 ms). Claims with us and with a vendor go by `warranty_claims_list_idx`, free leftovers by `surplus_pool_entity_state_idx`.
  - The last deliveries go backwards through `dispatches_delivered_idx` and stop; the last receipts the same way through `goods_receipts_entity_received_idx`.
  - A customer's products go by `serials_account_idx`, a claim's movements by `stock_movements_ref_idx`, who waits by `reservation_needs_item_idx`.
- **The two Finished lists sort what they find** (8,000 returns, 7,500 claims, about 6 ms of the time). That grows with the years: at ten times as many it is about 60 ms, still far under the target. An index by the time they ended would take it away when it is needed.
- **A search of receipts reads a company's receipts from the newest until the page is full,** and all 6,000 of them when nothing is found (52 ms). At ten times as many, a search that finds nothing would come near the target.
- **A search of deliveries is the search of dispatches of the section above,** asked for its 200 closest, since it finds transfers too and those are left out after.

**The searches over the three lists and over a customer's products** were measured later the same day with the same data, the same way, after the policies of the blind count began to ask each company's own role:

| Read | As | p50 ms (`app_user`, `app_reader`) | p95 ms (`app_user`, `app_reader`) | 300 ms at p95 |
|---|---|---|---|---|
| Returns, To do, searched by a customer | an Inventory Manager | 82.2, 82.8 | 89.6, 92.0 | met |
| Returns, Finished, searched by a customer | an Inventory Manager | 83.2, 83.4 | 91.9, 91.5 | met |
| Returns, Finished, searched by a word 2,000 customers have | an Inventory Manager | 90.5, 86.8 | 104.5, 95.6 | met |
| Returns, Finished, searched by a word 2,000 customers have, while hubs are counted | a Store Manager | 160.6, 162.1 | 182.5, 187.7 | met |
| Returns, Finished, searched by a serial number | an Inventory Manager | 63.5, 62.0 | 72.0, 68.8 | met |
| Returns, Finished, searched by a return's number | an Inventory Manager | 58.2, 59.1 | 64.3, 66.9 | met |
| Returns, Finished, searched, nothing found | an Inventory Manager | 57.2, 55.4 | 63.1, 60.9 | met |
| Returns, Finished, searched, nothing found, while hubs are counted | a Store Manager | 138.0, 140.6 | 153.5, 153.7 | met |
| Leftovers, searched by a customer | an Inventory Manager | 142.5, 157.5 | 157.8, 169.7 | met |
| Leftovers, searched by a customer, while hubs are counted | a Store Manager | 153.8, 169.0 | 171.2, 186.3 | met |
| Leftovers, searched by an item | an Inventory Manager | 76.6, 94.3 | 88.9, 106.1 | met |
| Leftovers, searched, nothing found | an Inventory Manager | 86.7, 97.9 | 93.7, 108.0 | met |
| Leftovers that were used, searched, nothing found | an Inventory Manager | 111.0, 125.1 | 120.0, 137.6 | met |
| The same, while hubs are counted | a Store Manager | 164.3, 179.7 | 179.2, 194.6 | met |
| Leftovers, searched, nothing found, while hubs are counted | a Store Manager | 104.8, 116.2 | 120.3, 137.4 | met |
| Claims, With us, searched by a customer | an Inventory Manager | 16.6, 17.4 | 26.4, 25.6 | met |
| Claims, Finished, searched by a customer | an Inventory Manager | 57.4, 55.2 | 76.1, 70.1 | met |
| Claims, Finished, searched by a word 2,000 customers have | an Inventory Manager | 56.9, 54.3 | 81.6, 69.1 | met |
| Claims, Finished, searched by a serial number | an Inventory Manager | 51.7, 50.6 | 70.4, 59.4 | met |
| Claims, Finished, searched by a claim's number | an Inventory Manager | 50.5, 50.6 | 71.1, 63.1 | met |
| Claims, Finished, searched, nothing found | an Inventory Manager | 51.9, 48.8 | 69.4, 64.5 | met |
| Claims, Finished, searched, nothing found, while hubs are counted | a Store Manager | 116.5, 123.5 | 166.1, 163.4 | met |
| Claims, Finished, searched by a word 2,000 customers have, while hubs are counted | a Store Manager | 111.2, 106.7 | 150.2, 126.9 | met |
| The same | who counts in one company and is General Manager of three | 68.1, 66.9 | 91.5, 80.2 | met |
| One claim | an Inventory Manager | 5.4, 5.4 | 9.2, 7.7 | met |
| The products of a dealer with 3,000, searched by a serial number | an Inventory Manager | 16.5, 15.7 | 20.2, 20.8 | met |
| The same, nothing found | an Inventory Manager | 15.0, 14.4 | 19.1, 17.3 | met |

- **A search goes over the rows of the open tab only,** which its list index finds, and asks three things of each: is its number, its serial or its customer the one looked for. The rows a serial or a customer leads to are found once for the whole list.
- **The serials of a return are looked up one by one by their key.** Read the other way round, every serial of the companies was asked whether a count hides it, for whoever counts: 541 to 613 ms at p95 before, 154 to 188 ms after. The serials of leftovers and claims are looked up the same way: a Store Manager's search of the used leftovers that finds nothing took 1.4 s before, 195 ms after.
- **A person who counts in one company and is General Manager of three more**, over the four, with hubs counted in each (100 runs, p95 of `app_user` and `app_reader`): leftovers, first page 86 and 95 ms; the three tab numbers 26 and 25 ms; leftovers for 40 items 25 and 26 ms; returns to do 17 and 17 ms; finished returns by a word 2,000 customers have 136 and 131 ms; the used leftovers searched, nothing found, 166 and 165 ms. The Store Manager's own first page of leftovers came to 107 and 146 ms, and their tab numbers to 22 and 23 ms (5 to 7 ms before the policies changed), in the last run over every read (20 runs each).
- **Once, before the serials of leftovers were looked up by key,** a connection answered a Store Manager's first page of leftovers in 436 ms at p95 and the tab numbers in 128 ms. Five later runs, one of them over every read of a Store Manager and one over every read of all, stayed at 95 to 146 ms and 15 to 23 ms. The cause was not proven; the function that hides a counted row keeps its plan for each connection.
- **The rows of claims were measured again on 25-12-2026,** at the same volume, on the code of c89e314ff, where a claim's customer comes from `app.warranty_claim_customers()` and a search by one from `app.warranty_claims_of_customer()`. A search reads the companies' claims and their customers once for the list, not once a row under the customers' policy.
- **The numbers a draft return names are locked** by the return's lines and `serials_entity_item_idx`, then by key in the order of their ids: 0.7 ms for 15 numbers.
- **Two indexes nothing reads were dropped** (`stock_returns_entity_created_idx`, `warranty_claims_entity_created_idx`): the plans of the lists and of their numbers are the ones above without them.
