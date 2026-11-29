# J9 Visit booking and the customer's messages (Phase 4, wave 3)

| | |
|---|---|
| Branch | `feat/j9-visit-booking` on GitHub, from `main` `e09d6aa8` (J5 #315 merged) |
| Runs on | the lead's cloud VM, as an agent of the lead session (owner, 29-11-2026: agents in the lead session as well as the seats overnight) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): an agent tool that acts on customer chat, and messages to customers |
| Usage | briefed 29-11-2026 21:30 UTC; builder on Opus 5.5 at high effort (started 21:35 UTC, early check 23:00 UTC, the lead's cloud VM) |
| State | early check |
| Next step | the lead reads the early check's diff; then the builder, for the screens and the journey |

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
4. A pick needs a person's message on the chat after the offer was made (so an offer recorded in Shadow, never sent, cannot be picked by a customer guessing a number).
5. Offers: from the next day in India for 7 days, 120 minutes long, open 48 hours, one per day first, never two at one start (`AGENT_DEFAULTS.concierge.visitOffer`). The visit length is a stand-in for the workshop's PROJ-4 (see question 1).
6. `visit_date` is the start in India with its time (`Thursday 03-12-2026, 10:30 am`); `engineer_name` is the engineer's display name, or the crew's name for a crew's visit.
7. The occasion is the visit and its start, as the brief says: a confirmed visit moved to another engineer at the same time sends nothing new, and one moved away and back to a time already told sends nothing for the return.
8. The reminder runs at 18:00 IST the day before; a visit confirmed for tomorrow after 18:00 gets its confirmation only.
9. `projects.visit.book` writes no audit row of its own: the propose and confirm it runs each write theirs.

**Questions for the lead**
1. `AGENT_DEFAULTS.concierge.visitOffer.durationMin` (120): an engineering stand-in, or should it be a named workshop default under PROJ-4?
2. Should the offer exclude Field Engineers by area once the client gives engineers' areas (phase4 §12 question 5)? Today every Field Engineer of the company is offered.
3. Hosted: the URL group `evt-projects.visit.booked` and the schedule `project-reminders-<env>` are for the lead to create with the migration.

**Not yet (the next round)**: the book action on the board and the project page (one link line), the Concierge's offer and pick in the conversation, the journey with axe and snapshots, phase4 §8.2's Built note, the EXPLAIN script on volume, `pnpm build` and `js-budget`.

## Review

## Integration
