# Leads, New lead, customers and the pairs that may be one (vs-customers)

| | |
|---|---|
| Branch | `feat/vs-customers` on GitHub, which the lead makes; from `feat/vs-leads` or, once part 1 has merged, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A, both parts ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers); lead to confirm): part 1 reads across companies for a team, part 2 does too and adds one new write |
| Usage | the outline by the lead on the PC, the brief drafted on seat 1, both Opus 5.6 at high, 23-12-2026; the early check on seat 13 (lanes 814 and 865), Opus 5.6 at high, 24-12-2026 |
| State | early check reported on 24-12-2026: the reads, the new write and their tests, no screen; brief drafted as part 2 of `vs-leads` and moved here whole, its points still numbered 9 to 15. Each choice marked (lead to confirm), and the questions at the end, are answered by the rows of `leads` in `visual-borders.md` §2, which holds where this brief says otherwise |
| Next step | the lead gives it a branch and a seat; it can start after the early check of [vs-leads](vs-leads.md), and merges second |

## Brief
These are the screens a caller, a converter and their team lead work in all day. Read first: `visual-build.md` (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`), the audit `leads` in `docs/14-reviews/2026-12-ux-audit/`, and the drawing: `pages/workspaces.js` and its CSS, the page `leadform` in `pages/sales.js`, and the report of the lane `workspaces` in `design-proposal.md`, all on `origin/docs/design-proposal`. Open the drawn pages, change the role and the width, and look; a report does not replace that. Codes such as L3 are the audit's.

**It is two slices, because it is more than two days of building.** They split where a person's work splits:

| Part | Slice | Screens | Merges |
|---|---|---|---|
| 1 | `vs-leads` | Calling, Converting, Messages, and a lead's own page | first |
| 2 | `vs-customers` | the leads list and board, New lead, Lead converters, the customers list, the customer's page, the pair that may be one | after part 1, whose lead page it links to and whose questions it uses |

Part 1 has its own run file, [vs-leads.md](vs-leads.md); "point 1" to "point 8", R1 to R7 and "part 1" here mean that file.

**Needs, for both:** `vs-kit` and `vs-shell` merged, and of the fix slices `fu-sales-truth`, `fu-messaging-controls`, `fu-sales-assistants` and `fu-page-weight`, which change these very files. Code is cited as `main` has it at `0bdb8d685`, or with the name of the fix branch; line numbers move when those merge.

**The rights do not change.** Who may do what, what each command checks and what a figure means stay as they are. In particular the calling hours, the do-not-disturb rule, consent and the recording notice are neither shortened nor moved behind a press when they refuse a call.

---

### Part 2: vs-customers

**9. The leads list.** With vs-shell's filter row (`components/shell/list-filters.tsx`), on `components/leads/leads-screen.tsx` as fu-sales-truth and fu-page-weight leave it.
- **Views with counts.** For a team: Needs attention, Nobody has them, All open, Follow up later, Closed. For a caller: To call, All my leads, Follow up later, Closed. **Needs attention** is a late call, a late first call where a limit is set, or nobody to call (lead to confirm).
- **One row** of search and filters by person, stage and kind of work, applied at once and kept in the address (new, L2). Saved views stay, under More. The addresses are asked for by others: vs-home links to the leads with nobody and to late first calls, vs-settings sends its Leads without an owner here, and vs-insight opens a report's row by source or campaign (a filter that only the address sets, unless it is cheap to show; lead to confirm).
- **Columns:** customer with village and need, what it waits for, with, stage, since. The status that says Open and the score of 50 go from the row (L4, L6); the score is on the lead's page. A press opens the lead's page.
- **One button a row:** Give out where nobody has it and the reader may assign, else Call. A number that may not be called has no button, and the row says why. On a phone a row is three lines (L5).
- **List and Board** are one switch, in the filter row (L7).

**10. The board.** The kinds of work are views with their counts, and it opens on the first that holds a lead (B1). The page's own Company box goes: the switcher at the top decides (B4). Search and person filter it (B3). A card has a call button, what the lead waits for and the initials of its person. Moving stays possible by the card's menu as well as by dragging, and a phone, which has one stage at a time, does not speak of dragging (B5).
- **A card never carries a phone number** (`BoardLeadDto`). Its button therefore opens the lead with the call ready, through part 1's Call; the number does not go into the board's data.

**11. New lead.** One form for a call and a walk-in (N4), as `leadform` draws it: name, phone, what they want and village first; the rest folded. Every box that is wrong says so under itself, all at once, and the focus goes to the first (N1). The boxes that may stay empty say so (N2). Cancel asks when something was typed (N7). One name everywhere: New lead (N6).
- **Save and call** opens the lead's page (N3), or the sentence that a colleague looks after the customer, when `takeEnquiry` answers `routed`. For a person without `calls.log` the button is Save.
- `/leads/walk-in` stays as an address and opens the same form with what the counter adds. What the walk-in form records that the other does not (its source, consent, the printed or sent follow-up) must be kept: list the two forms' fields in the early check before joining them. The consent tick waits for the client's wording and stays out until then (N5).
- `?call=` from a ringing phone stays, and `?customer=` is new (point 13).

**12. The customers list.** Views With open work, Dealers and All, and for a team lead, a General Manager and an Executive, May be the same with its count. Columns: customer with kind and village, what is open, looked after by, last contact, and Call. Filters by person and kind of customer. "Type one more letter" shows under a search of one or two (C4). The phone's last digits show as in the leads list (C6).
- **What is open** is the most pressing of what the reader may see, with the same words as the customer's page.

**13. A customer's page.** `account-screen.tsx` (949 lines) becomes a header, a band and five views in the address (C2), each reading only its own part.
- **Header:** the way back (C5), the name, kind, village and who looks after them. Call is main and Make a quote beside it (C1). Under More: New lead for this customer (new screen, no new command: `CreateLeadInput` takes `existingAccountId`), Add a task, Write a note, Add a paper, Edit details, Change the price list, Start a warranty claim, each by the right it has today.
- **Open now:** leads, orders, projects and tasks that wait, each a line that opens its own page, with who to call and where beside them.
- **Quotes and orders;** for a reader without quotes, Orders. **Papers:** `customer-documents.tsx`, with what is missing first; The reminder button only for who may send one: it asks for a live project's step, needs `projects.write` (an Executive, the General Manager, the Project Manager and the project's own engineer; no caller or converter), and goes once a step a day (`commands/documents/request.ts`). The three small choices of flow are a filter, not a main button (C11).
- **People and places:** people with Add a person (new write, below), places with Open map (C10), what they agreed to, and details such as the GST number.
- **History:** the timeline, with a filter by kind and a search (new, R11).
- **Kept, though not drawn:** loans (under Quotes and orders), tags (in the details, removed by a control of 24 px that asks, C7; no tag question where the company has no tags, C8), the possible pair and the chats. A section that is empty is left out or says one sentence, never two styles (C9).

**14. Two records that may be one.** `/duplicates` becomes a view of Customers, as drawn (vs-shell's table has it under Leads: tell the lead, one line of `nav.ts`), and a page for one pair, `/duplicates/[entityId]/[candidateId]`, with Pair 1 of 3 and the next one after each answer (D4, D5). The old address opens the view.
- **Side by side,** what differs on top: added when and by whom, village, phone, company, and leads, quotes and orders, all of which fu-sales-truth's read gives (D1, D2); papers, last contact and who looks after a customer are added.
- **Join them** and **Not the same** each ask first and say what happens (D3). The first uses the real counts of `countMergeMoves`; "Join" replaces "Merge" in every sentence.
- **Pairs of leads** are in the same queue, though not drawn: the page has both kinds.
- **"The papers of the other one move to him" is not true today.** Nothing moves the rows of `documents` or `projects`: `app.merge_customers()` names neither (its latest version is in the WhatsApp handler's migration), and their customer has no cascade (`schema/documents.ts:95`, `schema/projects.ts`). Read from the code, not run. If a test confirms it, a joined customer's papers stay on a record nobody can open: a fault for a fix slice, not for this one (question Q3). Until then the question does not speak of papers.
- **"You can still find it under Set aside" is not built:** no list of pairs set aside exists. The sentence says that we do not ask again.

**15. Lead converters** (`/converters`). No lane drew it, and vs-settings and vs-shell both leave it with the leads: vs-shell makes it a tab of Leads for those who may open it, so it is out of the daily menu (R1). Keep it small. Those who take leads stand first and the rest are folded (R2); each has "holds 12 of 40", from R7, beside a limit that says it is one (R3); the words are those of the leads' screens (R4); on a phone only what is set shows (R5). Moving a person's leads uses `MoveLeadsForm` and `useMoveLeadsNotice` from `components/users/user-dialogs.tsx`, which is vs-settings's: use them, do not change them.

**The new write of part 2:** `crm.contact.add`, a second person on a customer: name, role, number, language. Follow the skill `add-command`.
- `crm.account.write` at own scope, people only, audited, one timeline row. The policies on `contacts`, `account_contacts` and `contact_phones` already allow it, as they do for New lead; expect no migration.
- The number is checked by `app.contact_phone_status()`, as `crm.contact.update` does (`commands/crm/customer.ts:263`): one that belongs to a customer a colleague looks after is refused in the same words. A second Owner is refused: a customer has one, and the lists join on it.
- Tests: denied, wrong company, a customer a colleague holds, a number already there, happy path.

**The reads part 2 lacks**

| | Read | What serves it | Cost |
|---|---|---|---|
| R8 | The leads list by view, person, stage, kind and search, with what it waits for | `listLeadsAcross` (fu-sales-truth) with more conditions; `opportunities_queue_idx`, `_entity_owner_idx`, `_pipeline_stage_idx`; search through `app.lead_search_ids()`, at most 200 | today 18 to 46 ms p95 for a first page at 50,000 leads ([lists](../../04-architecture-appendix/lists.md)). Needs attention joins the tasks, off `tasks_open_calls_due_idx` and `tasks_opportunity_idx`: start from the late tasks, not from the leads |
| R9 | The views' counts, for list and board | one grouped read, company by company for a team | medium, and the one to watch for an Executive: it touches every open lead. Count Closed only up to a limit, or show none |
| R10 | Customers by view, kind and person, with what is open, last contact and call facts | `account_entities_entity_owner_idx`, `accounts_dealer_name_idx`; the facts for the 50 on the page only | the list is 85 to 108 ms p95 at 5,000 customers ([account360](../../04-architecture-appendix/account360.md)). **With open work** has no index and orders by urgency: start from open leads, orders and projects, and measure at 50,000 before promising its count |
| R11 | The history by kind and by words | `activities_account_created_idx`, one customer's rows | small for one customer; the words are searched in that customer's rows only, and never in text the reader may not see |
| R12 | The customer's page in parts | the 12 reads of `loadAccount360`, divided by view | falls: today all are read at once, 142 to 171 ms p95 |
| R13 | One pair, the open pairs' count, papers, last contact, who looks after them | `duplicate_candidates_open_idx`; two customers' rows | small |

**What the drawing shows in part 2 that the product cannot do**

| Drawn | Why not | Instead |
|---|---|---|
| Set aside, a list of pairs answered No | no such read or command to open one again | a true sentence; the lead decides if it is wanted |
| Papers move when two are joined | nothing moves them | see point 14 |
| Remind him, for callers and converters and any missing paper | only a live project's step can ask, with `projects.write`, once a day | the button only there; for the others, what is missing and Message |
| Aadhaar, land and pump facts filled in | the drawing's own data | what is recorded, masked as today |

**Journeys and pictures of part 2.** Change `leads`, `walk-in`, `customers`, `documents`, `loans`, `duplicates`, `handover`, `triage`, `document-collection` and `uat`. New: a lead nobody has given out from its row; each filter and view kept through Back; the board opened on a kind with leads; every wrong box marked at once; a saved lead opened; a second person added, and one refused; New lead for a customer without a second record; each of the five views by a caller, a Field Engineer and Accounts; a pair joined and a pair answered No. Pictures in light, dark and phone: the list for a caller and for a team, the board, the form with its errors, the customers, the five views, the pair.

**Weight of part 2.** Limits by fu-page-weight: leads 194 kB, board 193, New lead and walk-in 188, customers 193, the customer 193, duplicates 188, converters 210. **The document of `/leads` is the tight one:** 55 kB of HTML, measured at 54.1 kB on a database with many leads (fu-sales-truth's report). Rows get more words here, so cut the page to 25 leads, or send less per row, before asking for more room. The customer's page loads one view at a time.

**Early check of part 2:** R8 to R13 with tests and plans, `crm.contact.add`, and the table of the two lead forms' fields.

**Files owned by part 2**
- `app/(bos)/leads/page.tsx`, `leads/board`, `leads/new`, `leads/walk-in`, `customers`, `duplicates`, `converters`
- `components/leads` but for part 1's files, `components/customers`, `components/duplicates`, `components/converters`, `components/documents/customer-documents.tsx`, `documents-dialogs.tsx` and `flow-choice.tsx` (its look only: the requirements page uses it too)
- `screens/lead-board.ts`, `lead-form.ts`, `walk-in.ts`, `customers.ts`; `actions/crm.ts`, `actions/duplicates.ts`
- `domain/src/queries/crm`: the leads list, the board, customers, duplicates; `commands/crm/customer.ts` and the new command, with its registry line
- the words under `leads`, `customers`, `duplicates`, `converters` and `qualification`

---

**Do not touch, either part**

| File or thing | Whose |
|---|---|
| `packages/ui`, `packages/tokens`, `nav.ts`, the shell, the page header, the filter row, `screens/palette.ts` and `screens/notices.ts` | vs-kit, vs-shell. A missing part is reported to the lead; for one line of `palette.ts` see question Q5 |
| `components/quotes`, `components/orders`, `/quotes/new`, the prices | vs-sales |
| `components/projects` (its Papers tab uses the filing dialog of `documents-dialogs.tsx`: keep that dialog's props), visits | vs-projects |
| `components/documents/requirements-screen.tsx`, `components/lead-sources`, `components/integrations/unowned-leads.tsx`, `components/users`, `queries/crm/pipeline-settings.ts` | vs-settings. It also takes the count by stage out of `list-board-leads.ts` as a function: whichever merges second takes the other's file in |
| `components/home`: who is behind on Home | vs-home, which may use R3 |
| `actions/agents.ts`, `actions/concierge.ts`, `actions/copilot.ts` and every agent's prompt, tool, default or eval set | nobody here; vs-insight has the inbox |
| `components/inventory` and its button Raise a claim, which the customer's page shows | vs-stock |
| `components/targets`, `queries/sales/targets.ts` | vs-insight; part 1 reads a target, and changes nothing of it |
| `queries/crm/caller-profiles.ts` and the presence switch | vs-shell |
| the calling rules (`telecom`), the dial and log commands, `app.merge_customers()` | nobody here |

**Where the two parts and the others meet:** `en.json` (each its own areas of words), `js-budget.json` (one line each), `i18n/client-namespaces.ts`, the command registry and `contract-values-by-area` (append only). `account-projects.tsx` is changed by fu-page-weight and drawn by the customer's page: part 2 uses it as it is. `components/sizing` and `qualification-card` are also on the customer's page and, for its words, in the survey: part 1 changes no prop of theirs. fu-shell-search changes two lines of `queries/crm/customers.ts`; fu-voice-fallbacks and fu-inbox-knowledge change the call summaries and the inbox's read behind these screens, not the screens. Take them in if they merged, and wait for neither.

**Built beside you:** vs-home, vs-sales, vs-stock, vs-projects, vs-money, vs-insight and vs-settings, side by side, each merging after the one before. The drafts of vs-home, vs-shell, vs-settings, vs-insight, vs-stock, vs-money and vs-projects were searched on 23-12-2026 for these screens, and the table above holds what they say; vs-sales was still an outline. Where they differ from this brief it is said in points 14 and 15 and in the questions. vs-insight's decisions wait ten seconds in the page by the same rules as point 4.

**Questions for the lead**
- **Q1. Both parts or one builder?** Part 2 can start after part 1's early check, on another seat, and merges second.
- **Q2. "Customer asked for no more calls" cannot always be recorded.** `crm.consent.withdraw` ends a consent that is on record (`commands/crm/consent.ts:181`); a customer with none has nothing to end, and no person may mark a number as do-not-disturb. The drafter's proposal: offer the entry where a consent to calls is on record, and elsewhere open the lead's Close as lost, which stops our calls on that lead alone, with a sentence that says so. Recording a refusal without an earlier consent is a new write on personal data, for the owner to decide.
- **Q3. The papers and projects of a joined customer** (point 14): who tests it, and in which fix slice.
- **Q4. The daily target and the first call's limit** are the client's. Both screens are right without them.
- **Q5. A lead found by search opens the board** (`leadHref`, `screens/palette.ts:70`), and so will links elsewhere. vs-shell merges first and the lead's page does not exist then. The drafter's proposal: part 1 may change that one function, and nothing else of the shell.
- **Q6. PRD TEL-03 and the drawing differ** on where a quote is made and on the converter's board. Points 2 and 6 follow the PRD.

**Review checklist, both parts**
- The ten points of `visual-build.md`, for every screen and every role that opens it.
- **Rights:** each new read by each role and each company, against the list the person already has; a Sales Team Lead of several companies sees what their boards show; Accounts and the Project Manager have no button on a lead; a number is never sent to a screen that may not call it.
- **Calls:** no path from Call, a card, a row or a phone link passes the hours, consent, do-not-disturb or the notice. The held outcome is sent once, in every way of leaving; none is lost without a word.
- **The call bar** outlives a change of tab, of lead and of the next lead opened by itself.
- **Undo, the keys and the questions** by keyboard and by screen reader; the keys off means all off.
- **Every figure on a view** equals what the view then lists.
- No drawn name, number, limit or script is in the code or the words. Sentences do not say "he" of a customer whose sex nobody records.
- Plans at volume for R1 to R13, in the spikes' documents.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-customers <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-customers blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, seat 13 (lanes 814 and 865), cloud VM: early check

Opus 5.6 at high. The checks ran on `cf9017388`. The commits after it to `2c0d92894` change four test files of the domain, no code: on them the domain's typecheck, those four files and the lint ran again. No screen is built: they wait for the lead's reading and vs-shell. The skill `add-command` was loaded.

**What this branch holds.** `main` to #475; `feat/vs-leads` at `cc3d353da`, which brought in vs-shell; `fix/fu-customers-across` at its report, `d10835879`. Both have moved on and were not taken in again. Read this slice's own work as `git diff cc3d353da HEAD` less `d10835879`'s; no migration, no package, no agent's file. Of the tip of `fix/fu-customers-across` I took the report commit and nothing after it, since the commits after it hold four other slices with migrations 0455 to 0458, which clash with vs-leads's 0455.

**What is built**
| | Files | What it answers |
|---|---|---|
| R8 | `queries/crm/lead-views.ts`, `list-lead-rows.ts`, `lead-waits.ts`, `lead-facts.ts`; contract `dto/lead-list.ts` | `listLeadRowsAcross`: a view (Needs attention or To call, Nobody has them, All open, Follow up later, Closed) with person, stage, kind of work, source, campaign, company and search; 25 rows; for each what it waits for, why it may not be called, whether the reader may call or give it out, the last four digits only |
| R9 | `lead-views.ts` `countLeadViewsAcross`; `list-board-leads.ts` `listBoardLeadsAcross`, `listBoardStageLeadsAcross`, `countBoardKindsAcross`; `dto/board.ts` | the counts under the list's own filters (Closed to 1,000, then "more"); the board company by company for a team, by person and words, its cards with `waitsFor` and `mayCall` and no number; the kinds of work with their counts |
| R10 | `customer-work.ts`, `customer-views.ts`, `customers.ts`; `dto/customer-list.ts` | `listCustomersWithWorkAcross`, what waits longest first; `listCustomers` and `listCustomersAcross` with person and kind; each row with the most pressing thing open, how many are, last contact, call block and the lead a call goes on; `countCustomerViewsAcross` |
| R11 | `customers.ts` `listTimeline`; `dto/customer.ts` `TIMELINE_KINDS` | the history by five kinds and by the words of a note, a person, an outcome or a tag, in that customer's or lead's rows alone |
| R12 | `customer-parts.ts`, `customer-page.ts`; `dto/customer-page.ts` | `loadCustomerHeader`, `loadCustomerOpen`, `loadCustomerSales`, `loadCustomerPeople`; papers, loans and projects keep their own reads. `loadAccount360` is made of the same parts, so the page of today is unchanged |
| R13 | `duplicate-pair.ts`, `duplicates.ts`; `commands/crm/duplicates.ts` | `loadDuplicatePairAcross`: the list's own card, who looks after each, last contact, papers, Pair 1 of 3 and the next |
| New write | `commands/crm/add-contact.ts` | `crm.contact.add`: name, role, number, language |

`crm.contact.add` needs `crm.account.write` at own scope, is for people only, is audited and writes one timeline row. It refuses a number of a customer a colleague looks after in the words of today, a number another person of the customer has (`phone_already_on_customer`) and a second owner (`contact_owner_exists`). No migration was needed.

**One way for a team lead of several companies.** The lists keep fu-customers-across's split (`readCustomers`, `placesByText`, `withSidesAcross`), with this slice's filters and rows inside it. A pair of a team lead's own two customers, one in each company, shows only in the whole request; its page, its place and the count now follow the list there too. In Calling and Converting, vs-leads's screens stay and take from fu-customers-across: the person's company in the title, one's own row of the team in one company, and a next page that repeats no lead. The guard's list (`several-company-reads.ts`) has vs-leads's reads; three of them read company by company under names without "Across", which its test now knows by name (`READ_ACROSS`).

**The two lead forms' fields**
| Field | New lead | Walk-in |
|---|---|---|
| Company | asked where the person has several | the same |
| What they want | "Line of business", required | "Interested in", required; empties the form's place boxes for a dealer |
| Name, phone | required | required |
| Language of calls | Hinglish unless changed | the same |
| Kind of customer | asked, required; Dealer only for who may make one | not asked: follows from what they want (farm, household, business; a dealer enters as a business) |
| Farm or business name | asked, may stay empty | **not asked** |
| Village | asked, may stay empty | the same; not asked for a dealer |
| PIN | asked, looked up; sent only with a village | the same, but a PIN without a village is answered "village needed" before saving |
| Kind of site | asked, may stay empty | not asked: follows from what they want |
| Source | asked, may stay empty | **always `walk_in`**, not shown |
| Referral code | asked, may stay empty | the same |
| Consent | **not there** | a tick, recorded with its channel, purpose, wording version and `walk_in_form`; hidden today, as the client's wording is not there |
| `?call=` (ringing phone) | fills the phone | not there |
| After saving | goes to the leads | empties the form, focus on the name, for the next customer |

So one form must keep, for the counter: the source, the consent with its version, the implied kinds, the "village needed" answer and staying open for the next customer. **The "printed or sent follow-up" the brief names is not in the walk-in form or its action today;** nothing is lost by leaving it out, and building it would be new work. `CreateLeadInput` already takes `existingAccountId`, which `?customer=` will use; the place `contactId` of fu-lead-asker will take is left.

**Checks, each through the lock**
| Check | Result |
|---|---|
| `pnpm exec turbo run typecheck --force --concurrency=1` | exit 0 |
| `pnpm lint` | **exit 1** on `2c0d92894`, for one line that is vs-leads's to answer (below). The lint stops at its first failing part, so I ran each part by itself: the web app's source, the other apps, the domain's source, the domain's suites, `tools` and the rest exit 0; the other packages exit 1 for that line alone |
| `pnpm format:check`, `pnpm copy-lint`, `pnpm db:docs`, `machines:docs` (no change) | exit 0 each |
| Unit tests | contracts 384, db 240, domain 4,457, copy-lint 20: exit 0. **web: exit 1**, 2,968 passed, 1 skipped, 1 failed, vs-leads's (below) |
| `pnpm build` | exit 0 |
| `pnpm --filter web js-budget` | **exit 1**, four pages of vs-leads (below); every page of this slice is inside its budget |
| `check-doc-links.py` | exit 1, one path of `fu-label-files.md`, which is not this slice's |
| Full security suite on 54335 | on `cf9017388`, **exit 1**: db 3,898 passed; domain 3,494 passed, 1 failed; web 879 passed, 3 skipped. The one failure, `search-phone-plan.test.ts`, failed alone too and is mended (below): it now passes alone, three times on 54335 and once on 54332, exit 0 each. The whole suite was not run a second time |

**Red on this branch and not this slice's, for whoever merges vs-leads**
- `e2e/support/ci-journeys.test.ts`: the load scenario calls `loadLeadPage`, and `ci.yml`'s paths lack `actions/leads-page.ts`. vs-leads asks about this itself in a later commit; `ci.yml` is a checks file, so I left it.
- `pnpm lint`: `packages/ui/src/controls.test.tsx:74` has a plain link to `/leads/new`, and the rule `no-html-link-for-pages` takes it for a page since vs-leads added `/leads/[entityId]/[opportunityId]`. The file is as on `main`, the kit is not this slice's, and vs-leads's tip still has it.
- `js-budget` at `cc3d353da`'s screens: `/converting` 214.3 kB of 202, `/calling` 211.9 of 199, `/messages` 200.1 of 195, and the lead's page has no line. vs-leads has worked on this since.
- `e2e/team-lead-across.spec.ts` and `calling.spec.ts` still speak of the Calling screen as it was before vs-leads. No journey was run.

**The suite's one failure, explained.** `search-phone-plan.test.ts` counts the scans of the phone index for a made-up caller who has no lead. On a database with fresh statistics Postgres looks for that caller's leads first (about two per person), finds none and rightly looks up no phone. The plan of the same lookup for a caller with leads uses the index. Neither the lookup nor the search was changed here; the rows of the suites decide which plan is taken, as fu-settings-safety also met. The caller of the test now has one lead, and what it asks for is unchanged.

**Tests added:** `add-contact.test.ts` 8, `lead-views.test.ts` 16 cases, `customer-views.test.ts` 12, `duplicate-pair.test.ts` 4, `customer.test.ts` 2, twelve reads in `reader-parity.test.ts`, 5 cases taken over in `workspaces.test.tsx`. They hold each read by role and company: what each role is offered (a snapshot of all eleven), rows for a caller, a colleague, a team lead of one and of two companies, a General Manager; a company or a customer not theirs; agents refused; every count equal to its list under every filter; and the four parts equal to `loadAccount360` for seven people and three customers.

**Plans at 50,000 customers and leads** (`tests/spike/customers-area-explain.ts --plans`; all numbers in [lists.md](../../04-architecture-appendix/lists.md#the-leads-and-customers-lists-by-view) and [account360.md](../../04-architecture-appendix/account360.md#the-page-by-view)). Middle of 20 runs of the whole read; every read is under 300 ms for every person measured.
| | Executive, 4 companies | Team lead, 2 companies | Caller | Served by |
|---|---|---|---|---|
| R8 Needs attention, To call | 79 ms (statement 39) | 55 (12) | 42 (2) | `tasks_open_calls_due_idx`, `opportunities_entity_owner_idx`, `opportunities_open_created_idx` |
| R8 the other views | 26 to 38 (under 1) | 29 to 49 (under 2) | 29 to 53 (under 1) | an index in the order of the view |
| R9 counts; board | 50 (49); 121 | 22 (15); 106 | 8 (2); 6 | the same, one pass |
| R10 With open work | 207 (160) | 105 (37) | 104 (17) | open leads, orders and projects; never from the customers |
| R10 the views' counts | 247 | 111 | 37 | the dearest read of the area |
| R11 history of 2,003 rows | 5 to 12 | 6 to 13 | 5 to 11 | `activities_account_created_idx` |
| R12 a part | 13 to 56 | 13 to 55 | 14 to 56 | |
| R13 one pair among 2,533 | 103 (60) | 87 (25) | not theirs | `duplicate_candidates` under the policy of both sides |

The count of With open work can be promised at 50,000. Two reads were over 300 ms at first and were mended: a search in With open work (423 ms, now 107) and an Executive's counts (326, now 247).

**Found**
- **Point 14's "nothing moves the papers" is no longer true.** Since #474 `app.merge_customers()` moves papers, identity papers, projects and serials. Q3 is closed, and the question before joining may speak of papers and projects.

**Assumptions**
- Needs attention: an open lead with nobody; a call that is due, for the lead's person or the reader; a late first call where the pipeline has a limit. To call: the reader's own leads with a call due before the end of today in India, and those before Qualified with none set, which is the Calling queue's now and later plus calls due on leads past Qualified.
- Open work: leads open or to follow up later; orders draft, confirmed or part sent; projects active or on hold. The most pressing is the one that waits longest: a call by its time, the rest since they last changed.
- An Inventory Manager is not offered With open work, since orders without prices are read one customer at a time; their rows still name the open order. A Sales Team Lead reads no papers, so a pair tells them none rather than nought.
- A card on the board says whether the reader may call, not why a number may not be: that would read the opt-outs of up to 400 customers. The lead's page says it.
- The filters by source and campaign are in the address only. A report's row counts the leads of a period in every state, so no view equals it exactly: vs-insight has to say which it opens.
- A second person's number is saved as an ordinary number, not as WhatsApp.

**Questions:** none that stops the screens.

### 24-12-2026, the lead's answers to the early check

Approved, the write and the table of the two forms too: one form keeps for the counter all that you name, and the printed or sent follow-up is not built. The screens follow. `feat/vs-shell` as it now stands holds `main` with the customers across companies; `feat/vs-leads` (seat 8) goes on beside you: agree with its names, take its pushes in, and leave its red points to it. In every form here what was chosen before the page was ready counts (the lead's note on `feat/vs-leads`).

### 24-12-2026, the lead: who asked, on the screens of this area

`fix/fu-lead-asker` is built and in review: a lead knows which person of the customer asked (`askedBy`, `PERSON_TO_ASK_FOR`), else nobody is said and the main contact stands. When it is on `main`: **the name beside every number and Call says whom one calls** ("Ramesh, who asked" or "Sita, main contact"), on the list, the lead's page, the call bar and the window of a call; a quote sent to another person's chat says whose chat it is, before it is sent; "no phone number" names the person who has none. This area's own copy of the bar's read, where there is one (`leadCustomer()` in `queries/crm/lead-parts.ts`), takes `PERSON_TO_ASK_FOR`. If the round is over before it is on `main`, name it in the report: the lead takes it to the join.

### 25-12-2026, the lead: the leads underneath are final

`feat/vs-leads` is reported ready at `33582219d` (it holds `main` up to #491; its one migration is 0477). Take it in once, before you go on with the screens, and nothing of it after that but what the lead names: only pictures still come.

## Review
