# A team's figures count the work done while a person was in it

| | |
|---|---|
| Branch | `fix/fu-team-day` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B: figures people are measured by ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 12 (lane 738), Opus 5.6 at high, 23-12-2026; the early check built on seat 4 and finished on seat 16, Opus 5.6 at high |
| State | the findings of the review fixed and the three pictures made, 24-12-2026 |
| Next step | the lead reads the fixes and integrates |

## Brief
**The owner, 23-12-2026:** a team's figures and targets count work for the team a person was in on the day they did it, not for the team they are in now. **Needs:** `fix/fu-teams`, which lets an Executive move people between teams.

**The code read:** `origin/fix/fu-teams` at `0496bb65f`. Every `file:line` below is that tip's, found by reading alone: nothing was run for this draft. At that tip its fix round for two reviews (lane 704) is still open, so its text may change. `main` has none of the commands that move a person, so start from a `main` that holds `fix/fu-teams` and check each line again. Migrations are named by the number they have there.

**Skills to load:** `add-table`, `writing-guidelines`.

**In one paragraph.** One read adds up work by team, `teamProgress()`, and it finds the team by who is in it now. Nothing records which team a person was in on a past day. So: one append-only table of team changes, written by one trigger on `user_entity_roles`; one definer that answers a team's figures for a period from it; `teamProgress()` asks that definer; and the leaderboard says who joined or left. A person's own figures, the reports, who sees what, and incentives stay as they are.

### 1. What counts by team today
Searched: the queries and commands of `packages/domain`, Ask's tools, the Chief of Staff, reports and exports, scheduled jobs and alerts, the latest text of every `app` definer, view and policy, and `apps/web` with its workers and prints.

**One read counts by team; four places show it.**

| Where | What it sums | How it finds the team | The day of the work (IST) | What changes |
|---|---|---|---|---|
| `teamProgress()`, `packages/domain/src/queries/sales/targets.ts:255-325` | Calls, qualified leads, orders and kW of the team's callers, against the team's target (:280-289), and ranks the callers (:290-307) | The reader's own team (`teamIn()`, :269), then `teamCallers()` (:233-247): people whose role names the team **now**, are active and hold `calls.log` | `periodBounds()`, midnight to midnight in India | Asks the new definer (point 3) |
| Home of the Sales Team Lead, the meters: `apps/web/src/components/home/sections.tsx:138-147` | Shows the sum | From `teamProgress()` | the same | The figure only |
| Home, the leaderboard: `sections.tsx:171` (cards and table, :233) | Shows and ranks the callers | the same | the same | Figure, and the line "Joined on" or "Left on" (point 4) |
| Ask's lookup `targets_progress`: `packages/domain/src/ai/ask/tools.ts:434-470` | The team's totals this month, and `callers`, the length of the leaderboard (:464) | the same | the same | The totals follow. `callers` must count those in the team now, since the leaderboard will also hold people who left. The tool's description stays word for word |
| Help: `apps/web/help/targets.md:13` | Says how it counts | | | The sentence (point 4) |

**What is wrong today, beyond the move itself:** when a caller moves, their whole period leaves the old team and joins the new one. When a caller is suspended, leaves, or changes to a role that logs no calls, their work leaves the team's total altogether.

**Looked at, and not a team's figure. None of these changes:**

| Where | Why it stays |
|---|---|
| `listTeamQueues()`, `queries/calls/call-queue.ts:529-640` | A work list of now: a row per person, no team sum. Its "calls today" is the person's own (:577-592) |
| Reports and their downloads (`queries/reports/`, `commands/reports/export-report.ts`), Ask's `pipeline_by_stage`, `list_leads`, `list_quotes`, `list_orders` and `sales_this_month` (`tools.ts:218-430`) | None groups by team. A team lead's report adds up the records they may read, which are those of the team now (`queries/reports/shared.ts:60-64`). That is sight; see "For the lead" 1 |
| Home of the General Manager, the Executive and Accounts (`queries/home/home.ts`), the Chief of Staff's note (`ai/chief/facts.ts`) | By company or by person. The outline named the note; it holds no team figure |
| `queries/admin/teams.ts:94-245`, `app.team_work_left()` (0446:147-168) | People and open leads in a team now |
| Attendance, leave, expenses | By `employees.manager_id`, not by team |
| Scheduled jobs, alerts, prints, `/api/v1` | None uses a team's figure |
| `targetsScreen()` (`targets.ts:381-470`) | Lists targets and adds up nothing |

**Row-level policies that use a team for sight** (43 policies on 25 tables name a team or a team-wide permission, `targets_read` at 0127:65 among them) are a different matter. The owner's decision is about figures. A person's open work still follows them into their team as `fix/fu-teams` built it, and their new team lead still reads it.

### 2. Where a person's team on a day is known: nowhere
| Work counted | Its row | Whose it is, and when | Its team |
|---|---|---|---|
| Calls | `calls` | `caller_id`, `started_at` | Not recorded |
| Qualified leads | `activities`, `stage_moved` to the stage keyed `qualified` | `actor_principal_id`, `created_at` | Not recorded |
| Orders | `sales_orders`, not cancelled | `confirmed_by`, `confirmed_at` | Not recorded |
| kW | the sizing of the order's lead | as the order | Not recorded |

`opportunities.team_id` and `account_entities.team_id` are no answer: `app.move_work_to_team()` (0446:64-140) rewrites them when the owner moves. `targets.team_id` is the team when the target was set. `user_entity_roles` holds only now, and its `created_at` is the last save, since `admin.user.role.set` deletes and writes the rows again at each save (`packages/domain/src/commands/admin/set-user-roles.ts`).

**The record (lead to confirm):** a new table, `team_membership_changes`, in `packages/db/src/schema/team-memberships.ts`. A row says "from this moment this person is in this team, or in none".

| Column | Kind |
|---|---|
| `id` | `uuid`, primary key |
| `entity_id` | `smallint not null`, to `entities` |
| `user_id` | `uuid not null`, to `users` |
| `team_id` | `uuid null`, to `teams`; empty means in no team |
| `from_at` | `timestamptz not null` |
| `changed_by` | `uuid null`, to `principals`; empty for a seed or the migration |

- **Unique** `(entity_id, user_id, from_at)`. **Index** `(entity_id, team_id, from_at)`, and one on each foreign key that a filter or join uses.
- **A stay runs from its row to the person's next row in that company.** So two stays cannot overlap and exactly one is open, without a constraint that could be got wrong, and no row is ever changed. The trigger `app.raise_append_only()` (0006:5) refuses update and delete.
- **Who reads:** row-level security enabled and forced; one read policy, the company in the request and `admin.users.write:all`. A team lead reads no row, so learns of no other team from it. No request role writes it.

| Other ways | Why not |
|---|---|
| Rows with a start and an end, and an exclusion constraint | A change must update the open row, so it is not append-only, and a save that deletes and rewrites the role would cut a stay in two |
| The team stamped on each call, stage move and order | Three tables (one of them the timeline) and every path that writes them, imports and provider calls included, for the same answer |
| The audit trail | It holds the team only since `fix/fu-teams`, as JSON, and is read with `audit.read` alone. It is evidence, not a source for figures |

**The one writer (lead to confirm): a trigger on `user_entity_roles`,** after insert, update of `team_id`, `entity_id` or `user_id`, and delete, `security definer`, `search_path = ''`. It is a constraint trigger, `deferrable initially deferred` (0074:96 is the pattern), so it runs once the whole save is done. A trigger and not the commands, because the invitation and Change roles share `commands/admin/shared.ts:233`, while the first Executive (`packages/db/src/bootstrap.ts:47`), the seeds and the tests write in SQL. For the person and company of the changed row it:
1. returns when the person no longer exists in `users` (the fixtures remove people);
2. takes the lock `app.move_work_to_team()` takes, `pg_advisory_xact_lock` on `team-of:<company>:<person>` (0446), then reads the person's team now and their latest row;
3. writes a row only when the two differ, or when there is none yet; no role in the company reads as no team;
4. dates it `clock_timestamp()`, read under the lock, and always later than the latest row. Not `now()`: that is the start of the transaction, so of two changes that waited for each other the second could be dated first.

| What happens | What is written |
|---|---|
| An invitation | The first row, with the team or with none |
| Change roles, another team | One row |
| Change roles, same team (the role rows are deleted and written again) | Nothing |
| A company's role taken away | A row with no team |
| Suspended, or somebody who left | Nothing: the role row stays, and there is no new work to count |
| A team renamed or archived | Nothing: a team is archived only when empty (0444), and keeps its past |
| A person of two companies | A row for each company on its own |

**The start (lead to confirm).** The outline says that days before the record began count as today. Read so:
- The migration writes one row for each role that exists, with its team or none, dated `-infinity`.
- **A person's first row in a company also covers everything before it.** So work done before the record began counts for the team they were in when it began, and stays there when they move later. It does not mean "the team at the time of reading": the past would then move again at each change.
- The first row of somebody invited later keeps its real moment, so the page can say "Joined on".
- `-infinity` never leaves the database: it reads as no joining date.
- Nothing is deployed, so on production the record begins with each person's first role.

### 3. The rule in one place
**In words:** a piece of work counts for the team its person was in at the moment of the work, `[from_at, next from_at)`, and for no team when they were in none. The moments are those of point 2's table. A call that began before the change counts for the old team, though it was saved after.

**Built as three functions, in the custom migration:**
1. `app.team_stays(entity, from, to)`: each person's stays that touch the period. A helper no request role may run.
2. `app.team_actuals_figures(entity, team, from, to)`: for each person in that team during the period, the four figures of the work done in it, and when they joined and left. An empty team answers the work of those in no team. A helper no request role may run; the tests call it.
3. `app.team_actuals(entity, team, from, to)`: the definer the application calls. It refuses an agent, a system principal, a company outside the request, an empty team and a team of another company. A holder of `sales.targets.write:team` gets their own team alone (`app.team_id()`); a holder at company scope or wider any team of the company. Grants to `app_user` and `app_reader`, as `app.target_actuals()` has.

**The meaning of the work does not change** (0357:180-245). Orders and kW come from `app.target_counted_orders()`, which already answers each order with its moment. Calls and qualified leads are counted again with the same conditions. Leave `app.target_actuals_figures()` and `app.target_counted_orders()` as they are: `app.incentive_actuals()` pays from them (0357:389-407). A test holds the two countings together (early check, 8).
- **A lead qualified twice by one person in a period** counts once, for the team of the first time. kW counts on the person's first counted order of that lead in the period, as today. So a person's parts add up to their own figure.
- **kW** is added unrounded and rounded to two decimals once, at each figure shown. Today the team adds figures already rounded, so a team's kW can differ from today's by a hundredth or so.

**What `teamProgress()` does with it:**
- **The team's sum** is all the work done in the team in the period, whoever did it and whether or not they still log calls, are active or are in it.
- **The leaderboard (lead to confirm)** lists the callers in the team now, as today, and everyone else with work counted for the team in the period. Each row shows the work done **in this team**, so the rows add up to the sum.
- **A caller's own target (lead to confirm)** stays beside the figure of somebody in the team now, with "Joined on" to explain a low share. Somebody who left shows figures and no target: their target is their new team lead's to read (`targets_read`).
- **The 200 limit** (`MAX_CALLERS`, :30) stays for the callers listed. The sum must not be cut by it.
- `app.target_actuals()` is then asked for the person alone. **Take its team branch out (lead to confirm):** today a new team lead reads a joiner's whole period through it (0357:266-277), work of a team they do not lead.

**What stays:**
- **A person's own figure and target:** `myProgress()` (:196-225) and `homeCaller()`, across every team they were in.
- **Who is credited between two people:** whoever logged the call, moved the lead or confirmed the order, not the lead's owner, also after a handover. Not touched.
- **A team's target (lead to confirm):** it belongs to the team, and does not follow people or change when somebody moves. A caller's own target follows the caller, as today (`app.target_caller_in_team()`, 0127:24).
- **An archived team** keeps its figures. Nobody leads it, so only a holder at company scope can ask for them, and no screen does yet.

**Incentives are paid, and are not changed.** They count by person and by the caller's monthly target alone (`app.incentive_close_facts()`, 0357:423-472). A team touches them in two places: a caller's target can be set only while they are in a team (`packages/domain/src/commands/sales/set-target.ts:77-81`), so somebody in no team can earn nothing by a target; and `app.incentive_payees()` (0357:1106) uses the team to decide who sees a partner's whole number. See "For the lead" 2.

### 4. What people read
**Help,** `apps/web/help/targets.md:13`. This goes: "A team's progress counts the work of the people who are in it now, so a caller's calls move with them to a new team." In its place: "A team's progress counts the work people did while they were in it. When a caller changes team, their earlier work stays with the old team, and their work from that moment counts for the new one."

**The page of a team's figures** is Home of the Sales Team Lead; there is no other. The line stands under the person's name in the leaderboard, in the table and on the phone's cards, in the muted small text the section already uses. New keys under `home.lead` in `en.json`:

| When | Words |
|---|---|
| Came within the period, still there | Joined on {date} |
| There at some time in the period, gone now | Left on {date} |
| Both within the period | In the team from {from} to {to} |
| Left and came back within the period | Came back on {date} |

- Under the team's name, when any row has such a line: "Each person's figures here are for the time they were in this team."
- `leaderboardCaption` and `noCallers` stay true. The words of Change roles on open work (`users.rolesField.note.moves`) are about what moves, and stay.
- `LeaderboardRowDto` (`packages/contracts/src/commands/sales/targets.ts:156-163`) gains the moments joined and left, empty when outside the period, and whether the person is in the team now. `MyProgressDto` does not change.

### Reads and their cost
No time below is a promise: each is **to be measured** at the early check.

| Read | Rows | Indexes it can use today | Added |
|---|---|---|---|
| Stays of a team in a period | People of the company times their changes: hundreds to a few thousand | none, a new table | The unique key and the team's index above |
| Calls | A team's calls in the period: 30,000 a company in the spike | `calls_caller_started_idx` | A join to the stay by moment |
| Qualified | 4,000 stage moves in the spike | `activities_stage_actor_idx` | the same |
| Orders and kW | 3,000 orders in the spike | `sales_orders_confirmed_by_idx` | the same, on `confirmed_at` |

- **No new index on the work tables is expected.** Find the team's people first, then their work by person and moment: a plan that reads the company's calls whole is wrong.
- **For comparison,** R1 recorded `app.target_actuals()` for 25 callers at 3.9 ms for today and 15.8 ms for the month (`docs/runs/phase1/r1-targets.md:64-75`).
- **Measure** by extending `packages/domain/tests/spike/targets-explain.ts` (`pnpm --filter @shakti/domain spike:targets`): its rows, and 40 teams, 700 people and five changes a person in the year. `EXPLAIN (ANALYZE, BUFFERS)` for a day, a week and a month, as a team lead and as an Executive; the whole `teamProgress()` before and after; and the trigger's own time in a role change (`team-move-explain.ts` measures that command). The spike writes past the triggers, so it must write the changes itself. The bar is 300 ms at the 95th percentile (NFR-01).

### Early check (Tier B)
Points 1 to 3 with their tests and plans, before any copy or screen. Then stop and report. Commit the tests first and show which fail: "Today" below is read from the code, not run. New files: **D** is `packages/domain/tests/commands/team-day.test.ts`, **S** is `packages/db/tests/security/team-membership.test.ts`.

| # | Case | File | Today |
|---|---|---|---|
| 1 | A move in the middle of a month: each team keeps its own days, for day, week and month | D | fails |
| 2 | A move in the middle of a day: a call a second before and one a second after; a call begun before and saved after | D | fails |
| 3 | Two moves in a day, back to the first team included; and two saves at once, dated in the order they were saved | D | fails |
| 4 | Somebody suspended, gone, or whose role no longer logs calls still counts for their days | D | fails |
| 5 | A team archived since keeps its figures, for an Executive through the definer | S | fails (no definer) |
| 6 | A person of two companies: a move in one changes nothing in the other | D | passes; keep it |
| 7 | Work before the first row counts for the first row's team, before and after a later move | D | fails |
| 8 | **The sums:** every team and "no team" added up equal `app.target_actuals_figures()` over every person of the company, for a day of a change, a month with several, two companies, an archived team, a lead qualified in both teams, a cancelled order | S | fails (no definer) |
| 9 | The new team lead reads none of a joiner's earlier work as a figure, by `teamProgress()`, `app.team_actuals()` and `app.target_actuals()`; the old one reads their days in the team and none after | D, S | fails |
| 10 | A person's own figure is the same before and after a move | D | passes; keep it |
| 11 | An incentive close gives the same amounts with and without moves | `packages/domain/tests/commands/incentives.test.ts` | passes; keep it |
| 12 | The writer: each row of point 2's table of what is written, and nothing for a save that changes nothing | D | fails |

**What the new table needs** ([AGENTS §6](../../../AGENTS.md#6-database-changes)):
- `ENTITY_TABLES` in `packages/db/src/testing/index.ts:411`; a row per company in `entity-matrix-fixture.ts`; its rule in `role-entity-matrix.test.ts` (Executive alone).
- `grants.test.ts`: `NARROWER` with no insert and no update; the select grant to `app_reader`; the definer in the list of what the reader may run (beside :866).
- `shared-writes.ts:221`: the trigger function writes the table, in the role's own company.
- `PRIVACY_COVERAGE` (`packages/contracts/src/privacy/coverage.ts`): `staffRecord()`, as `user_entity_roles`; its row in `privacy-subjects.ts`.
- S also proves: update and delete refused; a direct insert refused; each definer refused to an agent, a system principal, a caller, a team lead of another team, another company, and a request with no context; the two helpers refused to every request role.

**Traps found while reading:**
- **`targets.test.ts:39` takes its `NOW` when the file loads,** before its people are made, and logs their calls at `NOW`. "The first row covers what came before" keeps those tests as they are.
- **`targets.test.ts:442-444`** expects a mover with no work in the old team to be off the old leaderboard. The rule above keeps it true. Do not loosen it.
- **The seed of the journeys** makes a person with no team and adds the team in a second transaction (`apps/web/e2e/setup/seed.ts:232`, :782, :800, :879), and logs their calls at 10 AM today (:367). The new record would put those calls in no team on a seed that runs later in the day. Give the team when the role is written.
- **Fixtures that delete people or teams** meet the new foreign keys: clear the person's changes first, as `entity-matrix-fixture.ts:555` does for `targets` (also `catalogue-fixture.ts:110-113`, `packages/db/tests/fixtures/crm.ts:99`, and any suite that then fails).
- **A write under `session_replication_role = replica`** records nothing.
- Tests that need dated changes write them through one new helper in `packages/db/src/testing`, never by changing the clock of the trigger.

### Files you own
- `packages/db/src/schema/team-memberships.ts` (new) and its line in `schema/index.ts`; the generated and the custom migration.
- `packages/domain/src/queries/sales/targets.ts`: `teamCallers()`, `teamProgress()` and what they need.
- `packages/contracts/src/commands/sales/targets.ts`: `LeaderboardRowDto` alone.
- `packages/domain/src/ai/ask/tools.ts`: line 464 alone, never a description or a prompt.
- `apps/web/src/components/home/sections.tsx`: `LeadSection`, `Leaderboard`, `LeaderboardTable`; the new `home.lead` keys of `apps/web/messages/en.json`; `apps/web/help/targets.md`.
- Tests: D and S; the parts of `targets.test.ts`, `packages/db/tests/security/targets.test.ts`, `reader-parity.test.ts`, `ask.test.ts` and `apps/web/e2e/targets.spec.ts` that meet the change; the testing lists above; the seed's team lines; `targets-explain.ts`.
- **Documents:** DATABASE (the new table and functions, and the rows of `app.target_actuals`, `user_entity_roles` and `targets`); SECURITY, the lines on targets; PRD TEL-06, one line for the rule; `docs/03-roadmap-appendix/phase1.md` §9, "Built (R1)"; TESTING §1's list of spikes if its text changes; `docs/data` by `pnpm db:docs`; `docs/13-client-packs/uat/sales-team-lead.md` steps 1 and 2, only if a word is no longer true.

### Do not touch
| What | Whose |
|---|---|
| The Teams page, the invitation, Change roles, `packages/domain/src/commands/admin/`, `app.move_work_to_team()` and the triggers of 0444 and 0446 | `fix/fu-teams`, then `feat/vs-settings` |
| Incentives: `app.incentive_*`, `app.target_actuals_figures()`, `app.target_counted_orders()`, `commands/hr/incentives-close.ts` | nobody's without the owner's word |
| Reports and `queries/reports/` | `feat/vs-insight` |
| The Targets page, `components/targets`, `actions/targets.ts`, `targetsScreen()` | `feat/vs-insight` |
| The rest of Home, `queries/home/`, `listTeamQueues()` | `feat/vs-home` |
| Every policy that uses a team for sight | not in this slice |

### Built beside you
**Needs:** `fix/fu-teams` on `main`. **Should merge before (lead to confirm)** the two slices below that redraw what it feeds.

| Branch, as read | Where it meets this slice |
|---|---|
| `feat/vs-insight`, `2cb78807c` | Owns `queries/sales/targets.ts` in its Part 1, and `help/targets.md`. Its point 9 draws "what was done" for each person and says `teamProgress` must not change what it returns. A team lead's grid must take a person's figure from `app.team_actuals()` |
| `feat/vs-home`, `22b2a3cf8` | Redraws the team lead's Home (its point 11) from `teamProgress()`. It must carry the lines of point 4 |
| `feat/vs-settings`, `540100431` | Takes over the Teams page and Change roles. The trigger works whatever the screen |
| `feat/vs-leads`, `525a8918f` | Reads `teamProgress()` for Calling's team and changes nothing of it |
| `feat/vs-shared` `5272a293e`, `feat/vs-settings-people` `3157f4b87` | Do not meet it: open leads now, and incentives by person |

### Size
One lane to the early check, one for the screen and `done`. **If it grows, cut here:** points 1 to 3 with the help's sentence are whole by themselves and may merge alone; the "Joined on" lines then go into `feat/vs-home`, with the DTO's moments already there. Never cut the table from the figures.

### Review checklist
- The sum of the teams and of those in no team equals the company's, for a day of a change, a month with several, a person of two companies, a team archived since.
- No team lead reads a person's work of a team they do not lead.
- Incentives, which are paid, are named and not changed without the lead's word.
- A person's own figure and own target are the same before and after.
- Nothing but the trigger writes the record; no row is changed or deleted; two saves at once leave it in the order they were saved; a save that changes nothing writes nothing.
- No page answers a team's figure in another way: search again for new callers since this draft.
- The new table stands in every list of AGENTS §6, and the definers refuse whom they must.
- The plans are recorded at the volumes named, and no work table is read whole.
- No existing test was loosened. The words are final, plain English.

### For the lead
Each with what the draft recommends. 1 to 3 change or may change what people are measured by.
1. **A team lead's reports (for the owner).** The decision reads "a team's figures". A team lead's report adds up the records they may read today, so past leads and orders come and go with a person's move, and the same month can differ from Home. **Recommend: leave it.** The help says a report counts the records you can see, and changing it means showing a team lead records that are no longer theirs. If the owner means reports too, that is a slice of its own.
2. **Incentives (for the owner).** Nothing is paid by team. A person in no team can have no target, so earns nothing by one. **Recommend: leave it, and ask.**
3. **A team's target** belongs to the team and does not change when somebody moves in the middle of a period. **Recommend: yes;** the team lead sets another if they wish.
4. **The record:** a table of changes, not of stays with an end, and not a team on each piece of work. **Recommend: as drafted.**
5. **The writer:** one deferred trigger, not the commands. **Recommend: as drafted.** Writes go through commands (CLAUDE.md, "One command layer"); this is the record of one, written as the history of a price is.
6. **Before the record began:** the team at the moment the record begins, fixed from then on; a person's first row covers what came before it. **Recommend: as drafted.** The other reading, the team of the day of reading, moves the past again.
7. **Who is on the leaderboard:** the callers of now, and those who left with work to show. Somebody who left with none is not listed. **Recommend: as drafted;** listing them too needs a change to `targets.test.ts:444`.
8. **A joiner's own target** stands whole beside a part of the period. **Recommend: keep it, with "Joined on";** a share of the target would be a number nobody set.
9. **`app.target_actuals()` loses its team branch.** **Recommend: yes.** It changes what the tests at `packages/db/tests/security/targets.test.ts:335-475` expect of a team lead, to a stricter answer, and `feat/vs-insight` must know.
10. **The order:** this slice before `feat/vs-insight` and `feat/vs-home`. **Recommend: yes.** Its file is in `feat/vs-insight`'s list.
11. **Who reads the record:** the Executive alone, though no screen shows it. **Recommend: as drafted,** since the suites hold every company table to a read rule.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-team-day <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-team-day blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, the lead's answers

Every mark (lead to confirm) stands as recommended: the table of changes, the one trigger that writes it, the first row that covers what came before, the leaderboard with who joined and left, a caller's own target beside them, the team branch taken out of `app.target_actuals()`, and a team's target that stays with the team. Where "For the lead" asks: a report stays what its reader may read, and the help says in one sentence that a report follows the records and the page follows the days; incentives are paid and do not change here. The build opens when `fix/fu-teams` has reported its preparation; Tier B with two reviews, since people are measured by it.

### 24-12-2026, early check, seat 16

Points 1 to 3 are built with their tests and plans; no screen and no copy yet. Built by seat 4 (lanes 751 and 756), read again, corrected and checked here (lane 793), all on Opus 5.6 at high. Skills: `add-table`, `writing-guidelines` (its rules were not fetched: they live on a site outside the package registries).

**Kept from seat 4:** the table `team_membership_changes` and migrations 0451 and 0452 (the record, the deferred trigger `app.record_team_change()`, `app.team_stays()`, `app.team_actuals_figures()`, `app.team_actuals()`, and `app.target_actuals()` without its team branch); `teamProgress()` on the new definer; `LeaderboardRowDto` with `inTeam`, `joinedAt` and `leftAt`; Ask's `callers`, the callers of now; the lists of AGENTS §6; the journeys' seed, which gives the team with the role; the documents.

**Changed here:**
- `packages/domain/tests/spike/team-move-explain.ts` of `fix/fu-teams` had been lost: this slice's script had the same name and the merge kept ours alone. Theirs is back word for word; ours is `team-day-explain.ts`.
- `app_user` no longer has execute on the trigger function, and the test asks about it too: its title said "no request role" and it left `app_user` out.
- Two rules of the writer were not held by any test: dating by `clock_timestamp()` and taking the person's lock could each be taken out with every test green. One new check and one new test hold them.
- One lint error in the plans' script; the row of `user_entity_roles` in DATABASE, with the dictionary generated again.

**Seen to fail without the change.** With the queries, the DTO and `app.target_actuals()` of `fix/fu-teams` put back (then restored, and the restored function compared equal), `team-day.test.ts` had 12 of 19 fail:
- Nine on the figures or on who is listed: cases 1, 2, 3, 4, 7 and 9, the lead qualified twice, the kW rounded once, the leaderboard's rows.
- Ask's test on its figure.
- Two only because the DTO had no dates: "a person of two companies" (case 6) and "no joining date". Their figures were right before, as the brief says of case 6.
- The seven that passed: case 10, and the six on the writer, which the migration brings. Case 11 is in `incentives.test.ts`, passes, and was not run without the change.

Eleven changes, each made alone to a function and then taken back, are each caught by a test: the writer dated by `now()`, without its lock, writing the same team again, blind to a role taken away; the first row not covering what came before; the end of a stay counted twice; a lead counted for each time it was qualified; and `app.team_actuals()` answering an agent, a system principal, any team lead, or a team of another company.

**The twelve cases:** 1 to 4, 6, 7, 9, 10 and 12 in `packages/domain/tests/commands/team-day.test.ts` (20 tests); 5, 8 and 9 in `packages/db/tests/security/team-membership.test.ts` (10 tests); 9 also in `targets.test.ts` of the db suite; 11 in `incentives.test.ts`.

**Checks:**

| Check | Result |
|---|---|
| Full security suite on its own fresh database (54340), run on commit `39623e023` | rc=0 at 00:08:44, INTEGRATION PARTIAL: db 3,869 passed in 119 files, domain 3,149 in 199, web 833 passed and 3 skipped in 75; `db:verify` rc=0 |
| After that commit | Two empty commits, this report, and the plans' script (its comment and one table name; format, lint and typecheck run again), which no suite runs |
| `pnpm typecheck` | rc=0 |
| Lint of `packages/db`, `packages/contracts`, `apps/web/e2e`, `apps/web/src/components/home` | rc=0 |
| Lint of `packages/domain` | One error, corrected; the two folders and files changed since are clean. The whole folder was not run a second time |
| Unit tests, forced | contracts 382, db 240, domain 4,402, web 2,793 passed and 1 skipped |
| `pnpm format:check`, `pnpm copy-lint`, `db:generate` and `db:docs` with nothing to write | rc=0 |
| `check-doc-links.py` | rc=1 before this report: nothing named `docs/runs/phase7/vs-kit.md`, which came with `fix/fu-teams`. It passes now only because this line names that file |
| 0451 and 0452 over a database that stood at 0450 with three roles | Three rows dated `-infinity`, each with its team or none |
| The journeys' seed, twice | Both pass; the second adds no row to the record, and the calls of today count for both teams |

**Plans** (`team-day-explain.ts`: 40 teams, 700 people with five changes each, 840,000 calls and 168,000 stage moves in 60 days, 21,000 orders; 40 runs, warm):

| Period | `teamProgress()` p95 | `app.team_actuals()` p95 | The same count by the team of now, p95 |
|---|---|---|---|
| Day | 15.1 ms | 10.4 ms | 2.6 ms |
| Week | 18.4 ms | 12.4 ms | 4.0 ms |
| Month | 30.2 ms | 22.7 ms | 11.8 ms |

- The first read of the month, partly from disk, took 43.8 ms. The trigger adds 0.4 ms at p95 to a change of team (4.1 ms the first time). All are far under 300 ms.
- **No work table is read whole.** The plans inside the definer, for a month, by `auto_explain`: `calls_caller_started_idx`; the index on actor and time of each part of `activities`; `sales_orders_confirmed_by_idx`; `sizings_opportunity_kind_latest_idx`.
- The record itself is read for the whole company, by its unique key, twice a read: 4,002 rows, about 2.5 ms each. `team_membership_changes_team_idx`, which the brief asked for, is not used by these reads; it serves the foreign key to `teams`.
- `teamProgress()` as a whole was not timed before the change: the last column is its counting alone.

**Not run:** any journey, `pnpm build`, the JavaScript budget and screenshots (the screen is the next stage); `spike:targets`, whose two labels changed; gitleaks, which CI runs.

**For the lead:**
- **Migration numbers clash with `main`,** which holds other migrations as 0447 to 0451 (`0451_fu_joined_customers_rls` from #474 against our `0451_fu_team_day`; 0447 to 0450 against those of `fix/fu-teams`). Several open branches also use 0452 and later. `main`'s five redefine no function of this slice. DATABASE names 0451 and 0452 and follows the renumbering, as does the dictionary.
- **The database on 54332 now holds the plans' volume.** The next lane needs a fresh one before any journey.
- **The help still says the old rule** (`apps/web/help/targets.md:13`), and Home lists people who left without saying so, until point 4 is built. The branch should not merge before that, or at least not without the help's sentence.
- `sections.test.tsx` (seat 4) tests sentences `fix/fu-teams` wrote for somebody in no team. It passes and is not one of this brief's points; kept.

**Decisions the brief did not settle:**
- A person in the team now whose role logs no calls is listed when they have work, with `inTeam` false and no `leftAt`; the screen must not say they left.
- Of somebody who came more than once and is gone, only the last way out is given.
- In a team of more than 200 callers, one beyond the 200 who has work would read `inTeam` false. The sum is right.

### 24-12-2026, the lead's answers to the early check

Approved: the record, its writer and the definers stand; the three decisions too. Go straight on with point 4: the screens, the copy and the help. `fix/fu-teams` now stands on today's `main` with the settings, the public pages and the error sentences (migrations 0455 to 0458): take its tip in, and number after it. A failure's sentence comes from `useSayError()` and `useErrorWords()` now, never from `useTranslations('errors')`.

### 24-12-2026, done, seat 16

Point 4 is built, on `fix/fu-teams` at `5c0bdc0e6` (lane 829, Opus 5.6 at high).

**The merge.** The migrations are now `0459_fu_team_day` and `0460_fu_team_day_rls`, with their SQL unchanged. The branch still held those of `fix/fu-teams` under their old numbers, so the renumbering first moved them as this slice's; they are equal word for word to 0455 to 0458, and were left out of a second run. No later migration redefines a function of 0460. No file of either side was lost: against the tip only this slice's own files differ, and `team-move-explain.ts` and `team-day-explain.ts` both stand.

**Built:**
- **Home of the Sales Team Lead** (`apps/web/src/components/home/sections.tsx`, `teamStay()` in `apps/web/src/screens/home.ts`): under a name, on the cards and in the table, "Joined on", "Left on", "In the team from … to …" or "Came back on", with the date in India; and under the team's name, once, "Each person's figures here are for the time they were in this team."
- **Help** (`apps/web/help/targets.md`): the brief's sentence, and one that says a report follows the records you can see now and Home follows the days.
- **Journeys:** a new one in `targets.spec.ts`, as a team lead of their own (`teamDayLead`, `e2e/setup/team-day.ts`), with the five kinds of person, their calls and the lines. The seed dates every other team since long before, or every page would say that all had joined today.
- **Documents:** PRD (TEL-06's acceptance), `phase1.md` §9, TESTING §5, the new numbers in DATABASE and the dictionary.
- **Tests:** 4 for `teamStay()` and 2 for the page, beside the 2 of seat 4.

**Checks:**

| Check | Result |
|---|---|
| Full security suite on its own fresh database (54340), on `f74252700` | rc=0 at 02:07:18, INTEGRATION PARTIAL: db 3,920 passed in 122 files, domain 3,403 in 206, web 862 passed and 3 skipped in 77; `db:verify` rc=0. After it only empty commits and this report |
| `pnpm typecheck`; lint of `packages/domain`, `packages/db`, `packages/contracts`, `apps/web/e2e`, `components/home`, `screens` | rc=0 |
| Unit tests of every package, forced | rc=0: domain 4,426, web 3,044 and 1 skipped, contracts 382, db 240, ui 253, tokens 209, tally-connector 148 and 1 skipped, voice-agent 71, voice 51, copy-lint 20 |
| `pnpm build`, `js-budget`, `copy-lint`, `format:check`; `db:docs` and `db:generate` with nothing to write | rc=0 |
| Journeys on the fresh database (54332), desktop light, dark and phone, pictures not compared: `targets`, `teams`, `calling`, `handover`, `help` | 151 passed, 4 skipped by `help.spec.ts` itself. The 151 hold the sign-ins and 3 runs of a throwaway spec that only took a picture |
| `check-doc-links.py` | rc=1: `docs/runs/phase7/fu-label-files.md` names a branch (status-23-12) that the script takes for a missing file. It came with `fix/fu-teams` |

**Two things the lead must do or know:**
- **`home-team-changed` has no baseline** in any project, so CI fails until the Linux image makes the three. With this VM's own browser every existing picture of `targets.spec.ts` and `teams.spec.ts` differs; each has the same size as its baseline, and the one looked at (`home-team-lead`, light) differs only in how letters are drawn. No existing baseline is expected to change; the image must confirm it.
- **`teams.spec.ts` fails on this branch as it stands:** its first sign-in waits for a sentence the public pages replaced. `fix/fu-teams` has corrected it since `5c0bdc0e6`. The journeys above ran with that corrected file, which was not committed here; taking the tip in again brings it.

**Not run:** the comparison of pictures in the Linux image, the other journeys, Lighthouse, gitleaks. The plans at size were not measured again after the merge; the SQL they measured is the same.

**Decisions the brief did not settle:**
- Somebody who came and left on one day reads "In the team on {date}", since "from" and "to" the same day says it badly.
- The line reads only the two dates, never `inTeam`: somebody in the team whose role logs no calls is not said to have left.
- The acceptance sheet of the Sales Team Lead is unchanged: its two steps are still true.

### 24-12-2026, the lead

Approved as built, the wording for one day too. The tip of `fix/fu-teams` holds the corrected journey: take it in. Then the three pictures `home-team-changed` with `e2e:snap` in the Linux image on a fresh database, each opened; every other picture is GitHub's to compare. One review follows, by seat 20.

### 24-12-2026, fixes, seat 16

The one fix round (lane 854, Opus 5.6 at high): the three findings of seat 20, and the three pictures `home-team-changed`.

**Finding 1, a role saved while the migration runs.** `0460_fu_team_day_rls` locks `user_entity_roles` in share row exclusive mode before it copies the roles. It is the lock that making the trigger takes a few statements later, so the migration's own steps ask for no stronger one.
- Proved with the migrator's own run and role on a new database that stood at 0458, with a change of team held open across 0459 and 0460. Without the lock the migration waited only at the trigger, and the record named the old team beside a role that named the new one: one person wrong. With it the migration waited before the copy, and the record was right: none wrong.
- **A deadlock is possible, with the lock and without it.** Change roles writes the roles and then the person's row in `users`, which the foreign keys of 0459 have locked by then. Postgres then stops one of the two: in both runs it stopped the migration, which was taken back whole while the save stood, and has to be run again. No order of locks avoids it, since an invitation writes the same two tables the other way round. Nothing is deployed, so nobody meets it today.

**Finding 2, a word why.** Beside a name on the leaderboard, on the cards and in the table, for somebody who is in the team now:

| Who | Words |
|---|---|
| A caller with no target for the period shown | No target set |
| Somebody suspended, or marked as left, or invited and not yet signed in, their role still in the team | Can't sign in now, so no target is shown |
| Somebody whose role logs no calls | Doesn't log calls now, so no target is shown |

- Somebody who has left the team has only "Left on"; somebody with a target has no word.
- `LeaderboardRowDto` gains `whyNoTarget`; one more read in `teamProgress()` answers it for the people listed who are no callers of the team.
- The comment of `teamProgress()` says whose target belongs to another team, and the hidden caption reads "Work done in your team, ranked by Calls for This month, with the targets of those who call for it now". PRD (TEL-06) and `phase1.md` §9 name the word.
- Seen to fail before: one test in `team-day.test.ts` (eight people, day and month) and two in `sections.test.tsx`, with the exact row of the mover's test.

**Finding 3.** `apps/web/help/admin-users.md`, where people are invited: "Choose a person's team when you invite them. A team's figures count only the work done while a person was in it, so the days worked in no team, or in the wrong one, can't be moved later."

**The pictures.** Made in the Linux image, each project on a fresh database, each opened, then compared on fresh ones.
- The line of the dates is now an item of its own under the name, so `snap()` gives it one fixed width and cuts what runs past it, as it does for every other changing value. No part of a date stands uncovered and the names stay in sight. The journey still reads the words and dates as text, and also who has "No target set" and who does not. No tolerance was raised and no other picture changed.
- The seed now marks the five people of that team as signed in. They stood as invited, so they were no callers of the team, and the page would have said of each that they can't sign in.
- **The masked "Queues of your team" keeps its height at any hour and on any day:** it has one row for each active caller of the team, also with nothing to do, and the seed alone puts people there. Asked on the seeded database for 03:00, a Sunday, 1 January at 00:10 and 22:00 and a Monday: the same four people each time, every count one digit. It is taller than in lane 841's pictures because those four now count as signed in, not one.

**Checks:**

| Check | Result |
|---|---|
| Full security suite on its own fresh database (54340), on `0ea9e19ff` | rc=0 at 08:05:11, INTEGRATION PARTIAL: db 3,920 passed in 122 files, domain 3,404 in 206, web 862 passed and 3 skipped in 77; `db:verify` rc=0. After it only this report |
| `pnpm typecheck`, `format:check`, `copy-lint`, `build`, `js-budget`; `db:generate` and `db:docs` with nothing to write | rc=0 |
| Lint of `packages/contracts`, `packages/domain`, `packages/db`, `apps/web/e2e`, `components/home`, `screens` | rc=0 |
| Unit tests | contracts 382, db 240, domain 4,426, web 3,046 passed and 1 skipped |
| `targets.spec.ts` in the Linux image with the pictures compared, a fresh database each | 34 passed on desktop light, 34 on desktop dark, 34 on the phone (20 of each are the sign-ins) |
| `teams.spec.ts` and `admin.spec.ts` in the same image, desktop light | 30 passed, the 20 sign-ins among them |
| `check-doc-links.py` | rc=1 for the same one name as in the last report, in `fu-label-files.md`, which came with `fix/fu-teams` |
| `team-day-explain.ts` at its size, the new read included | `teamProgress()` p95: a day 15.0 ms, a week 19.6 ms, a month 28.7 ms |

**Not run:** the other journeys with their pictures, Lighthouse, gitleaks (CI runs them).

**Decisions the review did not settle:**
- "Can't sign in now" and not "Suspended": a team lead may not read more of somebody's account than whether they can sign in, and somebody marked as left or invited can't either. Telling them apart would need a new function of the database.
- Who is both suspended and in a role that logs no calls reads "Can't sign in now".
- "No target set" is said for the period shown: a caller with a target for the day alone reads it on the month.

## Review

### 24-12-2026, seat 20 (lane 842), Opus 5.6 at high

**Verdict: yes, it may go to the merge, once the three pictures `home-team-changed` of seat 16 are in** (without them GitHub's journeys fail). Nothing High or Medium. Reviewed at `10c1ba2f5`. The tip of `fix/fu-teams` that seat 16 took in changed one line of `teams.spec.ts` and two pictures of `agents.spec.ts`, and no file of this slice.

**Findings**

| # | Severity | Where | What goes wrong, for whom | How confirmed | Smallest fix |
|---|---|---|---|---|---|
| 1 | Low | `packages/db/migrations/0460_fu_team_day_rls.sql:29-30` | A role saved while the migration runs is not recorded: the rows are copied first, and the trigger then waits for the open save. The person's role names the new team and the record the old one, so their new work counts for the old team until their roles are next saved. Nobody is affected today, since nothing is deployed. | Run: a change of team held open across the migration left one of 4,402 people so | `lock table user_entity_roles in share row exclusive mode;` before the insert |
| 2 | Low | `packages/domain/src/queries/sales/targets.ts` (`teamProgress()`), `apps/web/src/components/home/sections.tsx` (`Leaderboard`) | Somebody still in the team who is suspended, or whose role logs no calls, stands on the leaderboard with figures, no target and no word why. The team lead sees 12 calls beside callers with "of 40 (30%)" though a target of 40 is in force. The function's comment, that such a target belongs to another team, is not true of them, nor is the table's hidden caption ("Callers of your team … each against their target"). | Run, in the browser | The lead's choice: leave it and correct the comment and the caption, or show the target of whoever is in the team now |
| 3 | Low, for the lead | The rule itself, not a defect of the build | A wrong team cannot be put right for the days already worked. Somebody invited with no team and given one later leaves the work between in no team, which no screen shows; somebody put in the wrong team by mistake leaves those days there. | Run: a call made between two saves stayed in no team | One sentence in `apps/web/help/admin-teams.md` or `admin-users.md`: choose the team before the person starts |

**My own count.** A script read the plain rows and walked each piece of work through its person's moves, with no use of the product's functions. Eight seeds (20261225 to 20261232), two companies, three teams each, 488 moves and 5,600 pieces of work, many exactly on midnight in India, on 23:59:59.999, on the ends of a month, and on the moment of a change or a microsecond either side. **6,250 comparisons, 4,309 of them of figures above zero, no difference:**
- each team's four figures on Home, each person's row, and the dates of joining and leaving;
- the teams and "no team" together against the company, for day, week and month;
- Ask's figure for the month against Home's;
- each person's own figure.

The moves were written into the record with their dates; the trigger was tested apart, below. With the end of a stay counted twice on purpose, the same script found 84 differences, so it can fail. In 64 of 576 team periods the kW of the rows, each rounded, differ from the team's by a hundredth or so; my sizes had three decimals, and the brief accepts it.

**The record.** Its only writers are the invitation, Change roles, the first Executive, and the demo loader through those two commands; imports, archive, suspension and Move all leads write no role. Tried through the commands:
- One row each for an invitation, a change, a way back, a company taken away and none left; six people changed at once, one row each and company.
- None for the same save again, a role without calls in the same team, suspension, reactivation, or a team left out of the save.
- Two saves at once, and a save rolled back: the builder's tests, run again here and passed.
- An Executive cannot insert, change, delete, truncate, switch the trigger off or run the helpers. The owner of the table can truncate it.
- Of the eleven roles only the Executive reads it, in the request's companies; no agent, no worker.

**The definers.** `app.team_actuals()` answered a team lead for their own team alone, and the Executive and the General Manager for any team of the company; every other role, each agent, the workers and another company's team were refused. A lead given another team reads the new one and is refused the old. No function of the database and no query asks `app.target_actuals()` for a team any more: Home and a person's own progress ask for themselves. No open branch redefines it. `feat/vs-insight` still holds the old `teamProgress()`, which would be refused for a team lead, so its merge must keep this one.

**What is paid.** The definitions of every function in `app` were compared before and after the migration: four are new, `app.target_actuals()` alone changed. On 3,000 people the answers of `app.incentive_actuals()`, `app.incentive_close_facts()`, the company's figures and 30 persons' own were the same before the migration, after it, and after 14,500 moves were written into the record. `app.incentive_payees()` and the salary sheet were compared by definition alone.

**The migration with history** (3,000 people, 4,402 roles, a year of work: 1,095,000 calls, 549,000 stage moves, 54,000 orders): under 7 seconds, most of it waiting for the save I held open; it blocks writes to people, roles, teams, companies and principals meanwhile, not reads. A second run wrote nothing. Each of 98 teams kept its month's figures, but the two of finding 1.

**The plan, measured after the merge,** with 17,500 rows in the record: `teamProgress()` for a month 38.9 ms at p95, the definer 29.4 ms; a week 47.1 ms, a day 44.0 ms. No work table is read whole; the record is read for the whole company twice, about 6 ms each.

**The screen,** as the team lead on a computer, a tablet and a phone, light and dark, with 32 rows: the five lines, the sentence, the target beside a part of the month and a name of 77 characters all read well, and nothing is cut off. It is plain who was here when. Who left with no work is not listed, as decided. The help reads as the brief says. The Targets page shows targets and no figures, and its caller list holds the callers of now. Home is 4 px wider than the screen at 768 px and 5 px at 320 px, also with no such line on it: from the period buttons at 320 px, not found at 768 px, and not from this slice.

**The checklist:** every point holds. The changed expectations in the db suite's `targets.test.ts` are stricter, as "For the lead" 9 says. **The three decisions and eleven answers:** I agree with all; finding 2 is the price of the second decision, and finding 3 of answers 5 and 6.

**Not checked:** the whole suite and the grants and role matrix suites (the report has them on `f74252700`); the journeys, and the pictures in the Linux image; Ask's sentence from a model (its lookup was run, no key is here); a voice session; the build, the JavaScript budget and an axe run of my own. My first start of the development server tried to reach its maker's usage counter four times; this machine's network refused it, and it ran with that off afterwards.
