# Stock: the Phase 3 exit measures and the audit rehearsal

**Question.** Do the stock ledger's write path, the stock list and card, a large receipt, availability and the nightly ledger check hold at the volumes of [phase 3 design §5](../03-roadmap-appendix/phase3.md#5-the-stock-model) (20,000 items, 200 bins, two million movements), against NFR-01's 300 ms where it applies; and does the count tool reconcile a whole-hub count with the ledger ([phase 3 design §9.2](../03-roadmap-appendix/phase3.md#92-g3-phase-3-exit-pack))?

**State (05-12-2026).** Measured locally. Met: availability for a 40-line order, the stock card, the stock list of one hub or bin (a counter's too, during a live count), a receipt of 500 serials, the ledger check inside its 4.5-second limit, and 50 writers on one item with no deadlock and the balance equal to its movements. The first page of a company's whole stock list, 2.9 s as the Inventory Manager and 7.5 s as the Store Manager on the builder's aged database, is met on a fresh database holding H1's data only (p50 4.6 ms as either; 48.9 ms as the Store Manager during a live count). Missed: the 95th percentile of a write under 50 writers on one item (600 ms). The audit rehearsal reconciled all four counts. The hosted measures and the staging rehearsal are still to run.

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
| The same reads and writes on staging (Supabase Mumbai, the functions in `bom1`) | The owner's yes for a staging run with made-up stock, the same go-ahead as the demo data on staging |
| The ledger check inside the deployed jobs check, at production's volume | Production's first months of stock movements |
| The audit rehearsal on staging | The owner's yes; the lead runs it and records it below |

## Audit rehearsal (G3)
`apps/web/scripts/stock-audit-rehearsal.ts run` on the slot's database (local only; the script's target guard refuses production and any other host but the staging project named), on 05-12-2026 at `1f3b60f13`, as a local Executive, for companies 1 and 2: two hubs `RH-MFUGI-A` and `RH-MFUGI-B` marked (rehearsal), each with two storage bins and a quarantine bin; 40 items, eight tracked by serial; 12 items of stock in each hub and company. Each of the four whole-hub counts recorded a gain of 2, a loss of 1, a serial missing (written off with its reason), a serial found in the other bin, a line counted wrongly then counted again, and a transfer into a counted bin while the count was live; each was sent for review and posted.

| Hub | Company | Lines counted | Lines with a difference | Differences by item | Ledger after posting equals the count | Ledger check for these bins |
|---|---|---|---|---|---|---|
| Site A (rehearsal) | 1 | 18 | 5 | +2, −1, −1 (a serial) | Yes | Nothing |
| Site B (rehearsal) | 1 | 18 | 5 | +2, −1, −1 (a serial) | Yes | Nothing |
| Site A (rehearsal) | 2 | 18 | 5 | +2, −1, −1 (a serial) | Yes | Nothing |
| Site B (rehearsal) | 2 | 18 | 5 | +2, −1, −1 (a serial) | Yes | Nothing |

The five lines with a difference include the found serial's two lines (−1 in its recorded bin, +1 where it was found), which net to nothing for its item. The full output, each line's bin, item, serial, ledger quantity when counted, count and difference, is in [results/g3-2026-12-05/audit-rehearsal-local.txt](results/g3-2026-12-05/audit-rehearsal-local.txt). `remove` then wrote off the 56 balances left with its reason and archived both hubs and the 40 items; the movements and the Activity log keep the rows. The same core runs in `apps/web/tests/stock-audit-rehearsal.test.ts` on every security suite run.

**Staging:** not run; the lead runs it once the owner says yes.
