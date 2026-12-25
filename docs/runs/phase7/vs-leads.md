# Calling, converting, messages and a lead's own page (vs-leads)

| | |
|---|---|
| Branch | `feat/vs-leads` on GitHub, from `main` with `feat/vs-shared` and `fix/fu-voice-fallbacks` taken in |
| Runs on | seat 6 of the push from 23-12-2026 (seats protocol v2.2), lane 705, the early check |
| Tier | A, both parts ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers); lead to confirm): part 1 reads across companies for a team, part 2 does too and adds one new write |
| Usage | the outline by the lead on the PC, the brief drafted on seat 1, the early check built on seat 6, the screens on seat 8, the reviews on seats 4 and 15, the fixes on seat 11 (lane 924), the last mends on seats 11 (lane 1040) and 9 (lane 1061), the room on Calling on seat 19 (lane 1089), the join on seat 8 (lane 1156), all Opus 5.6 at high, 23 to 25-12-2026 |
| State | being joined to `join/two` (Report, "Joined, 25-12-2026, seat 8"): `join/two` is taken in at `d49054674`, and the migration is 0511. Each choice marked (lead to confirm) is answered by the rows of `leads` in `visual-borders.md` §2, which holds where this brief says otherwise |
| Next step | the security suite and the journeys of the join, each on a clean database; build, `js-budget`, typecheck, lint and unit tests are done at `4d4841cbf` |

## Brief
These are the screens a caller, a converter and their team lead work in all day. Read first: `visual-build.md` (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`), the audit `leads` in `docs/14-reviews/2026-12-ux-audit/`, and the drawing: `pages/workspaces.js` and its CSS, the page `leadform` in `pages/sales.js`, and the report of the lane `workspaces` in `design-proposal.md`, all on `origin/docs/design-proposal`. Open the drawn pages, change the role and the width, and look; a report does not replace that. Codes such as L3 are the audit's.

**It is two slices, because it is more than two days of building.** They split where a person's work splits:

| Part | Slice | Screens | Merges |
|---|---|---|---|
| 1 | `vs-leads` | Calling, Converting, Messages, and a lead's own page | first |
| 2 | `vs-customers` | the leads list and board, New lead, Lead converters, the customers list, the customer's page, the pair that may be one | after part 1, whose lead page it links to and whose questions it uses |

Part 1 is the fuller half. If its early check shows more than a day of screens, Messages (point 5) goes to a slice of its own: only the chat component joins it to the rest.

Part 2 has its own run file, [vs-customers.md](vs-customers.md); "point 9" to "point 15", R8 to R13 and "part 2" here mean that file.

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

### Early check, 23-12-2026, seat 6 (lane 705)

Built on `feat/vs-leads`: `feat/vs-shared` with its fixes and the line, and `main` to #472 (`e5d2ea37d`, migrations to 0446), taken in by merge commits. #474 merged after the checks and is not taken in: at the next merge the migration moves after 0451, and its three new error sentences add about 0.1 kB to `/leads`. Part 2 moved whole to [vs-customers.md](vs-customers.md) in the first commit. No screen of part 1 is built; the only screen touched is the leads list, for its weight (the lane's third point).

**What there is now**

| Point | What | Where | Tests |
|---|---|---|---|
| `quote_ready` | The step Ready for a quote, on vs-shared's own rule (`quotesReady`, `sizeGap`), between a held order and a missing size | `domain/src/crm/next-best-action.ts`, `queries/crm/converting-board.ts`; PRD TEL-03 | `next-best-action.test.ts`, `converting-board.test.ts` |
| R1 | A lead's page under `crm.lead.read`: the stages with their days, the one thing it waits for, sizes, quotes, readiness, held order, next call, last contact, counts, and what each outcome does | `queries/crm/lead-page.ts`, `lead-parts.ts`, `crm/stage-line.ts`, `crm/lead-waits.ts`; contract `dto/lead-page.ts` | `lead-page.test.ts` (20), two unit files |
| R2, R3 | The queue's views Now and Later today with both counts from the page's own scan; the calling team with since when each is behind, presence, the daily target and the leads nobody has | `queries/calls/call-queue.ts`, `calling-team.ts`, `telecom/outcome-effect.ts` | `call-queue`, `calling-team`, `outcome-effects` |
| R4 | The converters' team, each counted as their own board counts them | `queries/crm/converting-team.ts` | `converting-team.test.ts` (9, one compares the counts with each board) |
| R5, R6 | The chats in three views, each with the customer's last words; how many wait | `queries/messaging/chats.ts` | `chats.test.ts` (14) |
| R7 | The people a lead may be given to, with presence, open leads and limit | `queries/crm/lead-people.ts` | `lead-people.test.ts` (10) |
| Index | `whatsapp_threads_entity_latest_idx`, in the migration `vs_leads_chats_index`, now 0477. It redefines no function, check or key | `packages/db` | the plans below |
| Names for the screens | `leadPageHref()` and the tabs; the props of `lead-body.tsx` and `lead-questions.tsx`, types only | `apps/web/src/screens/lead-page.ts`, `components/leads` | `lead-page.test.ts` |

Every read is tested for each role that holds its right, for one that does not, in the wrong company, and for a team lead of two companies.

**The weight of `/leads`: 60.8 kB before, 54.2 kB now, under the 55 of `js-budget.json`, which is unchanged**
- **The check now weighs a full page.** The seed gives one caller of RCREF 51 leads of names, numbers and scores that all differ (`e2e/setup/full-leads.ts`), and `leads.spec.ts` opens the list as that caller, sees 50 leads and Load more, and weighs it. It failed first: "/leads sends 60.8 kB of HTML (gzip), over its document budget of 55 kB". The 56.9 kB in the lane's note was a page of other leads; mine carry three reasons for each score, as a company with scoring rules has.
- **What was cut, and nothing a person sees:** ids, codes and names of each row that the list never used (2.1 kB); the line-of-business data around the stage names (0.2); the words of the board and of the two forms, now groups of their own (`leadBoard`, `leadNew`, `leadWalkIn`) that only those pages get (2.0); the words of sign-in and passwords, which every staff page carried and only Settings uses in part (0.8); the reasons for a score, written when a person opens them instead of twice for each lead (1.3).
- **What still weighs:** the 955 error sentences, 27.9 kB of the 54.2, on every staff page. Every new sentence adds about 28 bytes, so the 0.8 kB left is about 28 sentences, or what vs-shell adds. See question 1.
- `client-namespaces.test.ts` now also checks a part of a group (`auth.home`) and the pages below a folder. The board, `/converting` and `/design` lost words they never used.

**Assumptions, for the lead to confirm**
1. **A lead whose sized pump cannot be sold** is not ready, and has no row on the converters' list: its size is good, so the list does not ask for one. The lead's page and body say why (`readiness.gaps`: `pump_unavailable`). The same holds for a missing price tier or price list. If converters should be told on the list, that is a new rule there.
2. **The index is not the brief's.** It is on `(entity_id, coalesce(last_inbound_at, created_at), id)`, so a chat we began and the customer never answered has its place in All chats, and a page stops at its last row.
3. A rooftop size on a pump lead no longer counts as a size, and commercial leads are no longer asked for one, both from vs-shared's rule. A missing size still shows where a quote stands, as before.
4. Accounts and the Project Manager see what a lead waits for without Ready for a quote, since they hold no right to quote.
5. The count of waiting chats comes with the first page only.
6. `QuoteGap` moved from vs-shared's file into the contracts, since the lead's page answers it.
7. The calling team names 200 people at most, cut by name before the person most behind is put first (the limit is `main`'s). No team is near that size, so it stays.

**Plans at volume** (all under the 300 ms target but one, which is explained; [calling.md](../../04-architecture-appendix/calling.md) has the tables), 95th percentile on the final tree: the queue 37 to 44 ms with 2,000 leads, later today 35 to 42, a lead's page 52 to 63, the calling team 89 to 91 (20,191 leads), the converters' list with Ready for a quote 77 (150 leads), the converters' team 153 for a team lead and 183 for the Executive (20,000 leads), the people 12. Chats, of 20,000 with 6,600 waiting, under `EXPLAIN (ANALYZE)`: 3 to 34 ms for a General Manager, 11 to 88 for a caller. **A team lead whose own team holds all 6,600 waiting chats pays 546 ms**, 0.08 ms for each waiting chat; 200 of them cost about 16 ms.

**Questions**
1. **The error sentences.** Loading them once as a file the browser keeps, as the menu's icons are, would take about 28 kB off every staff page. It touches how every screen shows a failure, so it needs a slice of its own. Until then each slice that adds sentences or shell words spends the 0.8 kB left on `/leads`.

**For the others**
- **vs-customers:** the words `leads.board`, `leads.new` and `leads.walkIn` are now `leadBoard`, `leadNew` and `leadWalkIn`; the list's rows are `LeadRow` (`screens/lead-rows.ts`).
- **vs-shell:** its board page reads `t('board.intro')` from `leads`; after the merge that is `getTranslations('leadBoard')`. The type check names it.
- **vs-home:** `countUnownedLeads`, `behindSince` and the count of waiting chats are here to use. That its figure of calls due equals the queue's is still to prove, since it has no code yet.
- `leadHref` in `palette.ts`, `actions/leads-page.ts` and the hold of point 4 (vs-shared's `useHeld`: `send(press)`, `startedAt` from `press.pressedAt`) come with the screens.

**Checks** (the unit tests, the build, the format and the journeys on the final tree; the whole lint before #472): typecheck, `pnpm lint`, `pnpm format:check`, `pnpm copy-lint`, `pnpm db:generate` (no change) and `db:docs`: pass. Unit tests: contracts 382, db 240, domain 4,426, ui 253, field 250, web 2,768 passed and 1 skipped. `pnpm build` and `js-budget`: every page inside its budget (137). `check-doc-links.py`: one orphan, `vs-kit.md`, not of this slice. Journeys on an empty database with a fresh seed and the build of this tree, without comparing pictures: `handover` and `leads` in light, dark and phone, 86 passed, the page of 50 leads at 54.2 kB in each; then thirteen files that read RCREF or lists of people, in light, 97 passed, so the seed's new caller and leads disturb none. `calling`, `converting`, `profile` and `design`, light and phone, passed earlier on a used database. There "a qualified lead with no Lead Converter in its company" failed, because the suites had left 12 active converters in that company; on the fresh one it passes.

**`pnpm test:security` on the empty database, with `main` (#472) in:** db 3,847 passed; domain 3,160 passed and 1 failed; web was not reached, and run alone afterwards passed 831 with 3 skipped. The failure was a test of this slice, not the read: the calling team names 200 people at most, by name (as on `main`), the suites before it leave over 500 callers in the four companies, and the test's caller came last in the alphabet. The test's people now come first by name. The slice's other new tests were read for the same weakness (a list with a limit, an order by name, a count of rows other suites also make), and none has it.

**GitHub's run** ([51439581679](https://github.com/techaust/shakti_prime/actions/runs/51439581679), on `1775dd719`, whose code is this tip's): lint, typecheck, unit tests, build, Lighthouse, the load harness and the db and web suites pass; the journeys were still running when this was written. **The domain suite has 1 failure of 3,161, in a test of `main`'s and not of this slice:** `search-records.test.ts:409` looks up a customer by five random digits at the end of a phone and expects that customer alone, and another customer of company 1 came back too. Most likely that customer's number ends in the same five digits: about one chance in 100,000 for each customer the suites before it left there. The same test passed in the whole run on the seat. It was left as it is, since it is fu-shell-search's: running the job again should pass, and the test should expect that customer among those found, not alone.

### 24-12-2026, the lead: GitHub runs the suite

The whole of CI runs on this branch's tip on GitHub, each suite on an empty database of its own: no fresh database is needed here. Write the report of the early check now (`report: vs-leads early check`), with what you measured; the lead adds the run's result. If the run finds something, a short fix lane follows.

### 24-12-2026, the lead's answers to the early check

Read, and very good: the page of fifty leads weighed for the first time, and under its limit without anything taken from a person. Every assumption stands. **Question 1: yes, a slice of its own, now and by you:** `fu-error-words`. The failure of the run is `main`'s own test, and seat 20 mends it. The screens wait for `vs-shell`; `vs-customers` opens on this branch's names.

### The screens, 23-12-2026, seat 8 (lane 802): what is done and what is to come

`origin/main` and `origin/feat/vs-shell` are taken in by merge commits, and the migration stands after `main`'s last.

| Screen or part | Built and unit tests | Pictures opened beside the drawing | Score | What keeps it from 10 |
|---|---|---|---|---|
| Calling, a lead | yes | much, little, nothing, refused, no signal; computer and phone, light and dark | 9 | the list's head has chips and a labelled search with its helper, where the drawing has one switch and a bare box (the kit has neither); no What to say, since the client gave no script |
| Calling, the team | yes | the team, a person of it, a phone | 9 | the target's bar is full height in a table row (`LimitBar` has no small form) |
| Converting, a lead and the team | yes | To do, All, nothing to do, a quote in place, no signal | 9 | at 1280 px This lead stands under the work and not beside it: the list, the menu and two columns do not fit; the kit's stage line draws numbered circles |
| Messages | yes | three views, a chat, nobody waiting, no signal; a phone's chat alone on the screen | 9 | the list is two fifths of the page and not 300 px, the bubbles have no squared corner, and an information mark stands for the assistant's (all three the kit's); the line under the name gives the number, not the village and the size |
| A lead's own page | yes | Size, Calls, Messages, a quote, read only; a phone | 9 | More and the main button stand the other way round than drawn (the shell's header); Size keeps the panel as it works now, as the brief says, where the drawing shows the size as bars |
| No signal (Calling, the Co-pilot, Messages) | yes | each, computer and phone | 9 | a chat that was not read before stays a placeholder until the signal is back |
| New lead, Walk-in customer (M7, a choice before the page is ready) | yes | computer and phone | 9 | Save pressed before the scripts are there (question 2 below) |
| The leads list draws its rows once (M5) | not without the kit: `DataGrid` always draws the table and the cards | | | the full page of 50 is weighed by `leads.spec.ts` |

By the ten points of the checklist in [visual-build.md](visual-build.md#the-1010-checklist), 1 to 9 hold for each but for the differences above, with one thing still to be seen: Lighthouse, which CI runs. The design critique (10) was made by the audit's nine questions, since the session has no such skill.

### 24-12-2026, the lead: two points of the menu's review are yours

From `origin/review/vs-shell-1`: **M7**, New lead, Walk-in customer and every other form of this area ask before unsaved work is lost (`useLeaveGuard`), by a link, Back, a change of company and Sign out. **M5**, with 50 leads the list weighs 56.2 kB of 55: the rows are drawn once and not twice (a table and cards), or their data is not sent beside them; the journey measures a full page of 50. `fix/fu-error-words` takes the error sentences out of the page and comes to `main` first.

### 24-12-2026, the lead: three small ones about names, for this area

From `fix/fu-customers-across` (seat 16, its points 1 to 3), which comes to `main` after the teams: for a lead of several companies each row of the calling queue and each card of Converting names its company; on My team, "Open queue of {name}" names the company too where a caller works in two; and a button with a long name grows with it on a phone (`converting/lead-board.tsx`). Do them when you draw these screens.

### 24-12-2026, the lead: a choice made before the page is ready

GitHub's run showed it in a journey (`uat.spec.ts:232`): the company chosen on New lead before the page's scripts have arrived stays chosen on the screen, while the lines of business stay those of the first company. On a slow phone a person meets the same. When you draw New lead and Walk-in customer, the form reads what the boxes hold once it is ready, or the boxes cannot be used before.

### Questions for the lead, 24-12-2026, seat 8

1. **`LOAD_PATHS` in `.github/workflows/ci.yml` needs one more name.** The load run follows the new Calling and calls `apps/web/src/actions/leads-page.ts`, which the list does not name, so `e2e/support/ci-journeys.test.ts` fails ("runs for every action and page its scenarios call"). The line `^apps/web/src/actions/(calling|files|imports|orders|quotes|result|search|support)\.ts$` becomes `(calling|files|imports|leads-page|orders|quotes|result|search|support)`. A seat does not change a workflow, so the test is left failing and the file as it is. The change needs the owner's `checks-ok`, as the new line of `js-budget.json` does.
2. **A form pressed before its scripts arrive: a slice of its own?** What is chosen and typed before then counts now. Save pressed before then is another matter: by the code, not yet tried in a browser, the browser sends the form itself as a plain page load, with the name and the phone number in the address. Every staff form built as `<form onSubmit>` would do the same, so it is not mended here for two of them.

### Done, 24-12-2026, seat 8 (lane 802)

The screens of part 1 are built on `main` and `feat/vs-shell` (its second fixes in), and the slice's migration stands last. The table under "The screens" has each screen, what was looked at beside its drawing, its score (9 each) and what keeps it from 10. Skills loaded: `vercel-react-best-practices`, and `web-design-guidelines`, whose list of rules is on a site a seat does not reach, so the audit's nine questions stood in for it.

**What was built**

| Part | Where |
|---|---|
| Calling and its team; the outcome that can be taken back for ten seconds | `components/calling`, `app/(bos)/calling`, `actions/calling.ts`, `actions/leads-page.ts` |
| Converting and its team | `components/converting`, `app/(bos)/converting` |
| Messages, in three views, with the assistant's draft in the one reply box | `screens/messaging`, `app/(bos)/messages` |
| A lead's own page, and the body it shares with Calling and Converting | `components/leads`, `app/(bos)/leads/[entityId]/[opportunityId]` |
| No signal on Calling, the Co-pilot and Messages: one line that stays in sight, instead of an error up to three times; a part of the page that could not load comes by itself when the signal is back | `components/calling/signal.tsx`, `when-here.ts` |
| New lead and Walk-in customer ask before unsaved work is lost, and keep what was chosen before the page was ready | `components/leads` |

**Decisions the brief did not settle**
1. Calling uses the one read of a lead's page, and its list keeps the server's order inside each group.
2. Stop calls takes back every open consent to be called; Give them out goes to the leads list; after an outcome, a later call or a lead given away, the next lead opens.
3. The Refresh button is gone: the lists are read again every 60 seconds and when the page comes back into sight.
4. In Messages the keys S, E and D of the old draft card are gone, since the draft stands in the reply box; R writes a reply, J and K move. A wait is red only after 24 hours.
5. The call plan is one line when the call is allowed, and gives every reason when it is not. The line leaves out the 140-series number and the date of the do-not-disturb check.
6. Last contact and Calls so far count contacts only (a call, a note, an enquiry), not changes of stage.
7. No What to say on Calling: the client has given no script. A phone shows no list of keys.
8. A form counts as changed against how its boxes stood when they were first used. "Add as new lead" from the call window asks first when a form is half filled.
9. A row names its company only while several are viewed.
10. Removed as nothing uses them: `listWaitingThreads` and its parts, `WaitingThreadPageDto`, `calling-parts.tsx`, `lead-workspace.tsx`.

**What the kit lacks:** a segmented switch (chips stand in); a small `LimitBar` for a table row; a stage line without numbered circles; an icon for the assistant; one squared corner in the class list; `ListBeside` at the drawn 264 and 300 px (it is two to three); `useHeld` without "send now"; `DataGrid` always draws the table and the cards, so M5's "once" cannot be done here; `PageMore` without a `buttonRef`.
**What the shell lacks:** the page header puts the main button right of More, where the drawing has it first; a phone's way back stands further from the title than drawn; a `Page` drawn by a client component sends its header's code to the browser; the search of the top bar finds no leads (`screens/palette.ts`); a comment in `nav.ts` names the removed `listWaitingThreads`.
**Outside this area:** a loading `div` with an `aria-label` and no role, which the accessibility check refuses, also stands in `team-people-sheet.tsx`, `notification-panel.tsx` and `help-panel.tsx`.

**Checks**

Code under `apps/web/src` and `packages/*/src` is the same from `d05b2f6b9` to the tip: the commits after it change tests and this file only.

| Check | On | Result |
|---|---|---|
| `pnpm build`; `js-budget` | `d05b2f6b9` | passes; all 140 pages within: Calling 198.6 of 199 kB, Converting 200.5 of 202, a lead's page 195.8 of 205, Messages 189.6 of 195, leads 190.0 of 194, the board 190.2 of 193, New lead 185.7 and Walk-in 185.5 of 188 |
| The slice's 23 journey files, one run in three projects, on an empty database after one `e2e:seed` | `d05b2f6b9` | 361 passed, 12 skipped, 4 failed (below) |
| Those failures again | `3d46ba506` | `calling.spec.ts:347` passed in the three projects, and the whole file on a phone (28 passed, 1 skipped); `concierge.spec.ts:82` passed in dark and on a phone |
| Fourteen more journey files that open the leads' pages or the chat, their first run on that seed, in three projects | `3d46ba506` | 424 passed, 28 skipped |
| `pnpm test:security` on the second empty database | `d05b2f6b9` | db 3,906 passed; domain 3,523 passed, 2 failed (below); it stopped there, so web was run by itself |
| The two domain files mended, with `lead-page.test.ts` | `3d46ba506` | 77 passed |
| The web security suite, whole | `3d46ba506` | 880 passed, 3 skipped, 2 failed (below) |
| Those two web files again | `d38136e3d` | `team-lead-across.test.ts` 10 passed; `actions.test.ts` 48 passed |
| Web unit tests | `d38136e3d` | 3,215 passed, 1 skipped, 1 failed: `ci-journeys.test.ts`, on `LOAD_PATHS` (question 1 of 24-12-2026) |
| Unit tests of the other packages | `485a67292`; db again on `d05b2f6b9` | copy-lint 20, tokens 218, ui 253, voice 51, voice-agent 71, contracts 382, db 242, tally-connector 148 and 1 skipped, domain 4,459 |
| Whole `pnpm lint`; `format:check`; `copy-lint`; typecheck of web | `d38136e3d` | clean |
| Typecheck of domain | `3d46ba506` | clean |
| `check-doc-links.py` | `d38136e3d` | one, not of this slice: a link of `fu-label-files.md` |
| `db:generate` | `485a67292` | no change |

**The two databases:** in the suite's own shell the six addresses pointed at the second database (54333), and none elsewhere. Its rows written went from none to 267,788 by the end of the domain suite. The count of the journeys' database (54332) was 12,239 when the suite began and the same after the db suite, with the domain suite under way; it moved only once the journeys ran again. The web suite ran alone later with the same six addresses.

**The plan of the one new filter** (`listTimeline`, only contacts), `EXPLAIN (ANALYZE)` on a lead with 20,000 activities of which one in a hundred is a contact: 0.3 ms, by the index of a lead's activities. A lead whose contacts are very rare reads further. The other reads' plans are in the early check.

**One failure is `main`'s own test and is left as it is:** `actions.test.ts` "search the palette for a stock reader" types six random letters and expects no customer. The search also finds names by resemblance, and after the db and domain suites the database holds some 670 customers of company 1, many with random letters in their names. It failed three times out of eight, each time on other customers. On CI each suite has a database of its own, so it is rarer there. The test should ask that the customer is not among those found by the tag, not that none is.

**The first run on an empty database found five things, all in tests, and no fault of a screen or a read**
- `concierge.spec.ts:82` still looked for the chat in the region of a customer's page. It failed in light, and the card it left behind failed the other two. It now reads the chat's list, and asks only its own card.
- `calling.spec.ts:347` on a phone opened the folded list in the moment the next lead opened, which folds it again. It now waits for that lead.
- `loadLeadPage` stood in no reason of `several-company-reads.ts`. It is read in the customer's scope, as the customer's page is, so it stands under that reason.
- `team-lead-across.test.ts`: in the domain, a General Manager's waiting chats were looked for on the first page only, behind those of the suites before; the pages are now read to the end. In web, the leads nobody has were expected where the fixture has none; two are now given to nobody for that question.

**Not run:** Lighthouse (CI runs it), and the Linux baselines (the prep's: every journey ran without comparing pictures). `concierge.spec.ts:82` in light was not seen green after its mend, since its draft is used up on this seed; dark, at the same width, was.

**Open for the lead**
1. The two questions of 24-12-2026 above: `leads-page` in `LOAD_PATHS`, for which one unit test is left failing, and a form pressed before its scripts arrive.
2. `js-budget.json` has a new line for a lead's page (205 kB), which needs the owner's `checks-ok`.

### 24-12-2026, the lead: the review of the leads area

A review as it should be: met in the browser and held against the rows. **All fourteen are mended in one round,** and the two from outside; 1 first.

1. **Finding 1, how it must work:** *an outcome belongs to a customer somebody was called about.* A key that repeats while it is held does nothing after its first press. On a lead where nothing was dialled and no number was shown since it opened, an outcome asks one question before it is held: "You have not called <name> from here. Save this result anyway?", with *Save it* and *Not now*; so a second press after the next lead has opened, by key, mouse or thumb, stores nothing. Whoever dials (`D`, Call, or *Show the number*) is never asked. Fifty calls in a row stay as quick as the reviewer measured them. Tests: the key held, two presses 200 to 1,000 ms apart by each way, and a call made by another phone.
2. **Finding 2:** a ringing customer never takes the page away while a call, a question, a held outcome or typed text stands; the call window says who rings, and opens them with one press.
3. **Findings 3 and 4** as the reviewer says. For 4 also: whatever was typed is never replaced by a draft.
4. **Finding 5** belongs to `fix/fu-early-press`, which mends it for every form; put `method="post"` on these two now, since they merge first.
5. **Finding 6:** the open lead is read with the list's poll when nothing is held or typed, and the hours are looked at by the clock.
6. **From outside:** a number in the leads list is no `tel:` link; it goes by the one way to call that asks the hours, consent and the do-not-disturb list. A lint or source test names any `tel:` of a customer outside that way (a colleague's or a vendor's number may be one). A call left on the line by `N` is named until its outcome is saved.

The second review, by data and rights, runs beside this (seat 15): its findings join the round if they come before your report. Then `report: vs-leads fixes` with your scores; the same reviewer looks again.

### Fixes, 24-12-2026, seat 11 (lane 924)

All fourteen findings of the first review, the two from outside, and D1, D2, D4, D5 and D6 of the second are mended. D3, the index's number, is the prep's; D7 is `fix/fu-read-then-done`'s. Each new unit and database test was seen to fail: those of the screens on the reviewed code (54 of 106 failed there), and those of the domain, and of the rules that came during the round, with the fault planted. The new journeys were seen only green; what they show had been met on the reviewed code by the reviewer, and finding 1 by me (below). No finding was wrong. No limit rises, `js-budget.json` and `ci.yml` are as they were, and no agent's prompt, tools or eval set changed.

**The first review**

| # | What a person meets now | Where | Test |
|---|---|---|---|
| 1 | A key that is held does nothing after its first press: outcomes, `N`, `D`, and `A` and `R` of the Co-pilot, which would have approved one proposal after another. Where nobody was called from the page since the lead opened, an outcome asks "You have not called … from here. Save this result anyway?", with Not now under the keyboard. Call, `D` and a number shown ask nothing. A press within half a second of the question leaves it standing | `screens/page-key.ts`, `use-call-logging.ts` (`pick`), `outcomes.tsx` (`NotCalled`) | cases in `workspaces.test.tsx`, `page-key.test.ts`, a journey in `calling.spec.ts` |
| 2 | A customer who rings leaves the page alone while a call, a question, a waiting outcome or typed words stand; the window names them and opens them by one press | `calls/auto-open.ts`, `calls/in-hand.ts` | `auto-open.test.ts`, a journey in `screen-pop.spec.ts` |
| 3 | What the customer writes next is shown within 15 seconds in Answered today, on a lead's Messages and on the customer's page. The earlier messages a person opened stay | `whatsapp-thread.tsx`, `shown-chat.ts` | `chat-again.test.tsx`, `shown-chat.test.ts`, two journeys in `messages.spec.ts` |
| 4 | A person's own reply sets aside a draft that came while they wrote, or while the reply was on its way. Nothing typed, spaces too, is replaced by a draft | `reply-box.tsx` | four cases |
| 5 | Save pressed before the scripts are here answers with the form again: no name and no number in an address or in the answer. What was typed is still lost, which is `fix/fu-early-press`'s | `new-lead-form.tsx`, `walk-in-form.tsx` | `lead-forms.spec.ts`, with the scripts held back |
| 6 | The open lead is read again every minute with the list, unless something is held, asked or typed. "You may call" goes from the page at the moment the hours end, by the server's clock | `use-read-again.ts`, `call-plan.ts`; `DialPlanDto` has `asOf` and `hoursTurnAt` | `workspaces.test.tsx`, `dial-policy.test.ts`, `dial-rules.test.ts` |
| 7 | An open menu keeps the keys, in Messages and the Co-pilot too | `page-key.ts` | as 1 |
| 8 | The keyboard goes to Back to the lead as the quote opens, and to Make a quote as it closes | `lead-body.tsx` | `workspaces.test.tsx`, `lead-page.spec.ts` |
| 9 | axe finds nothing on Size at any width; Pump and Rooftop solar are 44 px on a phone; nothing is cut at 1280 px | `lead-body.tsx`, `sizing-panel.tsx` | looked at |
| 10 | The badge wraps, and the outcomes stand in one column where large letters would break a word | `badge-wraps.ts`, `outcomes.tsx` | looked at |
| 11 | Those at work come before those away at equal places; whoever called today and has no presence on record is not "Away" | `calling-team.ts`, `call-queue.ts` | `calling-team.test.ts` |
| 12 | One number, 0459, twice | `docs/05-database.md`, this file | |
| 13, D5 | A call is counted from the press by the server's clock | `call-plan.ts` (`ahead`), `heldInput` | `workspaces.test.tsx` |
| 14 | Both rules have a test | `chats.test.ts`, `workspaces.test.tsx` | |

**From outside.** A number in the leads list opens the lead at its calls, where Call asks every rule; it is a button, since fifty more addresses would take the list over its weight. `dial-links.test.ts` names every `tel:` in the app: it lets the one way pass, a vendor's and our own officer's, and lists two customers' links still to go, the customer's page (vs-customers) and a visit's dialog (vs-projects). A call left on the line is named at the top, with its lead one press away, until its result is saved, also on the next screen that calls after the page was left.

**The second review**

| # | Now | Test |
|---|---|---|
| D1 | A call back goes to whoever looks after the lead, by name; on a lead with nobody it is the setter's own task, and says so | `lead-questions.test.tsx` |
| D2 | For a customer who asked for no calls, More has no call back and no Follow up later, and Close as lost on Calling too, which is asked right after Stop calls | `lead-questions.test.tsx` |
| D4 | Answered today reads the day alone: 5 ms where it took 62 for a caller of two chats, 10 where it took 63 for one of 400 (20,000 chats). Postgres does not trust a bound on `coalesce()` under row-level security, so the index and the query say `case`; it is still one index | the plans in [calling.md](../../04-architecture-appendix/calling.md) |
| D6 | The dialog and `crm.task.create` refuse a call back outside 9 AM to 9 PM | `lead-questions.test.tsx`, `tasks.test.ts` |
| Five faults nothing caught | One case for each | `lead-page`, `lead-people` and `converting-team` tests |

**Finding 1 by the rows of `calls`,** on the production build:

| | Reviewed code | Now |
|---|---|---|
| Calling, `3` held 2 seconds | 11 calls on 11 customers | 1 on 1 |
| Calling, `8` held 2 seconds | 10 on 10 | 1 on 1 |
| Calling, pressed twice 120, 200, 300, 450, 700 and 1,000 ms apart, by key and by mouse | 2 on 2, each time | 1 on 1, each time, with the question |
| The same by thumb | not measured, the seed's leads were used up | 1 on 1, each time |
| Converting and a lead's page, held and twice, by key and by mouse | not measured; the review found 1 | 1 on 1, each time |
| Fifty meant calls in a row, by key and by thumb | not measured here | 50 on 50 customers, 231 and 275 ms to the next lead (381 at most) |

**Decisions the lead's answer did not settle**
1. An outcome that needs a detail (Call back later, Not interested, Wrong number) asks for it as before and not twice: its own button is the consent.
2. While the line is being called, a second or so, the outcomes are off and look it, so that no result is saved beside its call.
3. After an outcome no lead opens by itself whose own call still waits for a result, as a second press would give it that. It is named at the top instead.
4. `crm.task.create` now refuses a call back at night, so one that moves with its lead (given out at night, already due) is set for when calls may next be made. Without that, no such lead could be handed over after 9 PM. The customer's page offers tomorrow at 10:00 where an hour from now is too late (`customer-dialogs.tsx`, one line of vs-customers's).
5. The lists of Calling and Converting were read every minute as if by the person, which kept a session alive for ever on a page left open. They and the open lead are now read quietly (WEB-8).
6. The rows of both lists, and the times in the teams' tables, come beside the page's own code: Calling was over its limit with the rest.

**Scores.** Each screen was opened at 1280 px light and dark, 400 light and dark and 320: 91 pictures, on none of which axe found anything. All but New lead, Walk-in customer and the leads list were opened with letters twice their size too. Calling and a lead's page were opened with no signal; Messages with no signal is only in its journey, and an open chat was not photographed again

| Screen | Score | What keeps it from 10 |
|---|---|---|
| Calling, a lead | 9 | the list's head has chips and a labelled search where the drawing has one switch (the kit's) |
| Calling, the team | 9 | the target's bar is full height in a row (the kit's) |
| Converting, a lead | 9 | at 1280 px This lead stands under the work; numbered circles on the stages (the kit's) |
| Converting, the team | 9 | as Calling's team |
| Messages | 9 | the list's width and the bubbles' corners (the kit's) |
| A lead's own page | 9 | More and the main button stand the other way round (the shell's header) |
| No signal | 9 | a chat not read before stays a placeholder |
| New lead, Walk-in customer | 9 | what is typed before the scripts is lost by an early Save |

**Three faults the last checks found**
- Of the slice, older than this round: on Calling, whether Call is offered is asked as the page opens. Where that answer was lost, the page went on saying "There is no signal" for up to 20 seconds after the signal was back (`no-signal.spec.ts`, met once in three projects). It is now asked again at once, with the rest of the page.
- Of the slice, older than this round: `targets.spec.ts` looked for the callers' table on a team lead's Home by its old name, "Team queues"; the screens of 23-12-2026 (`b33d6c2c4`) named it "Your team's calls", and that journey was not among those run then. It looks for the new name now. vs-insight's own copy of the file still has the old one.
- One of this round's: Home has the callers' table too, and for the times in it would have been sent all the words of a call. A unit test caught it (`b737c6f91`).

**For others**
- **The shell:** with letters twice their size, the count on the bell runs 3 to 9 px off a phone's side, on every page; it is all that is left of finding 10's sideways move.
- **vs-customers and vs-projects:** the two `tel:` links above; each takes its line out of `dial-links.test.ts`.
- **The join:** `fix/fu-lead-asker` is not on `main` yet, so nothing of it is here: the name of the person who asked beside every number and Call, on the list, the lead's page, the call bar and the window of a call, and `PERSON_TO_ASK_FOR` in `leadCustomer()` (`lead-parts.ts`).
- **A follow-up:** `crm.task.reschedule` still moves a call back to any hour.
- **The prep:** the migration was made again under the same number (D4), so a database that has the first index needs it dropped or needs to be fresh. Of the pictures, `lead-size` and `converting-board` change by the boxes of Size (two or three beside each other by the panel's own width); `leads-list`, where the number is a button now, should look the same. The rest were not touched on purpose. The report before this one made none, so all of the slice's are still to be made.

**Checks**

The code of the screens was last changed by `b737c6f91`, that of the domain and the database by `c1229cf08`; the commits after them change tests and documents.

| Check | On | Result |
|---|---|---|
| `pnpm build`; `js-budget` | `b737c6f91` | passes; all 140 pages within: Calling 198.2 of 199 kB, so 0.8 is left (198.6 before the round), Converting 200.7 of 202, a lead's page 197.3 of 205, Messages 189.7 of 195, leads 190.1 of 194 |
| `pnpm lint`, whole; then the folders changed after it | `89af05fca`; `b737c6f91` | clean |
| `pnpm typecheck`, whole; then web in the build | `feb6d8faa`; `b737c6f91` | 12 of 12; clean |
| `format:check`; `copy-lint` | `b737c6f91`; `334f3b903` | clean; no words changed after |
| Web unit tests, whole | `b737c6f91` | 3,280 passed, 1 skipped; one case made stricter after (`2b97e45fe`), its file 10 passed |
| The other packages | `ebeb06b0b` | contracts 382, copy-lint 20, tokens 218, voice 51, voice-agent 71, db 242, domain 4,463, ui 253, tally-connector 148 and 1 skipped. The field app's were not run: nothing of it changed |
| `pnpm test:security`, on 54339, empty before | `e7214516c` | db 3,906 passed; domain 3,531 passed and 1 failed, `several-company-reads.test.ts`: its list names each read by the function round it, and three have a new one since the quiet reads. The suite stops there |
| The rest of it, on 54339 | `3b907a274` | that file 10 passed; web, whole, 882 passed and 3 skipped. The domain suite was not run whole again: only that list changed |
| Journeys, 28 spec files in three projects, on 54332, empty before | build of `7fb823b96` | 681 passed, 28 skipped, 4 failed: `no-signal` once and `targets` three times (above), with 6 of `targets` not run after it |
| Eight of the files again, on the same rows | build of `361cb9c2d` | 168 passed, 1 skipped, 4 failed (below) |
| `converting`, after `e2e:seed` | the same build | 41 passed |
| The two journeys of `calling` that press fast, on the phone, five times each | the same build, `6532adaf4` | 30 passed, the sign-ins among them |
| `lead-page`, `converting`, `lead-forms`, `no-signal`, after `e2e:seed` | build of `89af05fca` | 74 passed |
| `targets`, `calling`, `converting`, `team-lead-across`, after `e2e:seed` | build of `b737c6f91` | 124 passed, 1 skipped |
| `db:generate`; `check-doc-links.py` | `2b97e45fe`; `ebeb06b0b` | no change; one link, not of this slice (`fu-label-files.md`) |

No picture was compared, and Lighthouse was not run.

**The four of the second journey run.** Neither cause is in a screen, and nothing was ever saved on a wrong lead.
- `converting.spec.ts:62`, in the three projects: it works a lead whose call back is due, and the first run had made that call. The seed sets it again, which I had not run in between; after it, the file passed whole.
- `calling.spec.ts:280` on the phone, "saves nothing on the lead being left": the test opened the list too early, and the app could not have saved on the wrong lead there. The test gives the second lead its result and, without waiting for the next lead, opens the list to find the third. A lead that opens folds the list on a phone, so the search box was gone, and the test waited for it until its three minutes were over. It pressed no outcome after that one. The rows say the same: of the three customers of that run (15:31 UTC), the second has the one call that was meant, and the first and the third have none; every other call of those minutes is one a journey meant. The only change is that the test waits for the next lead (`6532adaf4`), and it has passed each of the six times it ran on the phone since. A press of an outcome in that moment would have met the rule of finding 1: nothing while a lead is on its way, and the question on the next.

**The weight of the leads list.** An earlier run of mine failed `leads.spec.ts:68` in the three projects. The cause was mine and is gone: I had given that check's caller 220 leads more to press through. On the clean database it passes, and no journey gives that caller a lead, so it does not depend on their order.

### Ready, 25-12-2026, seat 9 (lane 1061)

The new points of the check are mended but for half of N5, and `main` is taken in at `23547e136` (#486 to #491). Seat 11 did the most of both; this seat read all of it again, tried it on the built app, took each mend out once to see its test fail, and mended what was left: a second half of N1, and a test file that the merge had left red.

**N1 to N8**

| | Now | By | Held by |
|---|---|---|---|
| N1 | **Mended.** The assistant's draft is looked for each time the chat is read, every 15 seconds. Once a person has answered in their own words, a draft for the same message never enters the box and is set aside in the Agent Inbox. This seat added the case where the customer writes again before the chat is read: a draft older than the reply was still offered then | `whatsapp-thread.tsx` (`reads`, `isOver`, `late`), `shown-chat.ts` (`isAnswered`) | `chat-again.test.tsx`: four cases, two of them the reviewer's, with the draft filed 1.5 seconds after the message; `shown-chat.test.ts` |
| N2 | **Mended.** A message that comes by itself scrolls only where the last one was in sight; one's own reply always comes into sight | `whatsapp-thread.tsx` (`inSight`) | three cases in `chat-again.test.tsx` |
| N3 | **Mended.** Call waits until it is known whether the company has a phone line | `use-lead-call.ts` (`reading`) | `workspaces.test.tsx`, Calling and Converting |
| N4 | **Mended.** "It comes up in your calls" where the reader looks after the lead | `lead-questions.tsx`; `owner.isReader` in `LeadPageDto` | `lead-questions.test.tsx`, `lead-page.test.ts` |
| N5 | **The words only.** The question says "You have not called … since you opened this lead", which is true. A customer called by hand and left by `N` is still named nowhere. That needs a second list of calls left open and a way to end one, which is more than a line or two and changes the rule the lead gave for finding 1 | `en.json` | the journeys look for the new words |
| N6 | **Mended.** The width that decides on two columns is counted in letters, on Calling, Converting and Messages | `min-[64rem]` in both screens and `queue-parts.tsx`; `ROOM_FOR_BOTH` | no test: looked at, see below |
| N7 | **Mended.** After an outcome the keyboard stays with the outcomes, also after the question | `outcomes.tsx` | `workspaces.test.tsx`, two cases |
| N8 | **Mended.** | | `workspaces.test.tsx`: the outcome given after Undo asks nothing |

On the built app, at 1280 and 400 px. N1: a draft filed 1.5 seconds after the chat opened came into the empty box after 14 seconds; with a reply in one's own words sent first, the box stayed empty for the 35 seconds it was watched, and the draft stood as turned down. N2: with the page at its top, a new message moved nothing on a lead's Messages at both widths and on the customer's page at 400 px; at 1280 px, where the last message was in sight, that page moved by 64 px to show the new one. N6: at 1280 px with letters one and a half times and twice their size, Calling, Converting, Messages and the leads list do not run off the side.

**What the merges changed**
- `main`'s mend of Messages (an answered chat leaves the list at once, the whole list is read again) and this slice's three views are now one screen. An answered chat leaves *Waiting for us* only; in the other two views it stays.
- The phone's rows of the shared kit (#490) stand in the callers' and the converters' tables and in the leads list. No list of this area shows cards any more; the assistant's report and the quotes are not of this area.
- Each message key was compared with both sides: none is lost, none stands twice. The same was done for the lines `main` added in each file both sides changed: what is missing is what this slice wrote in another way.
- The migration is 0477, `vs_leads_chats_index`, its journal time after 0476's. It makes one index and redefines no function, check or key.

**Three clashes that no conflict showed,** all mended by this seat:
- `messages-screen.test.tsx`, which is `main`'s, failed in all its three cases: its stand-in for the server lacked two actions that this slice's reply box uses.
- The whole lint failed on one line of `messages-screen.tsx`, a mix of both sides. The open chat is drawn in another way now and does the same.
- `team-lead-across.spec.ts` failed twice in each project: `main`'s page header has one box more, so the journey looked for the company's name one box too low. The page does show the company. The journey is mended, its new place was looked up on the running app, and it was not run again.

**Who asked.** `fix/fu-lead-asker` is not on `main`, so nothing of it is here. A trial merge of `efffd41bd` clashes in 19 files, among them `call-queue.ts`, `dial-plan.ts`, `customers.ts`, `next-best-action.ts`, `calling-screen.tsx`, `calling-parts.tsx`, `lead-workspace.tsx` and `leads-screen.tsx`, and both branches have a migration 0477. Beside the clashes, `leadCustomer()` in `queries/crm/lead-parts.ts` has to take `PERSON_TO_ASK_FOR`, and no conflict will show that.

**Checks.** The app's code was last changed by `29350ef7f`; the commits after it change one test file and this file.

| Check | On | Result |
|---|---|---|
| `pnpm lint`, whole; the folders of the last tests | `29350ef7f`; `2ee6be1a5` | clean |
| `pnpm typecheck` | `2ee6be1a5` | 12 of 12 |
| `format:check`; `copy-lint` | `2ee6be1a5`; `6e1198d8e`, no words changed after | clean |
| Web unit tests, whole | `2ee6be1a5` | 3,789 passed, 1 skipped |
| The other packages | `29350ef7f` | contracts 392, copy-lint 20, tokens 218, voice 51, voice-agent 72, db 249, domain 4,577, ui 275, tally-connector 151 and 1 skipped; field 702 |
| `pnpm build`; `js-budget` | `29350ef7f` | passes; all 140 pages within: Calling 198.9 of 199 kB, a customer's page 192.5 of 193, Converting 201.3 of 202, a lead's page 197.7 of 205, Messages 190.1 of 195, leads 190.5 of 194. No limit was raised in this round |
| `db:generate`; `db:docs`; `check-doc-links.py` | `29350ef7f` | nothing to migrate; no file changed; one link, not of this slice (`fu-label-files.md`) |
| Test files on Postgres (54332): 19 of the domain, 2 of web | `6e1198d8e` | 348 and 52 passed |
| Each mend of N1 to N4, N7 and N8 taken out, one at a time, 10 in all | `134cf9fb5` | a test fails for each |
| The screens, 54 openings, all measured and 26 of them looked at by eye: Calling, Converting, both teams, the leads list, a lead's page and its Messages, Messages and an open chat, at 1280, 400 and 320 px, light and dark | the build of `134cf9fb5` | nothing runs off the side, and axe finds nothing |

In a first whole run two cases of `workspaces.test.tsx` failed while another lane worked beside it, and the file passed alone: they had not waited long enough for parts that load beside the page. Those parts are fetched before the first case now, and the whole run after it passed.

**Journeys, some and not all,** on the build of `134cf9fb5`, in the three projects. The lead has them run on GitHub, so none was run again after the mends above.
- Eleven spec files without comparing pictures (`calling`, `converting`, `messages`, `concierge`, `leads`, `click-to-dial`, `copilot`, `call-transcript`, `targets`, `team-lead-across`, `channels`): 220 passed, 5 skipped, 6 failed, which are the clash in `team-lead-across` above.
- `lead-page`, `lead-forms`, `screen-pop` and `no-signal` passed in a run before it, which compared pictures. That run's 33 failures were pictures, and drafts of a database seeded twice. All those journeys passed in the run above.

**What did not run:** the whole security suites, the other journeys (among them `handover`, `help`, `notifications`, `uat` and `walk-in`, which this slice or `main` changed), the Linux pictures and Lighthouse. After the open chat of Messages was drawn in another way, only its unit tests, lint, typecheck and build ran, no browser.

**The pictures,** each in the three projects, to be made in the Linux image; none was changed here.
- **New, 4:** `lead-size`, `lead-calls`, `lead-messages`, `messages-list`.
- **Other than the ones on `main`, 11:** `calling`, `call-bar-ended`, `concierge-draft`, `concierge-report`, `converting-board`, `converting-quote`, `leads-list`, `leads-board`, `leads-new-teleCaller`, `leads-new-teamLead`, `messages`. This machine draws letters a little differently, so one or the other may turn out the same there; `concierge-report` is not of this slice.
- **To look at, not compared here:** `home-team-lead` (it has the callers' table), `copilot-panel`, `copilot-report`, `leads-walk-in`.
- The three of `screen-pop` are as they were.

**For the owner's `checks-ok`:** `js-budget.json` (one new line, a lead's own page, 205 kB) and `.github/workflows/ci.yml` (the name `leads-page` in `LOAD_PATHS`; the step *Build* from 8 to 12 minutes).

**For the lead at the join**
1. Who asked, as above. Calling has 0.1 kB left and a customer's page 0.5, so whatever the join adds to them has to load beside the page, or something has to go.
2. The migration of whichever branch comes second moves after 0477.
3. N5's other half, if it is wanted: until a phone line is set up every call is made by hand, so a call left by `N` is named only where the person comes back to it.

### Room on Calling, 25-12-2026, seat 19 (lane 1089)

Built and checked in the cloud on seat 19. Each of the three pages has more than 1 kB (1,024 bytes) of room and no limit is raised.

| Page | Before (`36d8685c6`) | After | Limit | Room |
|---|---|---|---|---|
| Calling | 198,911 | 197,720 | 199,000 | 1,280 |
| Converting | 201,318 | 199,606 | 202,000 | 2,394 |
| A customer's page | 192,537 | 191,514 | 193,000 | 1,486 |

All 140 pages are within their budgets. 100 pages shrank and 35 grew, most of them by a few bytes. Three grew by more than 200 bytes: `/price-master` 1,124 (3,070 left), `/quotes/new` 900 (713 left) and `/leads/board` 577 (2,148 left). Their own code grew by 70 to 190 bytes; the rest is the bundler cutting its files differently, which compresses less well.

**What comes late, and how**

| Part | Pages | How it comes |
|---|---|---|
| The questions under More, with "Customer asked for no more calls" now one of them (`leads/answered-question.tsx`) | Calling, Converting, a lead's page | On the press, by `usePartOnPress()` over `useDeferredPart()`; also fetched ahead 1.5 s after the page stands. More shows that it waits |
| The entries under More: their words, their rules and their drawing (`leads/lead-more-items.tsx`, the kit's `more-items.tsx`) | the same three | With the menu's own code, by `DeferredMenu`'s `load`, which is `useDeferredPart()`; also fetched ahead |
| The page with no lead open (`calling/calls-done.tsx`, `converting/none-open.tsx`) | Calling, Converting | Nobody presses for it: a dynamic part, fetched ahead |
| The dialogs, the sizing panel, the lead's details and Raise a claim | a customer's page (Raise a claim on a serial's page too) | On the press, by `useDeferredPart()` |
| The duplicate cards, the documents and the chats | a customer's page | They stand on the page, so they come as it opens, as before; with no signal each says so in its place, with Try again |

Not late but no longer sent: `formatCount` and the call-back helpers have files of their own (`screens/format-count.ts`, `screens/call-details.ts`), so Converting and Calling do not carry the money and date formatting, or the form's helpers, beside them.

**Nothing to save:** the key help, the call bar's end, Everything so far and the last call's line were in files of their own already, and the team's tables are drawn on the server.

**With the page, as before:** the outcomes, Call, the rule whether one may call, the numbers and a call already running at opening.

**A press while a part is on its way** waits at its button and opens the part when it comes, if the person is still there. With no signal the page says so (`common.openFailed`, for More `shell.moreFailed`) and the next press asks again. The keyboard stays on the button.

**A fault mended on the way:** the dialogs of a customer's page never gave the keyboard back when they closed. The old code named no button for it; each dialog now names the button that opened it.

**Checks**

- Build and `js-budget` on the final code: every page within its budget.
- Journeys `calling`, `converting` and `lead-page`: 40 passed in desktop-light, 40 in desktop-dark, 39 in phone with 1 skipped (the keys, which a phone has not).
- Journeys `customers` and `no-signal` in desktop-light: 34 passed; `customers` again in desktop-light and phone on the final build, passed.
- In a real browser, desktop-light and phone, by a journey that is not in the branch: a lost file for a question, for More's entries, for a customer's dialog and for the chats is said, and comes with the next press. It found the fault above.
- Whole-repository lint, typecheck, `format:check` and `copy-lint`: clean. After the last mend, in `components/customers` alone, the typecheck of `web`, that folder's lint and `format:check` ran again: clean. Unit tests of `@shakti/ui`: 275 passed.
- Unit tests of `web` on the final code: 3,804 passed, 1 skipped (it was skipped before), in 366 files. New are the late and the no-signal cases in `calling/late-parts.test.tsx` (7) and `customers/late-parts.test.tsx`.

**Not checked**
- No picture was compared or written (`--ignore-snapshots`). None should change: by design only what is on its way looks different. GitHub's run decides.
- The journeys `calling`, `converting` and `lead-page` ran before the last two mends, which touch only `components/customers`; `customers` and the build ran after them. `no-signal` ran before them, in desktop-light only.
- An incoming call was not tried in a browser by hand; its code (`shell`) is not changed.

**Choices the entry did not settle (lead to confirm)**
- `useDeferredPart()` serves what is pressed. The empty pages and the parts that stand on a customer's page have no press, so they use a dynamic part and React's `lazy`.
- The questions and the entries of More are still fetched ahead, so that they open if the signal goes after the page stands.
- The key help stays as it was: made a pressed part it would cost the page more than it saves.

**For the merges to come**
- `use-part-on-press.ts` is the unchanged copy from `feat/vs-stock`. `raise-claim-button.tsx` is changed on both branches, a small clash in its imports.
- `feat/vs-customers` deletes `account-screen.tsx`: the delete wins, and the room on a customer's page must then be measured again.
- `defaultCallbackLocal`, `inCallingHours` and `suggestedLostReason` moved from `screens/calling.ts` to `screens/call-details.ts`: a branch that imports them from the old place fails its typecheck until the import is changed.

## Review

Reviewed 24-12-2026 on `d3947c34b` (the slice's own diff is `origin/feat/vs-shell...HEAD`), on the production build with the journeys' seed. Findings were met in the browser and compared with the database's rows, unless marked as read.

**Verdict: not yet. Finding 1 must be mended first; it blocks. Findings 2 to 5 are small and worth mending in the same round. The rest can follow.**

### Findings

| # | Severity | Where | What happens, and how a person meets it | Evidence | Smallest mending |
|---|---|---|---|---|---|
| 1 | **High**, confirmed | `apps/web/src/screens/calling.ts:49` (`shortcutFor`), `components/calling/calling-screen.tsx:255` (`onKey`) and its `pick` | On Calling a key held a moment too long, or an outcome pressed twice, saves the outcome on the next customers too, whom nobody called. The next lead now opens at once and its outcomes can be pressed at once, and each new outcome sends the one before, so Undo reaches the last only | `3` held 1.8 seconds: 6 calls saved on 6 customers. `8` (Qualified) held 1.5 seconds: 3 leads handed to a converter. Two presses of Not reachable 200, 300, 450 and 700 ms apart: 2 customers each time (120 ms: 1). A held Not reachable uses up a customer's tries. Outcomes that ask first (Wrong number, Not interested, Call back later) are safe, and so are Converting and a lead's own page, where the lead stays | Take no key with `event.repeat`, and no outcome for about 700 ms after a lead opened. A test for each |
| 2 | Medium, confirmed | `apps/web/src/calls/auto-open.ts:17` | A customer rings while the caller is on another lead's own page with a call on the line: the page changes to the customer who rings, and the call bar is gone with the call's length, before its outcome is saved. Calling and Converting stay | From a lead's page with "On the line", the simulated ring opened `/customers/…`; back on the lead, nothing asks for the first call's outcome. The brief asked for the address in this list, when the page had no call bar | Take the address out of `QUIET_PAGES`, or do not open while a call, a question or a held outcome stands |
| 3 | Medium, confirmed | `screens/messaging/messages-screen.tsx:284` (`heardAt`), `screens/messaging/whatsapp-chats.tsx:63` | In Answered today, what the customer writes next is not shown in the open chat: the chat leaves the list, and its time with it. A lead's Messages tab never reads again. The person answers without having seen it | Stored within 5 seconds, not shown after 60 (Answered today) and 65 (a lead's Messages); in All chats it came within 17 seconds. Only the lead's tab was so before (as on a customer's page) | Read the open chat again on the list's own 15 seconds, wherever its row is; the same in `WhatsAppChats` |
| 4 | Medium, confirmed | `screens/messaging/reply-box.tsx:94` (`draft`) and `submit()` | The assistant's draft comes while a person writes. They send their own reply, the box empties, and the draft fills it: one more press sends the customer a second answer. The code's own comment says the draft must be set aside first | Own words sent (1 message stored), then the box held "Thank you for writing to us. How deep is the bore…" | In `submit()` ask `read`, not `draft`, whether a draft waits, and set that one aside |
| 5 | Medium, confirmed; `main`'s too | `components/leads/new-lead-form.tsx:136`, `walk-in-form.tsx:129` | Question 2 of 24-12-2026: Save pressed before the scripts arrive loads the page again with the customer's name and whole mobile number in its address, so in the browser's history and any log of addresses, and everything typed is lost | With the scripts 9 seconds late: `GET /leads/new?…name=…&phone=…`, the same for a walk-in. The sign-in form is safe: React puts an address of its own on a form with an `action` | `method="post"` on these two now; the other staff forms built with `onSubmit` in a slice of their own |
| 6 | Low, confirmed | `components/calling/use-open-lead.ts`, `converting-screen.tsx`, `lead-page-screen.tsx` | The open lead is not read again, only the list is. A lead a colleague took, or one called in another tab, stands as it was until a press is refused; "You may call until 9 PM" still stands at 21:03 | After 65 seconds the taken lead still stood; `D` then says it may have moved, and nothing is saved. Two tabs saved two outcomes for one lead, one from each. At 21:03 `D` is refused with the reason | Read the open lead with the list's poll when nothing is held or typed |
| 7 | Low, confirmed | `calling-screen.tsx:257`, `converting-screen.tsx:267`, `lead-page-screen.tsx:80` | With the More menu open, a letter or a number still works on the page: `N` skips the lead, `3` holds an outcome | Both seen; the outcome was taken back | Add `[role="menu"]` to the check for a dialog |
| 8 | Low, confirmed | `components/leads/lead-body.tsx` (quote), `quote-panel.tsx` | Make a quote and Back to the lead lose the keyboard's place: the focus falls to the page's start, in a workspace made for the keyboard (WCAG 2.4.3) | The focused element was `BODY` five seconds after each, on Converting and on a lead's page | Focus Back to the lead as the quote opens, and Make a quote as it closes |
| 9 | Low, confirmed | `components/sizing/sizing-panel.tsx` | Size: the headings go from 1 to 3 (axe, moderate); Pump and Rooftop solar are 36 px high on a phone where 44 is the rule; at 1280 px "In the borewell (submersible)" is cut | axe on Converting and a lead's page, all widths; measured at 400 and 320 px | A level 2 heading, the phone's control height, two columns below the wide width |
| 10 | Low, confirmed | `components/converting/team-table.tsx`, `components/calling/outcomes.tsx` | Text at twice its size on a phone: the badge "1 lead needs a size" runs out of its card and the page moves sideways by 14 px; outcome names break inside a word ("Interest-ed") | Pictures at 400 px | Let the badge wrap; one column of outcomes when they do not fit |
| 11 | Low, confirmed | `packages/domain/src/queries/calls/calling-team.ts:50` | "The person who is most behind comes first", but people who are away stand above those at work when nobody is late, and a person with 14 calls today is "Away" where no presence was recorded | Team lead's Calling: three away people first, then the one on time with 19 to call | Put those away after those present at equal places |
| 12 | Low, confirmed | `docs/05-database.md:785`, and this file's table of part 1 | The index is said to be in 0447, which is another slice's migration; it is `0459_vs_leads_chats_index` | The migrations folder | One number, twice |
| 13 | Low, confirmed | `components/calling/use-call-logging.ts` (`heldInput`) | An outcome with no call placed now carries the computer's own time as the call's start. A clock two hours slow stores the call two hours early; before 9 AM by that clock it would be refused (read) | Clock 120 minutes slow: `started_at` 120 minutes before `created_at` | Send how long ago it was pressed, or leave the start out when the outcome goes at once |
| 14 | Low, confirmed | `packages/domain/tests/queries/chats.test.ts`, `components/calling/workspaces.test.tsx` | Two rules have no test of their own: Waiting for us leaves out a chat the person may read and not answer, and the keys rest while a person types | The first taken out: `chats` and `team-lead-across` pass (61 tests). The second taken out: the 58 unit tests of `components/calling` pass; the journeys were not run on it | One case for each |

**In others' work, not this slice's:** the leads list gives each number as a `tel:` link, which asks neither the hours, nor consent, nor the do-not-disturb list (`leads-screen.tsx:123`, `main`'s; the list is vs-customers's). A call left on the line by `N` is named nowhere afterwards, so its outcome is easily forgotten (`main`'s behaviour too). `docs/runs/phase7/fu-label-files.md` names a branch that the link check reads as a missing file.

### The questions and the test left open

1. **`LOAD_PATHS`:** confirmed and mended by `d1b3ff33f`, which adds `leads-page` to the one pattern and nothing else; `ci-journeys.test.ts` passes. It needs the owner's `checks-ok`, as the new line of `js-budget.json` does.
2. **A form pressed before its scripts:** confirmed in a browser, finding 5.
3. **`main`'s test that fails by chance** (`actions.test.ts`, "search the palette for a stock reader"): confirmed. It passed here. Of 2,000 random tags of six letters, 38 (2 %) resemble a name among this database's 214 customers of company 1 by the search's own limit (0.4); with more customers of random letters, more. It is `main`'s and says nothing of this slice.

### Tried and found sound

- **Fifty calls in a row**, by keyboard and by thumb: 50 wanted and 50 saved each time, none lost, doubled or on another customer; five taken back each time and none of those saved; about 185 ms to the next lead (333 at most); the focus on its name each time.
- **What is stored:** an outcome with the page reloaded, closed or left inside the ten seconds is saved once. With no signal the page says so, keeps the lead, and names the call that may not be saved; an answer lost on the way is said, and the same outcome pressed again is saved once. A lead taken by a colleague takes no outcome, and the caller is told.
- **Every way to a call** (the button, `D`, an outcome, on Calling, Converting and a lead's page): nothing is dialled or saved at 08:30 or 21:30, nothing is dialled to a number on the do-not-disturb list, and each reason is said. `D` held down places one call. All calls were the simulated provider's.
- **Messages:** a STOP that comes while a reply is written stops it, with the reason; past the 24 hours only a ready message is offered.
- **Who sees what:** the answers the browser gets, for twelve roles over eight addresses. No whole number on Calling, Converting, Messages' lists or a lead's page before a call; own-scope roles get their own leads only; the team lead gets the team's; a lead of another company, or a colleague's, answers "We couldn't find this screen" with nothing of it. An open chat shows the customer's whole number, as on `main`.
- **Looks:** eleven screens at 1280 light and dark, 400 light and dark, 320, a 200 % zoom and twice the text: axe finds only the heading of finding 9, and nothing runs off the side but at twice the text (finding 10, and 4 px on a lead's page).

### Checks

| Check | Result |
|---|---|
| Domain, 13 security files of the slice's reads and of the calls' commands | 221 passed |
| Web security: `team-lead-across`, `actions`, `no-order-amounts` | 86 passed |
| Web unit tests, whole | 3,216 passed, 1 skipped |
| Journeys on the computer's size, 17 names of spec files (no pictures compared) | 105 passed |
| Typecheck, whole and uncached | 12 of 12 |
| Lint of the touched folders of `apps/web`, `packages/domain` and `packages/contracts`; copy lint; format | clean |
| `js-budget` | 140 pages within; a lead's page 195.8 of 205 kB, Calling 198.6 of 199 |
| `db:generate` | no change |
| `check-doc-links.py` | one line, `fu-label-files.md`, not this slice's |

**Planted changes, each taken out again:** Make a quote offered without the right (3 tests fail), the team's order turned round (1 fails), a lead's page off the quiet list (1 fails). Two were noticed by no test that was run, finding 14.

### Scores beside the drawing

| Screen | Builder | Review | What takes the points |
|---|---|---|---|
| Calling, a lead | 9 | 7 | finding 1; finding 6 |
| Calling, the team | 9 | 8 | finding 11; the target's bar, as the builder says |
| Converting, a lead | 9 | 8 | findings 8 and 9 |
| Converting, the team | 9 | 8 | finding 10 |
| Messages | 9 | 7 | findings 3 and 4; the list's width, the kit's |
| A lead's own page | 9 | 7 | findings 2 and 3; 8 and 9 |
| No signal | 9 | 9 | the same reason as the builder's |
| New lead, Walk-in customer | 9 | 8 | finding 5 |

With findings 1 to 5, 8 and 9 mended each stands at 9. The differences from the drawing that the builder names were looked at and hold.

**Not checked:** Lighthouse, the Linux baselines (not made yet), the voice and Realtime paths, a session that ends while an outcome is held, and a real phone or provider. Read only: the plans in `calling.md`, the Co-pilot's panel, and the leads board.

### 24-12-2026, the lead: the second review, into the same round

Seven findings, most already mended on `6e31b4c81`: quick work. Still in this round: *Set a call back* is not offered on a lead's page or in Converting for a customer who asked for no calls (D2); `crm.task.create` refuses a call back outside the calling hours, as the outcome's own does (D6); one test for each of the five faults nothing caught. D3, the index's number, is the lead's at the join. D7 goes to `fix/fu-read-then-done`.

### 24-12-2026, the lead: who asked, on the screens of this area

`fix/fu-lead-asker` is built and in review: a lead knows which person of the customer asked (`askedBy`, `PERSON_TO_ASK_FOR`), else nobody is said and the main contact stands. When it is on `main`: **the name beside every number and Call says whom one calls** ("Ramesh, who asked" or "Sita, main contact"), on the list, the lead's page, the call bar and the window of a call; a quote sent to another person's chat says whose chat it is, before it is sent; "no phone number" names the person who has none. This area's own copy of the bar's read, where there is one (`leadCustomer()` in `queries/crm/lead-parts.ts`), takes `PERSON_TO_ASK_FOR`. If the round is over before it is on `main`, name it in the report: the lead takes it to the join.

### 25-12-2026, the lead: the check, the last mends and the way to `main`

A hundred calls in a row, none lost, none twice, none on the wrong customer: the heart of this product holds. **N1 and N2 now, and the other new points of the check that are a line or two;** what is not taken is named with its reason. For N1 the draft is read with every read of the chat, and one that is older than the reply just sent is set aside, not offered.

**Then this branch is made ready, by the same lane:** `origin/main` (with #490, the shared rows, and #491 if it is there by then) taken in by a merge commit, each conflict read on both sides; the migration after `main`'s last, its journal time too, `pnpm db:generate` finding nothing and `pnpm db:docs`; every function and check it redefines compared with `main`'s latest text (slice-integration §10); the phone's rows where cards still stand; typecheck, lint, unit tests, build and page sizes. The suites and journeys run on GitHub: no database is waited for. In `.github/workflows/ci.yml` the time limit of the step *Build* goes from 8 to 12 minutes in the same change as the name in `LOAD_PATHS`: a slow machine of GitHub ran past it twice on 24-12-2026, and no check changes. The report lists the pictures that are new or changed. `report: vs-leads ready`.

### 25-12-2026, the lead: this lane goes on at seat 9

Seat 11's account waits for its usage limit. If its agent comes back, it stops here: seat 9 has the branch.

### 25-12-2026, the lead: room on Calling

GitHub's run 51689633256 passed but for pictures. *Calling* stands at 198.9 of 199 kB, and Home and the stock area, which merge first, both add a little to what every page loads. No limit is raised: Calling, and Converting and a customer's page beside it (201.3 of 202, 192.5 of 193), get at least **1 kB** of room each, by loading later what nobody sees before the first press (the questions under More, the key help, the call bar's end, Everything so far), each by `useDeferredPart()`. Nothing a caller needs for the first call may come late: the outcomes, Call, the rule whether one may call. Then the unit tests, the journeys `calling`, `converting`, `lead-page` in three projects, the build and `js-budget`, and `report: vs-leads room`. The lead changed `All` to `All leads` on Converting; take that in first.

### 25-12-2026, 15:05, the lead: onto the collecting branch

The room on the pages is read; thank you, seat 19. The last step, for seat 8, who built the screens:

1. **Take in `origin/join/two`** by one merge commit: `main` with Home, the erasure, Money and My work; prices, projects, a person who leaves, all the settings with People, purchasing, visits, both parts of what a page showed, the chance tests. The migration 0477 moves behind its last one. Its words win for what it renamed (*Call results*, *Dealers*, *Papers to collect*, *People*); the journeys of this slice follow. A chat counted before it has come is mended there too (`visits.spec.ts`): the same text.
2. **`seen`:** the four lines of `feat/vs-leads` in `as-read-list.test.ts` (`crm.opportunity.assign`, `crm.opportunity.stage.move`, `messaging.message.send`, `calls.call.dial`): the pages send what they showed, a refusal says what changed, and the lines move to ASKS; `seen` stays optional where an assistant's draft or another command runs them.
3. **From the walk** (`docs/runs/phase7/joined-walk.md`, there now): **W4,** after a result that hands the lead over: who has it now and the next one opens, no red "We couldn't find this lead"; **W53,** a choice left out in Add a lead and Walk-in says "Choose the kind of site", not that details are missing; W50 is `fix/fu-first-morning`'s.
4. No limit is raised; `ci.yml`'s longer build is there already, so this branch keeps only its line of paths.
5. The whole checks, the journeys, `report: vs-leads joined`. The lead reads the difference. `feat/vs-customers`, `fix/fu-lead-asker` and `fix/fu-two-tabs` come after this one.

### 25-12-2026, 18:41, the lead: joined

`feat/vs-leads` (`778075979`) is in `join/two` at `ccf86e5b8`; the suites and the journeys run on GitHub on that commit. Four small clashes; the boxes of what a lead said had gone back to `type="number"`, which loses "7,5" in the browser: they are text boxes with the comma's words again. If your own runs show something still, mend it on this branch and report `report: vs-leads after the join`; otherwise the lane ends here. Thank you, seat 8.

## Review 2, data and rights (seat 15, lane 919)

Tested 24-12-2026 on the code of `d3947c34b`, and each finding looked at again on `6e31b4c81`, seat 11's fixes (`b935011d9` after it changes tests only). Queries and commands were called on real Postgres as each person and compared with the tables. **No finding is high; no reader was shown or could change anything they have no right to.**

### Findings of review 2

| No. | Weight | Where | What happens, to whom | How to see it | Smallest fix |
|---|---|---|---|---|---|
| D1 | Medium, confirmed, this slice's (the question and its words) | `components/leads/lead-questions.tsx:275` | "Set a call back" on another person's lead gives the call to whoever set it, while the words say "The lead comes up in your calls at this time." It comes up in nobody's: the owner's page and queue do not know of it, and the setter's queue holds only leads they own. The time agreed with the customer passes unseen, except in the setter's own tasks. A team lead, a General Manager and an Executive meet it, on a lead's page and in Converting for a colleague | Team lead sets 3 PM on a caller's lead. At 3:01 PM the owner's page has no next call and their queue says `not_called`; the team lead's queue is empty | Send `assigneeId` with the lead's owner when there is one, and say whose calls it comes up in |
| D2 | Medium, confirmed (the queue and the refusals by data, the buttons by reading), this slice's | `components/leads/lead-actions.tsx` (`later`, `lose`), `components/calling/outcomes.tsx:104` | After "Stop calls" in Calling the lead stays in the caller's queue as due, its outcomes are off and "Close as lost" is left out of More, while "Follow up later", which sets three more calls, is offered. The call in which the customer asked cannot be logged either (`call_consent_withdrawn`) | Withdraw a consent on a lead with a due call; read the queue; log an outcome | While `consentWithdrawn`, offer Close as lost and leave out Follow up later; after stopping, ask to close |
| D3 | Medium, confirmed, at integration | `packages/db/migrations/0459_vs_leads_chats_index.sql` | `main` has another 0459 and ends at 0465: the snapshot and the journal conflict, and with its present journal time the index would be skipped by the migrator on a database that has `main`'s | `git merge-tree` of the branch and `main` at `b5176ecab` | Number and journal time after `main`'s last. It redefines nothing, so nothing of `main`'s is lost; it took 25 ms to build on 33,345 chats |
| D4 | Low, confirmed, this slice's | `queries/messaging/chats.ts` (`LATEST`, `answered`), `docs/04-architecture-appendix/calling.md:53` | "Answered today" does not begin at today: under row-level security Postgres does not use a bound on `coalesce()` as an index condition, so it is asked of each row. Each reader without a full page reads all the company's chats, a General Manager too on a quiet morning, and All chats reads every row before its cursor | `EXPLAIN` as the app's role on 33,345 chats: 33,333 rows removed, 117 ms for a caller; 60 ms for a General Manager with none today | Bound and order `answered` by `last_inbound_at` with an index on it: 5 ms for the same caller |
| D5 | Low, confirmed, this slice's; adds to finding 13 | `components/calling/use-call-logging.ts` (`heldInput`) | A computer three minutes slow puts the call before a lead that came in, or was opened again, two minutes ago. That try is not counted, so the customer is called four times and not three | Start three minutes back on a lead two minutes old: tries 1, 1, 2, 3 | The fix of 13 |
| D6 | Low, confirmed, this slice's words over `main`'s command | `components/leads/lead-questions.tsx` (`CallBackQuestion`), `commands/crm/tasks.ts` | "Choose a time between 9 AM and 9 PM", and 10:30 PM is taken, by the dialog and by the server; the outcome's own call back refuses it | `crm.task.create` with 22:30 | Refuse it in the dialog; the command is a follow-up |
| D7 | Low, confirmed, `main`'s command | `commands/crm/move-opportunity-stage.ts` | A page read before the lead moved on sends it back without a word: at Quoted, a page that still says Contacted offers Qualified, and the lead goes there with a new hand-over event | Lead at stage 4, move to 3 | The re-read of finding 6 makes it rare; an expected stage in the command is a follow-up |

### The findings on the newest code (`6e31b4c81`)

| No. | Now | Seen how |
|---|---|---|
| D1 | Mended | Set by the team lead, the General Manager, the Executive and the owner: each time it is the owner's next call and due in their queue. A lead with nobody gives the setter a task and says so |
| D2 | Mended, one thing left (low) | Read: Close as lost is offered, Follow up later is not. On a lead's own page and in Converting "Set a call back" is still offered for a customer who asked for no calls: add the same condition to `callBack` |
| D3 | **Open, for the integration** | `main` ends at 0471 by now. The new journal time is after `main`'s last, so only the number and the snapshot are left. The index changed with D4: a database that already has the first one needs it made again |
| D4 | Mended | The day's start is now in the index condition of the plan, as the app's role. Its time at volume was not measured again |
| D5 | Mended | Read: the press is counted by the server's clock |
| D6 | Mended in the dialog | Read; the command still takes 10:30 PM, a follow-up |
| D7 | Open, a follow-up in `main`'s command | The open lead is read again now, so it is rare |

After the fixes the 660 reads and the chats were compared once more: the only difference is a lead nobody looks after, whose page shows no next call to other readers though somebody has one set on it. That is the rule as written.

### Planted faults

Twenty-eight, one at a time, each taken out again, on the reviewed code against 13 security files of the slice's reads (305 tests); a control fault failed six. Seven failed a test. Of the twenty-one that did not, most cannot be met: row-level security or a second check stands behind them, or another suite holds them (`dial-rules.test.ts` for the consent). **These have no test in those files and would show a person a wrong number:**

| Fault nothing caught | What a person would see |
|---|---|
| `lead-page.ts`, `chatsOf` without the company | A reader of two companies: the other company's chats counted on the lead's page. The one of these seen to happen when tried: 12 wrong answers |
| `lead-page.ts`, `sizeCountOf`, and `converting-team.ts`, `sizeGroupsSql`, without "made by a person" | An assistant's size counted as a person's |
| `converting-team.ts`, `heldLeadsSql` without `credit_held_at` | Every draft order counted as held |
| `converting-team.ts`, `lateCallsSql` without the owner | A colleague's call counted as the owner's late one |
| `lead-people.ts` without `entityIds` | A person of two companies shown with the other company's count of open leads |

Low; one case for each is enough.

### Plans at volume, once

As the app's role under row-level security: company 1 with 100,000 leads (60,000 open; 40 callers, 10 converters, 4 teams), 150,000 calls, 65,000 tasks, 600,000 timeline rows, 20,000 sizes, 14,300 quotes, 33,345 chats, 266,679 messages. Median of six calls of the whole read, on the reviewed code.

| Read | Time | Grows with |
|---|---|---|
| A lead's page | 56 to 57 ms | the lead |
| Calls to make; Later today | 43 ms; 24 ms | the caller's own leads (1,500 of them read) |
| Converting, own | 46 ms | the owner's own leads |
| Calling, the team: team lead; General Manager; Executive | 179; 694; 737 ms | **every open lead of the people shown** (its count alone 922 ms under `EXPLAIN` for 57,500) |
| Converting, the team: team lead; General Manager | 111; 256 ms | their open leads, the sizes most |
| People to give a lead to | 14 to 23 ms | their open leads |
| Chats, Waiting for us: General Manager; caller; team lead | 49; 105; 330 ms | the waiting chats (6,678 in the company, 1,667 of the team) |
| Chats, Answered today and All: General Manager; caller; team lead | 26 to 28; 65 to 155; about 168 ms | the company's chats, for whoever's page does not fill (D4) |

Nothing here stops the merge. The team's calls are the one to watch as the open leads grow.

### Checks

- **Who reads what:** 22 people of every role that sees leads, of one company, the other and both, on 15 leads (own, another team's, nobody's, team's only, a customer of both companies, lost, set aside, archived): 660 reads of a lead's page agree with the tables in what is shown, counted and allowed. No name, chat or whole number of another company. The three views of the chats hold exactly those each person may answer.
- **A lead that changed while open:** given away, merged or erased: outcome, move, call back, close, number and page all answer `lead_missing`, and nothing is written.
- **Undo:** it lives in the browser alone. Nothing is sent before the ten seconds end, so no other person or company has anything to take back, and nothing sent is undone. The same press sent twice, at once or later, stores one call; with another outcome it is refused.
- **At the moment of the call:** the number is refused at 8:59:59 AM and 9:00:00 PM and given at 9:00:00 AM and 8:59:59 PM; a consent ended or a number put on do-not-disturb after the page was read refuses the number.
- **Agents, the workers, a voice session:** the six agents and the workers are refused every read of the slice, and with a voice session they are refused logging and dialling. A voice session reads what its person reads.
- **Drafts:** another caller, another team and another company cannot send one; two approvals at once send one message. A draft approved after a person answered is still sent: finding 4, confirmed from the server's side.

**Not checked:** a real phone, provider or WhatsApp number; the messaging worker's own last look at the opt-out and the window (read only); holidays, which the calling hours do not know; whether the hand-over worker takes a lead from its converter after D7 (read only: it keeps the lead while the lock runs); suggestions at each level of trust, beyond the drafts above; a team lead whose role was changed to see calls and not to give leads. The whole security suite, typecheck, lint and journeys were not run by this review, and seat 11's new tests were not run by it either.

## The check of the fixes, 24-12-2026, seat 12 (lane 1029)

On the code of `8c9e2b153`: the production build, the slot's own database with the journeys' seed and fifty leads for each of three tele-callers, the clocks at 11 AM in India. All calls were the simulated provider's.

**Verdict: yes, it may be prepared for the merge, once N1 is mended, with N2's one line beside it. Nothing high is open.**

| | Closed | In part | Open | Left on purpose, not counted |
|---|---|---|---|---|
| The first review's fourteen | 13 | 1 (finding 4, now N1) | 0 | |
| The two from outside | 2 | 0 | 0 | |
| The second review's seven, and its five untested faults | 5, and the five | 0 | 0 | D3, D7 |

### Fifty calls in a row

**Twice fifty wanted, twice fifty in `calls`: each on the customer it was meant for with the outcome that was meant, none twice, none lost, and the three outcomes that were taken back nowhere.** The scripts press what a hand presses and compare the rows at the end. The fifty by keyboard went in several scripts over one list of fifty: twice a script stopped by a mistake of its own, and the next went on from the lead that stood there.

| | By keyboard, 1280 px | By thumb, 400 px (28) and 360 px (22) | The first review |
|---|---|---|---|
| Calls, wanted and stored | 50 and 50 | 50 and 50 | 50 and 50 |
| From the press to the next lead, its outcomes ready | 166 ms, 242 at most (28 presses) | 180 ms, 313 at most (24 presses at 400 px); 193 with those at 360 px | 185 ms, 333 at most |
| From there until Call can be pressed | 99 ms, 127 at most | 85 ms, 195 at most | not given |

| In between | What happened |
|---|---|
| An outcome changed at once | Undo is one Shift and Tab away; the lead opens again with the keyboard on its name, and the other outcome is taken with no question. One row, the second outcome |
| The same press twice, 150, 350 and 600 ms apart; a key held 1.8 seconds | One row. A second key press asks on the next customer, with Not now under the keyboard; a second tap often lands on nothing, as the page has moved |
| A call back's time | Asked for, Enter or Save call keeps it, and its task stands at that minute |
| Words half typed, a time half typed | Both stay while a customer rings, the held outcome goes and the list is read again |
| A customer rings during a call | The page, the call and the open lead stay; the card names who rings |
| The signal lost in the middle of a save | The call is named as perhaps not saved. The same outcome pressed again is one row, also where the server had saved it and only its answer was lost |
| A slow answer | Whatever is asked of the server next waits for the save, since the browser sends one change at a time (Next.js): with an answer of 9 seconds the next call was placed after 9, and with one of 6 seconds a next lead opened after 6.2, as its press sent the outcome before it. The page says "Saving the call with …"; nothing is lost |
| An outcome that asks for a detail | 492 ms to the next lead, as the save is waited for; once 5.5 seconds, while this machine's own process handed on 505 events the seed had left, which a hosted environment does elsewhere |
| A call left on the line by `N` | Named at the top, its lead one press away |
| The end of the list | "Every call is made", and the last outcome still has its Undo |

### The first review's findings, taken again as they were found

| # | Now | How it was taken again |
|---|---|---|
| 1 | **Closed** | On Calling, by the rows of `calls`: `3` held 1.8 seconds and `8` held 1.5 seconds, 1 call on 1 customer each; `3` held with nobody called, the question and no call; Enter and Space held on an outcome's button, 1 on 1; two presses 120, 200, 300, 450, 700 and 1,000 ms apart by key and by mouse, 1 on 1 each time, and by thumb at 150, 350 and 600 ms. On a lead's own page held, twice by key and twice by mouse: 1 each. Converting has the same code and was not pressed so |
| 2 | **Closed** | On a lead's page a customer rang with the call on the line, with it ended and no outcome given, with a question open and a time typed, and with an outcome held: the page stayed each time, the card names who rings with Open customer |
| 3 | **Closed** | Answered today: shown after 30 seconds (the list's 15 and then the chat's own 15, so not "within 15"). A lead's Messages: 13 seconds, the half typed reply kept |
| 4 | **In part** | As it was found, with a draft that comes together with a message while the person writes: the words stay, the draft is set aside, the box stays empty. With a draft that comes after that read: N1 |
| 5 | **Closed** | Scripts 9 seconds late, Save pressed: `POST /leads/new` and `POST /leads/walk-in`, nothing in an address. What was typed is lost, as said |
| 6 | **Closed** | A lead given to a colleague: after 60 seconds the page says it could not be found and may have moved; `D` shows no number. At 21:00 "You may call" and Call go by themselves, at 9:00 in the morning they come; an outcome after nine is refused with the reason and not stored |
| 7 | **Closed** | More open on Calling, Converting and a lead's page: `N`, `3`, `D`, `Q`, `J` do nothing under it |
| 8 | **Closed** | Enter on Make a quote: the keyboard is on Back to the lead; Enter there: on Make a quote. By `Q` it stays on the customer's name |
| 9 | **Closed** | axe finds nothing on Size at 1280, 400 and 320 px, pump and rooftop, nor in Converting; Pump and Rooftop solar are 44 px high on a phone; no box's text is cut at any of the widths |
| 10 | **Closed** here | Letters twice their size at 400 and 360 px: the badge wraps, neither team's page moves sideways, no outcome's name breaks. Calling still moves sideways by 33 to 47 px, by the bell's "99+" alone: the shell's, and more than the 3 to 9 px the report gives |
| 11 | **Closed** | The team lead's Calling: those on time first, then the four away |
| 12 | **Closed** | One number, 0459, in `docs/05-database.md` and in this file |
| 13 | **Closed** | The computer's clock 120 minutes slow, 120 fast and 3 slow: the call is stored 2 seconds before the server's now each time |
| 14 | **Closed** | Each rule taken out of the code: a test fails (the planted faults, below) |

**The two from outside.** No `tel:` is left in the leads list: a number opens the lead at its calls. A call on the line that was left is named, on Calling and after the page was left, until it has its result. Both closed.

### The second review's findings, taken again

| No. | Now | How it was taken again |
|---|---|---|
| D1 | **Closed** | A call back set by a team lead, the General Manager and the caller on a caller's lead: the words name her, and the task is hers each time |
| D2 | **Closed** | A customer with an agreement to calls on record, "Customer asked for no more calls": Close as lost is asked at once; the outcomes are off; More has neither a call back nor Follow up later and has Close as lost, on Calling and on the lead's page |
| D3 | Left by the lead for the join | Not counted |
| D4 | **Closed**, by reading | The index in the database and the query have the same `case`; the plan and its time at volume are the report's |
| D5 | **Closed** | With 13: a clock 3 minutes slow |
| D6 | **Closed** | 22:30 is refused in the dialog with the hours, the box keeps the keyboard; 15:00 is taken |
| D7 | Left: `fix/fu-read-then-done` | Not counted |
| The five faults nothing caught | **Closed** | Planted again, one at a time (the size in both its places): a test fails for each |

### New findings

| No. | Weight | Where | What happens, to whom, and how it was seen | Smallest fix |
|---|---|---|---|---|
| N1 | **Medium**, confirmed. What is left of finding 4 | `screens/messaging/whatsapp-thread.tsx:130` (`reads`), `reply-box.tsx:111` (`done`) | The assistant files its draft some seconds after the customer's message. Where the open chat was read in between, the page never learns of the draft: 34 seconds later the box was still empty. Whoever answers in their own words sends the reply, the chat is read again, and the draft fills the emptied box: one more press sends the customer a second answer, and its inbox item is still open for others. Seen with a draft filed 1.5 seconds after the message stood in the open chat. The comment "has no other draft either" is untrue | Read the draft with every read of the chat, and set aside a draft that is older than the reply the person has just sent |
| N2 | Low, confirmed, brought by this round | `screens/messaging/whatsapp-thread.tsx:183` | The chat on a customer's page and on a lead's Messages is read by itself now, and a new message scrolls the whole page to it, wherever the person is. On a phone a customer's page moved by 638 px and a lead's by 217, on a computer a lead's by 101, under the hand of whoever is reading or about to press. In Messages, whoever reads back in a chat on a phone is taken to its end | One line: scroll only where the last message was in sight before, or after a reply of one's own |
| N3 | Low, confirmed, older than this round | `components/calling/use-lead-call.ts:39` (`way`, `reading`) | Where the company has a phone line, Call or `D` pressed in the first moment after Calling opens shows the number to dial by hand and places no call: the button works once the rules are read, and whether there is a line is asked after that. The call then goes out from the caller's own number. The journeys' `callFromHere` takes either, so none notices | `reading` waits for that answer too, unless it failed |
| N4 | Low, confirmed, this round's words | `components/leads/lead-questions.tsx:267` | A caller who sets a call back on their own lead reads "It comes up in the calls of Neha Saini at this time", which is herself | "It comes up in your calls" where the owner is the reader |
| N5 | Low, confirmed, this round's words | `use-call-logging.ts:122` (`number`), `calling-screen.tsx` | A customer called by hand (the number shown) and left by `N` is named nowhere, unlike one called on the line. Back on that lead an outcome says "You have not called … from here", which is untrue. Until a phone line is set up every call is of this kind. It is the rule as the lead gave it ("since it opened"), and nothing is stored wrong | Keep the moment a number was shown for each lead, as `undone` does |
| N6 | Low, confirmed, older than this round | `calling-screen.tsx:293`, `converting-screen.tsx:331` (two columns from `lg`) | On a computer whose browser has larger letters, the list keeps its place and the lead has what is left. At 1280 px Converting runs 20 px off the side at one and a half times (More is cut) and 446 at twice; Calling 141 at twice, with a name broken inside a word (Converting). The browser's zoom, which the first review found sound, was not tried again | Let the width measured in letters decide on two columns |
| N7 | Low, confirmed, older than this round | `components/calling/outcomes.tsx` | On a lead's own page an outcome pressed with Enter on its button turns the button off, and the keyboard falls to the start of the page. With the number keys it stays | Focus the line that counts the ten seconds, or the lead's name |
| N8 | Low, confirmed | `workspaces.test.tsx` | That an outcome given after Undo asks no question has no test: taken out (`takenBack`), 877 tests pass | One case |

**The shell's, not counted here.** With letters twice their size a phone's page moves sideways by 33 to 47 px where the bell says "99+" (the report gives 3 to 9), and at the foot "Call" runs out of its box and over Make a quote. The card of an incoming call covers Undo and part of the header on a computer, and the Call bar on a phone, until it is closed; closing it leaves the keyboard at the page's start.

**Looked at and found sound:** the quiet reads (they stop while the page is out of sight, and extend no session, by reading); the rule for call backs at night (the assistant's own proposals are inside the hours already, and a lead given out at night keeps its call back for 9 AM, with a test); presence for whoever called today; the rights, which no change widens; the migration, still one index; the tests that were changed, of which none is looser. **Who asked:** nothing of it is here, and `fix/fu-lead-asker` is still not on `main`: it goes to the join, as the report says.

### Planted faults

Thirty-two, one at a time, each taken out again: 21 on the screens' code against their 877 unit tests, 11 on the domain's against its database tests. A test fails for 28. The other four: Undo and then another outcome (N8); a lead's page that no longer keeps itself, and `method="post"`, for which a journey stands (read, not run with the fault); and the end of the hours, where the fault only left the old line standing until the new answer came.

### Scores beside the drawing

Ten addresses at 1280 px light and dark, 400 light and dark and 360, and at 1280 and 400 with letters twice their size; axe finds nothing on any at the usual size. What is only the kit's or the shell's is named and not mended here.

| Screen | Report | Now | What keeps it from 10 |
|---|---|---|---|
| Calling, a lead | 9 | 9 | the list's head (the kit's); N3 and N5; on a phone an outcome is one scroll away once the number stands |
| Calling, the team | 9 | 9 | the target's bar (the kit's) |
| Converting, a lead | 9 | 8 | N6; This lead stands under the work at 1280 px; numbered stages (the kit's) |
| Converting, the team | 9 | 9 | as Calling's team |
| Messages | 9 | 7 | N1, N2; the list's width (the kit's) |
| A lead's own page | 9 | 8 | N1 and N2 on its Messages; N7 |
| No signal | 9 | 9 | as the report says |
| New lead, Walk-in customer | 9 | 9 | what is typed before the scripts is lost by an early Save (`fix/fu-early-press`) |

With N1 and N2 mended, Messages and a lead's page stand at 9; with N6, Converting too.

### Checks

| Check | On `8c9e2b153` | Result |
|---|---|---|
| `pnpm build`; `js-budget` | | passes; 140 pages within, Calling 198.2 of 199 kB |
| Web unit tests of the calling, converting, leads and message screens | | 877 passed |
| Domain on the slot's database: chats, the teams, a lead's page and people, tasks, dial rules, handover | | 144 passed |

**Not checked:** the whole of the unit, security and journey suites, lint and typecheck on their own (the report's results stand), Lighthouse, the Linux pictures, a real phone, provider or WhatsApp number, the plans at volume, a session that ends while an outcome is held, the Co-pilot's `A` and `R` held down, finding 1 pressed on Converting, and an open chat's own reads on a bad line.
