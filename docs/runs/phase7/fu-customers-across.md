# What a team lead of two companies sees under All companies (follow-up)

| | |
|---|---|
| Branch | `fix/fu-customers-across` on GitHub, from `main`; the build starts by taking `main` in, once the slices under **Needs** are on it |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who sees which customer, across companies |
| Usage | brief drafted on seat 19 (lane 585), Opus 5.6 at high, 23-12-2026 |
| State | being built to the early check on seat 16 (lane 691), Opus 5.6 at high, 23-12-2026 |
| Next step | the early check: the reads of section 1 and the writes of section 3 below the screens |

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

### 23-12-2026, seat 16 (lane 691): early check, in progress

**The base.** Three branches taken in, each by a merge commit, none of their migrations changed but in its number:

| Branch, commit | Merge | Its migrations here |
|---|---|---|
| `fix/fu-money-confirm`, `16adcd644` (holds `main` at `dbef41625`) | `10441a124` | 0429 to 0436, unmoved |
| `fix/fu-shell-search`, `dadfc60f3` | `1fd5fc2b8` | 0429, 0430 to **0437, 0438** |
| `fix/fu-scope-null`, `7586cf696` | `ca8251b31` | 0422 to **0439** |

`fu-scope-null` was taken again at `d9b9805df` (`5bd67e0b3`, its run file alone). `pnpm db:generate` reports no changes. No function or constraint is redefined by two of the three.

**So far (draft):** the reads a to p below the screens, the writes of section 3, the guard, the measured cost and the tests are built and pushed; the full security suite, the build and the JavaScript budget run next.

## Review
