# Teams are made and filled from the screens

| | |
|---|---|
| Branch | `fix/fu-teams` on GitHub, from `main` `fcae5097c` (last migration 0416) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who sees whose leads, customers, quotes and orders hangs on a person's team |
| Usage | drafted by seat 4 (lane 633), Opus 5.6 at high, 23-12-2026 |
| State | built, reviewed twice, corrected; on the merge line (its migrations are 0447 to 0450 there) |
| Next step | the owner's `checks-ok` (`js-budget.json`, `playwright.config.ts`); the points of the check and the pictures are done (last report) |

## Brief
Nothing in the product makes a team, and nothing puts a person in one. On a new production every Sales Team Lead sees only their own work, and nobody, not even the Executive, can set a target. This slice adds the commands, the choice of team in the invitation and in the roles' form, a Teams place in the settings, and the rule that a person's work follows them into their team.

Read first: [SECURITY §3](../../07-security.md), [DATABASE](../../05-database.md) on `teams`, `user_entity_roles`, `opportunities` and `targets`, [phase1 §7 to §9](../../03-roadmap-appendix/phase1.md), and "What was tried" below.

### What was tried (23-12-2026, at `fcae5097c`)
**The seed under every observation:** `pnpm db:migrate` and `pnpm db:seed` on an empty database, which is what production gets, and no journeys' seed. The first Executive came from the `invite-executive` script. A Sales Team Lead and a Tele-Caller (Cold Calling) of Shakti Supreme were then invited by that Executive on Team members, set their passwords from the links the local mailer prints and signed in, all on the built app's screens.

| The note's claim | Verdict | Evidence |
|---|---|---|
| No screen makes a team | Holds | No page or form for it; the seed leaves `teams` with 0 rows |
| No command makes a team | Holds | No file of `packages/domain/src/commands` inserts or updates `teams`; only `apps/web/e2e/setup/seed.ts:744-792` and test fixtures do, by SQL |
| No screen puts a person in one | Holds | The invitation asks for name, work email and a role per company. After both invitations `user_entity_roles.team_id` was null for both people |
| The commands take a `teamId` nobody sends | Holds in part | `entityRolesFrom()` (`apps/web/src/screens/user-roles.ts:19-43`) sends back the team a person already has while the role stays the same. **With a new role it drops the team without a word** (run by hand: same role keeps it, new role loses it) |
| A Sales Team Lead sees only their own work | Holds | The caller added a lead; the team lead's Leads, Board, Customers and Calling stayed empty. Home says "You are not in a team yet. Ask an Executive to add you to one." |
| A team's targets are empty | Holds, and worse | The Executive's Targets page says "There are no callers or teams to set a target for yet. Add people to a team in Team members." **No one in the company can set a target**, and the sentence sends them to a screen that cannot do it |
| A team's queues are empty | Holds | My team on Calling says "Nobody on your team saves calls yet", which is not the reason |
| A team's handover is empty | Holds in part | Lead converters is empty for the team lead. The handover itself still works: `app.handover_team_lead()` takes any active team lead of the company when no team matches, and `app.ingest_team_lead()` never asks for a team |
| A team's leave and attendance scopes are empty | **Does not hold** | Leave, attendance and expense claims follow the employee's manager in HR (`employees.manager_id`, `packages/domain/src/hr/approver-scope.ts`), never `team_id`. They were empty in the walk because nobody was on the staff list. This slice changes nothing there |

**Then a team was made by hand, in SQL** (a stand-in, since no screen can), and both people were put in it. After a new sign-in the team lead had the team's queues, the leaderboard, the converters and the targets form. **The lead added before stayed out of their sight**, and so did its customer; only a lead added afterwards showed. A lead takes its team when it is written and keeps it, so putting people in teams later does not mend what they already hold. That is why point 4 exists.

### Every place that reads a team
"Bad" is for a person on a production with no teams: **A** stops the work, **B** hides something or answers wrongly, **C** hardly seen. Migrations are in `packages/db/migrations`, queries and commands in `packages/domain/src`.

**Row rules and definers**

| Place | What it reads | With no team | Bad |
|---|---|---|---|
| `app.team_id()` (`0003:4`), set by `packages/db/src/context.ts:92-110` | The caller's team, only when the request is for one company | Null | A |
| `app.scope_ok()` (`0003:11`) | A row's team against the caller's | The team part never answers yes (it answers null until `fix/fu-scope-null` merges); own rows still pass | A |
| `opportunities_*` (`0005:225-228`, read `0213:83`), `account_entities_*` (`0018:35`, read `0213:64`) | The lead's or the customer's team | The team lead reads and changes only their own | A |
| 20 tables read through a lead or a customer: `quotes`, `sales_orders`, `activities`, `calls`, `sizings`, `documents`, `whatsapp_threads`, `dealer_terms`, `customer_loans`, `customer_sites`, `accounts` and others | Their parent's rule | Hidden with the parent | A |
| `tasks_*` (`0078:22-30`, read `0213:93`), `inbox_items_*` (`0108:185-199`) | The team on the task or the item | Colleagues' callbacks and routed enquiries hidden | B |
| `targets_read`, `targets_insert` (`0127:65-77`), `app.target_caller_in_team()`, `app.target_caller_ok()` (`0127:24-37`) | The target's team, and the caller's now | No target can be set or read | A |
| `app.target_actuals()` (`0357:254`) | Whether the people asked about are in the caller's team | Refuses a team lead anyone but themselves | A |
| `app.finance_readable_orders` (`0416:20`), `app.order_finance_readable()` (`0264:112`) | The order's lead or dealer | Payments of the team's orders hidden | B |
| `app.customer_search_ids()` (`0088:103`), `app.lead_search_ids()` (`0299:20`), `app.quote_search_ids()` (`0111:24`), `app.order_search_ids()` (`0135:15`) | The team scope inside the search | Search finds only their own | A |
| `app.handover_candidates()` (`0125:209`), `app.caller_profile_manages()` and `app.caller_profile_people()` (`0125:19`, `:101`) | The people of the caller's team | The team lead sees and changes no converter; the handover worker, which reads the whole company, is not affected | B |
| `app.handover_team_lead()` (`0125:252`), `app.ingest_team_lead()` (`0178:418`) | The lead's team first, then any; no team at all | Still find a team lead | C |
| `app.handover_assign()` (`0125:287`), `app.ingest_lead_write()` (`0178:494`), `app.ingest_customer()` (`0178:322`), `app.record_missed_call()` (`0196:163`) | Write the new owner's team on the lead, the customer or the task | Write none, for good | A |
| `app.attach_account_entity()` (`0113:856`) | Writes the caller's team on the customer | Writes none, for good | A |
| `app.open_sizing_review()` (`0191:7`) | The team lead in the lead's team | **Opens no review task and says nothing:** a sizing outside its limits is reviewed by nobody | A |
| `app.may_confirm_order()` (`0117:278`), `app.cancel_commission_accrual()` (`0117:479`), `app.order_loan_gate()` (`0264:266`), `app.hold_quote_lead()` (`0155:21`), `app.line_availability()` (`0391:986`) | The order's or quote's lead | The team lead cannot confirm or check a caller's order | A |
| `app.merge_customers()`, `app.unmerge_customers()` (`0185:8`, `:200`), `app.merge_leads()` (`0151:77`), `app.record_duplicates()` (`0113:277`), `app.customer_held_by()`, `app.enquiry_holder()` (`0119:480-517`), `app.hand_over_customer()` (`0125:421`), `app.account_in_scope()` (`0024:47`), `app.lead_phone_status()` (`0055:31`), `app.contact_phone_status()` (`0088:59`) | Whether the caller covers the customer | The team's customers count as a colleague's | B |
| `app.dial_facts()` (`0163:146`), `app.playable_recordings()` (`0171:59`), `app.call_recording_to_play()` (`0169:373`), `app.whatsapp_send_scope_ok()` (`0183:129`) | The lead's team | No listening to, or writing in, a caller's calls and chats | B |
| `app.incentive_payees()` (`0357:1074`) | The team scope in the payee's rule | Nothing at team scope; HR and the Executive are not affected | C |
| `app.hr_manages()`, `app.expense_manages()`, `app.attendance_manages()`, `app.attendance_covers()` and what uses them | `employees.manager_id`, **not the team** | Not affected | none |

**Commands and queries**

| Place | What it reads | With no team | Bad |
|---|---|---|---|
| `commands/crm/create-lead.ts:166`, `:254`, `:320`, `:358` | Writes the caller's team on the lead and the customer | Writes none | A |
| `imports/commit-leads.ts:58`, `:225`, `:288`; `imports/commit-accounts.ts:111-147` | Writes the importer's team | Writes none; Move all leads then writes the new owner's, if they have one by then | A |
| `commands/crm/assign-opportunity.ts:57-148`, `tasks.ts:66-168`, `reassign-all.ts` (through `app.handover_candidates()`) | The new owner's team | A team lead can hand work to nobody else | A |
| `commands/sales/set-target.ts:39-128` | The person's team | Refuses everybody: `target_caller_no_team` | A |
| `commands/crm/call-tasks.ts:73`, `customer.ts:629` | Whether the caller covers the task's or the lead's team | A team lead cannot act on a caller's callbacks, or add a note to a caller's lead | B |
| `commands/agents/record-run.ts:433-456` | Writes the assignee's team on the suggestion | Writes none | B |
| `commands/crm/route-enquiry.ts:12-83`, `crm/repeat-enquiry.ts:104`, `ingest-lead.ts:388`, `hand-over-lead.ts` | The holder's or the new owner's team | Work without it; the item carries no team | C |
| `queries/crm/list-leads.ts:47`, `customers.ts:569`, `loans.ts:165-173`, `queries/agents/inbox.ts:47` | The team scope of a list | Own rows only | A |
| `queries/crm/list-lead-assignees.ts:51` | Who may be given a lead | Only the team lead themselves | A |
| `queries/calls/call-queue.ts:419`, `:545-551` | A caller's queue and the team's queues | Nothing; the whole-company view still works | A |
| `queries/crm/converting-board.ts:43`, `caller-profiles.ts:16-44` | The people of the team | Nobody | A |
| `queries/sales/targets.ts:233-495` | People **with** a team, for company-wide readers too | Empty for the General Manager and the Executive as well | A |
| `reports/shared.ts`, `ask/tools.ts:442-459` | The caller's own rules | Figures and answers cover only their own work, and do not say so | B |
| `auth/resolve-principal.ts:23-200`, `voice-principal.ts:29-42`, `app.user_grants()` (`0410:11`) | The team per company at sign-in | None | A |

**Screens, workers, agents and the field app**

| Place | With no team | Bad |
|---|---|---|
| `components/home/sections.tsx:127`, `actions/home.ts` | Says the person is in no team; the only place that does | B |
| `calling/page.tsx`, `converting/page.tsx`, the lead converters and targets screens | Empty, with sentences that give another reason | B |
| `screens/user-roles.ts:19-43`, `components/users/roles-field.tsx`, `user-dialogs.tsx`, `users-screen.tsx` | No choice of team, and no sign that one is missing | A |
| Workers: handover, incoming leads, missed calls | Through the definers above | B |
| Agents | They hold no team; their suggestions take the assignee's | B |
| Field app | `api/me.ts:20` returns the team; the app does not use it | none |

**What an audit already holds:** the UX audit's finding L1 (the team lead who views All companies and is shown only their own) is another fault: `app.team_id()` is empty whenever the request holds more than one company. `fix/fu-sales-truth`, `fix/fu-shell-search` and `fix/fu-customers-across` hold it. It is not built here, but a team lead of two companies needs both.

### Points

1. **The database holds the rules of a team.**
   - A team belongs to exactly one company. No command makes one for the whole group, though the column allows it and the matrix fixture has one (the lead confirms it).
   - Two live teams of one company cannot share a name, whatever its capitals or outer spaces: a unique index over the live ones, so an archived name can be used again (the lead confirms it). Several fixtures insert the same name twice; give them names of their own. A local database aged by the suites may refuse the index and is made again.
   - A role's team is of the role's company, or of none. Today only `resolveEntityRoles()` checks it. Add a trigger or a key on `user_entity_roles`, tried by SQL.
   - `teams_insert` and `teams_update` are `fix/fu-group-writes`'s: `admin.users.write:all`, and a company of the request. Use them as merged.
2. **Three commands,** `admin.team.create`, `admin.team.rename`, `admin.team.archive`, in `packages/domain/src/commands/admin/`, by the `add-command` skill.
   - `admin.users.write` at scope all (the Executive, as for inviting), people only, the team's company in the request. An Executive narrowed to one company reaches only its teams.
   - Audit, event and catalogue reasons as the neighbours have them. An event carries ids only, never the team's name.
   - **`lead_principal_id` stays empty and nobody sets it** (the lead confirms it): who leads a team is whoever holds a team lead's role in it. A second answer could disagree with the first.
   - Rename changes the name everywhere at once, past targets included, since they name the team by its id.
3. **A person is put in a team by the two forms that give the role.**
   - In the invitation and in Change roles, each company with a role shows a Team field: that company's live teams, and "No team". The commands already take it.
   - **Changing the role keeps the team** unless the person changing it says otherwise. This mends the silent loss in `entityRolesFrom()`.
   - `resolveEntityRoles()` locks the team it reads, so a team archived at the same moment is refused.
   - An invitation sent again to someone who has not signed in changes neither role nor team today. Leave it, and let the form say to use Change roles.
   - A change of team signs the person out everywhere, as a change of role does. Keep it: their rights change at once.
4. **A person's work follows them into their team.** Nothing in the design says what happens to work when a team changes; DATABASE says only that a lead's team is its owner's when it is given to them, and that a target keeps the team it was set for. The rest is this draft's advice **(the lead confirms all of it)**:

   | What the person holds in that company | When their team changes, or they get their first |
   |---|---|
   | Leads, of every state but erased ones | Take the new team; the owner, stage, lock and next call stay |
   | Customers they look after | Take the new team |
   | Open tasks and open inbox items | Take the new team; finished ones keep the old |
   | Quotes, orders, payments, chats | Nothing to do: they are read through the lead or the customer. This is why won leads move too, or a team lead would lose sight of a running order |
   | Their own targets | Stay as set. The rules already follow the caller's team of today for the caller's own targets; test that the new team lead reads them, and report if not |
   | The team's target | Stays with the old team |

   - One definer does it, in the command's transaction, for the company whose role row changed. It checks `admin.users.write:all`, a person and not an agent, and the company, and reads the new team from the role row, never from an argument. The application's role cannot change `tasks.team_id` or `inbox_items.team_id` today, and does not get that right.
   - **It moves whatever differs on every save, also when the team is unchanged,** so work written without a team in the meantime is mended by saving the person's roles again.
   - **`updated_at` and `updated_by` stay as they are.** The lead list sorts by it, and `app.lead_idle()` and `app.customer_idle()` count from it when old records are erased: a change of team must not make 5,000 leads look worked on today. `app.opportunities_set_updated_at()` already leaves out the score; the other three tables use the common trigger.
   - One audit row with counts, no line on each lead's timeline, no notices.
   - A role taken away in a company leaves the work there on its team, so the team lead can still give it to somebody else.
   - The form says, before saving, how many open leads go along. Whoever wants them to stay moves them first with Move all leads.
   - Leaving a team for "No team" clears it on the same work. The form warns that no team lead will see it.
   - Take the locks in the order `app.handover_assign()` does. Test a lead assigned to the person while their team changes.
   - Measure it with 5,000 leads on one person (`EXPLAIN (ANALYZE)`, and the command's time).
5. **Archiving a team is refused while anybody is in it** (the lead confirms it), suspended people included, and the refusal says how many. The Executive moves them first, so no person and no lead loses its team by a side effect. An archived team is offered nowhere, takes nobody and no new target, and its name still shows on past targets. Work left on it by people who have since moved needs no rule: point 4 took it along. Archiving has no undo; a new team can take the name.
6. **The Executive is told.**
   - Someone "needs a team" when their role holds, at team scope, a permission that is read through `app.team_id()`. Ask that of the permissions, not of the role's name, since roles can be edited, and leave out the leave, attendance and expense ones, which follow the manager. One pure function in `packages/domain`, with its test.
   - The form says so as soon as such a role has no team: "Without a team, this person sees only their own work." It does not stop the save, since the first team lead may be invited before the teams are settled.
   - Team members shows the team beside each role, and "No team" where one is needed.
   - The Teams page lists them at the top, with the people who take calls and have no team, for whom no target can be set.
7. **A Teams place in the settings,** `/admin/teams`, beside Team members, for whoever holds `admin.users.write` at scope all.
   - The list: the team, its company, who leads it, how many people, and its state. Actions: Add a team, Rename, Archive. A row opens the people in it, each leading to their row in Team members, where the team is changed.
   - Only the parts of today: `DataGrid`, `Dialog`, `ConfirmDialog`, `Banner`, and the menu, loading and help entries as the neighbours have them. No new layout, since `vs-settings` redraws it.
   - No teams yet: say what a team does, with Add a team.
   - Read the list in one query, with its `EXPLAIN (ANALYZE)`; index what it needs.
8. **The sentences that were untrue** (`apps/web/messages/en.json`): the Targets page's empty sentence says where teams are made, to those who can make them, and whom to ask, to the others. My team on Calling, on Converting and on Lead converters says that the person is in no team when that is the reason, as Home does.
9. **The first set-up.**
   - [DEPLOY](../../runbooks/deploy.md) after "The first Executive": make the teams, then invite the team leads and callers each into theirs, before the first caller signs in. The check at the end: the Teams page lists nobody without a team.
   - [The cutover](../../runbooks/cutover.md): the teams join the row "Three weeks before"; a check that every caller has a team before **Saturday 13:00**, when Move all leads writes the new owner's team on each lead; the targets of Sunday 12:00 depend on it.
   - The acceptance tests: a step to make a team and put a person in it in `docs/13-client-packs/uat/executive.md`. Steps 1 and 3 to 8 of `sales-team-lead.md` cannot pass without a team, so its "Before you start" names one. The test accounts in `pentest-scope.md` include "another caller in the same team" and need the same.
   - The go-live pack is `g7-go-live`, whose run file is on `feat/g7-go-live` and not on `main`. Do not edit it; give the lead the lines for it in the report.
   - The module documents: DATABASE's lines on `teams` and `user_entity_roles`, the definer's row, SECURITY's rights, and ADR 0016's line that no command writes a team.

10. **A sizing outside its limits is always reviewed by somebody.** `app.open_sizing_review()` opens nothing and says nothing when the lead has no team or its team has no lead. Then the review goes to a General Manager of the company, and to the Executive where there is none; the task says so. From `main`'s latest text, with its test for each case.

**People are not imported.** The import kinds are leads, customers, vendors, items, opening stock, PIN codes and the installed base; there is nothing to add a team to. Leads and customers carry the importer's team, and Move all leads puts that right.

**Early check:** points 1, 2, 4 and 5, the command half of 3 and the function of 6, with their tests and the measure of point 4. The form, the page, the sentences and the documents follow the lead's reading.

**Tests, by role and company**
- The three commands: the Executive in one company and under All companies passes; every other seeded role, an agent, and an Executive on a team of a company outside the request are refused, by the command and by SQL.
- A name taken by a live team is refused, also by two people at once; an archived team's name is free.
- A role with a team of another company is refused by the command and by SQL.
- The work follows: from no team to a team, from one to another, to none; in the changed company only; `updated_at` as it was; finished tasks untouched; saving twice changes nothing.
- What a team lead reads before and after, on leads, customers, quotes, orders, tasks, the inbox, search and team queues; the old team lead no longer reads it; the lead of another company never does.
- Archiving with a person in it, with a suspended one, empty, and at the same moment as somebody is put in.
- A target can be set for a caller put in a team by the commands alone.
- One journey, **on people and a team made only through the screens**, never by the seed's SQL: the Executive makes a team, puts a team lead and a caller in it, the caller adds a lead, the team lead sees it and sets a target. Another: a lead added before the team is seen after.
- Axe and the keyboard on the page and both forms; the new page's screenshot baselines, on seed rows only.

**Files owned:** one schema and one hand-written migration; `packages/domain/src/commands/admin/` (the three commands, `shared.ts`, `set-user-roles.ts`, `invite-user.ts`), `packages/domain/src/queries/admin/` for teams, their contracts, events and tests; `apps/web/src/app/(bos)/admin/teams/`, `components/teams/`, `components/users/` (the roles field, the two forms, the roles column), `screens/user-roles.ts`, the team actions; the empty states of point 8; the documents of point 9.

**Do not touch:** who holds which permission; `app.team_id()` and `app.scope_ok()` (`fix/fu-scope-null`); what happens under All companies (L1's three slices); leave, attendance and expenses, which follow the manager; how the handover and the incoming leads choose a team lead; the agents' files; the layout of Team members (`feat/vs-settings`); `feat/g7-go-live`.

**Needs, waits for, collides with** (all open on 23-12-2026):

| Slice | What it means here |
|---|---|
| `fix/fu-group-writes` | **Needed first.** It rewrites the write policies of `teams` and lists every command that writes a shared table: `teams` is `group_or_company` in `packages/db/src/testing/shared-writes.ts`, and each new command needs its entry in `packages/domain/tests/security/shared-write-commands.ts` |
| `fix/fu-page-weight` | Take it in first: it moves the row menu of Team members and its page limit (`users-screen.tsx`, `js-budget.json`) |
| `fix/fu-settings-safety` | Take it in before the screens: use its list wait and its guard for a form left half done |
| `fix/fu-shell-search` | Collides in `list-users.ts`, `admin/users/page.tsx`, `users-screen.tsx`, `js-budget.json` and DEPLOY |
| `fix/fu-hr-leave`, `fix/fu-papers` | Collide in `users-screen.tsx` and DEPLOY, and in `actions/admin.ts`; small |
| `fix/fu-scope-null` | Merge it first if it is ready. With it a missing team refuses instead of answering nothing; this slice does not depend on it |
| `fix/fu-sales-truth`, `fix/fu-customers-across` | Hold L1. No file in common found |
| `fu-late-finds` (a documents branch) | None of its three slices covers teams. Its `fu-calls-lists` edits the imports, which this slice does not |
| `feat/vs-settings` | **Comes after, and its brief says nothing of teams.** It must take over: the Teams page and its place in the settings; the Team field in Invite and in Change roles; the team per company on a person's own page; "needs a team" among its Needs you facts. Its drawing renames Team members to "Team", which would then stand beside "Teams": one of the two needs another word (the lead confirms it) |
| `feat/vs-shell`, `feat/vs-home`, `feat/vs-leads` | The settings hub lists the new page; the team lead's home and Lead converters keep the "no team" sentence |

**The pull request changes the checks:** the new page needs its limit in `apps/web/js-budget.json`, so the owner adds `checks-ok` after reading it.

**Review checklist:** no person reads a row more or fewer than their team gives them, tried by role and company before and after a change of team; the old team lead loses it at the next request; the definer takes no team and no person outside the request, and refuses an agent; `updated_at` is unchanged on all four tables; no team can be made, renamed or archived for a company outside the request; the command and the database refuse the same things; a change of role never drops a team without saying so; no sentence sends a person to a screen that cannot help them; the journey stands on the screens alone.

### For the owner and the client, not for the builder
None of these holds up the build.
1. Which teams each company has, their names, and who leads each. It is needed before the cutover's "Three weeks before" row. Until then nothing is seeded.
2. Whether one person leads teams in more than one company. The product allows one role and one team per person and company.
3. Whether a team lead may see a caller's old won and lost leads when that caller joins the team. The brief says yes, so running orders stay in sight.
4. Whether people below the Executive, such as a General Manager for their own company, should make teams. The brief says no, as for invitations.

### For the lead, outside this slice
- **Ruled by the lead, 23-12-2026:** "Team members" becomes "People" when vs-settings redraws it, and this page is "Teams". The cutover's Sunday line names the Executive, in this slice. `app.ingest_team_lead()` stays as it is; which team lead takes an enquiry with no team is asked of the client.
- The cutover's Sunday 10:00 asks each General Manager to check people and roles on Team members, which only the Executive can open.
- `app.ingest_team_lead()` always picks the same person when a company has several team leads, and never asks for the team.
- `app.open_sizing_review()` opens nothing and says nothing when the lead has no team or its team has no lead. Teams mend the first; a company-wide fallback would mend the second.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-teams <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-teams blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, seat 4 (cloud, Opus 5.6 at high): the early check

**Points 1, 2, 4, 5 and 10, the command half of 3 and the function of 6 are built, with their tests and the measure.** The forms, the Teams page, the sentences of point 8, the set-up documents of point 9 and the journeys are not started; they follow the lead's reading. The one failure of the last whole security run is the aged local database's, shown below.

**Taken in:** `origin/fix/fu-page-weight` at `bf0f08f61` (`34b796227`; `main` `fcae5097c` is in it) and `origin/fix/fu-group-writes` at `e0435d6eb` (`be6e5d279`), its migration moved to `0422_fu_group_writes`. Fetched again before this report: page-weight and `main` had not moved; group-writes had moved to `b02a80319` by its two review notes alone, no code, and is taken in. This slice redefines no function or policy of 0422. Its three trigger functions run with the caller's own rights, so none is a definer the shared-writes lists would miss (finding 1 of that review), and the three commands stand in `shared-write-commands.ts`.

**What was built**

| Point | What | Where |
|---|---|---|
| 1 | One live team of a company to a name, whatever its capitals or outer spaces (`teams_live_name_unique`). A role's team is a live one of its company, or of no company, or none (a trigger that also locks the team) | `packages/db/src/schema/teams.ts`, `0423_fu_teams.sql`, `0424_fu_teams_rls.sql` |
| 2 | `admin.team.create`, `admin.team.rename`, `admin.team.archive`: `admin.users.write` at all, people only, the team's company in the request; audit row, an event with no name in it, a catalogue sentence for each refusal | `packages/domain/src/commands/admin/teams.ts`, `packages/contracts/src/commands/admin/teams.ts`, `events/catalogue.ts`, `en.json` |
| 3 | A change of role that says nothing of the team keeps it; `null` takes it away. The team is read under a lock | `commands/admin/shared.ts`, `set-user-roles.ts`, `invite-user.ts` |
| 4 | `app.move_work_to_team()`, called by `admin.user.role.set` for every company of the save. A change of team alone keeps `updated_at` and `updated_by` on all four tables | `0424_fu_teams_rls.sql`, `packages/domain/src/crm/hold-team.ts` |
| 5 | Archive refused while anybody is in the team, suspended and invited included; the refusal carries how many (`details.people`) | as 1 and 2 |
| 6 | `needsTeam(grants)` | `packages/domain/src/auth/needs-team.ts` |
| 10 | A review with no team lead goes to the General Manager who has served longest, else the Executive; the task carries `routed_reason`, and the customer's page says "No team lead could review this, so it came to a manager." | `0424_fu_teams_rls.sql`, `record-sizing.ts`, `account-screen.tsx` |

DATABASE, SECURITY §3.3, PRD SAL-04's line and phase1 §6.7 say what the code now does; `docs/data` is regenerated.

**Tests added: 29 cases, and five in `sizing.test.ts` rewritten or new**
- `packages/domain/tests/commands/teams.test.ts` (17): the commands by role and company, an agent and a voice session, two people asking for a name at once, archiving against somebody joining in both orders, the team kept or taken away, the work in every case of the brief, a lead given while the team changes in both orders, what the old, the new and another company's team lead read, a target for a caller put in a team by the commands alone.
- `packages/db/tests/security/teams.test.ts` (8): the same rules by SQL, and who may call the definer.
- `needs-team.test.ts`, unit (3) and on Postgres (1). The second holds the list of left-out permissions to the database's own rules.
- `sizing.test.ts`: a team with no lead, no team, a suspended lead and the lead as recorder each go to the General Manager; with no General Manager to the Executive; with only the recorder left, to nobody.
- One pair in `enum-sync.test.ts`; the refusal sweeps have inputs for the three commands.
- **The new team lead does read the caller's own earlier targets**, and the old one no longer does.

Creating and changing a team by SQL as every other role is held by `write-policies.test.ts` and `shared-writes.test.ts`, which were there.

**Checks**

| Check | Result |
|---|---|
| `pnpm test:security`, whole, second run | db 3714 passed (113 files); domain 2823 passed (183 files); web 793 passed, 3 skipped, **1 failed** |
| The failure: `apps/web/tests/sync.test.ts`, "pages a round" | Fails again alone. The test pulls 3 records a page and gives up at 99 pages; two whole runs left 420 active stocked items here. With 300 of them set inactive by SQL the file passed, 15 of 15; they were set back. Nothing here touches sync. A fresh database should pass it, which CI will show |
| The first whole run | db green; domain 1 failed (`targets.test.ts` read a team's exact name, now mended); web did not start |
| `pnpm test` | 12 of 12 tasks; domain 4275, web 1910, contracts 378, db 208 |
| `pnpm lint`, `pnpm typecheck` | clean; 12 of 12 |
| `pnpm build`, `js-budget` | built; every page within its budget (137 pages) |
| `pnpm format:check`, `pnpm copy-lint`, `pnpm db:generate` | clean; clean; no schema changes |
| `check-doc-links.py` | two orphans, this run file and fu-group-writes' |

**5,000 leads on one person** (`packages/domain/tests/spike/team-move-explain.ts`): 5,000 leads and customers, 2,000 open tasks and 500 open inbox items, among 20,000 leads of twenty colleagues.

| The whole command | Time | Moved |
|---|---|---|
| From no team to one | 584 ms | 5,000 leads, 5,000 customers, 2,000 tasks, 500 inbox items |
| From one team to another | 541 ms | the same |
| The same team again | 25 ms | nothing |

| Statement, `EXPLAIN (ANALYZE, BUFFERS)` | Index | Time |
|---|---|---|
| Inbox items | `inbox_items_assignee_open_idx` | 19 ms |
| Leads held in order of id | `opportunities_entity_owner_idx` | 4 ms |
| Leads | `opportunities_entity_owner_idx` | 256 ms, of which its triggers 117 ms |
| Tasks | `tasks_assignee_state_due_idx` | 57 ms |
| Customers | `account_entities_entity_owner_idx`, and one read through `accounts` for erased ones (1.9 ms at 25,217) | 120 ms |

No new index is needed. One run each on this VM; the command was timed with the audit and event sinks in memory.

**Decisions the brief did not settle**
1. **Work given at the same moment.** Assigning a lead, giving a task and the agent's handover hold a shared advisory lock on the person, and the change of team an exclusive one, so both orders end in the new team. **Not covered:** a lead the person adds themselves in a request already on its way, incoming leads and missed calls. Such work keeps the old team until the person's roles are saved again, which mends it (tested for the first).
2. **People who have left** do not hold a team back from being archived: they take no role again, so nobody could move them out.
3. **Erased customers** keep their team, as erased leads do.
4. **`needsTeam()` also leaves out** `crm.lead.merge`, `reports.read`, `reports.export` and `knowledge.ask`: no rule in the database reads them through the team. Of the seeded roles only the Sales Team Lead needs one.
5. **The review is never the recorder's.** If the only Executive recorded the sizing and nobody else is there, no review opens. The task carries the reviewer's own team.
6. **An empty team can still change company by SQL,** as fu-group-writes' test expects; no command does it.
7. **The number in the archive refusal** is in the error's details. An action's answer carries no counts, so the page has to read it from its list, or the answer has to grow: for the screens.
8. Test teams made by `createTestTeam()` carry a tag in their name, so the suites can run twice on one database.

**Uncertain or unfinished**
- **The migrations have not run from an empty database in one go.** 0423 and 0424 ran on one at 0422 with the seed. After a mend in 0424 I undid both by hand and ran them again from the files.
- The line on the customer's page has no web test of its own, and no journey has run.
- DATABASE names 0423 and 0424 in its rows, for the lead's renumbering.
- The slot's database is aged by two whole runs. **The journeys need a fresh one before the next part.**

**Skills loaded:** `add-command`, `add-table`. No server was started.

### 23-12-2026, seat 4 (cloud, Opus 5.6 at high): everything built, a fresh database needed

**Every point is built, but the slice is not reported done: `packages/db`'s security suite has not passed since the early check.** It cannot start on the slot's database after the journeys: its set-up inserts the quote series SS/Q 2026-27 of company 1, which the journeys' seed has made too (`document_sequences_series_unique`). The last merge brought a migration, a grant and new lists for that very suite. **Asked for: a fresh database on 54331; then the whole `pnpm test:security`, and after it, or on another fresh one, the journeys.**

**Taken in:** `origin/fix/fu-imports-truth` at `a75669fcd` (`823178bc1`) and again at `526bbfeed`; `fix/fu-group-writes` at its report of the fixes, `a6a93f5c9` (`647eea43b`), not at its later tip, which carries the queue of another slice. Ours are now 0425 (fu-group-writes), 0426 and 0427 (this slice), 0428 (`fu_group_writes_people`). Neither branch redefines a function or policy of 0426 or 0427. Not taken in: `fix/fu-imports-truth` at `b17099fb1` and `main` at `9c6bf2371`, which moved meanwhile, and `fix/fu-settings-safety`, which is not finished, so its guard for a half-done form is not on these forms.

**The migrations from nothing:** the empty database took all 428 files to 0427 in one run, then the seed; `teams` had 0 rows. `apps/web/tests/sync.test.ts` alone on it: 15 of 15 passed, "pages a round" too. 0428 then ran on top of them, not yet from nothing.

**What was built since the early check**

| Point | What | Where |
|---|---|---|
| 3 | A Team field under each company with a role, in the invitation and in Change roles: its live teams and No team. A team is sent only when it was changed, so a change of role keeps it. The line under it says how many open leads go along, that Move all leads comes first if they should stay, and that no team lead will see the work under No team. The invitation says that somebody already invited gets a new link only | `components/users/roles-field.tsx`, `user-dialogs.tsx`, `screens/user-roles.ts` |
| 6 | "Without a team, this person sees only their own work." at once, without stopping the save. Team members shows the team beside each role, and No team where one is needed. The Teams page lists who needs one, then who takes calls and has none | `users-screen.tsx`, `components/teams/` |
| 7 | `/admin/teams`: list, Add a team, Rename, Archive, the people of a team, each opening their row in Team members (`?person=`); menu, loading, help | `app/(bos)/admin/teams/`, `components/teams/`, `actions/teams.ts`, `queries/admin/teams.ts` |
| 8 | Targets says where teams are made, or whom to ask; Calling, Converting and Lead converters say that the person is in no team, with Home's sentence, now `common.notInTeam` | `screens/in-team.ts` and the four screens |
| 9 | DEPLOY §4 steps 5 and 6, the cutover's rows (with a check at Sat 12:30, and the Executive on Sunday 10:00), the acceptance tests of the Executive (now 13 steps) and the Sales Team Lead, the test accounts, SECURITY §3.1, DATABASE | the documents |
| Decision 5 | A sizing nobody can review says so in its result and stays on the customer's page until one is reviewed or within limits | `record-sizing.ts`, `latest-sizing.ts`, `account-screen.tsx` |
| Decision 7 | A refusal's `details.people` reaches the screen as `count`: "2 people are still in this team" | `actions/result.ts`, `use-command.ts` |

**Tests added:** `queries/teams.test.ts` 9, reader-parity 4 reads, `sizing.test.ts` 1, `actions.test.ts` 1, `result.test.ts` 1; `teams.test.tsx` 8, `in-team.test.ts` 2, `account-screen.test.tsx` 2 (the review line the early check named as missing), `sizing.test.tsx` 1, `user-roles.test.ts` grown to the team, `e2e/support/mail.test.ts` 2; `e2e/teams.spec.ts` 3.

**The journeys** make a team and three people through the screens alone, in RCREF: each person opens the link their invitation mailed. That link is only in the server's output, which CI already keeps in `apps/web/next.log`; `playwright.config.ts` and `e2e:snap` now keep it there too.

**Checks**
- `pnpm typecheck` 12 of 12; `pnpm lint` and `pnpm format:check` clean; `pnpm copy-lint` clean; `db:generate` no changes; `db:docs` and `machines:docs` no difference; the links: one orphan, `fu-group-writes.md`, not this slice's.
- `pnpm test`: every workspace passed but two cases of `account-screen.test.tsx`, whose fixture lacked the field the merge added; mended, and `web`'s components and screens passed again, 627.
- `pnpm test:security`, whole, **before the merge of `a6a93f5c9`: it did not pass.** `packages/domain` 2,850 passed, 5 failed and one file did not start; `packages/db` gave no result; `web`, run by itself, 799 passed and 2 failed.
- After that merge: 14 files of `packages/domain` (its security folder, teams, customers, tags, lists) 314 passed; `web`'s `actions.test.ts` 47 passed; `packages/db` could not start.
- Journeys, without comparing pictures: `teams.spec.ts` passed on all three projects, before and after the merge, but for its new picture, which has no baseline. Eighteen files before the merge: 336 passed, 8 failed. Seven files after it: 164 passed, 7 failed.

**The failures, and what shows their cause.** None has been seen to pass on a clean database in this lane.

| Failure | Evidence |
|---|---|
| `tax.test.ts` does not start | the same quote series, made by the seed at 14:04 |
| `attendance-review.test.ts`, 2 | "Salary sheet journeys holiday" stands on 06-10-2026 in company 2, made by a journey at 14:14 |
| `inventory-home.test.ts`, 2 | the two dispatches named in the refusal were made at 13:49 and 14:12, during the journeys. The test reads as a General Manager with no `principals` row, which `app.dispatch_order_facts()` refuses once there is a dispatch to read |
| `sizing.test.ts`, 1 | mine: it left out managers who work in several companies. Mended; passes on this database, 32 |
| `tally-connector.test.ts`, 2 | they expect no connector release; two stand in the table, and `tally-releases.spec.ts` publishes them. Likely, not proven by a time |
| `handover.spec.ts`, no Lead Converter, 3 | the lead went to a "test user" team lead of company 2 made at 13:12 by the domain suite (`inbox_items`) |
| `admin.spec.ts:29`, 3, and the leaver on the phone, 1 | the people looked for are past the first 50 of 1,104 |
| `leads.spec.ts`, the page's weight, 3 | 58.9 kB with a full page of 50 leads, limit 55; the same page with 3 leads is 46.5. This slice adds about 0.25 kB of words, so a fresh run must confirm it stays under |
| `admin.spec.ts`, Activity log, 2 | mine: the journeys' invitations made `getByLabel('Person')` match more than the filter. Named exactly now; passed again |

**`EXPLAIN (ANALYZE)`** (`packages/domain/tests/spike/teams-explain.ts`, as an Executive under the policies, 84 teams, 734 people, 1,500 leads of one person, in a transaction never committed, so the planner believes the tables small): the teams 1.7 ms; who has none 0.5 ms; the choice of teams 0.1 ms; the people of a team 0.1 ms on `user_entity_roles_team_idx`; the open leads 0.6 ms; the unreviewed sizings of ten leads 0.2 ms, with no sizing among them. No index was added.

**For the owner's label `checks-ok`:** `js-budget.json` gets the line `/admin/teams`, **210 kB** (measured 199.3, plus 5 %); no limit is raised. `playwright.config.ts` keeps the server's output, as above.

**Pictures for the prep** (none changed here): new, `teams.spec.ts/teams`; changed on every project, `admin.spec.ts/team-members`, `targets.spec.ts/home-executive` (the new entry) and probably `field-phones.spec.ts/team-member-phones`.

**Looked at** in light, dark and at 400 px: the page, Add a team, the people, the invitation, Change roles and Team members. Axe ran on the page and on each but Archive and Rename; the keyboard on Add a team, its return of focus, and the way from a person to their row.

**Decisions the brief did not settle**
1. Who leads a team is whoever holds the Sales Team Lead role in it and can sign in. The count of people is the archive's: all but those who have left.
2. "Takes calls" is `calls.log` at own scope, so a Store Manager without a team is listed too.
3. The list is not paged: a company has a handful of teams.
4. The Team field is not shown for No access.
5. A note loads the count of open leads as the form opens and never holds up the save.

**Lines for the go-live pack** (`feat/g7-go-live`, not edited):
- Go/no-go: "Admin › Teams, with All companies chosen, lists each team with its team lead and nobody who needs a team."
- Set-up, before the invitations: "Make each company's teams on Admin › Teams; invite each team lead and caller into theirs."
- Saturday 12:30, before the leads files: the check above, since Move all leads writes the caller's team on each lead.
- Sunday 10:00: the Executive, not the General Managers, opens Team members and Teams.
- `app.cutover_counts()`: a line "people with a role that needs a team and none", beside team members.

**Skills loaded:** `add-command`, `add-table`, `web-design-guidelines` (its list is on a site outside the registries, so the design guide was used instead), `vercel-react-best-practices`. One run of mine ended on its time limit and left its server; I stopped it by its process ids. None is running.

### 23-12-2026, seat 4 (cloud, Opus 5.6 at high): the state before the fix round

**The whole security suite passed from an empty database, and every journey passed but one, the weight of `/leads` in the third run on one database. The last whole `pnpm test` was stopped on the lead's word before `packages/domain`, `web` and the field app had finished, so the slice is not reported done.** Where this differs from the report above, this one holds. Nothing further was taken in. The one change of code is in `teams.spec.ts` (`9c8fe1fbd`).

**`pnpm test:security`, whole, on 54331, empty before it: passed, no failure.**

| Suite | Files | Tests |
|---|---|---|
| `packages/db` | 113 | 3,727 passed |
| `packages/domain` | 186 | 2,871 passed |
| `web` | 71 | 801 passed, 3 skipped (as at the early check) |

- **From nothing:** its own migrate took all 429 files, 0000 to 0428, in one run, then the seed. 0425 to 0428 are proven from an empty database.
- The failures of the table above, `tax`, `attendance-review`, `inventory-home`, `sizing` and `tally-connector`, are all gone here.

**The journeys, on 54332, empty before the seed, the app on 3031.** The eighteen files of the earlier run, one project after another **on the same database**, with `--ignore-snapshots`, so no picture was compared.

| Project | Passed | Failed | Skipped |
|---|---|---|---|
| desktop-light | 129 | 0 | 1 |
| desktop-dark | 128 | 0 | 2 |
| phone | 127 | 1 | 2 |

- **They used 54332:** the journeys' people stood there after the seed and never on 54331. While they ran, 54332 had the app's connections and 54331 had none.
- `teams`, `admin`, `handover` and `leads` passed on the first two projects, and all but the failure below on the phone. The earlier failures of `handover` and `admin` did not come back.
- **The one failure:** `leads.spec.ts:66` on the phone, twice: `/leads` weighs 55.6 kB, limit 55.
- The skips are the specs' own, for a screen size or a colour they do not apply to.

**Axe on Rename and Archive:** now in the journey, which also renames the team; the archive form is checked before and after its refusal. No violations on any project.

**The weight of `/leads`, gzip, limit 55 kB, not raised.** The second figure takes this slice's words out of the same HTML and compresses it again; no build without the slice was made.

| When | Leads on the page | As it is | Without this slice |
|---|---|---|---|
| After the seed | 16 | 49.6 | 49.4 |
| After desktop-light | 23 | 52.1 | 52.0 |
| After desktop-dark | 30 | 54.0 | 53.8 |
| After the phone | 37 | 55.6 | 55.4 |

- **On a fresh database it is within the limit**, and this slice adds 0.13 kB. Each project of CI has a database of its own.
- The failure comes from the leads that three projects leave behind, and by this reckoning it would fail without this slice too. The phone alone on a fresh database was not run.
- **For the lead:** a lead costs about 0.29 kB, so the page passes the limit at about 35 leads and weighs about 59 with a full first page of 50 (58.9 measured earlier). The reason in `js-budget.json` says the limit leaves room for 50. It does not, with this slice or without.

**Cut short or not run**
- **The whole `pnpm test`,** stopped after about half a minute. Finished and passed: tokens, copy-lint, voice, voice-agent, contracts (378), db (239), ui and tally-connector. **Not finished: `packages/domain`, `web` and the field app**; no failure had shown.
- **The comparison of pictures** for `teams`, `admin`, `targets` and `field-phones` was queued and never started, so the list for the prep above is still from reading, not from a run.
- After the change to `teams.spec.ts`: `web`'s typecheck and the file's lint passed. The whole lint, typecheck, build and `js-budget` were not run again; no code of the app has changed since they passed.

Both databases are used now. No server or run of mine is left, and the heavy-command lock is free.

### 23-12-2026, seat 4 (cloud, Opus 5.6 at high): the fix round for both reviews

**Every finding of both reviews is answered as the lead said, and the whole `pnpm test:security` passed from an empty database. The journeys are not proven: they need a fresh database.** A trial on the database the suites had used passed 72 and failed 2 (below). Finding 16 of seat 9 is left to `vs-leads`, and `main` at `809114a64` is in. Both reviews stand under Review, word for word.

**Migrations: ours are 0446 to 0449** (`fu_teams`, `fu_teams_rls`, `fu_teams_lead_work_rls`, `fu_teams_review_gap_rls`), after `main`'s 0445. Voice's 0439 and 0440 have merged, so the numbers have no gap. `fu-group-writes` is on `main` too, so its two migrations are no longer carried here. `main`'s 0439 to 0445 redefine no function, trigger or policy of ours. `fix/fu-settings-safety` is not on `main`, so its guard is not on the forms.

**Seat 20's findings.** "Failed first" means the test was run against the old command or function and failed.

| # | What was done | Test | Failed first |
|---|---|---|---|
| 1 | An open task or inbox item about a lead always carries the lead's team, whoever holds it or writes it (two triggers); a lead that changes team takes its open work along, also when it is given away; the sizing review goes to the lead's team; rows already there are corrected by the migration | `teams-work.test.ts`, the four cases of the review, a lead given to another team, and the random changes | Yes, six |
| 2 | The audit row names the role and the team, and the log shows both | `teams`, `actions`, `audit`, `audit-trail`, on the command's own row | Yes |
| 3 | An archive is refused with the number of open leads on the team and what to do. Teams says "N open leads left behind", and the team's people show whose they are, with Move all leads beside each | `teams.test.ts`, `teams.spec.ts` | Yes, the command's test |
| 4, 5 | The sentences say that customers, orders, tasks and chats go too, and somebody back in a company with open leads and no team is warned | `user-roles.test.ts`, `teams.test.tsx` | Not run on the old code |
| 6 | The shared lock in all three, and in `attach_account_entity` | three races in `teams-work.test.ts` | Yes, "nothing waited" |
| 7 | Only somebody active counts as leading; an invited one shows "(invited)"; DEPLOY §4 step 6 says so | `queries/teams.test.ts`, `teams.spec.ts` | Not run on the old code |
| 8 | `peopleOnly` in both, and both are in the suite's list of commands for people only | `teams.test.ts`, `agent-refusals.test.ts` | Yes, `teams.test.ts` |
| 9 | Unchanged; one sentence in the help of Targets. Counting by the day's team is a follow-up | none | |

**The random changes:** seed 704660, printed in the test's name, 60 steps of team, role, owner and archiving. It took 4.0 s in the whole suite, and its file 6.8 s.

**Seat 9's findings.** The sentences and screens have new tests, but unless the table says so **they were not run against the old code**.

| # | What was done |
|---|---|
| 1 | Home's queues say what is true for somebody in no team |
| 2, 3 | The cutover names Lead converters for Move all leads, has everybody sign in a week before, and checks for invited people |
| 4 | A Store Manager stands in a second list, "works without a team", with the sentence that this is as it should be. DEPLOY and the cutover say who must have one |
| 5 | Add a team comes first; ten names and Show all; a company with no team has "Add a team in …" as its first line |
| 6 | The sentence follows a new read, `app.sizing_review_gap()`: nobody here, the lead has no team, only the person themself. Tests on Postgres in `sizing.test.ts` |
| 7 | Seat 20's 2 |
| 8 | The loader makes one team by the command and puts the reviewers in it, also on data loaded before; `demo-data.test.ts` |
| 9 | After an archive the focus goes to Add a team, and after the people of a team back to their button; the first is in the journey |
| 10, 11 | The note knows whether the team has a lead, what the person will see, and that a caller without a team can have no target. Team members marks callers too |
| 12, 14 | A sentence of their own on Home and Targets; both acceptance sheets corrected |
| 13 | The teams are read when a form opens and when the window comes back |
| 15 | The company is named in Add a team, the people list has Try again, and a refused team is shown under its company |
| 16 | Not here. `/leads` weighs about 0.29 kB a lead and passes 55 kB at 35 to 41 leads, 57 to 59 with 50; this slice is 0.13 kB of it by my count, 0.26 by seat 9's. The limit is untouched |
| 17 | The runner prints the last 40 lines of the server's log when the server ends on its own; tried by hand |

**What taking `main` in changed**
- `main` has its own `?person=` on Team members, from the palette's search, which shows the person alone. The Teams page's links use it now, so there is one way: the person is no longer put first in the full list, and their row no longer takes the focus. The journey was changed to match.
- `fu-group-writes`' lists of shared writes hold this slice's trigger and three team commands.
- Two expectations changed with finding 1 and 6, not to hide a failure: a General Manager's task on a lead in no team carries no team (`tasks.test.ts`), and an import reads the team in one statement more (`lead-guard.test.ts`).
- The whole `pnpm test`, cut short last time, showed two faults, both fixed: Teams used Tailwind's text sizes, and `playwright.config.ts` imported a file the merge rule does not watch. The log's name now stands in `e2e/setup/server-env.ts`.

**Checks, on the final code**

| Check | Result |
|---|---|
| `pnpm test:security`, whole, 54332, empty before it (0 tables), all 450 migrations | passed: db 118 files, 3,807; domain 193 files, 3,037; web 74 files, 824 and 3 skipped |
| `pnpm test`, whole | 12 of 12 tasks: domain 4,305, web 2,575 and 1 skipped, contracts 382, db 240, ui 216, tokens 209, tally-connector 148 and 1 skipped, voice-agent 71, voice 51, copy-lint 20 |
| whole typecheck, whole lint, `format:check`, `copy-lint` | clean |
| `pnpm build`, `js-budget` | 138 pages within budget; `/admin/teams` 203.4 of 210 kB, `/admin/users` 206.3 of 215. No existing limit raised |
| `db:generate`, `db:docs`, `machines:docs` | no schema change left; the documents are current |
| document links | one orphan, `vs-kit.md`, not this slice's |

**`EXPLAIN (ANALYZE)`,** on 54331 before `main` was taken in, not measured again
- The move of 5,000 leads with 5,000 customers, 2,000 tasks and 500 items: 963 and 987 ms, of which the trigger that takes a lead's work along 311 ms; with nothing to move, 11 ms. What is left on a team, read by an archive: 5.4 ms.
- Teams, its four statements: 2.5, 1.8, 0.1 and 0.5 ms. The choice of teams: 0.7, 0.4 and 0.1 ms. A team's people with 1,500 leads left behind: 0.03, 0.2 and 25.6 ms.

**The journeys: a trial only.** `teams`, `targets`, `admin`, `field-phones`, `handover` and `shell`, desktop-light, on 54332 after the suites, with `--ignore-snapshots`: **72 passed, 2 failed, 1 passed at its second try, 2 skipped.** All of `teams` and `targets` passed.
- `admin.spec.ts:30` looks for Kavita Rawat among the first 50 people of all companies, and the suites' people fill that page.
- `handover.spec.ts:127` waits for work to arrive through the outbox, as does `:65`, which passed at its second try. I put this down to the suites' events waiting before it; I did not measure it.
- All three passed on a fresh database before this round. Whether they do now is **not shown** until they run on one.

**To run on the fresh database:** the eighteen files of the earlier run and `shell.spec.ts`, each project.

**Decisions I took, for the lead to confirm**
1. **A won or lost lead may stay on an archived team.** Only open leads and those in nurture stop an archive. Later work about such a lead is read by the company's managers, as for a lead in no team, and by no team lead. The random test's rule is worded so. If "an item no team lead can read must not exist" was meant for these too, the archive must also count closed leads.
2. An archive is refused as well while open tasks or inbox items are left on the team (`team_has_work`). Customers left on it, by somebody who lost their role there, are not counted and do not stop it.
3. The sizing's sentence has a fourth case: somebody can review it by now, so work it out again.
4. Customer imports (`commit-accounts.ts`) take no lock; lead imports do. An inbox item about a customer or a project stays with its person's team.

**For the prep**
- `checks-ok` is needed for `playwright.config.ts`, `e2e/setup/server-env.ts` and the new line of `js-budget.json`.
- Pictures: new, `teams.spec.ts/teams`; changed, `admin.spec.ts/team-members`, `field-phones.spec.ts/team-member-phones`, `targets.spec.ts/home-executive` and `home-caller-no-target`. This list is from reading; no picture was compared, and `main` has just made the first two of the changed ones again.

Both databases are used. No server or run of mine is left.

### 24-12-2026, seat 4 (lane 756, cloud, Opus 5.6 at high): the points of the check, and the pictures

From `6af6e4066`. The numbers are those of seat 20's check at the end of this file.

| # | State | What was done |
|---|---|---|
| 1 | closed | `use-command.hook.test.ts` runs a counted refusal through `useCommand` on a mounted page. Without the lead's line it fails (the number is missing), with it it passes |
| 2 | closed, without the list of customers | The refusal says to finish the tasks on the customers' pages and the enquiries in Agent Inbox, in the dialog and in the plain sentence |
| 3 | closed | Change roles and the invitation say "the tasks and chats about their own leads"; the help of Team members says the same |
| 4 | closed | `lockOpportunityForOwner()` (`opportunity-shared.ts`): reads the owner, holds their team, then locks the lead; `nurture-opportunity.ts` and `log-call.ts` call it in place of `lockOpportunity()`. It is one short function besides the two lines, since the owner has to be read before the lead is locked |
| 5 | a follow-up | not touched |

**Finding 4, how it holds.** The owner worked for is the one of the locked row. If somebody gives the lead away between the two reads, the new owner's team is not held first; `crm.task.create` then holds it, as before this change. In that rare case the two can still stop each other for a second and one is refused with `concurrent_change`; nothing is half done.

**Tests, in `teams-work.test.ts`:** the change of team first in line and the work second, forced, for nurture and for a call logged. Both failed before the change with the refusal, and pass now: both are done and the calls are in the new team. A third, a lead given away while nurture waits, passed before and after: the calls are the new owner's.

**Pictures,** in the Linux image, each project on its own fresh database, `--update-snapshots=changed`, the four specs: 44 passed in each of desktop-light, desktop-dark and phone, none flaky.
- **New: `teams.spec.ts/teams.png` in all three projects.** The Teams page is new; it shows the snapshot company's one team, its two people and the caller who needs a team, all of the seed. Each was opened.
- **No other picture changed,** so the lead's from the line's own run stand for these four specs.

**Seen on the pictures, not changed**
- On the phone the arrow of the company's name touches the search icon for a long company name. The same top bar is in 15 older pictures (`duplicates`, `admin-agents` and others), so it is not of this slice.
- With one person in need of a team, the note says "1 person needs a team" and then "These people are callers ... until they are in a team". True, but plural.

**Checks**

| Check | Result |
|---|---|
| whole `pnpm typecheck` | 12 of 12 |
| lint of `packages/domain` commands and their tests, `apps/web/src/components` | clean (one finding in the new test, mended) |
| `format:check`, `copy-lint` | clean |
| unit tests | `@shakti/domain` 4,402 passed; `web` 2,791 passed, 1 skipped |
| on Postgres | 10 files of `@shakti/domain` that use the two commands or teams, 222 passed; 3 files of `web`, 93 passed |
| `pnpm build`, `js-budget` | passed; 138 pages within their budget |
| the journeys of the four specs | 44 passed in each project |

**Not repeated:** the whole security suite, the db suite (no table, function or grant changed) and the other journeys.

## Review

### 23-12-2026, seat 20 (lane 696), Opus 5.6 at high: the first of two, by data

Reviewed: the slice at `e52f18034`, the code this branch started from. **One high finding blocks the merge:** a change of team strands open tasks and inbox items that are about somebody else's lead, an out-of-limits sizing review among them. Three medium and five low follow. Every case ran as the role itself through the app's request context, row security on, on a database made new for this lane; `app_reader` was compared with `app_user` for each reader of the matrix and never differed.

**Findings**

| # | Severity | Where | What is wrong | What happens | Fix |
|---|---|---|---|---|---|
| 1 | **High**, confirmed by running | `0427_fu_teams_rls.sql`, `app.move_work_to_team()`: the updates of `tasks` and `inbox_items` | They take every open task and item **assigned to the person**, whoever owns the lead, and leave behind those on the person's leads that **somebody else** holds. A task is read only with its lead (`tasks_read`), so once the two carry different teams no team lead reads it | See the four cases under this table. The review of an out-of-limits sizing, which point 10 promises somebody always does, is read by neither team lead, not even by the one it is assigned to; the task stays open and nothing says so | Let an open task or item about a lead carry **the lead's** team: move those whose lead the person owns, whoever holds them, and leave the rest. Tests: the reviewer moves, the caller moves with a review open, and Move all leads before the change |
| 2 | Medium, confirmed by running | `apps/web/src/screens/audit.ts:1868`; `set-user-roles.ts` and `shared.ts` (`EntityRoleRow`) | The Activity log reads `roleKey`, while the command records `roleId` and `teamId` | A change of team shows "Roles: No access" before and after, and the counts. Nobody can learn from it which team a person left or joined, though the row holds both ids. The role half is on `main` too; the team half is new. `audit.test.ts:129` feeds a `roleKey` the command never writes, so it proves nothing | Record the role's key and the team's name beside the ids and show them; make the test's row the command's own |
| 3 | Medium, confirmed by running | `teams.ts`, `archiveTeam` | A team is archived while live leads are still on it, when their owner lost the role in that company (or, by reading, has left). The brief's reason, "point 4 took it along", does not hold for these | Two open leads stayed on an archived team: only the company's managers read them, and no screen says so | Count the open leads on the team too, and refuse or name the number before the archive. The lead decides which |
| 4 | Medium, confirmed by running | `en.json`, `users.rolesField.note` (`joins`, `moves`, `leaves`, at 0) | With no open lead the form says "They have no open leads to take along", or "No team lead will see their new work". Customers, won leads with their running orders, open tasks and chats go all the same | A caller with only won leads was put in No team: the team lead went from 15 pieces of work to none, the running order included, after a sentence that speaks of new work only | Say at 0 that customers, orders and tasks go along, or leave the team |
| 5 | Low, confirmed by running | `screens/user-roles.ts`, `teamNote()` | Somebody given a role again in a company they left still owns leads there, on their old team. With No team, which the form starts on, it says "Choose a team if this person works in one", since '' equals ''. The save then clears the team | The team lead read 15 pieces of work and then none, with no warning | Use the `leaves` note when they have open leads there and no team is chosen |
| 6 | Low, confirmed by running | `create-lead.ts:166`; by reading, `app.ingest_lead_write()` and `app.record_missed_call()` | They read the person's team without `holdPersonsTeam()` | A lead saved in a request begun before the change lands on the old team: the old team lead reads it, the new one does not. The builder says so (decision 1); saving the roles again mends it, but nothing shows that it is needed | Follow-up: take the shared lock and read the team again in these three |
| 7 | Low, confirmed by running | `queries/admin/teams.ts`, `teamsScreen` (`status in ('invited', 'active')`) | Somebody who never answered their invitation is named as the team's lead. The report says it is whoever "can sign in" | DEPLOY's check, "each team with its team lead", passes on a team nobody leads yet | Count active people only, or mark the name as invited |
| 8 | Low, confirmed by running | `set-user-roles.ts`, `invite-user.ts` | Neither is `peopleOnly`. Given the right by hand, an agent and an Executive's voice session put a person in a team by the invitation; Change roles is refused only by the definer, with no plain sentence. No agent holds the right, and I found no voice task that calls the invitation. On `main` too | None today | `peopleOnly: true` in both |
| 9 | Low, a question for the owner | `queries/sales/targets.ts`, `teamProgress()` | A team's figure is the sum of the people in it now | A call made in A counted for B the moment the caller moved, and A's figure for the day fell from 1 to 0, while A's target stayed. The rule is older than this slice, which makes it reachable | Say it in the help, or count by the day's team |

**Finding 1, the four cases** (the item of the last one was written by SQL, everything else by the commands):

| Case | Old team's lead | New team's lead | The person | Who else |
|---|---|---|---|---|
| The reviewer moves from A to B; the sizing's lead stays in A. The review | A's other team lead: not read, but read before | not read | not read, and gone from their own list | only whoever reads the whole company, such as the General Manager |
| The caller moves from A to B with a review open at A's team lead. The review | not read, nor is the lead any more | reads the lead, not the review | not read, as before | the same |
| Move all leads to a colleague in A, then the caller moves to B, as the form advises. The caller's open follow-up on such a lead | read before, not after | not read | not read, as before; none of the three can finish it (`task_missing`) | the same |
| An inbox item with A's team lead about a caller's lead; the team lead moves to B. The item | A's other team lead, who reads the lead: not read, but read before | read, with no customer's name on it and no lead behind it | read, without the lead | the same |

A new sizing of the lead does open a second review, for the right team lead; the first stays open.

**The fix of finding 1, tried** on this lane's own database and taken back: with the two updates choosing by the lead's owner instead of the assignee, A's other team lead reads the review, the follow-up (and may finish it) and the item, and B's team lead reads the review that came with the caller. Its plan with 5,000 leads was not measured. **It leaves one gap, older than this slice:** giving a lead to somebody of another team (`crm.opportunity.assign`, so Move all leads too) moves its callbacks and nurture calls only. Its follow-ups and inbox items keep the giver's team, so the new team lead reads the lead without them. A follow-up for the lead to place.

**Every case of the lane note**

| Case | Result |
|---|---|
| Who may make, rename, archive, put in, take out, invite into a team | Holds. The Executive in all companies or in the team's own; the Executive of another company, ten other staff roles, and the right at company scope only are refused, by command and by SQL. The four reads of the Teams page: the same. An agent and a voice session given the right by hand may read them; they are refused the three team commands and Change roles; the invitation is finding 8 |
| By SQL | Holds. No role deletes a team; a team of the whole group only in a request for every company; `app.move_work_to_team()` refuses without the right, outside the request, and to an agent or a voice session |
| From one company and from all | Holds. An Executive of company 2 makes and changes only its teams (`team_outside_scope`, `team_gone`) |
| A person of several companies | Holds. An Executive narrowed to one company is refused (`user_roles_outside_scope`). A change in one leaves the other's work alone; a change in both moves each to its own team; the audit row adds the two companies' counts together. A team lead of both reads each company's team, and both in the list of leads under All companies; that view's plain reads give own rows only (L1, not this slice) |
| Another company's team named by its id | Holds: `team_missing` to put in or invite, `team_gone` to rename, archive or open its people from outside, and a refusal by the database |
| Two Executives at once | Holds. Twelve rounds on one person with two teams and two roles: the last save wins, and role and work always agree. A form opened earlier that changes the role only keeps the other's team. Ten rounds of archive, join, rename and invite on one team: never an archived team with a person in it |
| Under load | Holds. 65 s in two runs of changes of team, assigns, Move all leads, tasks, nurture, inbox and archives on two callers and their 28 leads: no deadlock (one Move all leads met a task closed under it and was refused), and no lead, customer or task off its person's team |
| The last leader taken out | Allowed without a word in the form. The Teams page then says "No team lead" and lists the person as needing one; they read their own work alone, the caller loses nothing, the General Manager reads all; put back, they read it all again. A suspended leader is not named, and still counts as in the team |
| A caller joins with old leads | Holds: from the next request the team lead reads open, nurture, won and lost leads, customer, number, call, chat, quote, order, timeline, open tasks and inbox item, in tables, lists, search, queues and targets. The finished task stays unread, as designed |
| One leaves with open leads | Holds: the old team lead reads none of it, the new one all of it |
| Move all leads before the change | The open leads stay in A; lost and won leads and the order go to B, and the follow-up is lost to both: finding 1 |
| Move all leads after the change | The old team lead moves none (0), the new one may not give them to A's caller, the General Manager moves them back; won and lost leads stay in B |
| What each role reads | Eleven staff roles, each in A, in B and in no team, and a team lead and a General Manager of another company, at four moments: only the team leads' reading changed, and just as their team did. The caller reads the same throughout |
| Quotes and calls | With their lead, before and after |
| Targets | The caller's own target passes from A's team lead to B's; the team's stays with A. With no team none can be set (`target_caller_no_team`), by anybody. An archived team is not offered, and its past targets show its last name. Progress: finding 9 |
| The Inbox | Moves when the lead is the person's own; otherwise finding 1 |
| A lead of no owner | Stays with its team |
| A customer with leads of two callers of one team | Holds: when one moves, each team lead reads the customer through the lead that is theirs |
| An invitation never answered | Holds the team back from being archived until the person is taken out, also when suspended. Invited again into B they stay in A, as the form says. A lead cannot be given to them. Shown as the team's lead: finding 7 |
| `updated_at` and `updated_by` | Unchanged on all four tables after three moves |
| The audit trail | One row for each change, with ids and counts, on the person; a team's own rows name it before and after. The Executive reads both; the company's General Manager only the team's rows; a team lead and another company neither. The event holds the role's id and no name. What the screen makes of it: finding 2 |
| A session open during the change | Holds: the person's sessions and phones are ended with `role_changed`. Somebody signed in throughout, not changed themselves, reads the new work at their next request. A request already begun keeps the old rights until it ends: finding 6 |

**Suites run here,** through the lock, on this lane's database after the probes and with the slice's own function back in place: seven files of `packages/domain` (`commands/teams`, `sizing`, `admin-users`, `handover`, `queries/teams`, `reader-parity`, `needs-team`), 112 passed; three of `packages/db` (`teams`, `write-policies`, `shared-writes`), 266 passed; five of `web` (`components/teams`, `user-roles`, `in-team`, `audit`, `result`), 46 passed. They pass with finding 1 in the code: no test has work whose person is not the lead's owner.

**Read and found sound:** the migration's grants, `search_path` and refusals; the lock order; the forms send a team only when it was changed; the page's guard and menu entry; the copy but for findings 4 and 5; the lines the slice adds to DATABASE, SECURITY, DEPLOY, the cutover and the acceptance tests, against the code.

**For the lead at the merge:** `main` has migrations 0426 to 0428 of its own now (`fu_papers`), so this slice's three move after them. They redefine no function or trigger of 0427.

**Not run and not checked**
- The journeys: I cannot sign in to them here, and read `teams.spec.ts` in full. It makes the team and its people through the screens alone, and nothing in it is stubbed but Turnstile. It never changes the team of a person already in one, nor renames or archives an empty team. I read the changes to `admin.spec.ts`, `field-phones.spec.ts` and `uat.spec.ts` too. No journey opens Targets, Calling, Converting or Lead converters as somebody in no team, so the sentences of point 8 are held by component tests on Calling and Targets, and on the other two only by the test of `isInTeam()`.
- No screenshot was looked at: the Teams page has no baseline yet, and Team members' are to be made again.
- `pnpm build`, the page budget, lint, typecheck, the whole security suite, `EXPLAIN` and the time of 5,000 leads: the builder's figures stand unchecked.

### 23-12-2026, the lead's answers to this second review

Fix every finding of this review in the fix lane (704), 1 to 8 first, each with its test where code changes. Where a choice is open:
- **4:** a Store Manager does not need a team. "Need a team" names team leads, and callers whose role is to call; a Store Manager without one stands in the second list, "work without a team", with a sentence that this is as it should be when the shop is no part of a sales team. DEPLOY and the cutover's check then name who must have one, and can be met.
- **5:** Add a team stands at the top of the page whatever the lists hold. Each list shows ten and "Show all". When a company has no team, its first line is Add a team in this company, not a name.
- **6:** the sentence has three cases: nobody in this company can review (ask an Executive for a team lead or a General Manager); somebody can but the lead has no team (give it to a person in a team); only the person themself could (another person must). Whoever reads it is never told to ask themself.
- **7:** as seat 20's finding 2, already in hand.
- **8:** the loader makes one team by the command and puts the reviewers in it.
- **13:** the teams are read when the form opens.
- **16:** not here. It goes to `vs-leads`, whose list is new, with the check weighing a page of 50 leads.
- **17:** print the file's last lines when the server could not start; the owner's `checks-ok` covers it with the rest.

### 23-12-2026, seat 9 (cloud, Opus 5.6 at high): the second review, by use, at `4668a7ecd`

**No finding is critical or high: 8 medium, 9 low.** The screens do the first day's work from start to end, and nobody who needs a team is left out. What is wrong is mostly what is said: one untrue sentence on the team lead's Home, papers for the cutover that cannot be followed as written, advice about a sizing that does not help, and a log that shows a change of team as no change.

**How it was tried.** All 429 migrations and the seed ran from nothing on the lane's database, then a production build on port 3032. The first Executive came from `bootstrapExecutive`; thirty people in four companies, none in a team, were invited by the Executive through `admin.user.invite` (one never signed in), and 63 leads were added by their own callers through `crm.lead.create` before any team existed. Everything after that was done in the browser: signing in with the password and the authenticator code, five teams made on Teams, and all 21 people it named put in one by following their names.

| # | Rank | Where | What happens to a person | Shown by | Fix |
|---|---|---|---|---|---|
| 1 | Medium, confirmed | `apps/web/src/components/home/sections.tsx` (`LeadSection`, the queues; `TeamQueues` without `inTeam`) | A team lead without a team opens Home and reads two answers one under the other: "You are not in a team yet. Ask an Executive to add you to one." and, under Queues of your team, "Nobody on your team saves calls yet." Point 8 names this sentence as untrue; it was mended on Calling and not on Home, the first screen they see | Home of two team leads before the teams existed | Pass `inTeam={teams.length > 0}`, or leave the queues out with no team |
| 2 | Medium, confirmed | `docs/runbooks/cutover.md` §3, Sat 13:00 beside Sat 12:30 and Sun 10:00 | The importer, a General Manager by the runbook's own roles, is told to use "Team members › the importer › Move all leads". They get "We couldn't find this screen", and the row this slice wrote for Sunday says why: the Executive "alone can open Team members". On Saturday the leads stay with the importer | Signed in as a General Manager: Team members is refused; **Lead converters** offers Move all leads on their own row and works | Name Lead converters in the Sat 13:00 row (and in the list of what the runbook uses), or give the step to the Executive |
| 3 | Medium, confirmed | `cutover.md` Sat 12:30 | The new check passes while a caller has never opened their invitation: they are in a team and nobody "needs a team". Half an hour later Move all leads does not offer them, since it offers only people who have signed in, and their file cannot be passed on. An invitation's link lasts one day, and they were invited three weeks before | An invited caller in the team of RCREF is missing from the list; the active callers are in it | Add to the row: no one in a team still shows **Invited** (the people of each team show it), and have callers sign in once the week before |
| 4 | Medium, confirmed | `packages/domain/src/queries/admin/teams.ts` (`teamGap`), `cutover.md` Sat 12:30, `deploy.md` §4 step 6 | Every Store Manager stands under "need a team", since the role logs its own calls. The papers tell the Executive to put callers and team leads in teams and then expect the page to list nobody, so the check cannot be passed by following them. The way to clear it is to put a shop in a sales team, which shows its customers and leads to that team lead | Two Store Managers were on the list with everybody else placed | Say in both papers what to do about Store Managers, or keep the list to roles whose work is calling; the client decides whether a shop has targets |
| 5 | Medium, confirmed | `apps/web/src/components/teams/teams-screen.tsx` (`WithoutTeam` above the button) | On the first day the page is a yellow list of 23 lines. "Make the teams here" stands above it and **Add a team is below the bottom of a 1280 by 800 screen** (at 842 px); by keyboard it is the 24th stop. Each name leads to a form that sends them back: "This company has no team yet. Add one on the Teams page first." The list has no limit, so it grows with the staff | The page with 21 people and no team | The button above the list (the page's `actions`), and the list shortened to a few names with the rest on request, or below the teams while there is none |
| 6 | Medium, confirmed | `en.json` `sizing.result.nobodyToReview`, `customers.leads.unreviewedSizing`; `0427_fu_teams_rls.sql` (`open_sizing_review`) | The only Executive sizes a lead of their own in a company with an active team lead. They read "No one is there to review this sizing. **Ask an Executive to add a team lead** or a General Manager in this company, then work out the size again." They are the Executive, a team lead is there, and one more changes nothing: the lead has no team, and the definer takes only a team lead of the lead's own team. The sentence stays on the customer's page until a newer sizing is within limits or finds a reviewer | In RCREF with its team lead active and the other Executive suspended | Advise what works: another Executive or a General Manager. Or let any team lead of the company review a lead with no team, before the General Manager |
| 7 | Medium, confirmed; the fault is older, the use is new | `apps/web/src/screens/audit.ts:1868`, `set-user-roles.ts` (`before`/`after` carry `roleId`) | A change of team in the Activity log reads "Roles, before: No access, after: No access". The screen wants `roleKey` and the command writes `roleId`, and nothing shows the team. This slice makes the change move thousands of leads and gives that one row as its record | The log's detail after moving a caller from one team to another | Write the role's key and the team beside the id in the audit row, and show the team; a test on the command's own row, not on a made-up one |
| 8 | Medium, confirmed | `apps/web/scripts/demo-data-loader.ts:864` | The loader still says "No command makes a team, so the callers are not put in one with the Team Lead", and does not. In the screen review on that data the Sales Team Lead reviewer finds Home, Calling, Converting and Targets empty | Read, end to end; `wireframe-review.md` sets up no team afterwards | Make one team with `admin.team.create` and invite the reviewers into it |
| 9 | Low, confirmed | `teams-screen.tsx` `returnFocusTo` | After a team is archived by keyboard the focus is lost to the top of the page: it goes to the row's menu button, which the reload then takes away. After the people of a team it goes to the menu button, not to "7 people" that opened it | Keyboard pass | After an archive send it to Add a team; keep a place for the people button |
| 10 | Low, confirmed | `en.json` `users.rolesField.note.inTeam`, `joins` | "The team lead of this team sees this person's leads" and "The team lead will see them" are said of a team with no team lead, which is every new team; and of the team lead themself on joining, where the line that matters, what they will see, is gone | Invitation into a team with no lead; three team leads placed | Read whether the team has a lead (the options query can say it), and keep "This person sees …" for a role that reaches the team |
| 11 | Low, confirmed | `roles-field.tsx` (`no_team`), `users-screen.tsx` | For a caller the form says only "Choose a team if this person works in one", and Team members shows no sign, while Teams says they need one because no target can be set. Whoever invites a caller is not told | 15 callers and two Store Managers, none marked | Say the target in the note, and mark them as Teams does |
| 12 | Low, confirmed | `home` caller section, `targets-screen.tsx` (Targets now) | A caller with no team reads "Your team lead sets your targets", with no team lead; on Targets with nobody to choose, "Choose who it is for and what to count above" points at nothing | Home of a caller; Targets of an Executive, a General Manager and a team lead | A sentence of their own for each |
| 13 | Low, confirmed | `users/page.tsx`, `roles-field.tsx` | Two tabs: with Team members open while the teams are made in another, the form still says "This company has no team yet. Add one on the Teams page first." Doing what it says loses the half-filled invitation | Two tabs of one Executive | Read the teams when a form opens |
| 14 | Low, confirmed | `docs/13-client-packs/uat/sales-team-lead.md`, `general-manager.md` step 11 | Step 2 (the leaderboard) cannot pass without a team either, though the sheet says "steps 1 and 3 to 8"; the General Manager's step 11 sets a target for a team and its sheet asks for none | Home without a team has no leaderboard; the sheet read | "Without a team no step can pass"; one line in the General Manager's "Before you start" |
| 15 | Low, confirmed | `team-dialogs.tsx` | With one company viewed, Add a team does not say which company the team will be in. With the people's list out of reach there is no way to try again but closing it. A role refused for its team does not name the company when four are shown | Read in each dialog | Name the company in the dialog; Try again in the list |
| 16 | Low, confirmed; not this slice's fault | `js-budget.json`, documents, `/leads`, 55 kB | A caller with a full page of 50 leads gets **56.9 kB**, over the limit whose reason says it "leaves room for a full first page"; with one lead it is 46.0. The journey sees few leads and passes. This slice's words are 0.26 kB of it, so it was 56.6 without them; the limit is now crossed at about 41 leads | The page's HTML, gzip, as the check counts it | A slice of its own; the check should weigh a page of 50 leads |
| 17 | Low, confirmed | `playwright.config.ts` | When the journeys' server cannot start on a developer's machine the run still fails at once, but says only "Process from config.webServer was not able to start. Exit code: 127". The reason is in `apps/web/next.log`, which the message does not name; before, it was printed. CI loses nothing (see below) | A run whose server could not start | Pipe through `tee`, or print the file's last lines on failure, as CI does |

**The two changed checks weaken nothing.**
- **`js-budget.json`:** `/admin/teams` is 210 kB, measured here at 199.3; the file's rule, the measured size plus 5 %, gives 209.3, rounded up as its neighbours are. All 138 pages are within their limits and no limit is raised.
- **`playwright.config.ts`:** CI sets `E2E_EXTERNAL_APP`, starts the server itself, waits for it with `wait-for-app.mjs`, already writes `next.log`, and prints it on failure, so this block does not run there. A server that does not start still fails the run, in both places. No timeout, retry or comparison changed. `e2e:snap` gains a log it did not have.

**The refusals**

| Dialog | Refusal | What it says | Can the person go on? |
|---|---|---|---|
| Add a team | nothing filled in; a name taken in other capitals and spaces; a company no longer viewed (switched in another tab) | each names what to do, the first two at the field | Yes; for the third, after changing the company at the top |
| Rename | empty; taken; archived or out of view | the same; "We couldn't find this team … Refresh the page" | Yes |
| Archive | people in it, a suspended one counted; archived or out of view | "3 people are still in this team. Move them to another team in Team members, then archive it." | Yes |
| People of a team | out of view | "We couldn't find this team …" | By closing it |
| Invite, Change roles | the team archived meanwhile; an email in use; no role chosen | "This team is not available for this company. It may have been archived. Choose another team." | Yes: another team saved at once |
| All of them | no signal | "Something went wrong on our side. Please try again in a minute." | Yes: the form keeps what was typed and the next press saved it once. The words blame the BOS for the phone's signal; they are every form's, not this slice's |

**What holds**
- **The first day:** five teams and 21 people placed through the screens, a minute of machine time and five presses a person. The list emptied as they were placed, and a person of two companies was placed in both at once. Nobody was missing from it: the executives, managers, accounts, HR, projects, field and stock people need no team.
- **The work follows:** the team lead saw 55, 1 and 3 leads added before the team, with "Last change" as it was. A caller moved to another team was gone from the first team lead's list at the next load and in the second's, and was asked to sign in again.
- A real double click, and Enter pressed twice, made one team and one message. The rename of a team another Executive had just renamed was taken; the last one stands.
- **Without a team,** Calling, Converting, Lead converters and Targets give the true reason, also for a team lead of two companies; a General Manager is told to ask an Executive, an Executive is taken to Teams.
- **Keyboard alone:** add, rename, archive, the people of a team, a person's row, Change roles. Focus is right but for finding 9. **Axe:** none on the page, Rename, Archive and Team members in light, dark and phone, the two the report had left out among them.
- **Light, dark and 400 px:** nothing cut, overlapping or out of line, also with a name of 60 letters. On a phone the company switcher's arrow touches the search icon in the top bar, which is the shell's.
- **The papers:** DEPLOY steps 5 and 6, the Executive's sheet steps 2 and 3, the Sales Team Lead's steps 1, 3, 4, 7 and 8, the General Manager's step 11 and the test accounts' team: the names of buttons and the order are right, but for findings 2 to 4 and 14.
- **Reads that grow:** the unreviewed sizings, which the report had measured with none, took 1.9 ms for a customer of 50 leads with 200 sizings and 20,000 timeline rows, on their indexes. The four reads of teams are as the report has them. Only the list of finding 5 grows without a limit.
- **Words:** none outside the catalogue in the slice's components; `copy-lint` clean.

**Ran:** the migrations, the seed and the build from nothing; `js-budget`; `copy-lint`; the links (one orphan, `fu-group-writes.md`); 18 unit files of `web`, 153 passed; then, on the same database after `e2e:seed`, `teams.spec.ts`, `leads.spec.ts` and `targets.spec.ts` with their sign-ins on all three projects: **97 passed, none failed**, the leads page's weight among them.

**Not run:** the security suites, which the builder's seat runs, and `packages/domain`'s tests; the other journeys; any comparison of pictures (`--ignore-snapshots`), so the new baseline of `teams.spec.ts/teams` and the changed ones are still to be made. The cutover was followed on the screens, without real files, and the acceptance steps on prices, tax, credit and orders were not. Phone and dark were looked at after the teams existed: finding 5's place of the button is measured on a desktop only.

No server is left running. The lane's database has been used by the walk and the journeys' seed.

### 23-12-2026, seat 20 (lane 750), Opus 5.6 at high: the check of the fixes, at `77cbda0bb`

**Verdict: not yet to the owner's label. One line blocks it.** Taking the merge line in put `count: result.count` in the wrong function (finding 1), so the archive dialog no longer says how many leads are in the way, and the journey `teams.spec.ts:281` waits for that sentence and must fail. With the line put back, **yes**. The High finding of the first review is closed, and nothing found in the database blocks.

**Findings**

| # | Severity | Where | What goes wrong, for whom | How confirmed | Smallest fix |
|---|---|---|---|---|---|
| 1 | Medium, **blocks** (the journey cannot pass) | `apps/web/src/components/screens/use-command.ts`, `useCommand`, the `failure` after `field: result.field` | In `656298761` the line `count: result.count` was in `useCommand`; in `77cbda0bb` it is only in `useQuery`. An Executive who archives a team reads "Open leads are still on this team. Move all leads of the people who left it first", without the number and without where to press; the same for people and for open work. The three sentences with a number are never shown. The 120 component tests pass all the same: none runs a counted refusal through the hook | Run: archived a team with 2 open leads in the browser. Read: both parents of the merge. The journey itself was not run | Add `count: result.count,` in `useCommand`, and one test of the hook with a counted refusal |
| 2 | Medium | `en.json`, `teams.archiveDialog.workOnTeam` and `errors.team_has_work` | The refusal for open work is hard to follow. It says "finish it on the customer's page", but an enquiry passed on is finished in the Agent Inbox (the customer's page has no button for it), it is called a chat, and no customer is named. The Executive cannot tell which of the company's customers to open | Run: a team with one task on a won lead and one enquiry of somebody who left; the customer's page and the Inbox opened | Follow-up: say "tasks on the customers' pages, enquiries in Agent Inbox", and list the customers in the people of the team |
| 3 | Low | `en.json`, `users.rolesField.note.joins`, `moves`, `leaves` | "Their … tasks and chats go along" is not true of work on somebody else's lead, which now stays with that lead, rightly. A team lead moved from Kota to Ajmer held a review, a task and an enquiry on a caller's lead: all three stayed, and the lead's page answered "We couldn't find this screen" | Run, on the screens | Follow-up: "with their customers, their orders, and the tasks and chats about their own leads" |
| 4 | Low | `nurture-opportunity.ts`, `log-call.ts` (through `createCallTask`, `tasks.ts:72`) | They hold the lead first and its owner's team after; a change of team holds them the other way round. When a team lead sends a caller's lead to nurture at that moment, the two stop each other for a second and one is refused (`concurrent_change`). Nothing is half done, and pressing again works. It was so in the code of the first review | Run: 3 of 3 with the order forced; 5 refusals in 45 s of seven people at once. `log-call.ts` by reading | Follow-up: `holdPersonsTeam()` for the lead's owner before `lockOpportunity()` in both |
| 5 | Low | `app.teams_work_left()`, `reopen-opportunity.ts` | A lost lead of somebody who left can be opened again on an archived team, also at the very moment of the archive. The company's managers read it, and no screen says that its team is gone | Run, both orders | None needed now; if wanted, a reopen clears the team when it is archived |

**Finding 1 of the first review: closed.** Every case ran through the commands, and who reads was asked as each person, row security on. "Managers" are the General Manager and the Executive, who read the work in every case.

| Case | Who reads the open work before | After |
|---|---|---|
| The reviewer moves from A to B | A's two team leads, managers | A's other team lead, managers |
| The caller moves from A to B with a review open | A's team leads, managers | B's team lead, who could finish it, managers |
| Move all leads, then the caller moves: their follow-up | A's team leads, the caller, managers | A's team leads (one finished it), managers |
| An item held by A's team lead, who moves to B | A's team leads, managers | A's other team lead, the holder, managers |
| **Sizing of a lead in no team** | the General Manager, for whom the review is opened (`no_team_lead`), the Executive | caller joins B: B's team lead too; a new sizing opens one for B's team lead; caller taken out again: managers |
| The only team lead of A, who holds a review, moves away | that team lead, managers | managers; a new sizing goes to the General Manager; the next team lead of A reads the first one |
| **Archived team:** a lost lead opened again, with a new task, review and item; a task on a won lead | managers; the item its holder too | lead given to a caller in A: A's team leads read all of it; the won lead's task stays with managers |
| **Given away twice,** A to B to C, and back to A: a review, two tasks, an item of the caller, an item of nobody | A's team leads, managers | B's, then C's, then A's team lead each time, all of it; the callback goes to the new owner |
| Work written after the lead went to B, for A's team lead | not applicable | B's team lead, managers; an item its holder too. The old owner and A's team lead with the form still open are refused (`lead_missing`) |
| Lead given to nobody (by SQL: no command does it) | A's team leads, the caller, managers | managers; given to B's team lead: they read all of it |
| Owner out of the company, back in B, then another role in C, then no team | A's team leads, managers | A's, then B's, then C's team lead, then managers |
| An item about the customer, when lead and customer are given to B | A's team leads, its holder, managers | the same people; B's team lead does not (decision 4) |

**Two changes at once,** on two connections with the first held open:

| First | Second | Who waited, and the end |
|---|---|---|
| Caller A to B | a task for A's team lead on their lead; and the other way round | the second waited; both done, all of it in B |
| Lead given to B | its old owner A to C; and the other way round | the second waited; the lead and its work in B |
| Lead given to B | the same lead given to C | the second waited and won; all in C |
| Lead given to a person | that person changes team; and the other way round | the second waited; all in the person's new team |
| A task finished | the lead given to B | the second waited; the task stays finished in A. The other way round, finishing it is refused (`forbidden`) |
| An item written | the lead given to B; and the other way round | the second waited; the item in B |
| A task on a lost lead | its team archived | the archive waited, then refused (`team_has_work`). The other way round the task is written on the archived team, for the managers |

Then 45 s of seven people at once on 24 leads (changes of team, assigns, Move all leads, tasks, items, nurture, reopen; about 1,200 commands): no lead, task or item off its team at the end, and only finding 4's refusals.

**What the two triggers cost.** Turn about with and without them, rolled back each time, 3,000 leads with 12,000 tasks and 3,000 items on one caller beside 15,000 leads with 60,000 tasks; middle values, machine load about 2 of another lane:

| | With | Without | Tries |
|---|---|---|---|
| Save a task (the command) | 20.1 ms | 19.7 ms | 15 |
| Save a task (the insert alone) | 3.3 ms | 3.2 ms | 15 |
| Save a lead whose team stays (to nurture) | 65.6 ms | 64.1 ms | 15 |
| Give one lead to another team | 27.2 ms | 25.4 ms | 15 |
| Move all leads, a full run of 500 with 2,000 tasks and 500 items | 10.1 s | 9.7 s | 5 |
| Change of team with all 3,000 leads | 1.49 s | 0.36 s | 5 |

The trigger finds a lead's work by index (`tasks_opportunity_idx`, `inbox_items_subject_idx`). Move all leads takes its 10 s without them too, about 20 ms a lead, each through the assign command.

**The correction of old rows.** A second database at 0446 with four companies, 20 teams (4 archived), 30,000 leads, 120,000 tasks and 150,000 items, two thirds of the open work about a lead on a wrong team or none; then 0447 to 0450 in one transaction, as the migrator runs them:
- **Changed:** 50,000 of 90,000 open tasks and 50,000 of 60,000 open items about leads, the team alone; afterwards none is off its lead's team, and none is on another company's team.
- **Not changed:** 30,000 finished or cancelled tasks, 30,000 done items, 60,000 items about customers and projects, every lead, customer and team, `updated_at` and `updated_by` of every row, the audit, outbox and timeline tables.
- **Time and locks:** 5.3 s in all, 2.4 for the tasks and 2.9 for the items. `tasks`, `inbox_items` and `account_entities` are closed to readers and writers from the first statement to the commit; `opportunities`, `teams` and the roles can be read and not written. A request waits up to 10 s, so none should fail at this size. No hosted database exists today.
- **A second time:** 0 and 0 rows.
- Two live teams of one name in a company would stop 0447 at its index. By reading; no command could make such teams before.

**The merge `77cbda0bb`.** Functions with their grants, triggers, policies and constraints were read out of the database at 0446 and at 0450 and compared: only what the slice means to change differs. The four functions it takes over (`attach_account_entity`, `ingest_lead_write`, `record_missed_call`, `open_sizing_review`) keep everything their latest earlier text had, but the refusal of a lead in no team, which the slice lifts; no policy changed. 451 journal entries in order of time, the snapshots linked. Of the 17 files both sides changed, one is wrong: finding 1. The catalogue has every sentence of both sides.

**The findings of the two reviews**

| First review | State | How checked |
|---|---|---|
| 1 | closed | above |
| 2 | closed | the log reads "RCREF: Sales Team Lead, Kota team" before and "Ajmer team" after |
| 3 | closed but for finding 1 here | refused; "2 open leads left behind"; Move all leads from the team's people moved them |
| 4 | closed; finding 3 here is what is left of the wording | the form opened for five changes |
| 5 | closed | by reading and `user-roles.test.ts`, which was not run here |
| 6 | closed | `teams-work.test.ts` run; the races above |
| 7 | closed | `queries/teams.test.ts` run; "(invited)" read |
| 8 | closed | `peopleOnly` in both; `agent-refusals.test.ts` run |
| 9 | left on purpose, a follow-up | the lead's answer |

| Second review | State | How checked |
|---|---|---|
| 1 | closed | Home as a team lead in no team |
| 2, 3, 14 | closed | the papers read |
| 4 | closed | DEPLOY and the page's code read; no Store Manager was on the page I opened |
| 5 | closed | Add a team stands above the list |
| 6 | closed | `sizing.test.ts` run; the sentences read, not met on a screen |
| 7 | closed | as 2 above |
| 8 | closed | the loader read, not run |
| 9, 13 | closed by reading | not tried by keyboard or with two tabs |
| 10, 11 | closed | the notes and Team members' "No team" |
| 12 | closed | Home of a caller, Targets of a team lead |
| 15 | closed by reading | the dialog with all companies asks for one |
| 16 | left on purpose, to `vs-leads` | the lead's answer |
| 17 | not checked | |

**The sentences, by three people** on the running app:
- **A team lead in no team:** Home, Lead converters and Targets say "You are not in a team yet. Ask an Executive to add you to one." True, plain, and says what to do. Calling and Converting open on their own queue, and what they say there is true.
- **A tele-caller in no team:** "No target can be set for you until you are in a team. Ask an Executive to add you to one." True and plain. Nothing on Home, Calling or the customer's page is untrue for them.
- **An Executive who archives a team:** "2 people need a team", the leads left behind and Move all leads lead to the end. The refusals are true, but lack their numbers (finding 1), and the one for open work cannot be followed (finding 2). The note in Change roles says too much about tasks (finding 3).

**The builder's four decisions**
1. **Accept.** A won or lost lead may stay on an archived team: managers read it, and all work written there later. Whoever opens it again is a manager, so they know of it.
2. **Accept.** Without it, open work would be left on a team nobody leads. The sentence needs finding 2.
3. **Accept.** It is true, and says who should work the size out again.
4. **Accept.** The person and their team lead read such an item, so it is never lost. Customers imported in the moment of a change are mended by saving the roles again.

**Ran:** 11 files of `packages/domain`'s security suite (261 passed), 3 of `packages/db`'s (551), 2 unit files of `packages/db` (4), the component tests of Teams and the shared screens (120).

**Not checked:** the journeys and every picture; the whole suites, typecheck, lint and the build; phone, dark and keyboard; the sizing sentences on a screen; the General Manager's own screens (what they would do was tried as the Executive); the loader; item 17 of the second review.
