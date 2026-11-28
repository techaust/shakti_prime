# FN1 Proformas and payment milestones (Phase 5, wave 1)

| | |
|---|---|
| Branch | `feat/fn1-proformas` on GitHub, from `main` after the approved design (#296) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): money, document numbering, tax snapshots |
| Usage | briefed 27-11-2026; built by Opus 5.5 at high on the seat's own account (start, early check, done and the fix round, 27-11-2026) |
| State | fixes |
| Next step | the reviewer re-checks findings 1 and 2's diff; at integration, J2's `app.order_loan_gate()` replaces the stand-in and its loan events subscribe `finance.milestone.refresh` |

## Brief
Build [phase5 §5](../../03-roadmap-appendix/phase5.md#5-the-money-model) (its proformas and milestones) and [§6.1](../../03-roadmap-appendix/phase5.md#61-fn1-proformas-and-payment-milestones) as written, with questions 3 (a) and 6 (a). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). Points the design leaves to you, settled here:

1. **Tables:** `proformas` and `proforma_lines` (snapshot the order's lines, prices, HSN, tax-rate version and the tax split exactly as the order holds them; never recompute from the Price Master or the tax tables), `payment_milestone_templates` (company, segment, version, steps: label, percent or amount, due rule `on_confirmation`, `before_dispatch`, `on_installation`, `days_after_invoice:n`, loan gate kind), and `payment_milestones`. Money in `numeric(14,2)`; the percentages of a template sum to 100, and the milestone amounts of an order sum to its grand total with the rupee rounding of the tax engine (the last milestone takes the remainder).
2. **Numbering:** the `proforma` series (code `PI`, existing) per company and financial year, with no gaps under concurrency, through the document-sequence helper. A cancelled proforma keeps its number.
3. **Commands:** `finance.proforma.issue` (`finance.proforma.write`), `.cancel` (with a reason); `finance.milestone.plan` (from the current template on `sales.order.confirmed` through a worker as `system:workers`, or by hand), `.waive` (Executive, with a reason). Read access through the new `finance.read` (phase5 §4: seed, SECURITY §3.2 row, oracle).
4. **The loan gate:** a milestone with a loan gate reads `app.order_loan_gate()` (J2). If J2 has not merged when you reach it, read a stub definer answering `none`, and say so; the lead swaps it at integration.
5. **The dispatch guard:** an unpaid `before_dispatch` milestone refuses D2's `depart` with `payment_milestone_open`. D2 is not built yet (Phase 3 wave 3): expose `app.order_dispatch_payment_gate(order_id)` and its tests, and name in the report the one guard D2 or J8 adds.
6. **The PDF:** the proforma template in the print registry (`print/documents.ts`, type `proforma` already in `PDF_DOCUMENT_TYPES`): the company's letterhead, lines, HSN, the tax split, the total in words, the bank details from `app.entity_bank_envelope()` and the UPI ID; light, A4.
7. **Screens:** the order page's Payments tab (milestones with state, proformas, Issue proforma, Waive), Settings › Payment terms (Executive: templates by company and segment, versioned). Journey: Accounts issues a proforma and sees the milestones planned on confirmation; a Lead Converter sees their own order's milestones and no Waive. With axe and snapshots.

**Early check (Tier A):** once the tables, numbering, the commands and their tests are committed (gapless numbering under 20 concurrent issues, snapshots unchanged after a price or rate change, the amounts summing to the total), report `report: fn1-proformas early check` and stop.

Files owned: the four tables and their migrations; `packages/domain/src/commands/finance/` (new) and queries; the proforma template; the Payments tab; Settings › Payment terms; `finance.read`.

Do not touch: dispatch (D2), loans (J2), Tally (TC2, TC3).

Review checklist: no recomputed price or tax; gapless numbers; milestone sums exact to the rupee; `finance.read` scopes; the bank envelope read only through its definer.

### Brief addendum (the lead, 27-11-2026 19:00 UTC): the loan gate on a milestone
From J2's review: a milestone's loan gate lives on the milestone (`loan_gate`: `none`, `sanctioned`, `disbursed`), as phase5 §5 says.
- `app.order_loan_gate()` answers the order's `loanState` and whether its gates are waived. J2 no longer keeps milestone gates in `gates_json`.
- A milestone with a `sanctioned` gate is met once the loan is sanctioned or disbursed. A `disbursed` gate is met once the loan is disbursed. With no loan, or with the gates waived, there is no gate.
- A rejected loan without a waiver keeps the milestone pending.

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
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: fn1-proformas <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: fn1-proformas blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0239 on 27-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (Phase 5 wave 1, from 28-11-2026):**
- `fn1-proformas`: proformas and payment milestones;
- `tc1-tally-connector`: `apps/tally-connector`;
- `tc2-tally-ingest`: the connector's routes and the `tally_*` tables;
- `hr1-people`: employees, shifts, holidays and leave.

Phase 3's waves 2 and 3 and Phase 4's waves 1 and 2 run at the same time.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 27-11-2026, seat (worktree `fn1-proformas`, Postgres 54331): early check
**Skills loaded:** `add-table`, `add-command`.

**What is built (schema, numbering, commands and their tests; no screen yet):**
- Contracts: `packages/contracts/src/finance/` (`milestones.ts`, `proformas.ts`, `index.ts`, `milestones.test.ts`); `finance.read` and the platform-only `finance.milestones.process` in `permissions.ts`; the worker's grant in `system-principal.ts`; five events in `events/catalogue.ts` (`finance.proforma.issued`, `.cancelled`, `finance.milestones.planned`, `finance.milestone.waived`, `finance.terms.published`).
- Schema `packages/db/src/schema/finance.ts`: `proformas`, `proforma_lines`, `payment_milestone_templates`, `payment_milestones`; migrations `0240_fn1_proformas.sql` (generated) and `0241_fn1_proformas_rls.sql` (row security, guards, grants, `app.platform_only_permissions()` with the new key, `app.order_finance_readable()`, `app.order_milestone_facts()`, `app.record_order_milestones()`, `app.order_dispatch_payment_gate()` and the `app.order_loan_gate()` stand-in).
- Seeds: the permission descriptions and the `STAFF_MATRIX` row of `finance.read` (Executive all, GM entity, Sales Lead team, LC own, Accounts entity); `finance.milestones.process` held by `system:workers` only.
- Domain: `commands/finance/` (`proformas.ts`: `finance.proforma.issue`, `.cancel`; `milestones.ts`: `finance.milestone.plan`, `.plan_confirmed`, `.waive`; `terms.ts`: `finance.terms.publish`), registered; `finance/plan-milestones.ts` (the split, the due rule, the loan answer); `queries/finance/finance-dto.ts`; machines `proforma` and `payment_milestone` (in `MACHINES_IN_USE`, documents generated); `WORKSHOP_DEFAULTS.finance.milestoneSteps` (question 6 (a): advance 50 % on confirmation, balance 50 % before dispatch).
- Web: `workers/finance/plan-milestones.ts`, run from the `sales.order.confirmed` worker beside the customer's WhatsApp milestone; the audit names, field labels and error sentences in `screens/audit.ts` and `en.json`; the role editor's names of the two permissions.
- Documents: SECURITY §3.2 row and §3.3 grant, DATABASE §4.1 definers and §6.7 rows, `docs/data/` and `docs/state-machines/` regenerated.

**Tests added:**
- `packages/domain/tests/commands/finance.test.ts`, 16 on real Postgres: denied, wrong-company and happy path of every command; **20 issues at once (16 orders, 4 of them asked twice) give 16 consecutive numbers and the sequence ends exactly 16 on, the 4 refused returning theirs**; **a rate change after the order leaves a reissued proforma equal to the order's lines, value for value**; **the default and a 3-step template (fixed ₹5,000, 60 %, 40 %) sum to the order's ₹68,209 exactly**; the platform's planning once, idempotent, reading nothing; the waiver opening the dispatch gate; who reads by `finance.read` (LC own, Sales Lead team, Accounts, GM, Executive; another LC and a CC none).
- `packages/db/tests/security/finance.test.ts`, 14: the insert policies refuse a proforma of a draft order, by a Lead Converter or with totals unlike the order's, and a line whose price is not the order line's or added in a later transaction; one live proforma per order; only the cancel changes a proforma, once, in the canceller's name; never removed; payment terms the Executive's and append-only; no direct milestone write; the definer's sum, terms, company, state and caller checks; the waiver only as the Executive in their own name; the gates' callers; the platform-only key.
- `packages/domain/src/finance/plan-milestones.test.ts`, 10 (the exact sum over 8,580 awkward totals and shares, rounding, fixed amounts, due rules, each loan gate against each loan state); `packages/contracts/src/finance/milestones.test.ts`, 3.
- Updated: `ENTITY_TABLES` and a fixture row per company for the four tables with their matrix rules, `NARROWER`, the reader definer list, `enum-sync` (12 pairs), the agent refusal sweep's five people-only inputs, the machine fixtures, the workshop defaults test.

**Checks run (this worktree, through the lock):**
- `pnpm test:security`: db 63 files, 1815 passed; domain 111 files, 1535 passed; web 39 files, 461 passed.
- Unit: `@shakti/domain` 2866 passed; `@shakti/contracts` 343 passed; `@shakti/db` 163 passed; `web` 1241 passed, 1 skipped.
- Typecheck of `@shakti/contracts`, `@shakti/db`, `@shakti/domain` and `web`: clean. ESLint `--max-warnings 0` on `packages/contracts`, `packages/db`, `packages/domain`, `apps/web/src/workers`, `apps/web/src/screens`: clean. `pnpm copy-lint`: clean. `pnpm db:docs` and `machines:docs`: regenerated, their tests pass.
- Not yet run: the whole-repository `pnpm lint`, `pnpm build`, `js-budget`, journeys (the screens stage). `EXPLAIN (ANALYZE)` evidence comes with the screens' lists (the reads here are by order id on `proformas_order_idx` and `payment_milestones_order_seq_unique`).

**For integration:**
- **J2's `app.order_loan_gate()` must answer the platform planning milestones:** its first check and `v_operations` need `or app.has_perm('finance.milestones.process:all')`, or the platform's planning of an order whose terms have a loan-gated step is refused (42501). My stand-in is created only where J2's function is absent (`to_regprocedure`), so it never replaces J2's whichever merges first; it answers J2's new shape (`loanState`, `waived`). `grants.test.ts` lists `app.order_loan_gate(uuid)` in both slices.
- **The one guard D2 or J8 adds:** in the dispatch machine's `depart`, a guard reading `app.order_dispatch_payment_gate(order_id)` (preloaded by the command) that refuses `open` with `{ code: 'conflict', reason: 'payment_milestone_open' }`; the sentence is in `en.json`.
- `app.platform_only_permissions()` is redefined with `finance.milestones.process` added to 0222's list: check it against `main`'s latest at the merge.

**Decisions the brief did not settle (assumptions):**
1. A proforma is of the whole order (its lines and totals); one live proforma per order, a cancelled one kept beside the next. It stores no `account_id`: it is read through its order, which a customer merge moves.
2. Permissions: issue and cancel `finance.proforma.write` (entity); plan by hand `finance.payment.write` (entity); waive and publish terms `finance.payment.write` at `all` (the Executive alone); terms read with `finance.read`.
3. The worker needs a grant of its own (ADR 0020): the platform-only `finance.milestones.process`, not in phase5 §4's list; its command is `finance.milestone.plan_confirmed`. The terms command is `finance.terms.publish`.
4. A template's steps: fixed amounts come off the total first; the percentages (summing to 100) share the rest; the last step is a percentage. Shares round half-up to the rupee as they add up, never past the whole rupees left, and the last takes the remainder, so every split is exact and none is negative. A share may be ₹0 on a tiny order.
5. A company with no terms for the segment plans from `WORKSHOP_DEFAULTS.finance.milestoneSteps` (`template_id` null); a dealer's order without a lead is of `dealer_wholesale`.
6. Due: an on-confirmation step falls due as it is planned (unless its loan holds it); the other rules wait for moments other slices bring (D2's ready dispatch, the installation, TC3's invoice), through the machine's `fall_due`; no command moves them yet.
7. Planning is once per order (`milestones_already_planned`); a waiver is the only change after it.
8. `pdf_file_id` exists with no update grant yet; the PDF's path comes with the screens stage.

### 27-11-2026, seat (worktree `fn1-proformas`, Postgres 54331, app 3031): done
The lead accepted the early check (decisions 1 to 8). **J2 was not on `origin/main` when everything else was done** (last checked at `fc42a09f`, #299), so `main` is not taken in and **the stand-in `app.order_loan_gate()` is still in place** (0241 §8; made only where J2's function is absent). At integration, once J2 is in: redefine `app.order_loan_gate()` from J2's latest with `or app.has_perm('finance.milestones.process:all')` added to its first check and to `v_operations`, so the platform's planning reads a loan-gated step's gate, and drop the stand-in's block.

**Built since the early check:**
- The order page's **Payments tab** (`components/finance/order-payments-panel.tsx`, `payment-dialogs.tsx`, `rows-table.tsx`; read through `readOrderPayments`): whether the dispatch waits for a payment, the payments with their state, share, amount, paid, when due, due date and waiver; the proformas with their state, PDF and cancellation. Accounts: Issue proforma, Cancel proforma (with a reason), Plan payments for an order the platform has not planned. Executive: Waive (with a reason). A reader without `finance.read` sees the order without the tab. The order screen takes its further tabs as children, as J2's Loan tab does, so the merge meets the same lines.
- **Settings › Payment terms** (`/settings/payment-terms`, menu entry for `finance.payment.write` at all; `payment-terms-screen.tsx`, `terms-editor.tsx`; `listPaymentTerms` with the standard terms): per company and kind of order, the current version or the standard terms, earlier versions, and the editor (payments as percentage or fixed amount, due rule, days after the invoice, loan gate; the percentages' total shown as typed; keys made from the names).
- **The proforma PDF**: file purpose `proforma_pdf` (`files_purpose_check` widened `NOT VALID` in 0242, `app.file_purpose_grant()` with it, `files_proforma_pdf_read` in 0243), `app.proforma_for_print()` and `app.attach_proforma_pdf()` (0243), `loadProformaForPrint`, the command `finance.proforma.pdf.attach` (`files.process`), `print.document.requested` emitted on issue, and `print/proforma-template.ts` in the print registry: letterhead and logo, the order number, lines with HSN, the CGST/SGST or IGST split, rounding, the total in words, the order's payments (waived ones left out), the bank account (`app.entity_bank_envelope()` through the render worker only) and the UPI ID; light, A4, the quotation's styles shared.
- Server actions `actions/finance.ts`; copy in `en.json` (`finance`, `print.proforma`, the nav entry, errors, audit names); `contract-values.ts` with its test; client namespaces; JavaScript budgets.
- Journeys `e2e/finance.spec.ts` with their seed `e2e/setup/finance.ts`: per project, two dealers' orders of company 1 confirmed by the Lead Converter through `sales.order.confirm`, whose payments the platform planned on the seed's event delivery. The proforma print page in `e2e/print.spec.ts`.
- Documents: phase5 §6.1 Built record; DATABASE §4.1 (the print and attach definers), the `files` purposes of §4.4 and the `files` row of §6.10; SECURITY §4 (proformas and payments); `docs/data` regenerated.

**Tests added since the early check:**
- `packages/domain/tests/commands/finance.test.ts`: now 21 (+5): the PDF attach refused to Accounts, the Executive, an agent and the worker outside the company; attached once, another file or purpose refused, the PDF read by the order's LC and not another; the print loader for the worker alone; the Payments tab per reader and `listPaymentTerms` for the Executive alone.
- `packages/db/tests/security/files.test.ts`: the purpose's writer and readers; `finance.test.ts` takes the next terms version, so it runs again on a used database.
- Web unit: `screens/finance.test.ts` 4; `print/templates.test.ts` +3 (the proforma's words, bank and UPI, a cancelled stamp and escaping); `print/documents.test.ts` +2 (the amounts as held, the dates in India, waived payments left out, IGST alone) and the registry.
- Reader parity: `readOrderPayments`, `listPaymentTerms`, `loadProformaForPrint`.

**Checks (this worktree, through the lock):**
- `pnpm lint` (whole repository): clean. `pnpm typecheck`: 10 of 10. `turbo run test --force`: domain 2866, contracts 343, db 163, web 1250 passed and 1 skipped, ui 107, tokens 146, voice 49, voice-agent 23, copy-lint 17. `pnpm copy-lint`: clean.
- `pnpm build`: passed. `pnpm --filter web js-budget`: passed after the budgets below.
- Security suites, run per workspace (each under 30 minutes), on the slot database after the journeys' seed had run on it:
  - `@shakti/db`: 1814 of 1815, then the one failure (`files.test.ts`, the Lead Converter now reads her own proforma PDF) fixed and its file passed alone (55 of 55). Before that run I deleted the journeys' three `agent:copilot` settings (ids `0199e2e0-…a000` to `a002`), which made `alert-counts.test.ts` collide on `agent_configs_scope_unique`.
  - `@shakti/domain`: 1540 of 1541, the one failure reader parity's list of exported queries, fixed and its file passed alone (8 of 8).
  - `web`: 459 of 461. `outbox-route.test.ts` passes alone (the journeys' waiting events were claimed in its place). `demo-data.test.ts` fails on the retail list's prices; it passed in the early check's full run (461 of 461) and nothing here touches items or prices. I read it as the journeys' seed on this database, which a fresh database (the lead's) does not have.
- Journeys, run here (sign-in works on this VM, Chromium 1248 at `/opt/pw-browsers`): `e2e/finance.spec.ts` on desktop-light, desktop-dark and phone (Accounts sees the payments planned on confirmation, issues a proforma and opens its PDF once the render worker attached it; the Lead Converter sees her order's payments with no Waive, Issue or Plan; the Executive publishes a version of RCREF's Commercial EPC terms), and the proforma print page: 25 passed, 2 skipped (the print page on dark and phone, light only), with axe on every page. The screenshots this made locally were removed: **the Linux baselines are not made** (`finance-order-payments-accounts`, `finance-order-payments-converter`, `finance-payment-terms`, `print-proforma`). No other journey was run; the home, catalogue and price-master pictures may move with the new menu entry.
- `EXPLAIN (ANALYZE)` under RLS as the order's Lead Converter (`finance.read:own`), with 5,000 more confirmed orders, 10,000 payments and 5,000 proformas added and removed afterwards: an order's payments, Bitmap Index Scan on `payment_milestones_order_key_unique`, 2 rows, 3.5 ms; its proformas, Index Scan Backward on `proformas_order_idx`, 1 row, 0.96 ms; the dispatch gate 1.7 ms; a company's terms, Index Scan on `payment_milestone_templates_version_unique`, 0.05 ms.

**For the lead:**
- `apps/web/js-budget.json` changes (a checks file: `checks-ok` from the owner): `/settings/payment-terms` 208 kB (measured 197.9), `/price-master` 247 → 248 and `/catalogue` 245 → 246 for the shell's new menu entry. `tools/copy-lint/copy-lint.config.json` gains five button keys.
- Migrations 0240 to 0243 are mine; `app.platform_only_permissions()` (0241) and `app.file_purpose_grant()` (0243) are redefined from 0222's and 0235's: check them against `main`'s latest at the merge, and the `files_purpose_check` list (0242) too.
- The one guard D2 or J8 adds, unchanged: in `depart`, refuse `app.order_dispatch_payment_gate(order_id) = 'open'` with `payment_milestone_open`.

**Decisions since the early check (assumptions):**
9. The Payments "tab" is a section below the order's lines, as J2's Loan tab is; the order page has no tab strip.
10. A proforma's PDF is its own purpose, read with `finance.read` (it prints the bank account and UPI ID); the proforma prints the order's payments, waived ones left out, and the UPI ID as text (no QR code: FN3's reminders carry the UPI link).
11. Settings › Payment terms shows the standard terms where a company has published none, and the editor starts from them; a payment's key is made from its name, never shown.
12. The journeys' orders are written as orders hold them and confirmed through the command, so the planning on confirmation is the platform's own; Accounts' order loses its proformas at each seed, so the journey issues one each run.

### 27-11-2026, seat (worktree `fn1-proformas`, Postgres 54331 fresh, app 3031): fixes
**`main` taken in** (merge commit efac0893: X4, Q1 and the day's documents, `05f7ce3b`). My migrations moved to **0243 to 0246**, renumbered with `renumber-migrations.mjs`; `drizzle-kit generate` then reported no changes. The fix round adds **0247** (generated: the order's plan-failure columns, a payment's `cancelled` state, the `payments_not_planned` notice, each check `NOT VALID`) and **0248** (definers). Against `main`'s latest I checked every object both sides redefine: `files_purpose_check` and `app.file_purpose_grant()` (Q1 also changes them; see finding 1); `app.platform_only_permissions()` (`main` did not change it after 0222); my tables' keys and checks (X4 and Q1 touch neither). **J2 is still not on `origin/main`** (`05f7ce3b` at the end), so the stand-in `app.order_loan_gate()` stays (0244 §8). Finding 2 is left for the lead at integration.

**Findings:**
1. **Fixed.** 0245 rebuilds `files_purpose_check` from Q1's 0241, and 0246 rebuilds `app.file_purpose_grant()` from Q1's 0242. Both keep `label_sheet` and add `proforma_pdf`. The schema, contracts, `purposes.ts`, `limits.ts`, the matrix fixture (FN1's ids moved to `0xa0`–`0xa4`, since Q1 took `0x90`), `files.test.ts` and the `files` row of DATABASE §6.10 now list both purposes. `purposes.test.ts` and `files.test.ts` pass.
2. **Open, for the lead (J2 not on `main`).** At integration, redefine `app.order_loan_gate()` from J2's latest, with `or app.has_perm('finance.milestones.process:all')` in its first check and in `v_operations`. Then drop the stand-in block (0244 §8) and renumber against J2's migrations. If it is not done, the planning no longer loses the order (finding 3): the refusal (42501) is recorded on the order as `forbidden`, Accounts are told, and the dispatch waits until they plan it by hand.
3. **Fixed as triaged.** A plan the platform tries runs in a savepoint. If the terms' fixed amounts pass the total, or a loan gate refuses the platform, `app.record_order_milestone_failure()` records why on the order (`sales_orders.payment_plan_failure`, `payment_plan_failed_at`; written only by definers). The command answers `failed`, and `finance.milestones.plan_failed` makes the notify worker tell the people with `finance.payment.write` for the company (`app.notice_finance_people()`, new notice type `payments_not_planned`, linked to the order). The Payments tab says why and offers Plan payments. A later plan clears the failure.

   `app.order_dispatch_payment_gate()` now also answers `open` for a confirmed order with no payments when its plan failed, or when its terms hold a payment before dispatch (the company's current terms for the segment, or the standard terms where it has none). A plan by hand from terms whose fixed amounts still pass the total is refused, with the sentence that asks for an Executive to change them. The test then publishes new terms, plans by hand, and sees the failure cleared and the gate `clear`.
4. **Fixed, with the subscription for the lead.** `finance.milestone.refresh` (platform) reads the order's waiting payments (`app.order_waiting_milestones()`) and the loan gate. It brings due each one whose rule's moment has come and whose loan no longer holds it, through the machine's `fall_due` and `app.milestones_fall_due()`. Its worker is `handleOrderLoanMoved` (`apps/web/src/workers/finance/order-followups.ts`). J2's event types are not in `main`'s catalogue, so the registry lines cannot exist yet. **At integration, add one line each in `EVENT_WORKERS`** for `crm.loan.sanctioned`, `crm.loan.disbursed` and `crm.loan.gates_released`: `{ ordering: 'every', handle: (event, ctx) => import('../finance/order-followups').then((m) => m.handleOrderLoanMoved(event, ctx)) }`. Also mark them `subscribed: true` in the catalogue and its test, and give each a QStash URL group.
5. **Fixed.** Cancelling a proforma, by a person or by the platform, asks for its PDF again (`print.document.requested`, version 2), and the template prints "Cancelled". `app.attach_proforma_pdf()` now takes, for a cancelled proforma, one more file recorded at or after the cancel. The tab offers a cancelled proforma's PDF only once that copy is attached (`readOrderProformas`); until then it shows nothing.
6. **Fixed.** `sales.order.cancelled` is now subscribed. Its worker runs `finance.order.settle_cancelled` (platform, `app.cancel_order_finance()`), which:
   - cancels the order's live proforma with the order's own reason, in the platform's name, and prints it again;
   - moves its payments still waiting for money to a new state `cancelled` (machine `payment_milestone`, `cancel`, platform only).

   A repeat changes nothing. phase5 §6.1 records it, with FN3's follow-up to chase only open orders. **For the lead:** `evt-sales.order.cancelled` and `evt-finance.milestones.plan_failed` need their QStash URL groups on the hosted environments.
7. **Fixed.** The terms screen uses the app's segment names ("Home rooftop solar", "Commercial solar projects"), and so does the journey.
8. **Fixed in DATABASE §4.1.** With no terms the rows are the named default, which only the domain holds, and the definer checks their sum, state and company, not each step.
9. **Fixed.** `finance.terms.defaultTerms` reads "its orders follow the standard terms below". phase5 §10 records "Advance" and "Balance" as workshop data, stored on milestones and printed.
10. **Fixed.** The rate-change and terms tests register their cleanup first (`onTestFinished`), so a failed assertion no longer leaves company 4's rates or terms behind.
11. **Fixed.** The order page shows the tab's failure in its place, unless it is `forbidden`.

**Tests added or changed:**
- `packages/domain/tests/commands/finance.test.ts`, now 26:
  - the platform's refused plan: recorded, the event, the tab's failure and an `open` gate; a repeat; new terms, a plan by hand, and the failure cleared;
  - the gate holding an unplanned confirmed order and not a draft;
  - the cancel follow-up: refused to a person and outside the company, nothing for a confirmed order, then the proforma and payments cancelled once, with the PDF printed again;
  - a cancelled proforma's PDF offered only after the cancelled copy;
  - the refresh: refused to a person and outside the company; a held payment brought due once and the other left waiting;
  - the notice to Accounts and not to a tele-caller.
- `packages/db/tests/security/finance.test.ts`, now 16:
  - the five follow-up definers refused to Accounts;
  - a failure recorded only on a confirmed unplanned order, an unknown reason refused, and the failure cleared by a plan;
  - no request writing the failure columns;
  - the cancelled PDF's replacement rule.
- Also updated: `enum-sync` (`sales_orders_payment_plan_failure_check`, the paid check's values), the catalogue's subscribed list, `screens/finance.test.ts`, `contract-values`, the audit names and labels.

**Checks (through the lock, on the fresh slot database, migrated and seeded):**
- `pnpm test:security`, one workspace at a time: db 65 files, 1892 passed; domain 112 files, 1562 passed; web 40 files, 466 passed (`demo-data.test.ts` passes on this fresh database).
- `pnpm lint` (whole repository): clean after two fixes. `pnpm typecheck`: 10 of 10.
- Unit tests: domain 2883, web 1270 and 1 skipped, contracts 343, db 163. `pnpm copy-lint`: clean.
- `pnpm build`: passed. `js-budget`: passed (the order page 216.3 kB of 223, Payment terms 197.9 of 208).
- `db:docs` and `machines:docs`: regenerated.
- Journeys, run here after the suites: `e2e/finance.spec.ts` on the three projects and the proforma print page gave 25 passed and 2 skipped (the print page is light only), with axe. The local screenshots were removed; **no Linux baseline is made**.

**Decisions:**
13. The failure is kept as two columns on `sales_orders` (written only by definers; no request role may update them), not a table of its own.
14. A cancelled order's waiting payments get a sixth state, `cancelled`. The paid check keeps an amount paid before the cancel.
15. The standard terms count as holding a payment before dispatch, so an order confirmed before FN1's deploy waits at dispatch until Accounts plan it. D2 is not built, so no order is dispatched before then.

## Review
Slice-reviewer, 27-11-2026, cloud session, on 4be92fcb (`git diff origin/main...feat/fn1-proformas`), Tier A. Run in the VM on the slot's Postgres (54331, migrated and seeded by the suite), through `heavy.sh`:
- `pnpm test:security`: db 63 files, 1815 passed (`finance`, `files`, `grants`, `role-entity-matrix` among them); domain 111 files, 1541 passed (`commands/finance` 21, `agent-refusals`, `reader-parity`); web 39 files, 461 passed. All green on a fresh database.
- Read against `origin/main` (05f7ce3b) and `origin/feat/j2-loans` (44a4ed60) for the merge points.

Not run: the journeys (`e2e/finance.spec.ts`: Accounts' payments and proforma, the Lead Converter's payments, the Executive's payment terms; `e2e/print.spec.ts`: the proforma print page), since this session cannot sign in; typecheck, lint, unit tests, `pnpm build` and `js-budget` (the builder reports them green). No Linux baseline or screenshot exists for the four new pictures, so no layout was reviewed from a picture; the markup was read instead.

| # | Severity | Finding | State |
|---|---|---|---|
| 1 | High, for the lead | **The PDF migrations drop Q1's `label_sheet` (confirmed by reading both).** `0242_fn1_proforma_pdf.sql` rebuilds `files_purpose_check` and `0243_fn1_proforma_pdf_rls.sql:9-36` redefines `app.file_purpose_grant()` from the lists before Q1. `main` already has Q1's `0241_q1_label_sheet_files.sql` and `0242_q1_labels_rls.sql` (#299, merged before this slice reported done), which add `label_sheet` to both. Renumbered after `main` as they stand, FN1's run last. Scenario: after the merge, a printed label sheet cannot be stored (a new `label_sheet` row fails `files_purpose_check`) and `app.file_purpose_grant('label_sheet', …)` answers null, so no one writes or reads one. The merge shows no conflict in the SQL. Fix at the merge: rebuild both from Q1's latest with `proforma_pdf` added, and the `files` row of DATABASE §6.10 with both purposes; `purposes.test.ts` (which compares the TypeScript list with the SQL) and `files.test.ts` should then pass with both. | open, for the lead |
| 2 | High, for the lead | **J2's `app.order_loan_gate()` refuses the platform (confirmed by reading J2's 0244:192-286).** Its first check and `v_operations` know only `inventory.dispatch.write`, `finance.payment.write`, `crm.account.read` and `crm.lead.read`. FN1's stand-in is made only where J2's is absent, so whichever merges second, J2's body is the one in the database. Scenario: an Executive publishes terms with a loan-gated step; every later confirmation's planning raises 42501, which the runner maps to `forbidden`, which the event worker never delivers again: the order has no milestones and finding 3 then lets it dispatch. The builder names this; `finance.test.ts` ("app.order_loan_gate() answers the platform planning milestones") fails until it is done, so CI holds it. Fix at the merge: add `or app.has_perm('finance.milestones.process:all')` to J2's first check and to `v_operations`, drop the stand-in block (0241 §8), and renumber against J2's 0243 to 0246. | open, for the lead |
| 3 | Medium | **An order whose planning fails can never be planned, and its dispatch is then not held (confirmed by reading).** `splitMilestoneAmounts()` (`plan-milestones.ts:120-126`) refuses with `milestone_amounts_exceed_total` whenever a terms' fixed amounts pass an order's total. The worker's `validation_failed` (and `forbidden`, finding 2) is final by the registry's contract, so the event is not delivered again, and Accounts' Plan payments hits the same refusal. `app.order_dispatch_payment_gate()` answers `clear` for a confirmed order with no milestones (0241 §11; db `finance.test.ts:435-436` asserts it). Scenario: RCREF publishes "Booking ₹50,000 fixed, then 60 % and 40 %" for commercial projects; a ₹30,000 order is confirmed; it has no payments, the tab shows only "This order has no payments planned yet", and D2's `depart` will let it leave with nothing paid. Fix: let a fixed step take at most what is left (later steps ₹0, the last the remainder), so every confirmed order plans; or have the gate answer `open` for a confirmed order with no milestones once FN1 is live (orders confirmed before it excepted by date). Add a test either way. | open |
| 4 | Medium | **A loan-gated milestone never falls due (plausible, design gap).** The loan answer is read once, at planning (`orderLoan()`, `milestones.ts:77-89`). Nothing subscribes to J2's loan events to move a held milestone `pending → due` (`fall_due`), and decision 6 leaves the other moves to other slices without naming one for the loan. Phase 5 §6.1 says it "stays pending until `app.order_loan_gate()` answers met", and FIN-01's criterion is that it waits for the loan state. Scenario: farmer pump terms "Advance 20 % on confirmation, waits for sanction"; the loan is applied at confirmation, so the advance is Waiting; the bank sanctions next week and the advance stays Waiting, so FN3's reminders (which chase due payments) never ask for it. No command-level test covers a loan holding a milestone either: the stand-in always answers "no loan", so only the pure `milestoneLoanAnswer()` test exercises it. Fix: at the merge with J2, a platform worker on J2's sanction and disbursal events that re-reads the gate and moves the held milestones through a definer, with a test on J2's real definer; or record the owner (FN3 or TC3) in phase5 §6.1 as a follow-up. | open, for the lead |
| 5 | Medium | **A cancelled proforma's PDF does not say it is cancelled, and the tab still offers it (confirmed by reading).** The PDF is rendered once, on issue (`print.document.requested` only in `finance.proforma.issue`). `app.attach_proforma_pdf()` (0243 §4) refuses a second file once `pdf_file_id` is set. So the template's "Cancelled" mark appears only if the cancel beats the render. `ProformaActions` (`order-payments-panel.tsx:185-222`) shows Open PDF for a cancelled proforma. Scenario: Accounts cancels a proforma issued to the wrong address; a salesperson opens it from the tab and forwards it; the customer pays against a withdrawn number that looks live. Fix: show Open PDF for issued proformas only (one line); or render again on `finance.proforma.cancelled` and let the definer replace the file of a cancelled proforma once. | open |
| 6 | Medium | **A cancelled order keeps its live proforma and its due payments (plausible).** `sales-order.ts:238-245` lets a confirmed order be cancelled; nothing in FN1 reacts to `sales.order.cancelled`. Scenario: an order is cancelled after its advance fell due and a proforma went out; the Payments tab still shows the advance Due and the proforma Issued, and FN3's reminders will chase it unless they filter by the order's state. Accounts can cancel the proforma by hand; the milestones have no state to leave to. Fix: a platform step on `sales.order.cancelled` that cancels the live proforma with a reason, and a note in phase5 §7.2 that FN3 reminds only for open orders; or record it as a follow-up. | open, for the lead |
| 7 | Low | **Two segment names differ from the rest of the app, one of them jargon (confirmed).** `en.json` `finance.terms.segments` says "Residential rooftop" and "Commercial EPC"; the two other `segment` blocks say "Home rooftop solar" and "Commercial solar projects". "EPC" is a term staff and customers do not use (`docs/08-design-system.md` §11). Fix: the same two words as elsewhere, and the journey's `selectOption({ label: 'Commercial EPC' })` with them. | open |
| 8 | Low | **`app.record_order_milestones()` checks the default terms' rows only by their sum (confirmed by reading 0241 §10).** With `p_template` null, `v_steps` is null and the row check is skipped: keys, labels, due rules, loan gates, and a row's `due` state with any `due_on`, are taken as sent. Only the two commands call it, so nothing reaches it today, but DATABASE §4.1 says "each row its step of the terms". Fix: say in DATABASE that the named default is the domain's alone, or pass the default steps in and check them alike. | open |
| 9 | Low | **The standard terms are also written into copy (confirmed).** `finance.terms.defaultTerms` says "half on confirmation and half before dispatch", while the steps live in `WORKSHOP_DEFAULTS.finance.milestoneSteps`, which the workshop answer (final-phase question 3) replaces; the sentence would then contradict the table under it. Their labels "Advance" and "Balance" are user-facing words outside `en.json` and copy-lint, stored on milestones and printed on the PDF. Fix: "orders follow the standard terms below", and note the labels in the design as workshop data. | open |
| 10 | Low | **Two tests restore shared rows only after their assertions (confirmed).** `finance.test.ts` (domain) 306-336 changes company 4's tax rates and 548-585 publishes dealer terms, each removed at the test's end. A failed assertion leaves them, and the later tests of the file plan from the wrong terms or rate, which hides the first failure. Fix: `try … finally`, or the cleanup in `afterEach`. | open |
| 11 | Low | **The order page hides the Payments tab on any failure (confirmed).** `orders/[entityId]/[orderId]/page.tsx` renders the panel only when `getOrderPayments` is ok. A reader without `finance.read` should not see it, but an internal error or a timeout also makes the tab vanish with no message. Fix: render `FailureMessage` unless the error is `forbidden`. | open |

**Found sound:**
- **No recomputed price or tax.** `finance.proforma.issue` copies the order's place of supply, totals and every line value. `proformas_insert` holds the totals, and `proforma_lines_insert` holds all 22 line values (`is not distinct from`), to the order's, in the issuing transaction (`p.created_at = now()`), by its issuer. The rate-change test proves a later rate leaves a reissued proforma equal to the order.
- **Gapless numbers.** The number is drawn by `nextDocumentNo()` in the issuing transaction after the live-proforma check; a refused issue (`proformas_order_live_unique` → `proforma_already_issued`) rolls the draw back. The 20-at-once test checks consecutive numbers and the sequence's end. A cancelled proforma keeps its number (`guard_proforma()`, column grants, never deleted).
- **Milestone sums.** `splitMilestoneAmounts()` works in paise, rounds half-up to the rupee as documents do, never passes the whole rupees left, and gives the last step the remainder; the definer refuses rows whose sum is not the order's `grand_total`. The property test covers 8,580 totals and shares.
- **`finance.read` scopes.** `app.order_finance_readable()` asks `scope_ok('finance.read', …)` over the lead's owner and team, or the dealer relationship for a dealer's order, only in the request's companies. Policies, the PDF's `files_proforma_pdf_read` and the dispatch gate all go through it. The generic `files_read` gives the PDF only at company scope or to its creator (the worker). Seed, SECURITY §3.2 and the matrix agree, and no agent holds it.
- **The bank envelope** is opened only in the render worker through the quote's `companyPrintOf()` path (`loadCompanyForPrint`, `openBankDetails`); `app.proforma_for_print()` and `app.attach_proforma_pdf()` require `files.process`.
- **Isolation and definers.** All four tables are forced RLS, deny on a null setting, and are in `ENTITY_TABLES` with fixture rows and matrix rules. `app_reader` is on every select policy and on the definers the reads call. Lines are scoped through their proforma. Every new definer checks its permission in its body, sets `search_path = ''` and revokes from `public` and `readonly_reporter`; `grants.test.ts` passes. The update triggers act on `app_user` only and the column grants limit what a request can touch; there is no write path around them.
- **Commands.** Each has denied, wrong-company and happy-path tests; `auditFields` match the `after` keys and are labelled; one `ctx.audit()` per changed aggregate (per milestone when planned); events are in the catalogue with ids, counts and versions, never an amount. The people-only commands are in the refusal sweep; the platform's planning holds only the platform-only `finance.milestones.process`, kept in `app.platform_only_permissions()` with 0222's nineteen; `useCommand` gives a new idempotency key after each save. Cost permissions are untouched.
- **Web.** Reads go through named `executeQuery()`, writes through `executeCommand()`; `/settings/payment-terms` uses `screenAccess(navRequires())`; client components import only types from `@shakti/contracts`; nothing connects at import time.
- **Planning races.** The hand plan and the platform race on `payment_milestones_order_seq_unique`, mapped to `milestones_already_planned`; a redelivery then answers `already_planned`. Concurrent publishes meet `payment_milestone_templates_version_unique` (`concurrent_change`).

**The lead's triage (27-11-2026):** fix all eleven in the one fix round.
- **First, take `main` in** (X4, Q1 and the day's documents; J2 if #300 has merged by then).
- **1:** rebuild `files_purpose_check` and `app.file_purpose_grant()` from `main`'s latest, which is Q1's 0241 and 0242: every purpose, `label_sheet` included, plus the proforma's.
- **2:** if J2 is on `main`, redefine `app.order_loan_gate()` from J2's latest with `finance.milestones.process:all` answering, and drop the stand-in. If J2 is not on `main`, keep the stand-in, say so in the report, and the lead does it at integration.
- **3:** a failed plan is recorded on the order with its reason, and Accounts is notified, so they can plan it by hand. The dispatch gate answers `open` for an order with no plan whose segment's terms hold anything before dispatch.
- **4:** the loan's events move a held milestone `pending → due` through `fall_due`. Subscribe to J2's `crm.loan.gates_released`, or its state events, with one line in the worker registry.
- **5:** cancelling re-renders the proforma's PDF with "Cancelled" across it. Allow the cancelled version's file. The tab marks it.
- **6:** on `sales.order.cancelled`, cancel the live proforma, and move its open milestones to a `cancelled` state, with a test.
- **7 to 11:** as the review says. For 7, use the app's own segment names. For 9, the copy reads the steps from the data, never restating them.
- **Findings 1 and 2 are high, so the reviewer re-checks the fix diff.**

### Re-check of the fix round (slice-reviewer, 28-11-2026, cloud session)
Read `git diff ba83573a..6bc83218`: the merge of `main` (efac0893) for the redefinitions, and the slice's own commits `efac0893..6bc83218`. Compared against `origin/main` at 05f7ce3b (still the latest; J2 is not on it) and `origin/feat/j2-loans` at 44a4ed60. Run in the VM on the slot's Postgres (54331, migrated and seeded by the suite), through `heavy.sh`:
- `pnpm test:security`: db 65 files, 1892 passed (`finance` 16, `files` 41, `grants`, `enum-sync`, `role-entity-matrix`); domain 112 files, 1562 passed (`commands/finance` 26, `agent-refusals`, `reader-parity`); web 40 files, 466 passed.

Not run: the journeys (`e2e/finance.spec.ts`: Accounts' payments and proforma, the Lead Converter's payments, the Executive's payment terms, now selecting "Commercial solar projects"; `e2e/print.spec.ts`: the proforma print page), since this session cannot sign in; typecheck, lint, unit tests, `pnpm build` and `js-budget` (the builder reports them green). No Linux baseline exists yet, so no layout was reviewed from a picture.

**The earlier findings:**

| # | Was | Now |
|---|---|---|
| 1 | High | **Fixed (confirmed).** `0245_fn1_proforma_pdf.sql` is Q1's `0241` list plus `proforma_pdf`. `0246` §1 is Q1's `0242` `app.file_purpose_grant()` with the one purpose added to `write` and `read`. Nothing else on `main` redefines either object after Q1. `app.platform_only_permissions()` (0244) is 0222's nineteen keys plus `finance.milestones.process`; 0223 only reads it. `notifications_type_check` and `notification_preferences_type_check` (0247) are 0228's lists plus `payments_not_planned`. `purposes.test.ts` and `files.test.ts` pass. |
| 2 | High, for the lead | **Open, for the lead at integration, as triaged (confirmed).** J2 is not on `main`. J2's `app.order_loan_gate()` at 44a4ed60 (`0244_j2_customer_loans_rls.sql:192-203`) still has no `finance.milestones.process` in its first check or in `v_operations`. FN1's stand-in is still made only where J2's function is absent. Now that finding 3 is fixed, the platform's refused plan is recorded as `forbidden`, Accounts are told, and the dispatch waits, so it is no longer lost. But `finance.milestone.refresh` reads the same gate, and with J2's body it is refused (`forbidden` is final), so a loan-held payment never falls due. The db test "app.order_loan_gate() answers the platform planning milestones" still fails CI until it is done. At the merge: J2's body plus the platform's permission, the stand-in block dropped (0244 §8), migrations renumbered after J2's 0243 to 0246, and finding 4's registry lines. |
| 3 | Medium | **Fixed (confirmed).** The plan runs in `ctx.savepoint()`, which drops its audit rows and events on rollback (`run-command.ts:479-490`). `app.record_order_milestone_failure()` records the failure. The `finance.milestones.plan_failed` event is in the catalogue, the registry, `EVENT_JOB_ROUTES` and `notifyInputOf`. `app.notice_finance_people()` tells the people who hold `finance.payment.write`. The gate answers `open` for an unplanned confirmed order, and a plan by hand clears the failure. Tested end to end in domain `finance.test.ts`. |
| 4 | Medium, for the lead | **Fixed in FN1; the subscription is open for the lead (confirmed).** `finance.milestone.refresh`, `app.order_waiting_milestones()` and `app.milestones_fall_due()` are there and tested, refused to a person and outside the company. J2's events (`crm.loan.sanctioned`, `.disbursed`, `.gates_released`) carry `salesOrderId`, as `handleOrderLoanMoved` reads. The three `EVENT_WORKERS` lines cannot exist until J2's types are in the catalogue. A loan that actually holds a payment is still covered only by the pure `milestoneLoanAnswer()` test; add one on J2's real definer at the merge. |
| 5 | Medium | **Fixed (confirmed), with a new low finding (N2).** The cancel emits `print.document.requested` version 2. The definer takes a later file for a cancelled proforma. `readOrderProformas` offers a cancelled proforma's PDF only once the copy printed after the cancel is attached. Tested in db and domain. |
| 6 | Medium | **Fixed (confirmed), with a new low finding (N1).** `sales.order.cancelled` is subscribed. `finance.order.settle_cancelled` (platform only) and `app.cancel_order_finance()` cancel the live proforma with the order's reason, and the waiting payments as `cancelled`. A repeat finds nothing. The phase5 §6.1 follow-up names FN3. |
| 7 | Low | **Fixed.** `en.json` and the journey use "Home rooftop solar" and "Commercial solar projects". |
| 8 | Low | **Fixed.** DATABASE §4.1 says the named default is the domain's alone, and what the definer checks. |
| 9 | Low | **Fixed.** The copy now reads "its orders follow the standard terms below". phase5 §10 records "Advance" and "Balance" as workshop data. |
| 10 | Low | **Fixed.** Both tests register their cleanup first with `onTestFinished`. |
| 11 | Low | **Fixed.** The order page shows `FailureMessage` for any failure but `forbidden`. |

**New in the fix round:**

| # | Severity | Finding | State |
|---|---|---|---|
| N1 | Low | **A cancelled order's payments are cancelled with one audit row on the order, none on each payment (confirmed by reading `order-followups.ts:80-91`).** `settleCancelledOrder` writes `{ milestonesCancelled: n }` on `sales_order`. Every other move of a payment (plan, waive, fall due) is audited on its own `payment_milestone` aggregate (AGENTS §5: one `ctx.audit()` per changed aggregate). So a payment's history ends at Due with no Cancelled entry. The proforma's audit row also leaves out the `cancelReason` its `auditFields` name. Scenario: Accounts open a part-paid advance of a cancelled order to see what happened to it, and its activity shows nothing after it fell due. Fix: have `app.cancel_order_finance()` answer the cancelled ids with their earlier states, audit each as `payment_milestone` `{ state: before } → { state: 'cancelled' }`, and add `cancelReason` to the proforma's `after`. | open |
| N2 | Low | **A cancelled proforma's PDF can be replaced by a live-looking copy, and a repeated first render fails (plausible; code path read end to end).** `app.attach_proforma_pdf()` (0248 §8) takes, for a cancelled proforma, any file whose `created_at` is at or after `cancelled_at`, any number of times (its comment says "once more"). The render worker loads the proforma before it renders, and records the file only after the upload (`render-job.ts:165-201`). Scenario: the issue's render loads the proforma while it is issued, the cancel commits, the cancel's render attaches its "Cancelled" copy, and then the first render records its file after the cancel. That file is attached over the cancelled copy, and the tab offers it, since its time is after the cancel. The reverse case: a redelivery of the first render after the reprint finds its file before the cancel. The attach answers `false`, the command raises `conflict`, which the queue retries, and it ends as a dead letter. Fix: tie the replacement to the cancel's render (a stored print version, or the file's purpose plus the proforma's state when it was printed) rather than the file's time. Treat re-attaching the proforma's earlier file as a no-op. Update the attach command's doc comment, which still says "no PDF yet or this one already". | open |
| N3 | Low | **A plan by the platform can race an order's cancel (plausible).** Neither `app.order_milestone_facts()` nor `app.record_order_milestones()` locks the order row. Scenario: an order is cancelled within a second of its confirmation. `sales.order.cancelled`'s worker runs `app.cancel_order_finance()` while `sales.order.confirmed`'s planning transaction is still open, and finds no payments. The planning then commits two `pending` payments on a cancelled order, which nothing cancels again. Fix: `select … for share` of the order row in `app.record_order_milestones()`, then re-read its state, so the cancel waits for the plan or the plan sees the cancel. | open |
| N4 | Low | **The activity log shows a `forbidden` plan failure as "You don't have access to this" (confirmed).** `paymentPlanFailure` is an `errorCode` field (`audit.ts:928`), which `activity-details.tsx:492` renders through `errors.*`, and `errors.forbidden` is the generic access sentence. Scenario: Accounts read the order's activity and see "Why the payments could not be planned: You don't have access to this. Ask your manager if you need it." about the platform's failure. Fix: a field kind that renders `finance.tab.planFailed.*` (or its own short values), not the error catalogue. | open |
| N5 | Low | **The gate assumes the standard terms hold a payment before dispatch (confirmed by reading 0248 §3).** With no company terms, `v_steps is null` answers `open`, whatever `WORKSHOP_DEFAULTS.finance.milestoneSteps` says. That is safe today, since the default's balance is before dispatch. But no test ties the SQL to the default, and the workshop answer may change it. Fix: a test that the default holds a `before_dispatch` step while the gate assumes so, or pass the default's answer in. DATABASE §4.1's rows for the gate and for `app.record_order_milestones()` also still name only 0244, though 0248 redefines both. | open |

**Found sound in the fix round:**
- **Definers (0248).** The five new definers and the two redefined ones each check their permission in the body, set `search_path = ''`, and revoke execute from `public` and `readonly_reporter`. Execute for `app_user` comes from 0000's default privileges, and `grants.test.ts` passes. The platform-only ones need `finance.milestones.process:all`, which only `system:workers` holds. `app.notice_finance_people()` goes through `app.require_notice_sender()` and `app.notice_recipient_ok()`. Every write is scoped to `app.entity_ids()`.
- **The failure columns.** A request cannot write them: the db test shows an Executive's update refused. The check pairs reason and time, and `enum-sync` covers it. `planFailure` shows only while the order has no payments.
- **Commands.** The two platform commands are refused to Accounts and to the worker outside the company. Each is idempotent on a repeat, with `auditWhen: 'changed'`, events from the catalogue (`version: 2` reprint, `plan_failed` with its reason only), and no amounts in payloads. Neither holds a person's permission, so the people-only refusal sweep needs no new input.
- **Copy.** The new strings are plain and in `en.json`, including the notice title, body and link to the order. The tab's failure sentence says what to do next.
- **Docs.** DATABASE §4.1 and §6.7 (sales_orders' two columns, the `cancelled` state), SECURITY's platform row, the phase5 §6.1 Built record and follow-up, and the regenerated `docs/data/` and `docs/state-machines/` match the code. The machine's new `cancel` move is marked `proposed`.

**Verdict:** both high findings are dealt with as triaged. Finding 1 is fixed. Finding 2 stays open for the lead at integration, together with finding 4's three registry lines and a loan-held test on J2's real definer. Nothing new is high. N1 to N5 are low follow-ups.

## Integration

### Integration prep (28-11-2026, cloud VM, worktree `fn1-proformas`, Postgres 54331; `integrate.sh` on 54340)
`main` at 994631ae (#305, the calling-hours fix; J2, TC1 and the axe title wait before it) taken in by the merge commit dcb96132, as [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice) says: `merge-union.py` on the lists, `merge-json.py` on `en.json` (no key changed on both sides), `merge-copylint.py`, the rest by hand; `pnpm install --offline --frozen-lockfile`; `renumber-migrations.mjs origin/main 33e408cd`; `pnpm db:generate` "No schema changes, nothing to migrate"; `pnpm db:docs` and `machines:docs`.

**Migrations:** FN1's six move after J2's 0246, with journal times after it: 0243 → 0247 `fn1_proformas`, 0244 → 0248 `fn1_proformas_rls`, 0245 → 0249 `fn1_proforma_pdf`, 0246 → 0250 `fn1_proforma_pdf_rls`, 0247 → 0251 `fn1_fix_round`, 0248 → 0252 `fn1_fix_round_rls`. DATABASE's FN1 rows cite the new numbers (17 lines); the code cites none.

**Every redefinition, against `main`'s latest:**

| Object | `main`'s latest | Result |
|---|---|---|
| `notifications_type_check`, `notification_preferences_type_check` | J2's 0245 (adds `loan_rejected`) | **Broken by the merge, fixed.** FN1's 0251 rebuilt both from 0228 with `payments_not_planned`, which would have dropped `loan_rejected`. Both now hold J2's list plus `payments_not_planned`; the schema's `NOTICE_TYPES` matches, and `enum-sync` passes. |
| `app.order_loan_gate()` | J2's 0244 | **Redefined (lead's item 1).** 0248 §8 is J2's body word for word, with one line added to `v_operations`: `or app.has_perm('finance.milestones.process:all')`, so the first check and the operations path answer the platform. The stand-in block is gone. Revoke and grant as J2's. DATABASE's J2 row names the platform and 0248, and the stand-in row is removed. |
| `files_purpose_check` | Q1's 0241 | Same: 0249 is Q1's list plus `proforma_pdf` (diffed). |
| `app.file_purpose_grant()` | Q1's 0242 | Same: 0250 is Q1's body plus `proforma_pdf` in write (`files.process:entity`) and read (`finance.read`) (diffed). |
| `app.platform_only_permissions()` | W2's 0222 (J2 does not touch it) | Same: 0248 is 0222's nineteen keys plus `finance.milestones.process` (diffed). |
| `app.next_document_no()` | 0201 | Not redefined by FN1; `finance.proforma.issue` calls it through `nextDocumentNo(ctx, …, 'proforma')`. Nothing on `main` changed it since. |
| `document_sequences_doc_type_check` | 0007 (`quote`, `sales_order`, `proforma`, `challan`, `purchase_order`) | Not redefined by FN1; `proforma` is in it. |
| Foreign keys | — | FN1 adds keys only on its own four tables; none on `main`'s tables is redefined. `sales_orders_payment_plan_failure_check` is FN1's own new check. |

**Shared lists:** a key used twice was searched for in every file both sides changed (merged lines counted against each parent): none. The union had put a duplicate `'app.order_loan_gate(uuid)'` in `grants.test.ts`'s `app_reader` list (J2's and FN1's lines); one is kept, in order. The catalogue and menu unions needed their closing braces between the two sides' entries.

**Hand merges:** the order page reads the order, J2's Loan tab and FN1's Payments tab at once and shows both (Loan first); `/orders` loads the `finance` and `loans` messages; the menu holds Lenders and Payment terms; the e2e seed runs both journeys' set-ups.

**The lead's three items:**
1. `app.order_loan_gate()` as above; the db test "app.order_loan_gate() answers the platform planning milestones" passes on J2's body.
2. `EVENT_WORKERS` subscribes `crm.loan.sanctioned`, `crm.loan.disbursed` and `crm.loan.gates_released` to `handleOrderLoanMoved` (`finance.milestone.refresh`); the three are `subscribed: true` in the catalogue and in `catalogue.test.ts`'s list. The publisher makes their URL groups (`evt-<type>`) itself.
3. Domain `finance.test.ts`: "holds a loan-gated payment while J2's loan gate holds the order, and brings it due once the loan is sanctioned": terms with a `sanctioned` gate on the advance, a loan applied through `crm.loan.create`, the platform's plan leaves the advance pending and a refresh brings nothing due; after `crm.loan.sanction` (its event names the order) the refresh brings exactly the advance due. Two comments that named the stand-in now name J2's gate.

**Fixed after the parts ran, as the merge broke them:** the new test's `expect.objectContaining` failed lint (`no-unsafe-assignment`; c9bc2f18). `js-budget` put `/admin/integrations` at 241.3 kB (budget 241) and `/calling` at 207.1 kB (207): each side's menu entry fitted alone, both together did not. Each was raised by 1 kB with the reason (9e422660); `/catalogue` measures 245.7 kB under its 246.

**`integrate.sh` in parts** (through `heavy.sh`, never the e2e step); parts 1 to 3 on c9bc2f18, part 4 on 9e422660 (only `js-budget.json` changed):
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)` (the first run, on dcb96132, failed lint on the one line above).
- `unit`: `=== INTEGRATION PARTIAL (unit)`. contracts 347, db 163, domain 2894, web 1283 (1 skipped), tokens 146, ui 107, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 (1 skipped).
- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 66 files, 1925 passed; domain 113 files, 1587 passed (`commands/finance` 27, `commands/loans` 22); web 40 files, 466 passed. `db:verify`: every migration is applied as it is on disk.
- `audit build jsbudget gitleaks`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)` (the first run failed `jsbudget` as above). The audit has nothing new, no page is over its budget, and gitleaks scanned 30 commits with no leaks.

**For the lead:** the journeys (`finance.spec.ts`, `print.spec.ts`, and J2's loan journeys beside them on the order page) and the Linux baselines were not run. The order page now shows both tabs, so its baselines change. `js-budget.json` is a checks file, so the pull request waits for the owner's `checks-ok`. The reviewer's N1 to N5 stay open as low follow-ups.

### Integration prep after J1 (28-11-2026, cloud VM, worktree `fn1-proformas`, Postgres 54331; `integrate.sh` on 54340)
`main` at eb0f3017 (#307 J1, with #306 F1 before it) taken in by the merge commit b2ea73a1, as [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice) says: `merge-union.py`-style unions on the lists, read hunk by hand; `merge-json.py` on `en.json` (one key changed on both sides, below); `merge-copylint.py`; the rest by hand; `pnpm install --offline --frozen-lockfile`; `renumber-migrations.mjs origin/main 1676a3b7`; `pnpm db:generate` "No schema changes, nothing to migrate"; `pnpm db:docs`; `machines:docs` (no change). `.env` took F1's four new keys, empty, from `.env.example`.

**Migrations:** FN1's six move after J1's 0259, with journal times after it: 0247 → 0260 `fn1_proformas`, 0248 → 0261 `fn1_proformas_rls`, 0249 → 0262 `fn1_proforma_pdf`, 0250 → 0263 `fn1_proforma_pdf_rls`, 0251 → 0264 `fn1_fix_round`, 0252 → 0265 `fn1_fix_round_rls`. DATABASE's FN1 rows cite the new numbers (18 lines; F1's 0247 rows untouched); 0265's three comments that cited FN1's sections by older numbers now cite 0261 and 0263.

**Every redefinition, against `main`'s latest:**

| Object | `main`'s latest | Result |
|---|---|---|
| `app.platform_only_permissions()` | J1's 0254 (0222's nineteen keys and `projects.draft`) | **Broken by the merge, fixed.** 0261 held 0222's nineteen plus `finance.milestones.process`, which would have dropped `projects.draft`. It now holds J1's twenty and FN1's key (diffed: the one added line). `PLATFORM_ONLY_PERMISSIONS`, the seeds and SECURITY list both. |
| `notifications_type_check`, `notification_preferences_type_check` | J1's 0258 (adds `project_order_cancelled`) | **Broken by the merge, fixed.** 0264 rebuilt both from J2's list with `payments_not_planned`, which would have dropped `project_order_cancelled`. Both now hold J1's list plus `payments_not_planned`; the schema's `NOTICE_TYPES` matches; `enum-sync` passes. |
| `app.order_loan_gate()` | J2's 0244 (neither J1 nor F1 touches it) | Same: 0261 is J2's body plus `or app.has_perm('finance.milestones.process:all')` (diffed). |
| `files_purpose_check` | Q1's 0241 | Same: 0262 is Q1's list plus `proforma_pdf` (diffed). |
| `app.file_purpose_grant()` | Q1's 0242 | Same: 0263 is Q1's body plus `proforma_pdf` in write and read (diffed). |
| `app.next_document_no()` | J1's 0254 (adds the `project` series) | Not redefined by FN1: J1's body keeps `when 'proforma' then 'finance.proforma.write:own'`, which `finance.proforma.issue` uses. |
| `document_sequences_doc_type_check` | J1's 0253 (`quote`, `sales_order`, `proforma`, `challan`, `purchase_order`, `project`) | Not redefined by FN1; `proforma` is in it. |
| Foreign keys | — | FN1's keys are only on its own four tables (to `sales_orders`, `sales_order_lines`, `files`, `entities`, `principals`); none on `main`'s tables is redefined, none points at an account. |

**Shared lists, keys used twice:**
- `errors.milestone_missing`: J1 (a project's step) and FN1 (a payment milestone) each added it with a different sentence; `merge-json.py` kept J1's. FN1's `finance.milestone.waive` now names its own reason, `payment_milestone_missing`, with FN1's sentence; J1's key keeps its own.
- `EVENT_WORKERS['sales.order.cancelled']`: J1's handler and FN1's came in as two keys of one object with no conflict marker. One handler now runs J1's project follow-up and FN1's finance follow-up, each whatever the other answered, and throws the first failure so the event is delivered again (both are safe to repeat), as `sales.order.confirmed` already did. `sales.order.confirmed` drafts J1's project first, then FN1's message and milestones.
- `catalogue.test.ts`'s subscribed list had `sales.order.cancelled` twice (caught by the unit part; 66702bea).
- The rest were searched (every file changed against `main`, each merged line counted against both parents; `en.json`, `copy-lint.config.json` and `js-budget.json` parsed for doubled keys; the audit field kinds, testing lists, seeds, grants test, menu ids and journey users): none. The catalogue and refusal-test unions needed closing braces between the two sides' entries; the menu holds Project steps, Payment terms, Lenders in that order; `/orders` loads `finance`, `loans` and `projects` messages; the order page shows J1's project link, J2's Loan tab and FN1's Payments tab.

**`integrate.sh` in parts** (through `heavy.sh`, never the e2e step):
- `install lint format copylint generated typecheck` on b2ea73a1: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- `unit`: first run `=== INTEGRATION FAILED` (the doubled `sales.order.cancelled` above); on 66702bea `=== INTEGRATION PARTIAL (unit)`. contracts 347, db 165, domain 2901, web 1288 (1 skipped), tokens 146, ui 107, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 (1 skipped), field 31.
- `security dbverify` on 66702bea: `=== INTEGRATION PARTIAL (security dbverify)`. db 69 files, 2047 passed; domain 116 files, 1625 passed; web 42 files, 500 passed. `db:verify`: every migration is applied as it is on disk.
- `audit build jsbudget gitleaks`: first run `=== INTEGRATION FAILED` (`js-budget`: `/catalogue` 246.1 kB over 246, `/admin/integrations` 242.1 kB over 242, with J1's two Projects entries, J2's Lenders and FN1's Payment terms in the shell together); each raised by 1 kB with its reason, and the reasons of `/calling` (207.4 kB of 208) and `/price-master` (247.6 kB of 248) name FN1's entry (e1938880). On e1938880 `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`: the audit has nothing new, every page (70) is within its budget, gitleaks scanned 33 commits with no leaks.
- `catalogue.test.ts` after its fix: eslint on `packages/contracts/src/events` and Prettier clean.

**Journeys and Linux baselines** (`e2e:snap` in the Linux image, each project on a fresh slot database by `fresh-db.sh shakti-pg-fn1-proformas 54331`, through `heavy.sh`; `--update-snapshots=changed`, then a fresh database and the run without updating):

| Project | Update run | Pictures written | Verify run |
|---|---|---|---|
| desktop-light | 248 passed | 12: 4 new, 8 remade | 248 passed, nothing changed |
| desktop-dark | 234 passed | 11: 3 new, 8 remade | 234 passed, nothing changed |
| phone | 234 passed | 7: 3 new, 4 remade | 234 passed, nothing changed |

Every picture was opened and each remade one measured against its old one:
- New (FN1's own screens, never made before): `finance.spec.ts`'s `finance-order-payments-accounts`, `finance-order-payments-converter` and `finance-payment-terms` in each project, and `print.spec.ts`'s `print-proforma` (desktop-light only).
- The menu (desktop only): `design`, `admin-agents`, `integration-health` and `settings-pipelines` change only in the menu's mask, 7,582 pixels at (8, 1462)–(231, 1496): the mask grows by the Payment terms entry.
- `orders.spec.ts`'s `order-page` (all three): FN1's Payments tab under the Loan tab ("This order's payments are planned when it is confirmed", no proforma); the page is 161 px (desktop) and 206 px (phone) taller.
- `notifications.spec.ts`'s `notification-settings` (all three): the row "An order's payments could not be planned" between J1's and J2's rows.
- `roles.spec.ts`'s `roles` (all three): the permission counts of the roles FN1 grants `finance.read`, each one higher (76 → 77, 43 → 44, 24 → 25, 20 → 21, 27 → 28).
- `targets.spec.ts`'s `home-executive` (all three): the Payment terms card among the Executive's settings cards, so Design preview moves to a new row.
Committed as "test(e2e): fn1-proformas's Linux baselines" (b6348cec desktop-light, 056d17e0 desktop-dark, 258fe896 phone).

**For the lead:**
- **The two `finance-order-payments-*` pictures show "Due on 28-11-2026" unmasked**: the advance falls due on the confirmation day, which is the run's day, and the column is plain text, not a `<time>` the mask covers. They pass today and will differ on any other day's CI run. This is the slice's, not the merge's, so it is not fixed here: either mask the Due on cell in `finance.spec.ts` (and remake those six pictures), or render the date as a `<time>`.
- `js-budget.json` changed again, so the pull request waits for the owner's `checks-ok`.
- The reviewer's N1 to N5 stay open as low follow-ups.

### Integration prep after H2 (28-11-2026, cloud VM, worktree `fn1-proformas`, Postgres 54331; `integrate.sh` on 54340)
`main` at 2cd02a14 (#308 H2, migrations 0260 to 0262) taken in by the merge commit 7207ff73, as [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice) says: `merge-union.py` on the lists (each hunk read by hand), `merge-json.py` on `en.json` (no key changed on both sides), `merge-copylint.py`, the rest by hand; the three pictures `order-page`, `roles` and `notification-settings` of each project taken from `main`; `pnpm install --offline --frozen-lockfile`; `renumber-migrations.mjs origin/main 16bcaa36`; `pnpm db:generate` "No schema changes, nothing to migrate"; `pnpm db:docs` (after the last edit of DATABASE) and `machines:docs`. `.env` took F1's four keys, empty, again from `.env.example`.

**Migrations:** FN1's six move after H2's 0262, with journal times after it: 0260 → 0263 `fn1_proformas`, 0261 → 0264 `fn1_proformas_rls`, 0262 → 0265 `fn1_proforma_pdf`, 0263 → 0266 `fn1_proforma_pdf_rls`, 0264 → 0267 `fn1_fix_round`, 0265 → 0268 `fn1_fix_round_rls`. DATABASE's FN1 rows cite the new numbers (18 lines; H2's 0260 and 0261 rows untouched); 0268's three comments now cite 0264 §10, 0264 §11 and 0266 §4.

**Every redefinition, against `main`'s latest:**

| Object | `main`'s latest | Result |
|---|---|---|
| `app.platform_only_permissions()` | H2's 0261 (J1's twenty keys and `inventory.reservations.process`) | **Broken by the merge, fixed.** 0264 held J1's twenty plus `finance.milestones.process`, which would have dropped H2's key. It now holds H2's twenty-one and FN1's key (diffed: the one added line). `PLATFORM_ONLY_PERMISSIONS`, the seeds, `system:workers` and SECURITY's list hold both. |
| `notifications_type_check`, `notification_preferences_type_check` | H2's 0262 (adds `reservation_expiring`) | **Broken by the merge, fixed.** 0267 rebuilt both from J1's list with `payments_not_planned`, which would have dropped `reservation_expiring`. Both now hold H2's list plus `payments_not_planned`; the schema's `NOTICE_TYPES` matches (the last snapshot too); `enum-sync` passes. |
| `app.order_loan_gate()` | J2's 0244 (H2 does not touch it) | Same: 0264 is J2's body plus `or app.has_perm('finance.milestones.process:all')` (diffed). |
| `files_purpose_check` | Q1's 0241 | Same: 0265 is Q1's list plus `proforma_pdf` (diffed). |
| `app.file_purpose_grant()` | Q1's 0242 | Same: 0266 is Q1's body plus `proforma_pdf` in write (`files.process:entity`) and read (`finance.read`) (diffed). |
| `app.next_document_no()` | J1's 0254 | Not redefined by FN1 or H2: J1's body keeps the `project` series and `when 'proforma' then 'finance.proforma.write:own'`. |
| `document_sequences_doc_type_check` | J1's 0253 | Not redefined by FN1 or H2; it holds `proforma` and `project`. |
| H2's other definers and triggers (`app.stock_move()`, `app.sales_order_lines_append_only()`, the reservation definers) | H2's 0261 | None is redefined by FN1. FN1's keys stay on its own four tables; H2's are on its two. |

**H2's `sales.order.confirm` and `sales.order.cancel`:** H2 changed both commands (reserving on confirm, releasing holds on cancel, in the command's transaction); FN1 changes neither and plans its milestones and cancels its proforma from the `sales.order.confirmed` and `sales.order.cancelled` events, so the two do not meet. H2 added no handler on either event, so `EVENT_WORKERS` keeps one `sales.order.confirmed` (J1, then FN1's message and milestones) and one `sales.order.cancelled` (J1 and FN1); H2's own entries (`inventory.stock.moved`, the three hold moves to the fill, `inventory.reservation.expiring` to the notices) sit beside FN1's loan moves. One place did meet: H2's `qty_backordered` on `sales_order_lines` broke typecheck, because the proforma read passed a proforma line to `toLineDto()` posed as an order line. `toLineDto()` now takes the priced columns the three line tables share, and the proforma read passes its line as it is (deeb0a5c). `finance.proforma.issue` copies the order's lines column by column, so `qty_backordered` never reaches a proforma line.

**Shared lists, keys used twice:** every file both sides changed was searched (each merged line counted against the file; `en.json`, `copy-lint.config.json` and `js-budget.json` parsed for doubled keys; the button alternation has 271 keys, none twice): none. The notice contract union needed its `.strict()` closing between FN1's and H2's entries; `grants.test.ts`'s `app_reader` list keeps its alphabetical order (`app.line_availability` before FN1's two `app.order_*`, `app.preview_availability` before `app.proforma_for_print`); the entity-matrix fixture's offsets do not clash (FN1's 0xa0 to 0xa4 against H2's 0x90 and 0x91). Hand merges: the order page reads the order, the Loan tab, H2's availability, holds and hubs and FN1's Payments tab at once, and shows H2's Stock column and holds with J2's Loan tab and FN1's Payments tab below; `/orders` loads `finance`, `holds`, `loans`, `orders`, `projects` and `quotes` messages; DATABASE's `sales_orders` row is FN1's and its `sales_order_lines` row H2's (each side changed one); SECURITY lists both platform-only keys and both rows of the workers' table.

**`integrate.sh` in parts** (through `heavy.sh`, never the e2e step), all on deeb0a5c:
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- `unit`: `=== INTEGRATION PARTIAL (unit)`. contracts 347, db 166, domain 2974, web 1293 (1 skipped), tokens 146, ui 107, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 (1 skipped), field 31.
- `security dbverify`: first run `=== INTEGRATION FAILED` on one H2 test outside the merge (below); the second run `=== INTEGRATION PARTIAL (security dbverify)`. db 70 files, 2073 passed; domain 120 files, 1661 passed; web 43 files, 506 passed. `db:verify`: every migration is applied as it is on disk.
- `audit build jsbudget gitleaks`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. The audit has nothing new (3 moderate, already decided), every page (70) is within its budget with no change to `js-budget.json` (`/orders/[entityId]/[orderId]` 218.8 kB of 223, `/catalogue` 246.3 of 247, `/admin/integrations` 242.3 of 243), gitleaks scanned 35 commits with no leaks.

**Journeys and Linux baselines** (`e2e:snap` in the Linux image, each project on a fresh slot database by `fresh-db.sh shakti-pg-fn1-proformas 54331`, through `heavy.sh`; `--update-snapshots=changed`, then a fresh database and the run without updating):

| Project | Update run | Pictures written | Verify run |
|---|---|---|---|
| desktop-light | 251 passed | 5 remade | 251 passed, nothing changed |
| desktop-dark | 237 passed | 5 remade | 237 passed, nothing changed |
| phone | 237 passed | 5 remade | 237 passed, nothing changed |

The same five in each project, each opened and measured against `main`'s (or FN1's) picture:
- `orders.spec.ts`'s `order-page` (`main`'s, with H2's Stock column): FN1's Payments tab under J2's Loan tab ("This order's payments are planned when it is confirmed", no proforma); 167 px taller on desktop, 206 px on phone.
- `notifications.spec.ts`'s `notification-settings` (`main`'s): FN1's row "An order's payments could not be planned" between J1's and J2's rows, under H2's "Stock held for an order is released soon".
- `roles.spec.ts`'s `roles` (`main`'s): the counts FN1's `finance.read` adds, as at the last prep (Executive 77, General Manager 44, Sales Team Lead 25, Lead Calling 20, Accounts 28).
- `finance.spec.ts`'s `finance-order-payments-accounts` (FN1's): H2's Stock column ("Out of stock", "0 held · 2 waiting · 0 dispatched") and its "Stock held for orders" section ("No stock is held"), since Accounts reads stock; 232 px taller on desktop, 376 px on phone.
- `finance.spec.ts`'s `finance-order-payments-converter` (FN1's): H2's Stock column, status only (the converter does not read stock).
No menu picture changed: H2 added no menu entry. Committed as "test(e2e): fn1-proformas's Linux baselines" (c2856301 desktop-light, 9095c3b7 desktop-dark, 6134bef7 phone).

**For the lead:**
- **H2's `reservations.test.ts` is flaky on `main`, outside the merge.** "sales.order.confirm reserves › free stock, the PIN code's hub first…" failed the first security run: the panel line's two holds came back as `[binA, 2]`, `[otherBin, 3]`. `reservationsOf()` (`packages/domain/tests/stock/reservation-fixture.ts`) orders by `created_at, id`; both rows come from one transaction, so they share `created_at`, and `app.uuid_v7()` fills the bits after the millisecond at random, so two ids of the same millisecond sort either way ([slice-integration §10](../../runbooks/slice-integration.md#10-lessons), C5's lesson). It passed on the second run. Not fixed here, as it is H2's: the test should compare the holds as a set, or the helper order by a column that tells them apart. A follow-up for `main`.
- The "Due on 28-11-2026" cell of the two `finance-order-payments-*` pictures is still unmasked (the last prep's note); these pictures were remade today, so they fail on any other day's CI run until the cell is masked or rendered as a `<time>`.
- `js-budget.json` is unchanged by this prep, but the branch still carries the earlier preps' budget changes, so the pull request waits for the owner's `checks-ok`.
- The reviewer's N1 to N5 stay open as low follow-ups.

### 28-11-2026, the lead (cloud VM, worktree `fn1-proformas`, Postgres 54331): after the prep after H2
- `773571d0`: the payment's due date is a `<time>` element, so the payment pictures are masked there (they held the day they were made); H2's PIN-hub reservation test compares its two rows as a set (they come from one transaction; the prep's first security run failed on it). Typecheck of domain and web and ESLint on both files clean; the domain security suite passed twice whole after the change. A third run failed only in `inventory.test.ts`'s hub cases on this aged slot database (the known hub-pairing follow-up: the audit insert passes Postgres's parameter limit), not on a fresh one.
- Build again, then `finance.spec.ts` per project on fresh databases, update then verify: 21 passed each in desktop-light, desktop-dark and phone. The two `finance-order-payments-*` pictures remade in each project, the due date masked (opened and checked).
