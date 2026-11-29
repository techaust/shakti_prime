# FN3 Collections (Phase 5, wave 2)

| | |
|---|---|
| Branch | `feat/fn3-collections` on GitHub, from `main` after FN1 merged |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): payment reminders to customers, ageing and exports |
| Usage | briefed 29-11-2026 06:00 UTC by the lead (Opus 5.5 at high); built from 29-11-2026 by the builder (Opus 5.5 at high, on the seat's own account) |
| State | early check reported |
| Next step | the lead reads the early-check diff, then the builder continues with the ageing view, the UPI id field and the screens |

## Brief
Build [phase5 §7.2](../../03-roadmap-appendix/phase5.md#72-fn3-collections) as written, with question 4 (a) (a payment exists only from a Tally receipt; the UPI link and QR only invite payment). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). Points the design leaves to you, settled here:

1. **Reminders:** the platform-only `finance.reminders.process` (add it to `PLATFORM_ONLY_PERMISSIONS`, `SYSTEM_MATRIX` and SECURITY §3.3; redefine `app.platform_only_permissions()` with every key of `main`'s latest, ADR 0020) runs daily and sends `payment_due` for milestones on their due date, then after 3 and 7 days (named defaults in `WORKSHOP_DEFAULTS.finance`).
   - Through the existing WhatsApp template path and its rules (approved template, opt-out, the window), never twice a day to one customer, each send recorded so a rerun sends nothing twice (a unique key per milestone and day).
   - The message carries the company's UPI intent link (`upi://pay?pa=<entities.upi_id>&pn=<company>&am=<amount>&tn=<proforma no>`) and a QR rendered from it. A company with no `upi_id` sends the reminder without them.
   - A milestone held by a loan gate (`app.order_loan_gate()`) is not reminded.
2. **The ageing view:** `/finance/ageing`, outstanding per company bucketed 0–30, 31–60, 61–90 and 90+ days by due date, per customer and per dealer, read under the viewer's own permissions; the export is a command with `reports.export`, audited with its filters and row count.
3. **Settings:** the company's UPI id in Settings › Companies (`admin.entities.write`), validated as a VPA.
4. **Screens and journeys:** the ageing view with its export; a milestone's reminder history on the order page. Journey: Accounts opens the ageing view and exports it; the reminder job (run by the test's clock) sends one reminder for a due milestone and none on a rerun. With axe and snapshots.

**Early check (Tier A):** once the reminder job, its once-a-day rule and its tests are committed, write a short report and push `report: fn3-collections early check`, then stop.

Files owned: the reminder job and its records; `/finance/ageing`; the UPI id field.

Do not touch: payments and reconciliation (TC3); proformas and milestones (FN1's, beyond reading them).

Review checklist: never two reminders a day or on a rerun; no reminder for a loan-held milestone; opt-out and template rules kept; the export audited; nothing records a payment.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 5 design](../../03-roadmap-appendix/phase5.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: fn3-collections <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: fn3-collections blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0271 on 29-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**On `main` now:** FN1 (proformas and payment milestones, `app.order_loan_gate()` with `finance.milestones.process`), H2 (reservations), HR1 (employees and leave), J1, J2, TC1. **Waiting to merge beside you:** U2 (#311, purchase orders), TC2 (the `tally_*` tables), R3, F2, J5, J6, H3, J3. Whichever of you merges second renumbers and carries the other's keys in `app.platform_only_permissions()` and the notification checks.

Phase 3's waves 2 and 3 and Phase 4's waves 1 and 2 run at the same time.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 29-11-2026, seat (cloud VM worktree `fn3-collections`, Postgres 54331): early check
Skills loaded: `add-table`, `add-command`. Stopped at the early check as the brief says: the reminder job, its once-a-day rule and its tests are committed and pushed; the ageing view, its export, the UPI id field's screen work, the order page's reminder history and the journeys are not started.

**Built**
- Schema and migrations (two, after `main`'s 0271): `payment_reminders` (`packages/db/src/schema/payment-reminders.ts`), append-only, unique per milestone and step, per milestone and day, and per customer (`account_id`) and day, so a run again queues nothing twice and a customer hears at most once a day from any company; `entities_upi_id_check` (a VPA) and `whatsapp_templates_header_check` widened with `image`, both `NOT VALID` (`0272_fn3_collections.sql`). `0273_fn3_collections_rls.sql`: row security (read with `finance.read` over the order, as the milestones; no request role writes), `app.platform_only_permissions()` redefined with FN1's 22 keys and `finance.reminders.process`, and the definers `app.payment_reminders_due()`, `app.payment_reminder_facts()`, `app.payment_reminder_queue()`, the helpers `app.payment_milestone_loan_held()` and `app.payment_reminder_step()`, and `app.whatsapp_send_extras()` redefined with the template's header.
- The platform-only `finance.reminders.process` in `PERMISSION_KEYS`, `PLATFORM_ONLY_PERMISSIONS`, the scopes, `SYSTEM_MATRIX`, the permission and role seeds, the role editor's label and SECURITY §2 and §3.3.
- Contracts (`packages/contracts/src/finance/collections.ts`): `UpiIdSchema` (now also `UpdateEntityInput.upiId`), the reminder outcomes, `SendPaymentReminderInput`, `PaymentReminderSent`, `DueReminderDto`, `PaymentReminderDto`; the worker body and response. WhatsApp: `payment_due` is live, with values `order_no`, `payment`, `amount_due`, `due_on`, `upi_link` and an `image` header (the QR code), or a plain shape of the first four with no header (`WHATSAPP_MILESTONE_PLAIN_SHAPES`); `messaging.milestone.send` takes only the quote and order milestones (`WHATSAPP_SUBJECT_MILESTONES`).
- Domain: `upiIntentLink()` (`packages/domain/src/finance/upi.ts`); `readDueReminders()` and `listOrderReminders()` (`queries/finance/reminders.ts`); the command `finance.reminder.send` (`commands/finance/reminders.ts`), registered, emitting `messaging.message.requested`; `messaging.milestone.set` refuses a QR template for a company with no UPI id (`whatsapp_milestone_needs_upi`); `WORKSHOP_DEFAULTS.finance.reminderDays` `[0, 3, 7]` and `.ageingBucketDays` `[30, 60, 90]` (phase5 §10).
- Web: the job `runPaymentReminders()` (`apps/web/src/workers/payment-reminders.ts`) and its route `POST /api/v1/workers/finance/reminders`, the schedule `payment-reminders` at 04:00 UTC (09:30 IST); the messaging worker sends a reminder's QR code as the template's header picture from `GET /api/v1/pay/qr/<token>` (`apps/web/src/finance/upi-qr.ts`: the UPI link and an expiry signed with `WHATSAPP_BUTTON_SECRET` under its own label; no session, no database; 404 otherwise); the WhatsApp client sends an image header.
- Documents: DATABASE §6.7 and the definer list, SECURITY §2, §3.3 and the FN3 line, API §3.6 and §3.7, `docs/data` and `docs/state-machines/readme.md` regenerated.

**Tests added**
- `packages/domain/tests/commands/collections.test.ts`, 16: every person refused at the guard; a company outside the request and another company's milestone refused; the due list is the platform's; queued on the due date with the UPI link last, the event, the record, nothing on a run again the same or the next day, the milestone unchanged (no payment recorded); after 3 and after 7 days each once over ten days; a late milestone gets only its latest step once; a customer once a day (a second milestone waits a day); two runs at once queue one; a part-paid milestone's remaining amount in the link; paid, not yet due and cancelled orders not reminded; a loan-held milestone not reminded until its loan is sanctioned; no chat, opted out, no consent; a template awaiting approval uses no day and sends once approved; no active map; a company with no UPI id sends the plain template and holds a QR one (`no_upi`); the order page's list by `finance.read` only.
- `packages/db/tests/security/payment-reminders.test.ts`, 7: read rule by role; no request role writes, changes or removes, the platform included; append-only for the owner; the three unique keys; the definers answer the platform alone and nothing outside the request; the permission is platform-only and held by no person's role.
- `apps/web/tests/payment-reminders.test.ts`, 9: the route's signature and body refusals and a signed run; the job (by its clock) queues one reminder for a milestone due on its day and none on a run again; a QR reminder sent through the messaging worker with the header picture, the PNG drawn and an altered token refused; the run out of time; the values as printed.
- Unit: `upi.test.ts` 2, `upi-qr.test.ts` 3, `template-shape.test.ts` +1; updated `workshop-defaults.test.ts`, `qstash-schedules.test.ts`, `check-ins.test.ts`, the reader-parity, grants, role matrix (fixture row per company) and the send-extras expectations.

**Checks**
- `pnpm --filter @shakti/{contracts,domain,db} typecheck` and `pnpm --filter web typecheck`: clean.
- `pnpm exec eslint --max-warnings 0` on each touched folder: clean.
- Unit: contracts 347 passed; domain 3012 (after regenerating `machines:docs` and adding the emitter); web 1298 (1 skipped).
- `pnpm test:security`: db 2117 passed (72 files); domain 1710 of 1711, the miss was reader parity not yet covering the two new queries, fixed and that file rerun (8 passed); web 515 passed (44 files, run on its own after the domain fix).
- Prettier written on every changed source file.
- `EXPLAIN (ANALYZE, BUFFERS)` of `app.payment_reminders_due()`'s query for company 3 with the platform's settings (82 milestones, 50 reminders on the slot database): sequential scans of `payment_milestones` and `sales_orders`, a hash anti-join on the reminders, 5.5 ms. At volume the per-customer check uses `payment_reminders_account_day_unique`; `payment_milestones` has no index on `(entity_id, due_on)` for open states (FN1's table, not touched here, see below).
- Not run yet: `pnpm build`, `js-budget`, `copy-lint`, `format:check`, the whole-repository `pnpm lint`, journeys (they belong to the screens stage).

**Assumptions and decisions the brief did not settle**
1. "Never twice a day to one customer" is per customer across the four companies (`unique (account_id, reminded_on)`), the strict reading; a second milestone of the same customer goes the next day at its step.
2. A step missed (the job down, or the customer reminded that day) catches up on a later day; once a later step is sent, an earlier one never goes. Only queued reminders are recorded: a reminder refused by the WhatsApp rules, or waiting for its template's approval, records nothing and is tried again the next day.
3. The QR code needs an image header, which Meta refuses without a picture, so a company with no UPI id maps a plain `payment_due` template (four values, no header); mapping a QR template is refused without a UPI id, and if the id is removed later the job answers `no_upi` and sends nothing for that company until a plain template is mapped.
4. The QR picture is drawn by the BOS at a signed address (no file stored, no new vendor call), keyed by the existing `WHATSAPP_BUTTON_SECRET` under its own label, valid a week.
5. The UPI link is built in the command from `app.payment_reminder_facts()` (never from the worker's text) and is not masked: a UPI id may hold a phone number by design; the queue definer checks that it pays the company's own UPI id. The note (`tn`) is the order's live proforma number, else the order number.
6. The loan check reads `app.order_loan_gate()`, which the platform reads with `finance.milestones.process` (held by `system:workers` beside the new permission).
7. No audit row for a reminder (as `messaging.milestone.send`): the reminder row and its message are the trail; the activity log names the command.
8. `app.payment_reminder_facts()` is executable by `app_reader` as well as `app_user` (it was granted so in the applied migration; editing it would break the applied-hash check), listed in `grants.test.ts`.

**For the lead**
- A partial index `payment_milestones (entity_id, due_on) where state in ('due', 'part_paid')` would keep the daily read off a full scan as orders grow; it is on FN1's table, so it is left for your call.
- The migrations widen `whatsapp_templates_header_check` and add `entities_upi_id_check`, both `NOT VALID`; whichever slice merges second carries `finance.reminders.process` in `app.platform_only_permissions()`.

## Review

## Integration
