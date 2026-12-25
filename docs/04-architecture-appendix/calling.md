# Spike: the Cold Caller queue and the team view

**PRD TEL-01** and design §7.2 (the queue, the workspace's lead and the team lead's view, under 300 ms p95, `SLOW_CALL_MS`). Status (23-12-2026): **met on the runs of 06-10-2026 and 23-12-2026 for every caller and every case**, through the `app_reader` pool, on a cloud machine; the final measure is taken by the lead engineer at integration, and on the hosted stack. Owner: the lead engineer. Slice T1.

Run it with `pnpm spike:calling` (`packages/domain/tests/spike/calling.ts`; options `-- --callers 10 --leads 2000 --runs 100 --warmup 10 --keep`). It needs the local Docker Postgres and is not part of CI. [results/calling.json](results/calling.json) holds the run of 23-12-2026, with its full plans.

## What it does
- **Seed:** as `app_user`, through the import commit's set-based lead path, 2,000 made-up leads of company 1 for each of 10 made-up tele-callers of one team (20,000 leads; the company had 20,423 with the suites' own on the recorded run).
- **Call history:** as the migrator, on the first caller's leads, as a working queue has it: a third called once without an answer with the retry due tomorrow, a tenth with a callback due now, a twentieth nurtured with its day-7 call due and a twentieth moved to Qualified (866 calls and 966 tasks). Since 23-12-2026 one in thirty has a call set for later today, and one in fifty of the last caller's leads belongs to nobody. Scores are spread from 20 to 89.
- **Callers:** the tele-caller who owns the leads, the team lead of that team and the General Manager of the company; the team lead and the General Manager read the tele-caller's queue through `callerId`.
- **Cases:** the queue's first page of 50, its second page, the workspace's lead (`loadCallLead`) and the team view (`listTeamQueues`, not for the tele-caller); since 23-12-2026 also the calls of later today, the lead's own page (`loadLeadPage`) and the team view with the leads nobody has (`loadCallingTeam`).
- **Timing:** through `executeQuery`, 10 untimed and 100 timed runs per case; the time is the `durationMs` of the `query.completed` line.
- **Plans:** `EXPLAIN (ANALYZE, BUFFERS)` under RLS of the queue page's own statement (`callQueuePageSql`) for the tele-caller and for the team lead, and of the team view's counts (`teamQueueCountsSql`) for the team lead over the team's 10 callers.
- **Clean-up:** the spike removes its leads, customers, calls and tasks at the end unless `--keep` is given; their timeline rows stay, since the timeline is append-only. The made-up callers stay, so the General Manager's team view lists the callers of earlier runs too (98 rows on the recorded run).

## Runs
The first three runs were made on 06-10-2026 (IST) in a Claude Code cloud session (4 cores, 16 GB, nothing else running, load average about 1), through the `app_reader` pool as the app reads (`DATABASE_URL_READER` set).
- **00:09 IST, before the change below:** the queue and the lead met the target; the team view did not.
- **00:14 IST, after it:** every case under 300 ms at the 95th percentile.
- **12:01 IST, after the review's fixes** (its numbers are recorded here only): every case under 300 ms at the 95th percentile.

The raw results of the first two runs were not kept; their numbers are recorded here only.

### Run of 23-12-2026 (the leads area's reads, slice vs-leads)
A cloud session (4 cores, 16 GB), on the slice with `main`'s line taken in; company 1 had 20,191 leads. The queue's counts of now and later today come from the page's own scan, and the team view now also says since when each caller is behind, in the same statement: its counts took 103.1 ms under `EXPLAIN (ANALYZE, BUFFERS)`, the queue page 18.6 ms for the tele-caller and 17.6 ms for the team lead. The leads nobody has are read off `opportunities_entity_owner_idx` in 0.1 ms.

| Caller | Queue p50 / p95 ms | Page 2 p50 / p95 ms | Later today p50 / p95 ms | Lead p50 / p95 ms | Lead's page p50 / p95 ms | `listTeamQueues` p50 / p95 ms | `loadCallingTeam` p50 / p95 ms |
|---|---|---|---|---|---|---|---|
| Tele-caller, own queue | 39.3 / 41.8 | 40.4 / 43.9 | 38.8 / 41.9 | 33.2 / 37.2 | 50.8 / 55.4 | | |
| Team lead, the caller's queue | 35.2 / 37.0 | 34.3 / 36.1 | 32.9 / 34.6 | 28.8 / 33.6 | 47.5 / 52.4 | 83.2 / 96.4 (11 callers) | 85.3 / 88.8 |
| General Manager, 1 company | 36.0 / 40.1 | 36.3 / 41.7 | 34.5 / 36.8 | 30.6 / 34.4 | 55.0 / 62.0 | 85.0 / 89.3 (45 callers) | 86.0 / 90.5 |

**The other reads of the leads area, the same day.** Converting (`pnpm --filter @shakti/domain spike:converting`: 20,000 leads at Qualified of 21 converters in one company, 150 of them the reader's; 40 timed runs, 45 with the warm-up, in process):

| Read | Lead Converter p50 / p95 ms | Team lead p50 / p95 ms | Executive p50 / p95 ms |
|---|---|---|---|
| The board with the step Ready for a quote (`loadConvertingBoard`) | 62 / 77 | | |
| The team, each converter's counts (`loadConvertingTeam`) | | 144 / 153 | 169 / 183 |
| A lead's page (`loadLeadPage`) | 57 / 63 | 48 / 56 | 48 / 53 |
| People to give a lead to (`listLeadPeople`) | | 11 / 12 | 11 / 12 |

The team is four statements that count by owner: late calls (9 to 37 ms), held orders (7 ms), quotes that run out within a week (28 to 31 ms, off `quotes_open_valid_until_idx`) and sizes (116 to 117 ms, the newest size of every lead at Qualified off `sizings_opportunity_kind_latest_idx`, the one that grows with the leads). Earlier runs of the same day, with other agents at work on the machine, took up to 212 ms for the team lead and 294 ms for the Executive at the 95th percentile.

The chats (`packages/domain/tests/spike/whatsapp-explain.ts`: 20,000 chats of one company, a third of them waiting, 200,000 messages), execution time in ms under `EXPLAIN (ANALYZE, BUFFERS)`:

| Statement (`chatsSql`, a page of 25; `waitingCountSql`) | General Manager | Team lead of all 20,000 | Caller of 400 chats | Caller of two |
|---|---|---|---|---|
| Waiting for us | 29 | 524 | 51 | 32 |
| Answered today | 4 | 8 | 10 | 5 |
| All chats | 3 | 8 | 11 | 87 |
| How many wait | 16 | 505 | 45 | 32 |

- Answered today and All chats read `whatsapp_threads_entity_latest_idx` backwards and stop at the page's last row (26 rows read for the General Manager). The start of the day in India is a bound of the index, so a caller whose chats do not fill a page of Answered today reads the day's chats alone, 5 ms where the whole company's index took 62; All chats has no such bound, and a caller of two reads the whole index, 87 ms for these 20,000. The index and the query write "when the customer last wrote, or when the chat began" as `case`: Postgres does not count `coalesce()` as safe under row-level security, and asked its bound of each row. The customer's last message is one probe of each month's index for each of those rows.
- A team lead pays about 0.08 ms for each waiting chat of the team, since `app.whatsapp_send_scope_ok()` is asked for each: 200 waiting chats take about 16 ms, and the 6,600 of this fill, all in one team, are not a team's day. A reader of the whole company is asked once.

### Run of 06-10-2026, 12:01 IST (after the review's fixes)
The queue's next call reads a nurture task only for a lead in nurture, and the page returns the last call's attempt and outcome for `unansweredAttempts()`. Same VM, on a database the suites and the journeys had used (company 1 has 20,423 leads). The plans keep their shape: the queue page took 37.0 ms for the tele-caller and 28.9 ms for the team lead; the team view's counts took 188.2 ms with 88,914 buffers.

| Caller | Queue p50 / p95 ms | Queue page 2 p50 / p95 ms | Lead p50 / p95 ms | Team view p50 / p95 ms |
|---|---|---|---|---|
| Tele-caller, own queue | 54.9 / 67.0 | 56.2 / 69.1 | 41.6 / 55.6 | |
| Team lead, the caller's queue | 53.6 / 72.1 | 55.3 / 66.4 | 40.6 / 54.9 | 134.9 / 177.9 (11 callers) |
| General Manager, 1 company | 55.4 / 72.1 | 60.2 / 82.1 | 43.5 / 57.5 | 137.7 / 186.5 (98 callers) |

### Run of 06-10-2026, 00:14 IST (after the change)
| Caller | Queue p50 / p95 ms | Queue page 2 p50 / p95 ms | Lead p50 / p95 ms | Team view p50 / p95 ms |
|---|---|---|---|---|
| Tele-caller, own queue | 48.7 / 56.5 | 51.8 / 62.9 | 38.5 / 48.2 | |
| Team lead, the caller's queue | 52.9 / 64.8 | 49.6 / 57.4 | 37.4 / 44.5 | 117.1 / 127.2 (10 callers) |
| General Manager, 1 company | 45.5 / 51.7 | 46.8 / 53.6 | 35.9 / 39.7 | 124.3 / 136.4 (117 callers) |

### Run of 06-10-2026, 00:09 IST (before the change)
| Caller | Queue p50 / p95 ms | Queue page 2 p50 / p95 ms | Lead p50 / p95 ms | Team view p50 / p95 ms |
|---|---|---|---|---|
| Tele-caller, own queue | 65.2 / 72.9 | 72.9 / 83.4 | 36.1 / 41.0 | |
| Team lead, the caller's queue | 71.4 / 81.2 | 80.1 / 93.7 | 34.0 / 38.2 | 281.8 / **315.8** (10 callers) |
| General Manager, 1 company | 70.9 / 82.2 | 77.3 / 92.3 | 36.3 / 42.6 | 279.8 / **324.9** (84 callers) |

Bold marks a time over the 300 ms target.

## Why the pages are fast
**The queue** ranks every lead the caller owns and keeps the first 51 (one more than the page, to know whether there is a next one). For the tele-caller, 2,000 leads come off `opportunities_entity_owner_idx` in 1.3 ms; each is joined to its stage, its pipeline and the pipeline's Qualified stage (memoised per pipeline), then probes its next open callback or nurture call through `tasks_account_state_due_idx` and its last call through `calls_opportunity_started_idx`, each under the read policies. Planning 7.0 ms and execution 37.0 ms for the tele-caller; 2.5 ms and 28.9 ms for the team lead reading the same queue (the plans are in `results/calling.json`). The second page costs the same as the first: the keyset narrows the rows after ranking, not before, so the time grows with the leads one caller owns, not with the company's.

**The team view** counts the ranked queues of every caller it lists in one statement: for the team lead, 20,000 leads, planning 3.4 ms and execution 188.2 ms under `EXPLAIN (ANALYZE, BUFFERS)` (177.9 ms at the 95th percentile when timed without it).

**The change between the runs** (`rankedQueue` in `packages/domain/src/queries/calls/call-queue.ts`):
- The lead's next call was a subquery in the select list. The bucket's `case` and the team view's three counts read it, and the planner copied it into each place: about six probes of `tasks` under its policy for each of the 20,000 leads (355,800 buffers in the team view's plan on a shorter run before the change). It is now a lateral aggregate, run once per lead (88,914 buffers on the recorded run).
- The Qualified stage's position was a subquery correlated on the lead's pipeline, run once per lead (19,900 loops). It is now a join: a pipeline has at most one stage keyed `qualified` (`pipeline_stages_pipeline_key_unique`), so the join keeps one row per lead and is hashed or memoised once per pipeline.
- The rule and its results are unchanged; the query suites (`call-queue.test.ts`, `calls.test.ts`, `reader-parity.test.ts`) pass on it.

## Still to measure
The queue and the team view are measured again by the lead engineer at integration, on the hosted stack, and with the client's imported leads and real calling history. The team view grows with the leads of every caller it lists: a company of 100 callers with 2,000 open leads each would count 200,000 leads at once, which this spike does not measure.
