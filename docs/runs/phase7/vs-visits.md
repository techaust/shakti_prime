# The visit schedule, papers and approvals (vs-visits)

| | |
|---|---|
| Branch | `feat/vs-visits` on GitHub, from `main` once `feat/vs-projects` has merged |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | the early check on Opus 5.6 at high, seat 7, 23-12-2026; the brief drafted on seat 11 as part two of [vs-projects](vs-projects.md), Opus 5.6 at high, 23-12-2026; moved here whole on seat 2, 23-12-2026; the fix round on Opus 5.6 at high, seat 9, 25-12-2026 |
| State | the review's findings are mended and checked (seat 9, 25-12-2026) |
| Next step | the full security suite on GitHub, the pictures named in the fix round's report, then the merge |

## Brief
Part two of [vs-projects](vs-projects.md), moved here word for word from that file. The sections "Two slices, not one", "What both must wait for", "Rules for both parts" and "How this slice runs" stand in both files, so that each is read alone. A choice the drafter made is marked **(lead to confirm)**; the answers are the rows "projects" of `visual-borders.md` §2. A function that is new in the drawing is marked **NEW**.

**Read first, in order:** `visual-build.md` (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`); the drawing's `pages/projects.js` and `projects.css` with the report of the lane `projects` in its run file (31 pages; `start.js` for the shell round them); the audit `projects` in `docs/14-reviews/2026-12-ux-audit/`; [phase 4](../../03-roadmap-appendix/phase4.md) §5, §6.1, §7.1, §7.2, §7.3, §7.5, §8.2, §8.4 and §9.1; [the design system](../../08-design-system.md) §5, §6 and §11; [the database](../../05-database.md) §4 for the definers. Skills: `add-command`, `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines`.

### Two slices, not one
All of it is about two days of building, so it is split **(lead to confirm)**:

| | Holds | Branch |
|---|---|---|
| **Part one** | Projects in its five views, the project page and its own pages, and the rule for what a project waits for | `feat/vs-projects`, this file |
| **Part two** | The visit schedule, and Papers and approvals as one queue | `feat/vs-visits`, with a run file of its own that the lead makes from "Part two" below |

They share no file but the append-only lists, two journeys named below and the link helpers of `screens/projects.ts` and `screens/schedule.ts`, so they can be built side by side. **Part two merges second** and takes `main`: until then part one's buttons open today's pages through those helpers, and part two changes what the helpers answer. If part one runs over its day, its own cut is after point 6: the list merges first, the project page after it.

### What both must wait for
- **`vs-kit`**, then **`vs-shell`**: the parts, the page header, the tabs, the filters, the menu.
- **Part one:** `fu-projects-truth` (a rooftop's visits, a project's visits on its page, the questions before Mark done), `fu-papers` (`PaperGaps`), `fu-page-weight` (the limits), `fu-shell-search` (`app.project_search_ids()`).
- **Part two:** `fu-projects-truth`, `fu-visits-race` (booking), `fu-hr-leave` (approved leave as time away), `fu-page-weight`.
- **Not needed:** `fu-settings-safety` owns the three settings screens (steps, checklists, papers asked for), which are `vs-settings`'s to draw.

What those slices already settle is checked and not built again: P1, P2, P3, D1, D3, A1, A5, A6, A7, V2, V8 and T4 of the audit (`fu-projects-truth`), L1's top-bar half (`fu-shell-search`).

### Rules for both parts
- **Tier A (lead to confirm):** both add reads across the companies chosen in the top bar, and part one changes what four commands take and write.
- **The companies chosen in the top bar decide what is listed** (X2). The Company column, a small mark, shows only when more than one is chosen. No page has a company field of its own, except the schedule, which shows one company at a time (part two, point 1).
- **One rule says what a project waits for**, in the domain, used by the list and by the project's band. `vs-home` counts late projects and checks to sign off with reads of its own (its M6 and M17) and shows them at `/home?list=` until this has merged; then its lines open *Needs attention*, and the two must count alike: both take "late" from `stepClock()`.
- **"Late" is said only where a limit exists.** `stepClock()` gives it for a pump or other project's step. A rooftop's stage has none: the days a stage may wait are the client's question PROJ-6. There the page shows how many days it has waited, never "Late", and no limit is invented.
- **Words:** "paper", never "document", in every sentence of these screens (D4); "maintenance contract", never "CMC" (S5); "the electricity company" or its name, "DISCOM" only where a form of theirs says it; "the subsidy portal"; times as 09:30 (V12); one word for leaving a question, "Go back" (A8).
- **A long number never widens a page.** The customer's name comes first, the project's number second and smaller, with `min-w-0` and leave to break. A row's button is under the words on a phone, not beside them. The journey asserts at 320 and 400 px that nothing is wider than the page, with a project whose number has the longest form the company's setting allows. This answers what `fu-projects-truth` found: a long number widened the visit queue and pushed Book a visit partly off the screen.
- **No limit of `js-budget.json` rises.** Each new address gets its own entry, measured plus 5 %. That file is a checks file, so the pull request waits for the owner's `checks-ok`. Every page of its own below is there partly for this reason: a form loads with its page, not with the record.
- **No AI agent's file changes.** The commands the assistants and the field app call keep their input: what is added is optional.

## Part two: the visit schedule, Papers and approvals
**Brief for `feat/vs-visits`.** Tier A. The lead moves this section into that slice's run file, with "Two slices, not one", "What both must wait for" and "Rules for both parts".

### Visit schedule (`/projects/schedule`)
1. **One company at a time** (as the board is today and as crews, time away and clashes are kept). With several chosen in the top bar, a row of the kit's radio buttons under the title picks one, stays in the address and says how many visits wait in each **(lead to confirm)**.
2. **Tabs** (vs-shell): *Day*, *Week*, *Time away* and *Crews* with counts. The main action is *Book a visit*; *Record time away* and *Show the map of the day* are under More, the map only where its switch is on. The old addresses still open the right thing: `?tab=board&range=day&day=` from the customer's chat, `?company=&day=` and `?tab=queue` from Home.
3. **The day bar:** the date in words, the day before and after, *Today*, *Go to a day* (kit's date field, V7), and the filter *All engineers*, one engineer, or crews. The number of clashes stands under it as the band, with *Show* going to each in turn.
4. **The day** (V3): a column per engineer or crew, the hours downward from 08:00 to 18:00 and further when a visit lies outside, the line of now, time away shaded with its words. A visit is as long as it takes; it names the customer first, then the village and what for (V4). A clash has the danger colour, an icon and its words, "Needs 50 minutes on the road and has 15" (V5). More than five columns slide sideways under a fixed row of names and hour column **(lead to confirm)**. A crew's visit also stands in each member's column, unmovable there, with "with the crew" on it, as today.
5. **Waiting for a visit stands beside the day** (V6), the longest first, each with the customer, the step and *Book*. On a phone it is a section under the day.
6. **Dragging, and its other way.** A visit is dragged to another time or engineer in steps of 15 minutes; one from the waiting list is dragged on to a time. The drop first checks: free, it asks "Move to Tuesday, 14:00 with …?" in one line with *Move* **(lead to confirm**: today a free drop saves at once, and moving a confirmed visit tells the customer); with a clash, it opens the form with the reason to give, as today. A drop from the waiting list opens the booking page with the time and engineer filled in; it never books by itself, since booking tells the customer. **The other way**, on a phone and by keyboard: *Move* on the visit's page and *Book* in the list, the same form, the same checks. The keyboard's own way of dragging and its spoken words stay as they are. A phone is never told to drag (V11).
7. **The week:** a row per engineer, Monday to Saturday (Sunday only when it holds something), each visit a line that opens it. On a phone, a list by day; an engineer without visits is not listed (V11).
8. **One visit** (its own page, in place of the dialog): the band (a clash with its way out, *Move it to 14:00*; a time kept and not confirmed; a visit gone by without being recorded), the facts, the engineer's day around it, the customer with *Call* and *Directions*, the project. *Confirm*, *Record it as done* and *Move*; *Cancel the visit* under More with its question. "Proposed by the assistant", never an internal name (V13). **NEW:** *Move it to …* offers the first free time of the same engineer that day, else the next, from the finder that books already use.
9. **Book a visit** (its own page): the project, found by search when none came with the address; the free times as choices to press, the chosen one marked, with the minutes on the road (V9); *Choose another time*. Two endings, each saying what it does (V10): *Book it* tells the customer on WhatsApp, if they may be messaged, and the engineer in the app; *Only keep the time* tells nobody. The page says before the press who will be told.
10. **Time away:** by person, what is on now and to come; *Remove* asks (`fu-projects-truth`); a line that came from approved leave says so, has no *Remove* and links to the leave for whoever may read it. That slice does not yet hand the leave's id to this list: the list's answer gains it, and the removing command refuses such a line **(lead to confirm)**. **Crews:** name, members, their next visit; *Change* and *Archive* as today.

### Papers and approvals (`/projects/approvals`)
11. **One queue in place of two** (X1, S2): what a person of the company must do about papers and approvals, across the companies chosen. Tabs: *For you to do* and *Waiting for others*, with counts. Filter: the kind, the company, and search by customer or number **(lead to confirm)**.
    - *For you to do*, the longest waiting first: an approval sent back; a paper to check; an approval ready to send; a check to sign off that is not the person's own. Each row: the kind as a badge, the customer and village, what to do in a sentence, since when, one button.
    - *Waiting for others*: approvals with the electricity company or the portal, with the day they were handed in; papers the customer was asked for, with the day and *Ask again* once a day has passed. A check or approval of the person's own that a colleague must decide stands here.
    - 50 rows and *Load more* (S4).
12. **Who sees it:** the grants of today's two pages together: an Executive, a General Manager and a Project Manager whole; a Field Engineer the papers of their own projects, as today, though the drawing's menu leaves the entry out for them **(lead to confirm)**. Accounts and a Lead Converter do not have it: `vs-shell` gives Accounts the entry only through the contracts register, which moves to Projects.
13. **Check a paper** (its own page, D2): the paper beside its form, over it on a phone, so it is read before it is filed. A picture is drawn on the page; a PDF has *Open the paper*, in a new tab. Opening it is recorded where it is recorded today. The kinds are radio buttons, the suggested one first, the ones the project still needs before the others; the dates and numbers a kind asks for follow it. *File this paper* is the main action, *Reject* asks for the reason. After either, the next paper opens by itself, and after the last the queue does.
14. **The ten stage counts of today's page** are By step in part one. `/projects/documents` and `/projects/subsidy` send here, with the company and the kind kept. `vs-shell` puts three ids of `nav.ts` under the entry *Papers and approvals* in its `menu.ts`: this slice puts one, `projects-approvals`, in the place of `projects-documents` and `projects-subsidy`, and `projects-cmc` goes to Projects with part one. Those lines of `nav.ts` and `menu.ts` are the only ones of the shell either part changes **(lead to confirm)**. The counts on Home are `vs-home`'s.

### What the drawing shows and the product cannot do
| Drawn | Why not | Instead |
|---|---|---|
| "First visit of the day, from Chomu" | nobody's home or place is kept | the minutes on the road from the visit before, or nothing |
| One board for all companies | the board, crews and clashes are one company's | the company's row of point 1 |
| Seeing that another company's visit holds an engineer | the reader may not have that company | the clash says the person is busy at that hour and no more, as the clash list does today |
| A customer told when a time is only kept | the message goes out when a visit is confirmed | the two endings of point 9 |
| *Check* on one's own check or approval | the commands refuse it | the row under Waiting for others |

### Reads that are missing, with their cost
Measured as in part one; 4,000 rooftops in two companies, 3,334 of them going on; the checks and papers tables were empty.

| Read | For | Cost | Note |
|---|---|---|---|
| Approvals to send, sent back and with others, over the companies chosen | the queue | 12 ms for the 3,334 rooftops | `subsidy_applications_entity_state_idx`, `subsidy_gates_entity_state_idx`; the missing papers come from part one's definer over a list, for the page's rows |
| Papers to check, over the companies chosen | the queue | under 1 ms by `document_intakes_waiting_idx` (estimate) | today's list is one company's |
| Checks to sign off, by company | the queue | an estimate only: no index by company yet | see "Commands and database" |
| Papers asked for and not yet come | Waiting for others | a few ms (estimate) | the open rows of `document_requests` |
| One visit by its id, with its customer, site and the engineer's day | one visit | under 2 ms (estimate; a project's visits take 0.6 ms and a day of the board 0.9 ms in `fu-projects-truth`'s report) | refused without the schedule's permission |
| Visits waiting, by company | the row of companies, the tab | 3.2 ms a company today (`fu-projects-truth`'s report) | the same query, counted |

The week keeps today's board read (6.8 ms in that report).

### Commands and database
No new command and no new table. `suggestScheduleSlots` takes the visit being moved, so that its own time counts as free. Checks waiting per company have no index; `vs-home`'s second part adds one (its I3): whichever merges first brings it, the other drops its own. The removing of time away refuses a line that came from leave.

### The early check
The reads with their `EXPLAIN` and tests: one visit (denied, another company, a person without the schedule); the queue as an Executive over four companies, a General Manager, a Project Manager, a Field Engineer with one own project and one of a colleague's, and Accounts refused; one's own sent approval and own check under Waiting for others and never under For you to do; the counts equal to the lists; the finder with the moved visit's own time free; the leave line kept. Then the board's arithmetic as pure functions with unit tests: a drop to a quarter of an hour, a day wider than 08:00 to 18:00, two visits at once side by side, a crew's visit in two columns.

### Journeys and pictures
Changed: `schedule`, `visits`, `document-collection`. Added to them: a visit booked from the waiting list by drag and again by keyboard alone; a clash moved away by its offered time; a time kept, then confirmed, with who is told; on a phone at 320 px with the longest project number, *Book* inside the page; three papers checked one after another; the queue as a Field Engineer. The part of `subsidy.spec.ts` that opens the old approvals page moves to the queue: it is the one journey file of part one that part two edits, after part one has merged; `document-collection.spec.ts` is part two's, and part one edits in it only the project's Papers tab.
Pictures (light, dark, phone): the day with a clash and time away, the week, one visit, booking with a choice made, time away, the queue's two tabs, the paper beside its form. `schedule-visit-clash`, `schedule-board-day`, `schedule-time-away`, `visit-book-from-free-times`, `visit-assistant-proposal` and `documents-to-check` are made again; `visit-chat-offer-and-confirmation` must not change.

### Files owned (part two)
- `apps/web/src/app/(bos)/projects/schedule/` and the new pages under it, `projects/approvals/` (new), `projects/documents/`, `projects/subsidy/`.
- `apps/web/src/components/schedule/`; `components/documents/document-queue.tsx` and its test; a new `components/approvals/`.
- `apps/web/src/actions/`: `schedule.ts`, `visits.ts`, `document-collection.ts`; `screens/`: `schedule.ts`, `document-collection-values.ts`, and the one helper `documentQueueHref` in `screens/projects.ts`.
- `packages/domain/src/projects/schedule.ts`; `queries/projects/schedule-board.ts` and a new `approvals-queue.ts`; `queries/documents/queue.ts`; `commands/projects/schedule-unavailability.ts`; `packages/contracts/src/projects/schedule.ts` and a new `approvals.ts`; `listSubsidyQueue` leaves `queries/projects/subsidy.ts` once nothing reads it.
- The entries `projects-documents` and `projects-subsidy` of `nav.ts` and their places in `menu.ts`; `help/projects-schedule.md`, `projects-documents.md`, `projects-subsidy.md`.

**Do not touch (part two):** everything of part one but what is named; `visit-propose.ts`, `visit-offer.ts`, `visit-shared.ts` and the assistants; `components/schedule`'s use in the customer chat (`screens/concierge/visit-offers.tsx`, `vs-leads`); leave itself (`vs-money`); the field app; the kit and the shell.

### Review checklist (part two)
1. Every drag has its other way, done here by keyboard alone and on a phone; the focus lands on the visit that moved.
2. Nothing is booked, confirmed or sent by a drop; the customer is told only by *Book it* and *Confirm*, and the page said so first.
3. A clash cannot be saved without its reason, in each of the three ways to move a visit; the check runs again when saving.
4. The queue holds nothing the person may not read or do, and nobody finds their own work to approve.
5. A paper with an identity or bank detail opens only for whoever may, and each opening is recorded once, not at every reload of the queue.
6. Days are days in India at the edges: 23:30, the 1st, a Sunday visit.
7. The queue visit list, week and day hold their cost at the volume of the `EXPLAIN`.
8. Old addresses, notices and the chat's link open the right place with the company and the kind kept.
9. The 10/10 checklist of `visual-build.md`, screen by screen, at 320 px and with text at twice its size.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-visits <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-projects blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Built beside you
As in [vs-projects](vs-projects.md#built-beside-you), which merges first.

## Report

### 23-12-2026, seat 7 (lane 774): early check
The reads of both parts with their tests and plans, and the board's arithmetic. No screen, no `nav.ts` or `menu.ts`, no journey. No new command, table, policy or migration of its own.

#### For the lead
1. **A clash the merge did not show:** `app.privacy_export_records()` of `fu-leave-cancel`, as taken in at `99145b2d4`, was written from an older body and would have dropped what `main`'s 0451 (joined customers) added. 0456 here holds 0451's body with that branch's two leave lines. `fix/fu-leave-cancel` has since mended it the same way: at `90801604c` its 0456 is word for word this one.
2. **A Field Engineer and an approval to send, a question:** the project's page offers them *Send* on their own project (vs-projects's band), while the queue holds only their papers and what they sent, as point 12 says. If they should send from the queue too, it is one condition in `approvals-queue.ts`.
3. **The end of a project and leave:** `fu-visits-end`'s cancelling of the visits to come does not call `fu-leave-cancel`'s `visitPeopleChanged()`; the daily `settle_leave` tidies those leave lines within a day. The first review of `fu-leave-cancel` (`207f862cf`) names it too, so it belongs to that branch or its prep.

#### What was taken in
| Branch | At | What it brought |
|---|---|---|
| `origin/fix/fu-visits-end` | `24e87d782`, then `dffbea9f8` (its report and the data dictionary only) | `main` to #474 (`e3b147768`), migrations to 0452 |
| `origin/feat/vs-projects` | `52f8cf856` | its 0446 and 0447 became 0453 and 0454 |
| `origin/fix/fu-leave-cancel` | `99145b2d4`, once its `done` report was up | its 0446 and 0447 became 0455 and 0456 |

- `fix/fu-visit-cancelled` is not in: it shows no `done` report (looked at `800fccd47` before the full suite, `bdce78c41` after it). Its fields (telling the customer of a cancelled visit) are not touched.
- `fix/fu-leave-cancel` has gone on since with its review's fixes (`403859339`, a migration of its own among them), not taken: they come with its next report.
- "Number after 0460": `renumber-migrations.mjs` numbers after the last one and leaves no gap, so its numbers stand.
- `main` moved to #475 meanwhile; it was not taken, as the note names what to take.

#### What was built
| Point | Read or function | Where |
|---|---|---|
| 1, 2, 5 | `scheduleCounts()`: visits waiting, crews and time away of each company chosen | `packages/domain/src/queries/projects/schedule-board.ts` |
| 5 | `scheduleQueue()` now follows vs-projects's rule of what a project waits for | the same file |
| 8 | `scheduleVisit()`: one visit, its people's day, its clash and the first time everybody on it is free; `firstFreeTime()` | the same file; `packages/domain/src/projects/schedule.ts` |
| 6, 8, 9 | `suggestScheduleSlots()` takes `slotId`, the visit being moved | the same file |
| 10 | `listCrews()` with each crew's next visit; `listUnavailability()` with `leaveRequestId` | the same file |
| 11, 12 | `readApprovalsQueue()`: both sides, their counts, the filters, 50 a page | `packages/domain/src/queries/projects/approvals-queue.ts` (new) |
| 13 | `readPaperToCheck()`: a paper beside its form, what the project still needs, the paper after it | the same file |
| 4 to 7 | `moveToMinute()`, `hoursShown()`, `minutesInDay()`, `dayColumn()`, `weekDaysShown()`: a drop to a quarter of an hour, a wider day, visits side by side, a crew's visit in each member's column, Sunday only with a visit | `apps/web/src/screens/schedule.ts` |

Contracts: `packages/contracts/src/projects/approvals.ts` (new), `schedule.ts`. Documents: SECURITY's Projects and scheduling board, the phase 4 design §7.2 and §7.3, `lists.md`.

- **Already there, not built again:** the refusal to remove a leave's line (point 10): `projects.unavailability.remove` answers `unavailability_approved_leave`, tested in `schedule.test.ts` ("stays while the leave is approved").
- **Changes today's screen says too:** Waiting for a visit no longer lists a project whose step is the dispatch (it waits for the goods), lists one whose kept time went by unconfirmed, and counts the days from when the step became the current one, not from the project's last change. The finder offers no time before the next quarter of an hour. The finder's times are otherwise the same: 20,000 made-up diaries, 129,815 times, no difference from the code before.

#### The marks, answered by visual-borders §2, rows "projects"
All "Yes": 2 and 5 (Tier A), 4 (two parts), 12 (one company at a time on the board), 13 (over five columns slide), 14 (a drop asks first), 15 (a leave's line cannot be removed), 16 (the queue's filters), 17 (a Field Engineer keeps the queue of their own), 18 (its lines of the menu; not built in this lane). No mark of part two is left unanswered.

#### Tests
- `packages/domain/tests/queries/approvals-queue.test.ts` (new, 22), `tests/commands/schedule.test.ts` (15 added, 61 in all), `src/projects/schedule.test.ts` (4 added), `apps/web/src/screens/schedule.test.ts` (8 added); both sweeps (`reader-parity`, `phase4-sweep`) read the new reads on both pools.
- Every seeded role in its own company and in another, on both pools; several companies as an Executive and a Project Manager; a Field Engineer with one own project and one of a colleague's; the person's own approval and check stand under Waiting for others with no button; the counts equal the lists; what the queue offers agrees with vs-projects's rule.
- **Each fails without its change.** The queue, one visit and the counts are new reads. Fourteen rules were taken out one at a time, and each time the test that names it failed: the own check, the own approval, the identity paper, the own projects (for a role that reads the whole company), a project on hold, an assistant as the reader; the kept time gone by, the dispatch, the step's clock, the moved visit's own time, the quarter of an hour, the leave's link, a visit gone by offered a time, the schedule's permission.

#### Plans at volume
`packages/domain/tests/spike/approvals-explain.ts`, `EXPLAIN (ANALYZE, BUFFERS)` under the policies on `app_user` and `app_reader`, the third run, over 10,000 projects in four companies (the table in [lists.md](../../04-architecture-appendix/lists.md#papers-and-approvals-and-the-visit-schedule)). The queue, both sides: 41 and 49 ms for an Executive over four companies, 26 and 28 for a Project Manager of two, 4 and 6 for a Field Engineer; whole reads 46, 32 and 17 ms. The counts of the schedule: 31 ms for four companies, 18 for two. Waiting for a visit 21 ms, one visit 16 to 30 ms whole, free times 27 ms, crews 7 ms, time away 4 ms. The only table read whole is the people's (1,506 rows, 0.1 ms). They were measured before the full suite, which then had an empty database of its own.

#### Checks
- `pnpm typecheck` 12 of 12; `pnpm lint`, `pnpm format:check`, `pnpm copy-lint` clean; `pnpm db:generate` no change; `db:docs` and `machines:docs` no change.
- Unit tests: contracts 382, domain 4,467, db 240, web 2,790 (1 skipped, as before), copy-lint 20, all passed.
- `pnpm build` passed; `js-budget`: every page within its budget (137 pages).
- Suite files alone: schedule 61, approvals-queue 22, with subsidy, reader-parity, phase4-sweep, field-notices and project-end-visits all passed.
- `pnpm test:security` in full, first and alone on an empty database, 23-12-2026 to 24-12-2026, on `4c3eeda53`: passed. db 3,910 tests in 119 files, domain 3,350 in 201, web 855 in 75; 3 more in web skipped, those that need the real reader of identity papers, as on `main`.

#### Assumptions
1. The queue holds approvals and checks of projects in progress only, at their current step; a paper waiting to be checked stands whatever became of its project.
2. An ask that never went out is not under Waiting for others: Projects shows it as papers missing. A row "asked" shows while more of the asked papers are missing than wait to be checked, and *Ask again* from the next day in India.
3. An identity or bank paper stands under Waiting for others, with no button, for a reader without `documents.sensitive.read` (a General Manager, a Field Engineer).
4. The checks to sign off have no index by company: visual-borders §3 gives it (I3) to `home-work`. Without it they take 14 ms among 8,672 checks.
5. Waiting for a visit names the first 100 of a company, as today; its count is of all.
6. A visit that clashes with nothing is offered no other time; the offer looks seven days ahead.
7. An approval with the electricity company whose stage also lacks a paper stands in the queue as with the company, while Projects says "papers missing" first. Both are true.

#### For the screens' lane
- `PaperToCheckDto` names no file: the page signs the copy through `documents.intake.view`, which records the opening once.
- *Book it* "if they may be messaged" may reuse the check `fu-visit-cancelled` builds, once it is in.
- `check-doc-links.py` finds one bad path, in the run file of `fu-label-files`, which came with `main`.

### 24-12-2026, the lead's answers to the early check

Approved: the reads and the board's arithmetic stand. 1: good catch, theirs is word for word yours, so one falls away at the merge. 2: yes, a Field Engineer sends from the queue what they may send on the project's page; the one condition. 3: it is `fix/fu-leave-cancel`'s, in its fix round. Assumptions 1 to 7 stand.

### 24-12-2026, the lead: one from `fix/fu-visit-cancelled`

The right to schedule visits opens a menu entry whose page refuses somebody who does not read projects for the company: `listProjectPeople()` answers whoever schedules too, with names and nothing else of a person. Mend it here, with its test by role.

### 24-12-2026, seat 7 (lane 824): the screens, so far
In work. The full security suite, the journeys and the pictures have **not** run since the last merges.

#### For the lead and seat 15, first
1. **A Field Engineer is offered *File it* and *Check the papers* for papers the command refuses** (`waiting.ts`, `project-page.ts`): D5 of the second review of [vs-projects](vs-projects.md). This slice's queue draws the same rule, so it follows seat 15's mending.
2. **`/projects`, vs-projects' page, is 192.3 kB over a limit of 192.** No limit is raised here.
3. D3 of that review (a visit kept for a closed step asks to be confirmed) shows in this slice's lists too, by the same rule.

Seat 15 is mending all three in the round the lead gave it on 24-12-2026 (its review measures `/projects` at 191.5 kB). Its commits after `5a31185da` are not taken in, since they are not reported. The lead's word on what a person read is for this slice's fix round.

#### What was taken in, each by its own merge commit
| Branch | At | Its migrations here |
|---|---|---|
| `feat/vs-shell` | `eea619dff` | 0455 to 0460 |
| in it: `main` | `b5176ecab` (#482, #485) | 0461 to 0465 |
| in it: `fix/fu-leave-cancel` | `0d57d3d7c` | 0466 to 0469 |
| in it: `fix/fu-team-day`, which this lane did not name | as `feat/vs-shell` holds it | 0470, 0471 |
| `feat/vs-projects` | `5a31185da` (its code as at `8c8cdcc08`; since then its second review only) | 0472, 0473 |
| `fix/fu-visit-cancelled` | `e2fbd6788` (its first report) | 0474, 0475 |

`fix/fu-visit-cancelled` has commits after that and no report on them yet, so they are not in. Compared: what 0472 to 0475 redefine was last defined before 0455, so nothing taken in is put back to an older text. The four migrations of leave were the same on both sides, byte for byte.

#### The lead's points
- **A Field Engineer's queue** offers what the project's page offers, by name, for one of their own projects and not for a colleague's (`approvals-queue.test.ts`).
- **The people whoever books visits may send:** `listProjectPeople()` answers a holder of `projects.schedule.write` for the company too: names, and which of them are Field Engineers, since the form offers those; every other role stays unsaid (`roleKey` null). An agent, the platform and another company are refused. Whoever books visits without reading projects is answered an empty list by the finder of the booking, not an error. **Stricter than `main`:** there `agent:orchestrator` could read these names by its `projects.write`, which it holds for its alert of a late step; no agent calls the read, and it is now for people only. Test by every staff role on both pools in `projects.test.ts`; it fails under `main`'s rule, and when the other roles are said.

#### Two faults of the screens found by the first run of the journeys, mended
1. In the engineers' view a crew's visit was shown nowhere when no member of the crew is a Field Engineer. Those members now have a row of their own while they have a visit.
2. The booking's search used the board's order, so an exact name could be missing among the eight shown. It has a read of its own (`projects.schedule.find`), best match first.

#### Faults found on 24-12-2026 by the journeys and by the tests that had never run
| Where | Cause | Mended |
|---|---|---|
| The four forms (a paper, a visit, a crew, time away) | When the form itself found an answer missing, the keyboard stayed on the button | The keyboard goes to the box (`toFirstWrong()`); for a choice of one, to the one chosen or the first |
| The tab *Time away* | Its count left out approved leave already under way, which its list shows: 15 against 21 in the test | `scheduleCountsQuery()` counts it as the list does |
| Dragging, in the spec | The person's column stood out of sight at the right of the board, and near the foot the page slides under the hand, so the drop landed an hour on. The question before the move named the hour it would go to, both times | `dragTo()` brings the column into sight and follows the hour until it stands still |
| The phone, in the specs | They looked for the rows of a table, where the phone draws cards; *Week* matched three links; one sentence on the lost signal had been reworded | `linesOf()`, an exact name, the sentence as it is |

The other failures were second tries, or a second run, on records the first had used up: a visit booked twice, a notice sent twice.

#### What the merges changed in the screens
- **A save that finds leave the check did not name** says who is on leave, in the question, the form and the crew's form, and sends which time away was shown (`seenAway`); a reason typed for another clash carries nothing over leave nobody was told of. `clash-at-save.test.tsx`.
- **Cancel the visit** says whether its customer is told, for a confirmed visit still to come alone; so do the questions that end a project.
- **Time away** names the leave under way to whoever reads that leave, as it did before `app.leave_under_way()`.

#### Files of others changed, with why
- `components/projects/step-act.tsx` (vs-projects): the sentence on the customer moved here from the dialogs that slice deleted. **Seat 15 should know.**
- `components/projects/customer-told.tsx` and its test (fu-visit-cancelled): a `span` for a `p`, since it stands inside a question's detail; the test drives the new questions.
- `screens/visit-links.ts` (vs-projects) holds the schedule's addresses.
- `components/projects/to-first-wrong.ts` (vs-projects): it finds the boxes of a choice of one. `queries/projects/list-projects.ts`: the people of a company, as above.
- `packages/db/tests/security/phase4-sweep.test.ts`, `apps/web/tests/settings-page.test.ts`: their controls after the merges.

#### Checks
On this tree, after the last merges:

| Check | Result |
|---|---|
| `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm copy-lint` | clean, whole repository |
| Unit tests | contracts 382; domain 4,508; db 249; web 3,548 (1 skipped); copy-lint 20 |
| `db:generate`, `db:docs`, `machines:docs` | no change |
| `pnpm build` | passes |
| `js-budget` | every page of this slice is inside its line; `/projects` is not, as above |
| `check-doc-links.py` | two paths, in the run files of `fu-label-files` and `vs-projects` |
| The full security suite, the journeys and the pictures | **not run on this tree** |

Before the last merges (`ba9d2569c` and the commits just before it), on a database new that day:

| Check | Result |
|---|---|
| The seven specs, no picture compared | see the note below |
| `orders.spec.ts`, desktop light and dark | passes |
| Domain: `schedule`, `projects`, `approvals-queue`, `project-board`, `reader-parity` | 170 pass |
| Domain: the leave, the ended projects, the cancelled visits, the record's place and `tests/security` | pass |
| Web: `visit-cancelled`, `no-order-amounts`, `settings-page`, `leave-events`, `actions` | 88 pass |
| Db: `phase4-sweep`, `schedule`, `projects`, `grants`, `phase5-isolation`, `right-deciders`, `hr` | 773 pass |

- **Each of the seven specs has passed in each of the three projects, but never all of them in one run.** Desktop light and phone: `visits`, `project-visits`, `orchestrator` and `field-notices` in the first run, on the new database; `subsidy` in desktop light then, and in both after its mending; `schedule` and `document-collection` after the last mending. Desktop dark: all seven, in two runs. In the second run `visits` and `orchestrator` failed in light and on the phone, on records the first had used up. The specs `schedule`, `project-visits` and `subsidy` were touched again after that (they wait for messages with `savedMessagesGone()`), and are typechecked only.
- **A limit of the test, not of the product:** `schedule.test.ts` passes on a new database and fails 9 of its 80 on a much used one, with the code unchanged. The board shows 200 people, and repeated runs of the suites had left 401 engineers in company 2.
- The leave named to whoever reads it: with the leave never named, one test fails for leave under way and one for leave to come, beyond those 9.

#### Plans at volume
`project-board-explain.ts --keep`, then `approvals-explain.ts`: 10,000 made-up projects over four companies, the third run of each, under the policies; the counts and *Time away* with 500 leaves under way and 10,000 gone by in each company besides.

| Read | `app_user` | `app_reader` |
|---|---|---|
| Papers and approvals, an Executive over four companies | 48.5 ms | 48.1 ms |
| the same, a Project Manager over two; a Field Engineer | 33.8 ms; 16.0 ms | 33.1 ms; 13.3 ms |
| A paper beside its form | 6.5 ms | 4.4 ms |
| The schedule's counts, four companies (24.9 and 24.0 ms before the leave was loaded) | 57.2 ms | 57.0 ms |
| Waiting for a visit | 20.0 ms | 25.5 ms |
| Whom to visit, by a village | 11.8 ms | 11.8 ms |
| One visit of a crew, clashing; free times for its move | 15.9 ms; 27.1 ms | 15.1 ms; 26.2 ms |
| The crews; Time away; the board of a day | 7.2 ms; 16.6 ms; 22.2 ms | 6.9 ms; 14.1 ms; 24.8 ms |

`app.leave_under_way()` answers 500 leaves in 4.8 ms, by `unavailability_entity_starts_idx`.

#### Seen and left
- *Time away* lists 200 lines at most and its count has no such end, so they part in a company with more than 200.
- [phase4](../../03-roadmap-appendix/phase4.md) §7.1's outline still says "the project page's Subsidy tab".

### 24-12-2026, seat 7 (lane 824): desktop light beside the drawing
On `4ffc9a4b4` and a new database the seven specs ran together for the first time: **45 passed, 2 skipped** (the two that are the phone's own). Then every picture was opened beside the drawing. That look was with this machine's own browser. The committed pictures were then made in the Linux image with `e2e:snap`, on the coordinator's word, on `01f703562` and a new database: the seven specs passed whole, **45 passed, 2 skipped**, `visits` with them. They show what the local ones did, and nothing on a screen had to change. Three of them held a day that moves with the run (the free times in `schedule-book-clash`, the hand-in day in `project-answer` and `project-answer-returned`): the two specs mask it now. `schedule` and `subsidy` ran again, 28 passed, 1 skipped, and only those three pictures changed.

#### Mended from the pictures
| Screen | It differed | Now |
|---|---|---|
| Book and move a visit | ten free times, nearly alike, where three are drawn | the first three; *More free times* shows the rest, then *Look a week later*. `clash-at-save.test.tsx` |
| Record time away | it offered *Leave*, while its own sentence says leave comes by itself once HR approves it | *Training* and *Other* |
| One visit | "Who chose it: The customer chose this time on WhatsApp." | "Chosen by: The customer, on WhatsApp", as drawn |

The journeys' pictures showed too little: the day's was an empty board. There are now pictures of the day with its clash (`schedule-day-clash`, in place of `schedule-day`), the week, the free times, a line of time away and what waits for others. After these changes `schedule` and `document-collection` pass whole, 29 with 2 skipped. `visits` passed whole in the Linux image, above.

#### Scores against the 10/10 checklist, desktop light alone
Points 1, 3, 4 and 5 hold on each screen, and so does 7 in page weight; Lighthouse was not run. Point 6: axe is clean in the journeys, the keyboard's way and the phone's pass. Point 8 waits for dark and phone. Point 10 is by the audit's questions, since the design skill is not in this session, and by the builder's own eyes, so the reviewer's count for more.

| Screen | Point 10 | What keeps it from 10 |
|---|---|---|
| The day | 9 | with more than five engineers, those with a visit may stand out of sight; a long name is cut, whole only under the pointer |
| The week | 9 | the same long lists of people without a visit |
| One visit | 9 | the clash says "another booking" where the drawing names who cannot come |
| Book, move | **8** | the free times are plain radio buttons, where the drawing has cards with the chosen one marked: the kit has no such look. The hour's box is the browser's own and may say AM and PM, while the page says 13:00 |
| Time away and its form | 9 | a day is typed, not picked |
| Crews | 9 | nothing drawn is missing; the next visit is one long link |
| Papers and approvals | **8** | the filter row cuts "Customer, village or project number" and "Papers, approvals and checks" |
| Check a paper | 9 | the kinds are plain radio buttons, as above |

**The two at 8 do not pass point 10, and neither can be mended here:** the kit and the shell are not this slice's.

#### Missing in the kit and the shell
- **Book and move a visit, 8, needs of the kit:** `RadioField` with a look of cards, each choice in a border and the chosen one marked, as `schedule-book` draws the free times; *Check a paper* would use it too.
- **Papers and approvals, 8, needs of the shell:** `ListFilters` with a wider look, the search about 300 px and a choice about 248 px where now it is 240 and at most 208, so that neither text is cut.
- The shared snapshot styles fix a table's columns when one of its cells is masked, so the queue's picture shows its row buttons cut. On the page they are whole.

#### Every difference from the drawing, with its reason
- One company at a time on the schedule, no "from Chomu", and a kept time told to nobody: "What the drawing shows and the product cannot do", above.
- The two endings of a booking stand in the page's head, not at its foot: every form page has them there.
- A waiting card names no size in kW: the list's read does not hold it.
- *Go to a day* is typed: the kit's date field has no calendar.
- The queue has a company choice where the drawing has *Any step*: By step is the projects list's own.
- "3 papers to check, with this one" for "The second of 3": others file from the same queue meanwhile.
- *See it larger* for *Make it larger*, and no *Turn*: the shared picture viewer.
- No "Customer number, hidden by us": a sentence under the paper says numbers are hidden.
- An approval sent back leads to *Put it right*, not to *Book a visit*: the project's page knows what it lacks.
- *See the whole day* and "This visit" on one visit's page are added.

#### Seen in others' pictures and left
- `subsidy-tab.png` and `subsidy-return-dialog.png` are removed in all three projects: vs-projects dropped their snaps on purpose (`3142cccda`), when the *Subsidy* tab and the return's dialog became *Steps* and the page *Record the answer*; `subsidy-steps`, `subsidy-sent-back` and `project-answer-returned` stand in their place.
- `field-notice-visit` and `orchestrator-late-notice` differ from their old pictures only in the width of the masked time. vs-shell has mended that in `snap.ts` (`9daacbcf0`) with new pictures of both, so the old ones are kept here and its own come with the last merge.
- The project's *Papers* says twice, one under the other, that papers wait to be checked (seat 15).
- The assistant's card that asks for papers has two lines named *Step* (the assistants' area).

`fix/fu-read-then-done` ("what a person read is what happens") is left to this slice's fix round, on the coordinator's word.

### 24-12-2026, seat 7 (lane 824): dark
The seven specs in `desktop-dark`, in the Linux image on `9bc9fa4b0` and a new database: **45 passed, 2 skipped**. Every new picture was opened beside its light one and the drawing, whose pictures here are light. The screens are the same part for part, the bands, badges, clash cards and field borders keep their meaning and can be read, axe is clean in the journeys, and nothing had to change. The scores stand as in light, the two at 8 with them. Seen and left, the kit's: a neutral badge (*Training*, *Customer*) hardly stands out from the page in dark; its text can be read. `orchestrator-late-notice` keeps its old picture until vs-shell is taken in, as in light.

### 24-12-2026, seat 7 (lane 824): the phone
The seven specs in `phone`, in the Linux image on `6c2a20b26` and a new database: **47 passed**, the two that are the phone's own with them. Every new picture was opened beside the drawing's phone. The day, the crews, time away and the empty pages, which the journeys do not picture on a phone, were looked at with this machine's own browser and are not committed.

| Screen | It differed | Now |
|---|---|---|
| The schedule, for a person of several companies | four rows of buttons for the company filled half the screen above the day | one box on a phone, "Shakti Supreme, 28 waiting"; the buttons stay on a computer. `schedule.test.tsx` |
| Papers and approvals | a date broke at its hyphens, "24-12-" over "2026" | the date stays whole. `approvals.test.tsx`; `approvals-waiting` is made again in the three projects, `document-collection` passing in each |

Scores on a phone: the day, the week, one visit, crews and time away 9, check a paper 9, with what keeps them from 10 as in light. **Book and move a visit 8**, for the same want of cards. **Papers and approvals 8**: the filter row as in light, and one more difference with its reason: the drawing has short lines with the days and the button at the right, where the kit draws each row of a table as a card with its labels (`CardList`, design system section 6), so a phone shows about four rows where the drawing shows six. *Time away* has the same cards. **Needs of the kit, if the lead wants it as drawn:** a look of `PlainTable` on a phone with the title, one line under it and the button at the right.

### 24-12-2026, seat 7 (lane 824): main and the projects' fix round taken in
| Taken in | Commit | Migrations |
|---|---|---|
| `main` with #487, the shell | `f5185a817` | none new; ours stay after 0471 |
| `feat/vs-projects`, its fix round as it stood, before its report | `b0efa69c5` | its `vs_projects_fix_round` is 0476 here |

- **Redefinitions compared:** 0476 defines `app.projects_goods()` again, which only 0473 (the same slice's) had defined, and adds `app.project_changed_by()`. Nothing of `main`'s is redefined by either.
- **Pictures:** `main`'s for every screen that is not of the seven specs. `field-notice-visit` and `orchestrator-late-notice` are `main`'s too, with its mend of `snap.ts`.
- **Pictures no journey makes, removed in the three projects:** `cmc-register` (dropped by vs-projects on purpose, `dea71cc18`) and `discom-packs-card` (`3142cccda`).
- **Unused reads:** both sides had retired some. `readProjectDocumentAsks()` (theirs), `listDocumentQueue()` and its count (mine) and the script `document-queue-explain.ts` are all gone.

**The queue follows the projects' new rule** (`approvals-queue.ts`), as this file had said it would (D5):
1. A right to file papers at `own` follows the customer, not the project. A Field Engineer on a project is offered *Check* only for a customer of their own; another's paper stands under *Waiting for others* with no button.
2. A feasibility whose load is not entered is not *Ready to send*: the project's page asks for the load first.
3. A customer owes only papers a customer gives. *Ask again* names those, and says which it leaves out (`leftOut`).

`approvals-queue.test.ts` has the three cases, and still compares the queue with the projects' own list line by line. The schedule's list of what waits is not touched by the new rule.

**The weight of `/projects`** was 192.7 kB over a limit of 192. Part of it was this slice's: one address brought the whole of `screens/approvals.ts` with it. The addresses now stand apart (`approvals-links.ts`), the steps editor's key too (`step-key.ts`), and one function builds them. It measures 192.0 kB and passes, **with nothing to spare**: the next thing added there needs room made. No limit was raised.

**The security suite**, `pnpm test:security` on the empty database, first and alone, on `d9830bf9e`:

| Workspace | Result |
|---|---|
| db | 3,969 passed |
| domain | 3,741 passed, 6 failed in two files; the run stopped there, before web |
| web, started by itself afterwards on the same database (`7b18b43cc`) | 940 passed, 3 skipped |

The six were expected values that the two branches' tests met over, and no product code changed for them:
- `projects.test.ts`, one cause for five: this slice names the file's engineers `00 projects field_engineer`, and the projects' new case still expected the old name; the four cases after it need what it leaves behind.
- `document-collection.test.ts`: *Ask again* no longer asks a customer for site photos, which the engineer adds (the projects' new rule).

Both files and `approvals-queue.test.ts` then passed on the used database, 94 of 94. The whole suite in one green run is **not** shown yet, and is due on the tree after the next merge.

**Other checks on this tree:** typecheck (web, domain), lint of the folders changed, format, build, and 3,585 web unit tests passed, 1 skipped. Every page is within its weight. The other workspaces' unit tests, the copy lint and the document checks ran on `6b6756e5a`, before the last changes to web and to two tests.

### 24-12-2026, seat 7 (lane 824): the last merge, `feat/vs-projects` at `8fdf9e859`
It holds `main` at `63a819c69` (#488) and `feat/vs-kit-rows`. The merge is `e818dbf57`. **What seat 15 pushes after `8fdf9e859` is not here:** it goes to the fix round or the prep.

- **Migrations:** this slice has none of its own. Every one it held came with fu-visit-cancelled or vs-projects, so the folder is now exactly `feat/vs-projects`': `main`'s to 0473, then `vs_projects_handed_in`, `vs_projects_reads` and `vs_projects_fix_round`, 0474 to 0476. No function, check or policy that 0472 and 0473 write is written again by the three after them.
- **Weight:** `step-key.ts` is seat 15's; the function in it was the same word for word. His mend (the band's sentences apart) and mine (the addresses apart) both stand, since they cut different things.
- **Pictures of cancelled visits:** this slice's, since the question stands on the visit's page now. They are made again with the others.

#### #488, point by point
| What #488 gave | Where it stands now |
|---|---|
| M1 to M4, L1 to L4: the day told, nothing after its time, a number out of use, a message that fails, equal starts, the chat of the booking, who is told, an erased customer | in the commands, the workers and the migrations, `main`'s own files without a change; their tests `apps/web/tests/visit-cancelled.test.ts`, `handover-milestones`, `whatsapp-quotes`, `dispatch`, `field-alert-counts` with them |
| *Cancel visit* says whether the customer is told | *Cancel the visit*, under More on the visit's page (`visit-acts.tsx`). `customer-told.test.tsx`, "Cancel the visit, on its page" |
| It asks about that visit alone (`slotId`) | the same, asserted in the same test |
| `not_due`, "the time we gave them has passed" | the same sentence, in the list of answers of the test |
| The owner's word: a customer who asked not to be called may be called once, about this visit only | in the question, under "Please call them.", with their number: "{phone} asked not to be called. You may call once, about this visit only." The old dialog had the number among its details; on the page those stand behind the question. Never a link to dial. Three tests: such a customer, WhatsApp tells them or could not be asked, a customer who may be called |
| Nothing is said once the question is taken back | the answer goes with the question |
| The end of a project says it of its confirmed visits | seat 15's `VisitsToComeLine`, in the project's questions |
| The help | `projects-schedule.md` has the three sentences; the one of *Subsidy approvals* is gone with its page, and `projects.md` says it |
| The journeys: told, not told, the notice to call | `visits.spec.ts`, `project-visits.spec.ts`, on the visit's page |

**One thing is different on purpose.** A visit that had begun said "The customer is not told by itself, so call them." Since #488 that can be untrue: a customer who was told a later day still waits and does get the message. The question now asks the server for a begun visit too, and says its answer.

#### The kit's new parts
- **The free times and the kinds of a paper are cards** (`RadioField`, `look="cards"`), as drawn: the first line of "Missing in the kit" falls away.
- **A phone's rows** (`PhoneRow`): Papers and approvals has the days at the right of the name, and what it is in a line of its own; Time away has its kind at the right and the days under the name. The line about table rows falls away. One difference stays, by the kit's rule (design system, section 6): a row with something at its right has its button under it at full width, where the drawing has it at the right.
- **A date is held together** by the kit's `keepDates()`, in place of this slice's own.
- **Still wanted of the shell:** `ListFilters` wide enough for its words.

#### Checks without a database, on the code after the merge
| Check | Result |
|---|---|
| typecheck, lint, format, copy lint, whole | passed (lint of `apps/web/src/screens` and web's typecheck again after the last change) |
| unit tests | contracts 382, domain 4,514, db 249, web 3,598 and 1 skipped, ui 271, tokens 218, voice 51, voice-agent 72, field 591, tally-connector 151 and 1 skipped, copy-lint 20; none failed |
| `db:generate`, `db:docs`, `machines:docs` | nothing to write |
| build; `js-budget` | passed; 151 pages within budget, no limit raised. After the merge an order's page (212.2 of 212) and `/projects` (192.1 of 192) were over it. The addresses in `screens/projects.ts` had brought the queue's and the schedule's along, so what builds an address is a file of its own now (`address.ts`): 211.8 and 192.0. **Neither has room to spare** |
| `check-doc-links.py` | one bad path, not ours (`fu-label-files.md`) |

Lighthouse was not run.

#### The security suite, one whole green run
On `b90eef78e`, on the empty database on 54331, first and alone, each workspace whatever the one before it gave (`turbo run test:security --concurrency=1 --continue=always`), 34 minutes: **db 3,970 passed, domain 3,749 passed, web 973 passed and 3 skipped; none failed.** This replaces the run in two parts above. What changed after it is named in the last section.

#### The changed queue read at volume
Once, on that used database: `project-board-explain.ts --keep` and `approvals-explain.ts` (10,000 made-up projects over four companies, the third run of each, under the policies). The new rule of who files, what is ready to send and what a customer owes costs nothing that can be measured.

| Papers and approvals | `app_user`, now (before) | `app_reader`, now (before) |
|---|---|---|
| the query, *For you to do*, an Executive, four companies | 45.5 ms | 45.3 ms |
| the query, *Waiting for others*, the same | 44.7 ms | 44.4 ms |
| the query, *For you to do*, a Project Manager, two companies | 30.0 ms | 29.6 ms |
| the whole read, an Executive, four companies | 48.9 ms (48.5) | 38.9 ms (48.1) |
| the whole read, a Project Manager, two | 27.5 ms (33.8) | 28.0 ms (33.1) |
| the whole read, a Field Engineer | 17.1 ms (16.0) | 20.7 ms (13.3) |
| a paper beside its form | 6.2 ms (6.5) | 6.4 ms (4.4) |

Differences of a few milliseconds are the machine's: another agent was working on it.

### 24-12-2026, seat 7 (lane 824): desktop light on the last merge
In the Linux image, a new database, on the code of `b90eef78e`. **By my mistake the whole of the journeys ran, not the seven specs:** Playwright compares a bare `visits` with the whole path, and this folder is called `vs-visits`. Specs are named `e2e/visits.spec.ts` from now on. The run: **708 passed, 14 skipped, 1 failed, 4 not run behind it.** The pictures it wrote for specs that are not this slice's are put back.

- **The one that failed was this slice's own journey**, the Field Engineer's queue: it still expected three papers to check. By the projects' new rule they stand under *Waiting for others* with no button, since the customer is not that engineer's, and the journey now says so.
- **It showed a fault, mended with tests:** such a paper said "Someone who may see identity and bank papers checks it", of a photo of a roof. It says "Someone who looks after this customer checks it", and the paper's own page the same in its words.
- **The cards stood two by two**, each time broken over three lines. They stand one under the other now, as drawn, for the free times and for the kinds of a paper.
- After it, on the used database, `document-collection` and `schedule` passed (30 with the first two of `visits`). `visits` cannot run twice: its customer has the first run's message too. **So `visit-book-free-times` is still to be made in light.**

| Picture | Beside the drawing |
|---|---|
| `schedule-book-clash` | the free times are cards, the chosen one marked |
| `approvals-paper` | the kinds are cards, as drawn; they end 60 px short of what stands under them, since the kit puts two side by side where there is room |
| `approvals` | the rows' buttons are whole |
| `project-answer`, `project-answer-returned`, `subsidy-steps`, `subsidy-sent-back` | the stray strips over a closed fold are gone; *Load increase*, not needed, has no tick (vs-projects, its S17) |
| the others of the seven specs | not changed |

**Scores in light:** *Book and move a visit* **9**, up from 8: the hour's box is the browser's own and may say AM and PM. *Papers and approvals* stays **8**: `ListFilters` still cuts "Papers, approvals and checks", the shell's. The others stand at 9. No other project is finished yet, so these mends call for no further verify run.

### 24-12-2026, seat 7 (lane 824): desktop light, the seven specs on a new database
Update mode, in the Linux image, on the code of `627e75dd2` (only journeys, pictures and this file changed since): **45 passed, 2 skipped, none failed.** The run wrote two pictures:

- `visit-book-free-times`: committed. The free times stand one under the other with the chosen one marked, as drawn, in a narrower column than the drawing's. The score of *Book and move a visit* stays 9.
- `orchestrator-late-notice`: **put back to `main`'s picture, not committed.** Its words, order and boxes are the same; the edges of its letters differ by a fraction of a pixel, more than the 300 pixels allowed. The run before, on the same notice, left the picture as it was, so it is not this slice's change. What moves the letters was not found: the verify run compares it with `main`'s picture, and may fail on it.

### 24-12-2026, seat 7 (lane 824): desktop dark on the last merge
The seven specs in update mode, in the Linux image, on a new database and the same code: **45 passed, 2 skipped, none failed.** Eight pictures were written, the same eight that changed in light: `visit-book-free-times`, `schedule-book-clash`, `approvals`, `approvals-paper`, `project-answer`, `project-answer-returned`, `subsidy-steps`, `subsidy-sent-back`. `orchestrator-late-notice` was left as it was. Each was opened beside its light one: the same parts in the same places, the chosen card, the badges and the red band told apart, nothing cut that is whole in light.

**Scores in dark**, as in light: *Book and move a visit* **9** (the browser's own hour box); *Papers and approvals* **8** (`ListFilters` cuts "Papers, approvals and checks", the shell's); the others 9.

### 24-12-2026, seat 7 (lane 824): the phone on the last merge
The seven specs in update mode, in the Linux image, on a new database, on the code of `627e75dd2`: **47 passed, none failed or skipped.** Seventeen pictures were written; each was opened beside its old one, and those the prototype draws beside the drawing. `orchestrator-late-notice` was left as it was.

| Pictures | What changed |
|---|---|
| `approvals`, `approvals-waiting` | the kit's phone rows: the customer and the time on the first line, a line between the rows, no card and no labels, as drawn. *Check* stands under its row at full width by the kit's rule; the drawing has it small, at the right |
| `approvals-paper`, `visit-book-free-times`, `schedule-book-clash` | the choices are cards at full width, the chosen one marked, as drawn |
| `schedule-time-away-line` | the kit's phone row; *Remove* under it at full width, at the right in the drawing |
| `schedule-time-away`, `schedule-visit-clash`, `visit-assistant-proposal`, `project-papers` | only the page's head, which starts 28 px higher |
| `project-answer`, `project-answer-returned`, `subsidy-steps`, `subsidy-sent-back` | the head; the stray strips over a closed fold are gone; the full sentence under *Record the answer* has its room; *Load increase*, not needed, is not filled |
| `project-cancel-visits-dialog`, `visit-cancel-customer-told`, `visit-cancel-customer-not-told` | **a fault, mended:** the sentence about the customer stood smaller than the one above it |

**The mend:** `text-sm` came into `components/projects/customer-told.tsx` (vs-projects' file) with #488, and is taken out again: on a phone it is a size below the dialog's own words, on a computer the same size. The three new pictures were not kept: the ones committed before show the sentence at its right size, and the phone's verify run proves the mend against them. In light and dark the same three dialogs hold the sentence, and no picture should change, since none did when the class came in. After it: typecheck, the lint of the folder, 107 unit tests of `projects` and `schedule`, the build and the 151 page weights pass.

**Not this slice's, left as they are:**
- *Where it goes* on the phone: the project's link stands 5 px below its label. The kit's `Facts` gives a value with a link room above and below, and its label none.
- `approvals` ends in a strip of the phone's foot bar. That is the picture's, not the screen's: `snap()` measures the page before its masks make it 16 px longer.

**Scores on the phone:** *Papers and approvals* **8** (`ListFilters` cuts the second filter and the words typed in the first; the row's button); *Book and move a visit* **9** (the browser's own hour box); *Time away* **9** (the row's button); the others 9.

### 24-12-2026, seat 7 (lane 824): the verify runs on the final code
The seven specs, in the Linux image, on the code of `e8b6692d8`, no picture written (`--update-snapshots=none`).

- **Desktop light: 45 passed, 2 skipped, none failed**, `orchestrator-late-notice` with `main`'s picture among them. The 2 skipped are the phone's own checks at 320 pixels. The database was new, and its seed ran twice: the first try waited 27 minutes for the lock and was cut off by its own time limit while it seeded. That seed was left to finish, no journey had run, and the second try seeded again and ran them all. The seed is made to be run again, so the run counts (the coordinator's word).
- **Desktop dark: 45 passed, 2 skipped, none failed**, `orchestrator-late-notice` among them, on a new database seeded once. The skipped are the same two.
- **Phone: 47 passed, none failed or skipped**, on a new database seeded once. `project-cancel-visits-dialog`, `visit-cancel-customer-told` and `visit-cancel-customer-not-told` match the pictures committed before the class came in, so the mend is proven.

### 24-12-2026, seat 7 (lane 824): done
Built in seat 7's cloud VM, worktree slot 54331. This section is the summary; the sections above hold the detail and stay true for the tree each names.

**It stands on** `feat/vs-projects` at `8fdf9e859`, which holds `main` at `63a819c69` (#488) and `feat/vs-kit-rows`. Not here: what seat 15 pushed after that, and `main` from #489 on (#490 the kit's rows, #491 `fix/fu-read-then-done`). They are for the fix round or the prep. This slice has no migration of its own.

**What was built**
- Visit schedule: the day's board, the week, time away and crews, one visit with its acts, booking and moving (`app/(bos)/projects/schedule`, `components/schedule`, `screens/schedule*.ts`, `actions/schedule.ts`, `visits.ts`). A drop asks before it moves; by keyboard and on a phone the same is done without dragging.
- Papers and approvals: the queue in two lists, and the page that checks a paper (`app/(bos)/projects/approvals`, `components/approvals`, `screens/approvals*.ts`, `actions/approvals.ts`, `document-collection.ts`).
- The reads and commands under them, from the early check, the help pages and the menu's two entries.

**Checks on the final code**
| Check | Result |
|---|---|
| The seven specs, no picture written, each project on a new database | light 45 passed, 2 skipped; dark 45 passed, 2 skipped; phone **47 passed**, the three dialogs of the mend among them |
| typecheck, lint, format, copy lint, whole repository | passed |
| unit tests | web 3,600 passed, 1 skipped; contracts 382; the other workspaces as in "Checks without a database", their code unchanged |
| `check-doc-links.py` | one bad path, not ours (`fu-label-files.md`) |
| Build; page weights | passed; 151 pages within budget, no limit raised |
| The security suite, whole | db 3,970, domain 3,749, web 973 and 3 skipped, none failed, **on `b90eef78e`, not on the last commit.** Since then: words and layout of web components, `en.json`, a comment in `contracts`, a journey and pictures. No command, query, policy or migration |
| Reads at volume | above, "The changed queue read at volume" and "Plans at volume" |
| Lighthouse | **not run** |

Light's database was seeded twice, since its first try was cut off while it seeded; the seed is made to be run again and no journey had run, so the run counts.

**Scores against the 10/10 checklist**
| Screen | Light | Dark | Phone | What keeps it from 10 |
|---|---|---|---|---|
| The day, the week | 9 | 9 | 9 | with many engineers, those with a visit may stand out of sight; a long name is cut |
| One visit | 9 | 9 | 9 | the clash says "another booking" where the drawing names who cannot come |
| Book, move | 9 | 9 | 9 | the hour's box is the browser's own and may say AM and PM |
| Time away and its form | 9 | 9 | 9 | a day is typed, not picked; on a phone *Remove* stands under its row |
| Crews | 9 | 9 | 9 | the next visit is one long link |
| Papers and approvals | **8** | **8** | **8** | `ListFilters` cuts "Papers, approvals and checks"; on a phone *Check* stands under its row |
| Check a paper | 9 | 9 | 9 | no *Turn* of the picture |

**Papers and approvals does not pass point 10**, and it cannot be mended in this slice. The scores are the builder's own; the design skill was not in this session.

**For the lead**
1. `listProjectPeople()` is stricter than asked: whoever books visits gets names and which of them are Field Engineers, with every other role unsaid.
2. `fix/fu-read-then-done` (#491) is not in this slice. Its screens do not yet send what they showed (`seen`): the fix round's.
3. `/projects` weighs 192.0 of 192 kB and an order's page 211.8 of 212. The next thing added to either needs room made first.

**For the others**
| Whose | What |
|---|---|
| seat 15, `components/projects/customer-told.tsx` | `text-sm`, there since #488, is taken out here: on a phone the sentence about the customer was smaller than the words beside it. `feat/vs-projects` still has it |
| seat 15 or the prep, pictures | the kit's and the projects' changes also change light pictures of `design`, `discom-packs`, `expense-approval`, `field-jobs`, `inventory-home`, `job-costs`, `project-handover`, `projects`, `qc-costs`, `salary-sheet` and `targets`; they are not made again here |
| the kit, `Facts` | on a phone a value with a link stands 5 px below its label |
| the kit, `PhoneRow` | a row with something at its right has its button under it at full width; the drawing has it at the right |
| the shell, `ListFilters` | too narrow for its words, and for the search's |
| `e2e/support/snap.ts` | it measures the page before its masks make it longer, so the phone's `approvals` ends in a strip of the foot bar |
| `orchestrator-late-notice` | varies from run to run in light: the update run on the code of `627e75dd2` wrote it anew, its letters moved by a fraction of a pixel, while the run before that and the verify run on `e8b6692d8` matched `main`'s. It stays `main`'s; the cause was not found |
| `packages/domain/tests/commands/schedule.test.ts` | a limit of the test, not of the product: on a much used database 9 of its 80 fail, since the board shows 200 people and earlier runs leave more |

**Skills loaded:** `add-command`, `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines`.

**Unfinished:** nothing of the brief but what is named above. The next step is the review.

### 24-12-2026, the lead: what a person read is what happens

`fix/fu-read-then-done` has looked at every command a person starts (its run file, section 3). High rows of this area: **a visit confirmed to the customer after it was moved (tried).** On that branch the commands take `seen` and refuse, with who changed what; the helper comes first (`report: fu-read-then-done helper`). In this slice's fix round the screens send what they showed, keep what was typed, show what changed and ask again. If the round is over before the branch is there, say so in the report and leave it: the last round there does it.

### 25-12-2026, the lead: the review's findings, ruled

Every finding stands and is mended in this round, each high and medium one with a test that fails without the mend. First take `origin/feat/vs-projects` in (`1fc6ae422` or later: it holds `main` up to #491, its migrations are 0477 to 0479, and its pictures are final). A migration of this slice comes after its last one.

- **H1:** the form sends only people who still work for the company, and names the one who left ("no longer works here, and is taken off when you save"). When that person led the crew, a new lead is asked for. An archive never checks the members.
- **H2 and H3, with `seen` from #491:** the form sends the clashes it showed (visits and time away) and the visits of the step it showed. Under the project's lock a clash or a visit that was not among them is refused as a change since the page was read; what was typed stays, and the page then shows what is new. A reason covers only the clashes it was typed for. Test two people at once, in both orders, for a booking and for a move.
- **M1:** the visit's own person or crew is always among the options, marked when no longer to be chosen for another visit; `main`'s `visit-form.test.tsx` is carried over, and M6's name with it.
- **M2:** the hours `app.schedule_busy()` knows are shown on the board's column and beside the form as "Busy in another company", with the hours alone: no customer, place or company's name.
- **M3:** people who are not active are not offered, and the command refuses them. A visit they already have stays, marked as a clash to be solved.
- **M4:** the form says before saving whether the customer can be told, as the cancel question does; when they cannot, the same kind of notice to call is raised. `fix/fu-told-whatsapp` works on those notices now: read its branch first, use its names and add no second kind.
- **M5:** whoever a visit is taken from is told, once, in the words of a cancelled visit.
- **M6:** the question before an archive counts the visits still to come and leads to them; a crew with such visits is not archived until they are moved. The phone names an archived crew.
- **M7:** saving a crew assigns its new members to the visits still to come, and tells them. A member taken off follows M5.
- **L1, L3 to L9:** as the review proposes. L3 is a notice to whoever looks after the project. L5: those with visits first, then by name.
- **L2:** the holiday and a Sunday are named on the day and beside each free time, and nothing is refused: pumps are mended on holidays too.
- **`approvals-queue.ts`** follows the rule of `feat/vs-projects` on who files an identity paper, with a test.

Not to weaken: `/projects` stands at 191.9 of 192 kB. If a page needs more, load its part later; no limit is raised. Then the area's suites, the journeys you touched, your scores again, and `report: vs-visits fixes`.

### 25-12-2026, seat 9 (lane 1080): the fixes of the review

Every finding of the review is mended as the lead ruled. Two migrations of its own come after `feat/vs-projects`' last: `0480_vs_visits_notices.sql` (two kinds of notice) and `0481_vs_visits_rls.sql` (five new definers and `app.visit_offer_busy()` again).

#### Finding by finding
`S` is `packages/domain/tests/commands/schedule.test.ts`. "Taken out" means that I took the mend out, saw the named test fail, and put it back.

| | The mend | Its test | Taken out |
|---|---|---|---|
| H1 | The crew's form names whoever left ("… no longer works here, and is taken off when you save") and sends only the others. When the lead left, a new one is asked for. An archive checks nobody but those who join. | S "a crew is saved without a member who left"; `clash-at-save.test.tsx` "a crew somebody of has left the company" | yes |
| H2 | `seenClashes` (every clash the form showed: visits, time away, the road) in place of `seenAway`. A reason covers only those; any other is refused by name (`schedule_conflict_unseen`, the crew's too), marked *New* on the page, and what was typed stays. | S "two people at the schedule at once": a booking and a move, both orders, two connections; `clash-at-save.test.tsx` | yes |
| H3 | The form sends the step's visits it showed (`seen`, read by `stepVisits()`), compared under the project's lock. Another one there is told as a change, with who made it, and the next press agrees to it. A move, a confirmation and a cancellation are held to the visit as it was shown. | S: one step booked by both at once, both orders; "an older plan does not undo where a colleague moved the visit"; `visit-form.test.tsx` | yes, the booking and the move |
| M1, M6's name | The visit's own person or crew is always offered, marked "no longer works here" or "archived", and has to be changed before the form saves. `main`'s cases stand in the new `visit-form.test.tsx`. | `visit-form.test.tsx`, 7 cases | yes |
| M2 | "Busy in another company" with its hours on the day's column, in the week and on the phone, and in *that day* beside the form. | S "the hours of a visit in another company, and nothing else of it", on `app_user` and `app_reader`, for a person of one company | yes |
| M3 | Whoever has no role in the company or may not sign in is not offered (forms, free times, the assistant's offers) and is refused by the command. A visit they have is a clash, `cannot_go`. | S "people who no longer work for the company", suspended and without a role | yes |
| M4 | The form, the question that confirms and the one that moves say before the save whether the customer hears of it (`app.visit_booked_check()`, the queue's own functions). When they cannot, whoever booked it is asked to call: `visit_time_not_told`, the name `fix/fu-told-whatsapp` uses. | `apps/web/tests/visit-cancelled.test.ts`: no chat, no agreement, no template, a move, a visit cancelled first; one who is told raises nothing | yes |
| M5 | A visit taken from somebody tells them in the words of a cancelled visit (`projects.visit.people_changed`), once. | S "who a visit is taken from and given to"; `field-notices.test.ts` | yes |
| M6 | A crew with visits still to come is not archived (`crew_has_visits`). The question counts them and leads to the week of the next one. The phone names an archived crew. | S, beside a booking at the same moment as well; `clash-at-save.test.tsx` | yes |
| M7 | Whoever joins a crew is put on the projects of its booked visits still to come and told; whoever is taken off is told as in M5. | S "a crew: whoever joins …"; `field-notices.test.ts` | yes |
| L1 | A kept visit that has begun says it went by without being confirmed, and nobody is asked to confirm it. | `schedule.test.tsx` | |
| L2 | A public holiday and the weekday are named on the day, in *that day* beside the form and beside each free time. Nothing is refused. | S "what the board says besides its visits"; `visit-form.test.tsx` | |
| L3 | Leave approved over a visit still to come tells whoever looks after the project, once a visit and leave (`visit_person_away`). It names no person, date or type. | S, the approved leave's describe; `field-notices.test.ts` | yes |
| L4 | A short visit beside another shows its hour first, and the mouse reads the whole in the card's title. | `schedule.test.tsx` | |
| L5 | Those with visits first, then by name. | S | |
| L6 | "This visit is not confirmed yet", and the other visit by its customer's name where the reader may see it. | `schedule.test.tsx`, S | |
| L7 | "Everything". | the journeys read the filter | |
| L8 | The days stand beside the hours of a visit over midnight. | `schedule.test.ts` | |
| L9 | On a phone the state goes under the name when there is no room beside it. | looked at | |
| `approvals-queue.ts` | A reader without `documents.sensitive.read` files no paper of a request that asked only for sensitive kinds, as on `feat/vs-projects`. | `approvals-queue.test.ts`, 3 cases | yes |

#### What I decided myself
- **A clash is the same clash while its facts are:** kind, person, the other visit, the kind of time away, the minutes. A visit moved so that the road is shorter by five minutes more is asked about again.
- **The customer's name in a clash** goes to the page only: it is taken out of the audit row, and a refusal's details reach no log.
- **M7 gives a notice for each visit**, not one for the crew, since each opens its own project.
- **L3 is raised when leave is approved.** The daily run and a changed sign-in tell nobody: they write leave that was approved before. A visit of another company than the leave's tells nobody there; its board shows the clash.
- **A drop on a person or a crew that can no longer go** chooses nobody in the form.
- **"People who go on visits changed" and "A site visit given to other people"** are two names in the activity log, for two events.
- **One change outside the slice:** `components/agents/shadow-review-sheet.tsx` held its translator to the type of the whole catalogue. With this branch's words the compiler no longer came to an end on it, so it now takes the type of its own part. No word or behaviour changed.

#### The merges
- `origin/feat/vs-projects` at `1fc6ae422`, one merge commit, `42eec4d37`, before anything was migrated. Its pictures were taken where both had changed them.
- That branch now stands at `15fe07969` (`main` up to #493). It was not taken a second time. A trial merge, undone afterwards, shows:
  - **Conflicts git reports:** `subsidy.spec.ts`, its picture `project-answer` in the three projects (both to be made again after the merge), and `documents-to-check.png`, which is deleted here and stays deleted.
  - **One break that no conflict shows:** `components/home/day.tsx` leads to the schedule with `{ tab: 'board', range: 'day', view: 'crew' }`, the old address, and the typecheck of `web` stops there. It becomes `scheduleHref({ entityId, tab: 'day', day })`, since Home counts every visit of the day.
  - With `subsidy.spec.ts` in this branch's form, that was the only type error in contracts, domain and web; the unit tests of Home, the schedule, the words and `screens` (916) and copy-lint pass.

#### The join of the three `seen` branches
- **`projects.slot.confirm`, `fix/fu-as-read-a`:** the same `SlotAsRead` and the same comparison. The conflict is in imports and comments. `seen` stays optional, since `projects.visit.book` confirms the row it has just made; that command says so with `ctx.heldToPage()`.
- **`projects.slot.move`, `.cancel` and `projects.crew.save`, `fix/fu-as-read-b`:** the same `PlannedSlotAsRead`, `CrewAsRead` and `assertPlanAsRead()`. Take this branch's body of `schedule-slots.ts` and `schedule-crews.ts`: it holds theirs and adds `seenClashes`, the crew's lock, `people_changed` and the archive's rule. `seenAway` must be gone everywhere.
- **`tests/held-to-page.ts` and `held-command.ts`:** take half b's, which is newer; `as-read-press.ts` is the same file.
- **`as-read-list.test.ts` of half b:** the screens of `move`, `cancel` and `crew.save` send `seen` now, so their rows move from WAITS to ASKS, and `projects.slot.propose` joins them.
- The other conflicts with half b (`subsidy.ts`, `request.ts`, `subsidy-gates.ts` and their suites) are `feat/vs-projects`' and not of this round.

#### The join with `fix/fu-told-whatsapp`
- **Its notice wins:** `projects.visit.time_not_told` with `peopleTold`, `app.notice_visit_call_people()`, the payload and the key. This branch's case in `notify.ts`, `app.visit_booked_by()` and `readVisitBookedBy()` go.
- **One thing must be kept from here:** its worker asks somebody to call only where the customer was told otherwise before (`readVisitUntold`). By M4's ruling it must also ask when the customer was never told of a first booking. The three cases at the end of `visit-cancelled.test.ts` hold that.
- **Kept from here:** `app.visit_booked_check()` and the line before the save. It calls `app.whatsapp_customer_chat()` and `app.whatsapp_milestone_template()`, whose arguments that branch keeps. `TO_BE_CALLED` there takes the place of `customerToBeCalled()` here.
- `app.notice_visit_cancel_people()` is dropped there, so this branch's use of it must be gone first. The migrations, the list of kinds in the check of `notifications` and the words of `visit_time_not_told` clash and are joined by hand.

#### The screens looked at
Twenty-five states, each at 1280, 400 and 320 px in light and dark, on made-up visits of a day in 2098. Every picture was looked at, nothing slides sideways, and no page wrote an error. *Check a paper* had no paper left after the journeys; its screen is not changed by this round, and its committed pictures were looked at instead. The look changed these words and cards:
- A narrow card leads with its hour, whether it is short or long.
- "Busy in another company" is said the same way on the day, in the week, on the phone and beside the form.
- A visit whose person left says "Somebody else has to go on this visit" and offers *Choose who goes*. A person who left is named whole under the box, and the form no longer says that they are told.
- A time of another day has its day above it on the phone, and the line above the board says the day of a visit that began the evening before.

#### Scores (light, dark, phone)
| Screen | Seat 10 | Mine | What keeps it from 10 |
|---|---|---|---|
| Day and week | 8, 8, 8 | 9, 9, 9 | with many engineers a long name is cut; in the week "Busy in another company" stands above the day's visits, not among them |
| One visit | 8, 8, 8 | 9, 9, 9 | a customer's long name takes three lines on a small phone |
| Book and move | 7, 7, 7 | 9, 9, 9 | the hour's box is the browser's own; the box *Who goes* cuts "no longer works here", which stands whole under it |
| Time away and its form | 9, 9, 9 | 9, 9, 9 | a day is typed, not picked |
| Crews and their form | 6, 6, 6 | 9, 9, 9 | the next visit is one long link |
| Papers and approvals | 8, 8, 8 | 8, 8, 8 | the search box cuts its own hint, and at 320 px the filter runs past the edge and slides by itself: `ListFilters`, not of this slice |
| Check a paper | 9, 9, 9 | 9, 9, 9 | no *Turn* of the picture |

These are the builder's own scores.

#### Two mistakes of mine on the way
- `14cff2775` went up with no subject and with two temporary files, which `a39a7d3bd` takes out.
- `0480_vs_visits_notices.sql` first added its two widened checks without `NOT VALID`. The unit test of the migrations' rules found it, and `37ea5dfe9` mends it. A database that ran the first form refuses the second, so it has to be made afresh.

#### The checks
fresh database needed: the full suite on GitHub, for the code at `37ea5dfe9` (after it only documents changed).

- **Unit tests, on the final code:** 9,806 passed in one run, 2 skipped, neither of this round.
- **Suites on an empty database, on the final code:** four files of `packages/db` (the sweep, phase 5's isolation, the grants, the lists) 637 passed; seven of `packages/domain` 307; three of `apps/web` 81.
- **Journeys, retries off, on a database of their own seeded once:** `visits`, `project-visits`, `schedule`, `document-collection` (the approvals with it), `subsidy`, `orchestrator`, `field-notices` and `shadow-pack`. Desktop light 47 passed and 2 skipped, dark the same, phone 49 passed; the two are the phone's own. Pictures were not compared.
- **On the code before `37ea5dfe9`, which changed one migration only:** typecheck, whole lint, format, copy-lint, `db:generate` (nothing to add), `db:docs`, `machines:docs`, the build and the page weights. The journeys ran on that build.
- **Page weights, no limit raised:** `/projects` 191.0 of 192, the schedule 195.8 of 213, booking 203.4 of 210, moving 199.9 of 206, a crew 193.7 of 198, the approvals 190.4 of 202.
- **The link check** names one path, in `fu-label-files.md`, which is not of this slice.
- **Not run:** the full security suite, Lighthouse and the comparison of pictures.

#### The measurements
`approvals-explain.ts` on 10,064 projects and 28,174 visits, `app_user` and `app_reader`, whole reads: the board of a day 21 ms; the board of a week 128 and 114 ms; the visits of a step before its booking 4 to 5 ms; whether the customer hears of a booking 1 ms; a visit that clashes 14 ms; the crews 10 to 11 ms; Waiting for a visit 23 ms; the queue of an Executive over four companies 41 to 48 ms. The new rows stand in `docs/04-architecture-appendix/lists.md`.

#### The pictures to make again
Named by reading what each shows; none was made on this machine, which wrote nothing under `__screenshots__`.
- **All three projects:** `schedule-book-clash`, `schedule-day-clash`, `schedule-visit-clash`, `schedule-week`, `visit-book-free-times`, `approvals`, `approvals-waiting`.
- **Desktop light and dark:** `schedule-drop-asks`.

### 25-12-2026, the lead: the last mends, and this slice goes onto the collecting branch by itself

1. **N1 to N6 as the check proposes,** N1 and N2 with their tests. N1: an invited or a stopped person "cannot sign in yet"; only somebody without a role or `offboarded` leaves a crew by itself.
2. **Papers and approvals to 9:** the search hint is not cut, and at 320 px the filter stays inside the page. *Who goes* does not cut its words on a computer.
3. **Take in `origin/join/two` by one merge commit.** It holds `main` (#494, #492), prices, projects, a person who leaves, the settings of work and people, part one of what a page showed, the clean-up of old customers and purchasing: all that merges before this slice. Its last migration is the one before yours: `node tools/integration/renumber-migrations.mjs` moves this slice's behind it. The check's list "The joins still to come" is the list to work by. Three things no conflict shows:
   - both checks of the notice kinds hold every kind of `join/two` **and** `visit_time_not_told`, `visit_person_away`; the same for any list a migration here writes whole;
   - `seenAway` goes, `seen` says it (`as-read-list.test.ts`: this slice's four lines move from WAITS to ASKS, and the list names every command);
   - whoever is on the staff is asked by `app.on_staff(left_on)`, never by `employees.active`.
   `fix/fu-as-read-b` comes into `join/two` within the hour: take it in there, not from its own branch. `fix/fu-told-whatsapp` stays outside: it follows this slice, and the lane beside you joins it here afterwards.
4. Then `pnpm test:security` whole on a fresh database, the unit tests, the build with `js-budget`, this slice's journeys, and `report: vs-visits ready`. No further review: the lead reads the difference and GitHub runs everything.

### 25-12-2026, seat 10 (lane 1125): the last mends and the join
In work. **Fresh database needed** on 54331, the second time: `join/two` brought the company's settings with migrations 0495 to 0498, so this slice's are now 0499 and 0500 (`46c0ec6ac`, then `b74a84a49` of `join/two`, three test files). To run on it: the files of the domain that the lead's note of 14:12 names and those that merge touches.

### 25-12-2026, 13:20, the lead: the suites run on GitHub

Every suite, each on an empty database of its own, the build, the page weights and the journeys run now on GitHub for `9b4c03fcf`. This lane goes on with what needs no database here; the lead writes what failed into this file. The seat session makes its own database fresh only for what is changed after that commit.

### 25-12-2026, 13:40, the lead: what GitHub found so far (run 51750117291)

- **Unit tests:**
  - ` FAIL  src/menu.test.ts > where every screen belongs (menu.ts) > names each entry, area, group and line once`
  - `##[error]AssertionError: expected [ 'companies', 'pricesAndTax', …(22) ] to deeply equal [ 'companies', 'pricesAndTax', …(22) ]`
  - `AssertionError: expected [ 'companies', 'pricesAndTax', …(22) ] to deeply equal [ 'companies', 'pricesAndTax', …(22) ]`
- **Lint, format and copy:**
  - `##[error]  108:5  error  Unsafe return of a value of type `Promise<any>`  @typescript-eslint/no-unsafe-return`
  - `##[error]  120:5  error  Unsafe return of a value of type `Promise<any>`  @typescript-eslint/no-unsafe-return`
  - `##[error]  264:5  error  Unsafe return of a value of type `Promise<any>`  @typescript-eslint/no-unsafe-return`
  - `##[error]  312:5  error  Unsafe return of a value of type `Promise<any>`  @typescript-eslint/no-unsafe-return`
  - `##[error]  69:5  error  Unsafe return of a value of type `Promise<any>`  @typescript-eslint/no-unsafe-return`
  - `##[error]  73:5  error  Unsafe return of a value of type `Promise<any>`  @typescript-eslint/no-unsafe-return`
  - `##[error]  74:5  error  Unsafe return of a value of type `Promise<any>`  @typescript-eslint/no-unsafe-return`
  - `##[error]  89:5  error  Unsafe return of a value of type `Promise<any>`  @typescript-eslint/no-unsafe-return`
  - `##[error]  93:5  error  Unsafe return of a value of type `Promise<any>`  @typescript-eslint/no-unsafe-return`
  - `✖ 9 problems (9 errors, 0 warnings)`
- **Production build:**
  - `- /procurement/orders/[id]/edit loads 188.1 kB of JavaScript (gzip), over its budget of 188 kB`
  - in packages/domain/tests/commands/field-jobs.test.ts packages/domain/tests/commands/leave-withdrawal.test.ts packages/domain/tests/commands/orchestrator.test.ts packages/domain/tests/commands/project-end-visits.test.ts packages/domain/tests/commands/promotion-path.test.ts packages/domain/tests/commands/schedule.test.ts packages/domain/tests/commands/subsidy.test.ts packages/domain/tests/commands/visit-cancelled.test.ts packages/domain/tests/commands/visits.test.ts 

The page of an order (188.1 kB) is `join/two`’s own and is mended by seat 17; not yours. The suites and the journeys follow.

### 25-12-2026, 14:12, the lead: the whole of GitHub's run on visits

Every journey of this slice passed in all three projects (what failed is `join/two`'s number box, which Stock brings, and pictures: the lead makes them). db and web: all passed. **Domain, 4,713 passed, and these are yours:**
- `project-end-visits.test.ts`, "moved, the project cancelled …: the end first, and the visit is refused", three cases: the refusal is `changed_since_read` now where the test expects `schedule_slot_transition_not_allowed`. Which of the two is true for the person? If the visit ended with its project, "this visit was cancelled with its project" says more than "this changed"; keep the one that says it, and bring the test along.
- `projects.test.ts`, "names the people of a company to whoever runs its projects or books its visits", on both pools: each person has one field more than expected.
- `reader-parity.test.ts`, "covers every query the domain exports": one new read is on no list.
- `document-collection.test.ts` is `join/two`'s and mended there.

With these six and the nine lines of lint above, this slice is ready: take in `origin/join/two` once more at the end (the company settings and the domain suite in two halves came since).

### 25-12-2026, 14:20, the lead: the suites run on GitHub again

For `c61d44df4`, every suite on an empty database of its own, with the build, the weights and the journeys. Report `ready` with what does not depend on them; the lead reads the run and merges.

## Review

### Review, seat 10 (24-12-2026)
**Verdict: not yet.** No critical finding and no leak between companies. The messages to the customer are true in every order I tried. Three high findings stand before the merge: a crew a member has left is stuck (H1), and two people at once still end in an untrue booking and an untrue message (H2, H3, for the `seen` round). The merge must also carry a mend of `main` that this slice's new form loses (M1).

How: the slice's own difference, `8fdf9e859` to the branch. "Ran" is the real commands, reads, event workers and messaging worker on this slot's database with invented people (WhatsApp stood in for), or a production build on 3032 in Chromium, signed in as a Project Manager and as an Executive. "Read" is the code only.

#### Findings
Paths: `C` is `apps/web/src/components/schedule`, `D` is `packages/domain/src`.

| | What, and where | How to see it, and who suffers | Smallest mend | |
|---|---|---|---|---|
| **High** | | | | |
| H1 | **A crew cannot be changed or archived once a member has left the company.** `C/crew-form.tsx` (`submit()` and `ArchiveCrew`), refused at `D/commands/projects/schedule-crews.ts:94`. The old panel had the same fault; the new page keeps it. | Take the company's role from one of three. *Save the crew* and *Archive the crew* both answer "Everyone in a crew must work for its company", and the person has no box to untick. The crew stays bookable with somebody who is gone, and only a new crew helps. | Send only members who are in `people`; let an archive skip the check of the members. If the lead left, ask for a new one. | Ran, command and screen |
| H2 | **A reason typed for one clash covers a double booking nobody saw.** `C/visit-form.tsx:192-198` skips the check while a clash shows; `overrideFor()` (`D/commands/projects/schedule-shared.ts:559`) looks only for unseen time away. | The first person is shown "15 minutes short". A second books the same engineer at that hour. The first saves with the old reason: both visits are confirmed and both customers told. The board shows the clash afterwards. | Refuse a conflict that was not among those shown, visits as well as time away. For the `seen` round. | Ran |
| H3 | **Two people booking the same waiting step make two visits.** `D/commands/projects/visit-book.ts`; the page's "already booked" is as old as the page. | Both saved at once: the customer had "Bob, Friday 12:00 pm" and "Ann, Friday 10:00 am", and two engineers go. | Send the visits of the step the page showed, and refuse under the project's lock when there is another. For the `seen` round. | Ran |
| **Medium** | | | | |
| M1 | **The move page does not show who goes when that person is no Field Engineer, or the crew is archived.** `C/who-options.tsx:17-26`, `C/visit-form.tsx`. `main` mended this in the old form (`fix/fu-small-ones`, commit `934f73181`). | *Who goes* reads "Choose who goes", yet *Move the visit* saves it for the old person without a word. For an archived crew it is refused. | Offer the visit's own person or crew as an option, with `main`'s `visit-form.test.tsx` carried over. | Ran, screen |
| M2 | **"No other visit that day" about an engineer who is busy in another company.** `C/day-of-who.tsx:103`; the board's column says "No visit". | An engineer with a visit in the next company from 10:00 to 13:00. The words stay even beside "already has a visit at this time". A scheduler of two companies trusts them. The visit's own page has it right. | Give the board the times `app.schedule_busy()` knows, or say "No other visit for this company". | Ran, screen |
| M3 | **A suspended engineer is offered and booked.** `engineersQuery()`, `D/queries/projects/schedule-board.ts:127`; `listProjectPeople()`. Older than the slice. | The customer is told that they come; no notice reaches anybody, and they cannot sign in. | Leave out people who are not active, and refuse them in the command. | Ran |
| M4 | **A booking or a move the customer cannot be told of asks nobody to call.** `D/commands/notifications/notify.ts:411-462`. | A customer with no WhatsApp: the cancellation raises `visit_cancel_not_told`, the booking and the move raise nothing. The pages say only "if they may be messaged". The customer waits at the old hour. | Say on the page whether they can be told, as the cancel question does, or raise the same notice. | Ran |
| M5 | **The engineer a visit is taken from is not told.** `app.notice_visit_people` answers the people of now. Older than the slice, but its move page says who is told. | Given from one to another, the visit goes from the first one's phone without a word. | A notice to those who were on it, or a sentence on the move page. | Ran |
| M6 | **An archived crew's visits do not "stay as they are".** `D/commands/projects/schedule-shared.ts:270`; `archiveAsk.detail`; the phone's list. | Such a visit can be neither moved nor confirmed for its crew, and the phone's day reads "Site survey, " with nobody named. | Name the count of visits in the question and ask to move them first; take the name from the board. | Ran, screen |
| M7 | **Somebody added to a crew with a visit already confirmed** has it on the phone without its project, and no notice. `saveCrew` does not call `app.slot_assign_people`. Older than the slice. | The engineer sees an hour and no customer or address. | Assign on save, for the visits still to come. | Ran |
| **Low** | | | | |
| L1 | **Kept, begun and not over:** the band says "Confirm it, and the customer and whoever goes are told", and there is no such button. `C/visit-parts.tsx:130`, `apps/web/src/screens/schedule.ts:209-212`. | A kept visit half an hour old offers *Move the visit* and *Cancel the visit* only. | Use the passed words once it has begun. | Ran, screen |
| L2 | **Free times on a public holiday and on Sunday,** and nothing on the board says so. The finder is older; HR keeps the holidays. | 09:30 on a holiday is offered, and booked without a clash. | Name the holiday on the day and beside the time. An owner's decision. | Ran |
| L3 | **Leave approved over a booked visit tells no scheduler.** Its only worker is `leave-event.ts`. | The clash shows on that day's and week's board and on the visit, for whoever opens them. | A notice to the project's owner. | Ran the worker; the missing notice read |
| L4 | **Half-hour visits side by side on the board show "Ra…", with no hour.** `C/visit-card.tsx`. | 1280 px, two visits at 13:30. The full name is in the link for a screen reader. | A tooltip, or the hour in place of the name. | Ran, screen |
| L5 | **At 1280 px five of eight engineers fit,** in the order of names, so the clash in the band can stand out of sight. | *Look at the visit* does open it. | Those with visits first. | Ran, screen |
| L6 | **"… already has a visit for RVW/PRJ/0029 at this time. It is not confirmed yet."** `clashKept`. | "It" reads as the other visit, and a project number stands where the drawing has a place. | "This visit is not confirmed yet"; the customer's name where the reader may see it. | Ran, screen |
| L7 | **The filter reads "Papers, approvals and c",** and runs off a phone's edge. `apps/web/src/components/approvals/queue-filters.tsx`. | Also in the committed pictures. | "Everything", or a wider box. | Ran, screen |
| L8 | **A visit over midnight** is in the week on its first day only, and next day's board reads "23:00 to 02:00" with no word of yesterday. | A visit from 23:00 to 02:00. | The day beside the hour. | Ran, screen |
| L9 | **With only the text doubled,** the phone's list breaks names ("Ramki shore"). | 400 px. The browser's own zoom is sound. | Let the state go under the name. | Ran, screen |

#### The note's cases
| Case | Board and week | The visit's page | The phone | The customer | One truth |
|---|---|---|---|---|---|
| A clash | both marked | named, a free time offered | both visits | each told their own | yes |
| Moved twice before the messages went | the last | the last | the last | the last only | yes |
| Moved while a message waited, and back | follows | follows | follows | the old one refused at sending; the way back told | yes |
| Given to another engineer | follows | follows | off one, on the other | told of the new one | yes, but M5 |
| Cancelled, customer told | gone | cancelled | gone | names the time last told | yes |
| Cancelled, not told | gone | cancelled | gone | nothing; a notice to call | yes |
| Booked or moved, cannot be told | follows | follows | follows | nothing, and no notice | **no, M4** |
| Moved by two at once, both orders | the last | the last | the last | the last | yes; the first is not told (`seen`) |
| Cancelled and moved at once, both orders | cancelled | cancelled | gone | the time last told | yes; the move is refused |
| The same step booked by two | two visits | two pages | one each | **two messages** | **no, H3** |
| A booking nobody saw | a clash | a clash | both | both told | **no, H2** |
| A crew of three; one out, one in | follows | follows | off the one; on the other without its project | told once | **no, M7** |
| A member left the company | the crew stands | still names them | not judged: they cannot sign in | not told | **no, H1** |
| Leave under way, or approved over a visit | time away and a clash | a clash, a free time | the visit stays | nothing | yes, but L3 |
| Midnight; 00:00 IST | both days; its own day | right | right | right day and hour | yes, but L8 |
| A public holiday | nothing | nothing | nothing | booked | L2 |
| An engineer of two companies | "No visit" | "Busy with another visit" (read) | not run | not run | **no, M2** |

**Several companies.** Each schedule action reads one company. The three reads over all chosen companies (`scheduleCounts`, `readApprovalsQueue`, `readPaperToCheck`) are in `several-company-reads.ts`; "All companies" gives what every company's role holds, at the narrowest. A Project Manager here who is a Field Engineer next door sees less, never more, and no word says so. Read, and its suites ran.

#### Scores (light, dark, phone)
| Screen | Builder | Mine | What keeps it down |
|---|---|---|---|
| Day and week | 9, 9, 9 | 8, 8, 8 | L4, L5, M2, M6 |
| One visit | 9, 9, 9 | 8, 8, 8 | L1, L6 |
| Book and move | 9, 9, 9 | 7, 7, 7 | M1, M2, M4 |
| Time away and its form | 9, 9, 9 | 9, 9, 9 | |
| Crews and their form | 9, 9, 9 | 6, 6, 6 | H1, M6 |
| Papers and approvals | 8, 8, 8 | 8, 8, 8 | L7 |
| Check a paper | 9, 9, 9 | 9, 9, 9 | |

By the checklist, points 8 and 10 are not met yet; the rest hold but for L4 and L7 (cut words). Beside the drawing the differences are the ones the builder named, and L6.

#### Checked and sound
- 14 screens at 1280, 400 and 320 px, light and dark at 1280 and 400, text doubled at both, and 640 px (a computer at 200 %): nothing slides sideways, no page error. My first rows had ids of the wrong kind and failed the board, which showed its failed state and *Try again*.
- Keyboard: every visit and *Book* is reached in the board's order with a visible ring; the question opens on *Go back*, Escape closes it, and focus returns to its button.
- No signal: the form and the question say nothing was saved, and keep what was typed.
- Suites, on this database: `schedule`, `approvals-queue`, `several-company-reads` and `phase4-sweep` 147 passed; `visit-cancelled` and `leave-events` 59 passed. No test was skipped or weakened; the removed queues' cases moved to the new read.
- Reads through `executeQuery()` by name, writes through `executeCommand()`, `screenAccess()` on the menu pages, no migration of its own, a limit in `js-budget.json` for each new page, documents and help in step with the code.

#### Not checked
- **No journey was run:** I read `schedule.spec.ts` and the changes to the others, and used their set-up to sign in. No Linux picture was compared, no axe run of my own, no Lighthouse and no `js-budget` measurement.
- The `EXPLAIN` figures, the map, dragging by the mouse, a real phone and the field app's own screens. The Field Engineer's queue is covered by its suite only.
- The two faults with `fix/fu-told-whatsapp`, and `seen` itself, as told.

#### What the merge must watch
- **`main`'s mends of the old schedule files:** `schedule-screen.tsx` was changed there and is deleted here, and `visit-form.tsx` conflicts. The mend is M1 (and M6's name): taking "ours" loses it.
- `actions/result.ts` and `use-command.ts` conflict with #491 (`seen`): the new forms must send it. `en.json`, `project-visits.spec.ts`, `docs/data` and the pictures `subsidy-tab` and `discom-packs-card` conflict too.
- Migrations 0474 to 0476 clash with `main`'s; `feat/vs-projects` already holds them as 0477 to 0479. Take that branch first. Against it the conflicts are pictures, `en.json`, `project-visits.spec.ts`, `schedule-screen.tsx` and `visit-form.tsx`.
- `feat/vs-projects` changed who files an identity paper: `approvals-queue.ts` must follow the same rule, which no conflict will show. `/projects` stands at 192.0 of 192 kB.
- `js-budget.json` changes, so the pull request waits for `checks-ok`.

### Check of the fixes, seat 10 (25-12-2026)
**Judged: the code at `8b38c3f5a`. Verdict: ready. No critical or high finding is open, old or new.** Every finding of the review is mended as the lead ruled. One new medium finding (N1, untrue words) is a small mend that belongs in the merge round. The branch cannot go onto `main` as it stands: the joins below come first, and one of them loses a notice of `main` without a conflict anybody would notice.

How: real commands, reads, event workers and messaging worker on this slot's new database, two connections, invented people, WhatsApp stood in for; and a production build on 3031, signed in as a Project Manager and an Executive at once.

#### The findings, again
| | State | What I ran |
|---|---|---|
| H1 | mended | A member and then the lead without a role: saved without them, archived; on the page "… no longer works here, and is taken off when you save", and the save goes through |
| H2 | mended | Shown a gap on the road, a colleague books that hour at the same moment: a booking and a move, both orders. The reason is refused (`schedule_conflict_unseen`), the new clash is named with its customer, and the next press saves |
| H3 | mended | One step booked by both, six times in turns: one visit, one message, one notice. On two screens: "This changed while it was open on your screen", who changed it, None beside the new visit; what was typed stays, and a second press books a second visit |
| M1 | mended | The person who left and the archived crew stand in *Who goes*, marked, and have to be changed |
| M2 | mended | Hours alone on the day, the phone and beside the form, on `app_user` and `app_reader`; no customer, place or company |
| M3 | mended as ruled | Not offered, refused, and a visit they have asks for somebody else. The ruling leaves N1 |
| M4 | mended as ruled | No chat: said before the save, and whoever booked is asked to call, for a first booking too. N3 is left, and goes with the join |
| M5 | mended | Given to another: the first is told once, the second once |
| M6 | mended | Archive beside a booking, six times in turns: one of the two is refused, and no visit is left on an archived crew. The question counts the visits and leads to them |
| M7 | mended | Joined and taken off beside a booking, a move or a cancellation, 40 times: the joiner told of every visit that stands, once, and put on its project |
| L1 to L8 | mended | Seen on the screens; L3 through a real approval, once to the project's owner |
| L9 | as reported | Looked at by the builder; I did not double the text again |

**Two at once, both orders:** move and move, move and cancel, move and confirm: one is saved, the other is told what changed and by whom, and the customer's last message is what stands. A booking against a move of the step's visit: the later booking is told, or both stand when the booking came first. **The same press twice, or pressed again after a lost answer:** one visit, one message, one notice. A page still open under a new press is told that you changed it yourself.

#### New findings
| | What, and where | How seen, and who suffers | Smallest mend |
|---|---|---|---|
| **N1, medium** | **An engineer who was invited and has not signed in yet "no longer works here".** `app.people_not_going()` (`0481`, part 1) answers one thing for four states; the words are `whoLeft`, `cannotGo`, `crews.gone`, `leadGone` and `schedule_slot_person_outside`. | Ran, on the screen: three invited engineers. Their visits say "Somebody else has to go", they cannot be put on a crew, and the next save of a crew they are in takes them off. A new engineer's first week, or a sign-in stopped for a day, reads as a person who left. | Refusing them is the ruling and stays. Say "cannot sign in yet" for `invited` and `suspended`, and take only those without a role or `offboarded` off a crew by itself. |
| **N2, low** | **No test fails without the crew's lock.** `lockCrews()`, `schedule-shared.ts`. | Ran: with it taken out `schedule.test.ts` passes, 105 of 105; my 40 saves beside a booking then gave 20 refusals and left 14 joiners untold. | One test: a crew joined while a booking for it is held open. |
| **N3, low** | **Moved and moved back, the call is asked for once.** The key `visit_time_not_told:<visit>:<start>` in `notify.ts`. | Ran: booked at 15:00, moved to 16:00, back to 15:00 by the same person, a customer without a chat: no notice for the way back. The form does say to call. | The key of `fix/fu-told-whatsapp`, which counts the times told before. Take theirs at the join. |
| **N4, low** | **Told twice of one visit.** The keys of `visit_assigned` hold the event, and two events tell of it. | Ran: booked for a crew, somebody joins before the queue has run: two notices of the same visit. Given away and back before the queue ran: the one in between is told it is cancelled and never knew of it. A matter of seconds. | Leave out, for `joined`, whoever the booking's own event has told. |
| **N5, low** | **A cancel question names the old engineer** after a colleague gave the visit to somebody else. `CancelQuestion`, `visit-acts.tsx`. | Ran: it says what changed, but "Engineer" has no name and the first line still says the old one is told. It asks to open the page again, and nothing is saved. | Leave that line out once something changed. |
| **N6, low** | "2 visits clash with another booking" also counts visits whose person left. `clash-band.tsx`. | Ran. | "2 visits need a look". |

#### The database
- **The five definers** on both pools: refused for a Project Manager of another company, an engineer, a tele-caller, a person with no permission, and one who manages here and is an engineer next door under "All companies". Each answers only for whom it is made: `people_not_going` and `visit_booked_check` for who books, the other three for the workers. They answer ids, one word or an hour: no name, address or number. `notice_visit_change_people` and `visits_of_leave` are not granted to `app_reader`, and no read calls them.
- **`app.visit_offer_busy()`** is `main`'s latest text (`0330`) and one line more.
- **Locks:** project, visit, crew, people, always in that order; no deadlock in 64 races.
- **`several-company-reads.ts`:** the two new reads take one company, so they need no line; the lines that changed there came with the merge of `main`, and their reasons are true.

#### Tests with the mend taken out
Each file was put back. Failed as they should: H2 (8 cases), H3 (2), a move or cancel not held to the page (3), M1 (4), M2 (2), M3 (3), M4 (3), M5 (2), M6 (3), M7 (1), L3 (1), the sensitive papers (1). Did not fail: the crew's lock (N2). H1's own test I read only.

#### The joins still to come
None of the three branches is in yet; `main` is, up to #491, and its `seen` helper is unchanged but for what `feat/vs-projects` added.
- **`main` has moved, and this one is silent once the numbers are changed:** its `0477_fu_erase_own.sql` added the kind `erasure_ready`. `0480_vs_visits_notices.sql` writes both checks without it, `NOT VALID`, so the migration passes and every such notice is refused from then on. Both lists have to hold `erasure_ready`, `visit_time_not_told` and `visit_person_away`.
- `main`'s 0477 and 0478 also clash with `feat/vs-projects`' 0477 to 0479, and `fix/fu-told-whatsapp` holds 0479 to 0482.
- **`fix/fu-told-whatsapp`:** the builder's list is right. Its `not-reached.ts` also asks for a call when a waiting message is refused later, which this branch does not do (ran: consent taken back while a booking waited, nobody asked). Keep M4's rule for a first booking with it.
- **`fix/fu-as-read-a` and `-b`:** the same shapes (read); `schedule-slots.ts`, `schedule-crews.ts` and `schedule.test.ts` conflict, and this branch's bodies hold theirs. `seenAway` must be gone.
- **Page limits:** none is raised. Beside today's `main` four look higher (`/hr/leave`, `/hr/attendance`, its team page, `/expenses`), because `main` has lowered them since: take `main`'s.

#### Scores (light, dark, phone)
| Screen | First | Builder | Now | What keeps it from 10 |
|---|---|---|---|---|
| Day and week | 8, 8, 8 | 9, 9, 9 | 9, 9, 9 | N6; at 1280 px five columns fit, and an engineer busy only elsewhere stands last |
| One visit | 8, 8, 8 | 9, 9, 9 | 9, 9, 9 | N1's words, N5 |
| Book and move | 7, 7, 7 | 9, 9, 9 | 9, 9, 9 | the box *Who goes* cuts its words on a computer |
| Time away and its form | 9, 9, 9 | 9, 9, 9 | 9, 9, 9 | a day is typed |
| Crews and their form | 6, 6, 6 | 9, 9, 9 | 8, 8, 8 | N1: it takes off somebody who has not started yet |
| Papers and approvals | 8, 8, 8 | 8, 8, 8 | 8, 8, 8 | the search hint is cut; at 320 px the filter runs past the edge |
| Check a paper | 9, 9, 9 | 9, 9, 9 | 9, 9, 9 | no *Turn* |

#### Checked and sound
19 addresses at 1280 and 400 px in light and dark and at 320 px: nothing slides sideways, no page error. No signal keeps what was typed. After a refusal the focus is on what changed. `schedule`, `visit-cancelled` and `approvals-queue` ran on this database.

#### Not checked
No journey was run and no committed picture compared; no axe, Lighthouse or page weight of my own; not the `EXPLAIN` figures, the whole security suite, the map, dragging by the mouse, a real phone, or the assistant's offer to a customer (its definer read, its suite not run). Text doubled was not looked at again. The joins were tried in memory only.
