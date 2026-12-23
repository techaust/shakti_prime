# Shared records are written only for the whole group (follow-up)

| | |
|---|---|
| Branch | `fix/fu-group-writes` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): isolation between the companies |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 1, Opus 5.6 at high |
| State | built, reviewed twice, corrected; in the merge queue (its migrations are 0442 and 0443 there) |
| Next step | none; `fix/fu-teams` goes after it |

## Brief
fu-test-suites found that a request for one company could change the group's Tally connector, and closed it. Its first review found the same gap in more places. Read ADR 0016, ADR 0008, SECURITY §3, and that slice's report and review (`git show origin/fix/fu-test-suites:docs/runs/phase7/fu-test-suites.md`) first. **Needs:** nothing unmerged; fu-test-suites merges first.

1. **The list, made by the database and not by memory.** A test reads the catalogue for every table the request roles may write that has no `entity_id`, or whose policy for insert, update or delete does not look at the request's companies, and every definer and command that writes one. Each stands in a list of the test with its rule and the reason; a new one fails the test until it is there. It covers what the review names: `lead_sources`, `price_tiers`, `teams`, `principals`, `inventory.hub.create` and the other hub commands, and `revoke-device.ts`.
2. **The rules,** by what the record is:
   - **a record of the whole group** (lead sources, price tiers, principals, hubs, and any other the list finds): only a request that acts for every active company, `app.request_covers_group()`, as ADR 0016 has it; ADR 0016 names them;
   - **a record of one company** (a team): only that company, and only when the request holds it;
   - **a person** (signing out a phone, and what the list finds beside it): a person of a company the request holds, by the rule their other administration follows. A person who works in several companies is administered from any of them, as today.
3. **In the policies and in the commands,** both: the database refuses, and the command refuses first with a plain sentence that says to choose All companies, or who can. Reads do not change.
4. **The screens** offer these actions only to a person who can finish them, with the parts they have; no layout changes.

**Early check:** points 1 and 2 with the migration and the tests, each seen to fail on the old rule.

**Files owned:** one migration, the policies it changes from `main`'s latest, the commands it names, the test of the list, ADR 0016 and SECURITY's lines.

**Do not touch:** who holds a permission; the Tally definers (fu-test-suites); `tally-connectors-screen.tsx` and the settings editors (fu-settings-safety): name a line they need instead.

**Review checklist:** as an Executive of one company, of all four, and narrowed by the switcher, and as every other role: what each may write, before and after, by data; nothing a person does today from one company for that company is refused; no agent or worker loses a write it needs.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-group-writes <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-group-writes blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, the lead: finished from GitHub's own run
Seat 10 took `main` and fu-test-suites in; the migrations moved to 0442 and 0443, and none of the four functions and none of the policies they change was changed on `main` since. The branch's tip then ran through CI (run 51394944591): every check passed but part 1 of the journeys, where three pictures differed in each of the three projects and nothing else did: `team-members`, `team-member-phones` (the same page behind the panel) and `integration-health`, each by the note for a person who views one company. The nine pictures are that run's, looked at before they went in. The recipes of `AGENTS.md` (§5, §6) and the two skills name the two lists.

### Fix round, 23-12-2026, seat 1 (lane 655, cloud, Opus 5.6 at high): both reviews

Every finding of both reviews has its fix below, but two parts are the lead's (finding 10 and the `closedBy` lines, at the end). For each finding with a test I made the reviewer's break, saw the named test fail, and undid it; the three findings of words alone (the notes, the erasure reasons, the documents) have no test, and their rows say why. After the database breaks a digest of every policy, function, constraint and trigger was the same as before them.

| Finding | What changed | The break, and what failed |
|---|---|---|
| Seat 8's 1, seat 3's 1 (medium): the definers' list | `shared-writes.test.ts` in `packages/db` reads every schema and each body as tokens (`sqlUse()`, new, unit tested): comments and strings count for nothing, quoted names, `truncate`, `merge` and `begin atomic` bodies are read. A definer counts as looking at the companies only if it compares something with them. Two functions of one name fail. Two new lists: `SHARED_WRITE_TRIGGERS` (12 triggers that write, each with the tables it writes) and `SHARED_WRITE_KEYS` (7 foreign keys that delete or change rows with no company on both sides; the other 18 hold it) | a trigger on `tasks` that rewrites `lead_sources`; a second `app.webhook_replay`; a `begin atomic` body; a quoted name; `truncate`; a definer in `public`; a body that only names `app.entity_ids()` in code, and one in a comment; a new `on delete set null` key: each named by its list's test |
| Seat 3's 2 (medium): words, not the join | `judge()` (`policy-logic.ts`, new, 17 unit cases) answers whether a policy can still be true when given conditions are refused. Every table's policies are judged with the companies of its rule refused, and the table list is found the same way. What it cannot read counts as open | "company or permission" on `opportunities`; one company writing the group's row on `holidays`, `leave_types`, `shifts`, `tags`, `agent_configs`, `call_dispositions`; an `or` on `vendors`, `saved_views`, `project_milestones` and `items`: 11 breaks, each named |
| Seat 3's 3 (medium): the scan of the commands | `command-writes.ts` reads a table put into SQL by its name, quotes, `import * as`, dynamic `import()` and any transaction whatever its name; a write whose table it cannot name is unread and fails | `` sql`update ${schema.leadSources}` ``, a quoted name, both imports: four commands named; a table picked at run time through `conn`, and through `sql.identifier()`: both unread |
| Seat 3's 4: a command's rule against its record's | a command that reaches a record of another rule is named in `SHARED_WRITES_BESIDE` with its reason (10 commands) | `inventory.hub.create` without its refusal, filed under `supplier`: named |
| Seat 3's 5: `own` and `platform` | the four `own` definers run as one person with every row of another watched, on each table they write; a `platform` definer may take no permission a person can hold | `app.set_own_theme()` writing everyone's row; `app.webhook_mark()` also taking an Executive's permission: both failed |
| Seat 3's 6: people | `UserDto.canChangeAccess`, from `app.user_roles_outside_request()`; without it Change roles, Suspend, Reactivate, Reset authenticator app and the end of a sign-in are not offered, and a note says what to choose | the answer always true: `admin-lists`; the menu ignoring it: `user-roles.test.ts`; Sign out always shown: the new journey "changes a person only while every company they work in is viewed" |
| Seat 8's 2, seat 3's 7: the notes | both notes and both guides say whom to ask | no test: the sentence is wording, and which rows show the note is unchanged; a test would only repeat the sentence. `copy-lint` checks its style, not its advice |
| Seat 8's 3: erasure | the two erasure definers, and the two triggers of an erasure, have a reason of their own that names the leads of every company | no test for the wording: a reason explains and nothing runs on it, so a test can only ask that there is one of at least four words, which "says why for each" does; whether it is true is for the reviewer |
| Seat 3's 8: group tags | made and archived with `assertConfigScope()` first; Archive is offered on a group tag only while every company is viewed (`canArchiveGroupTags`) | both checks out: `tags.test.ts`, two cases; the offer: `customers.test.ts` in domain and in `web` |
| Seat 3's 9: a bin's menu | the journey opens one bin's menu from one company | Edit offered to everyone: the journey failed on "Edit DISPATCH" |
| Seat 3's 10: documents | the failing tests say where to add the entry and what else to do; the rest is the lead's or the prep's, below | no test of its own: it is the message the list tests print, seen in the breaks above |

**The list lost one table:** `project_milestones` no longer stands in it. It has a company, and `judge()` shows that its write policy is false for a project of another company; the `or` break brings it back.

**What the lists still cannot see,** which ADR 0016, SECURITY §3.2 and TESTING now say: whether a definer's condition is the right one (only that it compares), SQL a function or a command builds while it runs from more than its own words, a write made by a package other than `packages/domain`, and whether the rule in the list is the right rule. `judge()` takes a parent row to be of the row's own company, when the sub-select is tied to the row.

**New:** the migration `fu_group_writes_people`, one grant: `app_reader` may execute `app.user_roles_outside_request()`, since the people list is read on that pool. `EXPLAIN (ANALYZE)` as `app_reader` with 2,124 people, 51 asked for: 7.9 ms, the definer called for the 51 rows only, after the sort and the limit.

**Checks**

| Check | Result |
|---|---|
| `pnpm test:security`, whole, one run on a fresh database, started by the seat session on `41596d88f` | green in 28 min 5 s: db 3,679, domain 2,772, web 750 with 3 skipped; none cached. After it only `apps/web/e2e/admin.spec.ts` and this file changed |
| The journeys inventory, admin, integrations, field phones, customers, handover, labels and help, one project at a time, on a fresh database seeded once | `desktop-light` 68 passed, 1 skipped; `desktop-dark` 65 and 4; `phone` 66 and 3; none failed, none retried |
| `admin.spec.ts`'s people journey again, with its sign-in step added after that run | passed in all three projects |
| `pnpm typecheck`; eslint on `packages/db`, `packages/domain`, `packages/contracts`, `apps/web`; `format:check`; `copy-lint` | clean |
| Unit tests | contracts 377, db 239, domain 4,252, web 1,750 with 1 skipped |
| `pnpm build`, `js-budget` | passed, 137 pages |
| `check-doc-links.py` | one finding, as before: no document links this run file; the list of runs is the lead's |

The skipped cases are the specs' own per-project conditions. Pictures were not compared (`--ignore-snapshots`) and none was written.

**For the lead**
- `closedBy` stays on its six entries and two groups of commands: `origin/fix/fu-test-suites` does not carry its "prepped" report (its head is `23084d5c5`).
- `AGENTS.md` and the skills are yours, so I changed neither. The lines I propose: AGENTS §6 and `add-table`, "A table with no company, or whose policies let another company's row through, a definer or trigger that writes, and a foreign key that changes other rows stand in `packages/db/src/testing/shared-writes.ts` with their rule; `shared-writes.test.ts` fails until they do." AGENTS §5 and `add-command`, "A command that reaches such a record stands in `packages/domain/tests/security/shared-write-commands.ts` under its record's rule."
- DATABASE's rows of `app.replay_dead_letter()`, `app.webhook_health()` and `app.webhook_replay()` take this slice's migration as a later source, and `app.user_roles_outside_request()` the new one: the prep adds the numbers once they are final.
- The catalogue's and the GST screen's notes on `main` lack the same sentence; I left them, since they are not this slice's screens.
- `fix/fu-teams` keeps every name it uses. Its three commands fit their group; `app.move_work_to_team()` and `app.open_sizing_review()` compare the companies in a shape the test reads.
- Pictures for the prep: `integrations.spec.ts/integration-health.png` as before, and `admin.spec.ts/team-members.png`, which now carries the note, both in all three projects.

### Done, 23-12-2026, seat 1 (cloud, Opus 5.6 at high)

All four points are built. The reports below are the stages before; where they differ, this one stands. The lead confirmed the rule for principals.

**The screens**
- `/inventory/hubs`: an Executive adds, changes and archives hubs and bins only while acting for every company; from one company a note says to choose All companies, and labels still print.
- Integration health: Process again stands only on a message this request may put back, with a note when some are left out (`canProcessAgain`, answered by `app.webhook_health()`).
- Admin › Team members › Phones needed no change: only people of the companies chosen are listed.

**Checks on the final code** (no code has changed since `24b26c8e6`)

| Check | Result |
|---|---|
| `pnpm test:security`, whole, one run, database recreated empty | green: db 3672, domain 2768, web 750 with 3 skipped |
| The journeys inventory, integrations, field phones, labels and help, one project at a time, on a database recreated empty, seeded once and not used by the suite | `desktop-light` 42 passed, 1 skipped; `desktop-dark` 39 and 4; `phone` 40 and 3; none failed, none retried |
| `pnpm typecheck`; eslint on `packages/db`, `packages/domain`, `packages/contracts`, `apps/web`; `format:check`; `copy-lint` | clean |
| Unit tests | contracts 377, db 208, domain 4252, web 1747 with 1 skipped |
| `pnpm build`, `js-budget` | passed, 137 pages |
| `db:docs`, `machines:docs` | no change left |
| `check-doc-links.py` | one finding: no document links this run file yet; the list of runs is the lead's |

- **The new hubs journey passes in all three projects** (4.7, 5.0 and 4.2 s). The five hub cases and the valuation case that failed after the suite pass here with the same build and the same specs. Two things differed: the database, and the projects running one at a time instead of together. The valuation case failed on a row the suite had made, seen in its error. For the hub cases, 54,617 bins on the page is the likely cause and not one tested apart; the new one had also failed when run alone on that database.
- The three projects shared the database and no case failed for rows an earlier project made.
- The skipped cases are the specs' own per-project conditions (labels and guides are printed in `desktop-light` only, one top bar case is the phone's); this slice adds none.
- Pictures were not compared (`--ignore-snapshots`) and none was written.

**Pictures for the prep to remake:** `integrations.spec.ts/integration-health.png` in `desktop-light`, `desktop-dark` and `phone`. It is taken from one company, where the failed messages now carry the note and no Process again. From the code I expect no other picture to change.

**For the lead**
- `closedBy: 'fix/fu-test-suites'` stays until that branch is on `main` (it was not at this report); the prep then removes those lines, and the lists check its rules too.
- That branch adds a migration with the same number, and edits `inventory.test.ts` and `refusal-coverage.test.ts` as this one does.
- For later lanes: journeys that open the hubs page or the snapshot company's valuation fail on a database the suite has used, so run them on a fresh one, as TESTING §5 asks for pictures.

### Final code, 23-12-2026, seat 1 (cloud, Opus 5.6 at high): the stage before, suite green, six journeys failing on the suite's database

On the slot database recreated empty, on commit `24b26c8e6` (no code has changed since):
- **`pnpm test:security`: green, whole, in one run**, 27 min 6 s: db 3672, domain 2768, web 750 with 3 skipped. `queries/reader-parity.test.ts` took 21.9 s for 8 cases and `queries/inventory.test.ts` 2.5 s.
- `pnpm build` and `js-budget` again after the help lines: passed, 137 pages.
- **The five journey files** (inventory, integrations, field phones, labels, help), after the suite and the seed on the same database, in the three projects, pictures not compared (`--ignore-snapshots`) and none written: 65 passed, 8 skipped, **18 failed: the same six cases in each project.**
  - Passed in all three projects: integrations, with Process again tried from one company and from all; field phones, from another company and from the person's own; and help.
  - `inventory.spec.ts`, the valuation: finds two Cable rows in the snapshot company, its own and one of a hub the suite made there.
  - The other five open `/inventory/hubs`: three in `inventory.spec.ts`, the new one of this slice among them, and two in `labels.spec.ts`. The suite had left 187 godowns, 27 factories and 54,617 transit bins, all on that page. Four run out of time in the accessibility check, the new one while the company is being switched.
  - The new hubs journey, tried once more alone with a longer limit for the test, stopped at the same switch, whose own limit is 30 seconds. **It has never passed, so the hubs screen is not yet proven in a browser.**
- **What is needed:** the slot database recreated once more, then the seed and the journeys without the suite before them, as TESTING §5 asks for pictures. The suite does not have to run again unless a fix changes the code.

**Pictures for the prep to remake:** `integrations.spec.ts/integration-health.png` in `desktop-light`, `desktop-dark` and `phone`: it is taken from one company, where the failed messages now carry a note and no Process again. I expect no other change: `stock-hubs` is taken from All companies, `labels-hub-dialog` as the Inventory Manager, who gets no note, and `team-member-phones` shows a screen this slice did not change. No picture was compared here, so this is read from the code.

### Screens, 23-12-2026, seat 1 (cloud, Opus 5.6 at high): waiting for a fresh database

Point 4 is built. **Not run yet on this code:** any suite on Postgres, and any journey. The migration gained a function after it was applied to the slot database, and the suites refuse a database whose applied migration differs from its file.

**The security suite on the early check's code** (`cf71b6e87`), run by the seat session on a fresh database, passed whole in one run, 23 min 41 s, nothing cached: db 3672, domain 2768, web 750 with 3 skipped. The two files that ran out of time passed: `queries/reader-parity.test.ts` 8 cases in 12.2 s, `queries/inventory.test.ts` 8 cases in 0.3 s. The time-outs therefore do not happen on a fresh database. That fits the explanation below (rows left by repeated runs) but does not prove it.

**Built**
- **Hubs and bins:** adding, changing and archiving are offered only while the Executive acts for every company. From one company a note says to choose All companies, as on the catalogue; labels are still printed from any company.
- **Integration health, messages that failed:** Process again stands only on a message this request may put back, with a note when some are left out. The page had no way to know, so `app.webhook_health()` now answers `canProcessAgain` per message, by the rule of `app.webhook_replay()`. It is in the same migration, and the list of messages is the same as before.
- **Phones: no change was needed**, against what the early check says. Team members lists only people with a role in a company of the request, so each phone it opens can be signed out from there. The journey now holds this.
- Help for the two screens, and the DATABASE and API lines on the health answer.

**Tests, written and not run:** the health answer in `packages/db` `webhooks.test.ts`, for one, three and every company; and three journeys: hubs (`inventory.spec.ts`), Process again (`integrations.spec.ts`) and phones (`field-phones.spec.ts`), each from one company and from the right one. The function itself gave the expected answers in a transaction on the slot database that was rolled back.

**Checks that need no database:** `pnpm typecheck`, eslint on `packages/db`, `packages/domain`, `packages/contracts` and `apps/web`, `format:check` and `copy-lint` clean; unit tests contracts 377, db 208, domain 4252, web 1747 with 1 skipped; `pnpm build` and `js-budget` passed; `db:docs` and `machines:docs` left no change. `check-doc-links.py` still names only this run file as linked by no document.

**For the prep:** the `integration-health` baselines change in all three projects, since the picture is taken from one company: the note appears and the buttons go. The Linux image needs docker, which a builder does not run.

### Early check, 23-12-2026, seat 1 (cloud, Opus 5.6 at high)

Points 1, 2 and 3 are built. Point 4 (the screens) is not started, as the brief asks. No journey was run. **One check is open:** the whole security suite needs a run on a fresh database for this slot (Checks, below).

**To confirm: principals.** The brief calls principals a record of the whole group. Built that way for every principal, inviting a person from one company would be refused, which an Executive does today and the review checklist protects. So the principal of an agent, a job or a connector needs every active company, and a person's follows the rule of their `users` row. ADR 0016 is written this way; if the lead wants the brief's words instead, `principals_insert` and `principals_update` change, and an invitation then needs All companies.

**What each may write, before and after.** Permissions are unchanged; every role not named was refused before and still is.

| Record | Who holds the permission | Before | After |
|---|---|---|---|
| `lead_sources`, `price_tiers`, `warehouses`, `bins`, a new row of `entities` | Executive | from any one company | only in a request for every active company |
| `teams` | Executive | any company's team, from any company | a team of a company in the request; a team of no company only for every active company |
| `principals`: agent, job, connector | Executive | from any one company | only for every active company |
| `principals`: person | Executive | anyone, from any company | themselves, or a person whose every company is in the request; a new person from any company |
| `users`, a new row | Executive | also in a request with no company | in a request with a company |
| `mobile_devices`, sign out | Executive | any phone, from any company | a phone of a person who works in a company of the request; anyone's for every active company |
| | General Manager, Project Manager | a person of their company | the same |
| `app.webhook_replay()` | Executive | any failed delivery, from any company | for every active company, or the company the delivery was filed under |
| `app.replay_dead_letter()` | Executive | the function reset any company's event, and the command then refused it and rolled back | the function itself answers nothing for an event outside the request |

No agent or worker loses a write: none holds these permissions, and the seeds and fixtures write these tables as the owner. The hub commands' one caller outside the actions, `apps/web/scripts/stock-audit-rehearsal-loader.ts`, runs as an Executive for all companies; I read it and did not run it.

**Built**
- The migration `fu_group_writes`: 15 policies altered from `main`'s latest text, and the two functions above.
- The list: `packages/db/src/testing/shared-writes.ts` (54 tables and the definers, each with its rule and reason) and `packages/domain/tests/security/shared-write-commands.ts` (the commands), checked against the catalogue and against the source of all 442 commands (`command-writes.ts`). A new table, definer or command fails until it is listed.
- Commands: `assertHubGroupScope()` (`commands/inventory/group-scope.ts`) first in the six hub and bin commands (`hub_needs_all_companies`); `field.device.revoke` (`device_outside_scope`); `webhooks.event.replay` (`webhook_needs_all_companies`). Three sentences in `en.json`.
- Documents: ADR 0016, SECURITY §3.2, DATABASE §4.1 and §6, TESTING, the phase 3 design's H1 record, INCIDENTS (the lost phone, and Process again).

**Tests**
- New: `shared-writes.test.ts` in `packages/db` (116 cases) and in `packages/domain` (23 cases).
- One new case each in `inventory`, `field-foundation` and `webhooks` (domain commands), and in `webhooks` and `dead-letter-replay` (db).
- `refusal-coverage.test.ts`: the seven entries that excused the hub, bin and Process again commands from a company case are removed, since they have one now.
- **Expectations changed, for the lead to read.** These asserted or relied on the old rule:
  - `mobile-devices` (db): an Executive in a company the person does not work in now signs out 0 phones, not 1.
  - `inventory`: archiving a hub or bin that holds stock ran for company 1 and now runs for every company.
  - `stock-ledger` (db): the hub writes run for every company, with the one-company refusal added.
  - `database-errors`: its price tier insert runs for every company, and so does its row-security case, so only the own-scope grant can refuse it.

**Seen to fail on the old rule** (the policies, functions and three command files put back, then restored)
- `packages/db` `shared-writes`: 25 of 116 failed.
- `packages/db` `webhooks`, `dead-letter-replay`, `mobile-devices`: 3 of 45 failed, the three cases of this slice.
- `packages/domain` `shared-writes`, `inventory`, `field-foundation`, `webhooks`: 10 of 58 failed: the six hub and bin commands and the person case in the list, and the new case in each of the other three. The policies and the commands were put back together, so this does not separate the command's own refusal from the database's.

**Checks**
- **`pnpm test:security` is not green in one whole run on the final code.** The last run (commit `d25272f56`; only generated documents and this report follow it): db 3672 of 3672 passed; domain 2762 of 2768, with 6 cases over the 20-second limit; Turbo then never started the web suite.
  - The six are `listHubs` in `queries/inventory.test.ts` and five callers in `queries/reader-parity.test.ts`. Run alone on the same database they fail in the same way: 7 of their 16 cases run out of time.
  - Both files passed in the whole run before it, whose one domain failure was the `database-errors` case, corrected since.
  - The likely cause is this slot's database after four whole or partial runs: 435 hubs and 386,787 transit bins, because each hub made gets a bin in every transit hub for each other hub. The transit hubs come from the stock fixture and the hub tests already on `main`; this slice adds one hub per run and changes no read policy. I have not proved it: that needs a fresh database, which a builder does not make.
  - Web suite by itself on the same commit: 750 passed, 3 skipped (753), 70 files. The slice changes nothing in `apps/web/tests`; the suite's only conditional skips are the cases that need the OCR model.
- `pnpm typecheck`: 12 of 12 tasks. `eslint --max-warnings 0 packages/db packages/domain`: clean. `pnpm format:check`: clean. `pnpm copy-lint`: clean.
- Unit tests after the last code commit: `@shakti/db` 208 passed; `@shakti/domain` 4252 passed; `web` 1747 passed, 1 skipped. The first db run failed on stale `docs/data`; `pnpm db:docs` rewrote it and the rerun is the count given.
- `machines:docs`: no change. `pnpm build`: passed. `js-budget`: every page within its budget (137 pages).
- `check-doc-links.py`: one finding, `ORPHAN docs/runs/phase7/fu-group-writes.md`: no document links this run file yet. The phase's list of runs is the lead's, so I left it.

No `EXPLAIN`: no list or search was added or changed.

**A mistake of mine, put right.** The first version of the domain list test kept the writes of its allowed calls, so one run left a GST rate for HSN 8413, a composite rule, a commission rule and an item in this slot's local database, and the next suite's fixture failed on them. I deleted those four rows and reopened the fixture rate it had closed. The test now rolls every such call back.

**Assumptions**
- A phone is signed out from any company its person works in. Account, role and sign-in changes keep today's stricter rule (every company of the person is in the request), so the brief's "administered from any of them, as today" holds for phones only; for the rest, today's code is already narrower and I left it.
- Suppliers stay shared by design (phase 3 design §2, question 6) and customers follow ADR 0008; both are listed with that reason.
- The list also found new companies, new users, webhook deliveries and dead letters, which the brief did not name; they are included.

**For the merge**
- fu-test-suites is not on `main` yet. Its flag policies and five Tally functions stand in the lists with `closedBy: 'fix/fu-test-suites'`, which skips only their rule check. Once it is merged, remove every `closedBy` line, so the rule is checked there too.
- Both branches add a migration with the same number, and both edit `inventory.test.ts` and `refusal-coverage.test.ts`.

**For the screens lane (point 4)**
- `/inventory/hubs`: `canEdit` in `page.tsx` must also ask `requestCoversAllCompanies`. Until then an Executive of one company still sees the actions and is refused with the sentence.
- Admin › Team members › Phones, and Integration health › Process again: the same for a person or a delivery outside the request.

**Skills loaded:** none; the brief names none.

### 23-12-2026, the lead's answer

**The seat session makes the slot's database fresh now** (`fresh-db.sh` for its own slot, with no other agent using it), then the builder goes on: the whole security suite once, the seed, the slice's journeys, and `report: fu-group-writes done`. The same holds for any later time an applied migration of this slice changes: it needs no question.

### 23-12-2026, the lead's second answer

**Standing for this slice, no question needed:** the seat session recreates its slot's database whenever a step wants a fresh one (`fresh-db.sh`, no other agent on it). Now: a fresh database, the seed, the five journey files without the suite before them, then `report: fu-group-writes done`.

## Review

### 23-12-2026, seat 8 (cloud, Opus 5.6 at high): the first of two, by data

Reviewed: `ae5d8a047..ce0fd54b9`. **Nothing blocks the merge.** No critical or high finding; one medium and two low. The merge still waits for fu-test-suites, as the brief says.

**Findings**

| # | Severity | Where | What is wrong | What can happen | Fix |
|---|---|---|---|---|---|
| 1 | Medium, confirmed | `packages/db/tests/security/shared-writes.test.ts`, `callableDefiners()` (`!f.is_trigger`); SECURITY §3.2 and ADR 0016, "every table, definer and command" | The list leaves out trigger functions and foreign keys' own actions, and does not say so. Point 1 of the brief asks for every definer that writes such a record. Eight definer triggers on `main` write past row security and stand nowhere; `log_price_change` writes `price_change_log`, which has no company. | In a scratch database I added a definer trigger on `tasks` that rewrites every lead source: the list's test passed, 116 of 116. Two writes that reach another company today, each documented as designed (DATABASE §4.1, §6.2), are named by no list. An Executive of company 1 who changes a shared customer's type from referral partner to household clears the kept mark on company 2's lead (`retention_kept_lapse_type`). Taking a number off that customer empties `contact_phone_id` on company 2's chats and call (`on delete set null`). No new harm in this slice: both were so before it. | A second list, read from `pg_trigger` and `pg_constraint`: the definer triggers that write, and the `cascade` and `set null` keys of the tables a request role may delete from, each with its reason. Or say in SECURITY and the ADR what the list does not cover. |
| 2 | Low, confirmed by data and reading | `en.json`: `inventory.hubs.groupNote` (9305), `integrations.webhooks.groupNote` (5374); the same advice in `help/inventory-hubs.md` and `help/admin-integrations.md` | For an Executive of three of the four companies the notes also show when "All companies" is already chosen, and tell them to choose it. The refusals (`hub_needs_all_companies`, `webhook_needs_all_companies`) say who can; the notes do not. | They hold the three companies, choose All companies, see no Add hub and no Process again, and read "choose All companies at the top of the screen first". | One sentence more in each: "If you do not work in every company, ask an Executive who does." The catalogue's and GST's notes on `main` have the same gap. |
| 3 | Low, confirmed by reading | `packages/db/src/testing/shared-writes.ts`: `erase_privacy_subject` and `anonymise_stale_leads`, reason `CUSTOMER` | The reason says the write follows the customer's relationship with a company. Both erase the customer's leads in every company, and what hangs on them, from a request for one (DP1's decision, DATABASE §4.1). `erase_privacy_subject` passes the `customer` rule's check because its body also reads the request's companies; `anonymise_stale_leads` stands under `platform`, with the same reason. | The next reader of the list takes these two for writes that stay in the request's companies. | A reason of their own, naming the records of the other companies and DP1. |

**In the other review's part, one line:** a policy or a definer counts as looking at the companies if its text names `app.entity_ids()` anywhere, so "the grant at all, or the company" (what `mobile_devices_revoke` was) would pass on a table that has a company; my sweep found no such write now.

**What each may still write, before and after**

Two databases in the slot's container, one with the base's migrations and one with this branch's, the same seed and fixture. Every table `app_user` may write; every seeded role, agents and the workers included; requests for none, 1, 1 and 2, 1 to 3 and all four companies, and 2 alone; as the rows' owner and as a stranger. Every update, delete and insert was undone.

- **Only the Executive lost a write, and nobody gained one:** `bins`, `warehouses`, `lead_sources`, `price_tiers`, a new row of `entities`, `teams`, `principals`, a new row of `users`, `mobile_devices`. Each loss matches the table in the early check.
- **What still reaches outside the request** is what the lists say: a new customer or contact nobody sees yet, the caller's own audit row, suppliers, a phone or person of a company held, a newly invited person.
- **Definers:** each one that writes and that `app_user` may call, called with every permission in a request for company 2 and with company 1's records. The only write outside the request was `record_voice_session`, a job of the platform. For 56 the arguments did not get past a refusal even for their own company; I read the company check of those a person or an agent can reach. The five Tally ones are fu-test-suites'.
- **The migration** changes 15 policies and 3 functions and nothing else, compared in the two catalogues.

**By the commands**, the same 23 calls on both databases:

| | One company of four | Three of four | All four | Company 4 archived, the other three |
|---|---|---|---|---|
| Hubs and bins | refused, was allowed | refused, was allowed | allowed | allowed |
| Process again, filed under no company | refused, was allowed | refused, was allowed | allowed | allowed |
| Process again, filed under a company held | allowed | allowed | allowed | allowed |
| Sign out a phone of a person of a company held | allowed | allowed | allowed | allowed |
| Sign out a phone of a person of company 4 only, or of none | refused, was allowed | refused, was allowed | allowed | allowed |
| Invite, invite again, change roles, suspend | as before | as before | as before | as before |

- With no company in the request everything is refused but the caller's own phone. The General Manager and the Project Manager sign out the same phones as before. No other role was allowed any of these calls, before or after.
- **What a person loses that they need:** nothing found for their own company. An Executive of three companies can no longer change a hub or put back a delivery filed under none: that is the rule. If no Executive works in every active company, nobody can. That is so for a while after a company is added (ADR 0016, Consequences).
- **Agents, workers, imports:** none lost a write. The seed, the first Executive's script and the workers' definers do not go through the changed policies.

**Found sound:** the three functions keep their grants and `search_path`; each refusal reaches its plain sentence; `signedIn()` narrows the caller by the switcher, so screen and command judge the same companies; "All companies" takes the grants common to every company, so a person who is an Executive in only some does not pass. fu-test-suites' functions, policies and reason fit these lists once the `closedBy` lines go (read, not run).

**Checks**
- `pnpm test:security`, whole, one run on the empty database, nothing cached: green. db 3672, domain 2768, web 750 with 3 skipped.
- **Not run:** the journeys (`inventory`, `integrations`, `field-phones`, `labels`, `help`), whose changed cases I read; screenshots; `pnpm build`, lint, typecheck and unit tests, for which I rely on the builder's report.
- The two scratch databases had no pg_cron (it lives in one database per server), so its functions were stood in for; their policies equal the slot database's but for pg_cron's own two. Both are dropped. The sweep had no rows for twelve tables, GST splits, kits, PIN codes and feature flags among them, so those rest on the list's reading of their policies.

### Second review, 23-12-2026, seat 3 (lane 637, cloud, Opus 5.6 at high)

Reviewed at `ce0fd54b9`. **No critical or high finding: nothing found blocks the merge.** The rules, the policies and the commands do what the brief asks. The lists catch the plain ways of breaking the rule, and miss several others, so the sentence in ADR 0016 that a new table, definer or command "fails the suite until it does" stand in a list is not yet true. None of the shapes that slip through exists in the code today. I recommend closing 1 to 3 in this slice's fix round, since the lists are its point 1.

| # | Severity | Where | What is wrong | How it fails | Fix |
|---|---|---|---|---|---|
| 1 | Medium, *confirmed* | `packages/db/tests/security/shared-writes.test.ts:102` (the functions read), `:160` (`reached`), `:175` (`written`), `:205` (the definers' list) | The definers' list misses eight kinds of new definer: an **overload of a listed name** without the check, a body written `begin atomic`, a quoted table name, `truncate`, a definer in schema `public`, a trigger that writes a group table, and a body that only names `app.entity_ids()`, in code or in a block comment. | Someone adds a parameter to `app.webhook_replay()` with `create or replace`: PostgreSQL makes a second function and the list still passes, since it goes by name and joins the bodies. Tried as `app_user` for company 2: the listed one refused, the overload put the message back. The whole `packages/db` suite did not notice any of the eight. | Go by `oid::regprocedure` and judge each overload alone; read `pg_get_functiondef()`; strip block comments; look in `app` and `public`; allow quotes; add `truncate`; list trigger definers that write a listed table. |
| 2 | Medium, *confirmed* | the same file, `:136` (`ASKS`), `:191` (the tables' list) | A policy passes when the right words are in it, whatever they are joined with. "company **or** permission" on a company table is not listed; "group **or** permission" on a listed table passes its rule. | A policy written `entity_id = any (...) or has_perm(...)` on `opportunities` passes this file, `crm-scope` and `fail-closed`. The same change to `holidays_update`, `leave_types_update`, `shifts_update`, `tags_update`, `agent_configs_update` and `call_dispositions_update`, which lets one company change the group's row, passes the whole `packages/db` suite. | Judge the expression, not its words: with every company check taken as false, a policy must be false. A 40-line reader of the policy text did this over all 263 policies and named only the known exceptions. Or add an update of the group's row from one company for those six tables to the writes tried. |
| 3 | Medium, *confirmed* | `packages/domain/tests/security/command-writes.ts:34` (`SQL_WRITE`), `:83` (imports), `:204` (`unread`) | The scan of the commands misses a table put into SQL as `${schema.leadSources}`, a quoted table name, a helper reached by `import * as` or a dynamic `import()`, and a table picked at run time when the transaction is not called `tx`. "No write left unread" stays green for each. | A command with `` sql`update ${schema.leadSources} set ...` `` is in no list and no test fails. The policy still refuses it in the database, but with no plain sentence. No command is written this way today. | Match the table inside `${schema.x}` and in quotes; follow namespace and dynamic imports; report as unread any `.insert/.update/.delete` of one argument on a transaction, whatever its name, and any SQL write whose table is not a name. |
| 4 | Low, *confirmed* | `packages/domain/tests/security/shared-write-commands.ts`; `shared-writes.test.ts:59` | A command's rule is not compared with the rule of the table it writes. Only `group`, `person` and `platform` commands are checked at all. | `inventory.hub.create` with its refusal removed and filed under `supplier` passes the list; only `inventory.test.ts`, which knows hubs by name, failed. | A command that reaches a `group` table must be filed under `group`, or named as an exception with its reason. |
| 5 | Low, *confirmed* | `shared-writes.test.ts:263` (`own`), `:266` (`platform`) in `packages/db` | Two rule checks for definers can hardly fail: `own` asks only that `app.user_id()` appears, which nearly every definer has, and `platform` only that a platform permission is named. | `app.set_own_theme()` changed to write every person's row passes. `app.webhook_mark()` that also takes an Executive's permission passes here; `webhooks.test.ts` caught it. | For `platform`, refuse any permission a person may hold; for `own`, call each as one person against another's row. |
| 6 | Low, *confirmed by reading* | `apps/web/src/screens/user-roles.ts:40`; `apps/web/src/components/users/users-screen.tsx:395` | Team members offers Change roles, Suspend, Reactivate, Reset authenticator and ending a sign-in for a person who also works in a company not chosen. Each press is refused. These commands are in the slice's list as `person`, so point 4 covers them; the report names only Phones. It was so before this slice. | An Executive in company 1 suspends someone who also works in company 2 and is told to switch to all companies. The sentence is right; the button should not be there. | A follow-up: the list answers whether every company of the person is in the request, as `canProcessAgain` does for messages. |
| 7 | Low, *confirmed by reading* | `apps/web/messages/en.json:5374`, `:9305` | The two new notes say only "choose All companies". | An Executive of three of the four companies who already has All companies chosen still sees the note and cannot follow it. The refusals say who can help; the notes do not. | Add the refusals' last sentence: "If you do not work in every company, ask an Executive who does." |
| 8 | Low, *confirmed by reading* | `packages/domain/src/commands/crm/tags.ts:33`, `:66` | A tag of the whole group is `group_or_company`, but its two commands do not refuse first. From one company, making one answers the general "You don't have access to this", and archiving one answers "This tag is no longer available for this lead". The tag dialog (`customer-dialogs.tsx:836`) offers Archive on it. | Only if a group tag exists; no screen makes one today. | `assertConfigScope()` in both, and no Archive on a group tag outside such a request. |
| 9 | Low, *confirmed by reading* | `apps/web/e2e/inventory.spec.ts:187` | The hubs journey looks for the buttons outside the menus. Edit and Archive of a bin are in each bin's menu, which it does not open from one company. | A bin's Edit shown from one company would pass. | Open one bin's menu there and expect the label items only. |
| 10 | Low | `docs/05-database.md:116-122`; `AGENTS.md` §5 and §6; the add-table and add-command skills | The rows of the three replaced functions do not name this migration as a later source, as other rows do. The recipes do not mention the two new lists, and the failing tests print two arrays without saying where to add the entry. | A builder with a red suite has to search for the list. | The prep adds the number once it is final; one line in each recipe (the lead's files). |

#### What I broke, and what noticed

Each break was made alone, on this slot's database or in the worktree, and undone; 16 of the unnoticed ones were then put in together for one run of the whole `packages/db` suite. The catalogue (every policy, function, grant, column right and trigger) is the same as before the first break, and the worktree held only this file.

**New tables, policies, definers and commands: 36 tried, 17 noticed by the two lists.**

| | Noticed | Not noticed by the lists |
|---|---|---|
| Tables, 7 | no company; company may be empty; a company table asking a permission alone; an insert right on one column | company **or** permission (`grants` failed, but only as for any new table); a view with its owner's rights over `lead_sources` (`phase4-sweep` failed: it lists the views of `public`); a table in schema `app` (`privacy-coverage` failed) |
| Policies, 5 | a second policy asking a permission alone, on `tax_rates` and on `opportunities`; group **or** permission on `lead_sources` | company **or** permission on `opportunities`; group **or** permission on `tax_rates` (`catalogue-scope` failed) |
| Definers, 12 | writes `lead_sources`; writes `opportunities` without looking; SQL built as text; through a helper | the eight of finding 1 |
| Commands, 12 | plain Drizzle; plain SQL; a table picked at run time on `ctx.tx`; `tx` under another name; a named helper in another file; a call of a listed definer | the six of finding 3 (interpolated in an update and in an insert, quoted, namespace import, dynamic import, picked at run time under another name) |

**Rules of the 54 tables, one at a time.** Ten asked for, twelve done, each policy cut down to its permission alone. All twelve failed by name ("every policy that lets a write through asks for its rule"): `lead_sources`, `warehouses`, `pin_codes`, `teams`, `holidays`, `price_list_items`, `project_milestones`, `mobile_devices`, `customer_sites`, `vendors`, `commission_rules`, `saved_views`. `lead_sources`, `warehouses`, `teams` and `mobile_devices` failed by the write tried as well.

**The same rules kept in words and defeated by an `or`:** 18 tables, with each table's own test files.
- Noticed, 9: `lead_sources`, `warehouses`, `teams`, `mobile_devices` (this slice's writes); `pin_codes`, `price_list_items`, `customer_sites`, `commission_rules`, `kits` (their own files).
- Not noticed, 9: the six of finding 2, and `vendors`, `saved_views` and `project_milestones`. For `vendors` and `saved_views` the change opens next to nothing, since the rule is weak or the read policy hides the rows; for `project_milestones` it would let someone who only reads a project change its milestones.

**Commands without their own refusal, the policies left in place** (which the builder's report could not separate): the six hub and bin commands, `field.device.revoke`, `webhooks.event.replay` and `admin.session.revoke`: all nine noticed, so the tests hold the command and the database apart.

**Seven listed or changed functions altered:** `webhook_mark`, `reset_two_factor`, `webhook_replay`, `replay_dead_letter` (twice) and `webhook_health` noticed; `set_own_theme` not by this file, the only one run for it.

#### Checked and found sound
- **The policies as they are.** With every company check taken as false, the write policies of the request roles (263) let through only: the caller's own rows, a new customer or contact, `feature_flags` (fu-test-suites closes it), and two update checks on Playbook rows whose `using` holds the company. Price list items and project milestones follow the read policy of their list and project, which holds the company.
- **The definers as they are.** 177 that a request role may call write something. I read the company check of each of the 136 not listed: all restrict by it. Today there is no overload, `begin atomic` body, quoted name, `truncate`, definer in `public`, writable view, or table outside `public` that a request may write.
- **The two functions of the integrations page** against `main`'s latest text (`0161`, not replaced since): `app.webhook_health()` gains only `canProcessAgain`, and `app.webhook_replay()` only the company check, after the row is locked and before it is changed. `app.replay_dead_letter()` gains only the company. Roles, grants and `search_path` stay. `main`'s migrations 0414 to 0416 touch none of the 15 policies or three functions.
- **`closedBy`.** With those lines removed, 6 tests in `packages/db` and 5 in `packages/domain` fail today; with fu-test-suites' migration and commands put in, 116 of 116 and 28 of 28 pass. The prep can remove the lines once that branch is on `main`.
- **The buttons of the slice's own screens.** Hubs and bins: Add, Edit, Add bin, Archive and the bin menu all hang on one answer, `app.request_covers_group()`, the same the command asks. Process again shows exactly where the definer lets it through. Send again lists only events of the companies chosen. Phones: everyone listed has a role in a company of the request, which the rule asks for.
- **The refusals** `hub_needs_all_companies`, `webhook_needs_all_companies` and `device_outside_scope` each say what to choose and who can help.
- **Nothing is lost by an agent or worker.** In the source, only the hub and bin commands and the Team members commands write the tables whose policies changed (the invitation is the one that adds a principal and a user, and it still works from one company), and no agent or worker may call them.

#### Not checked
- **The journeys were not run** (no sign-in in this session). I read `inventory.spec.ts`, `integrations.spec.ts` and `field-phones.spec.ts`; `labels.spec.ts` and `help.spec.ts` are also of this slice's run and I ran neither. No picture was looked at: the `integration-health` ones are still to be remade.
- The whole security suite was not run on the slice as built, which the builder did on the same code. I ran the two `shared-writes` files on it (116 and 23 passed), and the whole `packages/db` suite only with 16 breaks in place at once: 3,667 passed and 5 failed, all five from the view and the table in schema `app`. The whole `packages/domain` suite was not run with the policies broken; I ran one or two files for each table.
- A view in schema `app`, the shape `main` gained with #450, was not tried; only one in `public` was.
- The merge itself: `main` also has a migration 0414, and fu-test-suites' ADR 0016 already holds the line "The other records of the whole group follow it too", so the prep meets it twice.
