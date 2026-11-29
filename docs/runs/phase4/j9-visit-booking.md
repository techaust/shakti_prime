# J9 Visit booking and the customer's messages (Phase 4, wave 3)

| | |
|---|---|
| Branch | `feat/j9-visit-booking` on GitHub, from `main` `e09d6aa8` (J5 #315 merged) |
| Runs on | the lead's cloud VM, as an agent of the lead session (owner, 29-11-2026: agents in the lead session as well as the seats overnight) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): an agent tool that acts on customer chat, and messages to customers |
| Usage | briefed 29-11-2026 21:30 UTC; builder on Opus 5.5 at high effort |
| State | briefed |
| Next step | the builder, to its early check |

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

## Review

## Integration
