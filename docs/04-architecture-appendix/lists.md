# Spike: list and search latency at 50,000 leads

> **Summary.** Target: 300 ms at the 95th percentile (BLUEPRINT §6.4), measured locally, in process, without the hosted stack.
> - **Leads (29-09-2026, 50,000 leads):** the leads list, its later pages, the board and the Activity log meet the target for every caller. ⌘K search meets it apart from short bursts on a busy machine; a three-letter prefix of a very common surname does not (about 0.6 s for an Executive).
> - **⌘K search at volume (30-11-2026, 70,141 leads):** the search and the callers' lead search answer under 200 ms at the 95th percentile, one after another and while a lead list imports, after the lookup's rework in the migrations `lead_search_indexes` and `lead_search_scored` ([Search at volume](#search-at-volume)).
> - **Customers and Account 360 (slice C2, 04-10-2026, through `app_reader`):** under the target for every caller, on a shared machine; recorded in [account360.md](account360.md).
> - **The lists by view, their counts and the board (24-12-2026, 50,000 customers and leads):** under the target for every caller, the counts of the customers' views nearest to it, at 252 ms for an Executive ([The leads and customers lists by view](#the-leads-and-customers-lists-by-view)).
> - **Still to measure:** the hosted stack (Amplify in Mumbai to Supabase Mumbai), concurrent callers, a quiet machine at integration, and ⌘K and the customers search on the client's imported data ([STATUS, Open follow-ups](../10-status.md#open-follow-ups)).

**BLUEPRINT §6.4** ("p95 interaction < 300 ms"). Result: **the lists, later pages, the board and the Activity log meet the target for every caller measured; ⌘K search meets it for the texts the spike types apart from short bursts of slow calls, and short common prefixes do not.** Owner: the lead engineer; the hosted stack (Vercel `bom1`, Supabase Mumbai) is measured in Phase 1.
- With 50,000 leads across the four companies, every case in the table stays under 300 ms at the 95th percentile in at least one of two runs made one after the other, and 20 of the 23 cases in both.
- Three cases go over once: the tele-caller's ⌘K by name (506 ms) and by village (366 ms) in the run in the table, and the Executive's ⌘K by the last four digits of a phone (301 ms) in the run before it. The same search by name, leads only, takes 92 ms at the 95th percentile for the tele-caller in the same run, so those misses are bursts on a busy machine rather than the cost of the query.
- The Executive's board is the slowest steady read, at 293 ms.
- A short text that begins the names of a large share of the customers is slower: an Executive typing `Kan` waits 607 ms at the median and 631 ms at the 95th percentile ([Short prefixes](#short-prefixes)).

Run it with `pnpm spike:lists` (options: `-- --leads 50000 --runs 50 --warmup 5 --keep`). It needs the local Docker Postgres and refuses any other database. [results/lists.json](results/lists.json) holds the run in the table below. It is not part of CI.

## What it does
| Step | How |
|---|---|
| Leads | 50,000 made-up leads, 12,500 a company, built from invented syllables (4,004 names, 500 villages) with made-up mobile numbers starting with 7; 70 % Farmer Pumps, 30 % Residential Rooftop |
| Seeding | Through `commitLeadBatch`, the set-based path of the import commit (`docs/04-architecture-appendix/import-scale.md`), as `app_user` under RLS, 500 rows a transaction. Ten made-up tele-callers a company own 1,250 leads each. The leads are then spread over the four open stages of their pipeline and over the last year of `updated_at`, and the tables analysed, as a year of work and autovacuum would leave them |
| Callers | An Executive of all four companies; a General Manager of Shakti Supreme; one of Shakti Supreme's tele-callers, who reads only their own 1,250 leads |
| Reads | Through `executeQuery`, as the web actions call them, each in a read-only transaction: the leads list's first page and its 11th page (after 500 leads, from the keyset cursor), the Farmer Pumps board, the ⌘K palette's read (leads, and team members for a caller who manages users, as `actions/search.ts` makes it) by a name, a village and the last four digits of a phone, the leads half of that read alone by the name, and the Activity log's first page over the last 30 days |
| Timing | 5 untimed runs of each case, then 50 timed ones, one after another. The time is the `durationMs` of the `query.completed` line `executeQuery` writes: the transaction, the request context settings and the query, in process |
| Clean-up | Every seeded lead, customer, contact, phone, site, company link and idempotency key is deleted at the end (50,000 of each). The spike's made-up callers stay in `principals`, as the test suites' do. The events and the audit summary of the seed are kept in memory and never written |

## How ⌘K search finds its leads
⌘K search takes its candidates from `app.lead_search_ids()` (migration 0052), a security-definer lookup that uses the trigram indexes on `accounts.name`, `contacts.name` and `customer_sites.village` and the index on `contact_phones.e164_reversed` (0051), keeps to the leads and customers the caller may read by the same rules as the policies, and returns the ids of at most 200 leads in the search's own order.

The search then reads those leads under the policies in the lookup's order (`search-leads.ts`), without testing the match again, whose subqueries cost more to plan than the lookup takes to run; `tests/queries/search-equivalence.test.ts` holds the two together to a plain query over the policies with every condition of the search, which must answer the same leads in the same order.

A spelling match on a common surname resembles thousands of names, so the lookup first asks the indexes for names and villages that start with the text or resemble it at 0.9, 0.7 and 0.55, and scores every match only when none of those narrow passes finds enough leads. A narrow pass finds the names and villages that start with the text through btree indexes on their lower case (`lead_search_indexes`). Each pass scores only the texts that matched, each distinct text once, and scores a lead on all its texts only when a text that did not match could still lift it (`lead_search_scored`).

## Numbers
Windows 11 laptop, 4 × Intel Core i3-1115G4, 8 GB, Node 24.19, Docker Postgres 17 on `127.0.0.1:54348`, one connection, in process. The search terms are the made-up customer `Kevok Kantarvi`, the village `Gondovan` and the digits `7919`. The database held 50,197 open leads (the spike's 50,000 and the test suites' own) and 710 audit rows from the last 30 days during the reads; the round trip (the median of fifty `select 1` in one transaction) was 1.48 ms, and 0.59 ms in the run before.

No other workstream's tests ran on the laptop during the runs. The processor was still busy: sampled every 10 seconds during the reads of the run in the table, its load was between 27 and 100 %, well above the one core a single connection uses, from the spike's own process, Docker and the database's background work. What made the slow bursts was not identified.

The table is the second of two runs made one after the other on the same code and the same seed (02:52 IST on 29-09-2026, the run in `results/lists.json`); the last column is the 95th percentile of the first, whose raw results were not kept, so that column cannot be checked again.

| Caller | Case | p50 ms | p95 ms | max ms | Rows | Run before, p95 ms |
|---|---|---|---|---|---|---|
| Executive, 4 companies | Leads list, first page | 19.1 | 35.4 | 44.9 | 50 | 46.0 |
| | Leads list, page 11 | 18.8 | 26.3 | 31.9 | 50 | 26.5 |
| | Board, Farmer Pumps | 95.6 | 293.4 | 307.3 | 400 | 222.7 |
| | ⌘K, name | 50.7 | 98.2 | 217.3 | 8 | 93.7 |
| | ⌘K, name, leads only | 66.0 | 208.8 | 343.7 | 8 | 48.4 |
| | ⌘K, village | 88.8 | 211.4 | 254.6 | 8 | 197.3 |
| | ⌘K, phone last 4 | 35.3 | 54.5 | 70.0 | 5 | **300.7** |
| | Activity log, first page | 7.0 | 11.9 | 12.8 | 50 | 10.6 |
| General Manager, 1 company | Leads list, first page | 17.9 | 26.5 | 30.0 | 50 | 33.8 |
| | Leads list, page 11 | 22.5 | 45.8 | 115.9 | 50 | 51.8 |
| | Board, Farmer Pumps | 41.9 | 52.2 | 56.0 | 400 | 79.1 |
| | ⌘K, name | 44.5 | 56.0 | 67.2 | 8 | 41.9 |
| | ⌘K, name, leads only | 44.3 | 48.3 | 50.9 | 8 | 37.0 |
| | ⌘K, village | 53.4 | 65.2 | 73.2 | 8 | 52.1 |
| | ⌘K, phone last 4 | 32.0 | 38.5 | 47.1 | 2 | 38.4 |
| | Activity log, first page | 6.6 | 9.9 | 13.3 | 50 | 7.5 |
| Tele-caller, own leads | Leads list, first page | 17.7 | 23.2 | 26.5 | 50 | 18.3 |
| | Leads list, page 11 | 17.7 | 19.5 | 21.6 | 50 | 27.2 |
| | Board, Farmer Pumps | 47.5 | 108.1 | 114.1 | 400 | 38.1 |
| | ⌘K, name | 109.2 | **506.3** | 553.9 | 8 | 69.6 |
| | ⌘K, name, leads only | 78.4 | 91.7 | 93.3 | 8 | 66.4 |
| | ⌘K, village | 45.9 | **365.6** | 482.1 | 8 | 44.2 |
| | ⌘K, phone last 4 | 31.8 | 34.9 | 56.1 | 1 | 37.8 |
| | Activity log | not allowed to the role | | | | |

Bold marks a time over the 300 ms target. The Executive's ⌘K by name includes the team-member search an administrator also gets; for the tele-caller, who manages no one, the palette's read by name and the leads half alone are the same query.

## Leads sorted by score
The Score column of the leads grid sorts on the server, highest first (`pnpm spike:lists -- --score-only`, [results/lists-score.json](results/lists-score.json)). The seed spreads the 50,000 leads' scores from 0 to 100. Two runs on 30-09-2026 on the laptop above: the first with only `opportunities_entity_score_idx` `(entity_id, score, id)`, the second with `opportunities_score_keyset_idx` `(score, id)` added, the way `opportunities_keyset_idx` serves the last change for a request of every company. The round trip was 0.83 ms in the first run and 4.58 ms in the second, so the second ran on a busier machine and its medians are the fairer comparison; the JSON file holds the second run.

| Caller | Case | Without `(score, id)`: p50 / p95 / max ms | With it: p50 / p95 / max ms |
|---|---|---|---|
| Executive, 4 companies | By score, first page | 92.3 / 202.0 / 319.0 | 25.1 / 112.5 / 207.3 |
| | By score, page 11 | 144.5 / 208.6 / 272.3 | 33.4 / 139.0 / 150.0 |
| Tele-caller, own leads | By score, first page | 42.7 / 63.2 / 78.0 | 35.0 / 94.5 / 127.6 |
| | By score, page 11 | 36.3 / 62.3 / 75.9 | 29.9 / 104.4 / 113.0 |

Without the index a request for every company sorted every visible lead for each page, and one call took 319 ms; with it the Executive's medians fall to about a quarter and every call stays under 300 ms. The tele-caller's reads start from their own leads through `opportunities_entity_owner_idx` either way.

## What meets and what misses 300 ms
- **Meets in both runs:** the leads list, first page and page 11, for every caller; the board for every caller; the Activity log for the Executive and the General Manager; every ⌘K case of the General Manager; the Executive's ⌘K by name, by name for leads only, and by village.
- **Close to the target:** the Executive's board, 293 ms at the 95th percentile and 307 ms at most in the run in the table (223 ms in the run before). It reads 400 cards over four companies.
- **Over the target once, in one run of two:** the tele-caller's ⌘K by name (506 ms) and by village (366 ms), and the Executive's ⌘K by phone (301 ms in the run before). Their medians stay between 35 and 110 ms, and the same query in the same run (the tele-caller's leads-only search by name) stays at 92 ms, so these are bursts of slow calls on a busy machine; a quiet machine and the hosted stack should settle them.
- **Over the target by the kind of text:** short prefixes of common names, below.

## Short prefixes
Timed with a copy of the spike script that seeds the same 50,000 leads and times only these two texts, after the two runs above. The copy and its results are not kept in the repository, so these numbers cannot be checked again; `pnpm spike:lists` does not time them. The copy timed the leads half of the palette alone, with the same timing, 5 untimed and 20 timed runs per caller and text:

| Caller | `Ra` p50 ms | `Ra` p95 ms | `Kan` p50 ms | `Kan` p95 ms |
|---|---|---|---|---|
| Executive, 4 companies | 209.1 | 225.4 | **606.6** | **630.6** |
| General Manager, 1 company | 181.5 | 203.4 | 166.4 | **575.4** |
| Tele-caller, own leads | 51.2 | 69.3 | 115.5 | 157.4 |

`Ra` begins the first name of one in thirteen of these made-up customers, and `Kan` begins `Kantarvi`, the surname of one in seven. A short text that matches a large share of what the caller may read leaves the narrow passes too few leads, so the lookup scores every match it finds, and that is the slowest search: an Executive over four companies waits about 0.6 seconds for `Kan`. Real surnames are spread far wider than the seven the spike invents, so ⌘K search is measured again on the client's imported leads in Phase 1 ([STATUS, Open follow-ups](../10-status.md#open-follow-ups)).

## Search at volume
The load test's first run on 30-11-2026 ([load-test.md §6](load-test.md#6-a-run-on-this-machine)) timed ⌘K search at 1,006 ms and the callers' lead search at 874 ms at the 95th percentile, on about 57,000 leads with 8 searchers and 8 callers on 4 processors shared with the server and k6; the server's own times were 426 ms before an import, 1,080 ms while a 50,000-row list committed and 490 ms after it. Measured again on a cloud development VM of the same size (4 processors, 15 GB, Docker Postgres 17), with the load seed's data (`prepare --callers 8 --converters 2 --sized-leads 3`, `volume --leads 50000 --import-rows 0`, then lists of 10,000 rows), three causes:

- **Planning under the policies.** The search re-tested the lookup's match with the contacts' and phones' subqueries, each expanded with its policies: about 35 ms of planning on every search (EXPLAIN: 31 to 42 ms of planning against 10 to 20 ms of execution for four digits). It now reads the lookup's leads in the lookup's order and plans in 7 to 9 ms.
- **Scoring every match again.** A surname held by one customer in seven matched about 10,000 leads; the lookup read each of them again with its customer, site and contacts to score it (about 100 ms for an Executive), and looked for names that start with the text through the trigram index, which hands back every name holding its trigrams for a second check. It now scores the matched texts where it finds them and uses btree indexes for the start of a name.
- **The trigram indexes' pending list.** An import's rows went into the GIN indexes' pending list (`fastupdate`), which every search reads in full until it is merged: the searches' 95th percentile doubled while a list committed. The three indexes now keep no list; the commit's batches took no longer (median 727 ms before, 779 ms after), and an enquiry's insert took 35.6 ms at the median before and 36.2 ms after.

The server-side times, through `executeQuery` as the actions call them (without the session check), for the 50 texts of the k6 scenario (a quarter each of full names, surnames, villages and four digits), five untimed first, at 70,141 leads; p50 / p95 / max in ms:

| Caller | Read | Before | After |
|---|---|---|---|
| Executive, 4 companies | ⌘K (`searchPalette`) | 147.3 / 276.7 / 305.3 | 63.4 / 163.7 / 175.8 |
| | Lead search (`searchCallLeads`) | 135.3 / 277.0 / 295.4 | 50.6 / 160.1 / 173.7 |
| Tele-caller, 8,750 own leads | ⌘K | 109.5 / 203.2 / 234.4 | 68.3 / 123.3 / 137.0 |
| | Lead search | 109.3 / 182.6 / 191.1 | 59.9 / 119.0 / 119.5 |
| 8 tele-callers at once, no pause, 400 searches | ⌘K | 247.2 / 515.3 / 663.9 | 138.9 / 312.1 / 421.9 |
| | Lead search | 213.9 / 428.2 / 537.3 | 112.9 / 268.2 / 420.1 |

While a 10,000-row list committed (20 batches), the same reads one after another; 95th percentile in ms, before at 50,000 to 60,000 leads and after at 70,000 to 80,000:

| Caller | Read | Before | After |
|---|---|---|---|
| Executive | ⌘K | 443.5 | 198.9 |
| | Lead search | 426.1 | 179.9 |
| Tele-caller | ⌘K | 476.7 | 155.6 |
| | Lead search | 424.6 | 131.9 |

What still bounds it: the lookup checks every name and village that holds the text's trigrams, so the surnames of one customer in seven are the slowest reads (an Executive's ⌘K by surname, 150 ms at the median); a tele-caller whose own leads hold none of the matches goes through every pass (a village of the imported lists, 102 ms at the median); and with eight searches at once on four processors the 95th percentile of ⌘K is 312 ms. The quote and order searches of ⌘K add about 12 ms, nearly all of it planning.

## Records at volume
The record search (`searchRecords()`) finds customers, quotes, orders, projects, dispatches, purchase orders, vendors and serials in one statement, and team members beside it for a user administrator. Measured on 23-12-2026 on a cloud development VM (4 processors, 16 GB, Docker Postgres 17) with `pnpm --filter @shakti/domain exec tsx tests/spike/records-explain.ts`: 70,000 made-up customers of the same invented syllables over the four companies (one in fifty a dealer with no lead, one in twenty dealing with two companies), about 64,000 leads, 35,000 orders with a project each, 60,000 dispatches with a challan, 60,000 purchase orders and 2,000 vendors.

The server-side times through `executeQuery`, 8 hits a kind, 40 timed runs one after another; p50 / p95 / max in ms. "Before" is the lead search with the quote, order, serial and team-member searches beside it, on the same texts (names, villages and four digits):

| Caller | Before | Record search | "Ra" | A document number |
|---|---|---|---|---|
| Executive, 4 companies | 74.8 / 118.5 / 127.1 | 103.0 / 137.4 / 160.2 | 254.4 / 274.2 / 305.6 | 89.9 / 128.0 / 131.8 |
| Tele-caller, 1,750 own customers | 69.4 / 110.5 / 116.5 | 71.6 / 85.8 / 88.8 | 62.5 / 71.6 / 82.0 | 68.3 / 76.5 / 87.5 |
| Sales Team Lead, one company | 40.6 / 102.9 / 108.6 | 35.3 / 112.1 / 116.9 | 75.7 / 79.9 / 83.5 | 24.6 / 32.0 / 36.5 |
| Inventory Manager, one company | 10.1 / 13.1 / 15.1 | 57.2 / 137.9 / 144.6 | 96.8 / 103.8 / 123.6 | 43.9 / 57.7 / 58.5 |
| Field Engineer, own projects | 7.5 / 12.0 / 12.4 | 30.1 / 35.0 / 36.7 | 36.7 / 39.2 / 42.6 | 20.9 / 28.3 / 28.4 |

Every 95th percentile in this run is under 300 ms; in the later run below, an Executive's "Ra" reached 306 ms. The slowest is an Executive's two letters, which begin the first name of one customer in thirteen: too short for spelling, so every match is scored, and one call of 40 took 306 ms.

The box reads through `searchRecordsAcross()`: one read for a person whose reads need no team, and with All companies chosen one read per company for a person who reads by team, joined best first. Measured on the same VM and data in a later run of the same script:

| Caller | Names, villages, digits | "Ra" | A document number |
|---|---|---|---|
| Sales Team Lead of two companies, both read | 50.5 / 154.8 / 184.9 | 102.3 / 134.9 / 143.3 | 37.1 / 50.9 / 64.0 |
| Executive, one read | 86.1 / 136.7 / 150.1 | 274.1 / **306.4** / 355.7 | 85.8 / 111.6 / 122.6 |

An Executive's two letters stand at the target: the 95th percentile was 274 ms in the first run, and 298 ms and 306 ms in this one; names, villages and numbers are well under it.

Each kind's own query (`EXPLAIN (ANALYZE)`, execution time under the policies), and the indexes its definer reads:

| Kind | Execution, ms | Indexes |
|---|---|---|
| Customers | 6 to 109 for an Executive, 33 to 67 for a tele-caller | the trigram and lower-case indexes on `accounts.name`, `contacts.name` and `customer_sites.village`, `contact_phones(e164_reversed)`; an own-scope caller's customers by `account_entities_entity_owner_idx` and `opportunities_entity_owner_idx`, then by key |
| Projects | 7 to 38 for an Executive, 7 to 11 for a Field Engineer | `projects_project_no_trgm_idx`, the indexes on `accounts.name`, `projects_account_idx` |
| Dispatches | 5 to 10 | `dispatches_entity_no_unique`, `delivery_challans_challan_no_trgm_idx` |
| Purchase orders | 0.4 to 4 | `purchase_orders_po_no_trgm_idx` |
| Vendors | 10 | none: 2,000 rows are scanned |
| The whole statement, an Executive's full name | 67, and 24 to plan | |

## The leads and customers lists by view
The lists of the visual build (`docs/runs/phase7/vs-customers.md`, R8 to R10) on 24-12-2026, and the board and the customers' rows again on 25-12-2026, in process as `app_user` under the policies, on a cloud VM (4 processors, Postgres 17 beside it, another builder's work on the same machine). `pnpm --filter @shakti/domain exec tsx tests/spike/customers-area-explain.ts` fills 50,000 made-up customers in four companies with one lead each (40 % open, 10 % to follow up later, one open lead in 80 with nobody), 15,000 calls that are set of which a tenth are late, 70,000 calls made, 10,000 orders, 2,000 projects and 2,000 open pairs, and adds the plans with `--plans`. While it runs, Farmer Pumps has a limit of 30 minutes for the first call, so that part of Needs attention is measured. Each figure is the middle and the longest of 20 runs in ms, for the whole read with its rows, not the statement alone.

| Read | Executive, 4 companies | General Manager, 1 company | Team lead, 1 company | Team lead, 2 companies | Tele-caller |
|---|---|---|---|---|---|
| Leads, Needs attention (To call for a caller), 25 rows | 79 / 86 | 54 / 63 | 52 / 58 | 55 / 81 | 42 / 44 |
| Leads, Nobody has them | 38 / 43 | 38 / 50 | 36 / 40 | 38 / 44 | not offered |
| Leads, All open | 36 / 48 | 34 / 37 | 47 / 54 | 49 / 73 | 53 / 59 |
| Leads, Follow up later | 35 / 36 | 36 / 48 | 41 / 45 | 41 / 48 | 40 / 43 |
| Leads, Closed | 26 / 32 | 26 / 30 | 27 / 30 | 29 / 34 | 29 / 34 |
| Leads, the dearest view with a village searched | 64 / 68 | 57 / 61 | 54 / 60 | 56 / 62 | 25 / 26 |
| The counts of the leads' views | 50 / 75 | 26 / 29 | 20 / 23 | 22 / 26 | 8 / 12 |
| The board of Farmer Pumps, 400 cards | 126 / 138 | 115 / 124 | 116 / 139 | 136 / 160 | 5 / 6 (no card) |
| The counts of the board's kinds of work | 12 / 14 | 7 / 9 | 7 / 8 | 6 / 8 | 4 / 6 |
| Customers with open work, 50 rows | 83 / 95 | 76 / 81 | 79 / 96 | 87 / 96 | 92 / 101 |
| The same with a village searched | 107 / 112 | 93 / 98 | 92 / 94 | 92 / 102 | 27 / 34 |
| Customers, All | 73 / 83 | 58 / 66 | 71 / 79 | 86 / 96 | 71 / 78 |
| Customers, Dealers | 57 / 61 | 47 / 53 | 52 / 58 | 68 / 77 | 7 / 9 (none) |
| The counts of the customers' views | 71 / 85 | 44 / 49 | 61 / 68 | 91 / 96 | 39 / 46 |

- **Needs attention** starts from the open calls that are due (`tasks_open_calls_due_idx`), then the leads with nobody (`opportunities_entity_owner_idx`) and the first calls past their limit (`opportunities_open_created_idx` with `opportunities_pipeline_stage_idx`); its statement takes 39 ms for an Executive. The other views walk an index in their order and stop at the page, under 2 ms.
- **With open work** starts from the front of what is open (`workFrontSql()`): of each kind the 120 things that wait longest, each through an index in its own order (`opportunities_open_created_idx`, `opportunities_live_updated_idx`, `tasks_open_calls_due_idx`, `sales_orders_open_waiting_idx`), then what presses most with the customers those name. Where that gives no page (one customer with very many things, or many things since the same moment) it takes 960 of each kind, and then everything, which was 160 ms of statement for an Executive over 25,400 open leads. A search or a filter that 2,000 customers or fewer meet starts from those customers. `customers-with-work-front.test.ts` holds it to the plain read of everything, row for row and page for page, over data drawn at random.
- **The counts of the customers' views** stop at 1,000 and say "1,000+", as the closed leads do, so they no longer grow with the customers; the pairs are counted all.
- **More rows** (200,000 leads, one customer in five with a second company; the middle and the longest of 12 runs, in ms): with open work 92 / 98 for an Executive, 82 / 90 for a team lead, 107 / 116 for a tele-caller; the counts 199 / 221, 42 / 45 and 79 / 89; the board 143 / 168, 118 / 126 and 89 / 97.

## Project screens at volume
`/projects` orders its projects by what each waits for, so one statement reads the facts of every project in progress or on hold (`projectFactsQuery()`), and the rows, the tabs' counts and the lanes of By step come from it; only the page shown has its people and customers named. Measured on 24-12-2026 on a cloud development VM (4 processors) with `packages/domain/tests/spike/project-board-explain.ts`: 10,000 projects over four companies (8,000 in progress, 500 on hold), 4,000 of them rooftops, each with a customer and a village of its own, with 30,000 steps, 23,000 visits, 8,700 checks, 25,700 papers, 7,500 asks, 1,000 papers waiting and 8,000 dispatches; the third run of each, under the policies. Measured again on the same day after the reads had gained the load, the closed steps' visits and each later step's ask, every figure stood within 10 % or 10 ms of these.

| Read | Execution, ms | Whole read, ms |
|---|---|---|
| The facts, an Executive over four companies (8,600 projects) | 295 | 471 for Needs attention, 427 for Going on |
| The facts, a Project Manager of one company (3,400) | 114 | 188 |
| The facts, a Field Engineer's own (12) | 8 | 22 |
| The facts, found by a village | 26 | 62 |
| The facts of one project (its band) | 2 | 12 |
| `app.projects_missing_documents()` of 8,000 projects | 38 | |
| `app.projects_goods()` of 8,000 projects | 14 | |
| Finished, a page of 50, four companies | 0.7, its count 0.5 | 6 |
| Maintenance contracts, due or ended | | 18 |
| The people of the filter | 51 | |
| People on the project (one company) | 22 | |
| A project's papers | 0.2 for those filed | 12 |
| `app.project_search_ids()` by a village 10,000 resemble | 16 | |

The time grows with the projects going on, about 0.05 ms each for the whole read: by estimate 200 ms is passed at some 3,000 to 4,000 of them in the companies chosen. The search of ⌘K takes what it took before the village was added to it: 13 to 25 ms for an Executive's projects in the run of `records-explain.ts` after the change.

### Papers and approvals, and the visit schedule
Measured on 23-12-2026 on the same VM with `packages/domain/tests/spike/approvals-explain.ts`, which adds to those projects some 1,800 asks that went out, 120 crews on 40 visits each and 1,400 lines of time away; the third run, on `app_user` and `app_reader` alike within 5 ms unless said.

| Read | Execution, ms | Whole read, ms |
|---|---|---|
| The queue, for you to do, an Executive over four companies | 41 | 46 |
| The queue, waiting for others, the same | 49 | |
| The queue, a Project Manager of two companies | 26 and 28 | 32 |
| The queue, a Project Manager of one company | 15 and 21 | |
| The queue, a Field Engineer's own | 4 and 6 | 17 |
| The queue found by a village; checks alone (four companies) | 20; 14 | |
| A paper beside its form, with the one after it | 2 | 5 |
| Visits waiting, crews and time away of each company, four and two companies | 31 and 18 | 32 for four |
| Waiting for a visit, one company, the first 100 | 21 | 24 to 28 |
| One visit of a crew that clashes, with the time it could move to | 0.2 for the visit | 16 to 30 |
| The free times for a visit being moved, seven days | | 27 |
| The crews with their next visits | 1.2 | 7 |
| Time away | | 4 |
| The board of a day, one company | | 21 |
| The board of a week, one company | | 114 to 128 |
| The visits of a step, read before it is booked | | 4 to 5 |
| Whether the customer hears of a booking | | 1 |

The last four rows were measured on 25-12-2026 with the same script, on 10,064 projects and 28,174 visits.

No read goes through a whole table but the 1,506 people whose names a page of the queue shows (0.1 ms). The checks to sign off have no index by company yet: with 8,672 checks the queue of checks alone takes 14 ms.

## Not covered
- The hosted stack: the round trip from Amplify's compute in Mumbai to Supabase Mumbai, the connection pooler and a cold start.
- Concurrent callers: every read ran alone, one after another, on one connection.
- A large audit trail: the Activity log read 710 rows of the last 30 days; months of real activity will hold far more, and the page is measured again then.
- The server action around the query (session check, principal resolution), the network to the browser and rendering; the 300 ms target is for the whole interaction.

## What a seller is told, at volume
Whoever sold an order reads how its project stands and what can be claimed for it, one order or one customer at a time (`readSoldProjects()`, `readSoldWarranty()`). Measured on 25-12-2026 on a cloud development VM with `packages/domain/tests/spike/sold-orders-explain.ts`: 33,000 orders of one company, 30,000 on leads of 60 sellers and 3,000 a dealer's own, with 66,000 delivered lines, 30,000 projects of five steps, 30,000 visits and 11,000 claims; the third run of each whole read, as the person who sold it.

| Read | Projects, ms | Warranty, ms |
|---|---|---|
| One order, its seller | 6 | 6 |
| One customer, the team lead | 5 | 5 |
| A customer of 60 orders, their seller (20 projects shown) | 13 | 20 |
| A dealer of 3,000 own orders, the dealer's owner | 279 | 567 |
| An order that is not theirs | 4 | 6 |
| Whether a seller is named on a project, for the menu | 1 | |

The orders come by `sales_orders`' index on the customer or their key, the goods by `dispatches`' index on the order, the claims by `warranty_claims_sales_order_idx`. Whether the caller opens an order is asked order by order (about 0.09 ms), which is what a dealer's 3,000 orders cost.
