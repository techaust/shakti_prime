# Finance at volume: Tally batches, job costs and ageing

The record of G5's measures for Phase 5 ([design §9.3](../03-roadmap-appendix/phase5.md#93-g5-phase-5-exit-pack), the run file `docs/runs/phase5/g5-phase5-exit.md` point 10) and of [fu-finance-speed](../runs/phase7/fu-finance-speed.md), which brought ageing and job costs under the limit: a batch ingest of 5,000 vouchers through the connector's route, the job-cost roll-up for 1,000 projects, and the ageing view at a year's orders, each against NFR-01's 300 ms at p95 for a read and the connector's own limits for a batch. None runs in CI, and none reaches a hosted service: a run against preview is the owner's go-ahead. No `package.json` script runs them; each command is given with its figures.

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

### The job-cost roll-up for 1,000 projects: met for one company, missed for the Executive's four until fu-finance-speed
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
- **Closed by fu-finance-speed** ([below](#measured-again-fu-finance-speed)): the policy no longer calls the function for each link.

### Ageing at 30,000 orders: missed until fu-finance-speed
At b58278281. `pnpm --filter @shakti/domain exec tsx tests/spike/finance-explain.ts`: in company 1, 10,000 customers and dealers (2,000 dealers), 30,056 orders with two payments each (60,017), a quarter of them due or part paid (7,517 open, 5,895 customers owing), confirmed over the past year; `readAgeing` as Accounts and as the Executive, under row security, on both pools, 20 runs each after a warm-up, with each statement's plan. Target: NFR-01's 300 ms at p95 (question c, the lead's yes of 01-12-2026).

| Read | Pool | p50 ms | p95 ms | Longest ms | Statement 1 ms | Statement 2 ms | Target |
|---|---|---|---|---|---|---|---|
| Ageing, as Accounts | `app_user` | 414.6 | 475.6 | 494.6 | 253.3 | 200.7 | **missed** |
| Ageing, as Accounts | `app_reader` | 412.5 | 426.5 | 434.3 | | | **missed** |
| Ageing, as the Executive | `app_user` | 460.7 | 501.0 | 507.1 | 237.9 | 214.1 | **missed** |
| Ageing, as the Executive | `app_reader` | 470.7 | 499.0 | 504.8 | | | **missed** |

- **The step that misses:** in both statements (the rows, and the totals per bucket), `payment_milestones_open_due_idx` finds the 7,514 open payments in 0.4 ms, and the row security filter `app.order_finance_readable(sales_order_id)` on `payment_milestones` then runs once per payment: about 200 ms of each statement. The statements run one after the other, so the read pays it twice. The join to `sales_orders` (7,514 loops of 2 µs), the grouping and the sort take under 30 ms together. No index the plans show would help, so G5's migration adds none.
- **Closed by fu-finance-speed** ([below](#measured-again-fu-finance-speed)): one statement for the rows and the totals, and no function call for each payment.

### The review queue at 5,000 waiting vouchers: met
The same spike and run: `listReviewQueue`'s first page as Accounts, with 5,033 vouchers waiting in company 1 (sales, receipts and credit notes, unlinked or removed in Tally) beside 60,000 linked ones. Statement 1, the page, uses the queue's index (4.3 ms); the 24 statements after it look up each row's candidate orders, about 0.3 ms each.

| Read | Pool | p50 ms | p95 ms | Longest ms | Target |
|---|---|---|---|---|---|
| The review queue, first page | `app_user` | 22.2 | 23.6 | 23.8 | met |
| The review queue, first page | `app_reader` | 21.9 | 26.4 | 26.5 | met |

The alert's count, `app.finance_alert_counts()` (`finance.recon.queue_old`, read by the hourly jobs check), at the same volume: 1.8 ms, a bitmap scan of `tally_vouchers_queue_idx`.

## Measured again (fu-finance-speed)

**The final figures are of 23-12-2026 (IST), 12:30 to 12:37**, at efb3f34d3, in a cloud VM (4 processors, 15 GB), against the local Docker Postgres, with the heavy-command lock held and nothing else running (load average 1.03 at the start, 1.20 at the end). The commands are G5's: `job-costs-explain.ts` and `finance-explain.ts` in `packages/domain/tests/spike`. Each read is timed over 100 runs after a warm-up, without `EXPLAIN`. Two things about the data differ from G5's, so do not compare with the tables above: four orders in five come from a lead and one in five is a dealer's, and the job-cost spike holds 30,000 orders (4,000 jobs and 26,000 older orders, 120,000 cost entries, 60,000 vouchers).

- **Fresh:** the slot's database had never been migrated before the first spike migrated and seeded it. The job costs came first; ageing followed on the same database, once the first spike had removed its rows. A second database of the same server, dropped before the first run, had been used to try ideas.
- **Again:** both spikes a second time on that database, so no longer fresh.
- **Before:** the code of `main` at 59924ec2a, on a fresh database of its own with the same data, over 20 runs, earlier the same day; the machine's speed varies from hour to hour, so take the gain of this round's changes from the turn-about reading below.

| Read | Pool | Before p95 ms | Fresh p50 ms | Fresh p95 ms | Fresh longest ms | Again p50 ms | Again p95 ms | 300 ms at p95 |
|---|---|---|---|---|---|---|---|---|
| Ageing, as Accounts | `app_user` | 699.8 | 72.7 | 84.4 | 105.8 | 74.8 | 86.8 | met |
| Ageing, as Accounts | `app_reader` | 655.6 | 74.5 | 87.6 | 92.7 | 77.0 | 94.8 | met |
| Ageing, as the Executive | `app_user` | 773.1 | 72.7 | 80.9 | 88.6 | 85.8 | 97.3 | met |
| Ageing, as the Executive | `app_reader` | 727.2 | 70.0 | 91.2 | 104.1 | 84.2 | 104.1 | met |
| Ageing, as a Sales Lead (their team's) | `app_reader` | 685.6 | 55.7 | 63.2 | 76.1 | 55.3 | 62.4 | met |
| Ageing, as a Lead Converter (their own) | `app_reader` | 578.5 | 43.4 | 49.7 | 56.3 | 40.9 | 46.9 | met |
| The Executive's job-cost summary, by company | `app_user` | 557.6 | 180.2 | 216.3 | 255.2 | 171.1 | 196.8 | met |
| The Executive's job-cost summary, by company | `app_reader` | 575.4 | 166.1 | 199.9 | 251.2 | 167.8 | 191.0 | met |
| The Executive's job-cost summary, by segment | `app_user` | | 186.9 | 215.9 | 234.7 | 179.9 | 197.7 | met |
| The Executive's job-cost summary, by segment | `app_reader` | | 186.3 | 220.1 | 234.4 | 171.3 | 190.2 | met |
| The Executive's job-cost summary, by engineer | `app_user` | | 179.5 | 203.8 | 230.2 | 194.1 | 246.3 | met |
| The Executive's job-cost summary, by engineer | `app_reader` | | 181.7 | 206.4 | 238.0 | 194.9 | 226.5 | met |
| The first 20 milestones, as a Sales Lead | `app_reader` | | 14.7 | 17.8 | 18.8 | 14.5 | 16.7 | met |
| One order's milestones | `app_user` | 4.1 | 2.8 | 3.5 | 4.2 | 3.9 | 6.2 | met |
| One order's milestones | `app_reader` | 5.0 | 2.7 | 3.4 | 5.1 | 2.7 | 3.5 | met |
| The review queue, first page | `app_user` | 50.9 | 27.4 | 32.6 | 38.2 | 27.3 | 42.2 | met |
| The review queue, first page | `app_reader` | 64.3 | 26.4 | 30.6 | 36.1 | 28.2 | 34.5 | met |

- **The policies** of `payment_milestones`, `proformas`, `reconciliation_links` and `payments` ask `app.finance_readable_orders` ([DATABASE §4.1](../05-database.md)) with a plain `exists`. The caller's settings are read once per statement (init plans). The orders are then either worked out once for the statement (a hashed subplan) or found by their key, whichever the planner estimates is cheaper. **For ageing and the summary it finds each by its key:** 7,500 payments at about 3 µs each in place of about 26 µs, so the order itself is still looked up per row, without a function call. For the Sales Lead's short page it works the team's 7,500 orders out first (14 ms of the page's 16), a price that grows with the number of leads and orders.
- **Ageing** is one statement in place of two. The open payments, their orders under `sales_orders`' own policy, the grouping and the totals, and the 1,001 names are read once.
- **The job-cost summary depends on the machine.** With this slice's policies and `main`'s query, a reviewer's slower VM took 311 to 324 ms at p95 over 100 runs on a fresh database, a miss. Two things then went, and neither changes an answer: the pattern that knows a GST ledger by its name was built again for each of about 20,000 ledger entries and is now built once (about 25 ms), and the lead and projects that give an order's segment are read only by the view by segment (about 10 ms).
  - Turn about on this VM, over 100 runs of each on a trial database: 220 and 222 ms at p95 before those two changes, 182 and 186 ms after (`app_user`, `app_reader`), about 17 % less. **The reviewer's VM was not measured again;** as much off its figures would be 260 to 270 ms.
  - What is left, on `app_reader`: 101 ms for the jobs, of which about 90 is their 120,000 cost entries (4,000 looks by key on each side), 58 ms for the revenue vouchers (a scan of `tally_vouchers` 23 ms, the links under their policy 21 ms), and the roll-up in the application.
  - Adding the costs up once for the whole period, in place of order by order, was tried and left out: 89 ms against 80 for that statement (p50 over 100 runs, the same sums).
  - `readRevenueVouchers` says `r.reverses_id is not null` in its anti-join. It changes no row and gains no measured time; it is a guard against a plan that would work out every readable order a second time.

## The money screens' reads (vs-money)

**Measured on 23-12-2026 in a cloud VM** (4 processors, 16 GB), against the local Docker Postgres, with the heavy-command lock held; another builder worked in the same VM, so its light commands may have run beside. Each read is timed over 100 runs after a warm-up, without `EXPLAIN`; the plans were read apart. The scripts that made the data and timed it are not in the repository, and their rows were taken out again. The code is the branch's before it took `main` in again: a6b5103df, but 0274ad7f6 for the counts of Tally work and the customers of one payment each, and aa52be657 for the search by a phone.

**The data, in one company:** 10,000 customers (2,000 of them dealers) with a contact, a phone and a site; 30,000 orders over a year with 60,000 payments, 7,500 of them due; 15,000 proformas; about 22,500 reminders; 60,000 matched Tally records and 5,000 waiting; a held check of 7,000 records; 27,700 budgets and 90,000 cost entries; 40,000 claims of 2,000 people with 80,000 spends; 100,000 stock movements. The 7,500 payments belong to 2,500 customers, and in a second making to 7,499, one each, which is dearer.

| Read | As | p50 ms (`app_user`, `app_reader`) | p95 ms (`app_user`, `app_reader`) | 300 ms at p95 |
|---|---|---|---|---|
| Payments due, first page with every total, 2,500 customers | Accounts | 92.4, 91.5 | 97.8, 96.9 | met |
| The same | the Executive | 94.4, 94.5 | 101.0, 103.7 | met |
| The same | a Sales Lead | 76.9, 76.0 | 85.1, 79.0 | met |
| The same | a Lead Converter | 66.9, 67.0 | 72.3, 72.3 | met |
| Payments due, first page, 7,499 customers | Accounts | 84.8, 90.3 | 89.2, 96.3 | met |
| Payments due, a name searched, 7,499 customers | Accounts | 205.2, 207.2 | 222.8, 214.0 | met |
| The same | the Executive | 208.4, 212.2 | 217.9, 224.1 | met |
| Payments due, a phone's last digits searched, 7,499 customers | Accounts | 146.4, 139.7 | 167.8, 144.2 | met |
| What one customer owes | Accounts | 19.8, 19.4 | 22.6, 21.5 | met |
| The phone and chat of 50 customers | Accounts | 14.5, 14.4 | 15.8, 15.3 | met |
| The three tabs' counts of claims | Accounts | 15.1, 14.8 | 16.6, 16.2 | met |
| The same | a Sales Lead of ten people | 6.1, 6.6 | 7.8, 7.9 | met |
| Claims with others, first page | a Sales Lead of ten people | 13.7, 14.0 | 15.9, 16.2 | met |
| Tally work's four counts | Accounts | 7.0, 6.8 | 7.8, 7.7 | met |
| One waiting record with the five orders nearest its sum | Accounts | 66.1, 68.0 | 70.7, 71.0 | met |
| Orders found by a customer's name | Accounts | 161.8, 161.7 | 171.0, 171.7 | met |
| When Tally was last read | Accounts | 1.7, 1.8 | 2.7, 2.5 | met |
| A held check of 7,000 records, first page with each one's order | Accounts | 60.3, 60.2 | 64.6, 62.7 | met |
| A month's stock value, 100,000 movements | Accounts | 173.6, 172.7 | 183.0, 177.3 | met |
| Jobs over budget, a month of 2,500 jobs | Accounts | 61.3, 61.6 | 66.6, 67.6 | met |
| Jobs over budget, a year of 30,000 jobs | Accounts | 141.7, 140.7 | 156.8, 153.5 | met |
| The same | the Executive | 138.3, 137.5 | 148.9, 148.5 | met |

- **Two reads were changed after a first measure.** Tally work's count of matched records walked every record and its link (p95 243 ms for the four counts) and now counts the records whose state is matched. A search by digits looked at names and villages too (p95 280 and 295 ms) and now looks at phones and order numbers alone.
- **A month's stock value grows with the stock ledger** and will miss 300 ms on a large one: the same valuation took 2,169 ms at two million movements ([stock](stock.md)). It is asked for once, by a person about to record a month, and is not part of a list. The page does not wait for it: the form is there at once, says that the value is being added up, and takes the figure when it comes.
- No plan asked for an index, so the slice adds none.

**The searches of the three lists, measured on 24-12-2026** in a cloud VM of the same size, over 100 runs of each read with the lock held, on data made again to the same measure in one company: 10,000 customers, 30,000 orders over a year with 27,600 budgets and 90,000 cost entries, 60,000 matched Tally records and 5,000 waiting, and 40,000 claims of 2,000 people. Each figure is the worst p95 of `app_user` and `app_reader`, for Accounts and the Executive, over a common name (one customer in twenty), a part of a number, and a text that nothing holds.

| Read | Worst p95 ms | 300 ms at p95 |
|---|---|---|
| Every job by customer or order number, a month of 2,500 jobs | 61.4 | met |
| The same, a year of 30,000 jobs | 99.3 | met |
| Jobs over budget by the same, a month | 78.8 | met |
| The same, a year | 150.2 | met |
| Claims by the person's name, any tab or state | 70.2 | met |
| The same for a Sales Lead of ten people | 32.0 | met |
| The tabs' counts of the claims found | 59.3 | met |
| The same for a Sales Lead of ten people | 27.9 | met |
| Records to match by number or party, 5,000 waiting | 75.3 | met |
| Records matched by number or party, 60,000 | 154.2 | met |
| When each book of Tally was last read, the one furthest behind | 6.6 | met |

- No plan asked for an index: the jobs are narrowed to the period by `sales_orders`' own index first, the names of people come once per person, and the search over the matched records is one pass over the company's records.

## Still to measure
- The same reads on preview, with the hosted pooler and Mumbai's latency, on the owner's go-ahead.
- The ingest from the office computer to production, in the final phase, once the connector runs there (TC4's outage run).
