# Spike: Account 360, the timeline and the customers list

**PRD CRM-07** ("loads in < 300 ms p95 for accounts with 1,000 activities") and BLUEPRINT §6.4. Status (04-10-2026): **met on the run of 04-10-2026 for every caller**, through the `app_reader` pool, on a shared machine; the final measure is taken by the lead engineer on a quiet machine at integration, and on the hosted stack. Owner: the lead engineer. Slice C2 (#89).

Run it with `pnpm spike:account360` (`packages/domain/tests/spike/account360.ts`; options `-- --activities 1000 --customers 5000 --runs 100 --warmup 10 --keep`). It needs the local Docker Postgres and is not part of CI. [results/account360.json](results/account360.json) holds the run of 04-10-2026, with its full plans.

## What it does
- **Seed:** as `app_user`, through the import commit's set-based lead path, 5,000 made-up customers of company 1, each with one lead owned by one made-up tele-caller of one team, and one more customer with five leads.
- **Timeline rows:** as the migrator, five timeline rows for each background customer and 1,001 for the one customer, half on its leads and half on the customer, spread over the last six months; rows older than the current month land in the default partition, the rest in the current month's.
- **Callers:** the team lead of that team, the General Manager of the company and the tele-caller who owns the leads.
- **Timing:** through `executeQuery`, 10 untimed and 100 timed runs per case; the time is the `durationMs` of the `query.completed` line.
- **Clean-up:** the spike removes its customers and leads at the end unless `--keep` is given; their timeline rows stay, since the timeline is append-only. A local database left with them slows other suites' imports past their time limit.

## Runs
Three runs are recorded; dates are in IST.
- **04-10-2026** (the one in `results/account360.json`): through the `app_reader` pool as the app reads (`DATABASE_URL_READER` set), over 5,001 made-up customers and 31,585 timeline rows, on a machine (4 cores, 8 GB) shared with two other building agents, the CPU at 93 % when sampled after the run. Every case was under 300 ms at the 95th percentile for all three callers.
- **30-09-2026:** shared the machine with two other builds, the CPU at 100 % throughout, so its 95th percentiles are the machine's queueing as much as the queries. It kept what it seeded and read 20,000 made-up customers and 157,000 timeline rows.
- **The quiet run** (its date is not recorded): before the customers search had its candidate lookup, so its search numbers are not comparable and are left out.

The runs of 30-09-2026 and the quiet run are recorded here only; their raw results were not kept, so their numbers cannot be checked again.

### Run of 04-10-2026, through `app_reader`, machine shared
| Caller | Account 360 p50 / p95 ms | Timeline page 2 p50 / p95 ms | One lead's timeline p50 / p95 ms | Customers list p50 / p95 ms | Search by name p50 / p95 ms | Search by phone p50 / p95 ms |
|---|---|---|---|---|---|---|
| Team lead | 98.6 / 170.9 | 17.8 / 34.7 | 10.4 / 18.2 | 62.9 / 107.7 | 98.8 / 154.5 | 80.6 / 166.3 |
| General Manager, 1 company | 108.6 / 170.4 | 15.2 / 26.5 | 17.1 / 29.1 | 58.4 / 85.2 | 124.9 / 180.9 | 110.4 / 182.3 |
| Tele-caller, own leads | 97.8 / 141.5 | 15.4 / 22.9 | 12.2 / 21.8 | 66.3 / 93.9 | 122.0 / 244.6 | 113.4 / 150.2 |

### Run of 30-09-2026, CPU at 100 %
| Caller | Account 360 p50 / p95 ms | Timeline page 2 p50 / p95 ms | One lead's timeline p50 / p95 ms | Customers list p50 / p95 ms | Search by name p50 / p95 ms | Search by phone p50 / p95 ms |
|---|---|---|---|---|---|---|
| Team lead | 141.9 / **783.7** | 105.3 / 218.4 | 13.3 / 25.3 | 95.6 / **468.6** | **356.6** / **670.7** | 167.0 / 279.4 |
| General Manager, 1 company | 136.2 / **410.6** | 28.2 / 72.1 | 16.7 / 47.8 | 111.7 / **530.4** | 109.6 / **472.2** | 102.6 / 162.1 |
| Tele-caller, own leads | 148.1 / **420.0** | 16.9 / 44.8 | 8.8 / 12.3 | 110.8 / **305.1** | 125.5 / 241.3 | 55.9 / 111.2 |

Bold marks a time over the 300 ms target.

### The quiet run
At the 50th / 95th percentile: Account 360 at 70.2 / 124.7 ms (team lead), 52.1 / 67.1 ms (General Manager) and 92.3 / 252.0 ms (tele-caller); the second timeline page at 12.8 / 177.2, 9.2 / 12.5 and 17.0 / 55.5 ms. Account 360 and the timeline were under 300 ms at the 95th percentile.

## Why the pages are fast
**Account 360** is about a dozen short reads in one transaction (the customer, contacts, phones, sites, leads, tasks, consents, tags and the first timeline page). Each costs 1 to 6 ms to plan through the customer policies and well under 1 ms to run, so the page's time is mostly planning and round trips, which grow with the machine's load, not with the customer's 1,000 rows.

**The timeline page** reads 26 rows off `activities_account_created_idx` in each monthly partition and merges them: for the team lead, 1.8 ms planning and 0.35 ms execution on the quiet run, 8.2 ms and 1.0 ms on the shared machine of 04-10-2026. The plan is in [results/account360-timeline-plan.txt](results/account360-timeline-plan.txt).
- Without that, the planner turns the read policy's `exists` on the lead into a hashed subplan, which reads every lead the caller may read once for each partition before the first row (5,005 leads for the tele-caller: 11 ms, growing with a company's leads and the months kept).
- Each `exists` of the policy also tests the row's own `opportunity_id`, a condition on the outer row that is not an equality, so the planner keeps the per-row index probe: 0.25 ms of execution for the same caller instead of 11 ms.

**The customers search** takes its candidates from `app.customer_search_ids()`, which uses the trigram indexes on customer, contact and village names and the index on the phone written backwards, keeps to the customers the caller may read, and returns at most 201 ids (the list shows 200 and says when there were more). The list then tests each candidate under the policies with correlated conditions.
- Without it, a search tests every contact and site of the caller's scope row by row through the customer policies (a General Manager: a sequential scan of 15,000 contacts at 99 ms, and 230 ms in all at 10,000 customers).
- The General Manager's plan with it: 26 ms planning and 141 ms execution on the loaded machine of 30-09-2026, 127 ms of it inside the lookup; 16.5 ms planning and 24.6 ms execution on 04-10-2026. The plan of 30-09-2026 is in [results/account360-customers-search-plan.txt](results/account360-customers-search-plan.txt).
- Inside the lookup, run as its owner at a quiet moment, the name branch is a bitmap scan of `accounts_name_trgm_idx` and `contacts_name_trgm_idx` (444 matches each) and 45 ms in all, most of it a hash join over `account_contacts`.
- `Spike customer 42` matches 555 of the made-up customers, so it is a broad search; the list shows the first 50 by name of the first 200 found.
- The search looks for a name from three characters and a phone from four digits, and the list says when a search found more than the 200 customers it lists.

**The customers list of a team lead with several companies chosen** is read once per company, side by side, and one small statement puts the names in the database's order (`listCustomersAcross()`); everyone else's stays one read ([fu-customers-across](../runs/phase7/fu-customers-across.md)). Measured on 23-12-2026 through `app_reader` on a cloud VM of 4 processors, with 5,000 made-up customers in each of four companies, 500 of them shared, a quarter of each company the team's; page of 50, 40 runs, 20 for the search:

| Caller | Customers list p50 / p95 ms | Search by name p50 / p95 ms | Inbox count p50 / p95 ms |
|---|---|---|---|
| General Manager, four companies, one read | 24 / 27 | 50 / 59 | 4 / 5 |
| Team lead, one company | 24 / 28 | 32 / 34 | 3 / 4 |
| Team lead, four companies | 41 / 50 | 43 / 50 | 5 / 8 |

One company's page reads 52 customers off `accounts_name_id_idx` in name order: 1.8 ms planning and 7.2 ms execution. A page of four companies holds up to nine of the reader pool's ten connections at once: four for its own list, four for the inbox count in the page's frame when its 10-second cache is empty, and one for the notice count. Each running instance of the web app has a pool of its own, so many such people at once ask the hosted pooler for about twice what a General Manager's pages do; its size is set with that when the deployment is set up, and if it is tight one statement can count the inbox of all the companies in turn.

## The page by view
The customer's page read a view at a time, its history filtered, and one pair that may be one (`docs/runs/phase7/vs-customers.md`, R11 to R13), on 24-12-2026 with the rows and the machine of [lists.md](lists.md#the-leads-and-customers-lists-by-view). The history is that of a customer with 2,003 rows. Middle and longest of 20 runs, ms.

| Read | Executive, 4 companies | General Manager, 1 company | Team lead, 1 company | Team lead, 2 companies | Tele-caller |
|---|---|---|---|---|---|
| Header (`loadCustomerHeader`) | 21 / 25 | 20 / 22 | 20 / 22 | 20 / 21 | 19 / 21 |
| Open now (`loadCustomerOpen`) | 54 / 60 | 57 / 63 | 54 / 63 | 54 / 64 | 55 / 67 |
| Quotes and orders (`loadCustomerSales`) | 13 / 15 | 14 / 16 | 12 / 15 | 13 / 18 | 14 / 15 |
| People and places (`loadCustomerPeople`) | 56 / 63 | 59 / 65 | 59 / 63 | 55 / 64 | 56 / 61 |
| History, the newest 25 | 5 / 8 | 6 / 11 | 5 / 7 | 6 / 9 | 5 / 6 |
| History, notes only | 5 / 9 | 5 / 7 | 5 / 7 | 7 / 13 | 4 / 6 |
| History, words that are found | 7 / 8 | 5 / 6 | 5 / 6 | 7 / 8 | 5 / 5 |
| History, words that no row has (every row read) | 12 / 14 | 11 / 11 | 13 / 14 | 13 / 17 | 11 / 12 |
| One pair with its place and the next (`loadDuplicatePairAcross`) | 103 / 112 | 73 / 77 | 61 / 80 | 87 / 106 | not theirs |

- A kind and typed words filter the customer's own rows on `activities_account_created_idx` (`activities_opportunity_created_idx` for one lead), so they never search the table.
- A pair's place reads every open pair the reader sees, 2,533 for the Executive; 60 ms of its time is the policy of the pairs, which asks for both sides of each.

## Still to measure
The customers list and its search are measured again by the lead engineer on a quiet machine at integration, on the hosted stack, and on the client's imported customers.
