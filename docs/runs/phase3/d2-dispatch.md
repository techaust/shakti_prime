# D2 Dispatch, challans and the e-way bill gate (wave 3)

| | |
|---|---|
| Branch | `feat/d2-dispatch` on GitHub, from `main` `7986a133` (H2, Q1 and U2 merged) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the ledger, the e-way bill gate (NFR-07), a customer message, values behind `finance.cost.read` |
| Usage | briefed at lead 5h 15 %, 29-11-2026 11:55 UTC |
| State | briefed |
| Next step | the builder |

## Brief
Build [phase3 §8.1](../../03-roadmap-appendix/phase3.md#81-d2-dispatch-challans-and-the-e-way-bill-gate) as written, with question 7 (a) (arrival recorded by holders of `inventory.dispatch.write`, photo required) and question 8 (a) (U2's scan field). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). The `dispatch` machine is specified (`docs/state-machines/dispatch.md`) and comes into use (`MACHINES_IN_USE`). Points the design leaves to you, settled here:

1. **Tables** as §8.1 lists them (`dispatches`, `dispatch_lines`, `dispatch_serials`, `dispatch_packages`, `delivery_challans`, `eway_bills`), each with `entity_id` and row security by the order's company (`inventory.dispatch.write` to write; `inventory.stock.read` or `sales.order.read` to read the dispatch of an order; never a cost).
   - `consignment_value` is computed by a definer: a delivery from the order lines' snapshot (with GST), a transfer at the moving average; the transfer's figure is stored as the consignment value only, and no cost per line or unit reaches a DTO, event, audit value or notification for a viewer without `finance.cost.read`.
   - `eway_bills` is append-only (an extension is a new row; the dispatch reads the latest). `ewb_no` is 12 digits, checked in the contract and by a check constraint.
2. **Picking from reservations:** a dispatch is made from an order's `active` reservations in one hub. Picking takes a reservation to `picked` (the reservation machine's proposed `pick` event, now in use) and moves its stock from the storage bin to the hub's `dispatch` bin through `app.stock_move()` with reason `pick`, releasing the `qty_reserved` it held in the same transaction (H2's `app.stock_unreserve()` or a definer of yours beside it; never a second write path to `stock_balances`). Serials move to `picked`; a scanned serial that is not reserved for that order line is refused with its own reason.
   - Open `pick` and `issue` in X4's registry (`app.stock_reason_grants`, `OPEN_STOCK_REASONS`) for `inventory.dispatch.write`; `transfer` is open already. Do not redefine `app.stock_move()`.
   - A partly reserved line (a backorder) dispatches what is picked; the rest stays on the order.
3. **The gate on `depart`**, in the command and again in a definer the command calls, so a direct call cannot pass it:
   - the e-way bill: above `WORKSHOP_DEFAULTS.dispatch.ewayBillThresholdPaise` (built), a number, a `valid_until` not passed and the vehicle recorded (`eway_bill_required`, `eway_bill_expired`, `vehicle_required`);
   - the payment: FN1's `app.order_dispatch_payment_gate()` (on `main`) refusing with `payment_milestone_open` where a before-dispatch milestone is unpaid;
   - the loan and DCR guards are J8's: keep them as named guards that pass while J8 is not built, with a comment naming J8, and leave `app.order_loan_gate()` unread.
4. **Departure and delivery:** `depart` issues the stock from the dispatch bin (`issue`; serials `in_transit`). `deliver` needs the arrival photo (a new file purpose for it, carried in `app.file_purpose_grant()` and `files_purpose_check` with every purpose of `main`'s latest: FN1's `proforma_pdf`, U2's purchase order PDF), sets serials `with_customer` with `delivered_at` and `warranty_until` (C5's warranty months), and fires `dispatch.partial` or `dispatch.complete` on the order (the sales-order machine's events, now driven).
   - A transfer moves stock into the transit hub's bin for the pair on `depart` and into the receiving hub's `receiving` bin on `deliver`; a transfer carries no order and fires nothing on one.
   - `cancel` from `draft` or `ready` puts picked stock back to the bins it came from and the reservations back to `active` (or releases them, with a reason, if the order was cancelled), with its own test.
5. **The challan** is printed on `ready` from a template in the print registry, on the company's letterhead (lines, quantities, HSN, serials, vehicle, value per line with GST), numbered from the `challan` series (no gaps under concurrency, tested), its PDF a file of its own purpose. The package labels come from Q1's templates; do not change them.
6. **The e-way bill watch:** an hourly job behind the new platform-only grant `inventory.eway.watch` (in `app.platform_only_permissions()` carrying `main`'s 24 keys, `PLATFORM_ONLY_PERMISSIONS`, `SYSTEM_MATRIX`, SECURITY §3.3), a worker route `/api/v1/workers/inventory/eway-watch` like H2's reservation scan, telling the dispatch's maker and the Inventory Managers of the company once per lapse stage (lapsing within `WORKSHOP_DEFAULTS.dispatch.ewayWarningHours` = 6, named default; lapsed). New notification types join `notifications_type_check` and `notification_preferences_type_check` with every type of `main`'s latest. Its QStash schedule is the owner's: name it in the report (`eway-watch-<env>`, `15 * * * *`).
7. **The milestone:** `inventory.dispatch.departed` sends the `dispatched` WhatsApp milestone through S3's registry (`WHATSAPP_MILESTONE_VALUES.dispatched` gains its values, e.g. `order_no` and `dispatch_no`; `WHATSAPP_LIVE_MILESTONES` gains it), once per dispatch (a re-run sends nothing), for a delivery only, never with a cost or rate.
8. **Commands:** `inventory.dispatch.create`, `.pick`, `.ready`, `.eway_record`, `.depart`, `.deliver`, `.cancel`, each a machine event, audited with no value, each with its denied, wrong-company and happy-path tests and in the agent refusal sweep.
9. **Screens:** `/inventory/dispatch` (by state: to pick, ready, in transit, delivered today; lapsing e-way bills on top), the dispatch sheet (lines, packages, challan, e-way bill, departure and arrival), the order page's Dispatch tab, and the picking screen for a phone held in one hand, with U2's scan field (`apps/web/src/screens/scan`) and Q1's `parseLabelPayload()` for a scanned label. Its menu entry beside U2's and the shared pages' budgets in `js-budget.json` as measured. Journeys: the Inventory Manager makes a dispatch from a confirmed order, picks by scan, prints the challan, is refused departure above the threshold, Accounts records the e-way bill, the dispatch departs and is delivered with a photo; a split order across two hubs reaches `dispatched` only when both are delivered. With axe and snapshots (picture before typing a run's serial or number; render dates as `<time>`).
10. **Acceptance:** NFR-07 and INV-05 as §8.1's last bullet gives them, each through every path (UI, the command called directly, `/api/v1` if any, agent refusal), and §13's D2 row.

**Early check (Tier A):** once the tables, the definers, the machine's commands, the gate and their tests are committed, write a short report and push `report: d2-dispatch early check`, then stop. The tests to commit first: the gate refuses a dispatch above the threshold with no, an expired or a vehicle-less e-way bill by a direct call; picking moves reserved stock and only reserved serials; a cancelled dispatch leaves balances and reservations as before the pick; the ledger equals its movements after a split dispatch.

Files owned: the six tables and their migrations; `packages/domain/src/commands/inventory/dispatch*.ts` and their queries; the challan template; the e-way watch worker and route; `apps/web/src/app/(bos)/inventory/dispatch` and the order page's Dispatch tab.

Do not touch: `app.stock_move()`, reservations' own commands (H2), the scan field (U2), the label templates and `parseLabelPayload()` (Q1), stock counts (H3), warranty claims (R3), the loan and DCR checks (J8).

Review checklist: the e-way bill gate holds on every path, a direct definer call included; the payment gate is read; picked serials match the dispatch and its reservations; the ledger and balances stay equal after a pick, a cancel, a transfer and a split; no cost or rate in any DTO, event, audit value, notification or WhatsApp message; challan numbers have no gaps; the milestone goes once per dispatch.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 3 design](../../03-roadmap-appendix/phase3.md) (§1, §4, §5, §10, §13 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: d2-dispatch <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: d2-dispatch blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0280 on 29-11-2026; F2's 0281 and 0282 may merge first). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (29-11-2026):**
- `h3-stock-counts`: stock counts (movements during a live count; a count's `inventory.count.record` holders see no quantity in H2's availability);
- `r3-warranty`: warranty claims and supplier returns (opens `warranty_replacement` and `return_supplier`; redefines `app.next_document_no()`);
- `tc2-tally-ingest`, `fn3-collections` (adds `payment_due`'s milestone values and a platform-only key), `j3-documents`, `j5-scheduling`, `j6-qc-costs`;
- `f2-sync` (#312) merges first.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, the state machine registry, the print document registry, the file purposes, the WhatsApp milestone values, the testing lists, `nav.ts`, `turbo.json` and `.env.example`.

## Report
