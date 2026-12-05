# Finance at volume: Tally batches, job costs and ageing

The record of G5's measures for Phase 5 ([design §9.3](../03-roadmap-appendix/phase5.md#93-g5-phase-5-exit-pack), the run file `docs/runs/phase5/g5-phase5-exit.md` point 10): a batch ingest of 5,000 vouchers through the connector's route, the job-cost roll-up for 1,000 projects, and the ageing view at a year's orders, each against NFR-01's 300 ms at p95 for a read and the connector's own limits for a batch. None runs in CI, and none reaches a hosted service: a run against dev or staging is the owner's go-ahead. No `package.json` script runs them; each command is given with its figures.

## Measured (G5)

**Runs of 05-12-2026**, in a cloud VM (4 processors, 16 GB), on branch `feat/g5-phase5-exit` (each run's commit is named with it), against the local Docker Postgres (Supabase's Postgres 17 image) with the migrations of that commit. The spikes fill the database with made-up rows under their own mark and remove them at the end; the ingest leaves its connector's rows, so the journeys afterwards need a fresh database, never the one the measures ran on.

### Batch ingest of 5,000 vouchers: met
At 0ecea95dd (the server built from b5ee803d0, the same application code). `pnpm build && pnpm --filter web exec tsx tests/measures/tally-ingest.ts`: the production build (`next start`, G2's harness) and a connector registered and linked to company 1 for the run, sending 10 signed batches of 500 receipts, sales and credit notes naming no order through `POST /api/v1/connector/tally/batches`, one after another as the connector does, each answer timed from the send to the end of its body; TC3's matcher runs after each batch (no queue locally). Targets: each answer within the connector's own wait (`bosTimeoutMs`, 30 s), and the whole applied and matched within a minute (question c).

| Measure | Result | Target |
|---|---|---|
| A batch's answer, p50 | 912.6 ms | met |
| A batch's answer, p95 and longest | 1,963.4 ms | met (30 s) |
| The 10 batches applied | 10.3 s | |
| Matched after the last batch | 13 ms more (10.3 s in all) | met (a minute) |
| Stored | 5,000, each GUID once, all unlinked (no order named) | |
| The cursor | 5,000, the last batch's maximum | |

- The matcher is TC3's event worker; locally, with no queue, the outbox's nudge runs it in the server's own process, so its work shares the machine with the batches; on a hosted environment QStash delivers it to a function of its own.
- G5's re-read (`app.tally_vouchers_reread()`, question a) answers at once for a company never read again; after a read again it looks up the batch's GUIDs by `tally_vouchers_guid_unique`: 2.5 ms for 500 GUIDs at 60,000 stored vouchers (`EXPLAIN (ANALYZE)` in a transaction rolled back), against 25.4 ms for the first text, which scanned the company's vouchers.

### The job-cost roll-up for 1,000 projects: met for one company, missed for the Executive's four
At c507d1866. FN6's spike, `pnpm --filter @shakti/domain exec tsx tests/spike/job-costs-explain.ts`: 4 companies of 1,000 jobs each, confirmed over the last 300 days, each with a project, a budget and 30 job cost entries (124,605 entries and 8,097 Tally vouchers in all), planned under row security as `app_user` and `app_reader`. Times are `EXPLAIN (ANALYZE)`'s execution times, which include the planner's instrumentation, summed over a read's statements. Target: NFR-01's 300 ms at p95 for the job list and each summary view.

| Read | Statements | `app_user` ms | `app_reader` ms | Target |
|---|---|---|---|---|
| The job list, a page | 2 | 3.0 + 2.4 | 2.9 + 2.2 | met |
| The job list, by an engineer | 2 | 9.5 + 3.7 | 8.3 + 3.7 | met |
| The job sheet | 5 | 4.3 in all | 3.4 in all | met |
| The summary of company 1, by company | 2 | 31.2 + 58.6 | 27.1 + 51.8 | met |
| The summary of company 1, by segment | 2 | 31.4 + 53.8 | 27.3 + 50.2 | met |
| The summary of company 1, by engineer | 3 | 29.4 + 51.0 + 4.4 | 26.9 + 56.1 + 4.5 | met |
| The summary of every company, by company (the Executive) | 2 | not planned | 124.3 + 231.7 = 356 | **missed** |

- **Missed: the Executive's summary over the four companies, 356 ms.** The step that misses is the revenue statement's scan of `reconciliation_links` (210 ms of its 232 ms): `reconciliation_links_order_idx` finds the 8,035 links at once (0.8 ms), and the row security filter `app.order_finance_readable(sales_order_id)` then runs once per link, about 26 µs each. No index removes that call. The figure is read under `EXPLAIN (ANALYZE)`, which adds its own time per row, so the read itself is somewhat faster; it still stands as missed until a run without the instrument shows otherwise.
- **The pure roll-up** (`rollupJobCosts()` over 1,000 generated jobs into 43 groups, timed in `packages/domain/tests/spike/finance-explain.ts` at b58278281, 20 runs): p50 4.04 ms, p95 12.64 ms, longest 12.77 ms. Met.
- **Plan step to close the miss:** the per-row policy call on `reconciliation_links` and `payment_milestones` (below) is the same; it is FN1's and TC3's policy, so it goes to the lead as one follow-up: the readable orders checked once per statement (a semi-join on the orders the viewer may read) instead of a function call per row.

### Ageing at 30,000 orders: missed
At b58278281. `pnpm --filter @shakti/domain exec tsx tests/spike/finance-explain.ts`: in company 1, 10,000 customers and dealers (2,000 dealers), 30,056 orders with two payments each (60,017), a quarter of them due or part paid (7,517 open, 5,895 customers owing), confirmed over the past year; `readAgeing` as Accounts and as the Executive, under row security, on both pools, 20 runs each after a warm-up, with each statement's plan. Target: NFR-01's 300 ms at p95 (question c, the lead's yes of 01-12-2026).

| Read | Pool | p50 ms | p95 ms | Longest ms | Statement 1 ms | Statement 2 ms | Target |
|---|---|---|---|---|---|---|---|
| Ageing, as Accounts | `app_user` | 414.6 | 475.6 | 494.6 | 253.3 | 200.7 | **missed** |
| Ageing, as Accounts | `app_reader` | 412.5 | 426.5 | 434.3 | | | **missed** |
| Ageing, as the Executive | `app_user` | 460.7 | 501.0 | 507.1 | 237.9 | 214.1 | **missed** |
| Ageing, as the Executive | `app_reader` | 470.7 | 499.0 | 504.8 | | | **missed** |

- **The step that misses:** in both statements (the rows, and the totals per bucket), `payment_milestones_open_due_idx` finds the 7,514 open payments in 0.4 ms, and the row security filter `app.order_finance_readable(sales_order_id)` on `payment_milestones` then runs once per payment: about 200 ms of each statement. The statements run one after the other, so the read pays it twice. The join to `sales_orders` (7,514 loops of 2 µs), the grouping and the sort take under 30 ms together. No index the plans show would help, so G5's migration adds none.
- **Plan step:** one statement for the rows and the totals (the totals read from the grouped rows), which halves the time, and the readable orders checked once per statement as above. Both are FN3's and FN1's code; they go to the lead as a follow-up.

### The review queue at 5,000 waiting vouchers: met
The same spike and run: `listReviewQueue`'s first page as Accounts, with 5,033 vouchers waiting in company 1 (sales, receipts and credit notes, unlinked or removed in Tally) beside 60,000 linked ones. Statement 1, the page, uses the queue's index (4.3 ms); the 24 statements after it look up each row's candidate orders, about 0.3 ms each.

| Read | Pool | p50 ms | p95 ms | Longest ms | Target |
|---|---|---|---|---|---|
| The review queue, first page | `app_user` | 22.2 | 23.6 | 23.8 | met |
| The review queue, first page | `app_reader` | 21.9 | 26.4 | 26.5 | met |

The alert's count, `app.finance_alert_counts()` (`finance.recon.queue_old`, read by the hourly jobs check), at the same volume: 1.8 ms, a bitmap scan of `tally_vouchers_queue_idx`.

## Still to measure
- The same reads on staging, with the hosted pooler and Mumbai's latency, on the owner's go-ahead.
- The ingest from the office computer to production, in the final phase, once the connector runs there (TC4's outage run).
- The reads again once the follow-up on the per-row order check has merged.
