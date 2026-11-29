# FN3 Collections (Phase 5, wave 2)

| | |
|---|---|
| Branch | `feat/fn3-collections` on GitHub, from `main` after FN1 merged |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): payment reminders to customers, ageing and exports |
| Usage | briefed 29-11-2026 06:00 UTC by the lead (Opus 5.5 at high) |
| State | briefed |
| Next step | the builder |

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
- **Migrations:** number yours after `main`'s last (0259 on 28-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**On `main` now:** FN1 (proformas and payment milestones, `app.order_loan_gate()` with `finance.milestones.process`), H2 (reservations), HR1 (employees and leave), J1, J2, TC1. **Waiting to merge beside you:** U2 (#311, purchase orders), TC2 (the `tally_*` tables), R3, F2, J5, J6, H3, J3. Whichever of you merges second renumbers and carries the other's keys in `app.platform_only_permissions()` and the notification checks.

Phase 3's waves 2 and 3 and Phase 4's waves 1 and 2 run at the same time.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

## Review

## Integration
