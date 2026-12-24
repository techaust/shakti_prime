# What a team lead of two companies sees under All companies (follow-up)

| | |
|---|---|
| Branch | `fix/fu-customers-across` on GitHub, from `main`; the build starts by taking `main` in, once the slices under **Needs** are on it |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who sees which customer, across companies |
| Usage | brief drafted on seat 19 (lane 585), Opus 5.6 at high, 23-12-2026; built on seat 16 (lanes 691 and 721), Opus 5.6 at high; the second review copied in and the fix round on seat 16 (lane 762), Opus 5.6 at high |
| State | both reviews' findings fixed on seat 16 (lane 762), 24-12-2026 UTC, with `main` at `4ca005c5c` (#475); the branch has no migration |
| Next step | the prep: take `main` in, every check again, and the pictures in the Linux image, which no lane has compared since the fixes |

## Brief
A team belongs to one company. A request for several companies therefore carries no team (`app.team_id` is empty), and the row rules then show a team lead only what is their own. fu-sales-truth mended this for leads, quotes, orders and the customer's page, and fu-shell-search for the search; the same fault stands in the reads below. The worst is not the empty list but the wrong statement: "No customers yet", a merge that "moves nothing", a caller with "0 waiting", and an answer of Ask the Business with a figure that is too low.

**Who is affected:** a person who works in several companies and holds a permission at team scope: a Sales Team Lead as seeded, or a role an Executive edited to team scope. The group's companies share one team, so this is a team lead's normal day (audit M24, `docs/14-reviews/2026-09-audit.md:382`).

**Read first:** the Report and Review of fu-sales-truth's run file (its review's finding 3 is this slice; `git show` it from its branch until it is on `main`), DATABASE §4.1's line on `app.team_id` as that slice leaves it, and `packages/domain/src/queries/across-companies.ts`.

**The rule it follows** (settled, not reopened here): all companies at once keep the narrowest role (`docs/03-roadmap-appendix/backend-weeks-3-5.md:24`, `:69`); a list of team-scoped rows over several companies is read once per company and merged; one record is read in a request narrowed to its company; the policies stay as they are.

**Needs, on `main` before the build starts:**

| Slice | Why |
|---|---|
| `fix/fu-sales-truth` | `readAcrossCompanies()`, `customerScope()`, `mergeParts()`; it also edits `actions/crm.ts`, `actions/duplicates.ts`, `actions/messaging.ts` and `queries/crm/duplicates.ts` |
| `fix/fu-shell-search` | `searchRecordsAcross()` and `mergeHits()`; the same helper file, and `queries/crm/customers.ts` |
| `fix/fu-scope-null` (the lead confirms it) | before point 3. Today a team lead under All companies can merge **another team's** customer into their own (tried on `main`: the merge went through). It must be closed before Duplicates shows them more pairs |

**Edits the same files, so take it in when it merges:** `fix/fu-joined-customers` (`commands/crm/merges.ts` and the merge definers), `fix/fu-messaging-controls` (`actions/files.ts`, `actions/messaging.ts`, `queries/messaging/whatsapp.ts`, `queries/files/file-queries.ts`), `fix/fu-inbox-knowledge` (`queries/agents/inbox.ts`, `actions/files.ts`), `fix/fu-voice-fallbacks` (`queries/crm/customers.ts`), `fix/fu-page-weight` (`actions/notifications.ts`). **Runs before** `feat/vs-leads` part 2 (`vs-customers`), which redraws Customers and Duplicates and owns the same actions; its R8, R10 and R13 should build on this slice's reads.

Code is cited as `main` has it at `abe37e9fa`; `actions/` is `apps/web/src/actions/`, `queries/` is `packages/domain/src/queries/`. Line numbers move when the slices above merge.

### 1. The reads that are wrong today
**Tried** means run on the slot's database on 23-12-2026 as a Sales Team Lead of companies 1 and 2 with a team in each, on the reader pool, at the query the action calls. The data is the table under **Tests**. "All / 1 / 2" is what the person got for All companies, for company 1 alone and for company 2 alone.

| # | Read | Under All companies today | Should be | How known |
|---|---|---|---|---|
| a | Customers list, `actions/crm.ts:365` → `listCustomers` (`queries/crm/customers.ts:77`) | only the lead's own customers: 1 / 4 / 2; with none of their own, "No customers yet" | the 6 rows of both companies | tried |
| b | The same with search words | 1 / 4 / 2 | 6 | tried |
| c | Duplicates, `actions/duplicates.ts:46` → `listDuplicates` (`queries/crm/duplicates.ts:178`) | no pair of the team's: 0 / 2 / 0 | the 2 pairs, and what the whole request shows today (point 3) | tried |
| d | Duplicates on the customer's page, `actions/duplicates.ts:65` → `listAccountDuplicates` (`:223`) | 0 in company 1, where 2 stand | 2 | tried |
| e | What a merge moves, `actions/duplicates.ts:82` → `countMergeMoves` (`:332`) | "moves nothing", for a merge that moves a contact, a site, a lead and a task | the true counts | tried |
| f | Merge, undo and dismiss, `actions/duplicates.ts:96`, `:114`, `:132`, `:150` | dismiss answers that the pair is not there; merge of the team's own pair fails on a database refusal. In company 1 alone both work | both work | dismiss and customer merge tried; undo and lead merge read only |
| g | Inbox, `actions/agents.ts:53` → `listInbox` (`queries/agents/inbox.ts:75`) and its count in the menu, `:90` → `countInbox` (`:241`) | the team's items missing: 0 / 1 / 0, both | 1 | tried |
| h | Chats waiting for a reply, `actions/messaging.ts:38` → `listWaitingThreads` (`queries/messaging/whatsapp.ts:127`), and fu-sales-truth's quiet recheck of it | 0 / 1 / 0 | 1 | tried |
| i | The team's queues, `actions/calling.ts:152` → `listTeamQueues` (`queries/calls/call-queue.ts:529`), called with no company by the Calling page (`page.tsx:69`, `:91`) and the Converting page (`:70`, `:112`) | every member is listed, each with **0 waiting**, where 3 and 1 wait | 3 and 1 | tried |
| j | A member's queue read again, `components/calling/calling-screen.tsx:247` and "Load more", `:347` → `listCallQueue` | the page opens with the address's company, but these two leave it out: 0 / 3 / 0, so the queue empties at its first refresh | the company of the address, every time | the query tried; the screen read only |
| k | Search for a lead while calling, `actions/calling.ts:136` → `searchLeads` (`queries/crm/search-leads.ts:50`) | 1 / 4 / 1 | 5 | tried |
| l | Open a file, `actions/files.ts:116` → `getStoredFile` (`queries/files/file-queries.ts:58`) | a teammate's quote PDF: "not found"; it opens in company 1 | opens | tried on a quote PDF; chat media, transcripts and the packs follow the same rule, read only |
| m | Notifications, `actions/notifications.ts:63` → `listNotices` (`queries/notifications/notices.ts:102`) | the notice shows, without the customer's name (nor the quote's or order's number) | with it | name tried, the numbers read only |
| n | My tasks, `actions/crm.ts:409` → `listMyTasks` (`queries/crm/customers.ts:686`) | the person's own task on a teammate's lead is missing: 0 / 1 / 0. No screen calls it today | 1 | tried |
| o | Ask the Business, `packages/domain/src/ai/ask/tools.ts:77`, one `read()` for every lookup | pipeline 1 / 4 / 1; leads 1 / 4 / 1; quotes 0 / 1 / 0; sales this month misses the team's quote; **targets fail outright**, because `app.target_actuals()` refuses a team lead with no team | the sum of the companies | tried; orders read only (the data had none) |
| p | The names of the records an answer cites, `actions/ask.ts:47` and `apps/web/src/ask/route-deps.ts:22` → `askSourceLabels` (`queries/knowledge/ask.ts:176`) | no name: a cited lead and quote both blank | named | tried |

Already mended by the two slices waited for, not touched again: the lists of leads, quotes and orders, the search, the customer's page, that customer's chats and the three writes in a chat.

### 2. One way to mend them
1. **Every one goes through `readAcrossCompanies()`** with the permissions its rows are read under (the lead confirms it). A person it does not pick out (everyone but the affected reader) keeps today's single read, unchanged and at no cost. For the affected reader each company is read in its own narrowed request, in parallel, and the parts are joined:

   | Shape | Reads | How the parts join |
   |---|---|---|
   | a list in pages, by time | g, h, m, n | `mergeParts()` on the time and the id, as orders do (tasks by due time, soonest first; the rest newest first) |
   | a list in pages, by name | a, b | point 2.2 |
   | ranked hits, no pages | k | `mergeHits()`, exported from `queries/search/records.ts` |
   | a count or a group | g's count, i, o | added up, or put side by side, by company |
   | one record by its id | l, p | the first company that answers |
   | one card's company is known | d, e, f, j | no merge: narrowed to that company (`customerScope()`; j passes the address's company) |

2. **Customers by name.** `mergeParts()` refuses a text order on purpose: the database sorts names by its own rules (`en-US`, ICU: "de Souza, Desai, elan, Élan, O Brien, obrien, Zed"), which plain JavaScript does not follow. So each part returns its first `limit + 1` rows, and one small statement on the reader puts the ids in order, reading no table: `select id from unnest($names::text[], $ids::uuid[]) t(name, id) order by name, id`. Never sort names in JavaScript (the lead confirms it).
3. **The cursor stays as it is,** `(name, relationship id)`. A row of this list is a customer's relationship with one company (`account_entities.id`), not the customer. **A customer shared by two companies is therefore two rows, one per company, each with its own id,** exactly as a General Manager sees them today. The parts share no row, so none is listed twice; each part reads after the same cursor, so none is skipped.
   - **Tried:** 20,500 relationships in four companies, 500 customers shared by two of them, names in mixed case and accents, walked in 205 pages of 100: 20,500 rows, each once, in the database's own order.
4. **With search words** each company looks at its first 200 matches by name. The list says "Showing the first 200 matches" when any company was cut (the lead confirms it). A person may then see up to 200 per company; the sentence stays true enough to act on, or the lead asks for another.
5. **The cost, measured** on the slot (four companies of 5,000 customers and 500 shared, page of 50, reader pool, 40 runs, 20 for the search, while other agents used the VM):

   | Read | p50 | p95 |
   |---|---|---|
   | General Manager, one read over four companies (unchanged) | 42 ms | 56 ms |
   | Team lead, one company | 38 ms | 59 ms |
   | Team lead, four reads at once and the ordering | 56 ms | 70 ms |
   | Search, General Manager (unchanged) | 67 ms | 96 ms |
   | Search, team lead, four at once and the ordering | 118 ms | 181 ms |

   Each such page view holds up to four of the reader pool's ten connections for that time, as Home's sections already do. The other lists' cost is reasoned, not measured: one more read per company, only for this reader. The inbox count is in every page's frame, so measure it: it may become four small counts where there was one.

### 3. Duplicates
1. **The list is the companies' parts and today's whole request, joined by card id** (the lead confirms it). A pair can span companies, one customer in each; the per-company reads miss it, and today's read shows it when both are the person's own (tried). Leaving out the whole request would hide a pair people see today. It is ordered by `(confidence, created_at, id)`, three values where `mergeParts()` knows one, so extend `mergeParts()` rather than write a second merge.
2. **Each side's companies** (and fu-sales-truth's counts of orders, quotes and projects held) are read per company: join them over the parts, so a card says the same as in its company, and a shared customer names both.
3. **The scope of a write follows the pair** (the lead confirms it): when both customers are only with the card's company, as read company by company, the preview, merge, undo and dismiss run narrowed to it; otherwise the whole request, as today. Two leads are always one company's. The merge definer decides either way, so the scope never adds a right.
4. **A pair with a customer shared by both of the lead's companies stays a manager's work.** Narrowed, it is refused with "Switch to all companies, or ask someone who works for both", which sends this person in a circle; on the whole request it fails with a database refusal (both tried; after fu-scope-null the second should become the "looked after by a colleague" refusal, read only). Give it its own sentence in `en.json` that says to ask a General Manager or an Executive, and do not offer Merge on such a card.

### 4. Ask the Business
The lookups change where they read, in `tools.ts` only: the team lead's rows are read per company and added up, and the three lists use the `…Across` queries. The prompt, the lookups' names, inputs and descriptions, the models and the eval sets do not change, so no *Agent evals* run is needed (`EVAL_PATHS` in `automerge.yml` does not name `tools.ts`). The stop trigger below on an agent's files does not cover `tools.ts` for this point (the lead confirms it).

### 5. A guard, so the next one is seen
A test reads the code for every `executeQuery()` and `withRequestContext()` in `apps/web/src` and `packages/domain/src/ai` whose scope is not one company, and holds a list of them with a word each: `across`, `narrowed`, `own rows`, `no team rule`, `system`. A call that is not on the list fails until someone decides (the lead confirms it). fu-group-writes' `shared-writes.ts` is the pattern.

### 6. What stays one read, and why
| Read | Why the team does not matter |
|---|---|
| Home's sections (`actions/home.ts:62`, `inEach`), incoming call card, reports, targets for one company, timelines, consents, tasks and leads by their company | already one company each |
| The person's own queue (`actions/calling.ts:54`), own converting board (`converting.ts:20`), own files in upload (`files.ts:92`, `files/uploads.ts:84`, `:94`), own Ask conversations, own presence | own rows need no team. A member's converting board gets its company from the page and from its refresh |
| Lead board (`crm.ts:160`, `:180`) and team progress (`targets.ts:97`) | the page always names one company; without one they would be wrong (progress refuses), so the guard's list says "always with a company" |
| Dispatch, gates, returns, stock reports, labels | the grants are company-wide; no team rule on what the page shows (read only) |
| Referral partners, commission rules, unowned enquiries, pipelines and agent settings, imports | an Executive's screens, whose grant covers every company |
| Margins and job costs | `finance.cost.read` is company-wide or nothing |
| Attendance, leave, expenses | "team" there is the people a manager manages, not `app.team_id` |
| Purchasing, prices, catalogue, tax, Tally, vault, playbook, projects, voice, audit, sign-ins | no team in their row rules |
| Workers, webhooks, print, the assistants' runs, sync, Realtime | a system or agent principal with one company, the person's own projects, or company ids only |

Also staying as it is: a person who is a team lead in one company and a caller in another acts as a caller under All companies (the narrowest role), and a pair of a team's customers in two companies is not shown to their team lead in any view.

### 7. The search, to repeat it
1. **What depends on the team:** in the database, the select policies and `app` functions whose text holds `app.team_id()`, `app.scope_ok(` or a `':team'` grant, then every policy that reads such a table or calls such a function, until nothing is added. On `main`: 5 tables directly (`account_entities`, `opportunities`, `tasks`, `targets`, `inbox_items`), 50 tables in all, among them `accounts`, `quotes`, `sales_orders`, `whatsapp_threads`, `duplicate_candidates` and `files`. The same closure over the migrations' text gave the same 50.
2. **What reads several companies:** `grep -rnE "executeQuery\(|withRequestContext\(" apps packages --include=*.ts --include=*.tsx`, less every call whose scope is one company. A scope that is a choice (`input.entityId === undefined ? …`) counts as several; a first pass that missed this missed the team queues.
3. **Both together:** follow each remaining call into its query and mark it when it reaches a table or function of step 1. On `main` 398 calls, 257 of them not fixed to one company, 94 reaching such a table; each of those is in the two tables above or is one the two slices waited for have mended, judged by the grants its reader can hold at team scope.

### Early check: commit these first, with their tests, and stop
1. `mergeParts()` for names and for three values; `listCustomersAcross()`, `listDuplicatesAcross()` and the scope of the four duplicate writes, with a, b, c, d, e and f of the table.
2. The guard and its list.
3. The measured cost of the customers list on the code as built, and `EXPLAIN (ANALYZE)` of one company's part.

No migration is expected. If one seems needed, report `blocked`.

### Tests, by role and company, with data
**The data** (the shape of `packages/domain/tests/queries/sales-lists-across.test.ts`), with names whose order differs between the database and JavaScript:

| Customer | Company | Looked after by |
|---|---|---|
| A, A2 | 1 | a caller of the lead's team in 1 |
| B | 2 | a caller of the lead's team in 2 |
| S | 1 and 2 | a caller of each team |
| M | 1 | the team lead |
| X | 1 | another team of company 1 |

A has a lead, a sent quote with its PDF, an order, a chat waiting, an inbox item, a task for the team lead, and a notice to them; the pairs are A and A2, A and S, A (1) and B (2), and two customers of the lead's own, one in each company.

| Reader | Companies in the request | Customers list |
|---|---|---|
| Sales Team Lead, a team in 1 and in 2 | both | A, A2, B, M, S in 1, S in 2; never X |
| the same | 1; 2 | A, A2, M, S; B, S |
| Sales Team Lead with a team in 1 only | both | A, A2, M, S in 1; from company 2 only what is their own |
| General Manager, Executive | both | all seven rows, **by one read** (count the reads) |
| Tele-caller | both | their own, by one read |
| Team lead in 1, caller in 2 | both | their own (the narrowest role) |
| Every other role | both | as before this slice |

- **For each mended read:** All companies equals the companies' own answers put together, for the team lead; and nothing changes for the other roles.
- **Paging:** pages of 1, 2, 3 and 50 give each row once, in the order one read gives a General Manager, with equal names, equal times and a shared customer at a page's edge.
- **Duplicates:** the pair of the lead's own across companies still shows once; A with B stays unseen; the preview counts equal company 1's; merging and dismissing A with A2 work; A with S is refused in words; X can never be merged by this lead (the fault fu-scope-null closes).
- **Agents and workers:** the suites that prove an agent's customer rules pass unchanged. `reader-parity.test.ts` covers each new query.
- **Actions:** in `apps/web/tests/actions.test.ts`, the action itself for a team lead of two companies, since the fault was in the action's scope and not in the query.
- **Journey:** a team lead with All companies chosen sees both companies' customers, loads more, opens one, and opens a member's queue and refreshes it. If the journeys' seed has no such person, say so in the report, do not change the seed's people.

**Files owned:** `actions/crm.ts` (`listCustomers`, `listMyTasks`), `actions/duplicates.ts`, `actions/agents.ts` (`listInbox`, `inboxCount`), `actions/messaging.ts` (`waitingPage`), `actions/calling.ts` (`listTeamQueues`, `searchCallLeads`), `actions/files.ts` (`openFile`), `actions/notifications.ts` (`listNotices`), `actions/ask.ts` and `apps/web/src/ask/route-deps.ts` (the labels), the queries they call, `queries/across-companies.ts`, `queries/keyset-sort.ts`, `queries/search/records.ts` (one export), `packages/domain/src/ai/ask/tools.ts` (point 4), `components/calling/calling-screen.tsx` (the company), `components/duplicates/` (Merge not offered, point 3.4), their tests, the guard, DATABASE §4.1's line and [account360](../../04-architecture-appendix/account360.md)'s cost line.

**Do not touch:** any policy, definer or migration; who holds a permission; `intersectGrants()` and what All companies means; the merge definers and `commands/crm/merges.ts` (fu-joined-customers, fu-scope-null), beyond the reason of point 3.4 if it cannot be told in the action; the assistants' prompts, `agent-defaults.ts`, eval sets; layouts and the look of any screen (the visual build).

**Review checklist**
- For each row a to p: the same person, All companies against each company alone, by data; then each other role, before and after.
- No row of another team or another company appears in any part, nor in an error or a count.
- The parts are narrowed requests with the company's own team, never a wider grant or a team passed by hand.
- No name is compared in JavaScript; a shared customer at a page's edge; two pages while a customer is renamed (it may move, as in every such list).
- A write in Duplicates never gains a right from its scope; the preview and the merge use the same one.
- Everyone but the affected reader still makes one read.
- The guard fails when one entry is taken out, and its reasons are true.
- Repeat the search of point 7 on the branch: nothing affected is left out.

### Questions for the lead
1. **Mend the reads, or the rule in the database?** A policy could know all the person's teams of the request (`app.team_ids()`), so that one read, native order and one page would mend every row above and the pairs across companies too. It changes some 15 security functions and policies that four queued slices also touch, widens what a team lead may **write** under All companies, and goes against the documented rule. This brief keeps the documented rule and mends the reads. **(the lead confirms it)**
2. **Is `fu-scope-null` a hard wait?** The brief says yes, for point 3.
3. **Ask the Business here or on its own?** The brief says here, as the last commit.
4. **One lane or two?** The early check, then the rest, is one lane by the count of files; if it runs long, points k to p can follow in a second.
5. **Not settled:** whether the inbox count, four small reads in every page's frame for this reader, needs its 10-second cache kept longer. Measure first.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-customers-across <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-customers-across blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, seat 16 (lane 691): early check

Ran in the cloud VM, worktree `fix/fu-customers-across`, slot database on 54331, Opus 5.6 at high. Built: the reads of section 1 (a to i, k to p) and the writes of section 3 below the screens, Ask's lookups, the guard, the measured cost, and their tests. No migration, policy, definer or prompt changed. Row j and "do not offer Merge" are screens and wait for the next lane.

**The base.** Three branches taken in, each by a merge commit, none of their migrations changed but in its number:

| Branch, commit | Merge | Its migrations here |
|---|---|---|
| `fix/fu-money-confirm`, `16adcd644` (holds `main` at `dbef41625`) | `10441a124` | 0429 to 0436, unmoved |
| `fix/fu-shell-search`, `dadfc60f3` | `1fd5fc2b8` | 0429, 0430 to **0437, 0438** |
| `fix/fu-scope-null`, `7586cf696` | `ca8251b31` | 0422 to **0439** |
| `fix/fu-scope-null`, `d9b9805df` (its run file alone) | `5bd67e0b3` | none |

`pnpm db:generate` reports no changes. No function or constraint is redefined by two of the three. **Still to be taken in:** `main`, which holds fu-scope-null since pull request 466 (`0bbcc1b48`) and vs-kit (`a5540043c`), but not yet fu-shell-search and fu-money-confirm, so the lead's condition (all three on `main`) was not met; that merge gives 0437 to 0439 new numbers.

**What was built**

| Where | What |
|---|---|
| `packages/domain/src/queries/across-companies.ts`, `keyset-sort.ts` | `companyScope()`, `readsTeamsApart()` (a team in a company of the request); `mergeParts()` for several values, for names by the places the database gives (`placesByText()`, which reads no table), and a row two parts hold once |
| `queries/crm/customers.ts`, `duplicates.ts`, `search-leads.ts`, `queries/agents/inbox.ts`, `messaging/whatsapp.ts`, `notifications/notices.ts`, `files/file-queries.ts`, `calls/call-queue.ts`, `knowledge/ask.ts` | an `…Across` query for each read of the table; `customerPairScope()`, `leadPairScope()`, `dismissScope()` for the writes |
| `ai/ask/tools.ts` | pipeline, sales this month and targets per company; leads, quotes and orders through their `…Across` queries. No name, input, description or prompt changed |
| `apps/web/src/actions/` (agents, ask, calling, crm, duplicates, files, messaging, notifications, support), `src/ask/route-deps.ts` | the actions use them; `companyRead()` in `support.ts` |
| `apps/web/messages/en.json` | `errors.merge_ask_manager`: "One of these customers is with more than one company, or someone outside your team looks after it. Ask a General Manager or an Executive to do this." |
| `packages/contracts/src/commands/crm/duplicates.ts` | `DuplicateRowDto.mergeByManager`, for the screens lane to leave Merge off such a card; nothing reads it yet |
| `packages/domain/tests/security/several-company-reads.ts` | the guard's scan and its list |
| `docs/05-database.md` §4.1, `docs/04-architecture-appendix/account360.md` | the rule's line; the measured cost |

**Seen failing on the old code.** The old single read was put back (`readsTeamsApart()` answering no for everyone) and the new tests run: 22 of the then 26 domain cases and all 8 action cases failed; the 4 that passed are the ones that say what must not change.

| Row | What the test got on the old code (All companies) | Now |
|---|---|---|
| a, b customers, with and without words | the lead's own two rows | the 7 rows of both companies, never X |
| c duplicates | only the lead's own pair | 4 cards, each once |
| d on the customer's page | none | 3, as in company 1 |
| e what a merge moves | all zeros | equal to company 1's |
| f merge, undo, dismiss | `duplicate_missing` for the merge and the dismissal | both work, and undo |
| g inbox, and its count | none, 0 | 1, 1 |
| h waiting chats | none | 1 |
| i team queues | every member 0 waiting | 4 and 2 |
| j a member's queue read again | a screen: not in this lane | |
| k search while calling | 1 lead | 7 |
| l open a file | `file_missing` | opens |
| m notices | shown with no customer, quote or order | named |
| n my tasks | none | 1 |
| o Ask's lookups | only own leads; targets fail with `progress is answered for yourself, or for your team to a team lead` | the companies put together |
| p cited records | no name | named |

New with no old code to fail on: the guard, `companyScope()`, the three-value and by-name merge, `mergeByManager`. The guard is shown to fail when any one of its entries is taken out.

**Isolation, by data.** In every read the lead's answer for both companies equals the two companies' own answers put together; another team's customer X and its card, lead and file are in no list, count, label or refusal. Beside the lead: a team in one company only, no team, another team's lead of the same companies, a third company in the request (refused or unchanged), a team lead who is a caller in the other company (own rows, one read), and **every other seeded role, agents and system included, gets the same answer or refusal as before by exactly one read, over all 13 reads**. A merge with a shared customer or another team's is refused in words and moves nothing; a General Manager then merges the shared pair.

**The sentence a refused team lead reads** (fu-scope-null's reviews): `customer_held_by_colleague`, and "Switch to all companies" for a lead who already views them all, now read `merge_ask_manager`. It is told in the action; `commands/crm/merges.ts` is untouched. A merge runs narrowed to the pair's company, as that slice's answer 1 says.

**The guard.** `several-company-reads.test.ts` reads every `executeQuery()`, `withRequestContext()` and `companyRead()` of `apps/web/src` and `packages/domain/src/ai`, leaves out those whose scope is plainly one company (or none), and holds the other 205 to a list with a word and a reason each. For point 7's search again, each query on the list was followed to the tables and functions a team decides. Nothing affected for a seeded role is left out. **For the lead, not mended:** `readDispatchGates`, `readOrderDispatchGates` and `readBackorders` open only on a company-wide stock or dispatch grant, which no seeded team lead holds, but also read the order by its own row rule; a role an Executive gives both would miss a teammate's order under All companies. The gates' files are being changed by fu-stock-truth and fu-orders-without-prices, so it is noted in the guard's list and left.

**Measured** (four companies of 5,000 made-up customers, 500 shared, a quarter of each the team's, reader pool, 4 processors, rows removed afterwards; p50 / p95 ms):

| Reader | List of 50 | Search | Inbox count | Duplicates |
|---|---|---|---|---|
| General Manager, one read | 24 / 27 | 50 / 59 | 4 / 5 | 46 / 49 |
| Team lead, one company | 24 / 28 | 32 / 34 | 3 / 4 | 12 / 13 |
| Team lead, four companies | 41 / 50 | 43 / 50 | 5 / 8 | 27 / 31 |

The team lead's whole list walked in 52 pages of 100: 5,125 rows, 5,125 different, the 5,125 their teams hold. **Question 5:** the inbox count costs 1 to 3 ms more, so its 10-second cache stays as it is.

`EXPLAIN (ANALYZE)` of one company's part, as the team lead: `Limit` over an `Incremental Sort` on `accounts.name, account_entities.id` (51 rows), over a nested loop from `Index Scan using accounts_name_id_idx on accounts` (52 rows, 2,409 passed over by the policies), whose policy subplans read `account_entities_entity_team_idx` (1,250 rows) and `opportunities` by a sequential scan (3.4 ms); planning 1.8 ms, execution 7.2 ms, 4,055 buffers, all cached. The page's four detail reads take 0.04 to 1.8 ms each. With words: the lookup `app.customer_search_ids()` 19.6 ms, the list 1.8 ms.

**Tests added:** `packages/domain/tests/queries/team-lead-across.test.ts` 44, `apps/web/tests/team-lead-across.test.ts` 8 (a file of its own beside `actions.test.ts`, which other slices are editing), `several-company-reads.test.ts` 6, `keyset-sort.test.ts` 3 more, `across-companies.test.ts` 3 more, `query-names.test.ts` 1 more, 13 entries in `reader-parity.test.ts`; the data is `packages/db/src/testing/team-lead-fixture.ts`. `duplicates.test.ts` gives its quote a price list of its own now; the same line in `dcr-loan-gates.test.ts:555` is the lead's and did not bite in this run. Two existing tests changed: `quiet-reads.test.ts`'s stand-in for a read answers an empty part of a list too, and `query-names.test.ts` lets `companyRead()` hand its name on and checks the name where it is given.

**Checks**

| Check | Result |
|---|---|
| Full security suite and `db:verify` on their own database (54340), one run at `80a61de15`, through `integrate.sh` | `INTEGRATION PARTIAL`, rc=0: db 114 files, 3,644 passed; domain 188 files, 2,982 passed; web 75 files, 830 passed and 3 skipped (they skip themselves); `db:verify` rc=0 |
| `pnpm typecheck` | 12 of 12 tasks |
| `pnpm lint`, whole repository | rc=0, on the last code (`80a61de15`; only this file changed after it) |
| `pnpm format:check`, `pnpm copy-lint`, `check-doc-links.py` | clean, clean, `bad 0` |
| `pnpm db:generate`, `pnpm db:docs` | no schema changes; no file changed |
| Unit tests | contracts 382, db 209, domain 4,308 passed (of these three packages); web 2,293 passed, 1 skipped (its first run failed 2, both mended as said under Tests added) |
| `pnpm build`, `pnpm --filter web js-budget` | rc=0; every page within its budget, 137 pages |
| Journeys, pictures | not run: they belong to the screens lane |

**Assumptions**
- The customer's page (d) joins the card's company with the whole request, not the company alone as section 2 says: narrowed alone would hide a pair of the lead's own customers in two companies, shown today.
- A pair is a manager's (`mergeByManager`) when one customer is with another company too and not every relationship is the reader's own; the lead's own pair across companies still merges as today. A lead inside the pair held by someone else is not foretold on the card: the merge refuses it in words.
- A card is dismissed in its company when it shows there, so A with S can be dismissed, as with company 1 chosen; no right is added.
- The list of duplicates reads the whole request after the companies, so a page never holds more than one connection per company.
- The queues' members stay one read, with its order and limit; only the counts are per company.
- A name on an inbox card or a notice is what the item's own company shows.

**Skills loaded:** none; the brief names none, and no table or command was added.

**Unfinished:** the screens lane (row j's company in `calling-screen.tsx`, Merge left off where `mergeByManager`, the journeys, the picture run) and taking `main` in.

### 23-12-2026, seat 16 (lane 721): done

**What was built**
- **Row j, a member's queue read again.** The page, Refresh and Load more now read with one input, `queueInput(member, cursor)` in `apps/web/src/screens/calling.ts`, so the company of the address goes with every read. `CallingScreen` takes `member` (the person and the company) in place of `callerId`. A caller's own queue is read as before.
- **Point 3.4 on the cards.** `components/duplicates/duplicate-card.tsx` leaves Merge off when `mergeByManager` is true and shows `errors.merge_ask_manager` under the row that holds "Not the same". Both places that show cards use this one part: `/duplicates` and the customer's own page. Someone without the merge right sees neither, as before.
- **The journey,** `apps/web/e2e/team-lead-across.spec.ts`, three tests with All companies chosen: the customers of both teams, Load more, one opened; the team's queues, a member's queue, Load more, Refresh; the pairs, with Merge on one and the sentence on the other, and the same on the customer's page.

**The person in the journey.** The seed's team lead (`teamLead`) works in two companies but has a team in only one. The app has no screen that makes a team or puts a person in one, and a journey never writes to the database, so the person could not be made inside the journey. Following the other journeys' pattern, a module of its own (`e2e/setup/team-lead-across.ts`, run by the seed) adds a new team lead, a new caller in each company, a team in each and 60 customers. None of the seed's existing people is changed. The customers are dated before every other lead and sort last by name, so other journeys' lists keep their first page. The journey changes nothing, so its three projects share them.

**The journeys and the pictures so far** (the Linux image, on 54331, which was seeded afresh for this lane and has aged with each run since)
- `team-lead-across`: 3 of 3 on desktop light, desktop dark and the phone. On a build with the screens as they were, the queue and the duplicates tests fail on the computer and the phone; on a build whose customers list reads the whole request at once, the customers test fails on both.
- The specs of every screen whose reads or parts this slice changed, with their pictures, one project after another: desktop light 123 passed and 1 flaky, desktop dark 120 passed and 1 failed, phone 121 passed and 1 failed. No picture of a touched screen changed, so none was remade.
  - The flaky one is the picture of the CMC register (1,249 pixels, passed on its second try), which this slice does not touch.
  - The failure in dark and phone is one test, the weight of `/leads` for the tele-caller (58.7 kB against 55 kB). It grows with the leads the earlier projects' journeys gave her (32 after the first project, 73 after the third). With the later runs' leads archived it passes on both.
- Every journey on desktop light, in CI's two parts: 251 passed and 3 failed, then 274 passed. The three come from this database's age (five seed runs), and none from this slice's rows, which raise no event and no notice:
  - `leads.spec.ts:66`, the same weight as above;
  - `copilot.spec.ts:133`, whose table shows the summaries of every seed run, where the picture has one run's;
  - `chief-briefing.spec.ts:54`: its notice was written once, by the first seed run, and 34 newer notices of possible duplicates had pushed it off the centre's first page.
- Not run: every journey on desktop dark and the phone, and any of them on a database made for that project alone, as CI does.

**Main taken in.** Three merges: `454de48a4` (#467), `1d9eade01` (#468) and `809114a64` (#470, fu-shell-search and fu-group-writes).
- The branch now has no migration of its own: `git diff origin/main -- packages/db/migrations` is empty. Its copies of the scope change and of the record search were compared with main's, found the same, and removed with their journal entries and snapshots. `db:generate` reports no change.
- The guard's list needed no new entry: its six tests pass on the merged code as it was.
- The database on 54331 was seeded before #468 and #470. Their migrations (0441 to 0443) were put into it by hand, each file's own SQL, so that the reset could be saved. The suite's database is made new.

**Each new test, seen failing without its change:** the card's sentence (unit), and the three journeys as above. The two card tests beside it (Merge offered; neither shown to someone who merges nothing) guard what must not change, and pass on both. `queueInput()` is new code, so its three tests have no earlier version to fail on; the queue journey shows the fault.

**For the lead**
1. **The card's sentence ends "Ask a General Manager or an Executive to do this."** It was written as the answer to a press of Merge. On a card with no Merge button, the only button near it is "Not the same", so "this" may be read as that. I kept the wording you decided. If you want it plainer on the card, "Ask a General Manager or an Executive to merge them." fits, as a key of its own, since the undo uses the present one.
2. **On a 400 px phone the company switcher runs into the search button** when it says "All companies": its arrows lie under the search icon. It is the shell's, not this slice's; seen on `/duplicates` and `/customers`.
3. **A team lead of every company cannot take a group tag off the list from a customer's page.** #470 offers it only when the page was read for all companies (`canArchiveGroupTags`), while main reads that page in one company for such a person (`customerScope()`). The command itself would allow it. It is safe, only not offered. Both halves are on main; read in the code, not tried.
4. `check-doc-links.py` reports one orphan, `docs/runs/phase7/vs-kit.md`, which is on main and not this slice's.

**Checks on the merged code** (`7dac74902`, whose later commits change this file alone)

| Check | Result |
|---|---|
| Unit tests, every workspace, not from the cache | contracts 382, db 240, domain 4,308, ui 216, web 2,548 and 1 skipped, tokens 209, copy-lint 20, voice 51, voice-agent 71, tally-connector 148 and 1 skipped; none failed |
| `pnpm lint`, the whole repository | clean |
| `pnpm format:check`, after the last edit of code | clean |
| `pnpm copy-lint` | clean |
| `pnpm build`; `js-budget` | passed; 137 pages within budget |
| `team-lead-across` on desktop light and the phone, after the last merge | 6 of 6 |
| `db:generate`; `db:docs` | no change |
| `check-doc-links.py` | 0; it was 1, the orphan of point 4, until this report named that file |
| `pnpm typecheck`, not from the cache | 12 of 12 |
| The full security suite, on a new database on 54340 | db 117 files, 3,799 tests; domain 191, 3,042; web 75, 830 passed and 3 skipped; none failed |
| `db:verify`, on the same database | passed |

The first type check after the last merge failed on `reader-parity.test.ts`, where the merge had left one entry twice; it was mended in `7dac74902` and every type check since is clean.

**Not run:** every journey after the last merge (only `team-lead-across` ran again), the audit and the secret scan of `integrate.sh`. **Not green:** the three journeys above that fail on an aged database. No list or search query changed in this lane, so the `EXPLAIN (ANALYZE)` evidence is the early check's. No skill was loaded in this lane.

### 23-12-2026, seat 16 (lane 762): the fix round

Both reviews' findings as the lead answered them, on the branch with `main` at `4ca005c5c` (#475), taken in three times: #472, #474, #475. **No migration.** The second review was copied in word for word (compared by a script).

**Each finding, and the test seen to fail** (the old behaviour put back in the code, the test run, the code restored)

| Finding | What was done | Seen to fail without it |
|---|---|---|
| Seat 8, 1 | On Calling and Converting, each lead found and the lead that opens name their company when several are viewed (`LeadCompany`, `calling-parts.tsx`). The company has a line of its own, and a long name wraps and pushes the next hit down, on the phone too | `workspaces.test.tsx`, "names the company on each lead found and on the one that opens", on both screens |
| Seat 8, 2 | A member's name is asked for in the company of the address alone: one company's team, not all (`memberTeamInput()`) | `calling.test.ts`, "asks for the member's name in the company of the address alone"; `team-pages.test.tsx`, both screens |
| Seat 8, 3 | The heading names the company ("{name}'s queue in {company}", "{name}'s leads in {company}"), and the lead's own row of the team keeps its company (`memberOf()`) | `team-pages.test.tsx`, "names the company in the heading…" and "keeps the company of one's own row…", both screens; `calling.test.ts`, "takes the person and the company…" |
| Seat 8, 4 | Both reads stand in the guard under "Always with a company", and both queries refuse a team lead who asks for a member with several companies and none named (`checkMember()`, `call-queue.ts`): "Open this person from My team, where each person is listed with their company." | domain `team-lead-across`, "a member's queue and board are read in one company, and refused in several at once"; web `team-lead-across`, "opens a member's queue and board in their company, and says where to open them otherwise"; the board alone, with only its own check taken out; the guard's "holds a member's queue and board to a company…" |
| Seat 8, 5 | The line in `docs/04-architecture-appendix/account360.md` counts the page's frame as well; `docs/05-database.md` §4.1 names `checkMember()` | a document: no test |
| Seat 8, 6 | Nothing: a follow-up, by the lead's answer | |
| Seat 8, 7 | With one company chosen, a team lead's refusal ends with who can do it (`errors.merge_other_company_lead`); a General Manager keeps the old sentence, which is true for them | web `team-lead-across`, "leave a shared customer's merge to a manager, in words, and another team's customer alone" |
| Seat 8, 8 | The card's sentence is a key of its own, `duplicates.mergeByManager`, ending "Ask a General Manager or an Executive to merge them." | `duplicate-card.test.tsx`, "says whose work the merge is in place of Merge…" |
| Seat 8, 9 | Load more drops a lead already shown (`withNextPage()`) | `calling.test.ts`, "adds the page after what is shown, less the leads already there"; `workspaces.test.tsx`, "does not repeat a lead whose place changed between the two pages" |
| Seat 2, 1 | `mergeCustomers()` answers as the preview does when the pair is a manager's, before the command runs | the same web test as seat 8's 7, each of the two taken out alone: this one stops at the merge sent with the card's id |
| Seat 2, 2 | The guard holds a call to every query it runs, knows `reads()`, and says in its head what it cannot see | the guard's "and the call is held to every query it runs…", "what the assistants' `reads()` is handed is named…" and its list |
| Seat 2, 3 | The nine reasons stand under "For the roles as seeded", with `readDispatchHolds`, new on `main` | the guard's "says 'as seeded' of a read whose grant is company-wide…" |
| Seat 2, 4 | A notice whose customer the lead reads only in another company names them, by one more read, made only when a name is missing (`listNoticesAcross()`) | domain `team-lead-across`, "a notice of one company names a customer who is the lead's own in the other" |
| Seat 2, 5 | Nothing: none in this slice, by the review | |
| Point 3 of lane 721 | A team lead of every company is offered to take a group tag off, as the command allows: the page asks that one thing of the whole request, one read more and only for that reader (`loadAccount360`, `actions/crm.ts`) | web `team-lead-across`, "offers a group tag to take off the list as the command allows it" |

The two new journeys, "tells the leads of a shared customer apart in the search of…", were run on the finished code only; the unit tests above are what was seen to fail. The "seen to fail" runs were made before #475 was taken in.

**Found while taking `main` in, and mended**
- Since #472 the inbox hides a suggestion whose work the person may not do. Read for all companies at once, a team lead was therefore shown fewer than each company shows, and the count in the menu went by other permissions than the list. Both now go by the same ones (`inboxGrants()`, `queries/agents/inbox.ts`). Seen to fail: domain `team-lead-across`, "the inbox and its count hold the suggestions whose work the person does for a team".
- #474 changed the reads this slice splits: a customer's page now says which merges can no longer be undone, and the merge question counts quotes, orders, projects, papers, products and claims. Both are kept in the reads for several companies; `openFile` keeps main's answer for package labels past their days.
- #475 gives a dispatcher the number of an order they may not read in full; the bell's list keeps that beside the names above.
- **The guard found four reads that `main` had added** and that nobody had listed: the orders without prices, and three of the workers' reads of files. Each was read and stands under the reason that is true of it. No screen reads wrongly because of them.

**For the lead**
1. **The queue's own rows and Converting's cards still do not name the company** when a lead of several companies reads their own. The finding asked for the hit and the opened lead. The opened lead now says it, so nobody calls for the wrong company unseen; naming it on each row is a small follow-up if you want it.
2. **On My team, a caller of two companies has two links of one name,** "Open queue of {name}". The company stands in the same row, but a screen reader's list of links tells them apart by nothing. Also a small follow-up.
3. **Two older buttons can overlap on a phone** as the search hit did before I saw its picture: `h-auto` does not lift the button's fixed phone height, so a long name runs into the next row. `converting/lead-board.tsx` and `schedule/visit-form.tsx` have the same classes. Read in the code, not tried, and not this slice's.
4. The search of four companies over 300 ms (seat 8's 6) stays open as a follow-up.

**Checks.** The last code is `1fc9ce391`, with `main` at `4ca005c5c` (#475); later commits change this file alone.

| Check | On which code | Result |
|---|---|---|
| **The full security suite**, one run on a new database on 54340, and `db:verify` | last (`main` at `4ca005c5c`) | `INTEGRATION PARTIAL`, rc=0: db 120 files, 3,898 passed; domain 203 files, 3,359 passed; web 78 files, 869 passed and 3 skipped; none failed |
| `pnpm typecheck` | with #475; the guard's list changed after it, and `@shakti/domain` was checked again | 12 of 12 |
| Lint and format of the 55 source files this branch changes | last | clean |
| Unit tests, `web` and `@shakti/domain` | last | web 2,811 passed and 1 skipped; domain 4,429; none failed |
| `pnpm copy-lint` | last | clean |
| `pnpm build`; `js-budget` | last | passed; 137 pages within budget |
| Journeys `team-lead-across`, `customers`, `duplicates`, `calling`, `converting`, desktop light and phone, pictures not compared | last | **79 passed, 2 failed**: one test on both, below |
| The same five on desktop light, desktop dark and phone, on 54331 before any suite had written to it, pictures not compared | **before #474** | 112 passed, sign-ins included |
| `pnpm lint` and `pnpm format:check`, the whole repository | **before #475** | clean |
| Unit tests, every workspace, not from the cache | **before #475** | contracts 382, db 240, domain 4,405, ui 253, web 2,785 and 1 skipped, tokens 209, copy-lint 20, voice 51, voice-agent 71, tally-connector 148 and 1 skipped; none failed |
| `db:generate`; `db:docs` | **before #475** | no change |
| `check-doc-links.py` | last | `bad 1`: `docs/runs/phase7/fu-label-files.md` names a path that is not there. It came with #474 and is not this slice's |

**Not green, and why**
- `duplicates.spec.ts`, "the duplicates of the snapshot company, show none", fails on the last code on both projects. The company holds pairs of customers named "Scan …", made by the web suite `duplicate-scan.test.ts`, which had run on that database. The same test passed on all three projects before any suite ran there. It was not run again on a new database.
- With the pictures compared, outside the Linux image and before #474, five tests failed on desktop light, each on its picture alone. In the three I opened (calling, converting board, duplicates) only the edges of the letters differ, across the whole page, on an unchanged screen too, and nothing has moved.

**Not run:** the pictures in the Linux image (it needs Docker, which this lane may not run), so **no picture is verified**; none was remade. Every other journey, the dependency audit and the secret scan. No list's or search's own statement changed, so there is no new `EXPLAIN (ANALYZE)`; the two reads added (the names of a notice's customers by their ids, and whether the request covers every company) were not measured. No skill was loaded.

## Review

### 23-12-2026, seat 2 (lane 754): Tier A, first of two

Read at `f65b44c56` against `main` at `809114a64`, Opus 5.6 at high. **No critical, high or medium finding: nothing here blocks the merge.** No case was found where a person sees another team's or another company's customer.

| # | Severity | Where | What is wrong | What goes wrong | Fix |
|---|---|---|---|---|---|
| 1 | low, *confirmed* | `apps/web/src/actions/duplicates.ts`, `mergeCustomers()` | It takes `apart` and `scope` from `customerPairScope()` and drops `byManager`, which `previewCustomerMerge()` acts on. With the card's id sent, as the screen does, the merge of a manager's pair answers `duplicate_missing`, not `merge_ask_manager` (50 of 52 such cards tried) | A customer comes to be shared between opening the dialog and pressing Merge: the lead reads that the pair "has been dealt with, or you cannot see both customers", which is not so. Nothing is merged | `if (byManager) throw askManager();` before the command, as in the preview |
| 2 | low, *confirmed* | `packages/domain/tests/security/several-company-reads.ts`, `queryOf()`, `WRAPPERS`, `FOLDERS`; its test's third case | The guard missed 9 of 17 wrong reads written into a copy (table below). The likeliest: a second query added inside a call already listed, since an entry names only the first query of a call; and a plain query given to `reads()` in `tools.ts`, the wrapper a new Ask lookup would copy | A team lead gets a short list again, with the guard green | Record every query a call runs, not the first; add `reads` to `WRAPPERS`; say the rest in the header, which now names only two blind spots |
| 3 | low, *confirmed* for the job costs, the others read | the same file, the reasons of `readJobCostSummary`, `homeMarginsGroup`, `listDealerCredit`, `listReferralPartners`, `listCodedReferralPartners`, `listCommissionRules`, `listUnownedIngestLeads`, `readWhatsAppCounts`, `listVoiceCommands` | True for the roles as seeded only. Each also reads orders, customers, leads or chats by their own row rule, the exception the list states for the dispatch gates and backorders and not here | An Executive's grants with leads and customers cut to the team: job costs under All companies count 1 and 1 jobs, company by company 29 and 28 | Move the nine under the "For the roles as seeded" reason |
| 4 | low, *confirmed* on made-up rows, *plausible* in use | `packages/domain/src/queries/notifications/notices.ts`, `listNoticesAcross()` | A notice of one company about a customer the lead reads only in another has no name now; `main`'s one read over all companies named it (1 notice of 53, one reader) | The notice reads without its customer's name. Duplicates add the whole request for this reason; notices do not | Leave it, or fill an empty name from the whole request |
| 5 | low, *confirmed*, as on `main` | `packages/domain/src/queries/crm/duplicates.ts`, `managersMerge()` | It knows only the companies and teams the reader sees. Where another team, or a company outside the request, also holds the customer, Merge is offered and the dialog shows counts, then the merge is refused in words (100 of the 310 cards tried that offered Merge; my rows share customers far more than real ones) | The lead chooses which to keep, then is refused. Nothing is merged | None in this slice: saying it earlier needs a definer, and tells the lead of a holder they cannot see |

The builder's open point on the card's sentence stands: beside "Not the same", "to do this" can be read as that button. "to merge them" is plainer.

**How it was tried.** On 54332, migrated and seeded first: 576 made-up customers in four companies, 916 leads, 1,514 duplicate cards, 700 inbox items, 358 chats, 400 quote files, with equal names, times and confidences. Readers, made as the app makes them (`loadUserGrants()`, `resolvePrincipalFromGrants()`): leads of two, three and four companies with a team in each; with a team in one of two, and in one of three; with none; lead in one and caller in the other; lead in one and General Manager in the other; lead of one company. `main` ran from a second checkout at `809114a64` in the same process, on the same rows.

| Tried | Result |
|---|---|
| The six paged lists under All companies, and two of the companies for a lead of three or four: ids, order and each row's fields against `main`'s read of each company put together, and ids against the raw rows with no policy; pages of 1, 2, 3, 7, 50 and the most allowed, to the end | equal. Two tasks the raw rows gave and no list did are on an archived lead or customer, which every list leaves out |
| What each card says of its sides (companies, leads, quotes, orders), the cards on every customer's page, inbox count, queues, 10 searches, all 400 files, the names of all 2,144 records | equal to the companies and the raw rows (not run for the lead who calls in the other company, whom the next rows cover). Two names the raw rows gave are of archived leads, which `main` does not name either |
| Ask the Business: pipeline, leads, quotes, orders, sales, targets | 119 checks, all equal |
| Every other seeded role, every assistant and system principal, and leads with one company chosen or no team, against `main`: lists, searches, counts, files, labels, scopes, Ask's lookups | 26,965 checks: the same answer or refusal, never more than one read |
| 35 roles made from a General Manager's, one or two grants cut to team or own | 665 checks, all equal |
| Own queue, converting board, notice count | the companies put together, 28 checks |
| Merge and undo through the actions, All companies, 722 pairs, `main` beside it | 210 merged, each undone to the same rows; none merged that was not shown; every refusal left the rows as they were. Whatever `main` merges in the card's company merges here, but for the lead who is General Manager in the other company (narrowest role, as designed) |
| Dismiss, 404 shown cards and 480 not shown | each shown one dismissed; each of the others refused and still open |
| Two merges at once, the same merge sent twice, two undos at once, undo by another lead | one wins; the same answer; one wins; refused |
| Another team's customer against one that does not exist | the same answer for preview, page, its duplicates and files, within 4 ms at the median in two runs (`main`: within 3). **A merge tells them apart** (`merge_ask_manager`, `account_missing`), as on `main`: the definer's answer, and an id cannot be guessed |
| Could the comparison fail? | Yes. `readsTeamsApart()` answering no: 242 of 262 customers reported missing. The row rule of `account_entities` opened to the company, then put back: 220 reported beyond |

Lead merges from All companies were all refused on these rows (closed lead, or two customers); the success is shown by the slice's own suite, which passed here. **Suites run:** domain 93 (`team-lead-across`, the guard, `reader-parity`, `duplicates`), web `team-lead-across` 8, unit 131 and 41; none failed.

**The guard's list.** All 206 entries (the Report says 205) stand for a call in the source. For each, the tables and functions its query reaches were worked out by a script and set against what a team decides in the database: 71 outside the first group reach such a thing, and those were judged against the row rules or the code; the reasons hold but for finding 3. The other entries reach nothing a team decides.

| A wrong read written into a copy | Seen |
|---|---|
| new file; new export in an old file; new page; new route; a helper of its own around `executeQuery`; `companyRead` with a plain query; a scope chosen between two; new Ask lookup on `read()` | yes, 8 |
| a query added inside a listed call; a listed "own rows" call given a colleague's id; plain query on `reads()`; an across read turned back with its `…Across` name left in the function; `executeQuery` or `companyRead` under another name in a constant (2); a scope of the person's first company; a read in `packages/domain/src` outside `ai` | no, 8 |
| `domain.executeQuery` through `import * as` | no, but lint refuses that import |

**Not checked:** no journey was run; `team-lead-across.spec.ts` and its seed were read only, and the seed's new people and 60 customers may move another journey's picture, which only a full run on a fresh database shows. No screenshot changed in the slice, so none was looked at. The costs in `account360.md` were not measured again. Whole-repository lint, typecheck, build and the full security suite were not run. The slot's database holds my made-up rows and needs making fresh before a journey.

### 23-12-2026, seat 8 (lane 755): the second review, done

Tier A, the second of two, Opus 5.6 at high, on `review/fu-customers-across-2`. The code read is `7dac74902`'s (only this file changed after it); the database on 54331 was migrated and seeded new.

**Verdict: nothing blocks the merge.** No critical or high finding. Finding 1 is worth its small fix before the merge, because this slice is what puts those rows in front of a team lead; findings 2 and 4 are a line or two each.

| # | Severity | Where | What is wrong, and how it goes wrong | Fix |
|---|---|---|---|---|
| 1 | medium, confirmed (browser, computer and phone) | `components/calling/calling-parts.tsx:213-224`, `calling-screen.tsx:400` | The search while calling now finds the teams' leads of every company, but a hit shows only the name and the village, and the lead that opens does not name its company either. A customer with four companies is four rows with the same words ("Kamla Devi walk" four times, opening companies 2, 3, 4 and 1). The team lead picks one blind, and the call's number, its consent and its outcome go to that company's lead. Before this slice they found only their own leads; a General Manager has always had this. | The hit already carries `entityId`: hand `CallingScreen` the company names, as the team's table has them, and show the company on the hit and on the open lead when the request covers several. |
| 2 | low, confirmed (measured) | `app/(bos)/calling/page.tsx:92`, `converting/page.tsx:112` | Opening one member's queue reads every member of every company and counts all their queues (five reads for this reader) only to learn the member's name for the heading. | `listTeamQueues({ entityId })` when the address names the company: one read. |
| 3 | low, confirmed (browser) | `app/(bos)/calling/page.tsx:62-70`, `:105` | (a) The heading of a member's queue does not name the company: a caller of two companies has two rows in the team's table, and both open "Walk Caller Both's queue". (b) The lead's own row says "Shakti Supreme, 2 leads to call" and its Open queue shows 8, the leads of all four companies, because the page drops the company of the address for one's own id. The rows held 0 before, so this shows only now. | Name the company in the heading when several are viewed; keep the address's company for one's own queue too. |
| 4 | low, confirmed (browser) | `domain/tests/security/several-company-reads.ts:136-137` | The guard calls `listCallQueue` and `loadConvertingBoard` the person's own rows, but both also read a member's. With the company taken out of the address, a caller with 83 leads waiting shows "No leads to call", the wrong sentence this slice is about. No link leaves it out today, so it needs an old or hand-made address; but a later screen that leaves it out passes the guard. | Put both under "Always with a company", and have the two actions refuse another person's queue with no company when `readsTeamsApart()` holds. |
| 5 | low; the reads are measured, the connections counted from the code | `docs/04-architecture-appendix/account360.md:63` | "A page holds up to four of the reader pool's connections" leaves out the page's frame: the inbox count is four more when its 10-second cache is empty, and the notice count one, so up to nine of the pool's ten; a member's queue can reach all ten. On Amplify each running instance has a pool of its own, so many such people at once ask the pooler for about twice what a General Manager's do. | Correct the line now. Size the pooler with it when the deployment is set up; if it is tight, one statement can count the inbox of all companies in turn. |
| 6 | low, confirmed (measured) | `queries/crm/customers.ts`, through `app.customer_search_ids()` | With 25,000 customers in each company the team lead's search of four takes 285 / 325 ms, over the 300 ms of BLUEPRINT §6.4 (one company 132 / 160, a General Manager 104 / 142). The time is the lookup function, 116 ms for each company, not the joining. | A follow-up when the client's customers are imported; nothing to change here. |
| 7 | low, confirmed (action test and code) | `actions/duplicates.ts:96` | With one company chosen, a pair with a shared customer still offers Merge and answers "Switch to all companies…"; there the card says to ask a manager. The circle of point 3.4 is now two steps, not gone. | Let the sentence of `merge_other_company` end with the manager for a team lead in one company too. |
| 8 | low, confirmed (picture) | `components/duplicates/duplicate-card.tsx:176` | "Ask a General Manager or an Executive to do this" stands under "Not the same", the only button there, and reads as if that needs a manager. The builder's own point 1. | The builder's wording, as a key of its own: "… to merge them." |
| 9 | low, plausible, not this slice's | `calling-screen.tsx:348` | Load more adds the page without dropping a lead already shown. A lead whose place changes between two pages (a callback falls due) can stand twice. The bell and the chats drop repeats. | The same filter by id. |

**The walk.** A made-up team lead of four companies with a team in each, a caller in each, one caller of two companies, 96 customers with the same names in every company, one customer with four companies and one with two, at 1280 and at 400 px, under All companies. Pictures were opened for customers, duplicates, messages, the inbox (phone), the team's queues, a member's queue, the search while calling, the bell, leads and a merged customer's page; the rest was read as text.

- Customers: 100 rows for 100 relationships, in the database's order, each with its company. On the larger data seven pages gave 350 rows, all different.
- Duplicates: five cards, each naming its companies; the shared customer's has no Merge. A merge, its undo from the customer's page, and "Not the same" all work, and the dialog's counts were right.
- Inbox 12, its badge 12, and 11 after Done; chats 12, newest first over the companies. Both name the company on each row.
- The team's queues and Converting's list name the company. The bell shows the order's and the quote's number; a notice about a customer alone does not name a company, as before.
- **One company failing** (a policy that errors for company 2 alone, removed after): customers, inbox, chats and duplicates each say "Something went wrong on our side" with a reference, and never a short list as if it were all. **One company slow:** the whole page waits for it, up to the 30-second limit, then says the same.
- On the phone the company switcher runs under the search icon, as the builder reported (the shell's).

**Plans and times at volume.** 110,427 relationships, 25,000 customers in each company and a tenth shared, 20 teams in each, 100,332 leads, 20,042 chats, 12,922 inbox items, 10,042 pairs; 25 runs each on 4 processors; p50 / p95 ms on `app_reader`. On `app_user` the 50th percentiles are within about 16 % of these, but for the General Manager's and one company's customer search, 30 % and 18 % slower there; the 95th vary more.

| Read | General Manager, one read | Team lead, one company | Team lead, four | Reads, connections at once |
|---|---|---|---|---|
| Customers, 50 | 103 / 114 | 61 / 71 | 87 / 109 | 5, 4 |
| Customers, "sharma" | 104 / 142 | 132 / 160 | 285 / 325 | 5, 4 |
| Duplicates, 50 | 215 / 240 | 62 / 79 | 160 / 206 | 9, 4 |
| A customer's duplicates | 54 / 79 | 57 / 72 | 74 / 95 | 6, 4 |
| Inbox, 20 | 108 / 124 | 14 / 18 | 25 / 39 | 4, 4 |
| Inbox count | 6 / 10 | 5 / 8 | 9 / 24 | 4, 4 |
| Chats waiting | 308 / 319 | 21 / 27 | 33 / 46 | 4, 4 |
| Team queues | 115 / 123 | 14 / 16 | 30 / 42 | 5, 4 |
| Search while calling | 161 / 187 | 82 / 90 | 118 / 131 | 4, 4 |
| Notices, 20 | 8 / 10 | 9 / 12 | 15 / 22 | 4, 4 |
| Open a file | 25 / 47 | 22 / 23 | 39 / 45 | 4, 4 |

- `EXPLAIN (ANALYZE)` of one company's part: the customers' page reads names off `accounts_name_id_idx` (52 kept, 4,717 passed over, 38 ms); chats use `whatsapp_threads_waiting_idx` with `whatsapp_threads_account_idx`; queues use `opportunities_queue_idx`; no sequential scan of a large table in those plans.
- A lead whose teams hold nothing, 10 or 200 customers each: the list takes 117 to 157 ms at the 50th percentile; the search while calling took 361 / 504 for the teams of 10.
- Ask's six lookups for four companies: 12 to 41 ms.
- **A hundred such people at nine,** each opening six pages with no pause, one process with a pool of ten: 600 pages in 51 s (11.7 a second), against 14 s for team leads of one company and 37 s for General Managers. A page costs 10.3 reads and 788 ms of connection time, against 3 and 210, and 3 and 603. At a steady four pages a second a page takes 97 / 338 ms (one company 51 / 147). That is dearer than a General Manager by a third, and bearable.

**Read and found sound**
- One helper does the splitting (`readAcrossCompanies()`), and each part is a request narrowed by `withRequestContext()`, with the company's own team; no team is passed by hand, no grant widened, no policy or migration touched. Everyone but the affected reader makes one read, held by a test over every seeded role.
- `mergeParts()`: names are ordered by the database, ids and times compare as Postgres does, and a row in two parts is one row.
- Duplicate writes: the scope is worked out before the change and the definer decides again under its locks, so a stale scope can only be refused. Undo of a merge whose kept customer is now shared answers in words (`app.unmerge_customers()` read).
- What a later slice can still get wrong: the guard sees reads and not the scope of a command, and cannot see whether a reason is true (finding 4 is one that is not). A new list is `readAcrossCompanies()` with `mergeParts()`; a record is `companyScope()`; a pair is `customerPairScope()`. DATABASE §4.1 says so.
- The gap the builder names in the dispatch gates and back orders (a role edited to hold both grants) is real by the code and rightly left to their own slice.

**Ran**

| What | Result |
|---|---|
| `pnpm build` | passed |
| `team-lead-across` with its sign-ins, desktop light, desktop dark and phone, outside the Linux image | 28 passed (9 journeys, 19 sign-ins) |
| Domain suites: `team-lead-across`, `reader-parity`, `several-company-reads`, `duplicates` | 93 passed |
| Web suite: `team-lead-across` | 8 passed |

**Not run:** the full security suite, the unit tests, lint, typecheck and `js-budget` (the builder's results are on this same code); every other journey, and the picture baselines; dark mode beyond the journey; a file opened in the browser (the action's test covers it); real calls, and any hosted pooler. Ask was asked one question in the browser, with the stand-in model. The slot's database on 54331 now holds the volume data: make it new before any journey.

### 24-12-2026, seat 3 (lane 828): the check of the fix round

Opus 5.6 at high. The code judged is `b2c2f987a` (the fixes at `d10835879`, the lead's join with fu-teams, and the two test commits after it). This check is pushed on `85e0ae371`, which the lead merged meanwhile: 8 files more (`.gitleaksignore`, three journeys, fu-error-words' run file, three files of `packages/db/src/testing`). None is a read or a screen, and none changes the verdict.

**Verdict: it may merge.** No critical, high or medium finding. Every fix of both reviews does what it says.

| # | Severity | Where | What is wrong | What goes wrong | Fix |
|---|---|---|---|---|---|
| 1 | low, *confirmed* | `packages/domain/tests/security/several-company-reads.ts:240-246`, from the join | The four reads of Teams stand under "The group's own rows, or the company's settings". That is true of `listTeamOptions` alone. `teamsScreen`, `listTeamPeople` and `countOpenLeads` count leads, which a team decides: the fault of seat 2's finding 3 again | An Executive role edited to read leads for a team only: Change roles counts 5 open leads under All companies, and 161 company by company. As seeded the counts are right (236 both ways) | Move the three under "For the roles as seeded", and name them in the guard's own test of that reason |
| 2 | low, *confirmed* | `packages/domain/tests/queries/team-lead-across.test.ts:516` | It adds two companies' counts, and the count stops at 100 | On a database with more than 100 open inbox items in the two companies it fails with nothing wrong (100 against 103, with my rows there). It passes on a new one | `Math.min(sum, INBOX_COUNT_LIMIT)` |
| 3 | low, *confirmed*, as on `main` | `queries/calls/call-queue.ts`, `checkMember()` | A person of another team in the lead's own company is not refused: the queue and the board come back empty | Only an address made by hand leads there: the screen says there are no leads to call. No lead and no name is shown | None needed here |

**The join.** Five conflicts (`actions/agents.ts`, its test, the two workspaces' pages), each settled with both sides kept: `inboxPage()` now serves the inbox and fu-teams' recheck of answered messages through `listInboxAcross()`. Of the reads fu-teams brought, the sizings nobody reviews come with the customer's page, which is narrowed to its company; the sizing panel is always one company; the Tally page's question is about the request alone; Teams is finding 1.

**By data.** 54331, migrated and seeded; 150 made-up customers with 286 relationships in four companies, with their leads, tasks, quotes, orders, chats, inbox suggestions of the kinds about leads and chats, duplicate cards, notices and Ask answers, with equal names and times. 16 people, each made as the app makes them, read through the server actions, for All companies and for each company. The same script then ran on `main`'s code (`4ca005c5c`) and on fu-teams' alone (`9ccd94da9`), put in this worktree's place one after the other, over the same rows and this branch's schema.

| Team lead, All companies | Customers | Each company alone |
|---|---|---|
| of two, a team in each | 144 | 77, 67 |
| of all four | 194 | 77, 67, 27, 23 |
| of two, a team in one | 84 | 77, 7 |
| of two, other teams | 58 | 26, 32 |
| of two, one team with nothing in it | 77 | 77, 0 |
| of two companies, both teams empty | 0 | 0, 0 |

- **The split reads equal the companies put together** for these six: customers (up, down, searched), duplicates, inbox, tasks, notices, chats, leads, quotes, orders, team queues, the search while calling, files, the names an answer cites, Ask's lookups, the customer's page. Each row once, at 100 (50 where that is the most), 1, 3 and 7 to a page, in the order a General Manager's one read gives; tasks, inbox and notices by their own time and id.
- **What differs, each by design:** the lead's own pair across two companies is one more duplicate card (1, 4 and 6 of them); a shared customer's card adds up its companies, right on all 758 sides; `mergeByManager`, and the merge question then answers that it is a manager's, where one company alone gives counts; a notice names a customer read in the other company; a lead of every company may take a group tag off; the search while calling shows 8.
- **The inbox's list and its count agree**, and both are the companies' sum: 92 = 49 + 43. Past 100 the count stops, by its limit (118 listed). With a role edited to act on the whole inbox but do the work for a team only, 68 = 56 + 12.
- **A member's queue and board:** no company named, refused in words for all 27 others; a company named, the company's own answer; a company outside the request, refused; another team, finding 3.
- **A lead in one company who calls in the other** reads only their own under All companies (19 customers, where the companies alone show 77 and 11), exactly as on `main`. That is the brief's settled rule of the narrowest role, not the sum.
- **Everyone else against `main`:** caller, converter, General Manager (three kinds), Executive, accounts, project and store manager, in every view, and the team leads with one company chosen. This slice changes one thing in their answers: a duplicate card carries `mergeByManager: false`. All else that differs from `main` is the same with fu-teams alone: `unreviewedSizings` on a customer's leads, `routedReason` on tasks, and on a drafted reply its chat, when the customer wrote again, and which message it answers.

**The tests can fail.** Each put into the code, seen, and taken out:

| Break | My comparison | The slice's suite |
|---|---|---|
| the split taken out | 126 of 144 customers missing, and more | 25 of 47 fail |
| a double left in | a card twice | not run |
| the count by the inbox's grant alone | 33, where the list has 112 | 1 fails |
| the count without the rule on whose work it is | 100 where the list has 92; 54 where it has 49 | not run |
| a member's queue answered with no company | 27 queues and 27 boards answered | not run |

**The report's open points.** I agree with both reasons. `duplicates.spec.ts` expects no pair in a company that `duplicate-scan.test.ts` writes pairs into, so it needs a database no suite has touched. No picture can be compared without the Linux image, and since the join fu-teams' screens need it as well.

**Ran on `85e0ae371`:** typecheck, 12 of 12, not from the cache; the guard and `team-lead-across`, domain 57 and web 10; lint of the six files the join and its test commits touched and I named, clean. **On `b2c2f987a`:** `reader-parity`, `inbox-rights`, `teams` and `needs-team` passed in a run of 102 whose one failure was finding 2; the units of the touched queries, actions and screens, 19 and 120.

**Not run:** the full security suite, the whole-repository lint, the build, any journey or picture; merges, undos and dismissals (their previews were compared, the web suite makes the changes); suggestions about projects; speed. fu-teams' migrations were not reviewed, and `main`'s code ran on this branch's schema, so a change they make to a row rule would not show in the comparison. The database on 54331 holds my rows and the suites' and must be made new before a journey.
