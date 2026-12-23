# Reports, the Agent Inbox, Ask, Talk and knowledge (vs-insight)

| | |
|---|---|
| Branch | `feat/vs-insight` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B, both parts ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): new reads under the caller's rights, no new write (lead to confirm) |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 14, Opus 5.6 at high, 23-12-2026 |
| State | brief drafted |
| Next step | the lead reads and edits the brief, settles its eight questions (the eighth is the owner's) and cuts Part 2 into a run file of its own |

## Brief
The owner approved the design on 23-12-2026. This slice brings Reports, Targets, the Agent Inbox, Ask, Talk to Shakti, Files and the Playbook to it. Read `visual-build.md` first (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`): its rules of the language, its 10/10 checklist and what a visual slice may change bind every point here and are not repeated. Then the drawing's `pages/insight.js`, `pages/insight.css` and `pages/rest.js` (its Talk, recording and Add a file pages) with the reports of the lanes `insight` and `rest`, and the audit's `home` and `public-knowledge` in `docs/14-reviews/2026-12-ux-audit/`; the codes in brackets are its findings (`home` F, `public-knowledge` PK). A choice marked "(lead to confirm)" is the drafter's, not the owner's.

**It is two slices.** It is more than a day of building, and its halves share no file, so it is cut in two (lead to confirm):

| Part | Branch | Holds | Points |
|---|---|---|---|
| 1 | `feat/vs-insight`, this file | the figures: Reports and Targets | 1 to 9 |
| 2 | `feat/vs-assistants`, a run file of its own cut from this one | the helpers: the Agent Inbox, Ask, Talk to Shakti, Files, the Playbook | 10 to 21 |

They may be built at the same time, by two seats. Part 2 is the longer. If it must be cut once more, the line is between points 17 and 18: Files and the Playbook own `components/knowledge` and nothing else of it.

**Needs, both parts:** `vs-kit` and `vs-shell` on `main`, then fu-page-weight (it lowers the limits of every page here and moves shared values into `screens/contract-values-by-area/`).
- **Part 1:** fu-sales-assistants (it changes the quotes report, `report-screen.tsx` and `reports/library.ts`), fu-finance-speed (the job cost reads), fu-stock-truth (the stock reads).
- **Part 2:** fu-inbox-knowledge whole (on 23-12-2026 only its points 1 and 2 were built, and points 11, 15 and 18 here stand on its points 3 to 6), fu-voice-fallbacks (its screens too), fu-files-guides, and fu-projects-truth for the journeys of the Project Orchestrator's cards.

**What stays as it is:** who may see, decide or download what; what each figure means; every command, its grants and its audit row; every prompt, tool, eval set and model choice of an agent. Where the drawing would need one of these changed, the point says what to do instead.

### Part 1: Reports and Targets

1. **One library of reports, at `/reports`** (F14, F15, F16). A person opens Reports and finds every report they may read in five groups: Sales, Stock, Projects, Money, People. Each is a row with its name, what it answers, and the kind of dates it takes (over a period, as of now, on a day, by month). Parts: the page header, sections with a heading, rows open as a whole. A search box shows only above eight reports, and filters the list in the page.
   - **The second library closes.** The five stock reports move to `/reports/<report>`. `/inventory/reports` and `/inventory/reports/<report>` send a person on to the new address with their choices kept, so no saved link or Home tile breaks.
   - **The Store Manager keeps the stock reports** (lead to confirm). They read them today through the Inventory overview, hold no `reports.read`, and the drawing leaves them out. So the library opens for whoever may read at least one report in it, and each report still asks for its own grant (`inventory.stock.read` for the company, for the five). This is one line in the `reports` entry of `nav.ts` (`anyOf` in place of `requires`); the download stays with `reports.export`, which they do not hold, so it is not offered to them.
   - **Two reports that read alike become one** (F15): "Leads by source, campaign and caller" and "Results by source and campaign" are the tabs of "Where leads and orders come from" (point 3). `/reports/ad_roi` sends a person on. Both queries and both export commands stay.
   - **Reports that live elsewhere are links:** Stock value (`/inventory/valuation`), Payments due by age (`/finance/ageing`) and Incentive statements (`/hr/incentives`). Their pages belong to vs-stock and vs-money. Whether they also stand in the menu is vs-shell's; the HR Admin's library holds one report, so their menu should open it directly (tell vs-shell).
   - **Nothing to read:** "Reports are for managers. Your own figures are on Home.", with a link to Home.

2. **One way to ask a report for its dates** (F10, F17, F25, F29). Every period report has one row of choices that apply at once: company, This month, Last month, Last 3 months, Choose dates, and business line where the report takes one. *Show report* goes. The choices live in the address, so Back and a sent link keep them. Download file is in the page header, always in the same place, with the way back to Reports above the title.
   - **A mistake in the dates** is told beside the date, the cursor goes to it, and it gives the earliest start allowed ("A report covers one year at most. Choose a start date from 23 December 2025."). The limit is the server's `REPORT_PERIOD_DAYS_MAX`, not a second copy.
   - **A report that cannot be read** keeps its header and choices, says so, and offers Try again.
   - **On a phone** the choices are one line that opens a sheet, so the first figure is on the first screen.

3. **Where leads and orders come from** (`funnel` and `ad_roi`; F19, F28). One sentence that answers the question, made in code from the figures by a tested function, never by a model. Then four figures, each with last month beside it (point 4): Leads, Orders, Value of orders, Orders from 100 leads. Then a bar chart of how far the leads went (leads, qualified, quoted, ordered), and the table with its total. Tabs: Source, Campaign, Caller, Business line.
   - **"Orders" has one meaning on the page** (lead to confirm). The funnel's *won* counts leads and `ad_roi` counts orders. Use the orders of `ad_roi` for the figures and the value, and show the funnel's count only as "Leads that ordered". Where a tab has no order value (Caller, Business line), the column is absent, not zero.
   - **A row opens its leads only if the Leads list can filter by it.** On 23-12-2026 it cannot (`ListLeadsInput` has a sort and no source). The row is then plain text, and the filter is asked of vs-leads. No link opens a list that is not what the row counts.
   - *Orders from 100 leads* is a new figure, worked out in the page from two it already has, and says "No leads yet" when there were none.

4. **Last month beside this month** (new). Today no query gives it. Run the report's **totals** a second time for the matching days and send both in one answer. The rule is one pure tested function beside `reportPeriod()`:

   | Chosen | Set beside it |
   |---|---|
   | This month, to today | last month, to the same day of the month (its last day when it is shorter) |
   | Last month | the month before it |
   | Last 3 months | the 3 months before them |
   | Chosen dates | the same number of days just before |

   - **It applies to** where leads and orders come from, quotes to orders, time to deliver, and days for each project step. **It does not apply to** the reports that say how things stand now (stock on hand, orders waiting, stock that has not moved, purchase orders, payments due, subsidy applications, customer loans): the product keeps no picture of an earlier day, and none is made up. Their figures carry an action or a share of the whole instead.
   - The comparison is under the viewer's own rights. It names the days compared, says in words whether it is more or fewer, and gives no colour a meaning alone. When the earlier days hold nothing it says so, and gives no percentage.
   - **An export does not change:** the file holds the period asked for.

5. **Quotes to orders, time to deliver orders, customer loans, subsidy applications** take the same page: a sentence, at most four figures, one chart where it helps, the table (F19: "usual days" and "9 in 10 orders took up to", never "median"). An order or quote opened from a figure opens a list only where that list has the filter.

6. **Days for each project step** (`project_cycle`; `home` F18). The steps stand in the order of the work, once each, for one kind of project at a time: a choice of kind is new. Each step has its usual days, the days of the slowest one in ten (new), and how many wait there now, which opens Projects with that business line and step (`/projects` takes `segment` and `step` already). A bar and line chart, then the same as a table.
   - **The kind is the project's flow**, not the step's name, because two flows share step names. Read how fu-projects-truth leaves PM Surya Ghar projects, which have stages in place of steps: they keep the subsidy part of this report, and no steps are shown for them.

7. **Job costs against budget** (F21, F28). Those over budget come first. Tabs: Over budget, All jobs, By business line, By engineer. A sentence ("4 of 52 jobs used more material than their budget."), a dot plot of material used for each ₹100 of budget, and a table of six columns: Budget, Material used, Over by, Other costs, Invoiced, Margin. On a phone each job is one row that opens to its figures. The other columns stay in the download, and a job's own page has every line.
   - **Who sees it does not change:** `finance.cost.read`, people only, whitelisted fields. No figure, count or sentence of this page reaches a person without it, the library's row included.
   - **A job with no full budget** is never over or under: it is counted in a note, and listed under All jobs.
   - **When the read stops at its row limit** the sentence and the tab's count say "of the first <n> jobs", never as if they were all.

8. **The five stock reports** (stock on hand, orders waiting for stock, stock that has not moved, stock movements, purchase orders and receipts) take the same header, choices and table, with their phone form. No figure is added. `components/inventory/reports-*` and `screens/inventory-reports.ts` move with them and change no meaning.

9. **Targets** (F12, F23, F25). A grid of people down and measures across, for one company and one length of time (Each day, Each week, Each month; This month or Next month). Each cell holds the target, what was done, and a bar with a mark for where a person should be today; one who is behind is told so in words. The boxes are typed in place, and one bar at the foot says "Save 3 changes". "Changed lately" stands below. On a phone it is one person at a time, their measures as a list.
   - **Saving** sends one `sales.target.set` for each changed box, with a key each. The command, its grants and its history stay. A box that is refused stays as typed with its reason; the others are saved, and the bar says how many are left. An emptied box asks first, then sends 0, which is how a target is removed today.
   - **Copy last month (new)** asks "Copy November's targets?", then only fills the boxes: nothing is saved until Save. A target holds until a newer one replaces it, so the question says that targets already carry over, and that this brings back what stood at the start of last month.
   - **Where a person should be today** is the share of the working days gone, by the company's own holidays if a query already gives them, or the share of the calendar days if none does (lead to confirm). Name the rule on the page.
   - `teamProgress` and `myProgress` feed Home and a tool of Ask: do not change what they return. A lead sees their team only, as today (`app.target_actuals()` refuses the rest).

**Reads Part 1 is missing.** Costs are from RP1a's and RP1b's runs at 50,000 leads and 3,000 projects; measure each again with `reports-explain.ts` and `job-costs-explain.ts`.

| Read | How | Cost expected |
|---|---|---|
| Totals of the days compared (point 4) | the totals statement a second time, in the same transaction | one statement: about 8 ms for a month, 60 to 110 ms for a year |
| Leads by business line (point 3) | one more grouping of the funnel's statement | as by source, 80 to 103 ms for a year |
| Days of the slowest one in ten, by flow (point 6) | `percentile_cont(0.9)` and a flow filter in the statement that exists | about 68 ms today; one more sort inside each group |
| Over budget first, and the counts (point 7) | sorted and counted in code over the rows the report already reads | no statement; the read is 233 ms to its limit |
| Targets of last month and progress for the grid (point 9) | the reads that exist, for another date, for all the people in one call | about 16 ms for 25 callers over a month |

No table, no migration and no new write are expected. An index is added only when `EXPLAIN (ANALYZE)` shows the need. A report that passes 300 ms at p95 with its comparison loads the comparison after the figures, in its own part of the page.

**Early check, Part 1 (Tier B):** the domain and contract half before any screen, then `report: vs-insight early check` and stop. The tests to commit first:
- the days compared, on the last day of a long month, in March, across a year's end, and for one day, all in Indian time;
- last month's totals equal the same report asked for last month, for an Executive, a team lead (their team only) and Accounts;
- leads by business line add up to the total; the steps in order, once each, with two flows that share a step's name;
- the library for all eleven roles: each sees exactly the reports they could read before, and the Store Manager the five of stock;
- job costs: over budget first, a job without a full budget in neither count, and refusal without `finance.cost.read`;
- each old address leads to its new one.

**Journeys and pictures, Part 1:** `reports.spec.ts` (choose Last month and see the comparison; a wrong date takes the cursor; a failed report tries again; an old address), `margins.spec.ts` (over budget first), `inventory-home.spec.ts` (its stock report steps only, as a Store Manager too), `phase6-reports.spec.ts` (the moved names), `targets.spec.ts` (its Targets steps: two changes in one save, one refused, Copy last month saves nothing alone). Pictures in the three projects: `reports-library`, `reports-funnel`, `reports-subsidy`, `job-cost-variance`, `inventory-reports` (removed), `inventory-report-stock-on-hand`, `targets`; new: days for each project step, a wrong date, a failed report. The `home-*` pictures are vs-home's.

**Files owned, Part 1:** `apps/web/src/app/(bos)/reports`, `(bos)/inventory/reports`, `(bos)/targets`; `components/reports`, `components/targets`, `components/inventory/reports-{download,grid,words}`; `screens/reports.ts`, `screens/inventory-reports.ts`; `actions/{reports,inventory-reports,targets}.ts`; `packages/domain/src/queries/reports`, `packages/domain/src/queries/sales/targets.ts`; `packages/contracts/src/reports`; their tests, the two `EXPLAIN` spikes and the journeys above; their keys in `en.json`; the `reports` entry of `nav.ts` (one line, point 1); the help pages `reports.md` and `targets.md`; the Targets step of the acceptance scripts `sales-team-lead.md` and `general-manager.md`.

**Do not touch, Part 1:** Home and its blocks, `home/progress.tsx` too (vs-home); `/inventory/valuation`, `/inventory` and the stock pages (vs-stock); `/finance/ageing`, `/finance/job-costs`, `/hr/incentives` and `queries/reports/{stock-valuation,incentive-statements}.ts` (vs-money, vs-stock); the Leads, Quotes, Orders and Projects lists; `queries/finance`; the inventory queries behind the stock reports; the export commands; `js-budget.json`.

**Review checklist, Part 1:** every figure equals its list and its download under the same viewer; no cost, margin or rate, nor a count or sentence made from one, reaches a person without `finance.cost.read`; the comparison names its days and never compares a part of a month with a whole one; no role gains or loses a report; no old address is dead; a chart says the same as the table behind it; a target is saved once, by its own command, with its own history.

### Part 2: the Agent Inbox, Ask, Talk to Shakti, Files and the Playbook

10. **Names** (PK F9, F30, F45). A person reads "Shakti" for the one they talk to, "assistant" for each of the others with its plain name, "Files" for Knowledge and "Playbook" for the rules. "Agent Inbox" keeps its name. The plain names are vs-settings' in the catalogue; use its keys, and add none. Files, Playbook and Ask link to each other in one line at the head of each. The five areas share one page width and each gets a loading shape (PK F25: Ask, Knowledge and Talk have none).

11. **The Agent Inbox is a list beside the chosen item** (PK F11, F16, F17, F31 to F33, F35). Tabs: Waiting with its count, Decided. Waiting is grouped by kind, with a filter by kind and, for those of several companies, by company. The chosen item shows whom it is about, why it is suggested, and what will happen, the words open to change in place. On a phone the list comes first, then the item, with its two buttons at the thumb. The chosen item is in the address, so Back returns to the list.
    - **The button names what happens:** Send reply or Do not send; Send message; Propose visit; Make draft quote; Save details; Add task; and so on for each kind.
    - **Kinds the drawing leaves out, which stay:** a lead to give to a person, two customers that may be the same, a template to send, and an enquiry passed on (its button is Done). A suggestion that an assistant may only suggest has the link that opens the record first, and Not needed as the quieter button: the one button is never the one that throws the work away (PK F17).
    - **Only what can be changed is a box:** a task's name and time, a reply's words, a visit's times, a quote's lines. A customer's details, a request for papers and a late step have no editable text today, and an edit would change what the assistant proposes, so they are shown as read. For a late step the drawing's note to a colleague does not exist: show the step, its days and the person told.
    - **A reply** stands under the customer's messages it answers, from fu-inbox-knowledge, shown as plain text.
    - **The page holds more than its first 50** by Load more. The tab's count comes from the count query, never from the rows on the page.

12. **Undo for ten seconds** (new; PK F18). A decision waits before it runs, and nothing is done until it does.
    - **It waits in the page, not on the server** (lead to confirm). The person presses; the item leaves the list, the next one opens, and a notice says "The reply goes in 10 seconds" with Undo. After ten seconds the page sends the command that exists, once, with its own key. The notice says "Sent" only after the server has answered.
    - **It goes at once** when the person decides another item, leaves the page by a link of the app, or hides the tab. **If the browser is closed or loses its line first, nothing has run** and the item still waits: the safe way to fail. The words never claim more than this.
    - **The ten seconds stop** while the pointer or the keyboard is on the notice, and Undo can be reached by keyboard and is read aloud. On a phone it stands above the two buttons.
    - **A refusal puts the item back** in its place with its reason and the words the person had typed. Another person may decide the same item in those seconds; the command refuses the second, as today.
    - **It covers** every decision made in the inbox, Do not send included. The keys of fu-inbox-knowledge still open a question first; a decision confirmed in a question also has its ten seconds.
    - **What the other way would cost:** a held state on the server needs a migration, a worker that runs a decision later as the person who took it, their rights asked again at that moment, and a stop when an assistant is switched off meanwhile. That is a Tier A slice, not needed for this.

13. **Decided** (new; PK F18, F22). What the person's rights let them see of the last 30 days: what it was, whom it was about, what was done (Sent as written, Sent with your changes, Not sent, and so on by kind), by whom, when. A row opens the record. Nothing can be taken back from here, and no such button is shown.
    - A rejection has no reason: the drawing asks for none, and Undo and this list stand in for it. "Say why, so the agent learns" is untrue in the help page and goes.

14. **Add both** (new). When two or more calls to plan are for the same person to do, one button adds them after a question that lists them. It sends the command that exists once for each, with a key each, and says which was refused. It needs no Undo, because the question comes first. No other kind has it: a message to a customer is always decided alone (lead to confirm).

15. **Ask** (PK F6, F7, F23, F24, F40 to F42). The question is the heading; the answer stands below it with "Where this comes from" and the follow-ups. Earlier questions are at the side, on a page of their own on a phone. New question is the page's button; Delete is under More with the shared question. While Ask works, its steps are shown and read aloud, and the question leaves the box; when the answer comes it is announced and focus stays.
    - **An answer is words and named figures.** The product's answers hold no table, and one would need the prompt changed. A figure with no name is not shown as a large card (PK F24): it stays in the sentence.
    - **A source opens what it names:** a file opens its page at the passage (point 18), a lead, order, quote or customer its own page. A source with no page is plain text with its kind.
    - **Questions to begin with** (new) are catalogue text by grant, and only ones that the present tools can answer: leads by stage, the newest leads, quotes and orders by state, this month's sales, progress against targets, a dealer's credit, an item, a rule, a file. The drawing's "compared with last month", "leads with no owner" and "orders waiting for payment" have no tool and are left out.
    - Conversations stay the person's own, kept as long as today.

16. **Talk to Shakti** (PK F21, F22, F43, F44). The first page names the three ways to talk: ask about the business, tell Shakti what to set up, teach a rule.
    - **The question about the recording stays before every talk,** until the owner says otherwise. The drawing asks it only for Teach, the one talk that is recorded. But asking each time is a safeguard of [the blueprint](../../01-blueprint.md) (§9.2, "per-session recording consent") and of [SECURITY](../../07-security.md), and a picture does not lift it: it is question 8 for the owner. Meanwhile it is asked in one line beside the choice of talk, with no answer filled in, and Start talking says beside it what it waits for (PK F21). If the owner agrees to Teach only, the page sends "not recorded" for the others, and the blueprint's and SECURITY's lines change first.
    - **In a talk** the state stands in words at the top; the person's words and Shakti's have sides and names. **The box to type in is always there:** the worker takes typed words at any time (`onPage` in `apps/voice-agent/src/session.ts`), and only the page hides it. On a weak line Hold to talk is at the thumb.
    - **What waits for a yes** stands above the talk, one at a time. Once confirmed it moves to Done with a link to the callback or lead it changed.
    - **After a talk** the page lists what was asked, with its links, from what the page already holds. Nothing more is stored, and the list is gone when the person leaves; say so.
    - Minutes left stay shown, as today. On a phone nothing opens Talk: its place in the phone's menu is vs-shell's.

17. **The weight and the sound:** the LiveKit room, the More menu and the questions load when used. The grants of Talk, its stop switch and its refusals stay as fu-voice-fallbacks leaves them.

18. **Files** (`/knowledge`; PK F12 to F15, F33, F36, F37). One box finds a file by its name or by the words inside. Filters: kind, company. The table says File, For, Who can find it (only for those who may change it) and Added.
    - **With words in the box** two groups answer: files whose name has the words, then places inside files, with the words marked; each opens the file at that place. When nothing is near enough it says "No other file is close" and offers Ask with the same question.
    - **A file's page shows what the assistants read, not the paper itself.** The drawing shows the paper page by page; the product keeps a file's text in passages, with no page numbers and no picture of a page. So the page shows the text that was read, in order, opened and marked at the place found, and Open file or Download file for the paper itself (fu-inbox-knowledge's, audited). It says "Part 3 of 12", never "page 3" or a number of pages (lead to confirm). Identity numbers are masked in it, as they are stored.
    - **More** holds Read the file again, and Archive with its question. **Rules that come from it** lists the Playbook's rules made from the file, for those who may draft rules.

19. **A recording's page** (PK F39) has the player and the text of the recording. **Lines by speaker and time, "press a time to play from there" and a box for each line cannot be built:** the text is stored whole, with no speaker or time, and would need the reading of recordings changed. The text is shown as read, and Correct the words, under More, opens it in one box of its own size. Report it as a slice for later.

20. **Add a file** (PK F38): the file comes first and gives its name; then whom it is for and who can find it, as choices with their meaning; the kinds allowed in one short line. The buttons stay in sight on a phone. A file that cannot be used says why, beside the file.

21. **The Playbook** (PK F3, F10, F19, F20, F34, F35). Tabs with counts: To approve, In force, Retired. The list stands beside the chosen rule; on a phone the rule opens as its own view. Approve rule asks once. A rule that clashes says so in the band at its top, with the two ways out, in place of a grey button with no reason; the approved rules on the subject stand beside it. With no rules at all, the page offers Write a rule. A person who cannot approve sees who can. The chosen rule is in the address. The checks, the clashes and who approves stay as they are.

**Reads Part 2 is missing.** None is measured yet: the early check brings each one's `EXPLAIN (ANALYZE)` at 50,000 decided items, 2,000 files and 400 passages in a file.

| Read | How | Cost expected |
|---|---|---|
| Decided, 30 days (point 13) | keyset by `done_at desc, id desc`, joined to its action; the read policies that exist | no index serves `done_at`: a partial index `(entity_id, done_at desc, id desc) where state = 'done'`, in this slice's one migration; then a page is a few ms |
| Waiting by kind with counts (point 11) | the inbox list's rule, grouped; the filter in the list's statement | one statement beside the count that exists, over open items only |
| Files by name, kind and company (point 18) | filters on `listKnowledgeFiles`, as `listPlaybookSources` finds by title; its cursor kept | some thousands of files at most: no index |
| The passages of one file in order (point 18) | by file and position, a page at a time, the 200 letters that overlap taken off | through the unique index of file and position; 400 rows at most |
| Rules made from a file (point 18) | the Playbook's rules by `source_file_id`, under the Playbook's grants | tens of rows |
| The Playbook's counts by state (point 21) | one grouped count | tens to hundreds of rows |

`searchKnowledge`, `queries/knowledge/ask.ts` and the Playbook's readers also feed the assistants: a new need gets a new query, and what these return does not change.

**Early check, Part 2 (Tier B):** the reads, the migration and their tests, and the ten-second hold as a piece on its own with its unit tests; no screen. Then the report, and stop. The tests to commit first:
- **Decided:** each role reads exactly the items they could have decided, never another company's, nor another team's; 30 days in Indian time; the cursor with two decided in the same moment;
- **the hold:** Undo sends nothing; after ten seconds one command, one key; a second decision, leaving and hiding the tab send at once and only once; focus stops the clock; a refusal brings back the item and the typed words; closing sends nothing twice;
- **a file's text:** staff never read the passages of a file for management, nor by its address; an archived file gives none; the overlap is neither doubled nor lost;
- the search of files answers with nothing for words that match nothing; rules from a file only for those who read the Playbook;
- a test that Ask's tools return what they returned before.

**Journeys and pictures, Part 2:** `agents` (its inbox steps: decide, Undo, find it in Decided; a phone), `concierge`, `orchestrator`, `sizing-agent`, `handover` and `triage` (their inbox steps only: the names of the buttons, and the ten seconds), `ask` (a source and Back; a question to begin with), `knowledge` (find by name, by words, nothing found; open at the place), `knowledge-audio`, `playbook`, `voice` and `voice-command`. A journey never waits ten seconds in real time to pass: it uses Playwright's clock, or leaves by a link. Pictures in the three projects: `agent-inbox`, the Orchestrator's cards, `sizing-suggestion-card`, `ask`, `knowledge`, `knowledge-recording`, `playbook`, `voice-start`, `voice-live`, the voice cards; new: Decided, the notice with Undo, a file opened at a place, a new Ask.

**Files owned, Part 2:** `apps/web/src/app/(bos)/{inbox,ask,voice,knowledge}`; `components/{ask,knowledge,voice}` and, of `components/agents`, `inbox-screen.tsx`, `edit-suggestion-dialog.tsx`, `quote-suggestion-panel.tsx`, `refused-card.test.tsx` and `routed-card.test.tsx`; `screens/ask.ts` and the screen helpers of these pages; `actions/{ask,knowledge,playbook,voice}.ts` and the inbox's part of `actions/agents.ts`; `packages/domain/src/queries/agents/inbox.ts` and `queries/knowledge` (new queries in files of their own; `inbox-rights.ts` is used as fu-inbox-knowledge leaves it); one migration (the index); their contracts, tests and the journeys above; their keys in `en.json`; the help pages `inbox.md`, `ask.md`, `knowledge.md`, `knowledge-playbook.md`, `voice.md`, and the lines of the role guides that name a changed button.

**Do not touch, Part 2:** every path of `EVAL_PATHS` in `automerge.yml` (prompts, `agent-defaults.ts`, `provider.ts`, `models.ts`, the eval sets and scripts, the voice worker's `prompts.ts` and `command-sets.ts`, the voice commands' contract), and every tool of an agent; `apps/voice-agent` and `packages/voice`; the commands of the inbox, the vault and the Playbook; `agents-screen.tsx` and the rest of `components/agents` (vs-settings); the badge and the microphone of the top bar and the phone's menu (vs-shell); the quote form a draft opens (vs-sales); the callers' and converters' own cards from the assistants (vs-leads).

**Review checklist, Part 2:** nothing runs before its ten seconds, or twice, or after Undo, and no words say it ran before it did; nobody sees in Decided or in a file's text what they could not see before; no message to a customer goes with others in one press; a customer's words and a file's words are shown as text, never as page code; no agent's prompt, tool or eval set differs from `main`; nothing on the page promises what the product does not keep; the recording question is asked as point 16 says; every state of a talk can be followed with no sound and with no sight.

### Both parts
- **A part the kit lacks is reported, never built here.** These are asked of `vs-kit` now (lead to confirm): the dot plot of point 7 (or bars, if the kit has none), the list beside the chosen item with its phone form, a notice with a button and a clock that stops, and a bar at the foot that says how many changes wait.
- **Weight:** the limits fu-page-weight sets stand. The charts, the questions, More and the tabs that are not open load when used. A page that passes its limit is reported with its measure, and no limit is raised here.
- **Reasons for the tier:** B, because each part adds reads under the caller's rights, and no read across companies, no table and no new write. Point 12's other way would be Tier A.
- **After `vs-kit` and `vs-shell` merge,** check the names of their parts and props before the first screen, and list in the early check each part this brief counts on that is not there.
- **Skills:** `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines`, `writing-guidelines`; `add-table` for the index's migration only.

**For the lead to settle before the build**

| # | Question | What this brief assumes |
|---|---|---|
| 1 | Two slices, and `vs-assistants` as the second one's name | yes |
| 2 | The Store Manager in the library, for the stock reports only | yes, nothing taken away |
| 3 | What "orders" counts beside the leads | orders, as `ad_roi` counts them |
| 4 | Undo held in the page | yes, with the safe way to fail |
| 5 | A file shown as its text, in parts | yes; the pages of the paper would be a slice of their own |
| 6 | Where a person should be today | working days, or calendar days |
| 7 | The kit's four parts above | asked of `vs-kit` before it is built |
| 8 | **For the owner:** may the recording question be asked only before a Teach talk, as drawn? It changes a safeguard of the blueprint and of SECURITY | no: it is asked before every talk, as today |

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-insight <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-insight blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

**Built beside you:** after `vs-kit`, `vs-shell` and `vs-home`, the areas are built side by side and merge one after another. What each owns next to this one:
- `vs-leads`: the Leads list (point 3 asks it for a filter by source), calling, converting and the assistants' cards there;
- `vs-sales`: quotes and orders, the quote form too;
- `vs-stock`: the Inventory overview with its link to the stock reports, and Stock value; it leaves `/inventory/reports` to Part 1;
- `vs-projects`: the Projects list that point 6 opens;
- `vs-money`: Payments due by age, Job costs, Incentive statements;
- `vs-settings`: the assistants' plain names, switches and limits;
- `vs-public`, `vs-print`, `vs-field`: nothing shared but `en.json`.

## Report

## Review
