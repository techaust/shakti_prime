# Calling, converting, messages, leads and customers (vs-leads)

| | |
|---|---|
| Branch | `feat/vs-leads` on GitHub, from `main`, for part 1. Part 2 needs a branch of its own, `feat/vs-customers`, which the lead makes (lead to confirm) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A, both parts ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers); lead to confirm): part 1 reads across companies for a team, part 2 does too and adds one new write |
| Usage | the outline by the lead on the PC, the brief drafted on seat 1, both Opus 5.6 at high, 23-12-2026 |
| State | brief drafted; each choice of the drafter is marked (lead to confirm) |
| Next step | the lead reads and edits the brief, answers the questions at its end and moves part 2 to its own run file |

## Brief
These are the screens a caller, a converter and their team lead work in all day. Read first: `visual-build.md` (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`), the audit `leads` in `docs/14-reviews/2026-12-ux-audit/`, and the drawing: `pages/workspaces.js` and its CSS, the page `leadform` in `pages/sales.js`, and the report of the lane `workspaces` in `design-proposal.md`, all on `origin/docs/design-proposal`. Open the drawn pages, change the role and the width, and look; a report does not replace that. Codes such as L3 are the audit's.

**It is two slices, because it is more than two days of building.** They split where a person's work splits:

| Part | Slice | Screens | Merges |
|---|---|---|---|
| 1 | `vs-leads` | Calling, Converting, Messages, and a lead's own page | first |
| 2 | `vs-customers` | the leads list and board, New lead, Lead converters, the customers list, the customer's page, the pair that may be one | after part 1, whose lead page it links to and whose questions it uses |

Part 1 is the fuller half. If its early check shows more than a day of screens, Messages (point 5) goes to a slice of its own: only the chat component joins it to the rest.

**Needs, for both:** `vs-kit` and `vs-shell` merged, and of the fix slices `fu-sales-truth`, `fu-messaging-controls`, `fu-sales-assistants` and `fu-page-weight`, which change these very files. Code is cited as `main` has it at `0bdb8d685`, or with the name of the fix branch; line numbers move when those merge.

**The rights do not change.** Who may do what, what each command checks and what a figure means stay as they are. In particular the calling hours, the do-not-disturb rule, consent and the recording notice are neither shortened nor moved behind a press when they refuse a call.

---

### Part 1: vs-leads

**1. A lead's own page (new route).** A press on a lead opens the lead, not the customer (L3).
- **Address:** `/leads/[entityId]/[opportunityId]`, as orders and quotes have (`app/(bos)/quotes/[entityId]/[quoteId]/page.tsx`), under `navRequires('leads')`; the tab is in the address (`?tab=calls`). A lead the caller may not read shows not found, never a refusal that says it exists. One helper `leadPageHref()` makes the address, and only it.
- **The page, from the top:** the way back, Leads; the customer's name with the village, the kind of work and the company; the actions; the stages with the day each was reached; the band that says what the lead waits for; the tabs Size, Calls and Messages with counts; at the side This lead (with, wants, quote, next call, came from, speaks, score) and Last contact.
- **Who sees it:** everyone with `crm.lead.read`. Accounts and the Project Manager hold that and not `calls.log` or `crm.lead.write` (`role-permissions.ts:24`, `:34`, `:76`), so they read the page with no action on it.
- **It cannot use `loadCallLead`**, which asks `calls.log` (`queries/calls/call-queue.ts:67`, `:331`): it needs read R1 below. That right does not change.
- **Parts:** vs-shell's page header (`back`, `badge`, `primary`, `secondary`, `more`, `tabs`), and vs-kit's band, tabs, label-and-value list, More, the loading shape of a record. The stage line is not among vs-kit's parts: build it here as `components/leads/stage-line.tsx`, and say so to the lead (lead to confirm).

**2. One body for a lead, used twice.** Converting shows the same body as the lead's page, beside its queue. Build it once as `components/leads/lead-body.tsx`, from `components/converting/lead-workspace.tsx` as fu-sales-assistants leaves it.
- **Actions:** Make a quote is the main one for a person who may quote, with Call beside it; for the others Call is main, with Message beside it. Under More: Send a message, Open the customer, Set a call back, Move to another stage, Give to someone else (`crm.lead.assign`), Follow up later, Close as lost, and Mark as won.
- **Mark as won** is not drawn. It stays, only where the lead is sold, as fu-sales-truth's `sold` says (B2).
- **Reopen** is not drawn either. A lost lead's one action is Open it again, within the days `WORKSHOP_DEFAULTS.opportunity.reopenWindowDays` allows.
- **Make a quote opens the builder in place,** under the band where the tabs were, as `components/converting/quote-panel.tsx` does now. The drawing sends the person to the builder's own page; PRD TEL-03 asks for the board, the sizing, the quote builder and the next actions on one screen, worked from the keyboard, so that wins. The builder itself is vs-sales's. A quote that is made shows its number with a link, and the lead's quotes stand at the side with their state in words (V5).
- **Move to another stage** offers every open stage, Quoted among them. The drawing says that Quoted comes by itself with the quote; no command moves a lead there. Making that so would change what a command does: not in this slice.
- **Size** keeps the qualification card and the sizing panel as they work now.
- **The call bar must stay mounted** through a change of tab and of lead, with `key={calling.barKey}` (`lead-workspace.tsx:302` on `fix/fu-sales-assistants`): a call in progress is lost to the person otherwise. Its Call button moves to the page's header; the notice, the call in progress and the recording stay in the body, above the tabs. The journeys of that branch hold this.
- **The chats leave their place above the tabs** (V3) and become the tab Messages. Where the customer has no chat, the tab says so.

**3. Calling: one lead at a time.** Built on `components/calling/calling-screen.tsx`.
- **The queue** stands beside the lead, with its true count (K9, read R2), the views Now and Later today, a search with a button and a sentence for one letter (K10), and groups from what each row already carries (`reason` and `attempts`): asked for a call, new and not called, did not answer before. A retry is a call that is due too, so `attempts` tells it from a call back the customer asked for. On a phone it folds to one line: how many calls, and who is next (K4).
- **Under the name, one line on whether the person may call,** from the call plan that is read today (`call-plan.tsx`). When a call is not allowed every reason stands there in full, and Call is not offered.
- **The band** says why this lead is first. "Within 30 minutes" is not copied: the limit is `pipelines.first_contact_sla_minutes`, not set by default, and then the band names only when the enquiry came.
- **How did the call go?** The outcomes, their order, words and keys are the company's own list for that kind of work (`CallLeadDto.dispositions`), not the eight drawn. Under each stands what it does, worked out on the server for this lead: after the last try a lead goes to Follow up later, so "Calls again tomorrow, 09:00" is not always true. `afterUnanswered()` in `packages/domain/src/telecom/call-schedule.ts` decides it; add its answer to the lead's read (R1), never a copy of the rule in the browser.
- **A refused call says so right above the outcomes,** where the person pressed, and the focus goes to that sentence (K2). What they had typed stays.
- **After a saved call the next lead opens by itself** (K1; today the same lead is read again, `calling-screen.tsx:295`), and one line names who was saved and what follows. When the queue is empty, say so, with Later today beside it.
- **Call with no phone line** (K5, K6): where no provider or number exists, Call is still the main button. It asks for the number as Show number does today (`dialNumber`), with every check, and shows it as a link that a phone can dial.
- **The parts that are often empty go** (K8): the script card says only that there is no script, so it is left out until the client gives scripts. The assistant's parts show only when they hold something.
- **Needed before a converter takes over:** the exit checks as they are, each missing one with Add, which opens the qualification card at that field.
- **More:** Skip for now, Open the customer, Ask for a short summary, Give to someone else, Follow up later, Customer asked for no more calls (question Q2).
- **Message** shows only where the customer has a chat: a message is sent on a chat that exists (`SendWhatsAppMessageInput` takes a `threadId`, `contracts/src/commands/messaging/whatsapp.ts:48`).

**4. Undo, and the number keys (new).**
- **Undo holds the answer before it is sent; nothing is reversed.** No command takes a call back, and a saved one may already have moved the stage, set tasks and started a handover. vs-insight plans the same hold for its decisions.
- **Only an outcome that saves on one press is held:** those whose next step is a retry or Qualified. The others ask a question first, and their button is the consent.
- **The hold lasts ten seconds,** as vs-insight's (lead to confirm). The next lead opens at once. Until the server has answered, the line says that the answer goes in ten seconds, never that it is saved, and Undo opens the lead again with nothing recorded. A held lead is left out of the queue the page shows, though the server still counts it.
- **It is sent at once** when the ten seconds end, another outcome is pressed, the person leaves the page, or the tab is hidden or closed. The idempotency key and `startedAt` are made at the press, so a second send saves nothing twice and calling hours are judged by when the call was made (`logGraceMinutes`). A close while the send is under way asks the browser's own question.
- **A refusal that comes after the hold** turns the line into a warning that names the customer, says the call is not saved and has one button, which opens that lead with the outcome chosen.
- **Undo never hides behind time alone:** the line can be reached by keyboard, and pointing at it or focusing it stops the clock (WCAG 2.2.1).
- One hook, `components/screens/use-held.ts`, with its unit tests for each way out. Whichever of this slice and vs-insight merges first owns it (lead to confirm).
- **The number keys can be turned off** by the tick beside the question (K3, WCAG 2.1.4), kept in this browser (lead to confirm: not on the person's account, which would be a new column). It covers the letter keys too. No hints show on a phone (K11).
- **One key for a call:** `D` in both workspaces, and `C` in neither for a call. Today `C` calls in Calling and sets a call back in Converting (K7; `call-bar.tsx:202`, `screens/converting.ts:51`), and `D` shows the number in both. With one Call button, `D` presses it: it dials where there is a line and shows the number where there is none, as the design system has it (§6). In Converting `C` keeps its call back.

**5. Messages.** On `screens/messaging/messages-screen.tsx` and `whatsapp-thread.tsx`, as fu-sales-truth and fu-messaging-controls leave them.
- **Three views:** Waiting for us, with its count, the longest wait first; Answered today (new); All chats. Each row has the customer's name, their last words and how long ago they wrote (M3, M5; reads R5 and R6).
- **Turning the order round touches fu-sales-truth's re-read** (`screens/messaging/waiting.ts`: `refreshed`, `refreshInput`, `withNextPage`), which rests on newest first. Its tests change with it, and its behaviour stays: the list is read again every 15 seconds while in view, and the open chat stays open.
- **One reply box** (M6). The assistant's draft is already in it, and says so. Sent unchanged it is `approveSuggestion`; changed, `editSuggestion`; Clear is `rejectSuggestion` (`actions/agents.ts:130`, used by `screens/concierge/draft-line.tsx`). An edited draft may hold 600 characters and a person's own reply 4,096: past 600, say so before Send, or send it as the person's own and set the draft aside (lead to confirm the second). Where the assistant only suggests and its draft cannot be decided here, it stays above an empty box as it is today, with the link to the inbox. No agent file changes.
- **Outside the 24 hours** only Choose a ready message shows, with why.
- **The customer's name opens the customer** (M4). Under More: Open the customer, Send a ready message, Answer without the assistant, or give it back to the assistant.
- **On a phone a chat is its own screen** with a way back to Messages (M2); `?thread=` and `?company=` stay, since notices link to them. A chat that loads shows its shape (M7).

**6. Converting: the same workspace, another queue.** On `converting-screen.tsx`.
- **The queue** is What to do next, grouped by its rule, with the views To do and All (V1). The name has a line of its own; the reason stands under it.
- **It opens on the first lead with something to do** (V2), as Calling does. With nothing to do it opens the first of All, and says so.
- **Ready for a quote (new rule):** a lead at Qualified or past it, sized by today's engine, with no live quote. Add it to `packages/domain/src/crm/next-best-action.ts` as `quote_ready`, between `order_held` and `sizing_missing`, with its tests and its line in PRD TEL-03 (lead to confirm the rule and its place).
- **All is the converter's board:** the same leads, grouped by stage in the queue, so TEL-03's board stays on the screen. The keys for moving through it stay (`J`, `K`, `N`, `L`, `S`, `Q`).
- After a call is saved here the same lead stays open: a converter goes on to the size and the quote.

**7. The team, for Calling and Converting.** A person with `calls.log` for a team opens on the team, a table with the person most behind first; a press opens that person's queue (`?caller=`, `?owner=`), with the way back. A lead who also makes calls has My calls in the header (lead to confirm: the drawing has no way to it, and `?view=` exists today).
- **Calling:** caller, behind (how many and since when), to call, calls today. "6 of 40" and its meter show only where a daily target of calls is set (Targets has the metric `calls` by day, `contracts/src/commands/sales/targets.ts:13`); else the count alone. Leads that nobody has stand above, with Give them out, which opens the leads list on that view.
- **Converting:** converter, behind, quotes that run out this week, leads they hold, of the limit where one is set (V4). It lists the people who are converters in their profile (`caller_profiles.is_converter`), not everybody.
- **Away today** is the person's own presence, `present` or `away` (`contracts/src/commands/crm/handover.ts:9`). It has no date, so the word is "Away", never "Away today". For a converter it may say that new leads go to the others, as the handover passes over a person who is away (PRD TEL-02); for a caller it says nothing more.

**8. The questions of a lead,** once for both parts, from `components/leads/board-dialogs.tsx`, moved to `components/leads/lead-questions.tsx`: give, move, close, follow up later, call back, open again.
- **Give to someone else** shows who is present and how many open leads each has, of the limit (B6, R3; read R7).
- **Follow up later** names the days the calls come, from `WORKSHOP_DEFAULTS.calling.nurtureCallDays` (7, 30 and 90). The drawing lets the person choose a day; `crm.opportunity.nurture` takes a reason only, so that choice is not built, and the reason is asked as today. Someone who wants one day is offered Set a call back.
- **Close as lost** and its reasons are the catalogue's.

**The reads part 1 lacks.** Each is a domain query under the caller's own rights, tested by role and company, with an `EXPLAIN (ANALYZE)` at volume through `spike:calling`, `converting-explain.ts` and `whatsapp-explain.ts`. The target is 300 ms at the 95th percentile.

| | Read | What serves it | Cost |
|---|---|---|---|
| R1 | The lead's page, under `crm.lead.read`: stages with days, what it waits for, sizes, quotes, held order, next call, last contact, counts, what each outcome does | the parts of `loadCallLead` that need no `calls.log`, taken out and shared; `sizings_opportunity_kind_latest_idx`, `quotes_opportunity_idx`, `sales_orders_opportunity_idx`, `calls_opportunity_started_idx`, `activities_opportunity_created_idx` | small: one lead's few rows each. `loadCallLead` takes 38 to 56 ms at p95 ([calling](../../04-architecture-appendix/calling.md)); expect up to twice that. The days of the stages come from the timeline (`lead_created`, `stage_moved`, `won`, `lost`, `reopened`); a stage nobody recorded has no day, and the line shows none |
| R2 | A caller's queue: how many now, how many later today, and the later page | `rankedQueue()`; "later" is its rows with no bucket whose next call falls before the end of the day in India | the same scan as the queue's page (57 to 94 ms p95 at 2,000 leads). Count in the same statement as the page, not in a second scan |
| R3 | Calling's team: since when the oldest is late, presence, the daily target, how many leads nobody has | one more aggregate in `teamQueueCountsSql`; `caller_profiles` (the policy already lets a manager read them); `teamProgress`; `opportunities_entity_owner_idx` for no owner | **the one to watch:** the team view is 127 to 316 ms p95 with 10 callers and 20,000 leads. Add no second pass over the leads; read the rest beside it |
| R4 | Converting's team: per converter what is late, held or unsized, quotes that lapse in seven days, open leads and the limit | the board's facts, aggregated by owner; `quotes_open_valid_until_idx`; `caller_profile_people()` | medium: every open lead of every converter. Aggregate in SQL; never call the board once per person |
| R5 | Waiting chats, longest first, with the last words and the count | the waiting index read backwards; the last message off `whatsapp_messages_thread_created_idx`, one row a chat | small for 50 rows, but the messages are partitioned by month: prove that the plan stops early. Show the masked body only (`body_masked`), and a word for a photo or a sound |
| R6 | Answered today, and all chats | today = the customer wrote today and nothing waits; no column says when we answered. **A new index** on `whatsapp_threads (entity_id, last_inbound_at desc, id desc)`, in a migration of its own | medium without the index. Both views keep to chats the caller may answer, as Waiting does. No count on All |
| R7 | People to give a lead to, with presence, open leads and limit | `listLeadAssignees`, `caller_profile_people()`, one count by owner off `opportunities_entity_owner_idx` | small |

**What the drawing shows in part 1 that the product cannot do**

| Drawn | Why not | Instead |
|---|---|---|
| Undo of a saved call | no command, and a handover may have begun | the hold of point 4 |
| Follow up later on a chosen day | the command takes a reason; the days are fixed | say the days; offer a call back |
| A script to read | the client has given none | nothing in its place |
| Send a photo or paper in a chat | a person sends text or a ready message only | leave the entry out |
| 40 calls, 40 leads, 30 minutes, until 21:00 | invented, or the workshop's | the value that is set, or not shown |
| "Neha is away today, 5 calls wait until tomorrow" | presence has no date, and no rule holds calls back | "Away" |
| Quoted comes by itself with the quote | no command moves the stage | it stays a move by hand |

**Journeys and pictures of part 1.** Change `calling`, `click-to-dial`, `copilot`, `screen-pop`, `converting`, `messages`, `concierge`, `whatsapp-quotes`, `sizing-agent` and `visits` where a screen moved; no check in them is dropped. New: a call saved, the next lead open, Undo, the hold sent by leaving the page, a refusal after the hold; the keys off; a refused call seen without scrolling at 1280 × 800; a lead opened from its address by a caller, by Accounts (read-only) and by a stranger (not found); the team opened first by its lead; a chat answered and found under Answered today; a chat on a phone and back. Pictures in light, dark and phone: Calling (a lead, the team, a refusal), Converting (a lead, the team), Messages (the list, a chat, a chat outside 24 hours), a lead's page (each tab). They show seed rows only. Times and waits are masked.

**Weight of part 1.** fu-page-weight sets each page's limit: Calling 199 kB, Converting 202, Messages 195 (gzip), each about 5 % over what it measures on that branch. The questions, More, the sizing panel, the reply box's templates and the assistant's parts load when used; each has its own placeholder. The lead's page is a new line in `js-budget.json`, at what it measures plus 5 %. That file needs the owner's `checks-ok`.

**Early check of part 1:** R1 to R7 with their tests and plans, the index's migration, `quote_ready`, `use-held.ts` with its tests, `leadPageHref()` and the prop list of `lead-body.tsx` and `lead-questions.tsx`. No screen yet. Part 2 builds on those names.

**Files owned by part 1**
- `app/(bos)/calling`, `converting`, `messages`, and `leads/[entityId]/[opportunityId]` (new)
- `components/calling`, `components/converting`, `components/sizing`; in `components/leads`: `lead-body`, `stage-line`, `lead-questions` (new), `qualification-card`, and `board-dialogs` until it is moved
- `screens/messaging`, `screens/concierge/draft-line.tsx`, `visit-offers.tsx` and `keys.ts`, `screens/copilot/copilot-panel.tsx`, `screens/calling.ts`, `screens/converting.ts`, `components/screens/use-held.ts` (new)
- `actions/calling.ts`, `converting.ts`, `messaging.ts`, `actions/leads-page.ts` (new, so that `actions/crm.ts` stays part 2's)
- `domain/src/queries/calls`, `queries/messaging`, `queries/crm/converting-board.ts`, `latest-sizing.ts`, `list-lead-assignees.ts`, `lead-page.ts` (new), `crm/next-best-action.ts`, and their contracts
- `calls/auto-open.ts`: a caller's phone may open its page over a lead's page as over a customer's, which needs the new address in its list
- the words under `calling`, `converting`, `messaging` and a new `leadPage`, and the scopes of these pages in `i18n/client-namespaces.ts`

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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-leads <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-leads blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
