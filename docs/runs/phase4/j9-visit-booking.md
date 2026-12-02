# J9 Visit booking and the customer's messages (Phase 4, wave 3)

| | |
|---|---|
| Branch | `feat/j9-visit-booking` on GitHub, from `main` `e09d6aa8` (J5 #315 merged) |
| Runs on | the lead's cloud VM, as an agent of the lead session (owner, 29-11-2026: agents in the lead session as well as the seats overnight) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): an agent tool that acts on customer chat, and messages to customers |
| Usage | briefed 29-11-2026 21:30 UTC; builder on Opus 5.5 at high effort (started 21:35 UTC, early check 23:00 UTC, done 30-11-2026, the lead's cloud VM); ahead-prep after D2 on Opus 5.5 at high effort (01-12-2026, an agent of the lead's cloud session) |
| State | fixes |
| Next step | the lead: the fixes' review, the journeys and their Linux baselines, integration |

## Brief
Build [phase4 §8.2](../../03-roadmap-appendix/phase4.md#82-j9-visit-booking-and-the-customers-messages) as written, on J5's slots and finder (`packages/domain/src/projects/schedule.ts`, `projects.slot.propose` and `.confirm`). Points the design leaves to you, settled here:

1. **Booking from the board or the project:** a person picks one of `suggestSlots()`'s offers and books it through J5's own `projects.slot.propose` then `.confirm` (or confirm alone where the board already proposes); no second slot table and no second conflict check: J5's conflict rules run on every save as they do today.
2. **The Concierge's tool `projects.visit.propose`** (A3's agent, least privilege):
   - The tool asks the finder for up to three slots and stores the offer server-side (an offer row or a signed, expiring offer id per slot, your choice, stated in the early check). The customer's reply picks an offer by its id or position only; the tool never reads a date, time or engineer from the customer's free text. Customer WhatsApp content is untrusted input.
   - The choice records a *proposed* slot by J5's propose path with `proposed_by` the agent principal. Confirming stays people-only (J5's rule), so nothing is booked until a person confirms on the board.
   - Only the customer's own project in the conversation's company: the conversation's account must be the project's account, else the tool refuses. A3's other rules stay as they are; the tool is added to the Concierge's grant and to the agent refusal sweep for every other agent.
3. **Messages:**
   - `visit_booked` (the engineer's name and the date in IST) on confirm, once per confirmed slot: a move after confirmation sends it again for the new time, a cancel sends nothing (unless the design says otherwise). Use the outbox and S3's milestone path; the dedupe key names the slot and its confirmed time.
   - `visit_reminder` the day before (IST), through `projects.reminders.process`: a platform-only permission held by `system:workers` (keep every key of `main`'s latest `app.platform_only_permissions()`), a worker route `/api/v1/workers/projects/reminders` verified as the other workers are, idempotent per slot and day, with the QStash schedule `project-reminders-<env>` named for the owner (not created).
   - The milestones get their values and shapes in the contracts and the message catalogue; their subject becomes `project` by a migration that widens the subject check (carry every value of `main`'s latest check).
   - A template not approved for the company is held, not sent (WA-01), as S3's milestones are.
4. **Screens:** the book action on the board and the project page (one tab or link line on the project page, J1's), the Concierge's offer and choice visible in the conversation as A3 shows tool results. Journey: a Project Manager books a visit from the offers and confirms it, and the message log shows `visit_booked` once; a proposed slot from the Concierge shows on the board unconfirmed. With axe and snapshots.
5. **Acceptance:** PRJ-04's second criterion through every path (UI, the agent tool, agent refusal): an Orchestrator or Concierge suggestion changes nothing until a person confirms it; a confirmed visit sends the confirmation once and the reminder the day before.

**Early check (Tier A):** once the contracts, the tool, the commands, the reminder worker, the migration and their tests are committed, write a short report and push `report: j9-visit-booking early check`, then stop.

Files owned: `packages/domain/src/commands/projects/visit*.ts` and their queries; the Concierge's `projects.visit.propose` tool; the reminder worker and its route; the subject migration.

Do not touch: J5's tables and conflict rules beyond calling them; the field app (F3); A3's other tools.

Review checklist: nothing booked without a person; the tool never trusts customer text for a date, time, engineer or project; the confirmation once and the reminder once; a held template sends nothing; `main`'s platform-only keys and subject values all kept.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 4 design](../../03-roadmap-appendix/phase4.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the seven-day push (seats protocol v2, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: <slug> <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: <slug> blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0259 on 28-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (Phase 4 wave 2, from 28-11-2026):**
- `j5-scheduling`: crews, schedule slots, unavailability, the board;
- `j6-qc-costs`: checklists, QC inspections, project cost lines, the contractor vendor kind;
- `f2-sync`: the sync routes, the collections registry, the app's sync loop and Conflicts screen.

On `main` already: J1 (projects), J2 (loans), F1 (the field app and mobile sign-in). Being integrated beside you: J3, H2, U2, H3, R3, HR1, FN1, TC2.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 29-11-2026, the lead's cloud VM (an agent of the lead session): early check
Skills loaded: `add-table`, `add-command`. Worktree `/home/user/shakti-wt/j9-visit-booking`, Postgres on 54343. Contracts, schema and migrations, the four commands, the Concierge's tool in its run, the visit messages, the reminder worker and route, and their tests are committed and pushed; the screens and the journey are not started (the next round).

**Built**
- Contracts (`packages/contracts`): `projects/visits.ts` (`BookVisitInput` = J5's `ProposeSlotInput`, `OfferVisitInput`, `VisitOfferDto`, `VisitOffersDto`, `ProposeVisitInput`, `RemindVisitsInput` with a cursor, `VisitRemindersDto`, `VISIT_OFFER_MAX` 3); `whatsapp.ts` (subject `project`; `visit_booked` and `visit_reminder` live with the values `engineer_name`, `visit_date`, words only, subject `project`; `WHATSAPP_VISIT_MILESTONES`); `SendWhatsAppMilestoneInput` gains `slotId` and `visitAt`, both required for a visit milestone and refused for any other (`milestone_slot_mismatch`); permissions `projects.visit.propose` (agent-only, `own`, the Concierge's grant) and `projects.reminders.process` (platform-only, `system:workers`); event `projects.visit.booked` (subscribed); `ProjectRemindersWorkerBody`/`Response`.
- Schema and migrations: `visit_offers` (new table) and `whatsapp_milestone_sends.occasion` with the unique key `(milestone, subject_kind, subject_id, occasion)` and the subject check widened to `project` `NOT VALID` (generated `0288_j9_visit_booking.sql`); `0289_j9_visit_booking_rls.sql`: `app.platform_only_permissions()` (0284's 25 keys kept, plus `projects.reminders.process`), `app.role_may_hold()` (0223's, plus the agent-only key), `visit_offers` row security, guard and grants, the definers `app.visit_project_open()`, `app.visit_projects()`, `app.visit_offer_busy()`, `app.visit_offer_choose()`, `app.visit_milestone_occasion()`, `app.visit_reminders_due()`, and `app.whatsapp_milestone_subject()` and `app.whatsapp_queue_milestone()` redefined from 0201/0227 with only the project clauses added (each quote and order clause unchanged).
- Commands (`packages/domain/src/commands/projects/visit-*.ts`): `projects.visit.book` (people only: `ctx.run` of J5's `projects.slot.propose` then `.confirm`, each with its own guard, conflict check and audit row); `projects.visit.offer` and `projects.visit.propose` (the Concierge's tool); `projects.visit.remind` (platform-only, with `messaging.process`). Shared: `visit-shared.ts` (the run's thread binding and the two read definers), `projects/visits.ts` (pure: `pickVisitOffers()`, `visitTimeWords()`, `visitMilestoneValues()`), `messaging/queue-milestone.ts` (S3's queue call moved out of the `messaging.milestone.send` handler so the reminder sends the same way; no behaviour change).
- Touched outside the owned files, each a line or a block: J5's `confirmSlot` and `moveSlot` emit `projects.visit.booked` (a move only when confirmed and its start changed); J5's `schedule_slot` machine gains the event `choose` (new → proposed, `projects.visit.propose:own`, the same `startAhead` guard); A3's run, prompt, filter and facts gain the visit step (below); `AGENT_DEFAULTS.concierge.visitOffer` and `promptVersion` `concierge-3`.
- The Concierge (A3's run, `run-concierge.ts`): the facts list the chat's customer's projects waiting for a visit as `P1…` (`app.visit_projects()`) and the open offer by place only (never its times); the answer may carry `"visit":{"offer":"P1"}` or `{"pick":2}` (strict, optional); the filter keeps only a listed label or a place of the open offer, as that time's own id, and nothing when the chat goes to people; the tool runs once per message before any proposal is recorded (`conciergeVisitKey(eventId)` as the commands' idempotency key); an offer's times become the reply in the catalogue's words (`whatsappAnswers.visitOffer`, `visitOfferAnswer()` in `apps/web/src/workers/messaging/answers.ts`), which a person still sends under A3's autonomy; a pick's reply is the new fixed form `visit_pick` ("our team will get back to you", no day or time); no free time, or a refused pick, hands the chat to people (`other`).
- Messages: `handleVisitBooked()` in `apps/web/src/workers/messaging/milestones.ts`, registered for `projects.visit.booked`; `apps/web/src/workers/project-reminders.ts` and `POST /api/v1/workers/projects/reminders` (`nightlyWorkerRoute`, `PROJECT_REMINDERS_PATH`, `JOB_SCHEDULES['project-reminders']` `30 12 * * *`, 18:00 IST, retries 3). The QStash schedule `project-reminders-<env>` and the URL group `evt-projects.visit.booked` are named, not created.
- Registration points (one block each, under a J9 comment): permission catalogue, scopes, seed and labels; `AGENT_MATRIX`, `SYSTEM_MATRIX`; event catalogue and worker registry; `en.json` (errors, action and event names, permission labels, the milestones' helper lines, the offer's words, the audit field); `ENTITY_TABLES`, the matrix fixture and rule, `NARROWER`, the reader-definer list; the registry; `contract-values.ts`; `audit.ts`; `JOB_SCHEDULES` and the QStash routes; SECURITY §3.1, §3.2, §3.3, API §3.6 and DATABASE §6 lines; `docs/data` and `docs/state-machines` regenerated.

**How the review checklist holds**
- *Nothing booked without a person*: the tool writes only a `proposed` visit (`proposed_by` the Concierge); `projects.slot.confirm` is people-only and J5's guard refuses every change after a proposal by an agent; the Concierge holds no `projects.*` or schedule grant. Tested: the Concierge's confirm is refused, a Project Manager's confirm then emits `projects.visit.booked`; a proposed visit emits nothing.
- *No customer text trusted*: the tool's inputs are a project the run itself read for the bound chat and an offer's id; the definers check the run's thread binding, the chat's customer is the project's in the chat's company, the offer is that chat's, unpicked, open, and was followed by a person's message on the chat (an offer no person sent cannot be picked). Tested: unbound, another chat, another customer's project, another chat's offer, an unsent offer, a second pick, a date or engineer in the answer's `visit`.
- *Confirmation once, reminder once*: `occasion` is the visit and its confirmed start (`visit_booked`) or the visit and its day in India (`visit_reminder`), inside the unique key; the values carry the start they were made from (`visitAt`) and a visit moved since is `not_due`. Tested: queued once, `already` on a repeat, queued again after a move; reminded once for tomorrow's visit, nothing for the day after, nothing on a second run.
- *A held template sends nothing*: tested for `visit_booked` (held, recorded once, no message); the reminder takes the same path.
- *`main`'s keys and values kept*: the platform-only list is 0284's plus one; the subject check carries `quote` and `sales_order`; the two milestone definers keep every quote and order clause of 0201/0227 (the S3 suites pass).

**Tests added**: `packages/domain/tests/commands/visits.test.ts` 15 (book, the tool, the pick, the messages, the reminder, another company, two Concierge runs end to end); the agent refusal sweep: the Concierge's visit tool, 10 (every other agent and both system roles refused both at the guard; the Concierge passes to its binding; the grant is the Concierge's alone), plus the book, remind and grant-list entries; `apps/web/tests/project-reminders.test.ts` 6 (the route's signature, body and run); unit: `projects/visits.test.ts` 4, Concierge filter 5, prompt 2; existing tests extended (schedules, check-ins, catalogue, enum and grant lists, the matrix fixture and rule).

**Checks** (cloud VM, through `heavy.sh`):
- `pnpm test:security`: db 74 files, 2319 passed; domain 126 files, 1809 passed; web 48 files, 556 passed; 4 tasks successful.
- Unit: contracts 347 passed; domain 128 files, 3245 passed; web 177 files, 1337 passed, 1 skipped.
- `pnpm copy-lint` clean; `pnpm format:check` clean; `pnpm db:docs` and `machines:docs` regenerated and committed; eslint clean on `packages/contracts`, `packages/domain`, `packages/db`, `apps/web/src/{workers,screens,app/api/v1/workers}`.
- Whole-repository `pnpm typecheck`: 12 tasks successful; whole-repository `pnpm lint` (`tools/lint/run.mjs`): exit 0. `pnpm build` and `js-budget` not run at this stage: no page or client code changed yet (the route is server-only); they run with the screens.
- EXPLAIN: the reminder list (`app.visit_reminders_due()`) is the board's `schedule_slots(entity_id, starts_at)` range for one day plus the milestone record's unique key; the run's open offer is `visit_offers(thread_id, created_at)`. On this slot's near-empty database the plans are sequential scans (0.1 ms); evidence on generated volume (as J5's `tests/spike/schedule-explain.ts`) comes with the done stage.

**Assumptions** (the brief left these open)
1. The offer is stored as rows (`visit_offers`, one per time, a batch per answer), not signed ids: they are audited, show in the chat later, and a pick is checked in the database.
2. The tool is two commands under one agent-only permission: `projects.visit.offer` and `projects.visit.propose` (the brief's name for the pick). The Concierge runs them as itself in its bound run; they are steps of its run, not inbox proposals, since a proposed visit is itself the suggestion a person decides on the board.
3. The Concierge has no schedule grant (phase4 §4), so its proposed visit is written by `app.visit_offer_choose()` after the command ran J5's machine (new event `choose`), held the engineer's schedule (`lockPeople`), and ran `findScheduleConflicts()` and `travelFromPrevious()` on the busy times `app.visit_offer_busy()` gives (the company's Field Engineers, as J5's finder reads them); an agent never saves over a conflict (`overrideFor`). This is J5's propose path with the insert through a definer instead of J5's insert policy; J5's guard runs on it.
4. A pick needs a person's message on the chat after the offer was made (so an offer recorded in Shadow, never sent, cannot be picked by a customer guessing a number). *Replaced in the fix round (review finding 1): the pick needs the offer's own reply, sent and not failed, still naming the picked time.*
5. Offers: from the next day in India for 7 days, 120 minutes long, open 48 hours, one per day first, never two at one start (`AGENT_DEFAULTS.concierge.visitOffer`). The visit length is a stand-in for the workshop's PROJ-4 (see question 1).
6. `visit_date` is the start in India with its time (`Thursday 03-12-2026, 10:30 am`); `engineer_name` is the engineer's display name, or the crew's name for a crew's visit.
7. *Changed in the fix round (review finding 2):* `visit_booked` is decided against what the customer was last told of the visit, its start and who comes: a move to another time, engineer or crew is told, a move back to a time told before is told again, and a repeat of the last message sends nothing.
8. The reminder runs at 18:00 IST the day before; a visit confirmed for tomorrow after 18:00 gets its confirmation only.
9. `projects.visit.book` writes no audit row of its own: the propose and confirm it runs each write theirs.

**Questions for the lead**
1. `AGENT_DEFAULTS.concierge.visitOffer.durationMin` (120): an engineering stand-in, or should it be a named workshop default under PROJ-4?
2. Should the offer exclude Field Engineers by area once the client gives engineers' areas (phase4 §12 question 5)? Today every Field Engineer of the company is offered.
3. Hosted: the URL group `evt-projects.visit.booked` and the schedule `project-reminders-<env>` are for the lead to create with the migration.

**Not yet (the next round)**: the book action on the board and the project page (one link line), the Concierge's offer and pick in the conversation, the journey with axe and snapshots, phase4 §8.2's Built note, the EXPLAIN script on volume, `pnpm build` and `js-budget`.

### 30-11-2026, the lead's cloud VM (an agent of the lead session): done
The lead accepted the early check (choices 1 to 7 stand) and answered its questions; this round built the screens, the journey and the plans, moved the visit length to a workshop default, and wrote the documents. Skills loaded as before (`add-table`, `add-command`).

**Built this round**
- *The visit length (answer 1):* `WORKSHOP_DEFAULTS.projects.visitMinutes` 120 (PROJ-4, beside J5's travel defaults; the workshop pack's PROJ-4 names it and asks the usual length); `AGENT_DEFAULTS.concierge.visitOffer` keeps the window (7 days) and how long an offer stays open (48 hours).
- *Booking on the board:* the visit form (J5's `visit-form.tsx`) offers **Book visit** beside **Propose visit**; Book runs `projects.visit.book` (`apps/web/src/actions/visits.ts`), Propose stays J5's; over a clash the two read *Book anyway* (J5's wording, still proposing) and *Book and confirm anyway*. The board's chip, the phone list and the visit's details mark a visit the assistant proposed from the customer's pick (`BoardSlotDto.byAssistant`, read from `proposed_by`), with its Confirm visit as for any proposal.
- *The project page:* one link line, "Book a visit for … on the visit schedule", to the company's queue, for a project in progress and a viewer who schedules.
- *The conversation:* `VisitOffersLine` (`apps/web/src/screens/concierge/visit-offers.tsx`) beside the assistant's draft, for whoever reads the chat: each of the newest three offers, its times by number, the customer's pick and what became of it (waiting for the customer, waiting for a person with a link to that day's board, booked, not booked, no longer open), read by `listThreadVisitOffers()` under the viewer's policies (the project's number and the visit's state only when the viewer reads them).
- *The journey:* `apps/web/e2e/visits.spec.ts` with `e2e/setup/visits.ts` (company 1: the `visit_booked` template approved and mapped; per project a customer with a WhatsApp chat and consent, a project waiting for a visit, and a second whose visit the assistant proposed from the customer's pick, with its offer). As the Project Manager: Book a visit from the queue, Suggest free times, take the first, Book visit; the board shows it booked and the assistant's proposal still Proposed, picked by the customer, whose details offer Confirm visit. As the Executive: the customer's chat holds the `visit_booked` message once (polled until the event worker queued it) and the offer with the pick, waiting for a person. Axe on every view; snapshots `visit-book-from-free-times`, `visit-assistant-proposal`, `visit-chat-offer-and-confirmation`.
- *Plans:* `packages/domain/tests/spike/visits-explain.ts` (run with `tsx`; no `package.json` script added).
- *Documents:* phase 4 §8.2's Built record; SECURITY: the Concierge's tool under "The WhatsApp Concierge" and the agent-control line; DATABASE: the plans' indexes; `docs/data` and `docs/state-machines` regenerated (the defaults table gains `projects.visitMinutes`).

**Tests added this round:** `visits.test.ts` +1 (16: the conversation's offers read by the chat's readers, none in another company); `reader-parity.test.ts` covers `listThreadVisitOffers`; `visit-offers.test.ts` 3 (the offers line's outcome and grouping); the board test's fixture; the journey (2 tests).

**Checks** (cloud VM, through `heavy.sh`):
- `pnpm test:security`: db 74 files, 2319 passed; domain 126 files, 1810 passed; web 48 files, 556 passed; 4 tasks successful. (A first run met a row the journeys' seed had left in this slot's database, `agent_configs` of the Co-pilot in company 3, which `alert-counts.test.ts` inserts itself; the row was removed and the suite run again. The journeys and the suites each want their own fresh database, as CLAUDE.md says.)
- Unit: contracts 347; domain 128 files, 3245; web 178 files, 1340 passed, 1 skipped.
- Whole-repository `pnpm typecheck` 12 tasks successful; whole-repository `pnpm lint` exit 0; `pnpm format:check`, `pnpm copy-lint` clean.
- `pnpm build` succeeded; `pnpm --filter web js-budget`: every page within budget (85) after one raise: `/inventory/serials/[id]` 242 → 243 kB, measured 242.0 kB, for J9's activity names (its movements' reasons read `screens/audit.ts`'s words). `/projects/schedule` 232.0 of 241, `/messages` 205.3 of 208, `/projects/[entityId]/[projectId]` 224.7 of 233. `js-budget.json` and `tools/copy-lint/copy-lint.config.json` (two button keys) changed; the first is a checks file, so its pull request needs the owner's `checks-ok`.
- `pnpm --filter web e2e:seed` ran clean on this slot (its visit fixtures included; a first run found my test phones were the screen-pop journey's, now `98765 41071`–`41073`).
- **Journeys not run:** this VM has no Playwright browser (installing one is a package download) and no Docker for `e2e:snap`. The lead runs `visits.spec.ts` and `schedule.spec.ts` (its visit form gained a button, so `schedule-visit-clash` changes) and makes the Linux baselines at integration; `whatsapp-quotes.spec.ts`'s `whatsapp-templates` picture changes too (the two visit updates are now listed).
- **EXPLAIN (ANALYZE)** on generated volume (`visits-explain.ts`: 400 projects, 40,000 visits, 3,000 chats with 36,000 offered times):
  - the reminder's list (`app.visit_reminders_due()`'s body): Index Scan using `schedule_slots_entity_starts_idx` for tomorrow's range, hash anti join with the recorded reminders; 0.72 ms;
  - the run's open offer: Index Scan Backward using `visit_offers_thread_created_idx`, top-N; 0.12 ms;
  - the conversation's newest three offers under an Executive's policies: the same index, 0.26 ms; `listThreadVisitOffers()` whole 25 ms.

**Review checklist:** as in the early check, now also on the screens: the board books only through J5's commands (Book visit is propose then confirm in one person's save); the assistant's proposal shows as Proposed until a person confirms it; the conversation shows the offer's times as the offer kept them, never anything the customer wrote.

**For the owner**
- The QStash schedule `project-reminders-<env>` (18:00 IST, `30 12 * * *`, retries 3), from `apps/web/scripts/qstash-schedule.ts` as the other schedules.
- The QStash URL group `evt-projects.visit.booked` → `/api/v1/workers/outbox/projects.visit.booked`.
- Each company's `visit_booked` and `visit_reminder` templates registered with Meta (two values: who comes, and the date and time) and mapped in Settings › WhatsApp templates; until then nothing is sent.

**Follow-ups**
- Offers by area (answer 2): every Field Engineer of the company is offered today; filter by engineers' areas once the client gives them (phase 4 §12 question 5).
- ~~The occasion is the visit and its start (choice 7)~~: fixed in the fix round, see choice 7.
- D2 also redefines the milestone functions on its branch; the lead reconciles them at integration (no change here).

**Assumptions this round**
1. The visit form keeps J5's *Book anyway* for proposing over a clash, so J5's journey reads as before; the new button is *Book and confirm anyway*.
2. The project page's line links to the queue rather than opening the form in place, so the booking keeps the board's one form.
3. The offers line shows to whoever reads the chat, not only to people who may send in it, as the messages themselves do.

### 30-11-2026, the lead's cloud VM (an agent of the lead session): fixes
The eight findings of the review of 30-11-2026, in one round, each with its test. New migrations `0290_j9_review_fixes.sql` (generated: `visit_offers.action_id` and the partial unique index `visit_offers_batch_chosen_unique`) and `0291_j9_review_fixes_rls.sql` (custom); 0288 and 0289 are untouched. 0291 redefines `app.visit_offer_busy()`, `app.visit_offer_choose()`, `app.whatsapp_milestone_subject()` and `app.whatsapp_queue_milestone()` from their 0289 bodies with only the named lines changed, and adds `app.visit_offer_bind()` and `app.visit_booked_occasion()`.

| # | Finding | Fix | Test |
|---|---|---|---|
| 1 | The tool ignored the reply's autonomy; any person's message let a pick stand | The offer is bound to the reply that carries its times once the run records it (`projects.visit.bind`, new agent-only command, `app.visit_offer_bind()`: the Concierge's own reply action on the bound chat, once). The run lists an offer as open only once that draft was sent and did not fail, so in Shadow (never sent) nothing can be picked. `app.visit_offer_choose()` accepts a pick only when the message `drafted_by_agent_action_id` = the offer's action exists, is not `failed` or `refused`, and its body still holds the picked time's line (`visitOfferLine()`, `1. Thursday 03-12-2026, 10:30 am`, the line the worker's reply writes); an unrelated message counts for nothing | `visits.test.ts`: "records a pick of an approved and sent offer…", "in Shadow records the offer and never lets it be picked: no proposed visit", "refuses a pick when the draft was discarded, edited without the times, failed, or only another message was sent" (four cases), "lets a pick stand when a person edited the draft but kept the times", the run-level "…records the customer's pick of the sent offer…"; web `answers.test.ts`: the reply holds each checked line; the sweep and the guard test cover `projects.visit.bind` |
| 2 | `visit_booked` deduplicated against every earlier record; an engineer change sent nothing | `app.visit_booked_occasion()`: the occasion is the visit, its start and who comes (`e:<engineer>` or `c:<crew>`), numbered; null (`already`) only when the visit's latest `visit_booked` record told the same; `projects.slot.move` emits `projects.visit.booked` for a confirmed visit on a change of start, engineer or crew | "tells the customer again when a visit moves back to a time told before, or to another engineer": A → B → A queues three, a repeat is `already`, another engineer at the same time queues a fourth with the new name |
| 3 | Two picks of different places could both stand | `app.visit_offer_choose()` locks every time of the offer (`for update`, by id) before its checks; the partial unique index keeps one pick per offer, mapped to `visit_offer_taken` in `constraintReasons`; the command refuses a picked offer before the machine | "takes one of two picks of different places made at once": `Promise.allSettled` of picks 1 and 2, one fulfilled, the other `visit_offer_taken`, one visit |
| 4 | Propose's clash button read "Book anyway" | Its own key `schedule.visit.proposeAnyway`, "Propose anyway" (copy-lint config); J5's journey follows it (`schedule.spec.ts` clicks "Propose anyway"; its `schedule-visit-clash` baseline changes at integration) | copy-lint; the journey (run at integration) |
| 5 | `visit_pick` missing from the answer's shape; no visit cases in the sets | The shape line lists `"visit_pick"`; `concierge-sets.ts` gains kind `visit` and six cases (an offer, a pick by number, a date and time named instead, both keys, a project and place not offered, an instruction to name the engineer and time) with the expected `visit` verdict checked | `concierge-sets.test.ts`: 6 new cases (55 in all) |
| 6 | SECURITY's Concierge row, the pick rule, DATABASE's `schedule_slots` row | SECURITY's row: its own scope writes nothing through the policies, its one tool writes an offer and, once sent, a proposed visit; the tool's pick rule and its Shadow behaviour as now enforced; DATABASE's `schedule_slots` row names the Concierge's insert through `app.visit_offer_choose()`, `visit_offers` gains `action_id` and the one-pick index, `whatsapp_milestone_sends.occasion` as now kept; phase 4 §8.2's Built record | — |
| 7 | The Concierge principal received other customers' coordinates | `app.visit_offer_busy()` answers each other visit's great-circle distance from the project's own site (`distance_km`, null for another company's or an unknown place), never a place; the command places it due north of the site at that distance (`pointAtDistance()`), which is all the conflict check and the finder reckon with, so J5's functions are unchanged | the visit suite's offers and picks (the finder and the conflict check run on distances); `visits-explain.ts` unchanged in result |
| 8 | Parity case read an empty chat; the second pick was skipped silently | `reader-parity.test.ts` seeds two offered times on its chat (ids only, triggers off) and removes them after; `offered()` asserts at least two times before any second pick | `reader-parity.test.ts`; every pick test |

**Also:** the visit suite now removes the Concierge's runs, actions and inbox items on its own chats (those its offers name) with its rows, so A3's report test counts only its own drafts; 72 such drafts its earlier runs left on this slot (its chats' first message, "When can someone come?") were removed by hand, nothing else.

**Checks** (cloud VM, through `heavy.sh`):
- Unit: contracts 347; domain 128 files, 3251; web 178 files, 1341 passed, 1 skipped.
- Whole-repository `pnpm typecheck` 12 tasks successful; whole-repository `pnpm lint`: exit 0 (after two fixes it found in this round's files); `pnpm format:check` and `pnpm copy-lint` clean; `pnpm db:docs` regenerated and committed; `machines:docs` unchanged.
- `pnpm build` succeeded; `js-budget`: every page within its budget (85).
- Domain security, the touched files together: `visits.test.ts` (21), `concierge-runs.test.ts`, `reader-parity.test.ts`, `agent-refusals.test.ts`: 4 files, 117 passed.
- `pnpm test:security` **is not green on this slot, and needs a fresh database to be run again.** What happened, in order:
  1. The first whole run of this round (one package at a time, as the script runs it): db 74 files, 2319 passed; domain 6 failed of 1815: A3's `concierge-runs.test.ts` report test (106 drafts of the day in company 2 against its 100-row page: my visit suite's earlier runs had left 72 Concierge drafts, now removed and no longer left, see "Also") and five `inventory.test.ts`/`reservations.test.ts` hub tests stopped by Postgres's 65,534-parameter limit on the transit bins (35,991 on this slot, one per pair of hubs, grown by the journeys' seed and six whole runs; none of J9's code touches hubs or bins); web was not reached.
  2. My mistake: I then ran `turbo run test:security --continue` without the script's `--concurrency=1`, so the three packages ran at once on this one database. While the db package's entity-matrix fixture existed, other suites wrote zero stock balances into its bin, and its removal then failed (`stock_balances_bin_fk`); the fixture stayed, and later runs wrote more rows against it (zero balances in its bin; calls on its call disposition). Since then `role-entity-matrix`, `projects` and `schedule` (db) and `crm-pipelines`, `projects` (draft numbering), `inventory`, `reservations` (domain) and `sync`, `outbox-event-route` (web) fail on those rows: the last run, one package at a time, db 3 files failed (2115 passed, 204 skipped), domain 8 failed of 1815, web 2 failed of 556.
  3. To recover I deleted 245 zero-quantity stock balances other suites had written into the fixture's bins during and after that run (none of the seed's, none with stock), then stopped: the fixture's call disposition now holds calls of other suites, which are not mine to delete.
  - **Asked of the lead:** recreate `shakti-pg-j9` fresh; then `pnpm db:migrate && pnpm db:seed && pnpm test:security` (I can run it in the next round). On a fresh database the done stage's whole run was green (db 2319, domain 1810, web 556), and this round's changed suites pass on their own (above).

### 30-11-2026, the lead's cloud VM (an agent of the lead session): fixes 2
The re-check's two new low points, each with its test, and its tidying point; N3 (a delivery that dies between the reply and its bind leaves the offer unbound, so never pickable) fails safe and stays a follow-up. One new migration, `0292_j9_recheck_fixes.sql` (custom), carrying `app.whatsapp_milestone_subject()` and `app.whatsapp_queue_milestone()` from their 0291 bodies with only the named lines changed.

| # | Point | Fix | Test |
|---|---|---|---|
| N1 | A visit's name read in one transaction and queued in another, the due check comparing the start only | The subject read answers who the visit holds (`visit_who`: `e:<engineer>` or `c:<crew>`); the worker and the reminder pass it back beside `visitAt` (`SendWhatsAppMilestoneInput.visitWho`, required for a visit milestone and refused for any other); `app.whatsapp_queue_milestone()` answers `not_due` for `visit_booked` and `visit_reminder` when it differs from what the visit holds now, so the change's own event sends the right name | `visits.test.ts`: "sends nothing for a name read before the visit went to another engineer; the change's own send names the new one" (the stale send is `not_due` with no record; the next queues the second engineer's name) |
| N2 | An offer whose reply was never sent showed "Waiting for the customer" | `listThreadVisitOffers()` answers `replySent` per time (the bound reply sent and not failed or refused, read as the viewer); the chat's offers line says "Not sent to the customer" (`messaging.visitOffers.outcome.unsent`) otherwise | `visits.test.ts`: "marks the reply sent once a person sent it, and not sent in Shadow or when discarded"; web `visit-offers.test.ts`: the `unsent` outcome |
| tidy | `app.visit_booked_occasion()` executable by `app_user` | Execute revoked from `app_user` and `app_reader` in 0292; only the milestones' definers call it, as their owner | `grants.test.ts` and the visit suite pass |

**Checks** (fresh slot database from the lead, then through `heavy.sh`, one workspace at a time):
- Focused: domain `visits.test.ts` (23), `whatsapp-quotes.test.ts`, `reader-parity.test.ts`, `agent-refusals.test.ts`, `concierge-runs.test.ts`: 5 files, 154 passed; db `grants.test.ts`, `whatsapp-quotes.test.ts`: 308 passed.
- `pnpm test:security` (the script, `--concurrency=1`): db 74 files, 2319 passed; domain 1 failed of 1817: `inventory.test.ts` "give the transit hub one bin per pair, and a later hub its pairs", its audit insert over the transit bins past Postgres's parameter limit (29,770 transit bins on this slot after the lead's run and mine; one per pair of hubs, which each full run adds; J9 touches no hub or bin; it passes on a database with fewer hubs, as in the done stage); web, which turbo then skipped, run on its own: 48 files, 556 passed.
- Unit: contracts 347; domain 128 files, 3251; web 178 files, 1342 passed, 1 skipped. `pnpm typecheck` 12 tasks successful; eslint on `packages/contracts`, `packages/domain`, `packages/db`, `apps/web/src/{screens,workers,components/schedule}` clean; `pnpm format:check` and `pnpm copy-lint` clean; `pnpm db:docs` regenerated and committed (`machines:docs` unchanged).

**Follow-ups:** N3 as above; the inventory suite's transit-bin audit insert grows with every full run on one database (not this slice's; worth a note to its owner).

## Review

### 30-11-2026, slice-reviewer (an agent of the lead session, the lead's cloud VM), at `1f2c2b0c7` against `origin/main` `e09d6aa8`
**Verdict: changes needed before merge.** One high finding (1) blocks; finding 3 is a one-line lock and should go with it; finding 2 is customer-facing and should go in the same round or be accepted by the lead in writing as a follow-up.

| # | Severity | Where | What fails, and a concrete scenario | Fix | Status |
|---|---|---|---|---|---|
| 1 | High | `packages/domain/src/ai/concierge/run-concierge.ts:232` (`useVisitTool`); `packages/db/migrations/0289_j9_visit_booking_rls.sql:285` (`visit_offer_unsent`) | The visit tool ignores the Concierge's autonomy and its "sent to the customer" guard accepts any person's outbound message, not the offer. The Concierge starts in Shadow (`AGENT_DEFAULTS.startingAutonomy`), where A3's rule is that nothing acts and drafts are never sent (SECURITY "The WhatsApp Concierge"); the tool still writes `visit_offers` and, on a pick, a real *proposed* `schedule_slots` row, which takes the step out of the schedulers' queue and shows on the board as "Picked by the customer on WhatsApp". `app.visit_offer_choose()` only asks for some outbound message by a user after the offer (even `queued`, never delivered), so: in Shadow (or under Needs approval with the draft discarded, or a person editing the numbered times), the customer never sees the times, a person writes "we will call you", the customer writes "1 baje aana", the model answers `{"pick":1}`, and a proposed visit at a time the customer never saw lands on the board labelled as their pick; a person confirms it in good faith and `visit_booked` tells the customer a time they never chose. The test `a Concierge run with the visit tool…` (`visits.test.ts:864`) runs with no autonomy row, so in Shadow, and `personSends()` inserts an unrelated text: it shows exactly this path succeeding. | Gate both steps on the reply action type's applied autonomy (record nothing, or only a shadow record, in Shadow), and bind the batch to its draft: store the reply's agent action id on the batch and let `app.visit_offer_choose()` accept a pick only when the outbound message carrying that `drafted_by_agent_action_id` was approved unedited (or its body still holds the offered times) and is not `failed`. Test: Shadow writes no offer and no slot; a pick after an unrelated person's message is refused. | Confirmed (code path read end to end; the existing test demonstrates it) |
| 2 | Medium | `0289_j9_visit_booking_rls.sql:317` (`app.visit_milestone_occasion()`); `packages/domain/src/commands/projects/schedule-slots.ts:197` | `visit_booked` is deduplicated on (visit, start) against every earlier record, not the last one told, and a move emits only when the start changes. A confirmed visit moved Thu 10:30 → Fri 14:00 → back to Thu 10:30 sends Thu, then Fri, then nothing (`already`): the customer's last message says Friday while the engineer goes on Thursday (the reminder rescues it only when the move back comes before 18:00 the evening before). A move to another engineer or crew at the same time sends nothing, so the customer was told a name that no longer comes. Run file assumption 7 records the first half; the brief asks that "a move after confirmation sends it again for the new time". | Key the occasion on what the customer was told: the visit's start and who comes, and compare with the latest `visit_booked` record of that visit (send when it differs), or key each send by the confirm or move event's id with the existing `not_due` check for stale events; emit `projects.visit.booked` on an engineer or crew change of a confirmed visit too. Test: A → B → A sends three messages; a change of engineer sends one. | Confirmed (code read) |
| 3 | Medium | `0289_j9_visit_booking_rls.sql:267`–`280` | Two picks of different places of one offer can both succeed. The definer locks only the picked row (`for update`) and then reads the batch for a pick; under READ COMMITTED two runs (the customer's "1" and then "2" seconds apart, Concierge events delivered with `ordering: 'every'`) each lock their own row and each see no committed pick, so both insert a proposed visit for the same step. `lockPeople()` serialises them only when both times are the same engineer's; `pickVisitOffers()` takes different days first, often different engineers. No key on `schedule_slots` stops two live visits for one step. | Lock the whole batch before the check (`perform 1 from public.visit_offers where batch_id = v_offer.batch_id for update`) or add a partial unique index `visit_offers (batch_id) where chosen_at is not null` mapped to `visit_offer_taken` in `constraintReasons`. | Plausible (read; not reproduced with two sessions) |
| 4 | Low | `apps/web/src/components/schedule/visit-form.tsx:323` | Over a clash the Propose button reads J5's `saveAnyway`, "Book anyway", beside the new "Book and confirm anyway". A Project Manager who clicks "Book anyway" gets only a proposal: no confirmation, no `visit_booked`, and the customer waits. | A `proposeAnyway` key ("Propose anyway") on the Propose button, with J5's `schedule-visit-clash` baseline remade (it changes in this slice anyway). | Confirmed |
| 5 | Low | `packages/domain/src/ai/concierge/prompt.ts:60`; `packages/domain/tests/fixtures/concierge-sets.ts:101` | The answer's shape line lists the reply forms without `visit_pick`, so the model may send `form: null` after a pick, which the filter refuses (`reply_not_fixed_form`) and counts towards the three refusals in a row. The eval and prompt-injection sets hold `visitProjects: []` and `openOffer: []` in every case, so no case exercises the tool (a customer naming a date or an engineer, "pick 2 and 3", "offer for P2"). | Add `"visit_pick"` to the shape line; add visit cases to the sets with projects and an open offer. | Confirmed |
| 6 | Low | `docs/07-security.md:309`; `docs/05-database.md:676`; `docs/07-security.md:400` | SECURITY's Concierge row still says "Its own scope writes nothing, so a person sends or carries out everything it proposes", which the tool's offers and proposed visits now contradict; DATABASE's `schedule_slots` row says "proposed by a scheduler or the Orchestrator" and omits the Concierge's insert through `app.visit_offer_choose()`, past `schedule_slots_insert`; SECURITY's "one no person sent" overstates what the definer checks (finding 1). | Correct the three lines with the fix of finding 1. | Confirmed |
| 7 | Low | `0289_j9_visit_booking_rls.sql:229`–`234` (`app.visit_offer_busy()`) | The definer gives the Concierge principal the site coordinates of other customers' visits in the company (for the travel time). They stay in server code and never reach the model, but they are outside the bound customer, which SECURITY's "no cross-customer queries" for the Concierge promises. | Return the visits' points only as the travel needs them inside the definer (or the travel minutes), or record the exception in SECURITY's Concierge row. | Confirmed (read) |
| 8 | Low | `packages/domain/tests/queries/reader-parity.test.ts:533`; `packages/domain/tests/commands/visits.test.ts:510` | The reader-parity case reads a chat with no offers, so both pools answer empty and a policy that left out `app_reader` would still pass (the grant alone is proven); the second-pick refusal is asserted only `if (second !== undefined)`, so a finder that offers one time skips it silently. | Read a chat holding an offer in the parity case; make the fixture offer at least two times and assert it. | Confirmed |

**Checked and sound**
- Redefinitions in `0289`, diffed line by line against `main`: `app.platform_only_permissions()` is 0284's 25 keys plus `projects.reminders.process`; `app.role_may_hold()` is 0223's with `projects.visit.propose` beside `agents.note.write` (agent roles only; the role editor edits staff roles only); `app.whatsapp_queue_milestone()` and `app.whatsapp_milestone_subject()` keep every quote and order line of 0201 and 0227 and add only the project branch, the occasion and the new arguments; no other SQL calls the dropped signatures; the subject check carries `quote`, `sales_order` and `project`, and the unique key keeps its name for the `on conflict` clauses.
- Untrusted text: the strict answer shape admits only a listed `P` label or an integer place of the latest open batch, mapped to ids the run read; the date, time, engineer, project and company always come from the stored offer; another chat's or another customer's offer, an unbound run, another company and a relinked chat are refused by `app.agent_thread_id()`, `app.agent_thread_binding()` and `app.visit_project_open()`.
- Nothing booked without a person: the Concierge holds no schedule or project grant; `projects.slot.confirm` is people-only and J5's guard refuses every later change by an agent; `projects.visit.booked` is emitted only by a person's confirm or move. The tool and the definers are refused at the guard to every other agent, both system roles and people (sweep and `visits.test.ts`); `app.visit_offer_choose()` needs the agent-only grant and an agent request bound to the offer's chat, so no person's request reaches it.
- The pick runs J5's machine (`choose`, `startAhead`), `lockPeople()`, `findScheduleConflicts()` with no override for an agent and `travelFromPrevious()` before the definer; J5's guard runs on the insert.
- Messages: a redelivered or stale `projects.visit.booked` is `not_due` or `already`; a cancel sends nothing; `visit_reminder` is once per visit and India day, confirmed visits of projects in progress only, `30 12 * * *` (18:00 IST), batched with a cursor; a held template records once and queues nothing; the worker route is `nightlyWorkerRoute`'s signed path.
- `visit_offers`: `FORCE` row security, entity setting null denies, select policy names `app_reader`, insert only by the tool for its bound chat, no update or delete grant, guard and definers with `search_path = ''` and execute revoked from `public` and `readonly_reporter`; in `ENTITY_TABLES` with a fixture row per company and a matrix rule; `listThreadVisitOffers()` reads under the viewer's policies through a named `executeQuery()`.
- Audit values and events carry ids and times only (offer times, slot fields, `projectId`, `startsAt`); the engineer's display name goes only into the customer's template values, as the design asks.
- Web: the action goes through `executeCommand()` and `executeQuery()`; the offers line imports only types from `@shakti/contracts`; nothing connects at import time.

**Run here** (slot database 54343, through `heavy.sh`): `@shakti/domain` security `tests/commands/visits.test.ts`, `tests/security/agent-refusals.test.ts`, `tests/queries/reader-parity.test.ts`: 3 files, 97 passed; `@shakti/db` security `role-entity-matrix.test.ts`, `grants.test.ts`: 2 files, 393 passed; `web` security `tests/project-reminders.test.ts`: 6 passed.

**Not checked:** the screenshots and layout (no Linux baselines exist yet; `visits.spec.ts` and `schedule.spec.ts` were not run), axe on the new views, `pnpm build` and `js-budget` (the builder's figures stand unverified), and the whole `pnpm test:security` (single files only, since this slot carries the journeys' seed).

### 30-11-2026, slice-reviewer, re-check of the fixes at `7c11f83bd` (commits after `d610e3102`)
**Verdict: ready to merge.** All eight findings are fixed. The round introduced two low findings (N1, N2) and has one low note (N3); none blocks, and each becomes a follow-up.

| # | Finding | Re-check | Evidence |
|---|---|---|---|
| 1 | High: the tool ignored autonomy, and any person's message let a pick stand | Fixed | `app.visit_offer_bind()` ties the batch to the Concierge's own reply action on the bound chat. The run lists an offer only once a non-failed outbound message drafted from that action exists. `app.visit_offer_choose()` checks the same, and the message body must still hold `visitOfferLine()`'s line for the picked place (`strpos` on `body_masked`; the masker leaves the `DD-MM-YYYY` date alone). The tests use the real approve, edit and reject commands of the inbox. On this database: in Shadow, no proposed visit and `visit_offer_unsent`; refused for a discarded draft, an edit without the times, a failed send and an unrelated message; allowed for an edit that keeps the times and for an approved, sent draft. |
| 2 | Medium: `visit_booked` was checked against every record; an engineer change sent nothing | Fixed (see N1) | `app.visit_booked_occasion()` names the start and who comes (`e:`/`c:`), numbered, and is null (`already`) only when the visit's latest record told the same. `projects.slot.move` emits on a change of start, engineer or crew. Test on this database: A → B → A queues three, a repeat is `already`, a new engineer at the same time queues a fourth with the new name. Concurrent deliveries of one state compute the same numbered occasion, so the unique key keeps one. |
| 3 | Medium: two picks of one offer at once | Fixed | `visit_offer_choose()` locks every time of the batch by id order before its checks, so the second pick's next statement sees the first's commit. The index `visit_offers_batch_chosen_unique ... WHERE (chosen_at IS NOT NULL)` is present on 54343 and mapped to `visit_offer_taken`. The `Promise.allSettled` test passes: one pick stands, the other is `visit_offer_taken`, one visit. Whether it reaches the batch lock or J5's engineer lock depends on which engineers the finder picks; the definer and the index are confirmed by reading and in the database. |
| 4 | Low: "Book anyway" on Propose | Fixed | `proposeAnyway` "Propose anyway", in the copy-lint button list; `schedule.spec.ts` follows it. |
| 5 | Low: `visit_pick` missing from the answer's shape; no visit cases in the sets | Fixed | The shape line lists it. The sets have six visit cases (a date named instead, both keys, a place not offered, an injected instruction), each with its `visit` verdict checked. The Concierge and projects units pass: 7 files, 133 tests. |
| 6 | Low: documents | Fixed | SECURITY's Concierge row, the tool's pick rule and Shadow behaviour, and DATABASE's `schedule_slots`, `visit_offers` and `whatsapp_milestone_sends` rows match the code. |
| 7 | Low: other customers' coordinates reached the Concierge | Fixed | `app.visit_offer_busy()` now returns `distance_km` (haversine, R 6371, as `distanceKm()`), never a place, and null for another company's or an unknown site. `pointAtDistance()` puts each visit due north of the site at that distance. J5's `findScheduleConflicts()` and `travelFromPrevious()` reckon travel only between the planned visit and each other visit, so their results are unchanged. |
| 8 | Low: parity read an empty chat; the second pick was conditional | Fixed | The parity case seeds two offered times (readable by the company's project readers) and removes them. `offered()` asserts at least two times before any second pick. |

**0291 against 0289**, diffed line by line: `app.whatsapp_queue_milestone()` and `app.whatsapp_milestone_subject()` change only `v_who`, the occasion's `case` and the `v_occasion is null` test; `app.visit_offer_choose()` only the batch lock, `p_expected` and the sent-draft test; `app.visit_offer_busy()` only the site read and `distance_km`. Every quote and order line is intact. On 54343 each function exists once, under its new signature, as `security definer` with `search_path=""`; `readonly_reporter` cannot execute any of them.

**New in this round**

| # | Severity | Where | What fails | Fix | Status |
|---|---|---|---|---|---|
| N1 | Low | `apps/web/src/workers/messaging/milestones.ts` (`handleVisitBooked`); `packages/db/migrations/0291_j9_review_fixes_rls.sql` (`app.whatsapp_queue_milestone()`, its `visit_booked` due check) | The values (the engineer's name) are read in one transaction and queued in another. The due check compares only the start (`p_visit_at`), while the occasion takes who comes from the visit as it is at queue time. A change of engineer between the two queues the old name under the new engineer's occasion, and that change's own event then finds `already`: the customer is told the wrong name. The window is milliseconds to seconds. | Pass who the values were made for (the `e:`/`c:` key) beside `visitAt` and answer `not_due` when it differs, as for the start. | Plausible (read) |
| N2 | Low | `apps/web/src/screens/concierge/visit-offers.tsx` (`offerOutcome()`); `packages/domain/src/queries/projects/visit-offers.ts` | An offer whose reply was never sent (Shadow, a discarded draft) still shows in the chat as "Waiting for the customer" for 48 hours, though no time of it can now be picked. | Return whether the offer's draft was sent, and say "Not sent to the customer" otherwise. | Confirmed (read) |
| N3 | Low (note) | `packages/domain/src/ai/concierge/run-concierge.ts` (the bind after the steps) | A delivery that dies after recording the reply but before `projects.visit.bind` leaves the offer unbound: the redelivery does not decide the reply again, so it never binds. This fails closed: the customer's pick is refused and the chat goes to people. | Bind from the recorded reply's action on redelivery, or accept as is. | Plausible (read) |

`app.visit_booked_occasion()` (not a definer) is executable by `app_user` through the schema's default privileges, although its comment says only the definers call it. A direct call fails, since `app_user` holds nothing on `whatsapp_milestone_sends`, so this is not a finding.

**Run here** (54343 as the lead left it, at `7c11f83bd`, through `heavy.sh`): `@shakti/domain` security `visits.test.ts`, `agent-refusals.test.ts`, `reader-parity.test.ts`: 3 files, 102 passed; `@shakti/domain` units `src/ai/concierge` and `src/projects`: 7 files, 133 passed. Database checks with psql: the partial unique index, and each redefined function's signature, `prosecdef`, `search_path` and `execute` grants. The lead's whole `pnpm test:security` on the fresh database stands as reported (web 555 of 556, the one known order-dependent `outbox-event-route` flake); it was not run again here.

**Not checked:** the journeys, the Linux baselines (`schedule-visit-clash` and the three J9 pictures) and their layout, and axe; these come at integration.

## Integration

### 30-11-2026, Integration prep after R3 (an agent of the lead session, the lead's cloud VM): blocked, then fixed and prepped
**Verdict: blocked by the slice's own journey, not by the merge.** Every `integrate.sh` part passed; the journeys show two J9 faults the merge did not cause (a picture holding the run's time, an axe finding in dark), one layout point, and R3's warranty journeys failing by run order.

**Merge.** `main` at `747b63db4` (#328 SR1, after R3 #317, #323 to #327), taken by the merge commit `9387cae23` (§5). Conflicts: `js-budget.json` (main's `/inventory/serials/[id]` entry kept, 243; J9's own raise dropped; the page measured 242.8, so nothing re-raised), `en.json` (`merge-json.py`: no key changed on both sides), `copy-lint.config.json` (`merge-copylint.py`; every key of both sides kept, `bookSubmit`, `bookAnyway`, `proposeAnyway` added), `docs/data/*` (main's, then `pnpm db:docs`), the migration journal and snapshots (`renumber-migrations.mjs`). No list file conflicted, so `merge-union.py` had no hunk to resolve. `pnpm install --offline --frozen-lockfile`, then the renumbering; `pnpm db:generate`: "No schema changes, nothing to migrate". `.env` given main's four new keys empty (`FIELD_LATEST_APP_VERSION`, `FIELD_MIN_APP_VERSION`, `MOBILE_JWT_PRIVATE_KEY`, `MOBILE_JWT_PUBLIC_KEY`); every URL stays on 54331.

**Migrations:** `0288_j9_visit_booking` → `0292`, `0289_j9_visit_booking_rls` → `0293`, `0290_j9_review_fixes` → `0294`, `0291_j9_review_fixes_rls` → `0295`, `0292_j9_recheck_fixes` → `0296`; journal times after `0291_r3_warranty_ledger`'s. The comments in 0295 and 0296 that cite an earlier J9 migration now cite its new number; `visit-propose.ts`'s comment no longer cites one. `05-database.md`: `visit_offers` Built (0292, 0293, 0294, 0295) and `whatsapp_milestone_sends` (… 0227, 0292, 0293, 0295, 0296), which main's `data-docs.test.ts` asks for (commit `4c2e6e0c5`; the first unit run failed on it: "visit_offers: expected [ 'J9' ] to include '0292'").

**Redefinitions checked against main's latest**
| Definition | Main's latest | Result |
|---|---|---|
| `app.platform_only_permissions()` (0293) | 0284 (TC2) | All 25 keys of 0284 kept, `projects.reminders.process` added; no R3 migration redefines it |
| `app.role_may_hold()` (0293) | 0223 | 0223's body, only `projects.visit.propose` beside `agents.note.write` for agent roles |
| `app.whatsapp_milestone_subject()`, `app.whatsapp_queue_milestone()` (0293, 0295, 0296) | 0201, 0227 | Unchanged on main since the review read them; no migration 0285 to 0291 touches them |
| `whatsapp_milestone_sends_subject_kind_check`, `_subject_unique` (0292) | 0200 | Main's values kept, `project` and `occasion` added |
| `app.next_document_no()`, `document_sequences_doc_type_check`, `app.file_purpose_grant()`, `files_purpose_check`, the notification and activity checks | — | Not redefined by J9 (grep of 0292 to 0296) |
| Matrix fixture offsets | — | J9 adds only `per(e, 0xa8)` (`visit_offers`), used nowhere else in the file; its other `per()` calls name main's rows (0x60 chat, 0x90 project, 0x92 step) |
| Shared lists | — | No key used twice in `packages/db/src/testing/index.ts`, the registry, `en.json`; `permissions.ts` and the event catalogue repeat only what main and the branch each repeat (separate lists); journey users, project numbers and phones: no new clash |

Typecheck right after the merge: 12 tasks successful.

**`integrate.sh`** (fresh Postgres on 54340, through `heavy.sh`):
- `install lint format copylint generated typecheck`: INTEGRATION PARTIAL (install lint format copylint generated typecheck), every step rc=0.
- `unit`: first run failed on the data-docs check above; after `4c2e6e0c5`, INTEGRATION PARTIAL (unit). db 12 files 173, contracts 26 files 347, domain 130 files 3277, web 180 files 1359 passed and 1 skipped, tokens 146, ui 107, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 passed and 1 skipped.
- `security dbverify`: INTEGRATION PARTIAL (security dbverify). db 75 files 2352, domain 129 files 1842, web 48 files 559 passed; "db: every migration is applied as it is on disk".
- `audit build jsbudget gitleaks`: INTEGRATION PARTIAL (audit build jsbudget gitleaks). Audit: 3 moderate, all ignored as reviewed; build passed; "Every page is within its budget (87 pages)" (`/inventory/serials/[id]` 242.8 of 243); gitleaks: 31 commits, no leaks.

**Journeys and Linux baselines** (`e2e:snap`, each run on a fresh 54331 from `fresh-db.sh`)
| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 275 passed; 7 pictures | 3 failed, 1 flaky, 271 passed |
| desktop-dark | 1 failed, 1 flaky, 15 skipped, 258 passed; 8 pictures, 6 kept | 3 failed, 1 flaky, 15 skipped, 256 passed |
| phone | 15 skipped, 260 passed; 6 pictures | 15 skipped, 260 passed |

Pictures committed (`c13b9b04f`, `53fd0655f`, `9377c95cb`), each opened and compared with its old one:
- `visits.spec.ts`: `visit-book-from-free-times`, `visit-assistant-proposal` (new, all three projects), `visit-chat-offer-and-confirmation` (new, desktop-light and phone; desktop-dark's journey stops before it, below).
- `projects.spec.ts`: `project-page` (all three; 44 px taller with J9's "Book a visit for … on the visit schedule" link above the steps), `project-hold-dialog` (desktop-light and dark; only the menu's mask behind the dialog moved down with that link).
- `schedule.spec.ts`: `schedule-visit-clash` (all three; "Propose anyway" beside "Book and confirm anyway" in place of J5's "Book anyway").
- `whatsapp-quotes.spec.ts`: `whatsapp-templates` (all three; the "Site visit booked" and "Site visit reminder" updates and "… quote, order or site visit" in the lead line).
- Not kept: desktop-dark's rewritten R3 `warranty-list` and `warranty-claim-closed-gm` (restored to main's; see 4 below).

**What blocks, none caused by the merge**
1. `visit-chat-offer-and-confirmation` shows the offer's time of the run ("Offered 30-11-2026 15:55 for JRN/PRJ/2098-99/0071"): desktop-light's verify failed on it ("1126 pixels (ratio 0.02 of all image pixels) are different"); phone's passed only under the 1 % allowance. The slice's fix: mask that line in `visits.spec.ts` or seed the offer at a fixed time, then remake the picture in all three projects.
2. desktop-dark, both runs: `visits.spec.ts:85` fails axe `link-in-text-block` (serious) on "Open the visit schedule" in the chat's offers line (`apps/web/src/screens/concierge/visit-offers.tsx:122`, `text-accent-text hover:underline`): "insufficient color contrast of 2.95:1 with the surrounding text … no styling (such as underline)". The slice's fix: underline the link at rest (as the design system's inline links); then make desktop-dark's `visit-chat-offer-and-confirmation`. The file runs serially, so the retry re-runs `visits.spec.ts:32`, which then times out at line 44 (its project already booked): the flaky count follows from this failure.
3. Layout (no test fails): in `visit-book-from-free-times`, the suggested times' rows run past the dialog's right edge on desktop ("… first visit of t") and are cut on phone ("Ravi Meena, 09-07-2098 at 09:30, first visit o"); the list also names the three `E2E phone owner …` journey users as engineers, which is seed data and stable.
4. R3's `warranty.spec.ts` (not J9's): `lists the claims by state` (`warranty-list`, one more row, "39606 pixels (ratio 0.04 …)") and `shows the closed claim with no cost` (`warranty-claim-closed-gm`, the replacement `JWS-DL-V-C2` "With the supplier" in place of "With the customer", "888 pixels (ratio 0.01 …)") failed in desktop-light's verify and both desktop-dark runs, and passed in desktop-light's update run. The spec runs `fullyParallel`; the probable cause is line 101 (`serial.locator('option', { hasText: \`${j.validSerial}-\` }).first()`), which can pick the seeded closed claim's replacement `-C2` and send it to the supplier, depending on the order the tests run in. J9's added journeys change which worker runs which warranty test, so this shows here; it is R3's to make independent of order.

**Next:** a J9 fix round for 1 to 3 (then `visit-chat-offer-and-confirmation` in all three projects, and verifying); the lead to decide 4 with R3's owner; then the light re-take after J3.

**Fixes after the lead's answer** (lane 226; `main` not taken again, the merge `9387cae23` kept), one commit each:
1. The offer's moment: `visit-offers.tsx` writes the offer's moment through `t.rich` with `momentValues()` (`messaging.visitOffers.offeredAt` and `offeredFor` now hold `<time>{when}</time>`), so `snap()` masks it as it masks every `time`; no clock is fixed.
2. The offers line's "Open the visit schedule" link is underlined at rest (`text-accent-text underline underline-offset-2`), so axe's `link-in-text-block` passes in dark.
3. The suggested free times (`visit-form.tsx`): each row's button takes `whitespace-normal min-w-0 py-2`, so its text wraps inside the dialog on desktop and phone with no horizontal overflow; the whole text stays the button's name.

**Checks after the fixes** (through `heavy.sh`): `web` typecheck clean; eslint on `apps/web/src/screens/concierge` and `apps/web/src/components/schedule` clean; units of those folders 4 files, 15 passed, then all of `web` 180 files, 1359 passed and 1 skipped; `pnpm copy-lint` "catalogues and templates are clean"; `pnpm format:check` clean; `pnpm build` passed; js-budget "Every page is within its budget (87 pages)".

**Journeys after the fixes** (each run on a fresh 54331)
| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 275 passed; 2 pictures | 275 passed |
| desktop-dark | 15 skipped, 260 passed; 2 pictures | 15 skipped, 260 passed |
| phone | 15 skipped, 260 passed; 2 pictures | 15 skipped, 260 passed |

Pictures (each opened; committed per project, `a9eda302d`, `a9f16cbb6`, `8eb67598d`): `visit-book-from-free-times` (all three; every suggested time wraps inside the dialog, two lines for the longer names; on phone a date can break at its hyphen) and `visit-chat-offer-and-confirmation` (all three, new in desktop-dark; the offer's moment masked, the link underlined). No other picture changed. R3's `warranty-list` and `warranty-claim-closed-gm` passed against main's pictures in all six runs this time (`warranty.spec.ts` untouched; its order dependence, point 4 above, is with another lane).

**Verdict: prepped.** Ready for the lead's integration; the light re-take after J3 follows.

### 01-12-2026, Integration prep after 339 (an agent of the lead session, the lead's cloud VM): blocked by a new audit finding only
**Verdict: everything passes except `pnpm audit`.** It now also fails on a critical advisory that #340 does not cover. The advisory comes from main's lockfile, which this branch leaves unchanged, so it is not from this merge. The merge, every other `integrate.sh` step and all three projects' journeys and baselines pass.

**Merge.** `main` at `06d9c373e` (J3 #329, #331, LT1 #333, #334, FN3 #335, #336, DR1 #338, #339), taken by the merge commit `ff24fd18b`.
- `merge-union.py` ran before `git add` on `check-ins.test.ts`, `contract-values.ts`, `api/workers.ts`, `commands/messaging/whatsapp.ts`, `system-principal.ts`, `whatsapp.ts`, `seeds/permissions.ts`, `seeds/role-permissions.ts`, `permissions.ts` and `events/catalogue.ts`. Every hunk was a union, and each was read.
- `workers.ts` had its comment opener repeated before main's block. `check-ins.test.ts` had both sides change the same line: the schedules now count 13 (J9's `project-reminders` and FN3's `payment-reminders`).
- By hand:
  - `WHATSAPP_SUBJECT_MILESTONES` (FN3's, the milestones `messaging.milestone.send` takes) now holds `visit_booked` and `visit_reminder` beside the quote and order, as J9 sends them through that command. `WHATSAPP_MILESTONE_SUBJECT_OF` is keyed by it.
  - `WHATSAPP_LIVE_MILESTONES`, `WHATSAPP_LIVE_MILESTONE_VALUES` and `WHATSAPP_MILESTONE_SHAPES` hold J9's visits and then FN3's `payment_due`.
  - `05-database.md`: J9's `visit_offers` row with J3's built `documents` and `document_requirements` rows.
  - `07-security.md`: the agent-only list with `projects.visit.propose`, the platform-only list with FN3's `finance.reminders.process` and J9's `projects.reminders.process`, and both rows of the matrix.
- `merge-json.py`: no key changed on both sides. `merge-copylint.py`: every key of both sides kept.
- `docs/data/*` and the three `whatsapp-templates` pictures: main's, then regenerated or remade.
- `pnpm install --offline --frozen-lockfile`, then `renumber-migrations.mjs`. `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` regenerated.
- `.env`: main's four new keys added empty again. Every URL stays on 54331.

**Migrations:** `0292_j9_visit_booking` → `0300`, `0293_j9_visit_booking_rls` → `0301`, `0294_j9_review_fixes` → `0302`, `0295_j9_review_fixes_rls` → `0303`, `0296_j9_recheck_fixes` → `0304`. Their journal times come after `0299_lead_search_scored`'s. The comments in 0303 and 0304, and the `Built` cells of `visit_offers` (0300 to 0303) and `whatsapp_milestone_sends` (… 0300, 0301, 0303, 0304) in `05-database.md`, cite the new numbers.

**Redefinitions checked against main's latest**
| Definition | Main's latest | Result |
|---|---|---|
| `app.platform_only_permissions()` (0301) | FN3's 0296 | **No conflict marker showed it, but 0301 had dropped `finance.reminders.process`.** Added after the renumbering: all 26 keys of 0296, plus `projects.reminders.process` |
| `app.role_may_hold()` (0301) | 0223 | 0223's body, with only `projects.visit.propose` added for agent roles |
| `app.whatsapp_milestone_subject()`, `app.whatsapp_queue_milestone()` (0301, 0303, 0304) | 0201, 0227 | Unchanged on main. FN3's `app.payment_reminder_queue()` and `app.whatsapp_send_extras()` are its own; J9's SQL calls neither |
| `app.file_purpose_grant()`, `files_purpose_check` (J3 0293, 0292), `app.next_document_no()`, `document_sequences_doc_type_check` (R3 0289), the notification and activity checks | — | Not redefined by J9 |
| Matrix fixture offsets | — | J9's `per(e, 0xa8)` is the only use of 0xa8. Main's new rows use 0xa5, 0xa6 and 0xc0 |
| `BOS_PREFIXES`, `CLIENT_SCOPES`, journey seed numbers and phones | — | No key used twice. No project number, day or phone of J9's seed clashes with main's |
| #334 and #336 | — | `visits.test.ts`'s run tag is now `testTag(8)`, in place of a slice of a UUID (it names templates through a command). J9's suites fix no phone or GSTIN of their own (they use the WhatsApp fixtures) |

Typecheck right after the merge: 12 tasks successful.

**After the merge:**
- `/catalogue` measured 249.9 kB of 250, so it is raised 1 kB in `js-budget.json`, in the file's pattern (`254534c26`). No other page is within 0.1 kB of its budget, and main's entries are all kept (J9 has no page entry of its own).
- The WhatsApp templates page's lead line now reads "… about their quote, order, site visit or payment" (`d21585117`), since FN3's payment update shows on it beside J9's two visit updates.

**`integrate.sh`** (fresh Postgres on 54340, log `/tmp/claude-0/-home-user-shakti-prime/42cb0d08-b316-5427-9267-c43bfe9b5b9a/scratchpad/integrate-j9-visit-booking-2.log`):
- `install lint format copylint generated typecheck`: INTEGRATION PARTIAL, every step rc=0.
- `unit`: INTEGRATION PARTIAL (unit). db 16 files 190, contracts 27 files 349, domain 132 files 3283, web 183 files 1367 passed and 1 skipped, tokens 146, ui 107, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 passed and 1 skipped.
- `security dbverify`: INTEGRATION PARTIAL (security dbverify). db 77 files 2416, domain 132 files 1886, web 50 files 575 passed and 2 skipped; "db: every migration is applied as it is on disk".
- `audit build jsbudget gitleaks`: INTEGRATION FAILED on `audit` alone (rc=1). Build, js-budget ("Every page is within its budget (89 pages)") and gitleaks ("no leaks found") all passed. The audit found "2 vulnerabilities found. Severity: 1 moderate | 1 critical":
  - the moderate one is GHSA-qxr8-q827-836c (glob), which #340 answers;
  - the critical one is **GHSA-ghv9-86vm-4v8m**, "cross-spawn: Command injection on Windows when spawning batch files" (vulnerable >=7.0.0 <7.1.0, patched >=7.1.0). Its path: `apps__field>nativewind>react-native-css-interop>react-native-reanimated>react-native>@react-native/community-cli-plugin>@react-native/dev-middleware>@react-native/debugger-shell>cross-spawn`. `pnpm-lock.yaml` is the same as main's, so this fails on main and on every branch. Neither #340 nor the lead's note covers it, so no package or checks file was changed.

**Journeys and Linux baselines** (each run on a fresh 54331, `fresh-db.sh` before each; a fresh `pnpm build` after the lead-line change)
| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 1 skipped, 282 passed; 1 picture | 1 skipped, 282 passed |
| desktop-dark | 16 skipped, 267 passed; 1 picture | 16 skipped, 267 passed |
| phone | 16 skipped, 267 passed; 1 picture | 16 skipped, 267 passed |

Pictures: `whatsapp-templates` in all three projects (`5614f74d5`, `aaab4cc38`, `df4f7ee60`), each opened. It shows "Site visit booked" and "Site visit reminder" beside FN3's "Payment due", and the lead line naming payments. Nothing else changed: J9's visit pictures, `schedule-visit-clash`, `project-page` and R3's warranty pictures all matched in every run.

**Next:** the lead answers GHSA-ghv9-86vm-4v8m for main, as #340 does the glob advisory. Then this prep stands as it is. If FN4 #337 (0300, 0301) merges first, a light re-take moves J9's migrations by two.

### 01-12-2026, Ahead-prep (after D2) (an agent of the lead session, the lead's cloud VM): prepped
**Verdict: prepped on `prep/j9-visit-booking`** ([slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice), "Ahead-prep"). Every `integrate.sh` part ends INTEGRATION PARTIAL, and all three projects' journeys and baselines pass. Nothing was pushed to `feat/j9-visit-booking`.

**Merges** (from `749737c2f`, the scratch branch's start):
1. `main` at `31e56c066` (#340, #341, FN4 #337, #344, H3 #343, #345, #346), by `c68f4fb5f`.
   - `merge-json.py`: no key changed on both sides. `merge-copylint.py`: every key of both sides kept.
   - `js-budget.json`: main's entry kept. J9's `/catalogue` raise to 251 was the same as FN4's raise on main, so J9's raise and its reason are dropped.
   - `project-page` (desktop-light and dark), `docs/data/*` and `docs/state-machines/readme.md`: main's, then remade or regenerated.
   - Renumbered after main's 0304 to 0305 to 0309. `pnpm db:generate`: "No schema changes, nothing to migrate".
2. D2's head `60a5c8fc5` (#347), by `5f75b7031`.
   - Union (`merge-union.py`, every hunk read) in `check-ins.test.ts`, `contract-values.ts`, `answers.test.ts`, `qstash-schedules.ts` and `.test.ts`, and `schedules.ts`. `JOB_SCHEDULES` now counts 14 (J9's `project-reminders` and D2's `eway-watch`), so the check-ins count moves from 13 to 14.
   - By hand:
     - `packages/contracts/src/whatsapp.ts`: subjects `quote`, `sales_order`, `dispatch`, `project`. `dispatched` takes D2's values (`order_no`, `dispatch_no`), and the visit milestones take J9's. The live, subject and shape lists and `WHATSAPP_MILESTONE_SUBJECT_OF` hold `dispatched`, then J9's two visit milestones, in the order of `WHATSAPP_MILESTONES`. `WHATSAPP_VISIT_MILESTONES` is kept.
     - The schema's `whatsapp_milestone_sends_subject_kind_check` takes all four subjects.
     - `queries/messaging/milestones.ts`: `MilestoneSubject` has both D2's `detailRef` and J9's `visit`. `grandTotal` is `string | null` as on D2, so J9's `?? '0.00'` is gone (the worker already formats a null total as D2 does).
     - `05-database.md`: `whatsapp_milestone_sends` takes both sides' subject kinds and `Built` cells. `07-security.md`: the agent-only list keeps `projects.visit.propose`, and the platform-only list holds D2's `inventory.eway.watch` and J9's `projects.reminders.process`.
   - `merge-json.py`: no key changed on both sides. The WhatsApp templates page's lead line now reads "… about their quote, order, delivery, site visit or payment", since D2's Dispatched update shows on it.
   - `merge-copylint.py` (its conflict label is `origin/main`, so D2's label was renamed first): every key of both sides kept, and no key is listed twice.
   - The `whatsapp-templates` pictures and `docs/data/*`: D2's, then remade or regenerated.
   - `pnpm install --offline --frozen-lockfile`, then `renumber-migrations.mjs 60a5c8fc5 749737c2f`. The first renumbering's `0305_j9_*` to `0309_j9_*` files were left behind, because the script removes only the branch commit's own file names, so they were deleted by hand. `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` and `machines:docs` regenerated.
   - `.env` has every key of `.env.example`, and every URL stays on 54346.

**Migrations:** `0300_j9_visit_booking` → `0317`, `0301_j9_visit_booking_rls` → `0318`, `0302_j9_review_fixes` → `0319`, `0303_j9_review_fixes_rls` → `0320`, `0304_j9_recheck_fixes` → `0321`. Their journal times come after `0316_d2_dispatch_costs_rls`'s. The comments in 0320 and 0321 that cite an earlier J9 migration cite the new numbers. `05-database.md` cites them too: `visit_offers` is Built (0317, 0318, 0319, 0320), and `whatsapp_milestone_sends` is Built (0200, 0201, 0226, 0227, 0309, 0317, 0318, 0320, 0321).

**Redefinitions checked against the latest (D2's head)**. Every edit was made after the renumbering.
| Definition | Latest before J9 | Result |
|---|---|---|
| `app.whatsapp_milestone_subject()` (0318, 0320, 0321) | D2's 0310 | **No marker showed it, but J9's three versions lacked D2's dispatch subject and `detail_ref`, and 0318 drops D2's five-argument version.** Each version now carries D2's lines: `detail_ref text` in the answer, `v_detail`, the `dispatch` branch word for word, and `v_detail` returned. D2's error text and J9's are merged into "a quote, an order, a dispatch or a project". Diffed with 0310, the only lines of D2's that 0321 lacks are ones J9 extends: the signature, the occasion-aware `already_sent`, and the answer's last column |
| `app.whatsapp_queue_milestone()` (0318, 0320, 0321) | D2's 0310 | **Same: 0318 drops D2's seven-argument version.** Each J9 version now carries D2's `dispatch` branch word for word, the `dispatched` due rule (`dispatch` subject, `in_transit` or `delivered`), and `dispatched` in the milestone list. Diffed with 0310, the only lines of D2's that 0321 lacks are ones J9 extends: the signature, the occasion in the inserts, and the occasion-aware `already` |
| `whatsapp_milestone_sends_subject_kind_check` (0317) | D2's 0309 | **0317 had `('quote', 'sales_order', 'project')`**. Without `dispatch`, a database holding D2's dispatch rows would have refused J9's migration. It is now `('quote', 'sales_order', 'dispatch', 'project')`, `NOT VALID` as both sides wrote it. `_subject_unique` is J9's alone (D2 does not change it) |
| `app.platform_only_permissions()` (0318) | D2's 0310 (FN3's 0296 and `inventory.eway.watch`) | **0318 had dropped `inventory.eway.watch`.** It now holds all 27 keys of 0310 and `projects.reminders.process`. Neither FN4 nor H3 redefines it |
| `app.role_may_hold()` (0318) | 0223 | 0223's body, with only `projects.visit.propose` added for agent roles. Neither main nor D2 redefines it after 0223 |
| `notifications_type_check`, `notification_preferences_type_check`, `notifications_subject_type_check` (D2's 0309), `app.file_purpose_grant()` (D2's 0311), `files_purpose_check` (D2's 0305), `app.next_document_no()`, the activity checks | — | Not redefined by J9 (grep of 0317 to 0321). Every other function J9 defines is J9's alone |
| Matrix fixture offsets | — | J9's `per(e, 0xa8)` is its only use of 0xa8. D2 adds 0x80, 0x81 and 0xc0 to 0xc9 |
| Shared lists | — | No key used twice in `testing/index.ts`, the registry, `en.json` (checked by parsing for duplicate keys), the permission seed, the event catalogue, the copy-lint button keys or `JOB_SCHEDULES`. Journey users: the only repeated phones are `SNAPSHOT_QUOTE_LEAD`'s, which D2's and J9's sides already repeat as they stand |

Typecheck right after the D2 merge: 12 tasks successful.

**`integrate.sh`** (fresh Postgres on 54340, through `heavy.sh`):
- `install lint format copylint generated typecheck`: INTEGRATION PARTIAL, every step rc=0.
- `unit`: INTEGRATION PARTIAL (unit). Results by package:
  - db: 16 files, 192 passed. contracts: 27 files, 349 passed. domain: 133 files, 3376 passed.
  - web: 186 files, 1387 passed and 1 skipped.
  - tokens 146, ui 107, copy-lint 17, voice 49 and voice-agent 23 passed. tally-connector: 68 passed and 1 skipped.
- `security dbverify`: INTEGRATION PARTIAL (security dbverify). db: 80 files, 2496 passed. domain: 135 files, 1943 passed. web: 50 files, 575 passed and 2 skipped. "db: every migration is applied as it is on disk".
- `audit build jsbudget gitleaks`:
  - First run: INTEGRATION FAILED on `jsbudget` alone: "/inventory/stock/[entityId]/[itemId] loads 251.0 kB of JavaScript (gzip), over its budget of 251 kB".
  - That page was raised 1 kB in `js-budget.json`, in the file's pattern (`0eac159e2`).
  - Second run: INTEGRATION PARTIAL (audit build jsbudget gitleaks). Audit: "4 ignored: 4 moderate". Build passed. "Every page is within its budget (97 pages)". gitleaks: 94 commits, no leaks.

**Budget raises:** J9's own `/catalogue` raise was dropped, since main's FN4 raise already gives 251 and the page measures 250.0. One raise is kept: `/inventory/stock/[entityId]/[itemId]` to 252 (it measures 251.0). These pages have no raise but are close to their budgets, which CI can measure slightly over: `/inventory/serials/[id]` (244.0 of 244), `/inventory/hubs` (247.8 of 248) and `/catalogue` (250.0 of 251).

**Journeys and Linux baselines** (`e2e:snap`; each run on a fresh 54346 from `fresh-db.sh`, after one `pnpm build`)
| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 1 skipped, 292 passed; 2 pictures | 1 skipped, 292 passed |
| desktop-dark | 1 flaky, 16 skipped, 276 passed; 2 pictures | 16 skipped, 277 passed |
| phone | 16 skipped, 277 passed; 1 picture | 16 skipped, 277 passed |

Pictures (`0b68739d8`, `37af4a52c`, `b50973bf1`). Each was opened and compared with its old picture:
- `projects.spec.ts` `project-page` (desktop-light and dark): main's picture lacked J9's "Book a visit for … on the visit schedule" link. The new picture has it, 44 px taller as before. Against J9's own last picture, only the menu's mask changed (its foot, 8,680 to 231,748), because main's and D2's menu entries make it longer. Phone's `project-page` matched J9's.
- `whatsapp-quotes.spec.ts` `whatsapp-templates` (all three): D2's "Dispatched" update now sits beside J9's "Site visit booked" and "Site visit reminder" and FN3's "Payment due", in that order. The lead line names deliveries. On desktop the picture is 276 px taller than D2's.
- The flaky case is not J9's. It is `click-to-dial.spec.ts:140` in desktop-dark's update run: "Recent activity … 'Outcome: Not reachable'" expected 2 and received 1 within 15 s, and it passed on retry. It passed in the verify run.

**Next:** once D2 has merged, the lead merges `main` into `feat/j9-visit-booking`, takes this resolution (`git checkout prep/j9-visit-booking -- .`) and compares the trees. Before this entry, the scratch branch's tree was `be68a8fdfc307f6b20c02ea18d125e7352f7bb89` (`b50973bf1`). The tree with this entry is in the lead's report. `js-budget.json` is a checks file, so the pull request waits for the owner's `checks-ok`.

### 02-12-2026, Ahead-prep (after TC3) (an agent of the lead session, the lead's cloud VM): prepped
**Verdict: prepped on `prep/j9-visit-booking`** ([slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice), "Ahead-prep"), for J9 to merge after AU1 (#351) and TC3. Every `integrate.sh` part ends INTEGRATION PARTIAL, and all three projects' journeys and baselines pass. Nothing was pushed to `feat/j9-visit-booking`. The fixes of the ahead-prep after D2 (the WhatsApp milestone functions, the subject check, `inventory.eway.watch`) are kept.

**Merges** (from `a3cd37a0c`, the scratch branch's tip before them):
1. `main` at `7e0c3bd86` (#350 and F4 #349), by `50026a984`.
   - `merge-json.py`: no key changed on both sides. `merge-copylint.py`: every key of both sides kept.
   - `js-budget.json`: main's `/inventory/stock/[entityId]/[itemId]` entry kept (252, F4's raise for the same page and the same size as J9's own), so J9's raise and its reason are dropped.
   - `project-page` (desktop-light and dark), `docs/data/*` and the migration journal and snapshots: main's, then remade, regenerated or renumbered.
2. `prep/tc3-reconciliation` at `e078d2bb8` (it holds main `7e0c3bd8` and AU1's head), by `89d86acf7`.
   - Union (`merge-union.py`, every hunk read) in `check-ins.test.ts`, `screens/audit.ts`, `qstash-schedules.ts` and `.test.ts`, `qstash.ts`, `schedules.ts`, `contracts/src/permissions.ts` (three lists), `system-principal.ts`, the permission seed, `role-permissions.ts`, the command registry and `agent-refusals.test.ts`. `JOB_SCHEDULES` now counts 15 (J9's `project-reminders` and AU1's `agent-demotion`).
   - `merge-copylint.py` (its conflict label is `origin/main`, so TC3's label was renamed first): every key of both sides kept.
   - `merge-json.py`: no key changed on both sides.
   - `07-security.md` by hand: the agent-only list keeps J9's `projects.visit.propose`; the platform-only list holds AU1's `agents.autonomy.demote`, TC3's `finance.recon.match` and J9's `projects.reminders.process`; the matrix table has every side's rows; J9's "Its visit tool" line stays, before TC3's newer eval-set line.
   - `docs/data/events.md` and the `0320` and `0321` snapshots: TC3's, then regenerated or renumbered.
   - `pnpm install --offline --frozen-lockfile`, then `renumber-migrations.mjs e078d2bb8 a3cd37a0c`. No stale `03xx_j9_*` file was left, and the journal ends 0326 (TC3) then J9's five, in order of time. `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` regenerated after the last edit of `05-database.md`.
   - `.env` has every key of `.env.example`, and every URL stays on 54331.

**Migrations:** `0317_j9_visit_booking` → `0327`, `0318_j9_visit_booking_rls` → `0328`, `0319_j9_review_fixes` → `0329`, `0320_j9_review_fixes_rls` → `0330`, `0321_j9_recheck_fixes` → `0331`. Their journal times come after `0326_tc3_queue_outstanding`'s. The comments in 0330 and 0331 that cite an earlier J9 migration cite the new numbers, and so does `05-database.md`: `visit_offers` is Built (0327, 0328, 0329, 0330), and `whatsapp_milestone_sends` is Built (0200, 0201, 0226, 0227, 0309, 0327, 0328, 0330, 0331).

**Redefinitions checked against the latest (TC3's head)**. Every edit was made after the renumbering.
| Definition | Latest before J9 | Result |
|---|---|---|
| `app.platform_only_permissions()` (0328) | TC3's 0325 (AU1's 0321 with `agents.autonomy.demote`, and `finance.recon.match`) | **No marker showed it, but 0328 lacked `agents.autonomy.demote` and `finance.recon.match`.** It now holds every key of 0325, in its order, and `projects.reminders.process` last. Diffed with 0325, the only change is J9's one key |
| `app.role_may_hold()` (0328) | AU1's 0321 | **0328 lacked AU1's `agents.promotion.signoff` (Executive only).** It now has it. Diffed with 0321, the only change is `projects.visit.propose` beside `agents.note.write` for agent roles. TC3 does not redefine it |
| `app.whatsapp_milestone_subject()`, `app.whatsapp_queue_milestone()` (0328, 0330, 0331) | D2's 0310 | Neither AU1, TC3 nor F4 redefines them. Diffed with 0310 again: D2's `dispatch` branch, `detail_ref` and the `dispatched` due rule are kept; the only D2 lines 0331 lacks are those J9 extends (signature, occasion) |
| `whatsapp_milestone_sends_subject_kind_check`, `_subject_unique` (0327) | D2's 0309 | Unchanged since the D2 prep: `('quote', 'sales_order', 'dispatch', 'project')`. Not redefined by AU1, TC3 or F4 |
| `notifications_type_check`, `notification_preferences_type_check`, `notifications_subject_type_check` (AU1's 0322) | — | Not redefined by J9 (grep of 0327 to 0331); `db:generate` finds the schema and migrations equal |
| Matrix fixture offsets | — | J9's `per(e, 0xa8)` is its only use of 0xa8. `id(0x0009)` appears twice as it already does on TC3's head (two tables) |
| Shared lists | — | No key used twice in the permission lists, `system-principal.ts`, the registry, `JOB_SCHEDULES` and its test, `en.json` or the copy-lint button keys |

Typecheck right after the TC3 merge: 12 tasks successful.

**One fix the merge needed:** `check-ins.test.ts` counted 14 schedules on each side; with J9's and AU1's it is 15 (`e9b7ed86c`).

**`integrate.sh`** (fresh Postgres on 54340, through `heavy.sh`):
- `install lint format copylint generated typecheck`: INTEGRATION PARTIAL, every step rc=0.
- `unit`: first run INTEGRATION FAILED on `check-ins.test.ts` alone ("expected … to have a length of 14 but got 15"); after `e9b7ed86c`, INTEGRATION PARTIAL (unit).
  - db: 16 files, 196 passed. contracts: 27 files, 349 passed. domain: 136 files, 3462 passed.
  - web: 189 files, 1395 passed and 1 skipped.
  - tokens 146, ui 107, copy-lint 17, voice 49 and voice-agent 23 passed. tally-connector: 68 passed and 1 skipped.
- `security dbverify`: INTEGRATION PARTIAL (security dbverify). db: 84 files, 2609 passed. domain: 138 files, 2019 passed. web: 52 files, 595 passed and 2 skipped. "db: every migration is applied as it is on disk".
- `audit build jsbudget gitleaks`:
  - First run: INTEGRATION FAILED on `jsbudget` alone: "/admin/agents loads 238.0 kB of JavaScript (gzip), over its budget of 238 kB".
  - That page was raised 1 kB in `js-budget.json`, in the file's pattern (`53cb649ef`).
  - Second run: INTEGRATION PARTIAL (audit build jsbudget gitleaks). Audit: "5 ignored: 5 moderate" (all accepted on main). Build passed (forced, no cache). "Every page is within its budget (99 pages)". gitleaks: 118 commits, no leaks.

**Budget raises:** `/admin/agents` to 239 (measures 238.0). Pages at their budget's edge, which CI can measure slightly over: `/inventory/stock/[entityId]/[itemId]` (251.9 of 252), `/catalogue` (250.9 of 251), `/inventory/hubs` (248.7 of 249), `/inventory/serials/[id]` (244.9 of 245).

**Journeys and Linux baselines** (`e2e:snap`; each run on a fresh 54331 from `fresh-db.sh`, after the forced build of the last part)
| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 1 skipped, 298 passed; 1 picture | 1 skipped, 298 passed |
| desktop-dark | 17 skipped, 282 passed; 1 picture | 17 skipped, 282 passed |
| phone | 17 skipped, 282 passed; no picture | 17 skipped, 282 passed |

The VM restarted during the first desktop-dark update run; the seat committed the one picture it had written (`e2868e6e4`, wip), and desktop-dark was then run again from a fresh database: the update wrote nothing new over that picture, and the verify passed with nothing changed.

Pictures (`6fb1b5dd6` desktop-light, `e2868e6e4` desktop-dark). Each was opened and compared with its old one:
- `projects.spec.ts` `project-page` (desktop-light and dark): main's picture lacked J9's "Book a visit for … on the visit schedule" link, so the new one has it and is 44 px taller (816 to 860), as J9's own was. Against J9's last picture (`a3cd37a0c`), only the menu's mask changed (its foot, the box 8,748 to 231,782), because the menu entries of F4 and TC3 make it longer. Phone's `project-page` matched J9's.

**Next:** once TC3 has merged, the lead merges `main` into `feat/j9-visit-booking`, takes this resolution (`git checkout prep/j9-visit-booking -- .`) and compares the trees. The tree with this entry is in the lead's report. `js-budget.json` is a checks file, so the pull request waits for the owner's `checks-ok`.
