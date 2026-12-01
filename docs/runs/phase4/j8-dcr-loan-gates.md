# J8 DCR/ALMM and loan gates on dispatch (Phase 4, wave 3)

| | |
|---|---|
| Branch | `feat/j8-dcr-loan-gates` on GitHub, from `main` `31e56c06` (the brief only); the lead takes `main` into it once D2 and J4 have merged, before the build lane opens |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the dispatch gate on a regulated subsidy (PRJ-02) and on a customer's loan (CRM-08), on every path, with definers redefined over D2's and J4's |
| Usage | brief drafted 01-12-2026 14:30 UTC in the lead's cloud VM (a brief lane, worktree on Postgres 54333), Opus 5.5 at high |
| State | briefed (the lead read it 01-12-2026: every point marked lead to confirm is confirmed) |
| Next step | the build lane opens once D2 and J4 have merged and the cap allows; the builder takes main in by a merge commit first |

## Brief
Build [phase4 §8.1](../../03-roadmap-appendix/phase4.md#81-j8-dcralmm-and-loan-gates-on-dispatch) as written, with question 5 (a): the item's DCR flag and ALMM reference (C5) say a model qualifies, the serial carries its DCR certificate number, typed or scanned at receipt, and a subsidy project's material is refused at dispatch and at `material.delivered` for a serial missing either. Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). The acceptance is PRD PRJ-02's first criterion ("a dispatch to a subsidy project with a serial that is not DCR-valid is refused") and CRM-08's first ("a gated dispatch … cannot be released until the loan reaches the configured state"), each by every path. Points the design leaves to you, settled here:

**What it needs on `main` before the build:**
- **J2** (merged, #300): `app.order_loan_gate(order)` and `orderLoanGate()` in `packages/domain/src/queries/crm/loans.ts`, the one answer the dispatch guard reads; the loan commands and the waiver `crm.loan.gates.waive`.
- **D2** (queued, `feat/d2-dispatch`, fourth in the merge order): the dispatch tables, `app.dispatch_gate()` and `app.dispatch_depart()`, the machine's `loanGate` and `dcrSerials` guards, and `dispatchRecord()` in `dispatch-shared.ts`, which passes `loanGateRequired: false`, `dcrSerialsRequired: false` under a comment naming J8; the dispatch sheet.
- **J4** (queued, `feat/j4-subsidy`, tenth): `projects.subsidy.material.deliver` with its order-line check `modulesAreDcr()` in `subsidy-flow.ts`, `app.subsidy_module_lines()`, and the guard `app.subsidy_applications_guard()` whose `material>installation` branch checks the order's modules (J4's fix round, finding 2).

Build nothing until both D2 and J4 are on `main`. C5 (`items.is_dcr`, `items.almm_ref`), H1 (`serials`, with the unused `dcr_validated_at`) and U2 (goods receipt, the receive screen, the scan field) are merged.

1. **The certificate on the serial.**
   - A new nullable column `serials.dcr_certificate_no`, with a check: trimmed, 1 to 80 characters, no line break (lead to confirm). It carries no format of the client's: none is given.
   - It is not unique. A manufacturer's DCR certificate usually covers a batch of modules, so many serials share one number (lead to confirm).
   - Only a serial of a DCR item (`items.is_dcr`) carries one. A number for any other serial is refused, `dcr_certificate_not_dcr_item`.
   - No request role updates `serials` (H1's grants stay). Two definers write the column, each checking its permission and the serial's company in its body, with `search_path = ''`, revoked from `public` and `readonly_reporter`, and listed in DATABASE §4.1:
     - `app.serial_dcr_receipt(receipt, certificates jsonb)`: `procurement.grn.write:entity`, for a posted receipt the caller received, and only for serials of that receipt that have no number yet.
     - `app.serial_dcr_set(entity, serials uuid[], number, reason)`: `inventory.stock.adjust:entity`, up to 200 serials of the company at once, in any state, audited with each serial's number before and after.
   - A number is never cleared, only replaced (lead to confirm). Because of that, a change racing a departure cannot turn a valid serial into an invalid one.
   - `dcr_validated_at` (H1's column, unused until now) is stamped on each solar module serial that a DCR-required dispatch takes out, at its departure, by the depart definer (point 6). It records when the gate passed it (lead to confirm).
2. **At receipt** (U2's receive screen and `procurement.grn.post`, one block each, under a comment naming J8):
   - `GoodsReceiptLineInput` gains an optional `dcrCertificateNo`, refused on a line whose item is not DCR.
   - `PurchaseOrderLineDto` gains `isDcr`, so the screen shows the field only for a DCR item's line.
   - The number applies to every serial of that line. A serial whose number differs is corrected afterwards (point 3) (lead to confirm one number per line rather than one per serial).
   - The field is typed or scanned through U2's scan field. It is optional: a receipt is never held for a certificate that arrives later, because the gate catches a serial without one (lead to confirm).
   - The command calls `app.serial_dcr_receipt()` after `app.goods_receipt_post()`, in the same transaction. `app.goods_receipt_post()` is not redefined.
3. **The correction:** `inventory.serial.dcr_certificate.set`.
   - Grant: `inventory.stock.adjust`, `minScope` entity, people only.
   - Input: `{ entityId, serialIds (1 to 200), certificateNo, reason }`, strict.
   - Audited per serial, with the number before and after. The certificate number is kept whole in the audit as a reference (`unmaskedFields`), as J4's portal numbers are (lead to confirm).
   - No event (lead to confirm).
   - It has its denied, wrong-company, agent and happy-path tests, and joins the agent refusal sweep.
4. **The check, as a pure function** (deterministic core): `dcrSerialCheck()` in `packages/domain/src/sizing/dcr-serials.ts`, beside `dcrRule()`, with its unit tests.
   - Input: the scheme, and the solar module lines, each with the item's DCR flag, ALMM reference and serial tracking, and its serials with their certificate numbers.
   - It answers `required` (the scheme is in `WORKSHOP_DEFAULTS.sizing.dcrSchemes`) and a list of problems, each a reason with its item and serial.
   - Every solar module line must pass, not only those of a DCR item (lead to confirm). PRJ-02 refuses "a serial that is not DCR-valid", and a non-DCR panel can never be one. The reasons:
     - `dcr_module_not_dcr`: the item has no DCR flag;
     - `dcr_almm_missing`: the item has no ALMM reference;
     - `dcr_module_untracked`: the item is not serial-tracked, so no serial can carry a certificate (C5 allows an untracked module);
     - `dcr_certificate_missing`: a serial has no certificate number.
   - Lines of other categories are not checked.
   - The definers of points 5 to 7 apply the same rules in SQL. A test runs both over the same cases and expects the same answers.
5. **When a dispatch needs DCR serials** (`dcrSerialsRequired`):
   - It needs them when its order's live project (`projects_sales_order_live_unique`) has a scheme in the DCR schemes.
   - With no live project, the order's quote's scheme decides (`quotes.scheme`), so a PM-KUSUM order with no site still needs them (lead to confirm; the design names only the project).
   - A transfer never needs them. A delivery and a customer's collection both do (lead to confirm the collection).
   - `app.dcr_schemes()` mirrors `WORKSHOP_DEFAULTS.sizing.dcrSchemes`, and a test holds them equal, as D2's `app.dispatch_eway_threshold()` does.
   - **What is checked:** the solar module lines the dispatch has picked and not put back (`dispatch_picks` with no put-back movement), and their serials.
6. **The gate on `depart`, on every path:**
   - **In the definer.** Redefine `app.dispatch_gate()` from `main`'s latest body when you build (D2's last redefinition, its cost migration). After the e-way bill and payment checks, in the machine's order (`allOf(ewayGate, paymentGate, loanGate, dcrSerials)`), add:
     - **The loan:** `app.order_loan_gate(order)` for a delivery or a collection.
       - `dispatch` `pending` refuses with `loan_gate_pending`, or with `loan_rejected` when its `reason` says so (both are in `errors.*` already).
       - `none` and `met` pass.
       - A null answer (an order the caller cannot see) refuses `loan_gate_pending`, so the gate fails closed.
     - **The panels:** where point 5 requires it, any problem refuses with `dcr_serials_unvalidated`.
   - **The stamp.** Redefine `app.dispatch_depart()` from `main`'s latest body with one line that stamps `dcr_validated_at` (point 1) after the gate passes.
   - Do not change the e-way bill, payment, pick or issue logic. A test holds that D2's own gate cases still pass.
   - **In the machine.** Replace D2's placeholders in `dispatchRecord()` (one block under a comment naming J8, `dispatch-shared.ts`) with facts read by J8's `dispatchGateFacts(ctx, dispatch)`, which calls `app.order_loan_gate()` and the problems definer (point 7).
     - Remove the "until J8" comments from the machine and `dispatch-shared.ts`.
     - Run `machines:docs`.
   - **A refusal names what to fix:** `details` carries the problems' reasons and serial numbers, and never a value, an amount or the lender. The sentence stays the catalogue's.
7. **The read for the sheet:** `app.dispatch_dcr_problems(dispatch)` returns the item, serial, serial number and reason for each problem, and whether DCR is required.
   - It answers a caller who reads the dispatch (`inventory.stock.read:entity` or `inventory.dispatch.write:entity`, for the dispatch's company) on `app_user` and `app_reader`, and the gate uses it too.
   - `readDispatchGates(entityId, dispatchId)` runs through `executeQuery()` on both pools, with its `reader-parity` entry, and answers a strict DTO:
     - the loan gate's `dispatch` answer and the loan's state only, with no amount, lender or reference (lead to confirm);
     - whether panels are checked;
     - the problems.
8. **The project's `material.delivered`** reads the same check over the order's module serials on its departed and delivered dispatches (`in_transit`, `delivered`).
   - At least one module serial must have gone out (`dcr_serials_none`, lead to confirm). Every one must pass.
   - J4's order-line check (`modulesAreDcr()`) stays. The serial check is added beside it:
     - **In the command:** one block in J4's `subsidy-flow.ts` feeds `dcrSerialsValidated` from J8's `projectDcrProblems()`. A refusal answers `dcr_serials_unvalidated`.
     - **In the guard:** redefine `app.subsidy_applications_guard()` from J4's latest body, with one block in its `material>installation` branch calling `app.project_dcr_problems(project)` (constraint `dcr_serials_unvalidated`). A direct update of the stage is refused too.
   - `app.project_dcr_problems(project)` answers a reader of the project, as `app.subsidy_module_lines()` does: `projects.read` for the company, or `own` through `app.project_is_mine()`.
   - Remove J4's "until J8" comments and run `machines:docs`.
9. **Screens:** no new page and no menu entry (lead to confirm).
   - **The dispatch sheet:** a Gates section, J8's `components/dispatch/dispatch-gates.tsx`, rendered by one line in D2's `dispatch-sheet.tsx`.
     - **Loan:** "Waits for the customer's loan", met, or no loan, with a link to the order's Loan section for a reader of the order.
     - **Panels:** whether they are checked, and each serial or item with a problem and its reason in plain words.
     - **Record certificate number:** for holders of `inventory.stock.adjust`. It applies one number to chosen listed serials, with a reason, through point 3's command.
     - Send off stays offered. Its refusal shows the catalogue's sentence.
   - **The serial page** `/inventory/serials/[id]`: for a DCR item's serial, the certificate number (or "Not recorded yet"), the item's ALMM reference and when it was validated; Change for `inventory.stock.adjust`.
     - `SerialDto` gains `dcrCertificateNo`, `almmRef` and `dcrValidatedAt`, by addition. One block each goes in H1's serial query and `serial-screen.tsx`.
   - **The receive screen:** the field of point 2.
   - **J4's Subsidy tab:** no change beyond the refusal's sentence. Material delivered refused shows `errors.dcr_serials_unvalidated` (lead to confirm no list there).
   - Every word is in `en.json` under the copy lint. Measure the dispatch sheet and serial page budgets in `js-budget.json`.
10. **Journeys:** `apps/web/e2e/dispatch-gates.spec.ts`, with its own seed `apps/web/e2e/setup/dispatch-gates.ts`, wired in `seed.ts`. Its orders, projects and serials use numbers no other seed uses. Axe and light, dark and phone snapshots, with every date masked:
    - **The loan:** the Inventory Manager is refused Send off on an order whose loan waits for payout. The General Manager records the payout on the order's Loan section, and the dispatch then leaves.
    - **The panels:** a PM Surya Ghar project's dispatch lists a panel serial with no certificate number, and Send off is refused. The Inventory Manager records the number from the Gates section, and the dispatch leaves. The Project Manager then records Material delivered.
    - **The receipt:** the Inventory Manager receives DCR panels with a certificate number, and the serial page shows it.
11. **`EXPLAIN (ANALYZE)`** in `packages/domain/tests/spike/dcr-gates-explain.ts`, under the policies, as the Inventory Manager and the Project Manager:
    - `app.dispatch_dcr_problems()` over a dispatch of 200 module serials;
    - `app.project_dcr_problems()` over an order with 20 dispatches;
    - `readDispatchGates()`.
12. **Documents:**
    - DATABASE: the `serials` row and §4.1, with the definers and the redefinitions;
    - SECURITY: the two gates on every path, and who writes the certificate;
    - the design's Built record under §8.1;
    - the PRD trace for PRJ-02 and CRM-08;
    - `docs/state-machines` and `docs/data`, regenerated.

**Early check (Tier A):** once the column, the definers, the redefined gate, depart and subsidy guard, the pure check, the commands and their tests are committed, write a short report and push `report: j8-dcr-loan-gates early check`, then stop. The tests to commit first:
- `packages/domain/src/sizing/dcr-serials.test.ts`: each reason; a scheme that needs no DCR; a mixed dispatch; the SQL definer answering the same cases.
- `packages/db/tests/security/dcr-loan-gates.test.ts`:
  - **Writes:** no request role updates `serials.dcr_certificate_no` on either pool.
  - **`app.serial_dcr_set()`** needs `inventory.stock.adjust`. It refuses another company, a non-DCR item's serial and a blank number.
  - **`app.serial_dcr_receipt()`** takes only the caller's own receipt, and only serials without a number.
  - **The loan, by a direct call of `app.dispatch_gate()`:** a loan-gated dispatch is refused while the loan is applied or sanctioned (gate `disbursed`) and after a turn-down (`loan_rejected`). It passes after the payout, and after the waiver.
  - **The panels, by a direct call:** refused for each of the four reasons, and passing once all are met. A transfer and a non-DCR project pass. An order with no live project falls back to its quote's scheme.
  - **The reads:** `app.dispatch_dcr_problems()` answers only the dispatch's readers, and `app.project_dcr_problems()` only the project's.
  - **The guard:** a direct `material>installation` update with a serial missing its number is refused.
  - **Parity:** `app.dcr_schemes()` equals `WORKSHOP_DEFAULTS.sizing.dcrSchemes`.
- `packages/domain/tests/commands/dcr-loan-gates.test.ts`:
  - **Departure by the command:** refused for a pending and a turned-down loan, passing after payout and after the waiver; refused for a serial without its certificate, and passing once it is recorded, with `dcr_validated_at` stamped.
  - **D2's cases** still pass: the e-way bill and payment gates hold, and a transfer departs.
  - **`projects.subsidy.material.deliver`:** refused with no module serial gone out, and with one missing its number; passing once every one is valid.
  - **The receipt:** it records the number on a DCR line's serials and refuses one on a non-DCR line.
  - **`inventory.serial.dcr_certificate.set`:** denied, wrong company, agent, and the happy path, with the audit before and after.

Files owned:
- the J8 migrations;
- `packages/contracts/src/inventory/dcr.ts`;
- `packages/domain/src/sizing/dcr-serials.ts` and its test;
- `packages/domain/src/commands/inventory/serial-dcr.ts`;
- `packages/domain/src/queries/inventory/dispatch-gates.ts`;
- `apps/web/src/actions/dispatch-gates.ts`;
- `apps/web/src/components/dispatch/dispatch-gates.tsx` and `apps/web/src/components/inventory/serial-dcr.tsx`;
- `apps/web/e2e/dispatch-gates.spec.ts` and `apps/web/e2e/setup/dispatch-gates.ts`;
- `packages/domain/tests/spike/dcr-gates-explain.ts` and the two suites above.

One block each, under a comment naming J8, in:
- D2's `dispatch-shared.ts` (the facts) and `dispatch-sheet.tsx` (the render line);
- J4's `subsidy-flow.ts` (the serial check);
- U2's `receipts.ts`, its contract in `procurement/orders.ts` and `receive-screen.tsx`;
- H1's `SerialDto`, `getSerial()` and `serial-screen.tsx`.

Do not touch:
- **D2's dispatch:** the tables, the e-way bill and payment gates, picking, issue, cancel, the challan and the e-way watch. `app.dispatch_gate()` and `app.dispatch_depart()` change only by the blocks of point 6.
- **J2's loans:** `app.order_loan_gate()`, the loan machine and its commands (read only).
- **J4's subsidy rules:** the gates, the sanctioned-load lock and `app.subsidy_module_lines()`. The guard changes only by point 8's block.
- **The ledger and stock:** `app.stock_move()`, `app.goods_receipt_post()`, reservations (H2) and stock counts (H3).
- **The catalogue:** C5's DCR flag and ALMM reference, and the item form.
- **Other slices' work:** J10's DISCOM pack, which prints the certificate itself once J8 is on `main`; R3's warranty replacement (a replacement panel for a subsidy project is not checked here, a named follow-up); F3's `inventory.dispatch.arrive`.

Review checklist:
- a dispatch to a DCR project with a serial that is not DCR-valid is refused by the screen, the command, a direct `app.dispatch_gate()` or `app.dispatch_depart()` call, and the agent sweep;
- a loan-gated dispatch waits for its loan's state, a turned-down loan holds it until replaced or waived, and the gate fails closed on a null answer;
- `material.delivered` refuses the same serials on every path, the guard included;
- `app.dispatch_gate()`, `app.dispatch_depart()` and `app.subsidy_applications_guard()` carry every line of `main`'s latest bodies;
- only the two definers write the certificate, each with its grant and company;
- `app.dcr_schemes()` equals the workshop default;
- no amount, lender or reference in any gate DTO, refusal detail, audit value or event;
- D2's and J4's own tests still pass unchanged.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead.
  - Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules.
  - This file is your brief. [The Phase 4 design](../../03-roadmap-appendix/phase4.md) (§1, §2, §3, §4, §5, §10, §13, §14 and your slice's section) is its source.
  - `CLAUDE.md` calls every session the lead; that does not apply to you.
  - Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`).
  - Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there.
  - Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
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

  Run your journeys after `pnpm --filter web e2e:seed`. If sign-in fails on your seat, run them up to the sign-in and say in the report which were not run. The seat's integration prep makes the Linux baselines.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: j8-dcr-loan-gates <stage>` and push.
  - The stages are `early check`, `done`, `fixes` and `blocked`.
  - The lead reads only the branch.
- **Questions:** nobody answers in the session.
  - For a minor gap, take the reasonable call, record it under "Assumptions" and continue.
  - When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: j8-dcr-loan-gates blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last when your build lane opens (0304 on 01-12-2026; D2, J4 and the slices queued between them add more). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the queue of 01-12-2026, STATUS's In progress, in merge order):** F4 attendance and expenses, J6 QC and labour cost lines, TC3 payment reconciliation, D2 dispatch, TC4 connector updates, J9 visit booking, HP1 help and guides, AU1 agent autonomy, DP1 privacy rights, J4 subsidy, J7 WhatsApp documents and SR1 part two, with the `@sparticuz/chromium` 158 pull request.
- **This slice waits for two of them:** D2 and J4 must be on `main` before the build lane opens.
- **The rest merge while you build,** so `main` moves under you.
- **Built beside you in wave 3:** J10 DISCOM packs (it prints your certificate number once J8 is on `main`) and F3 field jobs (it adds `inventory.dispatch.arrive` to D2's machine), with H4 the inventory home.
- **Redefinitions:** whoever merges second carries the other's lines in `app.dispatch_gate()`, `app.dispatch_depart()` and the dispatch machine.
- Touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are:
- `en.json`, `WORKSHOP_DEFAULTS` and `nav.ts`;
- the permission catalogue and seed;
- the event catalogue and worker registry, and `MACHINES_IN_USE`;
- the file purposes and the print registry;
- the testing lists and the retention list;
- `turbo.json` and `.env.example`.

## Report

## Review
