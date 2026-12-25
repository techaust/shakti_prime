# Projects, the visit schedule, papers and approvals (vs-projects)

| | |
|---|---|
| Branch | `feat/vs-projects` on GitHub, from `main`; part two on `feat/vs-visits` (confirmed: [borders §2](visual-borders.md#2-the-marked-choices), projects 1) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A, both parts (confirmed: borders §2, projects 2) ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 11, Opus 5.6 at high, 23-12-2026; the early check built on seat 2 (lane 732), Opus 5.6 at high, 23-12-2026; the screens and journeys of part one built on seat 15 (lane 812), Opus 5.6 at high, 23-12 and 24-12-2026; the fix round on seat 15 (lane 938), Opus 5.6 at high, 24-12-2026; the check of the fixes on seat 14 (lane 1006), Opus 5.6 at high, 24-12-2026; the last mends and `main` taken in on seat 15 (lane 1048), then the checks on seat 10 (lane 1062), Opus 5.6 at high, 24-12-2026 |
| State | part one built, reviewed twice, mended, checked and mended again; `main` at `23547e136` is in it, the migrations stand at 0477 to 0479 |
| Next step | the lead's look, the Linux pictures and the pull request, whose suites and journeys run on GitHub and which needs the owner's `checks-ok` (`js-budget.json`) |

## Brief
Drafted 23-12-2026 from the drawing, the audit and the code as the fix slices leave it. A choice the drafter made is marked **(lead to confirm)**; in this file each mark now carries the row of [visual-borders.md](visual-borders.md) that answers it, and none of part one is left open. A function that is new in the drawing is marked **NEW**.

**Read first, in order:** `visual-build.md` (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`); the drawing's `pages/projects.js` and `projects.css` with the report of the lane `projects` in its run file (31 pages; `start.js` for the shell round them); the audit `projects` in `docs/14-reviews/2026-12-ux-audit/`; [phase 4](../../03-roadmap-appendix/phase4.md) §5, §6.1, §7.1, §7.2, §7.3, §7.5, §8.2, §8.4 and §9.1; [the design system](../../08-design-system.md) §5, §6 and §11; [the database](../../05-database.md) §4 for the definers. Skills: `add-command`, `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines`.

### Two slices, not one
All of it is about two days of building, so it is split **(confirmed: borders §2, projects 4)**:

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
- **Tier A (confirmed: borders §2, projects 5):** both add reads across the companies chosen in the top bar, and part one changes what four commands take and write.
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
1. **A pure function in the domain**, `packages/domain/src/projects/waiting.ts`, and one read that feeds it for a page of projects or for all of a company's. Its answer: the kind, whose turn it is (ours or another's), since when, whether it is late, and the one button that answers it. **NEW.** The order of the kinds, first match wins **(confirmed: borders §2, projects 6)**:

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
5. **By step** (**NEW**, the board the blueprint names, L9): two columns of lanes, rooftops under PM Surya Ghar by their ten stages, pumps and other projects by their steps, each lane with its count and how many are late. A lane opens the list filtered by it (S3). A company whose steps an Executive renamed or changed gets its lanes from the steps the projects hold, by position. Nothing is dragged here: a project moves only by its own actions **(confirmed: borders §2, projects 7)**.
6. **Finished** (completed and cancelled, newest first, the reason of a cancelled one) and **Maintenance contracts** (the register of `/projects/cmc`, opened on what is due or ended, *Renew* asking for the years as today). `/projects/cmc` sends to the view. An Executive's *Change the steps* and *Change the papers asked for* sit under More and open the settings pages.

### The project page (`/projects/<company>/<project>`)
7. **Header** (vs-shell): the way back "Projects", returning to the view the person came from (A4); the title is the customer and village, the number, the kind, the order and the company under it (P4); the browser's tab says the same (P7). The one main action is the band's. *More* holds *Change people*, *Open the order*, *Put on hold*, *Complete the project* and *Cancel the project*, the last behind the kit's question with its reason and a danger button (A2, A3). A Lead Converter's action is *Message the customer*, a Field Engineer's *Directions*, Accounts' *Open the order*. What a role's command refuses is not offered.
8. **The band** (kit: what a record waits for): the sentence and button of point 1. Every action of today that the drawing leaves out has its place here or under More, by who may do it: *Mark done* when a step without a check is ready, *Start the subsidy steps*, the stage moves with no approval (load raised, agreement signed, goods delivered, installed, checked, subsidy received), *Complete the project*. None disappears; a list in the report says where each went.
9. **The steps as one line** (not in the kit, built here): a pump's steps or the rooftop's ten stages (T3), done, now and to come, each with its number and its words, none by colour alone. A day stands under a step only where the product holds it: a step's `done_at`, an approval's day, the survey's, the subsidy's. The days on which a rooftop's other stages ended are not kept, and are left out rather than reckoned **(confirmed, without days: borders §2, projects 8;** keeping them is one history table and a line in each stage command, about a quarter of a day). On a phone: a bar in segments, "Step 4 of 10: Feasibility" and "Next: Agreement", with the whole list behind one press.
10. **Beside the tabs on a desktop, under the band on a phone:** the next visit (from `fu-projects-truth`), the customer with *Call* by the rule of `visitContact()`, and *Directions* when the site's place is saved; the people. *Directions* is a plain link to a map in a new tab that carries the site's coordinates and nothing else **(confirmed: borders §2, projects 9**: an outside map then sees that place; the field app already opens one).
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
The line of steps, the ticked list of what a step needs, the photo with its caption and larger view, and the history list. Part one builds them in `components/projects/`, from tokens and the kit's parts **(borders §2, projects 10: the line of steps comes from the kit, `packages/ui/src/step-line.tsx`; the other three are built here)**: no other area draws them. If `vs-stock` or `vs-sales` needs the line of steps too, the lead gives it to one slice.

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
- **The content policy:** photos are drawn on the page, so `img-src` of `apps/web/src/csp.ts` needs the file store's own address, as `connect-src` has it for uploads. That address and no other, with its test **(borders §2, projects 11, and §1 border 1: `shared` has built it on `feat/vs-shared`, with the picture viewer, so neither is part one's**: if another area slice needs it too, one of them owns it). The photos' addresses are signed for a tab at once, at most 30, by a server action that checks each file as `openFile` does.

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
Its brief is the run file [vs-visits](vs-visits.md), on the branch `feat/vs-visits`.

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
### 23-12-2026 (UTC), seat 2, lane 732: early check
In a cloud VM, in the worktree `vs-projects`, Postgres on 54331. Skill loaded: `add-command`; the three about screens wait for the screens. No screen, no menu entry. New in `en.json`: one Activity log label, "Papers handed in on".

**Taken in,** each by a merge commit: `fix/fu-shell-search` (`009aca3c9`), then `feat/vs-shared`, first at `4ab094e28` and then at its report `bea8699e6`. One conflict, in the copy-lint word list, where both sides' words stay.

**For the next merge:** this branch's migrations are 0446 and 0447, and `pnpm db:generate` finds nothing to change. The line as `vs-shared` now holds it (up to #471) has a 0446 of its own (`fu_knowledge_group_upload`), so both of these move after the line's last. `vs-shared`'s later commits were left out for that reason.

**Built**

| Part | Files | Proof |
|---|---|---|
| The rule of point 1 | `packages/domain/src/projects/waiting.ts` | 40 unit tests |
| Its facts, for one project or all of the companies chosen, in one statement; people are named for the page shown only | `packages/domain/src/queries/projects/project-facts.ts` | through the reads below |
| Needs attention, Going on with those on hold, the counts, By step; the band's wait; the people of the filter; Finished; Maintenance contracts | `project-board.ts`, `handover.ts` | `tests/queries/project-board.test.ts`, 26 tests with the two rows below: by role and company, as the owner, someone put on the project and a stranger |
| A project's papers | `project-papers.ts` | the same file |
| People on the project | `project-staff.ts` | the same file |
| `app.projects_missing_documents()`, `app.projects_goods()`, the village in `app.project_search_ids()` | migration 0447 | 4 tests in `packages/db/tests/security/projects.test.ts`; `grants.test.ts` and `phase4-sweep.test.ts` list both new ones; `search-records.test.ts` finds by village |
| Handed in on | `subsidy_gates.handed_in_on` (0446), its guard (0447), `projects.subsidy.gate.submit` and `.resubmit` | with the next row, 3 tests in `tests/commands/subsidy.test.ts`, and 1 of the guard in the db suite |
| The day and the load with an approval | `projects.subsidy.gate.approve`, which runs `projects.subsidy.application.update` | the same |
| Sign off and close the step | `projects.qc.signoff` (`closeStep`), which runs `projects.milestone.complete` | 6 tests in `tests/commands/project-qc-costs.test.ts` |

The seven exported reads are in `reader-parity.test.ts`. No new command, so the denied, wrong-company and happy-path tests of the four changed ones stand, with the new cases beside them. No cost or purchase figure is in any of these reads.

**Plans at volume** (`packages/domain/tests/spike/project-board-explain.ts`: 10,000 projects over four companies, 8,500 of them going on or on hold, with visits, checks, papers and dispatches; third run; the whole table is in [lists.md](../../04-architecture-appendix/lists.md#project-screens-at-volume))

| Read | `EXPLAIN (ANALYZE)` | Whole read |
|---|---|---|
| The facts, an Executive over four companies | 319 ms | 472 ms |
| The facts, a Project Manager of one company (3,400 projects) | 123 ms | 230 ms |
| The facts, a Field Engineer's own | 8 ms | 26 ms |
| The facts, found by a village | 31 ms | 83 ms |
| One project's band | 2 ms | 14 ms |
| Papers missing, 8,000 projects (aim: under 50) | 39 ms | |
| Finished, a page, and its count | 0.8 ms and 0.4 ms | 16 ms |
| Maintenance contracts | | 26 ms |
| The people of the filter; people on the project | 56 ms; 22 ms | |
| A project's papers | 0.2 ms | 20 ms |

**The 200 ms of the brief is passed** by an Executive at this size, after two rounds that brought the statement down from 866 ms. "The rows first, the counts after them" does not help here: the rows are ordered by the same facts the counts are made of. The time follows the projects going on (about 0.05 ms each), so by estimate, not measured, the whole read passes 200 ms at some 3,000 to 4,000 of them. The page should draw its shape first and stream the list.

**Checks**

| Check | On commit | Result |
|---|---|---|
| `pnpm test:security`, on an empty database | `d142eac81` | db 3,804 passed; **domain 3,066 passed and 1 failed**; the run stopped there, before web |
| The web suite, on the same database | `178fa3a21`, after the merge of `vs-shared`'s report | 823 passed, 3 skipped (`tests/files.test.ts` with its new case among them) |
| The failed file again, on the same database | `4b901dd37` | 26 passed |
| Typecheck of contracts, db, domain and `web` | `4b901dd37` | clean |
| Unit tests of domain and `web`, in full | `4b901dd37` | 4,430 passed; 2,657 passed, 1 skipped |
| Unit tests of contracts, db and copy-lint, in full | `4b901dd37` | 382, 240 and 20 passed. One earlier contracts run had 381 of 382: the timing case of `src/masking/model-text.test.ts`, untouched by this branch, failed while another agent's work loaded the VM. The three whole runs after it passed |
| ESLint on `packages/contracts`, `packages/db`, `packages/domain`, `apps/web/src/actions` and `src/screens` | each after its last change | clean |
| `pnpm format:check`; `pnpm copy-lint`; `pnpm db:generate` | `4b901dd37` | clean; clean; no change |
| `pnpm build`; `js-budget` | `4b901dd37` | passed; 137 pages within budget |
| `pnpm test:security` on `30e430d13`, an empty database | db 3,911 passed (121 files); domain 3,492 passed (211 files); web 882 passed, 3 skipped (80 files); none failed |
| `check-doc-links.py` | `4b901dd37` | one finding, not of this slice: no page links to `vs-kit.md` |

**The one failure was in this slice's own test,** not in the product. It asked that no two people of the filter share a name; on a database filled by the other suites, two different people do (checked there: every repeated name belongs to different people). It now asks what was meant, that no person is listed twice. The domain suite was not run whole a second time: since that run the domain package has changed in this assertion, one comment and a measuring script of `vs-shared`.

**Not run:** the journeys and the whole-repository lint, which belong to the last stage.

**For the lead to decide: the load allowed.** Point 13 has the approval take the load the electricity company allows. The database holds the load still while the feasibility approval waits, so that the approver locks the load that was sent (SECURITY, PM Surya Ghar), and point 13 also says nothing of the machine changes. So an approval takes a load only when it equals the one recorded; another is refused with `sanctioned_load_under_review` and nothing is saved. If the company allows a different load, the approval is sent back and sent again, as today. To let the approver enter it, `app.subsidy_applications_guard()` needs one exception: the feasibility gate approved in this same transaction by this person, the load not locked yet. That changes a security rule, so it was not made.

**Assumptions**
- Four kinds were added to the table of point 1: a check to fill in, a rooftop whose subsidy steps have not begun, a project on hold, and a project ready to complete. The load raise is ours.
- A confirmed visit whose time has passed counts as made; a proposed one that has passed asks for a new booking.
- A project whose customer was asked for papers today, by an ask that has not gone out, stays ours without a second ask.
- The dispatch step asks for a visit or its closing only once the goods have arrived.
- With the electricity company or the portal: the read names *Record the answer*; the list leaves the button out, as the table says.
- The counts of the tabs follow the filters. A search answers at most 200 projects, the definer's limit.
- Finished is ordered by the last change, on the index that is there.
- A Field Engineer opens only papers of customers they own (today's policy), so the others read as filed.
- The day of an answer is not compared with the day the papers were handed in. A load sent with another gate than feasibility is refused.
- The measures are in a spike of their own, not in `projects-explain.ts` and `subsidy-explain.ts`, because they need rows of every kind in one seed.
- The marks "(lead to confirm)" of part two stay in [vs-visits](vs-visits.md) for its builder.

**Left for the screens:** every page, the actions that call these reads, the copy, the journeys and the addresses in `js-budget.json`.

### 24-12-2026, the lead's answers to the early check

Read, and very good. **The load:** as built, an approval takes a load only when it equals the one recorded; when the company allows another, it is sent back and sent again, so the approver never locks a load nobody sent. The page says that in one sentence where the load is typed. **The time:** 472 ms for an Executive over 8,500 projects going on stands; the page draws its shape first and streams the list, and the figure is noted for the next look at volume. Every assumption stands. The screens wait for `vs-shell`; until then nothing is open here.

### 24-12-2026, the lead: done is accepted

Part one is a careful piece; the differences from the drawing stand, each for its reason. With the review's findings, the fix round takes out the five reads that only their tests still call (`listCmcRegister`, `cmcRegisterCounts`, `listProjects`, `listProjectFilters`, `readProjectDocumentAsks`): what their tests prove about who sees what is asked of the reads in their place, and nothing of it is lost (`feat/vs-returns`, lane 886, is the pattern). What you saw in the shell and the kit is given to `feat/vs-kit-rows` and `feat/vs-shell-panels`.

### 24-12-2026, the lead: both reviews, one round

Two reviews that fit together: the data and the rights hold, 8,157 comparisons without a difference, and what is wrong is what a person meets. **All of S1 to S17 and D1 to D9 are mended in one round,** S1 and S2 first (the lead's earlier word on the five unused reads stands too):

1. **S1:** the box shows the day that is stored, always. A test of the switch, and one that no other form of the slice holds a value its box does not show.
2. **S2, D5:** who may file stays as the rights have it: over the company, or the customer's owner. An engineer on the project reads what is missing and that the Project Manager files it; what they add on the site comes by their survey, checks and signature. The line "The engineer adds it from the site" stands only where that is so.
3. **D1, D2, S8:** the rule of `feat/vs-money`: what is written is what the page showed, or nothing. The gate's answer writes its own fields under the application's lock; *Portal details* and the project's people send what they were opened on and are refused when it changed, with who changed what.
4. **D3, D4** with the two tests of D9: a visit whose step is done asks nothing; an order with goods still to send is not "arrived".
5. **D6:** the load is asked for before feasibility's papers are sent; the answer page says so where there is none.
6. **S3:** the command asks a customer only for papers a customer gives, and says what it left out; with none of those missing the button is *File it*.
7. **S6:** the red count and "need you" only for who can act. **S7:** columns follow their own width, in rem.
8. **S9** and the 4 px beside the bell come with `feat/vs-kit-rows` and `feat/vs-shell-panels`; take the first in when it is reported.
9. **S12:** a reason of its own; **S17:** a mark of its own for a step not needed, from the kit's line of steps.

Then `report: vs-projects fixes` with your scores and the list of pictures; seat 2 looks again, and seat 7 at D1 to D6.

### 25-12-2026, the lead: the check, the last mends and the way to `main`

11,042 answers against the tables, none different. **C1 to C8 now,** by the reviewer's fixes. C8: yes, it stays ours while a paper that is not the customer's is missing. C5: the application is locked when a gate is sent. The three mends "small follow-ups" name (`shown` required of both forms; the names in `requireAsShown()` by the rule of who works in a company of the request; the two tests that are missing) come with them, and `changed-meanwhile.ts` is taken whole from `feat/vs-settings-work`.

**Then this branch is made ready, by the same lane:** `origin/main` (with #489 to #491) by a merge commit, each conflict read on both sides; the three migrations after `main`'s last, their journal times too, `pnpm db:generate` finding nothing and `pnpm db:docs`; every function and check they redefine compared with `main`'s latest text (slice-integration §10); typecheck, lint, unit tests, build. `/projects` stands at its limit: measure first, and take the two looks out of `filter-toggle.tsx` as the reviewer says; no limit rises. The suites and journeys run on GitHub: no database is waited for but for the tests of these points. The report lists the pictures that are new or changed. `report: vs-projects ready`; no further look but the lead's.

### 25-12-2026, the lead: this lane goes on at seat 10

Seat 15's account waits for its usage limit. If its agent comes back, it stops here: seat 10 has the branch.

### 24-12-2026 (UTC), seat 10, lane 1062: the last mends looked at, `main` in, ready
In a cloud VM, in its own worktree, Postgres on 54332. The mends (`21813d209`) and the merge (`1cd19336d`) are seat 15's; its account stopped before any check ran on them. I read both whole, ran the checks, and took each mend out once to see its test fail. `main` had not moved from `23547e136`, so nothing was taken in again.

| Point | Where it stands | The test that holds it, seen to fail without the mend |
|---|---|---|
| C1 | `ProjectPapersDto.fileElsewhere` names the papers that only identity or bank kinds answer, for a reader without `documents.sensitive.read` (`project-papers.ts:265`). The tab offers no *File it* on them and says who files them (`papers-tab.tsx:72`); the red count leaves them out (`project-page.ts:167`) | `project-board.test.ts`, "says so to whoever the filing's own read answers"; `papers-tab.test.tsx`, "leaves an identity paper"; `project-page.test.ts`, "calls nobody to file an identity paper" |
| C2, and the names in `requireAsShown()` | `changed-meanwhile.ts` is word for word that of `feat/vs-settings-work` in the domain and in the contracts (compared at `60f774834`), and `projectChangedBy()` stays. Whoever was put on or taken off is named by the same rule (`assign-project.ts:49`) | `projects.test.ts`, "names nobody the company has nothing to do with": roles taken away, a role in another company alone, and one turned off, who keeps the name; each as the one who changed it, as the one put on, and the first two as the one taken off |
| C3 | Only the days that change are checked (`subsidy-flow.ts:665`) | `subsidy.test.ts`, "a day stored before a rule of it" |
| C4 | `app.subsidy_applications_guard()` lets whoever may approve write the day of the approval they are recording, and nothing else (0479, `v_answers`) | "whoever records an approval gives its day" fails with `main`'s guard put back |
| C5 | `lockGate()` locks the application after the gate (`subsidy-gates.ts:90`). Nothing takes the two the other way round | "the load stands still while its papers are sent", both orders held |
| C6 | *Portal details* refuses an answer dated before its papers were handed in (`subsidy-flow.ts:671`), and SECURITY says where the rule holds | "the details take no answer dated before" |
| C7 | "on # other project", "on # other projects" | `form-boxes.test.tsx` |
| C8 | Ours while a paper that is not the customer's is missing (`waiting.ts:305`), after the visit and the check, which bring the photos | `waiting.test.ts`, two cases |
| `shown` required | Both inputs (`projects.ts:172`, `subsidy.ts:146`) | New: `shown.test.ts` in the contracts, one case for each form |

**What was not right yet, and is now:**
- The test of C1 failed on a new database. It expected *bank proof* among the papers asked for, which only a row left in an older database gave; no company asks for it as seeded. It now reads what the company asks for.
- No test held `shown` as required, nor the name of somebody taken off a project. Both are there.
- `radio-field.tsx` ended with an empty line that `format:check` refuses.

**A second safeguard, not proven by a test:** the companies named in the two `exists` over `user_entity_roles`. Without them nothing fails, since row security shows a request only the roles of its own companies. The `exists` itself is what mends C2.

#### The merge of `main`
- **The files both sides changed,** twenty-one, each read on both sides. In the code: `result.ts` and `use-command.ts` carry both kinds of "changed since" (`changed` of a form saved as a whole, `asRead` of a press), and `index.ts` of the contracts exports both. `en.json` was compared key by key with the two sides and their base: every change of each side is there, none twice, and no key was changed by both.
- **Not shown as a conflict:** no file `main` changed was one this slice removes, and nothing still names a removed panel.
- **What the migrations redefine,** compared with `main`'s latest text by a script: `app.subsidy_gates_guard()` (0340), `app.project_search_ids()` (0445) and `app.subsidy_applications_guard()` (0359) differ by this slice's own lines alone. They redefine no check constraint and no foreign key. `main`'s 0474 to 0476 touch the printing functions only. The journal's times come after 0476's.
- **`/projects`:** the two looks of a chip stand in `packages/ui/src/chip-look.ts`, so a page with a filter alone no longer brings the choices; I looked in the build, and neither the choices nor the tick box is in the first load of `/projects`. It still stands at 191.9 of 192 kB, since `main`'s parts grew by about as much: the next change there has to take something out first.

#### Checks

| Check | On | Result |
|---|---|---|
| `db:generate`; `db:docs`; `machines:docs` | `fc1366198` | nothing to change; both leave the tree as it is |
| Typecheck, one workspace at a time | contracts and domain `af132a8dd`; ui and web `4caf8e8b0`; db `1be961c14` | contracts, db, domain, ui, web: clean |
| Lint, one folder at a time | `af132a8dd` to `82ce9c8c9`, contracts and ui again on `3e73a27a7` | contracts, db, domain, ui, web: clean |
| `format:check`; `copy-lint` | `6fb6a60d3` | clean; clean |
| Unit tests | `af132a8dd` to `6fb6a60d3` | contracts 394, ui 275, db 249, domain 4,593, tokens 218, copy-lint 20, web 3,711 and 1 skipped: all passed |
| Real Postgres, db: `grants`, `enum-sync`, `fail-closed`, `write-policies`, `app-reader`, `role-entity-matrix`, `catalogue-scope`, `backup-login`, `right-deciders`, `shared-writes`, `audit-logs`, `phase4-sweep`, `record-search-candidates` and the twelve of the projects area; 0477 to 0479 applied to an empty database | `1be961c14` | 25 files, 1,716 passed |
| Real Postgres, domain: the whole `tests/security` with `several-company-reads`, nineteen command suites and nine query suites of the area | `593254fd5` | 37 files, 953 passed and 1 failed: the test of C1 named above |
| The same after its mend: `project-board`, `projects`, `subsidy`, `several-company-reads` | `4caf8e8b0` | 107 passed |
| Real Postgres, web: fifteen suites of the area | `4caf8e8b0` | 210 passed, 3 skipped for the English OCR model this VM has not |
| `build`; `js-budget` | `3e73a27a7` | passed; all 143 pages within their limits: `/projects` 191.9 of 192 kB, a project 206.5 of 225, its answer 193.2 of 203, send 191.2 of 199, details 188.2 and people 187.8 of 196, `/projects/cmc` 176.4 of 185 |
| `check-doc-links.py` | the last commit | the one finding of `main`'s own, `fu-label-files.md` |

**The guard of reads over several companies:** its four new entries (the board, the finished ones, the contracts, the people) stand under "Projects and their papers are read by company or by who works on the project". I read the statements behind each: projects, steps, visits, checks and papers have no team rule, customers' names come from `app.project_customers()` by the project's own rule, and the only read of `account_entities` is of the reader's own customers. The reason is true of all four.

**Not run:** the rest of the security suites, every journey, `pnpm test:security` as a whole and the unit tests of the field app, the voice packages and the connector, whose files this slice does not touch. They run on GitHub.

#### The Linux pictures
Not made here. The fifteen of the five screens that are gone are deleted. The lists of the two reports before, brought together; the names were compared with what the journeys take, and no other is missing.
- **New (three each):** `project-send`, `project-papers`, `projects-contracts`, `projects-finished`, `project-people`, `projects-attention`, `projects-nothing-found`, `projects-steps`, `project-answer`, `project-answer-returned`, `subsidy-sent-back`, `subsidy-steps`.
- **Changed, to make again:** `project-page`, `project-page-engineer`, `projects-engineer`, `project-hold-dialog`, `project-cancel-visits-dialog`, `project-handover`, `project-handover-before`, `qc-form`, `qc-waiting`, `qc-engineer`, `costs-form`, `costs-tab`, `job-costs-tab`, `field-survey`, `field-signature`, `documents-to-check`.

#### For the pull request
- `apps/web/js-budget.json` is a protected file, so it needs the owner's `checks-ok`: four new addresses, `/projects/cmc` down from 205 to 185, no limit raised. No configuration, workflow or `package.json` changed.
- **Open:** `/projects` has 0.1 kB left; a mark in the kit for a step not needed; the Orchestrator may still propose an ask the command then refuses; at 400 px with twice the text every page is 4 px too wide by the shell's bell. All but the first are other slices'.

## Review

### 24-12-2026 (UTC), seat 15, lane 812: part one's screens and journeys
In a cloud VM, in the worktree `vs-projects`, Postgres on 54331, the app on 3031. Skills loaded: `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines`. The last one fetches its rules from an outside site a builder may not reach, so the design system's §5, §6 and §11 stood in for it.

**Taken in,** each by a merge commit: `feat/vs-shell` (`951b83c9b`, `f065cc294`, `861c1a102`, `4cb24af20`, `41b6290cc`) and `main` up to `4ca005c5c` (`28b7785bf`), with #478 and #481 through the shell. The last take of the shell (`df57628ea`) brings `vs-labels-mail` and `fu-stock-lists` with migrations 0459 and 0460, so this slice's two moved after them with `renumber-migrations.mjs`; none of the four redefines a function of another. That commit of the shell does not typecheck by itself (the label's Challan number had left the catalogue, and one key stood twice): the same mend as `vs-settings-people`'s `47d61b0a6` is in the merge. **The branch stands on `feat/vs-shell` at `df57628ea`; the shell's own mend of its catalogue is still open.** Nothing later was taken. `feat/vs-print` also has migrations 0461 and 0462, so whichever of the two merges second moves its own. Conflicts: the copy-lint word list, twice, where both sides' words stay, and the generated data documents, made again. The migrations stand last: `0461_vs_projects_handed_in` and `0462_vs_projects_reads`; `pnpm db:generate` finds nothing to change.

**One commit has no co-author lines** and stays as it is: `bc3a5d6d1` "wip: tests of the project screens' rules".

**Built** (points 2 to 20)

| Points | What | Files |
|---|---|---|
| 2 to 7 | Projects in five views, each with its count, filters, lines for a phone and a small window, Load more, and its own empty, loading and failed state; `/projects/cmc` leads to the contracts | `app/(bos)/projects/page.tsx`, `cmc/page.tsx`; `components/projects/`: `view-tabs`, `project-filters`, `board-list`, `held-list`, `finished-list`, `contracts-list`, `lanes`, `phone-rows`, `row-action`, `ask-papers`; `screens/project-list.ts`; `actions/project-board.ts` |
| 7 to 11 | The project's header with one secondary button and More, the band, the line of steps, the six tabs, the visit, customer and people beside them | `[entityId]/[projectId]/page.tsx`; `project-more`, `project-band`, `project-line`, `project-beside`; `screens/project-page.ts`, `open-project.ts` |
| 12 | Steps: the ticks, the portal's facts, the next steps' needs, what has happened | `steps-tab`, `step-act`, `ticks`, `happened` |
| 13, 14, 15 | Their own pages: *Record the answer*, *Send for approval*, *Portal details*, *People on the project* | `answer/`, `send/`, `details/`, `people/`; `answer-form`, `send-form`, `gate-pack`, `details-form`, `people-form` |
| 16 to 19 | Papers, Survey, Checks, Costs, Handover | `papers-tab`, `survey-tab`, `photos`, `checks-tab`, `check-form`, `costs-tab`, `charge-form`, `handover-tab`; `finance/job-costs-tab-summary.tsx` |
| 20 | Loading, empty, failed and not found, each its own | the `loading.tsx` of each address, `not-found.tsx`, `read-failed` |

Every form asks before unsaved work is lost. With no signal each form and each button says that nothing was saved, keeps what was typed, and works when the signal is back.

**Changed in the domain since the early check**
- `app.projects_missing_documents()` now counts a survey's site photo as filed, as `app.documents_missing()` does. The band and the list said a photo was missing while the Papers tab showed it: found by looking.
- A project's papers no longer say "filed, but you may not open it" of a paper that only another kind of project asks for.
- The board's reads stand in the list of reads over several companies.

#### Every action of today, and where it went
Nobody lost one. "Writes" is a person with `projects.write` for the company, or on their own project.

| Today | Where it is now | Who |
|---|---|---|
| Change people | *Change* beside the people; *Change people* in More; its own page | Executive, General Manager, Project Manager |
| Put on hold | More (never on a rooftop, whose steps have no hold) | the same |
| Resume | the band of a project on hold | the same |
| Complete the project | the band when every step is done; else More | the same |
| Cancel the project; *Cancel* on the Subsidy tab | one line in More, last, behind the serious question; a rooftop's goes through its subsidy steps | the same |
| Start subsidy steps | the band | who writes |
| Mark done | Steps, under what the step needs; the band when it is all that is left | who writes |
| Survey done, load increase started and sanctioned, agreement signed, material delivered, installation done | the band and Steps, behind one question | who writes |
| Sign off quality check (rooftop) | the same place | who holds `projects.qc.signoff` |
| Subsidy received | the band | who may record it today |
| Send for approval, Send again | the band and the step's tick, to its own page | who writes |
| Record approval; Record return | one page, *Record the answer*, from the band and the tick | who holds `projects.gate.approve`; the sender may record a return, never an approval |
| Prepare, open and look back at the pack | the Send page, part 2; *What was sent* | who writes; opening as today |
| Portal and bill details | shown on Steps; *Change* to its own page | who writes |
| The papers a step needs; the link to the customer's papers | Papers: *File it*, *File another paper*, *Take off this project* | who holds `documents.write` |
| Ask on WhatsApp | Papers, and the line of the list | who writes |
| Fill in the check, fill it in again | Checks; the band | who writes, while the project goes on |
| Sign off; Send back; earlier checks; open a photo | Checks: *Sign off and close step* when nothing else is needed, else *Sign off*; photos on the page, larger on a press | who holds `projects.qc.signoff`, never who filled it in |
| Add a charge; Reverse | Costs | Accounts |
| Open the kit; Prepare the kit again | Handover, once on the page | as today |
| Renew a contract | the contract's line; Handover | Executive, General Manager, Project Manager |
| Book a visit; the project's visits | the header, the band and the card beside the tabs, to the visit schedule | who holds `projects.schedule.write` |
| Open the order; open the customer | More, or the header for a person who does not manage; the link beside *Customer* | who may read them |
| Start project | the order's page, untouched | as today |
| Change the steps; Change the papers asked for | the list's More, to Settings | as today |
| The register's *Starts on* column | Handover, *Maintenance contract* | who reads the project |

#### Beside the drawing
Each screen was looked at beside its page of the drawing at 1440, 390 and 320 px, light and dark, with much, little and nothing, and with text at twice its size; the lists also at 1280, 1024 and 768 px. The roles looked at: Executive, General Manager, Project Manager, Field Engineer, Accounts and a Lead Converter with three projects. A waiting page, a read that failed and the lists with no signal were looked at too; the forms with no signal in the journeys. The differences, with their reason:

| Difference | Why |
|---|---|
| The way in is *Needs attention* for who writes projects, *Going on* for who only reads | a reader has nothing to answer there |
| *By step* and *Maintenance contracts* are not there for a person who reads only their own | the reads answer for the company |
| *By step* names three projects a lane, then "N more" to the list | a lane with 200 would never end |
| *Finished*: how it ended and the manager, no "Took" | the brief's columns; no read holds a length |
| Contracts: a *Next reminder* column and no search | kept from today; the read finds by state alone |
| Under 1280 px the list is lines, not a table | its six columns need 1,000 px; at 1024 px the names broke letter by letter |
| The kind of work in place of "3 kW rooftop"; no planned hour; no names of photos | the brief's own table of what the product cannot do |
| The visit, customer and people stand beside every tab; the drawing gives Survey, Checks and Costs the whole width | one place, whatever the tab |
| On a phone the visit and the customer come before the tabs, the people after | the brief, point 10 |
| *Directions* only where the place has coordinates; *Call* as `visitContact()` allows | point 10 |
| *Record the answer*: what was sent stands under the form, not beside it; a load other than the one sent is to be recorded as a return; the load is typed, not filled in | the form page has one column; the application's command fixes the load that was sent; a figure from a letter should be read from it |
| The sender sees *Approved* closed, with why | the drawing leaves it out; a closed choice says who can |
| The handover's signature stands on Handover; the kit's messages say "Not sent", with no reason | the brief |
| *Add a charge* under its heading; money with its paise | the kit's section holds one link at its head; the design system's money rule |
| Photos one under another, each with *See it larger* | the kit's picture viewer; the drawing has a grid |
| The people's page lists engineers until a name is searched | point 15 |
| The menu's *Maintenance contracts* has the icon of Projects | it leads to a view of Projects |

#### Scores, on the ten points of `visual-build.md`

| Point | The five lists | A project and its tabs | The four form pages |
|---|---|---|---|
| 1 Tokens and parts | 10 | 9 | 10 |
| 2 The one layout | 9 | 10 | 10 |
| 3 One place for actions | 9 | 9 | 10 |
| 4 The way in and back | 10 | 10 | 10 |
| 5 Words and states | 9 | 9 | 9 |
| 6 Accessibility | 9 | 9 | 9 |
| 7 Weight | 8 | 9 | 9 |
| 8 Journeys and pictures | 9 | 9 | 9 |
| 9 The drawing | 9 | 9 | 9 |
| 10 The eye | 9 | 9 | 9 |

What keeps each from 10:
- **1:** the ticks, the history and the photo are this area's own, as the brief says; no other area has seen them.
- **2 and 3, lists:** the filter row takes two lines with five filters at 1280 px (the shell's); each line has one button, and the rest is one press away.
- **3, a project:** on a phone the bar holds "…" alone when there is no secondary button (the shell's).
- **5:** a date can break in two at a line's end on a phone ("24-" and "12-2026"); on *What was sent* the approval's name stands in the heading and in the line under it. The search box's hint is cut (the shell's width).
- **6:** axe is clean in every journey, and focus goes to the first field that is wrong. No real screen reader and no real phone was used.
- **7:** `/projects` stands 0.5 kB under its limit, so the next thing added there needs room made. Lighthouse was not run.
- **8:** *By step*'s picture holds one project of the seed, found by its number, so nothing another suite left can stand in it. The Linux pictures are not made; mine were made in this VM to be looked at and thrown away.
- **9 and 10:** the differences above; and I scored my own work, so the reviewer's eye counts for more.

#### For the lead
**Seen in the shell and the kit, not touched**
- The kit's `PlainTable` gives its last column one pixel. A picture fixes the table's columns, so in every picture of a table with buttons and a changing value the button was cut off, though the page itself shows it whole. My lists give their buttons a least width; other areas will meet it. The remedy belongs in `plain-table.tsx` or `e2e/support/snap.ts`.
- A changing value inside a closed fold is masked at a place where nothing stands, so a picture of a phone or a rooftop holds a few stray strips from *See every step*. `snap.ts` could leave out what a closed fold holds.
- The filter row wraps *Clear them* alone onto a second line at 1280 and 1440 px with five filters, and cuts the search box's hint.
- The form page leaves a gap between its title and a short line under it on a desktop. At 320 px the header's "…" drops under a long description. With large text the row of tabs scrolls.
- `WaitBand` has no role of its own.
- `cn()`'s short table knows no `row-start-*`; the project page uses a property instead.
- In `components/shell` I took one line out of a list, as that test asks: `page-actions.test.ts`.

**Read by nobody but their tests now:** the domain's `listCmcRegister`, `cmcRegisterCounts`, `listProjects`, `listProjectFilters` and `readProjectDocumentAsks`. Their server actions are gone; I left the queries, since their security tests stand on them.

**`apps/web/js-budget.json`** gains four addresses (answer 203, send 199, people 196, details 196, each measured plus 5 %), `/projects/cmc` goes down from 205 to 185, and no limit rises. It is a checks file, so **the pull request needs the owner's `checks-ok`**.

**For `vs-visits`:** the addresses of the schedule and the time of a visit moved from `screens/schedule.ts` to `screens/visit-links.ts`, and `schedule.ts` hands them on, so its callers stand. The tests of the project's visits moved from `schedule.test.tsx` to `project-beside.test.tsx` with the card.

#### The Linux pictures, for the prep
- **To delete** (three each): `project-documents`, `subsidy-tab`, `subsidy-return-dialog`, `discom-packs-card`, `cmc-register`.
- **To make:** `projects-attention`, `projects-steps`, `projects-finished`, `projects-contracts`, `projects-nothing-found`, `project-people`, `project-papers`, `project-answer`, `project-answer-returned`, `project-send`, `subsidy-steps`, `subsidy-sent-back`.
- **To make again:** `project-page`, `project-page-engineer`, `projects-engineer`, `project-hold-dialog`, `qc-form`, `qc-waiting`, `qc-engineer`, `costs-form`, `costs-tab`, `project-handover`, `project-handover-before`, `project-cancel-visits-dialog`, `job-costs-tab`, `field-survey`, `field-signature`.
- **Compared by pixel with mine:** `project-start-dialog` (191, 154 and 0 pixels differ) and `account-projects` (444, 350 and 444) are as they were, but for the edges of letters; the Linux image decides. `job-cost-sheet` differs by the shell's new frame alone, looked at in light on a computer. `checklists`, `project-steps`, `job-costs-list` and `job-costs-by-engineer` differ by 4,000 to 12,000 pixels each, `documents-to-check` also in its height (the seed gives its projects steps now, and other journeys' papers stand in it); I did not look for the cause of each.

#### Assumptions
- A project's address keeps where the reader came from (`?from=`), so *Projects* leads back to that view.
- A tab's count is what needs a person, not how many lines it holds.
- A village is found by likeness, as the search's own rule has it, and the lines keep the order of what waits longest.
- A stage's move asks one question first, since no stage is opened again.
- *Load must be increased first* reads "No" where nothing is recorded, as the column's own default says.

#### Plans at volume, measured again on 24-12-2026
`packages/domain/tests/spike/project-board-explain.ts`: 10,000 projects over four companies, the third run; the whole table is in [lists.md](../../04-architecture-appendix/lists.md#project-screens-at-volume).

| Read | `EXPLAIN (ANALYZE)` | Whole read |
|---|---|---|
| The facts, an Executive over four companies (8,600 going on or on hold) | 295 ms | 471 ms (Needs attention), 427 ms (Going on) |
| The facts, a Project Manager of one company | 114 ms | 188 ms |
| The facts, a Field Engineer's own | 8 ms | 22 ms |
| The facts, found by a village | 26 ms | 62 ms |
| One project's band | 2 ms | 12 ms |
| Papers missing, 8,100 projects, with the survey's photos | 38 ms | |
| Finished, a page and its count | 0.7 ms and 0.5 ms | 6 ms |
| Maintenance contracts | | 18 ms |
| The people of the filter; people on the project | 51 ms; 22 ms | |
| A project's papers | 0.2 ms | 12 ms |

The page draws its frame first and streams the tabs' counts, the filters and the list, as the early check asked.

#### Checks
The full security suite passed on `30e430d13`, in one unbroken run through the lock on an empty database. An earlier run on `65c13aa75` stopped at the db suite with one failure, this slice's: `phase4-sweep` asked `app.projects_missing_documents()` about a project whose site photo is filed, so it answered no row. `c30b0e0ca` names a project of the sweep with no photo, a change of the test's argument only.

| Check | Result |
|---|---|
| Whole typecheck; whole lint (`node tools/lint/run.mjs --format json`) | clean; 7 parts, 4,159 files, 0 errors, 0 warnings, an empty error log |
| Journeys, desktop light, desktop dark and phone, on a new database and a fresh seed, each picture taken anew: the eleven changed specs with `orchestrator`, `schedule`, `visits`, `error-words`, `phase6-reports`, `reports`, `help`, `dispatch`, `content-policy`, `leave-guard`, `uat` and `shell` | 490 passed, 33 skipped (each a case of `shell`, `help`, `content-policy` or `leave-guard` that is for another screen size), none failed, none tried twice |
| Unit tests of every workspace, forced, on `063bc9a19` | contracts 382, ui 253, tokens 218, copy-lint 20, db 242, tally-connector 148 and 1 skipped, voice 51, voice-agent 71, domain 4,477, web 3,247 and 1 skipped: all passed |
| `format:check`; `copy-lint`; `db:generate`; `db:docs`; `machines:docs`, on `063bc9a19` | clean; clean; nothing to change; both leave the tree as it is |
| `build`; `js-budget`, on `063bc9a19` | passed; 143 pages within budget |
| `check-doc-links.py` | one finding, not of this slice: `fu-label-files.md` names a branch, `status-23-12`, by a path |

After the journeys, which ran on `104b3c023`, only words and one test changed: two sentences of the help page of Subsidy approvals, one error sentence, documents, and the sweep's argument above.

**The 3 skipped tests of web** need the English OCR model, whose folder `OCR_LANG_PATH` names; it is empty in this VM's `.env`, and CI sets it, so they are left to run there. None is this slice's:
- `phase4-identity.test.ts`: "reads no eight digits of the number off a kept copy, a picture the model saw or a page printed";
- `customer-documents.test.ts`: "keeps a photo of an identity paper only masked, with its last four digits" and "keeps a scanned PDF of an identity paper only as its masked pages".

### 24-12-2026 (UTC), seat 15, lane 938: the fix round
In a cloud VM, in the same worktree, Postgres on 54332, the app on 3032. Every finding the lead marked is mended: S1 to S17, D1 to D9 and the five unused reads. D10 is only to be watched. Each mend has a test that was seen to fail with the mend taken out again, but for the two named under *Not proven by a failing test*.

**Where the branch stands.** `feat/vs-kit-rows` at `82286b6a1` is taken in by one merge commit (`1a6c0ab50`), and with it all of `main` and of `feat/vs-shell` as they stood at 14:00 UTC, so the branch is behind neither. This slice's migrations moved after `main`'s last, 0473: `0474_vs_projects_handed_in`, `0475_vs_projects_reads` and the new `0476_vs_projects_fix_round`. None of the thirteen taken in redefines a function of this slice. Neither was taken again afterwards, so that the code that was checked stands: `main` is at `50bb35da5` and `feat/vs-kit-rows` at `1ce98f083` now. What the kit's review changes in the rows comes with the next take.

| Finding | What it is now | Where |
|---|---|---|
| S1 | A day's box starts from the form's own value each time it is drawn, on all three forms with a day; the manager's box has a choice for a manager who is not among the names. A test walks every form of the slice and compares what its boxes show with what it sends | `answer-form`, `send-form`, `details-form`, `people-form`, `form-boxes.test.tsx` |
| S2, D5, S5 | `mayFile` on the papers: `documents.write` over the company, or the customer's owner, the same question the filing itself asks. Everybody else reads what is missing and that the Project Manager files it. "The engineer adds it from the site" is said of the site's photos alone, and only until the survey is sent in. The band and the lists offer *Check the papers* by the same rule | `project-papers.ts`, `project-facts.ts`, `papers-tab` |
| S3 | The ask names only papers a customer gives (`PAPER_GIVERS`), and its answer names what it left out (`leftOut`); the question says it before it is sent. With none of the customer's missing the button is *File it*, and the command refuses with a sentence of its own | `request.ts`, `waiting.ts`, `ask-papers` |
| S4 | Each later step keeps its last ask, with its day and what came of it, and its button goes for that day | `project-papers.ts` (`asks`), `papers-tab` |
| S6 | "Need you", "end soon" and the red counts are for who can act there; a reader has the plain number | `view-tabs`, `tabWaits()` in `screens/project-page.ts` |
| S7 | The project's two columns, the two halves of *By step* and a lane's own two columns follow the room they have, in rem | `[projectId]/page.tsx`, `lanes` |
| S8, D2 | *Portal details* and *People on the project* send what they were opened on (`shown`, optional). When any of it is another by then, nothing is saved, and the form says who changed what and offers the page as it is now | `subsidy-flow.ts`, `assign-project.ts`, `app.project_changed_by()`, `changed-meanwhile` |
| S9 | The lines on a phone are the kit's `CardList`, whose names are 44 px high; my own `phone-rows.tsx` is gone. The names in the section on hold have the same height | `board-list`, `finished-list`, `contracts-list`, `held-list` |
| S10 | The way to send an approval's papers is offered to who writes the project | `steps-tab` |
| S11 | A person's own words end with a full stop, unless they end with a mark of their own | `use-waiting-words` |
| S12 | `milestone_already_done`: "Somebody has already marked this step done." | `project-standard.ts`, `move-project.ts` |
| S13 | The count is of other projects | `project-staff.ts` |
| S14 | "The customer has not signed for this handover." and "The customer's signature could not be read just now." are two lines | `handover-tab` |
| S15 | A pack or a kit that takes long tells a reader to come back later; the first part of the send page is headed "The papers this approval needs" | `gate-pack`, `handover-tab`, `en.json` |
| S16 | After an act the lines read since the first page stay, and are read again behind it. Other filters make another list, which starts at its first line | `use-more-rows` |
| S17 | A step not needed has no tick: it keeps its number and says "Not needed", and it is not counted among the steps done. **The kit's `StepState` has no mark for it**, so the drawing's broken ring waits for one | `project-line` |
| D1 | The gate's answer takes the application's lock and writes its own day, with an audit row of its own, and nothing else | `subsidy-gates.ts` |
| D3, D9 | A visit kept for a step that is done, skipped or passed asks nothing | `waiting.ts`, `project-facts.ts` |
| D4, D9 | An order with goods still to send is `waiting` | `app.projects_goods()`, 0476 |
| D6 | "The sanctioned load is not entered yet" comes before the papers can be sent, with the way to enter it; the send page holds its button, and the answer page says so where there is none | `waiting.ts`, `send-form`, `answer-form` |
| D7 | The comment stands over `people` | `reads.ts` |
| D8 | No day of the flow before 13-02-2024, when the scheme began, and no answer dated before the day the papers were handed in | `subsidy-shared.ts`, `subsidy-gates.ts` |

**The five reads that only tests called are out**, with their contracts and `projects-explain.ts`. What their tests proved is asked now of the reads in their place: the list by state, kind, person and step, its pages, an engineer's own projects and the refusal in another company of `readProjectBoard`; the names to narrow by of `listProjectBoardPeople`; the register's order, pages, reminder day and count of `listContracts` and the tab; a project's asks and what waits of `readProjectPapers`. The sweep that asks every read as every principal now holds the board, the finished ones, the people, the papers and the contracts too, with a control that the engineer on a project does read them.

**Taken in from `main` with a change of behaviour here:** the question that ends a project (complete, cancel, the subsidy received) now also says whether the customer of a confirmed visit is told on WhatsApp or is to be called (`fu-visit-cancelled`). `main` had it in the two panels this slice replaced; it stands in the slice's own questions, with `main`'s tests asked of them.

#### Not proven by a failing test
- **S7:** journeys hold it, and with the old columns put back in the open page at 1280 px and twice the text both of their questions fail: the tabs were 79 px wide beside 544 (703 now), and the two halves of *By step* 312 px each, beside each other (703 now, one under the other).
- **S9:** a journey on a phone holds the 44 px; the review measured the old 22 px.
- **D7** is a comment.

#### For the lead
- **The kit:** a mark for a step not needed in `StepLine` (S17).
- **`feat/vs-settings-work`** holds the same `changed-meanwhile.ts` in the contracts and the same additions to `actions/result.ts` and `use-command.ts`; here they are word for word its own, beside `main`'s `conflicts`. Of its domain helper only `changedMeanwhile()` is here: take its whole file when the two meet.
- **The Orchestrator** may still propose an ask for papers that are not the customer's; the command then refuses it with its own sentence. Its file is an assistant's, so I left it.
- **A customer's photo of the site,** sent by itself after an ask, now waits for a person: the ask no longer names it, and a paper nobody asked for is never filed by the assistant alone.
- `projects.subsidy.gate.submit` itself still takes a feasibility with no load, as a test on `main` asserts; the rule and the pages ask for it first.
- **D8's first day** is the public one of the scheme, not a client's figure. An older application under another scheme would need it moved (`SURYA_GHAR_BEGAN`).
- `projects_entity_updated_idx` served the list that is gone. I found no other read of it here and left it: dropping an index is a migration of its own.
- **`/projects` stands at 192.0 of its 192 kB,** so the next change there passes the limit. Taking the kit in cost it 0.7 kB; I took out what the list never says or does at first (the band's sentences, the reading again after an act, the editors' step keys) and left the budget as it is. The largest part it did not choose is the kit's `filter-toggle.tsx`: it takes one look from `radio-field.tsx` and brings the whole of it, about 0.7 kB, and with the tick box beside it 1 kB. The two looks in a file of their own would give it back.

#### The Linux pictures, for the prep
As the list of the report before, with these changes:
- **To delete** (three each): `project-documents`, `subsidy-tab`, `subsidy-return-dialog`, `discom-packs-card`, `cmc-register`.
- **To make:** `projects-attention`, `projects-steps`, `projects-finished`, `projects-contracts`, `projects-nothing-found`, `project-people`, `project-papers`, `project-answer`, `project-answer-returned`, `project-send`, `subsidy-steps`, `subsidy-sent-back`.
- **To make again:** `project-page`, `project-page-engineer`, `projects-engineer`, `project-hold-dialog`, `project-cancel-visits-dialog`, `project-handover`, `project-handover-before`, `qc-form`, `qc-waiting`, `qc-engineer`, `costs-form`, `costs-tab`, `job-costs-tab`, `field-survey`, `field-signature`, `documents-to-check`.
- **Compared by pixel with mine:** `account-projects`, `project-start-dialog`, `field-notice-visit`, `schedule-time-away`, `schedule-visit-clash`, `visit-book-from-free-times`, `visit-cancel-customer-told` and `visit-cancel-customer-not-told` are as they were, but for the edges of letters. The others of the journeys I ran that are not named here (`checklists`, `project-steps`, `job-costs-list`, `dispatch-*`, `orchestrator-*` and the like) differ by 2,000 to 32,000 pixels without a change of mine in them; they are of the shell and the kit this branch stands on, and I did not look for the cause of each.

#### Scores, on the ten points

| Point | The five lists | A project and its tabs | The four form pages |
|---|---|---|---|
| 1 Tokens and parts | 10 | 10 | 10 |
| 2 The one layout | 10 | 9 | 10 |
| 3 One place for actions | 10 | 10 | 10 |
| 4 The way in and back | 9 | 9 | 10 |
| 5 Words and states | 10 | 9 | 10 |
| 6 Accessibility | 9 | 9 | 9 |
| 7 Weight | 8 | 9 | 9 |
| 8 Journeys and pictures | 9 | 9 | 9 |
| 9 The drawing | 9 | 9 | 9 |
| 10 The eye | 9 | 9 | 9 |

What keeps them from 10: the weight of `/projects`, at its limit; a mark for a step not needed, which the kit has not (points 5 and 9 of a project); a rooftop's ten stages, which fold into the short line on a 1280 px window (point 2); no screen reader and no real phone tried (point 6); the Linux pictures not made yet (point 8). The others are my own judgement of my own work, for seat 2 to say otherwise.

#### Checks

| Check | Result |
|---|---|
| Whole typecheck and whole lint; unit tests of every workspace, forced, on `48a73644f` | clean; contracts 382, ui 271, tokens 218, copy-lint 20, db 249, tally-connector 151 and 1 skipped, voice 51, voice-agent 72, domain 4,510, web 3,547 and 1 skipped: all passed |
| `build`; `js-budget`, on `48a73644f` | passed; every page within its budget |
| `format:check`; `copy-lint`; `db:generate`; `db:docs`; `machines:docs` | clean; clean; nothing to change; both leave the tree as it is |
| Journeys on that build, on a new database, one project at a time, each picture taken anew: the eleven changed specs with `documents`, `orchestrator`, `schedule`, `visits`, `error-words`, `phase6-reports`, `reports`, `help`, `dispatch`, `content-policy`, `leave-guard`, `uat` and `shell` | desktop light 183 passed, 12 skipped, 1 failed; desktop dark 181, 14 skipped, the same 1 failed; phone 186 passed, 10 skipped. The one was `main`'s own journey of a cancelled visit, which looked for the old heading of a project; mended before the phone's run, and `project-visits` and `projects` then ran again in both desktops on fresh seeds: 52 passed |
| Migrations 0474 to 0476 on an empty database, with everything of `main` before them | applied |
| Real Postgres after the merge, on the database the journeys had used: db `grants`, `enum-sync`, `phase4-sweep`, `projects`, `subsidy`, `documents`, `schedule`, `app-reader`, `fail-closed`, `write-policies` and their neighbours | 1,351 passed |
| The whole domain and web suites on real Postgres, on `9ce9f0909` and the same used database | domain 3,703 passed; web 973 passed, 3 skipped for the English OCR model that this VM has not, the same three as before |
| `project-board-explain.ts`, again | as in [lists](../../04-architecture-appendix/lists.md#project-screens-at-volume), each within 10 % or 10 ms |
| `check-doc-links.py` | one finding, not of this slice: `fu-label-files.md` names a branch, `status-23-12`, by a path |
| `pnpm test:security`, whole and unbroken, on an empty database, on `b3d3a1dc4` | db 3,970, domain 3,703, web 973 passed and 3 skipped, as above; none failed (38 minutes) |

After `48a73644f` only two tests and documents changed, and after `b3d3a1dc4` this report alone: the journey above, and the names `main` had given the project suite's engineers, which one test of mine still held.

### First review, the screens (seat 2)
24-12-2026 (UTC), lane 905. **Two high findings block the merge; seven medium and eight low do not.** The code judged is `cb4996161`, the slice's own changes against `feat/vs-shell`.

**Who looked at what.** Seat 2 (another agent, not me) built this slice's early check on 23-12 (lane 732: the migrations, the commands and the reads), and seat 15 built the screens. I judged both alike. Data, rights and volume are seat 7's review.

**How.** The production build on port 3032 against this slot's own database, signed in through the journeys' own set-up, with 31 made-up projects beside the seed's. Customers, orders, projects and filed papers were written as the table owner, as the journeys' seeds do; steps, visits, holds, endings and approvals went through the real commands. "Seen" means done in the browser.

| # | Severity | Where | What is wrong, and the case that shows it | Fix | How I know |
|---|---|---|---|---|---|
| S1 | **High** | `apps/web/src/components/projects/answer-form.tsx:192` | *Record the answer* can store another day than the one on the screen. A General Manager types 15-12-2026, presses *Sent back*, then *Approved* again: the box is drawn afresh with today, 24-12-2026, while the form still holds 15-12-2026. *Record the approval* stored 15-12-2026 | Start the box from the form's own value (`values.day`), or set the day back to today when the answer changes; a test of the switch | Confirmed, seen, and read back from the table |
| S2 | **High** | `apps/web/src/screens/project-page.ts:65`, `components/projects/papers-tab.tsx` (`fileButton`) | A Field Engineer on a project who presses *File it* or *File another paper* gets "Something went wrong on our side", with a reference, every time, and the server logs an error. The line above the button says "The engineer adds it from the site". Same cause as D5 of seat 7's review, which ranks it medium; I rank it higher for what the engineer meets on every project | Offer filing only to `documents.write` over the company or to the customer's owner. Whether an engineer should file from here is the lead's to say | Confirmed, seen as the engineer; the server's error is 42501 from `documents_missing` |
| S3 | Medium | `papers-tab.tsx:40` (`GIVERS`) and `:92` (`ask`), `project-band.tsx:101`, `row-action.tsx:62`; the list comes from `commands/documents/request.ts:92` | The customer is asked on WhatsApp for papers the customer does not give. At *Feasibility* the page's main button says "Vimla Devi gets one WhatsApp message now, for: Sanctioned load letter", a paper the tab itself says "comes from the electricity company". The same at *Commissioning* (the report) and for site photos | Ask only for the customer's papers; where none of them is missing, lead to *File it*. It changes the command's list, so the lead decides | Confirmed, seen up to the question; the command's list is read |
| S4 | Medium | `papers-tab.tsx` (later steps), `packages/domain/src/queries/projects/project-papers.ts:193` | An ask for a later step leaves no trace. After asking for the commissioning report the tab shows no day and no outcome, and the button stays; the second press is refused with "You already asked". The old Documents tab showed each step's last ask | Give each later step its last ask, as the current step has | Confirmed, seen; the old tab read on `feat/vs-shell` |
| S5 | Medium | `papers-tab.tsx:146` | "2 papers of this project wait to be checked", with *Check*, is shown to everybody. Accounts press it and get "We couldn't find this screen". The band above it does it right: "A project manager does this" | The button only for who may open the queue | Confirmed, seen |
| S6 | Medium | `components/projects/view-tabs.tsx:10` | Accounts, who can do nothing here, see a red 72 on *Needs attention*, read out as "72 need you" | The plain count for who only reads | Confirmed, seen |
| S7 | Medium | `app/(bos)/projects/[entityId]/[projectId]/page.tsx:210`, `lanes.tsx:33` and `:79` | With text at twice its size at 1280 px, the project page's first column is so narrow that words stand one letter a line and buttons run into the column beside it; *By step* does the same at 1280 and 1440 px. The breakpoints are in pixels, so the browser's own text size does it too. Zooming the page is a way round. The report above says this was looked at | Let the columns follow their own width (`@container`), as the line of steps does | Confirmed, seen both ways |
| S8 | Medium, older than this slice | `people-form.tsx`, with `projects.project.assign` | Two people on one project's people: the General Manager adds Ravi and saves; the Project Manager, whose page was open before, adds another and saves. Both are told it is saved, and Ravi is off the project. *Portal details* does the same: a new portal number went back to the old one (D2 of seat 7's review) | Send what the person saw, and refuse when it has changed, as `seenVisits` does | Confirmed, seen for both |
| S9 | Medium | `project-name.tsx:53` | On a phone the only way from a line to its project, where the line's button is another act, is a name 22 px high; the house rule is 44 px. The lines of Orders have the same fault (19 px) | Make the name's place 44 px high, best in the shared part | Confirmed, measured |
| S10 | Low | `steps-tab.tsx:280` and `:292` | *Open the papers* is offered to who only reads; Accounts land on *What was sent*, where that approval is not | No button for who may not send | Confirmed, seen |
| S11 | Low | `use-waiting-words.ts:138` and `:199` | The reason and the next sentence run together: "... the name on the application It has waited for 24 days." | End the reason with a full stop when it has none | Confirmed, seen |
| S12 | Low | `state-machines/machines/project-standard.ts:53`, `en.json:189` | Two people mark one step done at once: the second is told "Finish the earlier steps of this project first", though the step is done. Nothing is written twice | A reason of its own for a step already done | Confirmed, seen |
| S13 | Low | `people-form.tsx:114`, `queries/projects/project-staff.ts:57` | "On 1 project" counts this project, while the others read "on no other project" | Leave this project out of the count | Confirmed, seen |
| S14 | Low | `handover-tab.tsx:108` | A finished project whose customer has not signed says nothing of it, and a signature that could not be read looks the same | One line for "not signed", another for "could not be read" | Not signed: confirmed, seen. The failed read: read only |
| S15 | Low | `gate-pack.tsx:131`, `en.json:11800` | A reader is told to "Prepare it again" with no button for it; "1. The papers are complete" stands above "0 of 1 filed" | Words for who only reads; a heading that is true in both cases | Confirmed, seen |
| S16 | Low | `use-more-rows.ts:25` | After an act on a line the list starts again at its first page, and the person loses their place | Keep as many lines as were shown | Read only |
| S17 | Low | the line of steps of a rooftop | *Load increase*, not needed, carries the same tick as a step that was done; the drawing gives it a broken ring. The table of differences does not name it | A mark of its own in the kit, or name the difference | Confirmed, seen |

**Not this slice's:**
- At 400 px with twice the text every page looked at is 4 px too wide: the count on the bell, the shell's.
- With no signal, a press on a tab ends on the browser's own error page. That is how the app's links behave; other areas were not tried.
- A person who manages one company and is an engineer in another sees, under *All companies*, only their own projects, and *By step* is gone, with no word why. The grants are read that way for the whole app.

#### Checked and found right
- **What is stored is what is shown.** 25 project pages against the tables and the commands that wrote them: the state, each step and its day, what it waits for, the days waited, the visits, the days handed in, the load and the papers. The tabs' counts against the tables for company 1. A visit whose time has passed, confirmed or not, is said in words.
- **Order.** Only the first open step can be marked done. With a paper missing it is refused in the question, and nothing is written.
- **On hold, cancelled, finished, nobody named, no phone, the longest number, a load increase:** each says what it is, with its reason and the right button. A manager with an old page is refused after somebody else put the project on hold.
- **What the browser is sent**, every answer of the pages opened searched for marked values, for Executive, General Manager, Project Manager, Accounts and Field Engineer: a charge only to Executive and Accounts, and only on *Costs*; the last four digits of an identity paper only to Executive, Accounts and Project Manager, and only on *Papers*; the phone number to none of Accounts and the engineer.
- **Roles.** *Costs* by its address, another company's project, and an engineer's or a converter's reach outside their own are all "not here". A Team Lead has no Projects at all.
- **Keyboard:** a sensible order, a ring on every stop, focus into each question and back to its button.
- **No signal:** the question stays open, nothing is saved, the typed words stay; *Load more* says why and works again afterwards. *Load more* held back while a filter was changed mixed nothing.
- **axe** on 18 pages as General Manager, at 400 px light and dark and at 1440 px dark: nothing. No page wider than the screen at 320 or 400 px at normal text size.
- **Run by me:** 76 unit tests (`components/projects`, the two screens' tests, `waiting.test.ts`) and the page budgets, all passing. `/projects` stands at 191.5 of 192 kB.

#### Not checked
- **No journey was run,** and no picture compared. I read the changed lines of `projects`, `project-handover`, `qc-costs` and `subsidy`; not those of `discom-packs`, `project-visits`, `job-costs`, `document-collection`, `dispatch-gates`, `field-jobs` and `field-notices`.
- **A loan that waits:** these screens say nothing of a loan, and I made no such case.
- A survey with photos, a check's photos, a signature and a kit's file were not opened on screen. My rooftops went no further than *Material*; the later stages were seen only as lines of the lists.
- No screen reader, no real phone, no Lighthouse; no lint, typecheck or security suite. The help pages were not read.

#### Scores, on the ten points

| Point | The five lists | A project and its tabs | The four form pages |
|---|---|---|---|
| 1 Tokens and parts | 10 | 9 | 10 |
| 2 The one layout | 9 | 8 | 10 |
| 3 One place for actions | 9 | 7 | 9 |
| 4 The way in and back | 8 | 8 | 10 |
| 5 Words and states | 8 | 7 | 7 |
| 6 Accessibility | 7 | 7 | 9 |
| 7 Weight | 8 | 9 | 9 |
| 8 Journeys and pictures (read, not run) | 9 | 8 | 8 |
| 9 The drawing | 9 | 9 | 9 |
| 10 The eye | 9 | 9 | 9 |

What keeps the lowest from 10: S2, S3 and S5 (actions and words of a project), S1 (the forms), S7 and S9 (accessibility). At normal text size the pages look right in light, dark and on a phone.

#### Verdict
**Not yet.** Mend S1 and S2, both small, and look at them again. S3 to S7 are best taken in the same round; the rest can follow.

### Second review, data and rights (seat 7)
24-12-2026 (UTC), lane 918, by data and not by eye. **No critical or high finding. Six medium and four low.** The code tested is `8c8cdcc08`; what I took in from seat 2 while I worked was documents only.

**What I judged.** The branch leaves `feat/vs-shell` at `df57628ea`, which is also the merge base of the two, so `git diff df57628ea 8c8cdcc08` is this slice alone: 180 files, and the migrations `0461_vs_projects_handed_in` and `0462_vs_projects_reads`.

**How.** On this slot's own Postgres (54332), migrated and seeded through the lock, with my own scripts against the domain's commands and reads and made-up rows. "Tried" means run there and seen; "read" means read in the code only. I did not run the full security suite again: the report above has it passing on `30e430d13`, and I judged that my own probes would tell more than a second run.

| # | Severity | Where | What is wrong, and how it fails | Fix | How I know |
|---|---|---|---|---|---|
| D1 | Medium, a small fix: mend before the merge | `packages/domain/src/commands/projects/subsidy-gates.ts`, `recordAnswer()` (line 187) | It reads the application without a lock, then hands every field to `projects.subsidy.application.update`, which writes them all. A Project Manager saves a new consumer number and portal number while a General Manager records the approval with its day: both are told it is saved, and the old numbers are back, under the approver's audit row. The consumer number goes into the pack for the electricity company | Lock the application row before `readApplication()`, or write the answer's own fields only | Confirmed, tried: 1111… to 2222… and `NP-OLD` to `NP-NEW` were both undone. The same race with no day given keeps the new numbers |
| D2 | Medium | `apps/web/src/components/projects/details-form.tsx` (lines 56 and 97) with `updateSubsidyApplication` | *Portal details* sends every field as it stood when the page opened. Opened before an answer is recorded and saved after it, it takes the approval's day off again and says it is saved. The command replaced everything before this slice; the slice now writes that day from another page | Send only the fields changed, or refuse when the application changed since the page opened | Confirmed, tried with the form's input: `feasibility_approved_on` went from 2026-12-20 to empty |
| D3 | Medium | `packages/domain/src/projects/waiting.ts`, the `visit_to_confirm` rule (line 247) | It takes any kept visit of the project, whatever step it is for (`forStep` is not asked). A visit kept for *Install*, the step then marked done: the project says "confirm the visit" at *Handover*, and still at *Close out*. Confirming is refused (`slot_step_closed`), and what the step really needs stays hidden until the visit is cancelled or its time passes | Leave out visits whose step is done, skipped or passed | Confirmed, tried through the commands |
| D4 | Medium | `0462_vs_projects_reads.sql`, `app.projects_goods()` (lines 172 to 181) | It looks at the dispatches made so far, never at whether the order still has goods to send. An order sent in two loads reads `arrived` once the first is delivered and the second is not yet made, so the project says the step is ready to be marked done, and marking it done is accepted | Answer `waiting` while the order is `partially_dispatched` | Confirmed, tried with rows: order `partially_dispatched`, one delivery delivered, the band `step_ready` with `complete`. That a part delivery sets that state is read, in `dispatch.ts` |
| D5 | Medium | `apps/web/src/screens/project-page.ts` line 65 (`files`), `papers-tab.tsx`, and `file_papers` in `waiting.ts` (line 229) | `documents.write` at `own` scope means the customer's owner, not whoever is on the project. A Field Engineer on a project gets *File it* on each paper, *File another paper* and *Check the papers*; the first two fail at their first read, and the third leads to a filing that is refused | Offer them for `documents.write` over the company, or to the customer's owner | Confirmed, tried: the reads behind *File it* and `documents.intake.file` both end in 42501 for an engineer on the project. The buttons are read, not seen |
| D6 | Medium | `answer-form.tsx` (line 203), `send/page.tsx`, `waiting.ts` | Feasibility's papers can be sent with no load recorded. The answer page then asks for the load, and refuses any load typed (`sanctioned_load_under_review`) and none (`sanctioned_load_missing`). The only way on is to record a return that never happened, add the load and send again. The commands' rules are older; the page that invites it is new | Ask for the load before feasibility is sent, or have the answer page say so when there is none | Confirmed, tried on the commands; the page is read |
| D7 | Low | `packages/contracts/src/projects/reads.ts`, `ProjectViewDto` | The comment about the people now stands over `mapPoint`, and `people` has none | Move one line | Confirmed, read |
| D8 | Low | `projects.subsidy.gate.submit` | The day handed in has no earliest day: `0001-01-01` is kept. An answer's day before the day handed in is kept too, which the report above names as an assumption | A sensible earliest day | Confirmed, tried |
| D9 | Low | `packages/domain/tests/queries/project-board.test.ts` | No case has a visit kept for a closed step, or an order partly delivered, so D3 and D4 pass it | Add the two with the fixes | Confirmed, read |
| D10 | Low | `readProjectBoard()` | Every list, tab count and lane reads every project going on. At 8,700 of them an Executive's whole read is near half a second | Watch it. `lists.md` already says where it passes 200 ms | Confirmed, tried |

#### Checked and found sound
All tried on the database, unless it says read.

- **The two migrations.** `app.subsidy_gates_guard()` and `app.project_search_ids()` differ from their last versions only by the day handed in and by the village (read, as a diff). A direct update of the day by a Project Manager on a sent gate is refused; by Accounts and by an engineer not on the project it changes no row.
- **The two new definers.** Execute is held by `app_user` and `app_reader` only. With no context, for a role without `projects.read`, for four agents (triage, concierge, copilot, sizing) and for `system:workers` and `system:tally_connector` they refuse. The two agents that hold `projects.read` (orchestrator, chief) and a voice session get what their own scope reads, and are refused the search, which is for people. A Project Manager with no company, or with another, gets no row. An engineer and a Tele-Caller (Lead Calling) get their own projects only.
- **Every new read, by each of the eleven roles**, in company 1, in company 2 and in both, and by one person who is a manager in one and an engineer in the other, on the reading pool: 8,157 comparisons with the tables asked directly, none different. They hold the five views, each tab's count against its whole list, the lanes, the filters, the contracts, the band against its line, the papers and the staff. A first run differed 51 times, all by the likeness of my own made-up customer names to the village searched for; I renamed those customers and ran it again. The five roles without `projects.read` are refused by all eight reads.
- **Two people at once.** Two approvals, or an approval and a return: one wins, the other is refused. Two sign-offs that close the step, six times: one wins, the step is done once, with two audit rows. A sign-off against a return, six times: one wins and the step stays open. A sign-off against a hold or a cancellation, six times in all: the check is signed, the step stays open, and the answer says it was the project.
- **A repeated press.** The same key at once and later gives the same answer with nothing written twice; the same key with another day, or from another person, is refused. A step closed twice: one, then a refusal.
- **An approval of a load nobody sent.** On a gate never sent, and with another load than the one sent: refused, nothing written. The sender's own approval is refused.
- **Whose papers and photos open**, by the document's id and by its file's id, for ten people. Of these ten an identity paper opens for the Project Manager and Accounts only; a General Manager sees that it is filed, by name alone. An engineer or a Tele-Caller (Lead Calling) who is on the project but does not own the customer opens none; the customer's owner opens the ordinary ones. An engineer not on the project, HR, the store and another company's manager open nothing. A survey photo, a check's photo and a signature open for whoever took them and for the company's readers, not for another engineer on the same project. That `openFile` refuses every customer document is read.
- **What a Field Engineer's answers hold**: every field of the project, band, papers, subsidy, survey, signature, checks and handover reads. No phone, cost, price or value; a paper they may not open is only its name, with no number, file or date. Beyond their screen there are only ids. My rows held no survey, so that answer was empty.
- **Each line's own button**, pressed as eight people in changes taken back. Besides D3, D5 and D6, the refusals came from my rows (no WhatsApp template, visits that overlap, a rooftop on hold, an order with no solar modules).
- **The pages by address** (read): `answer`, `send`, `details` and `people` each ask the reader's rights before they show a form, a project not the reader's is not found, and `?tab=costs` is not found without the costs' permission.

#### The plans at volume, once
`project-board-explain.ts`, 10,000 projects over four companies beside my own 318, the third run of each, on this VM while other lanes worked.

| Read | `EXPLAIN (ANALYZE)` | Whole read |
|---|---|---|
| The facts, an Executive over four companies (8,760 rows) | 288 ms | 495 ms (Needs attention), 444 ms (Going on) |
| The facts, a Project Manager of one company (3,486) | 110 ms | 179 ms |
| The facts, a Field Engineer's own (12) | 7 ms | 28 ms |
| Found by a village | 27 ms | 76 ms |
| One project's band | 2 ms | 10 ms |
| `app.projects_missing_documents()`, `app.projects_goods()`, 8,219 projects | 36 ms, 12 ms | |
| Finished, a page and its count | 0.9 ms, 0.3 ms | 8 ms |
| Maintenance contracts | | 19 ms |
| The people of the filter; people on the project | 50 ms; 26 ms | |
| A project's papers | 0.2 ms | 15 ms |
| The search by village | 14 ms | |

#### Not checked
- **No journey was run:** I cannot sign in here. I read the changed lines of `subsidy`, `qc-costs`, `discom-packs`, `project-visits`, `project-handover`, `job-costs` and `document-collection`, and only searched `projects`. Of the changed specs, `dispatch-gates`, `field-jobs` and `field-notices` were neither run nor read.
- No screen, picture, wording, dark theme or phone width, which are seat 2's; no server action through a signed-in session, and no file's short-lived address.
- No typecheck, lint, unit test, build, page budget or security suite of my own.
- The packs for the electricity company, the handover kit and the job cost sheet: their file rules are read, not tried.

### 24-12-2026 (UTC), seat 14 (lane 1006): check of the fixes
**It may go to its prep. No critical or high finding is left: S1 to S17 and D1 to D9 are mended.** Two medium and six low ones are new or were left over. C1 and C2 are small and best mended before the merge. I built and reviewed nothing of this slice before. The code judged is `cd4712a2f`.

**How.** The production build on port 3031 against this slot's own database (54331), signed in through the journeys' own set-up, with 17 made-up projects and 220 lines for the long lists beside the seed's. The data part ran with my own scripts, two people on two connections. "Seen" is done in the browser, "tried" is run on the database, "read" is read only.

| # | Severity | Where | What is wrong, and the case that shows it | Fix | How I know |
|---|---|---|---|---|---|
| C1 | **Medium** | `apps/web/src/components/projects/papers-tab.tsx` (`canFile`), `packages/domain/src/queries/projects/project-papers.ts` (`mayFilePapers`) | *File it* is offered on an identity or bank paper to whoever files papers, but filing one needs `documents.sensitive.read` as well. A General Manager on any rooftop at its survey presses *File it* beside *Identity proof*: the dialog opens with no kind to choose, so no file can be chosen, and nothing says why. An engineer who owns the customer meets the same. It is what is left of S2 | On those papers offer the button only to who also holds that permission; everybody else reads "A project manager files it." | Seen as both; the command's refusal tried, 30 of 30 |
| C2 | **Medium** | `packages/domain/src/command/changed-meanwhile.ts`; `requireAsShown()` in `commands/projects/assign-project.ts` | The refusal of both forms can name a person the company has nothing to do with: one whose roles were taken away, and one who now works in another company alone. The names of the people added and taken off are held by no rule either. Names only, to somebody who already writes the project; no other value | See *The helper of vs-settings-work* below | Tried, each case |
| C3 | Low | `updateSubsidyApplication` with `requirePastDay()` | A day before 13-02-2024 already stored stops every other change of *Portal details*: a new consumer number is refused for the old day. The gates do not mind: an old day of handing in is approved | Check only the days that change, as the database's own guard does | Tried |
| C4 | Low | `recordAnswer()` with `app.subsidy_applications_guard()` | A role that may approve but does not write projects cannot record an approval: the page always sends a day, and the database refuses the day. No role of the seed is so; an Executive can make one. It was so before the fixes too | Let the approval's own day pass for its approver, or say so on the page | Tried |
| C5 | Low, older than this slice | `moveGate()` | While feasibility's papers are being sent, the load can still be changed or taken out. Held one after the other: sent with 5 kW, stored 7 kW, or none, which is D6's dead end | Lock the application when a gate is sent | Tried |
| C6 | Low | `updateSubsidyApplication`; `docs/07-security.md` | An answer dated before the hand-in is refused on *Record the answer*, but *Portal details* takes it, and the approval then stands on that day. SECURITY says such a day is refused | The same check there, or the sentence made narrower | Tried |
| C7 | Low | `en.json`, `projects.people.about` | The count is of other projects now, but reads "on 1 project" beside "on no other project" | "on # other project", "on # other projects" | Seen in the sentence, read in the count |
| C8 | Low | `packages/domain/src/projects/waiting.ts` | Once the customer is asked for theirs, the project is the others' turn for the day, though a paper of our own, such as the site photos, is missing too. It leaves *Needs attention* until tomorrow | Keep it ours while a paper that is not the customer's is missing | Tried and read; it follows the brief's table, so the lead decides |

#### S1 to S17, each by the way it was found

| | Result |
|---|---|
| S1 | Mended, seen. 15-12-2026 typed, *Sent back*, *Approved* again: the box shows it and the table holds it. A day half typed is asked for again; one before the hand-in, before the scheme or after today is refused at its box |
| S2 | Mended but for C1, seen as the Field Engineer on four projects. On one they are on: no button, and who files it. No server error |
| S3 | Mended, seen. *Feasibility* leads to *File it*; the question names the customer's papers and those it leaves out |
| S4 | Mended, seen. The later step says its day and "Sent on WhatsApp", and its button is gone |
| S5, S6, S10 | Mended, seen as Accounts: no *Check*, plain counts, no way to send. The General Manager keeps the red ones |
| S7 | Mended, measured on 13 pages at 1280 and 1440 px, by the root size and by the browser's own text size: no word broken into letters, no button over another, nothing cut |
| S8 | Mended, seen for both forms, with the approval of a third save between: who, what, and *Show how it is now* |
| S9 | Mended, measured: at 320 and 400 px no link or button of the lists is under 44 px high (names 46 px) |
| S11, S12, S13, S14 | Mended, seen (S13 but for C7). A signature that could not be read: read, with its unit test |
| S15 | Mended, seen, with the pack held back in the table |
| S16 | Mended, seen. *Resume* on a line at the end of 91, after two *Load more*, on a computer and a phone: 151 and 90 lines stay, none twice, the page stays where it was, and Tab goes on at the next line. Another search starts at the first line |
| S17 | Mended, seen: a number and "Not needed", no tick. The drawing's broken ring waits for the kit |

#### D1 to D9
- **D1, D2:** 320 rounds of an answer against *Portal details* (two approvals; with and without a day; with and without `shown`), then all four orders held one after the other. With `shown`, 160 rounds: nothing lost, and the refusal names the right person and field. Details against details, 50 rounds: always one.
- **People:** two managers, 50 rounds: never both, but where one changed nothing. A visit booked against people saved from an older page, 30 rounds: the engineer the visit adds is never taken off.
- **D3:** a visit kept for the step while two people close it and confirm it, 30 rounds: the closed step asks nothing.
- **D3 to D6 beside the tables:** 11,042 answers of the lists, the bands and the papers compared with a rule of my own over the tables, for seven people and on both pools, with orders sent in parts, visits on closed steps and rooftops without a load: none different. With the old `app.projects_goods()` put back for a moment the same script finds 18.
- **D5:** an engineer's filing, 30 rounds: refused where the page offers none, saved where they own the customer, also beside a manager who files at the same moment.
- **D6:** seen. The band and the send page ask for the load, the button is closed, and the answer page offers only the return.
- **D7 to D9:** read. The comment, the first day and the two tests are there.

#### What the fixes brought
- **0476.** `app.projects_goods()` differs from 0475 by the order's state alone. Both functions are definers with an empty `search_path`; `app.project_changed_by()` is executable by `app_user` alone. Of the 19 roles and principals it answers only people who write that project, in no other company, for the two forms' own fields and as ids: no way into the audit trail. `main` redefines none of this slice's functions.
- **`shown` is optional.** Both forms send it and nothing else calls the two commands: not the field app, `/api/v1`, an import or an agent. A call without it still overwrites silently: an approval's day was lost in 26 of 80 rounds. Making it required is a small follow-up.
- **`leftOut`** is right in the answer; the page says it from the project's own read. The Orchestrator may still suggest an ask that is then refused (the fix round says so).
- **The five reads:** each case of the removed tests stands in the new ones, with who sees what. Only two things are gone with the reads themselves: the order by last change, and the list of steps to choose from.
- **The merge of `feat/vs-kit-rows`:** the phone's lines are the kit's, and the end of a project says whether its customer is told. On a phone the badge touches the line above it, which is the kit's.
- **`/projects`** builds at 192.0 of 192 kB and passes. The prep's take of `main` may tip it over: measure it first, and take the two looks out of the kit's `filter-toggle.tsx` rather than raise the limit.
- **Eleven mends taken out one at a time** (S1, S5, S6, S12, S16, D2 twice, D3 twice, D5, and the application's lock of D1): for ten of them their own tests fail. Without the lock nothing fails: the answer now writes its one field, so the lock is a second safeguard, not what mends D1.

#### The helper of vs-settings-work
This branch holds an early copy of `changed-meanwhile.ts`. The later one names only a person with a role in a company of the request (one turned off keeps theirs); anybody else is "Someone else". Tried here, on both forms:

| Who changed it | This branch says | It should say |
|---|---|---|
| A colleague; an Executive of every company; a person turned off | the name | the name |
| A person whose roles were taken away | the name | "Someone else" |
| A person with a role in another company alone | the name | "Someone else" |
| The platform | "Someone else" | the same |

**The merge must keep** the whole file of `feat/vs-settings-work`, and `projectChangedBy()` of this branch, which its `lastChangers()` cannot replace: a Project Manager does not read the audit trail. It must also hold the names in `requireAsShown()` to the same rule, since the helper does not see them. A test for the two cases that go wrong is missing.

#### For the prep
- `main` has its own 0474, 0475 and 0476 since #489: this slice's three move after them.
- At 400 px with twice the text every page is still 4 px too wide, by the shell's bell.

#### Scores, on the ten points
Seat 2's score, then mine.

| Point | The five lists | A project and its tabs | The four form pages |
|---|---|---|---|
| 1 Tokens and parts | 10, 10 | 9, 10 | 10, 10 |
| 2 The one layout | 9, 9 | 8, 9 | 10, 10 |
| 3 One place for actions | 9, 10 | 7, 8 | 9, 10 |
| 4 The way in and back | 8, 9 | 8, 9 | 10, 10 |
| 5 Words and states | 8, 9 | 7, 9 | 7, 9 |
| 6 Accessibility | 7, 9 | 7, 9 | 9, 9 |
| 7 Weight | 8, 8 | 9, 9 | 9, 9 |
| 8 Journeys and pictures (read, not run) | 9, 9 | 8, 9 | 8, 9 |
| 9 The drawing | 9, 9 | 9, 9 | 9, 9 |
| 10 The eye | 9, 9 | 9, 9 | 9, 9 |

What keeps them from 10: C1 (3, a project); C2, C6 and C7 (5); the filters on two lines (2, lists) and the ten stages folded at 1280 px (2, a project); C8 (5, lists); no screen reader and no real phone (6); 192.0 of 192 kB (7); no Linux pictures yet (8); the mark for a step not needed, and the differences the first report names (9).

#### Not checked
- No journey run and no picture compared; the full security suite not repeated. I ran the db `projects` suite and five domain ones on this database: 98 and 143 passed.
- Dark theme, axe and a page with no signal, which seat 2 found right before the fixes; the *By step* counts of a person with two roles.
- A signature that could not be read, on screen; a loan that waits; the later stages of a rooftop on their own page; the plans at volume (about 0.1 s for an Executive over 2,200 going on, here).
