# Projects, the visit schedule, papers and approvals (vs-projects)

| | |
|---|---|
| Branch | `feat/vs-projects` on GitHub, from `main`; part two on `feat/vs-visits` (lead to confirm) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A, both parts (lead to confirm) ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 11, Opus 5.6 at high, 23-12-2026 |
| State | brief drafted |
| Next step | the lead reads the brief, settles what is marked, and opens part two's run file; the build waits for `vs-shell` and the `fu-*` slices named below |

## Brief
Drafted 23-12-2026 from the drawing, the audit and the code as the fix slices leave it. A choice the drafter made is marked **(lead to confirm)**; a function that is new in the drawing is marked **NEW**.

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

## Part one: Projects and the project page
**Brief for `feat/vs-projects`.** Tier A.

### The rule: what a project waits for
1. **A pure function in the domain**, `packages/domain/src/projects/waiting.ts`, and one read that feeds it for a page of projects or for all of a company's. Its answer: the kind, whose turn it is (ours or another's), since when, whether it is late, and the one button that answers it. **NEW.** The order of the kinds, first match wins **(lead to confirm)**:

   | Whose turn | Kind | Says (the final words are the builder's) | Button |
   |---|---|---|---|
   | Ours | an approval was sent back | the reason given | Put it right |
   | Ours | a check was sent back | what to put right | Open |
   | Ours | a check waits for its sign-off | who filled it in, when | Check |
   | Ours | a paper came in and waits to be filed | how many | Check |
   | Ours | papers of this step are missing and nobody asked today | which | Ask on WhatsApp |
   | Ours | an approval can be sent | which one | Send for approval |
   | Ours | a time is kept and not confirmed | the day and time | Confirm |
   | Ours | the step needs a visit and none is booked | which visit | Book a visit |
   | Ours | the step can be closed, or the project finished | the step | Open |
   | Others | the electricity company or the portal has our papers | since which day | none in the list; *Record the answer* on the project's page, for whoever did not send them |
   | Others | the customer was asked for papers | the day | none |
   | Others | a visit is booked | who and when | none |
   | Others | the goods | "The goods have not left yet" | none |
   | Others | the subsidy is on its way to the customer | since which day | none |

   A project on hold says its reason and waits for nobody. The dispatch step waits for the goods, never for a visit. The person who sent an approval or filled in a check reads "waits for someone else to check it" and gets no button, as the commands already refuse them. A person who may not do the action gets the words without the button.

### Projects (`/projects`)
2. **Five views** (the header's `tabs`, with counts, from vs-shell): *Needs attention*, the way in; *Going on*; *By step*; *Finished*; *Maintenance contracts*. Each has its address (`?view=`). The person sees the day's work first, not every project by the day it last changed (L2, L7). A Field Engineer and a Lead Converter see their own projects in the first two and in Finished, without By step and Maintenance contracts, whose read is the company's.
3. **Needs attention and Going on** (the list of the kit with its phone form). Columns: the customer and village, with the number, the kind of work and the company under them (L6, P4); the step as "Step 2 of 5: Dispatch" for both kinds of project (L3); what it waits for, badge and line; the next visit; how long it has waited, with "Late" where a limit exists; one button. Needs attention holds what is our turn or late, latest first; Going on holds every active project, with those on hold in a section below with their reason and *Resume*. On a phone a project is one card with its button under it, 20 at a time with *Load more* (L5).
4. **Search and filters** (vs-shell's `list-filters.tsx`, which applies at once and keeps its choices in the address, L4): search by customer, number and **village** (**NEW**: the customer and the number come from `fu-shell-search`; this slice adds the village to `app.project_search_ids()`), kind of work, person, step. An empty result says so with *Clear the filters* (L8).
5. **By step** (**NEW**, the board the blueprint names, L9): two columns of lanes, rooftops under PM Surya Ghar by their ten stages, pumps and other projects by their steps, each lane with its count and how many are late. A lane opens the list filtered by it (S3). A company whose steps an Executive renamed or changed gets its lanes from the steps the projects hold, by position. Nothing is dragged here: a project moves only by its own actions **(lead to confirm)**.
6. **Finished** (completed and cancelled, newest first, the reason of a cancelled one) and **Maintenance contracts** (the register of `/projects/cmc`, opened on what is due or ended, *Renew* asking for the years as today). `/projects/cmc` sends to the view. An Executive's *Change the steps* and *Change the papers asked for* sit under More and open the settings pages.

### The project page (`/projects/<company>/<project>`)
7. **Header** (vs-shell): the way back "Projects", returning to the view the person came from (A4); the title is the customer and village, the number, the kind, the order and the company under it (P4); the browser's tab says the same (P7). The one main action is the band's. *More* holds *Change people*, *Open the order*, *Put on hold*, *Complete the project* and *Cancel the project*, the last behind the kit's question with its reason and a danger button (A2, A3). A Lead Converter's action is *Message the customer*, a Field Engineer's *Directions*, Accounts' *Open the order*. What a role's command refuses is not offered.
8. **The band** (kit: what a record waits for): the sentence and button of point 1. Every action of today that the drawing leaves out has its place here or under More, by who may do it: *Mark done* when a step without a check is ready, *Start the subsidy steps*, the stage moves with no approval (load raised, agreement signed, goods delivered, installed, checked, subsidy received), *Complete the project*. None disappears; a list in the report says where each went.
9. **The steps as one line** (not in the kit, built here): a pump's steps or the rooftop's ten stages (T3), done, now and to come, each with its number and its words, none by colour alone. A day stands under a step only where the product holds it: a step's `done_at`, an approval's day, the survey's, the subsidy's. The days on which a rooftop's other stages ended are not kept, and are left out rather than reckoned **(lead to confirm;** keeping them is one history table and a line in each stage command, about a quarter of a day). On a phone: a bar in segments, "Step 4 of 10: Feasibility" and "Next: Agreement", with the whole list behind one press.
10. **Beside the tabs on a desktop, under the band on a phone:** the next visit (from `fu-projects-truth`), the customer with *Call* by the rule of `visitContact()`, and *Directions* when the site's place is saved; the people. *Directions* is a plain link to a map in a new tab that carries the site's coordinates and nothing else **(lead to confirm**: an outside map then sees that place; the field app already opens one).
11. **Tabs** (kit, with counts, one row that slides on a phone, P5): *Steps*, *Survey*, *Papers*, *Checks*, *Costs*, *Handover*. A rooftop opens on Steps like any other, and the tab Subsidy is gone: its content is the Steps tab (P6). An old `?tab=subsidy` or `?tab=documents` still opens the right tab.
12. **Steps.** What the step needs, as a ticked list (papers, visit, check, approval), each line open or done, once and not twice (T3); for a rooftop the portal's and the bill's facts (label-and-value list, T12) with *Change*; what the next steps will need; what has happened, newest first. The history of steps and approvals is what the product already keeps.
13. **Record the electricity company's answer** (its own page, one form, radio buttons *Approved* and *Sent back*). **NEW.** Today the approval, and then its day and the allowed load, are two saves in two places (T6). The approve command takes the day and, for the feasibility answer, the allowed load, and writes them in the same change through the application's own command, each with its audit row; *Sent back* asks for the reason. Nothing of the machine changes: never the person who sent it, never with papers missing, never without the allowed load where it asks for it. The letter is one of the papers asked for: the page says when it is missing and links to it.
14. **Send for approval** (its own page, three numbered parts: the papers are complete; the pack, prepared here, T5; the day the papers were handed in). **NEW:** *Handed in on*, a day not in the future, kept on the approval beside the moment it was recorded, empty for the ones already sent, shown as "Handed in on" in the band and in Waiting for others. Sending again after an answer asks for it again.
15. **Portal details** and **People on the project** (their own pages). People: engineers first, with role, search, and on how many projects each works now (P8); a person on leave on the day of the next visit is marked where the reader may read the schedule. It loads no list of the company's staff on the project page.
16. **Papers** (T1): *Needed now*, with who gives it and *Ask on WhatsApp* (once a day, as the command holds) or *File a paper*; *Filed*, with the day, *Open* and who filed it; *Needed later*. Papers of the customer that belong to no single project count here as they count for the step, and say so. A person without the permission for identity and bank papers sees that one is filed, and not its number or its picture. A line says that papers of this project wait to be checked, with *Check* (T2). *Take off this project* (Unfile) is in a paper's More.
17. **Survey and Checks:** photos beside the answers they belong to, with where and when each was taken, and larger on a press (T7). Checks: the step's answers, a number beside its limits, who filled it in; *Send back* with its reason and *Sign off*. "Checklist version 1" goes (T10). A check that is being filled in keeps today's form in the new parts. **NEW: signing off closes the step** in the same change, when it is the open step, its papers are filed and the person may do both; the button then says *Sign off and close the step*, with one question before it. Otherwise it signs off alone and says what the step still needs.
18. **Costs** (an Executive and Accounts only, as today): three figures with their comparison (the cost so far beside the budget, the revenue, the profit; a loss reads as a loss, T8), the cost by kind as bars, every charge with its total, *Add a charge*, *Reverse* with its question. The figures are the order's with all its projects, as the job sheet has them, and the page says so when the order has more than one.
19. **Handover:** what the kit still needs (`PaperGaps`), *Prepare the kit* or *Open the kit* once on the page (T9), when it was sent, the warranties as the plain table with its phone form, the customer's signature, the maintenance contract.
20. **Loading, empty and failed** for the list, the record and the forms, from the kit (X5): each address has its own loading shape, so nothing jumps. A project that is not there answers with the way back to Projects.

### Not in the kit
The line of steps, the ticked list of what a step needs, the photo with its caption and larger view, and the history list. Part one builds them in `components/projects/`, from tokens and the kit's parts **(lead to confirm)**: no other area draws them. If `vs-stock` or `vs-sales` needs the line of steps too, the lead gives it to one slice.

### What the drawing shows and the product cannot do
| Drawn | Why not | Instead |
|---|---|---|
| "3 kW rooftop", "5 HP pump" | no read holds a project's size | the kind of work, in `projects.segments.*` |
| A Checks tab on a rooftop, filled in after the installation | checklists belong to the steps of a pump's or other project; a rooftop has stages and no steps | no Checks tab on a rooftop; its stage *Quality check* is signed on Steps, by the permission it needs now |
| *Put on hold* on a rooftop | its flow has no hold | not offered; *Cancel the project* is |
| A name for each survey photo (**NEW** in the drawing) | needs a column, the sync contract and the field app, which `vs-field` owns | the place, the time and "Photo 2 of 6"; a small slice of its own if the owner wants the names |
| Why the handover kit did not go out | a message never recorded has no reason stored | "Not sent yet", and *Open the kit* to share it another way |
| "Goods leave at 12:00", panels due in | a dispatch has no planned hour, stock has no such link | the dispatch's own state with a link, for whoever may read it |
| Days waiting against a limit on a rooftop | PROJ-6 is open | the days, without "Late" |

### Reads that are missing, with their cost
Measured on 23-12-2026 with `EXPLAIN (ANALYZE)` under the policies, on a database of this slice alone: four companies with 10,000 projects, 7,964 of them active (far above what the companies have), third run. Visits, checks and papers had no rows there, so a line that leans on them is marked an estimate. The builder measures each again with rows in all of them, in the spikes `projects-explain.ts` and `subsidy-explain.ts`.

| Read | For | Cost | Note |
|---|---|---|---|
| The facts of point 1 for every active project (its step or stage, approval, next visit, latest check) | the list, its counts, By step | 58 ms for four companies, 37 ms for the largest one | one statement; the counts and By step come from the same read, never a second one |
| The papers missing at the current step, for many projects | the same | today's `app.project_missing_documents()` answers one project in 0.08 ms, so 39 ms for 500 and about 0.6 s for all: too slow | a definer that takes a list of projects and answers in one statement, with the same checks inside; aim under 50 ms (estimate) |
| The papers waiting to be filed and asked for, by project | the same | under 1 ms each by `document_intakes_waiting_idx` (estimate) | grouped, joined in the same read |
| Projects by state | the tabs' counts | 3.3 ms | |
| Finished, a page | Finished | 1.0 ms | no new index |
| A project's filed papers (kind, day, who, whether it may be opened) | Papers | under 1 ms by `documents_project_idx` and `documents_account_filed_idx` (estimate) | row security hides what the person may not read; that one is filed is said by the step's ticks, as today |
| Active projects by person | People on the project | 20 ms for one company with 6,000 assignments | read with the page of people only |
| Villages in the search | the list's search | measured by the builder beside `fu-shell-search`'s own figures (estimate: a few ms more) | through the project's own site, inside the definer |

*Needs attention* is sorted by what the facts say, so it reads every active project of the companies chosen and shows 50. If that passes 200 ms with real rows, the page shows its rows and the counts arrive after them; no copy of the answer is stored.

### Database and commands
- **Migrations:** the day handed in on `subsidy_gates` (a date, empty allowed, not after today in India, held by the table's guard); the set-based read of missing papers; the village in `app.project_search_ids()`, from `fu-shell-search`'s latest version. No new table. `pnpm db:docs` after.
- **Commands changed:** `projects.subsidy.gate.submit` and `.resubmit` (the day), `.approve` (the day and the allowed load), `projects.qc.signoff` (close the step). All optional, each audited with the new value, each running the second command inside the first's transaction as `ctx.run()` does elsewhere.
- **The content policy:** photos are drawn on the page, so `img-src` of `apps/web/src/csp.ts` needs the file store's own address, as `connect-src` has it for uploads. That address and no other, with its test **(lead to confirm**: if another area slice needs it too, one of them owns it). The photos' addresses are signed for a tab at once, at most 30, by a server action that checks each file as `openFile` does.

### The early check
First commit and stop after: the migrations with the security suites (the day handed in, the definers denied to a stranger, another company and a person without the permission; a Field Engineer reads only their own); the waiting rule with a unit test for every row of its table, the order between two that are both true, and a rooftop and a pump each; the reads with their `EXPLAIN` and their tests as the Executive over four companies, a General Manager, a Field Engineer, a Lead Converter and Accounts; the four commands with denied, wrong company, happy path, and: the submitter still cannot approve, a failed second half leaves nothing of the first, a sign-off with a paper missing does not close the step, the day cannot be tomorrow, and the old input still works.

### Journeys and pictures
Changed: `projects`, `project-visits`, `subsidy`, `discom-packs`, `project-handover`, `qc-costs`, `job-costs` (its Costs tab only). Added to them, not as new files: a Project Manager finds a project by village, answers the first line of Needs attention and sees it leave; an electricity company's answer recorded in one save; a check signed off with its step closed; an engineer sees their own and no money; the page at 320 px with the longest number.
Pictures (light, dark, phone; seed rows or the journey's own only): needs attention, by step, finished, contracts (`cmc-register` is made again), a pump's page, a rooftop's page, the band sent back, the answer page, the send page, papers, checks with photos, costs, handover, people, an empty search. The old pictures of the same screens go: `project-page`, `project-page-engineer`, `projects-engineer`, `project-hold-dialog`, `subsidy-tab`, `subsidy-return-dialog`, `qc-form`, `qc-waiting`, `qc-engineer`, `costs-form`, `costs-tab`, `project-documents`, `project-handover`, `project-handover-before` and `discom-packs-card` are made again. A picture with a day in it uses the fixed clock or `data-dynamic`.

### Files owned (part one)
- `apps/web/src/app/(bos)/projects/`: `page.tsx`, `layout.tsx`, `loading.tsx`, `cmc/`, `[entityId]/[projectId]/` and the new pages under it.
- `apps/web/src/components/projects/`, without `steps-screen.tsx` and `checklists-screen.tsx`; `components/documents/project-documents.tsx`; `components/finance/job-costs-tab-summary.tsx`.
- `apps/web/src/actions/`: `projects.ts`, `subsidy.ts`, `project-qc.ts`, `project-handover.ts`; `screens/`: `projects.ts`, `subsidy.ts`, `handover.ts`, `project-qc.ts`; `csp.ts`.
- `packages/domain/src/projects/waiting.ts`; `queries/projects/`: `list-projects.ts`, `subsidy.ts`, `qc-queries.ts`, `qc-read.ts`, `handover.ts`, `cmc-register.ts`, `field-records.ts`, `project-dto.ts`; `commands/projects/`: `subsidy-gates.ts`, `subsidy-flow.ts`, `qc-inspections.ts`; `packages/contracts/src/projects/` without `schedule.ts`, `visits.ts` and `orchestrator.ts`; `packages/db/src/schema/subsidy.ts`.
- The entry `projects-cmc` of `nav.ts` and its place in `menu.ts`; `help/projects.md`, `help/projects-cmc.md`, `help/guides/project.md`; the journeys above.

**Do not touch (part one):** everything of part two; `packages/ui`, `packages/tokens` and the shell (`vs-kit`, `vs-shell`); the settings screens and `components/documents/requirements-screen.tsx`, `trial-setting.tsx`, `flow-choice.tsx` (`vs-settings`); `components/documents/customer-documents.tsx`, `documents-dialogs.tsx` and the customer's page (`vs-leads`: the Papers tab uses the filing dialog as it is); the order's page (`vs-sales`), where *Start project* stands, though `start-project.tsx` itself is here; the other `components/finance/job-*` files (`vs-money`); Home (`vs-home`); the printed kit and pack (`vs-print`); the field app and `/api/v1/sync` (`vs-field`); agent files, `packages/domain/src/ai`.

### Review checklist (part one)
1. For every role that opens Projects, each button does what it says or is not there; no person signs off or approves their own.
2. Counts on the tabs equal the lists behind them, for one company and for four, and for a person with only their own.
3. No cost, rate or margin reaches a page, a response or a picture of a person without `finance.cost.read`; an identity or bank paper stays closed to those without its permission, its number too.
4. Each command that now does two things does both or neither, and each writes its own audit row.
5. No action of today is lost: compare the report's list with `project-actions.tsx`, `subsidy-panel.tsx`, `milestones-panel.tsx`, `qc-panel.tsx` and `handover-panel.tsx` on `main`.
6. "Late" appears nowhere without a limit; no day is shown that the product does not hold.
7. The definers: `search_path` empty, the permission checked inside, granted to `app_user` and `app_reader` alone, each id re-checked against the caller's companies.
8. `img-src` gains the file store alone; a signed address is never logged, stored or put in an address bar.
9. Old addresses and `?tab=` values open the right place; the help pages and Settings links follow.
10. The 10/10 checklist of `visual-build.md`, screen by screen, at 320 px and with text at twice its size.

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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-projects <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-projects blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Built beside you
- **The visual build** (each `feat/vs-*`, its run file `docs/runs/phase7/<slug>.md` on its branch): `vs-kit` and `vs-shell` before you; `vs-home`, `vs-leads`, `vs-sales`, `vs-stock`, `vs-money`, `vs-insight`, `vs-settings`, `vs-public`, `vs-print` and `vs-field` beside you, each with its own screens.
- **The follow-ups in the same code** (`fix/fu-*`): `fu-projects-truth`, `fu-papers`, `fu-shell-search`, `fu-page-weight`, `fu-hr-leave`, `fu-visits-race`, `fu-settings-safety`; and `fu-field-jobs`, which changes the field app's side of surveys and checks only.
- **`en.json`:** your keys stay under `projects`, `schedule` and `documents`; a word another area reads is added, never changed.
- When a file you need belongs to one of them and has not merged, build round it and say so in the report.

## Questions for the owner or the client
None stops the build. PROJ-6 (the days a step may wait) decides whether a rooftop ever reads "Late"; PROJ-1 (the papers asked for at each step) stays the workshop's list until answered.

## Report

## Review
