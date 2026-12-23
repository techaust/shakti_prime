# A right that cannot be decided is refused

| | |
|---|---|
| Branch | `fix/fu-scope-null` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the function every right on a row goes through |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 8 (lane 581), Opus 5.6 at high, 23-12-2026 |
| State | early check: all four points built |
| Next step | the lead reads the early check; there is no screen |

## Brief
The review of fu-sales-truth found (its finding 6, reproduced) that a team lead who views All companies can merge away a customer whose lead belongs to another team. `app.scope_ok()` answers null, not false, when the caller holds a permission for a team and the request carries no team; a definer that asks `if not app.scope_ok(...)` then refuses nothing. Row policies are not affected: null denies there. Read that finding first (`git show origin/fix/fu-sales-truth:docs/runs/phase7/fu-sales-truth.md`), SECURITY §3 and the function's latest text. **Needs:** nothing unmerged.

1. **Prove it,** one test for each live definer the finding names (`merge_customers`, `unmerge_customers`, `merge_leads`, `customer_held_by`, `enquiry_holder`, `lead_phone_status`): a team-scoped caller with no team in the request, on a row of another team. Each is seen to fail first, or the report says why it cannot.
2. **Mend it at the root:** `app.scope_ok()` never answers null. No definer is redefined for it.
3. **The whole class.** From the catalogue, every function of `app` that answers a boolean and decides a right, and every place a definer, a check or a trigger negates one or compares with something that may be null (`not f(...)`, `<>`, `not in`). A table in the report: the function, whether it can answer null, who negates it, what happens then. What lets somebody through is mended here, with its test; what only refuses too much is listed. A test over the catalogue then holds that every right-deciding boolean of `app` answers true or false for a request with no team, no person, no company and no role.
4. **The cost.** `scope_ok()` is inlined into the policies. Show the plans of the board, the lead list, the orders and the customers before and after, for a tele-caller, a team lead and an Executive: the same indexes, no slower at p95 beyond the noise. If it stops being inlined, find the form that is.

**Early check:** all four points; there is no screen.

**Files owned:** one migration with `scope_ok()` and what point 3 finds, their tests, SECURITY's line.

**Do not touch:** who holds a right; `app.merge_customers()` itself (fu-joined-customers redefines it), `app.request_covers_group()` (fu-test-suites, fu-group-writes): name a line they need instead.

**Review checklist:** every role by company, narrowed and under All companies: nothing a person may do today for their own rows is refused; an agent and the workers keep their writes; the plans; the catalogue's test fails when the old text is put back.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-scope-null <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-scope-null blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, seat 8: early check (all four points)

**In short.** `app.scope_ok()` now answers true or false, never null, through one migration (`0415_fu_scope_never_null.sql`, the function's text wrapped in `(...) is true`). It closes seven definers, not six: `app.hand_over_customer()` had the same hole and the finding did not name it. Over the whole catalogue nothing else lets somebody through. The plans of the four reads are word for word the same. One consequence needs the lead's eye (Open question 1).

**Point 1, the proof.** `packages/db/tests/security/scope-without-team.test.ts` (15 cases), written before the change. A Sales Team Lead of companies 1 and 2 under All companies, each time on a row of another team of company 1. On the old function:

| Definer | The old answer | Now |
|---|---|---|
| `merge_customers` (own customers both sides, the merged one's lead another team's; and a customer another team holds, either side) | `merged` | `held_by_other`, nothing moved |
| `unmerge_customers` (a merge a General Manager made) | `undone` | `held_by_other` |
| `merge_leads` | `merged`, the lead closed | `held_by_other` |
| `customer_held_by` | false | true |
| `enquiry_holder` (by customer, by number) | nobody | the colleague |
| `lead_phone_status` | `clear` | `held_by_other` |
| `hand_over_customer` (**not in the finding**) | `moved` | `held_by_other` |

All seven failed first; there is none I could not make fail. The two wholly-another-team customers the finding saw refused by the timeline's insert policy do merge when the definer is called directly, so that policy only stopped the command. `hand_over_customer` is reached through `crm.opportunity.assign` only after the lead's own write policy, which refuses the same caller, so I found no way to it from a screen. The command itself is held in `packages/domain/tests/commands/duplicates.test.ts` (1 case: `crm.customer.merge`, under All companies and in the one company; it merged before).

**Point 2, the mend.** No definer is redefined. Every role (staff, agents, the workers) by every permission by nine owner and team pairs, in company 1 and in both, answers what the grants say (one case of the same file); a caller's own rows, their team's in the one company and a General Manager's still merge, undo and join.

**Point 3, the class.** Read from the live catalogue: 631 functions of `app`, 78 answering a boolean, 506 policies, every check constraint and trigger condition. No check constraint and no trigger condition calls a function of `app`.

| Function | Can it answer null for what a request lacks? | Who negates it | Then |
|---|---|---|---|
| `scope_ok` | **yes**: `team` held and no team, or `own` or `team` held and no person | the seven above | **let through; mended** |
| `voice_command_session_ok` | only with a live session of the caller's and no session in the request (by reading) | nobody: it is the check of `voice_commands_insert` | refuses, as a false would; left |
| `dispatch_needs_eway` | yes, on purpose: the caller may not be told, or a draft | nobody; the gate itself reads the value and refuses a null | shows less; left |
| `has_perm`, `role_may_hold` | only for a null argument | every definer; `role_permissions_holder_guard` | every caller passes a constant or tests the null first (`stock_move`, `stock_return_create`, `next_document_no`); nobody |
| `request_is_person` (34), `is_agent_request`, `request_covers_group` | no | definers, triggers, three read policies | decided |
| `account_in_scope`, `contact_in_scope`, `may_confirm_order`, `order_finance_readable`, `whatsapp_send_scope_ok`, `customer_held_by`, `project_is_mine`, `caller_profile_manages`, `visit_project_open`, `hr_manages`, `expense_manages`, `attendance_manages`, `attendance_covers`, `target_caller_ok`, `target_caller_in_team`, `stock_count_hidden`, `stock_count_hides`, `file_is_filed`, `file_is_sensitive`, `vault_upload_readable`, `agent_run_of_caller`, `expense_draft_is_mine`, `notice_recipient_ok` | no: `exists (...)`, or the missing value is tested first | definers, triggers, four count policies, the document policy | decided |
| `order_dispatch_payment_gate` (text) | yes, for an order outside the request's companies | `dispatch_gate` compares it with `open` | the dispatch and its order share a company, and the loan gate after it refuses a null; nobody |

Comparisons with who is asking, and no function between: `target_actuals`, `caller_profile_people`, `handover_candidates`, `contact_phone_status`, `order_loan_gate`, `create_project`, `tally_tombstone`, `open_sizing_review` and `leave_requests_guard` test the person and the team for null first, or ask through `exists`. Two patterns are open by design and unreachable in a request:
- 77 functions write `not (p_entity = any (...))`, which a null **company argument** passes. No request setting gives one; every statement after it matches on `entity_id = p_entity` or inserts it into a column that takes no null. The three `erase_privacy_*` helpers and `record_import_purge_failure` do not match on it again: the first are granted to no request role, the last writes a job's failure for the platform.
- Eleven triggers skip their check when there is **no person** (`app.user_id() is not null and not ...`), for seeds and migrations; `withRequestContext()` always sets one.

The catalogue's test, `packages/db/tests/security/right-deciders.test.ts` (3 cases): it lists from the catalogue every boolean function of `app` that only reads (54), so a new one is held to it unasked, and calls each without every choice of team, person, company and role, with every permission held at each scope or none (80 requests). Each answers true or false or refuses with 42501; `dispatch_needs_eway` alone may answer null, with its reason. With the old text put back it fails, naming `scope_ok` 20 times and nothing else. Its limit: the arguments name no real row, so a null that needs one (the voice session's) is found by reading, not by it.

**Point 4, the cost.** 50,000 leads and customers in two companies and 15,000 orders, on the slot; 64 statements: the board, the lead list, the orders and the customers, 50 leads written, 50 orders written, and the function alone over every lead read, for a tele-caller, a team lead in one company and under All companies, and an Executive.
- **Still inlined:** no plan calls `app.scope_ok()`.
- **Plans, costs included:** all 52 statements of the four reads are identical word for word (their policies state the scope inline and never called it). The 12 that do use it keep every node, index, estimate and cost, and differ only by `IS TRUE` in the filter. `coalesce(..., false)`, the finding's form, is inlined too but changes the row estimate of 8 of those 12, which is why it was not taken.
- **Indexes, the same before and after:** the board `opportunities_entity_owner_idx` (tele-caller, team lead under All companies), that with `opportunities_entity_team_idx` (team lead in one company), and a scan of the whole table for the Executive, who reads all of it; the lead list `opportunities_entity_owner_idx` (tele-caller, team lead under All companies) and `opportunities_keyset_idx` (team lead in one company, Executive); orders `sales_orders_entity_created_idx` in one company and `sales_orders_created_idx` in several; customers `accounts_name_id_idx`; writes the primary keys.
- **Times,** 240 runs each in 24 slices, old, new and old again in turn, no other heavy command running. The last two columns are the 95 % band of the difference at p95; old against itself is the noise.

| p95, ms | old | new | old again | new less old | old again less old |
|---|---|---|---|---|---|
| Tele-caller: board | 48.0 | 52.2 | 51.0 | -0.5 to 9.5 | 0.2 to 8.7 |
| lead list | 30.5 | 33.7 | 31.7 | -3.8 to 7.3 | -5.7 to 6.5 |
| orders | 43.0 | 41.6 | 49.3 | -9.2 to 4.6 | -3.3 to 12.8 |
| customers | 56.6 | 56.5 | 57.8 | -5.2 to 7.8 | -4.1 to 6.5 |
| 50 leads written | 6.2 | 6.0 | 5.8 | -1.9 to 1.9 | -2.1 to 0.7 |
| Team lead, one company: board | 64.5 | 62.9 | 64.2 | -5.0 to 4.8 | -7.7 to 7.1 |
| lead list | 29.0 | 30.4 | 33.6 | -1.9 to 5.4 | -1.7 to 9.4 |
| orders | 51.0 | 47.9 | 49.4 | -7.9 to 5.1 | -8.6 to 8.2 |
| customers | 61.8 | 58.3 | 58.3 | -7.3 to 4.6 | -7.2 to 5.7 |
| 50 leads written | 5.3 | 5.2 | 5.8 | -4.5 to 2.2 | -3.8 to 1.7 |
| Team lead, All companies: board | 9.8 | 10.1 | 10.3 | -1.7 to 2.7 | -1.0 to 1.8 |
| lead list | 5.4 | 5.0 | 5.9 | -2.3 to 0.7 | -1.7 to 1.5 |
| orders | 38.6 | 40.9 | 39.9 | -3.2 to 4.9 | -4.2 to 4.2 |
| customers | 47.5 | 46.8 | 48.4 | -3.3 to 4.3 | -2.3 to 4.2 |
| 50 leads written | 2.0 | 2.0 | 2.0 | -1.4 to 0.2 | -1.4 to 0.5 |
| Executive: board | 137.0 | 135.3 | 138.7 | -8.6 to 4.1 | -6.1 to 7.5 |
| lead list | 29.7 | 27.8 | 30.9 | -7.6 to 3.1 | -4.9 to 4.5 |
| orders | 46.4 | 51.9 | 48.9 | -2.0 to 12.4 | -4.0 to 9.9 |
| customers | 37.3 | 36.4 | 38.8 | -2.2 to 2.3 | -0.4 to 4.3 |
| 50 leads written | 4.3 | 4.4 | 4.5 | -0.1 to 0.2 | -0.0 to 0.5 |
| the function over 50,000 leads | 220.0 | 220.7 | 215.9 | -17.5 to 18.3 | -18.6 to 5.5 |

No band of the new form, in these or in the seven cases left out (orders written, the function over fewer rows), lies wholly above nought. A first run in six longer blocks showed p95 a little higher for the new form in most cases, plain reads with identical plans among them; that is why the run above has old against itself.

**Checks.**
- `pnpm test:security` on the migrated database: db 3,573 of 3,573 (112 files); domain 2,743 of 2,744 (180 files); it then stopped, so the web suite ran by itself: 779 passed, 3 skipped (70 files). The one failure, `search.test.ts` "searchPeople puts the exact name first", is chance and not this slice's: its random tag held a run of `aaaaaa`, so the misspelt name scored the same as the right one (1 and 1, read back from the rows; 19 of 20,000 random tags do it). The file then passed 3 times of 3 (16 cases). There is no single run with exit 0.
- `pnpm typecheck` 12 of 12; the whole-repository `pnpm lint` exit 0 (and `eslint --max-warnings 0 packages/db packages/domain/tests` clean); `format:check` clean; unit tests db 208 of 208, domain 4,266 of 4,266; `db:docs` and `machines:docs` regenerated (only the migration's name changed in `docs/data`).
- `check-doc-links.py`: one line, this run file itself, which no document links to; that was so at the start mark, and the list is the lead's.
- After measuring, the migration's own text was put back, the made-up rows removed, and the two new files passed again (18 of 18).
- Not run: `pnpm build`, the JavaScript budget, copy lint and journeys (no screen, copy or `apps/web` file changed).

**Assumptions.**
- The mend sits in the function (`is true`), not in its two comparisons, so a null permission name is refused too.
- `voice_command_session_ok` is listed and left, since it only refuses.
- `pnpm test:security` first stopped with "Exec format error"; `repair_pnpm_self_install` of `lib.sh` (hybrid, §2) mended it, and nothing was installed.

**Open questions, for the lead.**
1. **A team lead who works in several companies can no longer merge their own team's customers.** `actions/duplicates.ts` runs a merge, its undo and a lead merge with every company the caller works for, so such a person never carries a team there. They were let through only by this fault; now a row of a team member is refused with "A colleague already looks after this customer". Their own rows still merge, and a team lead of one company is not touched. They mostly do not see such a card either, because the read policies already hide their team's rows under All companies. If they should merge them, the request must carry the caller's team in each company; that is a change to the request's context and to the merge definers, which fu-joined-customers holds.
2. The chance failure of `search.test.ts` belongs to fu-test-suites: a misspelling that always changes the letters would end it.

### 23-12-2026, the lead's answer

**The early check is the whole slice: it goes to its two reviews.** On question 1: the refusal stands until fu-customers-across, whose point 3.3 runs a merge narrowed to the pair's company; that slice waits for this one. Question 2, the search test's chance failure, goes to the tests slice fu-aged-suites.

## Review

### 23-12-2026, seat 13: the second review (lane 652)

Opus 5.6 at high. Reviewed `bf206cc55` (the code; only this file changed after it) with nothing of the first review read. Seat 12's raw notes were leads only: everything below was run again here, and the notes are replaced by this section.

**Verdict: no critical and no high finding. The mend is right and nothing in it blocks the merge.** `app.scope_ok()` never answers null, all seven definers refuse, and the plans of the four reads are untouched. The weak part is the catalogue's test: it does not hold a new function of the very kind that caused the fault. That is one line to mend, and worth doing before the merge.

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | Medium, confirmed | **A copy of the old `scope_ok()` under a new name passes the catalogue's test.** `right-deciders.test.ts:95` fills a text parameter through `argumentFor()`, which gives `'survey'` (`sweep.ts:360`), so a new function that takes the permission's name asks `has_perm('survey:team')`, holds nothing and answers false every time. Run: `app.s13_scope_two(perm, row_owner, row_team)` with the old body, 3 of 3 passed; with `'crm.lead.write'` the same call answers null. The five functions of today that take a permission's name are asked properly only because `ARGUMENTS` lists them by hand, and nothing tells the next author to add theirs. The comment at line 16 says a later function "is held to it too". | One line in `callOf()`: a text parameter whose name holds `perm` gets `'crm.lead.write'` (the value was tried, not the edit). |
| 2 | Medium, confirmed | **The test asks only about rows that do not exist, so a null that needs a row passes.** In a repeat of its calls, 41 of the 54 functions never once answer true. Two planted faults passed it and answer null on a real row: `stock_count_hides()` without its `coalesce` (an open count, no company) and `project_is_mine()` that reads its row first (a real project, no person). The likely next case is a definer that reads a lead first and returns `v_team = app.team_id()`, which is this slice's fault again. The limit is written in the report above, not in the test. | Now: one sentence in the test's header. Follow-up: ask each function about one real row too. A fixture of about 30 rows made 28 of the 33 I asked answer true. |
| 3 | Low, confirmed | **A yes-or-no function with no volatility named is not listed** (`provolatile <> 'v'`, line 85): Postgres makes it volatile. Tried in SQL and in plpgsql, neither is seen. | Follow-up: a case that every volatile boolean of `app` writes or locks. All 24 of today do, so it needs no exception. |
| 4 | Low, confirmed | **SECURITY §4 (line 492) says more than is so:** "Every function of `app` that answers whether a caller may do something answers true or false there, never null". On real rows `voice_command_session_ok()` answers null for a person's ordinary request while their voice session is live, and `dispatch_needs_eway()` answers null by design. `order_dispatch_payment_gate()`, a text answer, is null with no person or no company. None lets anybody through. | One line: name the exceptions, or say "every one that is negated". |
| 5 | Low, confirmed | **The mend is not free inside a definer that negates it.** For a caller who holds the right for the company, the old text let Postgres settle `not scope_ok(...)` once and never run the query (`One-Time Filter`, "never executed"); with `is true` it runs. This is seat 12's jump, and it is a change of plan, not noise: `lead_phone_status()` as an Executive, 14.0 ms to 25.7 ms for 500 numbers, about 0.02 ms a number. The migration's comment (line 5) says it "changes nothing else". | No change of form is needed. Correct the comment. If it ever matters, testing `app.team_id() is not null` and `app.user_id() is not null` inside the function keeps the shortcut (tried: same one-time filter). |
| 6 | Low, confirmed | **A team lead is told to ask their team lead.** Under All companies a refused merge, undo, lead merge or new lead reads "A colleague already looks after this customer. Ask your team lead to pass this lead to them." The reader is the team lead, and for their own team's customer the way out is to choose the company at the top. Rarely met: the duplicates page does not show them such a pair there. | Follow-up, in fu-customers-across, which narrows the merge to the pair's company. |

**Open question 1 above is narrower than it says** (it informed the lead's answer, so it is corrected here). A team lead of several companies does carry a team in these actions once they choose one company at the top: `signedIn()` then resolves that company alone (`resolve-principal.ts:188`), and merges, undo and lead merges on a team member's rows go through, run at the command. Under All companies, a merge of two customers both held by a team member, and of a team member's two leads, was already refused before this slice ("You don't have access to this. Ask your manager if you need it."): the definer merged them and the command's next write was refused, so all of it was undone. What is newly refused there is the undo, and a team member's customer merged into the lead's own. The lead's answer stands either way.

**The three faults seat 12 saw the test miss.** Each can answer null, none for the request the test makes:

| Fault | For the test's request | When it is null | A miss of the test? |
|---|---|---|---|
| `stock_count_hides`, no `coalesce` | false: there is no open count | an open count with stock, and no company | yes, finding 2 |
| `project_is_mine`, plpgsql, row read first | false: there is no project | a real project, and no person | yes, finding 2 |
| `is_agent_request`, no `coalesce` | false: the setting is empty, not missing | only in a session where `app.role` was never set | no: `withRequestContext()` sets it on every request, and an empty setting is what a request lacking it carries |

**Faults planted by me,** one each in a throwaway database, the test run after each. It failed and named the function every time: the old `scope_ok` (20 answers), `attendance_covers` without its `coalesce` (8), `caller_profile_manages` comparing the team with no null test (8), `request_covers_group` by array containment (20), `file_is_sensitive` reading the column in place of `exists` (64), `account_unclaimed` comparing the person (32). On an unchanged database it passes, 3 of 3.

**Ways of writing a new function:**

| Way | Seen? | Could it be written here? |
|---|---|---|
| SQL or plpgsql marked `stable`, `setof boolean`, an `out` parameter, SQL reading its row with no `exists` | yes | |
| Taking the permission's name | **no** | yes, the likeliest: five do today (finding 1) |
| Reading its row first, false when there is none | **no** | yes, the usual plpgsql shape here (finding 2) |
| No volatility named | **no** | yes, by a slip (finding 3) |
| Answering text | no | yes: `lead_phone_status`, `contact_phone_status`, `incentive_caller`, `recon_caller`, `order_dispatch_payment_gate`. The comment says "yes or no", so it is honest here. I read these five and their callers: none lets somebody through |
| `returns table(ok, why)`, a json answer | no | less likely; outside the comment's words |
| A `void` definer that negates inline | no | every definer is one; only its own test can hold it, as `scope-without-team.test.ts` does |
| An operator in `app` | its function is listed like any other (mine took a permission's name and fell under finding 1) | no: `app` has none |

**Rows of the table, checked by data.** Real rows were made for each and every function was asked 160 ways: the 16 choices of missing team, person, company and role, five levels of holding, with and without stock adjusting. Each answered true at least once unless noted.

| Row | true / false / null | Holds? |
|---|---|---|
| 1 `scope_ok`, a team member's row | 80 / 80 / 0 | yes |
| 2 `voice_command_session_ok`, a live session | 0 / 120 / 40 | yes, null as the table says; also with nothing missing but the voice session |
| 3 `dispatch_needs_eway`, a ready dispatch | 16 / 0 / 144 | yes, null on purpose |
| 4 `has_perm`; `role_may_hold` | 96 / 64 / 0; 160 / 0 / 0 | yes; `has_perm(null)` and a null role give null |
| 5 `request_is_person`; `is_agent_request`; `request_covers_group` | 80 / 80 / 0; 0 / 160 / 0; 0 / 160 / 0 | yes; the last two answer true for an agent and for all four companies, asked apart |
| 6 `account_in_scope`; `contact_in_scope` | 52 / 108 / 0 each | yes |
| 7 `may_confirm_order`; `order_finance_readable` | 32 / 128 / 0 each | yes |
| 8 `whatsapp_send_scope_ok` | 104 / 56 / 0 | yes |
| 9 `customer_held_by`, another team's customer | 24 / 136 / 0 | yes |
| 10 `project_is_mine` | 40 / 120 / 0 | yes |
| 11 `caller_profile_manages` | 80 / 80 / 0 | yes |
| 12 `order_dispatch_payment_gate` | 48 clear, 32 refused, 80 null | yes; null also with no person, which the table does not say. `dispatch_gate()` compares it with `open`, and the loan gate after it refuses a null |

The other rows held the same way (`hr_manages`, `expense_manages`, `attendance_manages`, `attendance_covers`, both `target_caller_*`, both `stock_count_*`, both `file_is_*`, `vault_upload_readable`, `agent_run_of_caller`, `expense_draft_is_mine`, `notice_recipient_ok`): no null. So did three of the four functions the test only sees refuse; the fourth, `whatsapp_thread_opted_out`, was asked in the next step. Then all 54 functions were asked 400 times each about random rows the full suite had left: `dispatch_needs_eway()` alone answered null.

**The plans at volume.** 100,000 leads and customers, 33,333 orders, 61 owners in 6 teams, two companies; the real queries of the four screens, old and new text in one database.
- 64 of 64 statements have the same plan, costs and buffers (`EXPLAIN (ANALYZE, BUFFERS)`; tele-caller, team lead in one company and under All, Executive). The read policies never call the function, so this slice cannot move them.
- **The slower orders of the team lead are noise.** The mixed run showed it again (p95 39.5 ms old, 56.5 new, one company; 104 runs a form). Alone, with 600 runs a form: 40.6 and 42.2 ms in one company (95 % band of the difference -1.1 to 4.2), 47.8 and 48.8 under All (-1.9 to 5.4); the medians are equal (25.3 and 25.3, 30.7 and 30.7).
- In the mixed run no median moved by more than 3.3 ms of about 90 except finding 5's. Four forms in turn (old, new, old, new), the lock held, load 1.1 to 1.8 on four processors.

**What a person reads for each of the seven,** run at the command as a team lead of two companies under All companies, before and after:

| Definer | Before | Now |
|---|---|---|
| `merge_customers`, own customers, a lead of another team's | merged | "A colleague already looks after this customer. Ask your team lead to pass this lead to them." |
| `unmerge_customers` | undone | the same sentence |
| `merge_leads` | "You don't have access to this. Ask your manager if you need it." | the same sentence as the first |
| `lead_phone_status`, a new lead with a colleague's number | a second customer was made | the same sentence; the lead form files it for the colleague instead |
| `enquiry_holder` and `customer_held_by`, passing the enquiry on | "We couldn't find who looks after this customer now. Ask your team lead to pass the enquiry on." | passed on to the colleague |
| `hand_over_customer`, handing on one's own lead | "You don't have access to this. Ask your manager if you need it." (42501 from the lead's write policy) | the same |

The last is plain and shows nothing technical, it is not this slice's, and no screen reaches it: the web narrows that action, and a new lead, to the lead's company (`crm.ts:242`, `crm.ts:107`).

**Checks run**
- `pnpm test:security` in full, one run, exit 0: db 3,573 of 3,573 (112 files), domain 2,744 of 2,744 (180), web 779 passed and 3 skipped (70). Before any data was loaded or function changed.
- With the old text put back: 12 of 15 cases of `scope-without-team.test.ts` fail, the new case of `duplicates.test.ts` fails, and the catalogue's test fails.
- `pnpm typecheck` 12 of 12 (9 from the cache); lint of `packages/db/tests` and `duplicates.test.ts` clean; the three test files formatted; db unit tests 208 of 208; `pnpm db:docs` changes nothing.
- Read and found sound: only nine places negate `scope_ok()`, all in the seven definers, and every other caller asks it as it stands; no check constraint calls a function of `app` and no trigger condition does; the comparisons with who is asking test for null first; the journal and snapshot chain; DATABASE's text of the function matches the code.
- Every fault and all volume data went into databases of my own on the slot, now dropped. The slot's own database was never changed: its functions have the same fingerprint as a freshly migrated one.

**For the prep:** `main` now holds a 0415 and a 0416, so this migration moves after them. Neither redefines `scope_ok()`, and nor does fu-joined-customers, which redefines two of the seven definers and keeps to this slice's border.

**Not run:** the journeys and the build (no screen, copy or `apps/web` file changed, and there is no journey for this slice), the domain unit tests, the whole-repository lint, and `machines:docs`. The sentences were read from the command's answer and the message catalogue, not in a browser.
