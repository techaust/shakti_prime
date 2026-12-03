# J8 DCR/ALMM and loan gates on dispatch (Phase 4, wave 3)

| | |
|---|---|
| Branch | `feat/j8-dcr-loan-gates` on GitHub, from `main` `31e56c06` (the brief only); the lead takes `main` into it once D2 and J4 have merged, before the build lane opens |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the dispatch gate on a regulated subsidy (PRJ-02) and on a customer's loan (CRM-08), on every path, with definers redefined over D2's and J4's |
| Usage | brief drafted 01-12-2026 14:30 UTC in the lead's cloud VM (a brief lane, worktree on Postgres 54333), Opus 5.5 at high; build lane one 02-12-2026 in the lead's cloud VM (worktree `/home/user/shakti-wt/j8-dcr-loan-gates`, Postgres 54333, app 3033), Opus 5.5 at high, to the early check; build lane two 02-12-2026 (lane 354, the same worktree, its database migrated and seeded afresh), Opus 5.5 at high, to done |
| State | prepped 02-12-2026 against `main` `e8073244f`: migrations 0345 and 0346, every `integrate.sh` part green, Linux baselines made and verified in all three projects |
| Next step | the lead's integration and pull request; see the prep's notes for the lead (D2's dispatch-list picture) |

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

### Early check, 02-12-2026, the lead's cloud VM (worktree on Postgres 54333)
Skills loaded: `add-command`, `add-table`. `main` (`dc34ceeb5`, J4 #357, D2 and J2 on it) was taken in by a merge commit first.

**Built**
- Schema: `serials.dcr_certificate_no` with `serials_dcr_certificate_no_check` (trimmed, 1 to 80 characters, no control character, so no line break) in `packages/db/src/schema/stock.ts`; migrations `0341_j8_dcr_certificate.sql` (generated) and `0342_j8_dcr_loan_gates_rls.sql` (custom).
- The custom migration:
  - `app.serials_dcr_certificate_guard()` (trigger): a number is never cleared (`dcr_certificate_kept`) and only a DCR item's serial carries one (`dcr_certificate_not_dcr_item`), whoever writes, the owner included.
  - `app.dcr_schemes()` (constant, `app_user` and `app_reader`); `app.dcr_serial_check(scheme, lines)`, `dcrSerialCheck()` in SQL over a JSON list of lines; internal helpers `app.dcr_pick_lines()`, `app.dcr_dispatch_scheme()` (live project, else the order's quote, `none` for a transfer), `app.dcr_dispatch_check()`, `app.dcr_project_check()`, `app.dcr_named()`, `app.dcr_dispatch_stamp()`, `app.dcr_refuse()`, none executable by a request role.
  - Reads: `app.dispatch_dcr_problems(dispatch)` (`inventory.stock.read:entity` or `inventory.dispatch.write:entity`, null for a dispatch not seen) and `app.project_dcr_problems(project)` (as `app.subsidy_module_lines()`), both on `app_user` and `app_reader`.
  - Writers: `app.serial_dcr_receipt(receipt, certificates)` (`procurement.grn.write`, a person, a posted receipt the caller received, serials still without a number) and `app.serial_dcr_set(entity, serials, number, reason)` (`inventory.stock.adjust`, a person, the company in the request, 1 to 200 serials of DCR items, answers each change with its number before).
  - Redefinitions from `main`'s latest bodies, every line kept: `app.dispatch_gate()` (0316's body plus the loan and DCR block after the payment check), `app.dispatch_depart()` (0306's body plus one `perform app.dcr_dispatch_stamp(v_d)` after the gate), `app.subsidy_applications_guard()` (0340's body plus one block in `material>installation`, and its "until J8" comment reworded).
- Contracts: `packages/contracts/src/inventory/dcr.ts` (certificate shape, reasons, `DISPATCH_GATE_REFUSALS`, `DcrProblemDto`, `DcrProblemsDto`, `DispatchGatesDto`, `ReadDispatchGatesInput`, `SetSerialDcrCertificateInput`, `SerialDcrCertificateSetDto`); `GoodsReceiptLineInput.dcrCertificateNo` (one block in `procurement/orders.ts`).
- Domain:
  - `packages/domain/src/sizing/dcr-serials.ts`: `dcrSerialCheck()`, exported from `sizing/index.ts`.
  - `packages/domain/src/queries/inventory/dispatch-gates.ts`: `dispatchGateFacts()`, `projectDcrProblems()` and `readDispatchGates()` (both pools, its `reader-parity` entry added).
  - `packages/domain/src/commands/inventory/serial-dcr.ts`: `inventory.serial.dcr_certificate.set` (people only, `unmaskedFields: ['certificateNo']`, one audit row per serial changed with the number before and after, no event) and `recordReceiptCertificates()` for the receipt; registered, exported from the domain index, in the agent sweep's people-only inputs, its Activity log name and `dcrCertificateNo` label added.
  - The dispatch machine: `loanGate` answers `loan_rejected` after a turn-down (`loanRejected`), `dcrSerials` carries the problems in its details; the "until J8" comments are gone. `dispatchRecord()` reads the gates from `dispatchGateFacts()` (one block in `dispatch-shared.ts`) and holds the dispatch when they were not read; the definers' J8 refusals map to their reasons with the problems' reason, item and serial number only.
  - `projects.subsidy.material.deliver`: one block in `subsidy-flow.ts` feeds `dcrSerialsValidated` from `projectDcrProblems()` after J4's order-line check; a refusal answers `dcr_serials_unvalidated` with the problems; J4's "until J8" comments and the Surya Ghar machine's note reworded.
  - `procurement.grn.post`: one block calling `recordReceiptCertificates()` after `app.goods_receipt_post()`; a number on a line that is not DCR is refused (`dcr_certificate_not_dcr_item`), on an untracked line too (`goods_receipt_serials_untracked`).
- Documents: DATABASE (`serials` row and §4.1: the new definers, helpers, trigger and the three redefinitions), SECURITY (the two gates on every path and who writes the certificate), `docs/data` and `docs/state-machines` regenerated.

**Tests added** (all passing)
- `packages/domain/src/sizing/dcr-serials.test.ts`: 8 (each reason, a scheme that needs none, the schemes given, a mixed dispatch).
- `packages/db/tests/security/dcr-loan-gates.test.ts`: 15 (no request role writes the column on either pool; `app.serial_dcr_set()` grant, company, other company's serial, non-DCR item, blank and malformed numbers, the reason, an agent, the happy path and a repeat; the guard for the owner; `app.serial_dcr_receipt()` grant and another's receipt; the loan by a direct `app.dispatch_gate()` call while applied, sanctioned, turned down, waived, paid out, with no loan, and failing closed with no answer; the panels for each of the four reasons with the serial named, passing when valid, a collection, a non-DCR project, the quote's scheme with no live project and with a cancelled project; both reads by reader and pool; the subsidy guard on a direct `material>installation` update).
- `packages/domain/tests/commands/dcr-loan-gates.test.ts`: 22 (departure by the command and by a direct `app.dispatch_depart()` call for a pending, a sanctioned and a turned-down loan, after payout and after the waiver, with the Gates read showing no amount or lender; D2's e-way bill and payment gates and a transfer; a serial without its certificate refused by the command and the definer, named in the refusal, on both pools, passing once recorded with `dcr_validated_at` stamped; each line reason; `material.deliver` with nothing gone out, a ready dispatch, a serial missing its number, and passing; the receipt writing the number and refusing a non-DCR line; `app.serial_dcr_receipt()` only for its poster and only serials without a number; the correction denied, wrong company, other company's serials, an agent, the audit before and after, a repeat, a twelve-digit number kept whole; eight cases where `app.dcr_serial_check()` answers exactly as `dcrSerialCheck()`; `app.dcr_schemes()` equals `WORKSHOP_DEFAULTS.sizing.dcrSchemes`).
- Changed beside them: J4's two `material` cases (one block each, see below), the grants test's reader definers, the unmasked-field examples, the agent sweep's input, the reader-parity entry.

**Checks** (every one through `tools/integration/heavy.sh`)
- `pnpm test:security`: db 88 files, 2780 passed; domain 142 files, 2096 passed and `reader-parity` failing for the new export, then fixed and run alone (8 passed); web 52 files, 595 passed, 2 skipped.
- Typecheck of contracts, db, domain and web: clean. ESLint on `packages/contracts`, `packages/db`, `packages/domain`, `apps/web/src/screens`: clean after one fix. Unit tests: domain 139 files 3532 passed, db 16 files 197, contracts 27 files 349, web 193 files 1411 passed and 2 failing (`errors-catalogue`, `screens/audit`) until the error sentence and the Activity log name were added, then those two files run again (25 passed). `pnpm copy-lint` and `pnpm format:check`: clean. `db:docs` and `machines:docs` regenerated.
- Not run yet: the whole-repository `pnpm lint`, `pnpm build`, `js-budget`, the journeys and the EXPLAIN spike (the second lane's).

**Decisions the brief did not settle, and where it could not be followed to the letter**
- J4's own tests could not stay unchanged: point 8 makes `material.delivered` need at least one valid module serial gone out, and J4's two passing `material` cases sent none. Each gained one block under a J8 comment that sends a DCR-valid panel out on a delivered dispatch through the new fixture `packages/db/src/testing/dcr-fixture.ts` (`dcrDispatch()`, `removeDcrDispatches()`), and first expects `dcr_serials_unvalidated`; J4's cleanup gained one line. D2's own suite is unchanged and passes.
- D2's `dispatch.ts` gained one import and one line in `departDispatch` (`gates: await dispatchGateFacts(ctx, d)`), and its doc comment's "when built" was reworded: `dispatchRecord()` is synchronous, so the facts are read by the command and handed to it. Left out, `dispatchRecord()` holds the dispatch.
- The machine record gained two optional fields (`loanRejected`, `dcrProblems`) so the command refuses `loan_rejected` and names the problems as the definer does; D2's machine test is unchanged.
- The certificate's input shape is a reference's (letters, digits and `/ _ . -`, beginning with a letter or digit, up to 80, as J2's loan reference): the masking test refuses an `unmaskedFields` field that takes free text. The column's check stays the brief's looser one.
- The audit keeps the number as the platform's redaction keeps any reference: the input is left whole by `unmaskedFields` (a twelve-digit number is stored whole, tested), but the audit trail's own scrub still removes an Aadhaar-like run from any text value, as it does for J4's portal numbers.
- A number on a DCR item's untracked line is refused at receipt (`goods_receipt_serials_untracked`), since no serial would carry it.
- A serial of an item that is not DCR is not listed as missing its number: no number can be recorded on it, and its line is refused already. Item-level reasons come first, then the serials, in the lines' order.
- `app.dcr_schemes()` parity and the SQL-versus-TypeScript cases are in the domain command suite, not the db suite or the unit file: the db package may not import the domain, and a unit test reaches no database.
- The subsidy guard and the gate call the internal checks (`app.dcr_project_check()`, `app.dcr_dispatch_check()`) rather than the reads, so a writer of the stage who lacks a read grant is still checked; the reads add only the permission check and the items' names.
- `readDispatchGates()` was built now with its reader-parity entry; its DTO's `dcr` is null for a reader with neither stock nor dispatch grant, and `loan` null for a reader `app.order_loan_gate()` does not answer.
- `app.serial_dcr_set()` also requires the reason (3 to 300 characters, `dcr_certificate_reason`).
- Error sentences added: `dcr_certificate_invalid`, `dcr_certificate_reason`, `dcr_certificate_not_dcr_item`, `dcr_certificate_kept`, `dcr_certificate_missing`, `dcr_serials_count`, `dcr_serial_missing`.
- The local database was migrated in place with the J8 migrations; the lead recreates it at integration as usual.

### Done, 02-12-2026, the lead's cloud VM (worktree on Postgres 54333, app on 3033)
Built on the early check as the lead accepted it (63ab1e0a2). The database the seat restarted was empty; it was migrated and seeded first.

**Built in this lane**
- Screens:
  - The dispatch sheet's checks (`apps/web/src/components/dispatch/dispatch-gates.tsx`), rendered by one line in D2's `dispatch-sheet.tsx`. It shows "Checks before it leaves" with the customer's loan (its answer as a badge, never an amount, a lender or a reference; "Open the order's loan" for a reader of the order) and the made-in-India panels (not checked, ready, or each problem in plain words). "Add certificate number" is offered for `inventory.stock.adjust` on the serials missing one. Send off stays offered and its refusal shows the catalogue's sentence.
  - The certificate form (`apps/web/src/components/inventory/serial-dcr.tsx`, `RecordCertificateButton`): one number with a reason for the serials chosen, all chosen at first, through `inventory.serial.dcr_certificate.set`.
  - The serial page: one block in H1's `serial-screen.tsx` and one prop in its page. For a DCR item's serial it shows the DCR certificate number (or "Not recorded yet"), the ALMM reference and "Panel check passed", with "Add certificate number" or "Change certificate" for `inventory.stock.adjust`. `SerialDto` gains `isDcr`, `dcrCertificateNo`, `almmRef` and `dcrValidatedAt`; `getSerial()` reads them.
  - The receive screen: one block in U2's `receive-screen.tsx`, a DCR certificate number scan field (U2's `ScanField`, one code, checked against the certificate's shape) for a tracked DCR line, optional. `PurchaseOrderLineDto` gains `isDcr`, read by U2's order query.
  - J4's Subsidy tab: unchanged; Material delivered refused shows `errors.dcr_serials_unvalidated`.
- Actions: `apps/web/src/actions/dispatch-gates.ts` (`readDispatchGates` through `executeQuery()`, `setSerialDcrCertificate` through `executeCommand()`).
- Copy: `dispatch.gates.*`, the serial page's and the receive screen's keys, in `en.json`; the button keys `dcrRecord` and `dcrChange` added to copy-lint's button list. The browser's values (`DCR_CERTIFICATE_PATTERN`, `DCR_CERTIFICATE_NO_MAX`, `DCR_SERIALS_MAX`, `DCR_PROJECT_REASONS`) are in `contract-values.ts`, held equal by its test. `DCR_CERTIFICATE_PATTERN` is in the contract too.
- Journeys: `apps/web/e2e/dispatch-gates.spec.ts` with its seed `apps/web/e2e/setup/dispatch-gates.ts` (wired in `seed.ts`) and its constants `apps/web/e2e/dispatch-gates-fixtures.ts`. The spec cannot import the seed, which reaches the database through `@shakti/db/testing`, and Playwright's loader then fails on the contracts' JSON import. The orders are `JRN/SO/2098-99/G00n` and `G01n`, the projects `JRN/PRJ/2098-99/018n`, the purchase orders `JRN/PO/2026-27/018n`, and the ids use the prefix `…0000e2e8`.
  - The loan: the Inventory Manager is refused Send off with the loan's sentence. The General Manager records the payout on the order's Loan section, and the dispatch leaves.
  - The panels: the Inventory Manager is refused for the serial without its number, records it from the checks, and the dispatch leaves. The Project Manager then records Material delivered.
  - The receipt: the Inventory Manager receives a DCR panel with its certificate number scanned, and the serial's page shows it with the ALMM reference.
  - Axe on each screen and dialog. Pictures: `dispatch-gates-loan`, `dispatch-gates-panels` and `serial-dcr`, with the headings, times, challan and serial numbers masked.
- EXPLAIN: `packages/domain/tests/spike/dcr-gates-explain.ts`.
- Documents: the design's Built record under §8.1; the PRD trace for CRM-08 (now J8) and PRJ-02 (J4, J8).

**Changed beside them**
- The sheet's section shows only when something holds the dispatch (a loan not `none`, or a DCR scheme). D2's sheet and its `dispatch-sheet` picture are unchanged for an order with neither.
- `purchaseOrderForPrint()` (one block in U2's `order-queries.ts`) defaults `isDcr` to false on the lines of `app.purchase_order_for_print()`, which the PDF never prints, rather than redefining U2's definer.
- `apps/web/src/print/purchase-order-template.test.ts` gains `isDcr: false` in its fixture line.

**Tests and checks** (all through `heavy.sh`)
- Journeys: `pnpm --filter web e2e:seed` then `playwright test dispatch-gates.spec.ts --ignore-snapshots` (the seat's prep makes the Linux baselines).
  - desktop-light and phone passed every step.
  - desktop-dark failed axe on the order's loan link (colour contrast 4.24 in dark). The link now uses `text-accent-text`. That project's fixture rows were reset by hand, then build, seed and a desktop-dark run: 25 passed.
- `pnpm build`: passed.
- `pnpm --filter web js-budget`: every page within budget (104 pages). The J8 pages: `/inventory/dispatch/[id]` 218.5 kB of 228, `/inventory/serials/[id]` 238.4 of 246, `/procurement/orders/[id]/receive` 216.1 of 222. No budget changed.
- `pnpm lint` (whole repository, the final check): exit 0, after the spike's five unnecessary assertions were fixed. `pnpm typecheck`: 12 of 12 tasks. `pnpm format:check`: clean. `pnpm copy-lint`: clean.
- Unit tests: web 193 files, 1413 passed and 1 skipped; domain 139 files, 3532 passed.
- `pnpm test:security`, after the journeys' seed on the same database:
  - db: 87 of 88 files. `alert-counts.test.ts` hit `agent_configs_scope_unique` against a row the journeys' seed left; run alone afterwards, 8 passed.
  - domain: one failure, `purchase-orders.test.ts` (the print loader's lines had no `isDcr`), fixed as above. After the fix: 142 files, 2097 passed.
  - web: 51 of 52 files. `sync.test.ts` "pages a round" ran past its 100-page cap: the journeys' seed leaves about 400 active catalogue items, read 3 per page. It passed in the early-check run before the seed. Both of these failures come from the seeded database, not the slice. A fresh database settles them, and I may not make one.
- EXPLAIN (local database, under the policies for the reads, as the definers' owner for their statements):
  - one dispatch of 200 module serials, its module lines built in 1.3 ms. On a database of a few hundred rows the planner scans `serials` and `items`; with scans set aside it uses `dispatch_picks_dispatch_idx`, `serials_pkey` and `items_pkey` (1.4 ms).
  - the project's 20 departed dispatches: 0.03 ms (`dispatches_entity_state_idx` with scans set aside), and their 200 serials' lines in 1.2 ms.
  - `readDispatchGates()`'s own read: an index scan on `dispatches_id_entity_unique` under the policies, 1.2 ms.
  - Timed over three runs: `app.dispatch_dcr_problems()` 4 to 8 ms as the Inventory Manager, `readDispatchGates()` 10 to 18 ms, `app.project_dcr_problems()` over 20 dispatches 4 to 5 ms as the Project Manager.

**Review checklist**
- A DCR dispatch with a serial that is not DCR-valid is refused by the screen (the journey), the command, a direct `app.dispatch_depart()` and a direct `app.dispatch_gate()` (the suites), and the agent sweep (people only).
- A loan-gated dispatch waits; a turned-down one is held until replaced or waived; no answer holds it.
- `material.delivered` refuses the same serials by the command and the guard.
- The three redefinitions carry every line of `main`'s bodies.
- The certificate is written by its two definers alone, each with its grant and company.
- `app.dcr_schemes()` equals the workshop default.
- No gate DTO, refusal detail, audit value or event carries an amount, lender or reference.
- D2's suites pass unchanged; J4's two `material` cases gained one block each, as accepted.

**Decisions this lane took**
- The gates panel reads the viewer's grants through `screenAccess()`: browser-code lint forbids a contracts value import in `components/`. They are the grants of the companies the person views, as the menu's, and the command checks again in the dispatch's company.
- The loan line links to the order's Loan section (`#order-loan`) for a holder of `crm.account.read`, the orders screen's own grant.
- Certificate scanning reuses U2's scan field with one expected code; its "wrong shape" sentence is the scan field's own, worded for serials.
- No new page or menu entry; J10 reads `serials.dcr_certificate_no` once J8 is on `main`.
- Main moved during the lane (#358, #360, lint fixes). It was not taken in; the lead takes it at integration.
- An earlier `git checkout` of `origin/main` in this worktree, by mistake, was undone at once: the tree was clean and nothing was lost.

### Fix round, 02-12-2026, the lead's cloud VM (worktree on Postgres 54333, app on 3033)
Opus 5.5 at high, on the review's findings (`111ecc8a4`). `main` not taken in. No skill loaded (no new table or command). The database was migrated and seeded before the suites.

**Built**
- Finding 1, fixed. U2's `ScanField` (`apps/web/src/screens/scan/scan-field.tsx`) takes an optional `wrongPattern(code)` for a screen whose codes are not an item's serials; without it, the serial sentence is unchanged. The receive screen's certificate field passes `procurement.receive.certificateWrongPattern`: "{code} does not look like a DCR certificate number".
- Finding 2, fixed. `projects.subsidy.material.deliver` (`subsidy-flow.ts`) refuses with reason `dcr_serials_none` and no problem list when the only problem is that no panel has gone out. Its sentence is `errors.dcr_serials_none`: "No panels have gone out to this site yet. Send them on a dispatch first, then mark the material delivered." Any other problem still answers `dcr_serials_unvalidated` with each problem named. The design's Built record (phase4 §8.1) says so.
- Finding 3, decided: kept (the lead). The audit keeps redacting an Aadhaar-shaped twelve-digit run in `before_json` and `after_json`, since Aadhaar numbers are never logged; nothing changed.
- Finding 4, fixed. DATABASE §4.1's ten J8 rows name `0342` (`0342_j8_dcr_loan_gates_rls`, where every J8 definer and the trigger are) in place of "J8". The prep's renumbering moves the number with the migration.

**Tests**
- Domain `dcr-loan-gates.test.ts`, "is refused while no module serial of the order has gone out": now asserts reason `dcr_serials_none` with no `problems`, before and after a ready dispatch.
- Domain `subsidy.test.ts` (J4's material case, the J8 block): reads `dcr_serials_none`; the next case had failed only through it.
- Journey `dispatch-gates.spec.ts`, the receipt: a code of the wrong shape (`DCR 12/34`) is answered "DCR 12/34 does not look like a DCR certificate number" before the real number is scanned.
- No test added or removed; three extended.

**Checks** (all through `heavy.sh`)
- `pnpm db:migrate` and `pnpm db:seed`: applied.
- Domain security, `dcr-loan-gates.test.ts` and `subsidy.test.ts`: 2 files, 36 passed (first run 2 failed in `subsidy.test.ts`, the J8 block's old reason and its cascade; fixed in `5f2c137ed`).
- Web unit: 193 files, 1413 passed and 1 skipped.
- `pnpm build`: 2 tasks successful.
- `pnpm --filter web e2e:seed`, then `playwright test dispatch-gates.spec.ts --ignore-snapshots`: 37 passed (desktop-light, desktop-dark, phone).
- Typecheck `@shakti/domain` and `web`: clean. Lint of the touched folders, then `pnpm lint` (whole repository): exit 0. `pnpm copy-lint`: clean. `pnpm format:check`: every file in Prettier style.
- Not re-run: the db security suite (no SQL changed), `js-budget` (one prop and one sentence on the receive page).

**Decisions the brief did not settle**
- The guard `app.subsidy_applications_guard()` still raises `dcr_serials_unvalidated` for a direct write with no panel sent; only the command, which the screen calls, answers `dcr_serials_none`. A migration change for a backstop's reason was not worth redefining J4's guard again.
- The scan field's own sentence is a function prop rather than a resolver verdict, so `scanOnce()` and U2's and D2's resolvers stay as they are.

### Integration prep, 02-12-2026, the lead's cloud VM (worktree on Postgres 54333, app on 3033)
Opus 5.5 at high, lane 368, from `faba4c1c1` (the fix round, accepted by the lead). Nothing in the slice's code changed; no Prettier finding.

**Taking `main`** (slice-integration §5)
- `main` at `e8073244f` (RP1a #361; with J7 #359, #360, #342 Chromium 158 and #358 since the slice's base), taken by the merge commit `374daee66`.
- Conflicts: `en.json` (`merge-json.py`, no key changed on both sides), `copy-lint.config.json` (`merge-copylint.py`: J8's `dcrRecord` and `dcrChange` kept), `contract-values.ts` (`merge-union.py`, one hunk: J8's DCR constants, then RP1a's report constants), `docs/data/` (`main`'s, then `pnpm db:docs`), the migration journal and snapshots (by the renumbering).
- `pnpm install --offline --frozen-lockfile`, then `renumber-migrations.mjs origin/main faba4c1c1`: `0341_j8_dcr_certificate` is now **0345** and `0342_j8_dcr_loan_gates_rls` is now **0346**, after J7's 0344. Journal times are 1796204511673 and 1796204523032, after 0344's 1796170590880. The snapshots chain: 0345's `prevId` is 0344's `id`, and 0346's `prevId` is 0345's `id`.
- `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` and `machines:docs` were run, and nothing was left to commit.
- DATABASE §4.1's ten J8 rows (the dispatch definers, the dispatch helpers, the eight J8 definers and helpers, the trigger, and the subsidy guards' row) cite 0346 where they cited 0342. No other document cites J8's numbers; this file's earlier reports keep the numbers they used then.

**Redefinitions checked** (each J8 body diffed against `main`'s latest definition after the merge)
- `app.dispatch_gate()`: `main`'s latest is 0316 (D2's costs). Every line of it is kept. J8 adds the `v_loan` and `v_dcr` declarations and, after FN1's payment gate, the loan gate and the DCR check for a delivery or a collection.
- `app.dispatch_depart()`: `main`'s latest is 0306. Every line is kept. J8 adds `perform app.dcr_dispatch_stamp(v_d)`.
- `app.subsidy_applications_guard()`: `main`'s latest is J4's 0340. Every line is kept except one comment, which is reworded ("until J8 checks each serial" became "then each serial that went out (J8)"). J8 adds the `app.dcr_project_check()` refusal in the `material>installation` branch.
- None of J8's other 14 functions, nor its trigger or check `serials_dcr_certificate_no_check`, exists on `main`. J8 adds no foreign key. J7's 0341 to 0344 redefine none of these.
- Shared lists: no duplicate key in `en.json`, no duplicate in the copy-lint button pattern (400 names), no duplicate in the command registry (377 entries). J8 adds no permission, journey user or table to the testing lists.
- `pnpm typecheck` right after the merge (through the lock): 12 tasks successful.

**`integrate.sh` in four parts** (through `heavy.sh`, each in the background, on 54340)
- Part 1, "install lint format copylint generated typecheck": every step rc=0. `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- Part 2, "unit": rc=0. `=== INTEGRATION PARTIAL (unit)`. Counts: tokens 146, copy-lint 17, ui 107, voice 49, voice-agent 23, contracts 349, db 199, tally-connector 68 (1 skipped), domain 3570 (142 files), web 1428 (1 skipped, 195 files).
- Part 3, "security dbverify": both rc=0. `=== INTEGRATION PARTIAL (security dbverify)`. Counts: db 2801 (89 files), domain 2184 (146 files), web 595 (2 skipped, 52 files). `db:verify`: "every migration is applied as it is on disk".
- Part 4, "audit build jsbudget gitleaks": every step rc=0. `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Audit: 5 moderate, all already reviewed and ignored. `js-budget`: "Every page is within its budget (107 pages)", so `js-budget.json` is unchanged. Gitleaks: 28 commits, no leaks.

**Journeys and Linux baselines** (each run on a fresh slot database: `fresh-db.sh shakti-pg-j8-dcr-loan-gates 54333`, `db:migrate`, `db:seed`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`; 2 workers; every journey, `dispatch-gates.spec.ts` and J4's `subsidy.spec.ts` included)

| Project | Update (`--update-snapshots=changed`) | Verify (no update) |
|---|---|---|
| desktop-light | 329 passed, 1 skipped; 3 new, 5 changed | 329 passed, 1 skipped; nothing written |
| desktop-dark | 313 passed, 17 skipped; 3 new, 5 changed (a sixth restored, below) | 313 passed, 17 skipped; nothing written |
| phone | 313 passed, 17 skipped; 3 new, 5 changed | 313 passed, 17 skipped; nothing written |

- New in each project: `dispatch-gates.spec.ts/dispatch-gates-loan.png`, `dispatch-gates-panels.png` and `serial-dcr.png`. These are the slice's own screens: the sheet held by the loan, the sheet held by one panel problem, and the serial page with its certificate number masked.
- Changed in each project, all from J8's journey seed (`e2e/setup/dispatch-gates.ts`), which adds the items `JRN-GATE-PMP` "Journey gated pump" and `JRN-GATE-PNL` "Journey DCR panel" with their tax rates:
  - `catalogue.spec.ts`: `catalogue-items.png`, `catalogue-read-only.png`, `tax-rates.png` and `tax-rates-one-company.png`;
  - `price-master.spec.ts`: `price-master-executive.png`.
  - Each was compared with its old picture. Only the two rows (cards on phone) are added, in code order, with the rows below moved down. On desktop the tax-rate pictures grow by 80 px. On phone the catalogue and price list grow by 512 px and the tax rates by 392 px.
- Commits: `315970ec3` (desktop-light), `693bf8f0e` (desktop-dark), `72e205be4` (phone).

**For the lead** (none caused by the merge; none fixed here)
- D2's `dispatch.spec.ts/dispatch-list.png` (the Ready tab, its rows not masked) can catch J8's panel dispatch while it waits to be sent off. The panel dispatch is ready between `dispatchOrder()` and `sendOff()` in `dispatch-gates.spec.ts`, and so is the loan dispatch until the payout.
  - The desktop-dark update run did catch it: a second row, "Journey panel rooftop … G012".
  - I put back `main`'s picture, since the change depends on timing, and the dark verify then passed.
  - CI's two workers can hit it again. The fix is to scope that picture to D2's own row, or to mask the other rows, in D2's spec or J8's.
- On phone, `dispatch-gates-panels.png` shows the line table's last column cut at "₹20,000." (D2's sheet table scrolls sideways on a narrow screen), and the serial's mask leaves a sliver of the label beside it.
- On phone, `serial-dcr.png` keeps its movement card unmasked except the date. It shows only fixed seed data: serial `JDG-R-0103` and the seeded Inventory Manager.

### Integration prep (ahead of VC1), 03-12-2026, a seat's cloud VM (worktree on Postgres 54331, app on 3031)
Opus 5.5 at high, on the scratch branch `prep/j8-dcr-loan-gates` made from `feat/j8-dcr-loan-gates` (`a08d476ec`), which is not pushed to. The VM restarted at about 01:05 UTC part-way through; a second agent finished the journeys. Nothing in the slice's code changed; no Prettier finding.

**Taking `main` and VC1's head** (slice-integration §5, the ahead-prep paragraph)
- `main` at `19776343d` (HR2 #364, #363, the menu slice #352, #362), taken by the merge commit `80be4ccb3`.
- VC1's head `0f99737d0` (`feat/vc1-voice-command`), taken by the merge commit `612adde50`. VC1's head then moved to `fba3bb18b`, which adds only VC1's prep report to its run file; it was taken by the merge commit `87ba9d04d`, which changes nothing else.
- Conflicts in both merges: `en.json` (`merge-json.py`), `copy-lint.config.json` (`merge-copylint.py`), `docs/data/` (the other side's, then `pnpm db:docs`), the migration journal and snapshots (by the renumbering). The main merge also had the desktop catalogue pictures `catalogue-read-only.png` (binary; `main`'s taken, and J8's rows restored by the update run below). After the merges, every key of `main`, VC1 and J8 is in `en.json` (9,759 keys, no duplicate) and every name of the three sides is in the copy-lint button pattern (407 names, no duplicate); the command registry has 384 entries, none twice.
- `renumber-migrations.mjs` against `origin/main` (premerge `a08d476ec`), then against `origin/feat/vc1-voice-command` (premerge `80be4ccb3`): `j8_dcr_certificate` is now **0353** and `j8_dcr_loan_gates_rls` is now **0354**, after VC1's 0352. Journal times are 1796215105589 and 1796215106589, after 0352's 1796215104589. The snapshots chain: 0353's `prevId` is 0352's `id`, and 0354's `prevId` is 0353's `id`.
- `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` was run. DATABASE §4.1's J8 rows cite 0354; no other document cites J8's numbers.

**Redefinitions checked** (each J8 body in 0354 diffed against the latest definition on `main` and VC1's head)
- `app.dispatch_gate()`: the latest is still D2's 0316. Every line is kept; J8 adds 23 lines (the `v_loan` and `v_dcr` declarations, the loan gate and the DCR check).
- `app.dispatch_depart()`: the latest is still 0306. Every line is kept; J8 adds two (`perform app.dcr_dispatch_stamp(v_d)` and its comment).
- `app.subsidy_applications_guard()`: the latest is still J4's 0340. Every line is kept except the two-line comment J8 rewords; J8 adds the `app.dcr_project_check()` refusal.
- `app.platform_only_permissions()`: not touched by J8 (J7's 0342 is the latest). None of 0347 to 0352 (HR2, VC1) touches `serials`, `dispatches`, `subsidy_applications` or any J8 function. J8 adds no foreign key; its one check, `serials_dcr_certificate_no_check`, is new.
- `pnpm typecheck` right after the merges (through the lock): 12 tasks successful.

**`integrate.sh` in four parts** (through `heavy.sh`, each in the background, at `612adde50`; the later merge `87ba9d04d` changes only VC1's run file, so they were not run again)
- Part 1, "install lint format copylint generated typecheck": every step rc=0. `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. Prettier: "All matched files use Prettier code style!".
- Part 2, "unit": rc=0. `=== INTEGRATION PARTIAL (unit)`. Counts: tokens 146, copy-lint 17, ui 107, voice 51, voice-agent 36, contracts 355, db 200, tally-connector 68 (1 skipped), domain 3669 (144 files), web 1468 (1 skipped, 199 files).
- Part 3, "security dbverify": both rc=0. `=== INTEGRATION PARTIAL (security dbverify)`. Counts: db 2839 (91 files), domain 2232 (149 files), web 595 (2 skipped, 52 files). `db:verify`: "every migration is applied as it is on disk".
- Part 4, "audit build jsbudget gitleaks": every step rc=0. `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Audit: 5 moderate, all already reviewed and ignored. `js-budget`: "Every page is within its budget (110 pages)", so `js-budget.json` is unchanged. Gitleaks: 60 commits scanned, no leaks.

**Journeys and Linux baselines** (each run on a fresh slot database: `fresh-db.sh shakti-pg-j8-dcr-loan-gates 54331`, `db:migrate`, `db:seed`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`; every journey)

| Project | Update (`--update-snapshots=changed`) | Verify (no update) |
|---|---|---|
| desktop-light | 335 passed, 1 skipped; 4 changed | 335 passed, 1 skipped; nothing written (third run, below) |
| desktop-dark | 319 passed, 17 skipped; 4 changed (a fifth put back, below) | 319 passed, 17 skipped; nothing written |
| phone | 319 passed, 17 skipped; nothing changed | 319 passed, 17 skipped; nothing written |

- Changed on both desktop projects, each opened and compared with its old picture:
  - `dispatch-gates.spec.ts`: `dispatch-gates-loan.png`, `dispatch-gates-panels.png` and `serial-dcr.png`. Only the menu's masked box differs: it is 34 px taller, from the menu `main` and VC1 bring in.
  - `catalogue.spec.ts/catalogue-read-only.png`: J8's two seed items, "Journey DCR panel" (`JRN-GATE-PNL`) and "Journey gated pump" (`JRN-GATE-PMP`), are back in their code order, with the rows below moved down; the merge had taken `main`'s picture without them. The dark picture also differs by anti-aliasing beside the filters, with nothing visible.
- Commits: `34827e828` (desktop-light), `807d57102` (desktop-dark).

**For the lead** (not caused by the merge; not fixed here)
- D2's `dispatch.spec.ts/dispatch-list.png` caught J8's panel dispatch again, as the earlier prep warned: a second Ready row, "Journey panel rooftop … G011" (light) or "G012" (dark).
  - desktop-light: the first two verify runs failed on it (18,574 pixels different; the retry then fails because the first attempt already made the dispatch); the second was cut off by the VM restart. The third verify passed.
  - desktop-dark: the update run wrote the picture with the extra row; I put back the picture from before, and the verify passed.
  - It depends on timing between `dispatch-gates.spec.ts` and `dispatch.spec.ts` on two workers, so CI can hit it. The fix is to scope that picture to D2's own row, or to mask the other rows, in D2's spec or J8's.

**Final tree** after the pictures (`807d57102`): `3fd66c438516e20e9417af0703548b424653a13b`. The report commit after it changes only this file.

### Integration ahead-prep on HR3's head, 03-12-2026, the lead's cloud VM (worktree on Postgres 54347, app on 3047)
Opus 5.5 at high, a prep lane on the scratch branch `prep/j8-dcr-loan-gates`, from `f33c800db` (the prep on VC1). The VM restarted after part 1; part 1 had already passed at `522d3c94f`, and the other parts ran after the restart. Nothing in the slice's code changed; no Prettier finding.

**Taking `main` and HR3's head** (slice-integration §5, the ahead-prep paragraph)
- `main` at `14c62b5f1` (VC1 #366, #367, #368, J10 #369), taken by the merge commit `b6c22b655`. Conflicts: `apps/web/e2e/setup/seed.ts` (by hand: J8's `ensureDispatchGateJourneys()` call, then J10's `ensureDiscomPackJourneys()`), `grants.test.ts` (by hand: J10's `app.discom_pack_for_print(uuid)`, then J8's `app.dispatch_dcr_problems(uuid)`, in name order), DATABASE §4.1 (by hand: J8's subsidy guards' row, then J10's `app.discom_packs_guard()` row), `en.json` (`merge-json.py`, no key changed on both sides), `copy-lint.config.json` (`merge-copylint.py`), `docs/data/` (`main`'s, then `pnpm db:docs`), the migration journal and snapshots (by the renumbering).
- HR3's head `254168f2f` (`feat/hr3-incentives`), taken by the merge commit `522d3c94f`. Conflicts: `contract-values.ts` (`merge-union.py`, one hunk: J8's DCR constants, then HR3's incentive constants), `en.json` (`merge-json.py`, no key changed on both sides), `copy-lint.config.json` (a scratch copy of `merge-copylint.py` with `origin/feat/hr3-incentives` as the other side), the desktop `catalogue-read-only.png` pictures (HR3's taken; J8's rows restored by the update runs below), `docs/data/` (HR3's, then `pnpm db:docs`), the migration journal and snapshots (by the renumbering).
- `main` then moved to `f88163842` (#370, the J5 cancel fix, domain only, no migration), taken by the merge commit `5d10f97ec` with no conflict; the unit and security parts were run again after it.
- After the merges: 10,041 keys in `en.json`, none twice; 415 names in the copy-lint button pattern, none twice.
- `renumber-migrations.mjs origin/main f33c800db`, then `renumber-migrations.mjs origin/feat/hr3-incentives b6c22b655`: `j8_dcr_certificate` is now **0358** and `j8_dcr_loan_gates_rls` is now **0359**, after HR3's 0357. Journal times are 1796218361184 and 1796218362184, after 0357's 1796218360184. The snapshots chain: 0358's `prevId` is 0357's `id`, and 0359's `prevId` is 0358's `id`.
- `pnpm db:generate`: "No schema changes, nothing to migrate" after each renumbering. `pnpm db:docs` and `machines:docs` were run. DATABASE §4.1's ten J8 rows cite 0359; J10's rows keep 0353 to 0355 and HR3's keep 0356 and 0357. No other document cites J8's numbers.

**Redefinitions checked** (each J8 body in 0359 diffed against the latest definition on the merged base)
- `app.dispatch_gate()`: the latest is still D2's 0316. No line removed; J8 adds 23 lines (the `v_loan` and `v_dcr` declarations, the loan gate and the DCR check).
- `app.dispatch_depart()`: the latest is still 0306. No line removed; J8 adds two (`perform app.dcr_dispatch_stamp(v_d)` and its comment).
- `app.subsidy_applications_guard()`: the latest is still J4's 0340. No line removed except the two-line comment J8 rewords; J8 adds the `app.dcr_project_check()` refusal.
- J10's 0353 to 0355 and HR3's 0356 and 0357 redefine none of J8's 17 functions or its trigger. J10's definers `app.request_discom_pack()` and `app.discom_pack_for_print()` read `subsidy_applications`, `dispatches`, `dispatch_serials` and `serials` but change none of them. HR3's 0357 redefines `app.platform_only_permissions()` and J10's 0354 redefines `app.file_purpose_grant()`; J8 touches neither. J8 adds no foreign key; its one check, `serials_dcr_certificate_no_check`, is new.

**`integrate.sh` in four parts** (through `heavy.sh`, each in the background, on 54340)
- Part 1, "install lint format copylint generated typecheck", at `522d3c94f`: every step rc=0. `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. Prettier: "All matched files use Prettier code style!".
- Part 2, "unit": the first run failed only on `contracts`' timing case `serial-pattern.test.ts` ("a 100-character near miss in under 50 ms": 77.8 ms, with the load average at 12 on four processors while another lane ran). Run alone through the lock, it passed (10 of 10). Run again at `522d3c94f` and at `5d10f97ec`: rc=0, `=== INTEGRATION PARTIAL (unit)`. Counts: tokens 146, copy-lint 17, ui 107, voice 51, voice-agent 36, contracts 355, db 202, tally-connector 68 (1 skipped), field 68, domain 3711, web 1482 (1 skipped).
- Part 3, "security dbverify": rc=0 at `522d3c94f`. At `5d10f97ec` the first run failed only on `fail-closed.test.ts`'s pin_codes case; after `packages/db/node_modules/.vite/vitest/*/results.json` was deleted, the second run passed: both rc=0, `=== INTEGRATION PARTIAL (security dbverify)`. Counts: db 2897 (93 files), domain 2282 (151 files), web 604 (2 skipped, 54 files). `db:verify`: "every migration is applied as it is on disk".
- Part 4, "audit build jsbudget gitleaks", at `5d10f97ec`: every step rc=0. `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Audit: 5 moderate, all already reviewed and ignored. `js-budget`: "Every page is within its budget (112 pages)"; `js-budget.json` is HR3's, unchanged by J8. Gitleaks: 60 commits scanned, no leaks.

**Journeys and Linux baselines** (each run on a fresh slot database: `fresh-db.sh shakti-pg-j8-dcr-loan-gates 54347`, `db:migrate`, `db:seed`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`; every journey; the build is part 4's)

| Project | Update (`--update-snapshots=changed`) | Verify (no update) |
|---|---|---|
| desktop-light | 343 passed, 1 skipped; 4 changed (a fifth put back, below) | twice 339 passed, 1 failed, 3 did not run, 1 skipped; nothing written. `dispatch.spec.ts` alone: 23 passed |
| desktop-dark | 326 passed, 18 skipped; 4 changed (a fifth put back, below) | 322 passed, 1 failed, 3 did not run, 18 skipped; nothing written. `dispatch.spec.ts` alone: 23 passed |
| phone | 326 passed, 18 skipped; nothing changed (one put back, below) | 322 passed, 1 failed, 3 did not run, 18 skipped; nothing written. `dispatch.spec.ts` alone: 23 passed |

- Changed on both desktop projects, each opened and compared with its old picture:
  - `dispatch-gates.spec.ts`: `dispatch-gates-loan.png`, `dispatch-gates-panels.png` and `serial-dcr.png`. Only the menu's masked box differs: it is 34 px taller, from HR3's menu (7,582 pixels at x 8 to 230, y 714 to 747).
  - `catalogue.spec.ts/catalogue-read-only.png`: J8's two seed items, "Journey DCR panel" (`JRN-GATE-PNL`) and "Journey gated pump" (`JRN-GATE-PMP`), are back in their code order, with the rows below moved down; the merge had taken HR3's picture without them.
- Commits: `a32fe8197` (desktop-light), `3d547765f` (desktop-dark).
- Each failure is the same picture, D2's `dispatch.spec.ts/dispatch-list.png` (below); the three that did not run are that spec's later steps.

**For the lead** (not caused by the merge; not fixed here)
- D2's `dispatch-list.png` (the Ready tab, its rows not masked) now catches J8's panel dispatch every time: on all three update runs and on all four full verify runs. The earlier preps saw it only now and then.
  - Each update run wrote the picture with a second Ready row, "Journey panel rooftop … G011" (light), "G012" (dark) or "G013" (phone). I put back `main`'s picture each time.
  - Each full verify then failed on it (18,574, 18,658 and 19,228 pixels different).
  - Run alone on a fresh database, `dispatch.spec.ts` passes in each project, so `main`'s pictures are right.
  - CI will most likely fail J8's pull request on it. The fix is to scope that picture to D2's own row, or to mask the other rows of the Ready tab, in D2's spec. Another fix is to make J8's spec send off its panel dispatch before `dispatch.spec.ts` reaches the Ready tab. Either is a code change for the slice's own branch.
- HR3 merged as #365 while the journeys ran (`main` `0e0856ac1`). It adds nothing that this branch lacks: HR3's final head `70ac9e11d` is `254168f2f` with #370, and both are merged here. Taking it into the slice's branch conflicts only in `en.json` as text. Every key of `main` is here with the same value, and J8 adds 48 keys, so `merge-json.py` resolves it.

**Final tree** after the pictures (`3d547765f`): `36bbfd848a8c0d4af7417c61eed9944135d5fee6`. The report commit after it changes only this file.

### Integration ahead-prep on HR3, blocked on the list fix, 03-12-2026, a seat's cloud VM (worktree on Postgres 54331, app on 3031)
Opus 5.5 at high, a prep lane on the scratch branch `prep/j8-dcr-loan-gates`, from `e7d2b3aee`. Nothing in the slice's code changed. The lane stopped at step 1: the fix the lead chose (J8's journey seed, so that D2's `dispatch-list.png` no longer sees J8's panel dispatch) cannot be made in the seed.

**Why the seed cannot move the dispatch out of D2's picture**
- The seed (`e2e/setup/dispatch-gates.ts`) writes no dispatch. It writes the orders, the stock, the project and the purchase order. Both of J8's dispatches are made by its spec (`dispatch-gates.spec.ts`, `dispatchOrder()`), from the order's Dispatch tab, as the Inventory Manager.
- Company: the seed puts the orders in `GATES_JOURNEY.entityId`, which is company 1. J8's spec signs in as `inventoryManager`, `gm` and `projectManager`, and each of them is in company 1 only (`SIGNED_IN_ROLES` in `e2e/support/users.ts`). An order in another company would need other journey people in `users.ts`, which is shared, and a change to J8's spec. Giving these three people a second company would add the company buttons to D2's list, and so change D2's picture.
- Hub: D2's picture is `/inventory/dispatch?company=1&view=ready`. `listDispatches()` filters on `d.entity_id` and `d.state` only (`packages/domain/src/queries/inventory/dispatch.ts`), so the godown makes no difference.
- State: the panel journey must reach Ready, because the DCR refusal it proves is at Send off (`app.dispatch_gate()`). While it waits there, it is in D2's Ready view.
- The loan dispatch is in Ready too, from J8's first test to its third. So any fix must cover both of J8's dispatches, not only the panel one.

**Fixes for the lead to choose** (each needs a file or a decision beyond J8's seed)
- D2's spec: take D2's own row alone, or mask the other rows of the Ready table. This is D2's file and pictures, which the lead ruled out for this lane.
- J8's spec and `users.ts`: run J8's journeys in a company that no other picture's list reads. This needs an Inventory Manager and a Project Manager there; company 2 has only `journeyManager` (a General Manager). New journey people change the pictures that list the team. The Executive (companies 1 to 4) could do the panel steps instead, but then the journey no longer covers the Inventory Manager's path.
- Order the two files, for example by a Playwright project dependency. That is a change to the checks, which needs the owner's `checks-ok`.

**Taking `main`** (slice-integration §5, the ahead-prep paragraph)
- `main` at `0e0856ac1` (HR3 #365), taken by the merge commit `66bf62034`. The only conflict was `en.json`, as text. `merge-json.py` could not read the merge base: there are two merge bases, and git's combined base holds conflict markers (line 3192). Our side holds every one of `main`'s 9,994 keys with the same value, plus J8's 48 keys (10,042 in total, none twice), so our side was kept.
- The merged tree is `d0e77517d97f3ca785978c4a59c0ceb3e659c907`, the same as `e7d2b3aee`'s. `main` brought no migration, so J8's migrations stay at 0358 and 0359, and nothing was renumbered or regenerated.
- Because the tree is unchanged, the previous entry's `integrate.sh` parts and journey counts still stand for this tree, including the known failure of `dispatch-list.png`. No part and no journey was run again in this lane.

### Integration ahead-prep on HR3, the list fixed, 03-12-2026, a seat's cloud VM (worktree on Postgres 54331, app on 3031)
Opus 5.5 at high, the same lane after the lead's answer to the block: the fix is in D2's picture, which should never have read rows that other journeys leave in company 1's Ready view. From `0186a8183`; nothing else in the slice's code changed.

**The fix** (`0c829d8f8`, `apps/web/e2e/dispatch.spec.ts`)
- Before the `dispatch-list` picture, every row of the Ready table (`getByRole('table', { name: 'Ready' })`) except D2's own dispatch (the row holding the link to its sheet) is removed from the page. The spec then checks that one row is left. A comment says why: J8's loan and panel dispatches wait in Ready while `dispatch-gates.spec.ts` runs beside `dispatch.spec.ts`.
- The rows are removed, not masked, because a mask keeps their height. `pipelines.spec.ts` does the same for its partner and stage lists. The picture now holds the table's heads and D2's row only, whichever journey runs first. It removes J8's loan dispatch too, not only the panel one. No change to `users.ts`, to J8's seed or to any checks file.
- Lint of `apps/web/e2e` (through `heavy.sh`): rc=0, no warning. `pnpm --filter web typecheck` (through `heavy.sh`): rc=0. Prettier: "All matched files use Prettier code style!".

**`integrate.sh`, the "unit" part** (through `heavy.sh`, in the background, at `0c829d8f8`)
- rc=0, `=== INTEGRATION PARTIAL (unit)`, 12 of 12 tasks, none cached.
- Counts: copy-lint 17, tokens 146, ui 107, voice 51, contracts 355, voice-agent 36, db 202, tally-connector 68 (1 skipped), field 68, domain 3711 (145 files), web 1482 (1 skipped, 200 files).
- The other parts were not run again. The only change since the previous entry's runs is this spec, which only the lint, the typecheck, the format check and the journeys read.

**Journeys and Linux baselines** (each run on a fresh slot database: `fresh-db.sh shakti-pg-j8-dcr-loan-gates 54331`, `db:migrate`, `db:seed`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`; every journey; the build is a `heavy.sh pnpm build` at `0c829d8f8`)

| Project | Update (`--update-snapshots=changed`) | Verify (no update) |
|---|---|---|
| desktop-light | 343 passed, 1 skipped; nothing changed | 343 passed, 1 skipped; nothing written, no failure, nothing flaky |
| desktop-dark | 326 passed, 18 skipped; nothing changed | 326 passed, 18 skipped; nothing written, no failure, nothing flaky |
| phone | 326 passed, 18 skipped; nothing changed | 326 passed, 18 skipped; nothing written, no failure, nothing flaky |

- `dispatch-list.png` did not change in any project. With J8's rows gone, it matches `main`'s pictures, which show D2's one Ready row ("Journey dispatch farm", `JRN/SO/2098-99/D001`). I opened the desktop-light picture to check it.
- The overlap that put J8's row in the picture still happened in every run. D2's first journey (`dispatch.spec.ts:86`, about 12 to 15 s) ran alongside J8's panel journey (`dispatch-gates.spec.ts:141`, about 10 to 11 s) on the other worker. Each picture still matched.
- No other picture changed, so there was no picture to commit.

**Final tree** of the commit before this report (`0c829d8f8`): `cac32904e6af3893788b5a3cd530597caffe5471`. The report commit after it changes only this file.

## Review

### Tier A review, 02-12-2026, the lead's cloud VM (worktree on Postgres 54347), Opus 5.5 at high
Reviewed `git diff origin/main...feat/j8-dcr-loan-gates` at `440e8989b` (merge base `dc34ceeb5`, J4 #357) against the brief, phase4 §8.1, CLAUDE.md's rules and AGENTS §10. **Verdict: no critical, high or medium finding; mergeable after the prep's renumbering and the Linux baselines. Four low findings, none blocking.**

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | Low | `apps/web/src/components/procurement/receive-screen.tsx` (`certificateResolver = newSerialResolver(DCR_CERTIFICATE_PATTERN)`); `en.json` `…scan.wrongPattern` | The certificate scan field reuses U2's serial resolver, so a code of the wrong shape is answered with the serial sentence "{code} does not look like this item’s serials". | The Inventory Manager scans a certificate's QR that holds a space or a URL and is told it does not look like the item's serials, which names the wrong thing. | Give the scan field a sentence of its own for a certificate (a `wrongPatternLabel` prop, or a resolver verdict with its own key). | fixed (`1fbb3ad9f`) |
| 2 | Low | `packages/domain/src/commands/projects/subsidy-flow.ts` (the J8 refusal block); `errors.dcr_serials_unvalidated` | When no module serial has gone out yet (`dcr_serials_none`), Material delivered is refused with "Some panel serial numbers are not checked yet. Check every serial before the material goes out.", the dispatch's sentence; the Subsidy tab shows no list. | The Project Manager presses Material delivered before any dispatch left and reads that serials are unchecked, not that nothing has been sent to the site. | Answer `dcr_serials_none` as the refusal's reason when it is the only problem, with its own `errors.*` sentence ("No panel has gone out to this site yet. …"). The brief left this to the lead. | fixed (`1fbb3ad9f`, `5f2c137ed`) |
| 3 | Low | `packages/domain/src/commands/inventory/serial-dcr.ts` (`unmaskedFields: ['certificateNo']`); the test "records each serial’s number before and after, the number kept whole" | The brief's point 3 asks the number kept whole in the audit. `unmaskedFields` keeps only the input whole; the audit's own scrub still replaces an Aadhaar-valid twelve-digit number in `before_json`/`after_json` with `[number]`. The test's "kept whole" assertion reads `serials.dcr_certificate_no`, not the audit row. The builder recorded this. | A certificate number that happens to be twelve digits passing the Aadhaar check is recorded in the Activity log as `[number]` before and after, so the log cannot show what changed. Seen on this database after the suite: two audit rows with `after_json->>'dcrCertificateNo' = '[number]'`. | Lead to confirm the platform rule (J4's portal numbers behave the same); then either assert the audit's treatment in the test or rename it to say the column keeps the number. | decided: kept (the lead) |
| 4 | Low | `docs/05-database.md` §4.1, the seven J8 rows | The migration column reads "J8" instead of a migration number. | A reader cannot find the definers' migration from DATABASE. | Write the numbers at the prep's renumbering. | fixed (`1fbb3ad9f`) |

**Checked and sound**
- **The three redefinitions**, diffed line by line against `main`'s latest bodies (extracted with awk, `diff`): `app.dispatch_gate()` against 0316 adds only the two `jsonb` variables and the J8 block after the payment check; `app.dispatch_depart()` against 0306 adds only `perform app.dcr_dispatch_stamp(v_d)` after the gate; `app.subsidy_applications_guard()` against 0340 rewords one comment and adds one block in `material>installation`. Every other line is identical; revokes and grants match `main`'s. No later migration on `main` (to 0344) redefines any of the three.
- **The gate on every path:** `app.dispatch_gate()` is revoked from every request role and run only by `app.dispatch_depart()`, which is revoked from `app_reader` (and the reader pool is read-only, `25006`). The loan check covers `delivery` and `collect` (the kind check is `delivery`, `collect`, `transfer`), refuses `pending`, maps a turned-down loan to `loan_rejected`, and fails closed on a null answer. `app.order_loan_gate()` answers every caller of depart, since `inventory.dispatch.write` is one of its operations grants. The DCR check reads only picks not put back; D2's pick definer gives every tracked pick its serial, so a tracked DCR line cannot slip through with no serials. Departure (`ready>in_transit`) has one writer; `deliver` needs `in_transit`; `app_user` has only SELECT on `dispatches`, `dispatch_picks` and `serials`. The machine's guards default to held when the facts are not read, and only `depart` carries them. The command, a direct `app.dispatch_depart()`, a direct `app.dispatch_gate()` and the agent sweep (people only) are each tested.
- **Scheme:** the live project's scheme (non-null by its check) decides, else the order's quote's, else `none`; a transfer is `none`. `app.dcr_schemes()` is held equal to `WORKSHOP_DEFAULTS.sizing.dcrSchemes` by a test.
- **`dcrSerialCheck()` and `app.dcr_serial_check()` agree:** the same four reasons, the same per-line order (not DCR, ALMM, untracked, then serials), serials checked only on DCR lines, other categories skipped, nothing under a scheme that needs none. Blank means `trim()` in TypeScript and `!~ '[^[:space:]]'` in SQL; the catalogue trims `almmRef` and the certificate shape admits no space, so the two cannot differ on stored data. Eight shared cases pass.
- **`material.delivered`:** the command (`projectDcrProblems()` after J4's `modulesAreDcr()`) and the guard (`app.dcr_project_check()`) read the same departed and delivered non-transfer dispatches of the order, requiring at least one module serial.
- **Certificate writers:** no request role holds UPDATE on the column (tested with `has_column_privilege` on both roles). `app.serial_dcr_set()` checks a person, `inventory.stock.adjust:entity`, the company in the request, every serial in that company (locked `for update` in id order), DCR items only, the number's shape and the reason. `app.serial_dcr_receipt()` checks a person, `procurement.grn.write:entity`, a posted receipt of the request's companies received by the caller, that receipt's lines, DCR items, and serials still without a number. Both use `search_path = ''`, are revoked from `public`, `readonly_reporter` and `app_reader`, and are granted to `app_user`. The trigger guard keeps a number on DCR items and never clears it, the owner included, so a correction racing a departure cannot invalidate a checked serial. Audit: one row per serial changed, before and after, with `auditFields` labelled (`dcrCertificateNo` is in `FIELD_KINDS` and `en.json`). There is no event, as the brief says. The idempotency key comes from `useCommand`.
- **No loan figure leaks:** `readDispatchGates()` passes on only `dispatch`, `loanState` and `reason` from `app.order_loan_gate()` (its `loanId` is dropped), through a strict DTO. The definer's refusal detail and `dispatchRefusal()`'s facts carry only the reason, `itemId` and `serialNo` of each problem. The domain test asserts no amount and no lender in the read.
- **Reads:** `app.dispatch_dcr_problems()` and `app.project_dcr_problems()` check their grants in the body and the company through `app.entity_ids()`, are granted to `app_user` and `app_reader`, and are in the grants test's reader list. `readDispatchGates()` has its `reader-parity` entry, and the domain test shows equal answers on both pools.
- **J4's and D2's tests:** D2's suites are unchanged. J4's db and domain `material` cases each gained one block (first `dcr_serials_unvalidated`, then a DCR-valid panel sent out) plus cleanup, exactly as the early check says.
- **Web:** reads go through `executeQuery()` with a name and the write through `executeCommand()`. Browser code takes the certificate shape from `contract-values.ts`, held equal by its test. Nothing opens a connection at import. The order link's grant (`crm.account.read:own`) is the `/orders` menu entry's own `navRequires`. Copy is in `en.json`, and the button keys are added to copy-lint. Each screen and dialog of the journey runs axe, and the pictures mask dates and serials.
- **Documents:** DATABASE (the `serials` row and §4.1), SECURITY, the design's Built record, the PRD trace, `docs/data` and `docs/state-machines` are regenerated, and the staleness tests pass.
- **Runs here** (each through `heavy.sh`, on a fresh, migrated and seeded slot database): `pnpm test:security`: db 88 files, 2780 passed; domain 142 files, 2097 passed; web 52 files, 595 passed, 2 skipped. Unit tests: contracts 349, db 197, domain 3532, web 1413 passed and 1 skipped. `pnpm copy-lint`: clean. Running pnpm inside the fast-forwarded worktree relinked `node_modules` (+3 −1). The lockfile was unchanged.

**Integration notes (J7, `main` at `30060024c`), not findings**
- Renumber `0341_j8_dcr_certificate` and `0342_j8_dcr_loan_gates_rls` after J7's `0344`. Their journal times (`1796204511673`, `1796204523032`) already follow J7's. Regenerate J8's snapshot over J7's, since J7 adds `document_intakes`, `document_requests` and `document_settings` and alters `whatsapp_templates`. Then regenerate `docs/data`.
- J8 redefines neither `app.platform_only_permissions()` nor `whatsapp_templates_purpose_check`, and J7 touches no function or table J8 changes: no clash in a body.
- Expect only textual merges in the shared registration points both slices touch: `en.json` (`errors.*` tail, Activity log names, field labels), `screens/audit.ts`, `command/registry.ts`, the agent sweep, `grants.test.ts`'s reader list, `copy-lint.config.json`'s button pattern and the PRD trace.

**Not checked**
- Journeys and the three new pictures (`dispatch-gates-loan`, `dispatch-gates-panels`, `serial-dcr`): not run, and there is no Linux baseline to inspect yet, so layout (item 7) is unchecked until the prep makes them.
- Not re-run: `pnpm build`, `js-budget`, the whole-repository lint, typecheck and the EXPLAIN spike. This review relies on the builder's report for them (all three pages within budget; plans on a database of a few hundred rows).
