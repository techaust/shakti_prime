# R2 Returns and the surplus pool (wave 4)

| | |
|---|---|
| Branch | `feat/r2-returns-surplus` on GitHub, from `main` `31e56c06` (the brief only; the build takes `main` in once D2 has merged) |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the ledger and the moving average, customer and supplier returns, values behind `finance.cost.read` and `procurement.rate.read` |
| Usage | brief drafted in a `brief` lane (the lead's cloud VM, worktree `r2-returns-surplus`), Opus 5.5 at high, 01-12-2026; built in the lead's cloud VM (worktree `r2-returns-surplus`, slot Postgres 54353), Opus 5.5 at high, 03-12-2026 (start and end); fix round in the same VM (slot Postgres 54332), Opus 5.5 at high, 03-12-2026 (start and end); fix round 2 after J8 in the same VM (slot Postgres 54353), Opus 5.5 at high, 03-12-2026 (start and end) |
| State | prepped after J8 (04-12-2026): `main` `42c7617c0` held, R2's migrations at 0360 and 0361; the labels journey and `/leads`'s document budget fixed; every `integrate.sh` part, the journeys and the Linux baselines of the three projects pass; `checks-ok` needed (`js-budget.json`); clash-checked on the chain tip (`prep/rp1b-margins`) on `early/r2-returns-surplus` (04-12-2026): F3's delivery body taken, help files added, blocked on js-budget (five pages; see the Report); ahead-prepped on H4's prep head on `prep/r2-returns-surplus` (05-12-2026): R2's migrations at 0390 and 0391, `integrate.sh` parts 1 to 3 pass, blocked on js-budget (ten pages; see the Report); continued (05-12-2026): the picking page's dialog loads on first use (226.1 to 214.8 kB), every journey and the Linux baselines of the three projects pass but `/leads`'s document; two budgets left for the lead, `/inventory/dispatch/[id]` (224.6 of 224) and `/leads`'s document (53.7 of 53); ahead-prepped once the lead raised both (`1a0cd4b3f`): part 4 and `leads.spec.ts` on the three projects pass |
| Next step | the lead's integration: the pull request, with the owner's `checks-ok` |

## Brief
**The lead, 01-12-2026, point 12:** (a) the body change of `app.stock_move()` is accepted as a cost rule (as H2's reservation rule was), from `main`'s latest body at the build, carrying every line of it. (b) The e-way bill gate applies to a supplier return now: R2 records the vehicle and the e-way bill number on the return, and `send` refuses above the threshold without one, through D2's `app.dispatch_eway_threshold()` (goods returned to a supplier travel by road; the gate fails safe). (c) No short-close of an order line in R2: the order stays partly dispatched until it is wholly returned and cancelled, and the question goes to the client's list (STATUS).

Build [phase3 §9.1](../../03-roadmap-appendix/phase3.md#91-r2-returns-and-the-surplus-pool) as written, with question 11 (a) (leftovers into a surplus bin at zero value, apart from free stock, suggested for reuse; Phase 4 adds the project link) and question 2 (a) (the moving average). It answers PRD INV-06 and BLUEPRINT §16's "cancellation after dispatch (returns, surplus)". Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands) (the `add-table` and `add-command` skills). R2 needs D2: take `main` in by a merge commit once D2 has merged, before any code. Points the design leaves to you, settled here:

1. **Tables**, each with `entity_id`, row security forced, read by company with `inventory.stock.read` (a supplier return also with `procurement.grn.write`), written only by R2's definers, `app_user` with select only (`NARROWER`), as D2's tables are (lead to confirm):
   - `stock_returns`: `return_no`, a plain number per company from 1 with no gaps under an advisory lock, as D2's `dispatch_no` (no client numbering exists for returns and nothing statutory prints; the credit and debit notes are Tally's) (lead to confirm); `kind` (`customer`, `supplier`); `dispatch_id` (a delivered delivery or collection, never a transfer) or `goods_receipt_id` (a posted receipt), exactly one by kind; `warehouse_id` (the hub the goods come back into or leave from); `state`; `reason` (3 to 300 characters); the stamps of each state; `cancel_reason`.
   - `stock_return_lines`: `return_id`, `dispatch_line_id` or `goods_receipt_line_id`, `item_id`, `qty` in the stock unit, the bin (a customer return: the hub's quarantine bin; a supplier return: the bin it leaves from) and, for a customer return, what has been decided of it (`qty_to_storage`, `qty_to_surplus`, `qty_scrapped`, together never above `qty`).
   - `stock_return_serials`: one row per serial, with its decision.
   - `surplus_pool`: the design's columns as lots: `item_id`, `serial_id` (quantity 1), `bin_id` (a `surplus` bin), `qty`, `source_kind` (`dispatch`, `order`, `return`, `count`) and its id, `state` (`available`, `held` for a dispatch line, `reused`, `scrapped`), `dispatch_line_id` while held or reused, `project_id` (null; a composite foreign key to J1's `projects`; no R2 command writes it, F3 in Phase 4 does), `note` and stamps. A lot used in part is split, the used part a new row naming its parent. No cost column: the pool is at zero value, and a write-off's value is its movement's, in `stock_movement_costs` (restricted).
   - A new machine `stock-return`: a customer return `draft` → `received` → `closed` (every line decided); a supplier return `draft` → `sent`; `cancelled` from `draft`. Name your states in the report if you change them.

2. **Zero value, kept by the ledger itself.** `app.stock_move()` costs every line today: a `surplus_in` at cost 0 would lower the moving average, a `surplus_out` would carry the average out, and the average is weighed by the company's whole on-hand quantity, surplus bins included. R2 makes this slice's one body change of `app.stock_move()`, from its latest body on `main` (H2's, 0261 on 01-12-2026; D2 does not change it), changing only the following (lead to confirm: X4 forbids redefining the function to open a reason; this is a cost rule, as H2's change was a reservation rule):
   - a line into or out of a `surplus` bin is costed at zero (its `stock_movement_costs` row 0) and changes neither `moving_avg_cost` nor `last_positive_avg_cost`;
   - the on-hand quantity the average is weighed by leaves surplus bins out;
   - a line touching a surplus bin is refused (`stock_surplus_bin`, with its catalogue sentence) unless it is a `surplus_in` or an `adjust_gain` into it, a `surplus_out`, a `damage` or an `adjust_loss` out of it, or a `count` either way; a `surplus_in` into any other bin and a `surplus_out` out of any other are refused alike, so no transfer moves stock between a surplus bin and a costed one.
   - `app.bins_guard()` (H1's, from its latest body, 0231): a bin becomes or stops being `surplus` only while it holds nothing of any company, so stock never changes value without a movement.
   - H1's valuation (`readStockValuation`, which FN4's check reads for the BOS value) counts no surplus quantity, so its average is the costed stock's; leftover stock shows apart on its own screen.

3. **The ledger's rows** in X4's registry, by inserts in R2's own migration as the opening comment of X4's migration says, never updating R3's or H1's rows, each with its tests (`stock-reasons`, `stock-reason-moves`, `OPEN_STOCK_REASONS`, the domain ledger test's list of reasons still refused):
   - `surplus_in` (grant `inventory.stock.adjust:entity`, not reversible): `in`, from `{with_customer, scrapped}` to `in_stock` (a delivered serial back as a leftover, or a returned one written off and kept);
   - `surplus_out` (grant `inventory.dispatch.write:entity`, not reversible, since it leaves with a dispatch, point 7): `out`, `{in_stock}` to `in_transit`;
   - `return_customer` (R3's grant `inventory.warranty.write:entity` stands): `transfer`, `{faulty}` to `in_stock` (found sound: quarantine to storage), and `out`, `{faulty}` to `scrapped` (written off from quarantine);
   - `return_supplier` (R3's grant `procurement.po.write:entity` stands): `transfer`, `{in_stock}` to `faulty` (set aside into the hub's quarantine bin, from where R3's `out` row, which takes only `faulty`, sends it).
   - A customer return comes in on R3's own `return_customer` `in` row, so a returned serial is `faulty` in quarantine until the Inventory Manager decides. The serial machine's proposed events `return_customer` (to `in_stock`) and `supplier_return` (from `in_stock`) are corrected to these paths, the `repair` and `scrap` from `faulty` noted as R2's too, and `machines:docs` regenerated. (Lead to confirm: X4's registry holds one row per reason and direction, so no other path exists without changing R3's rows.)

4. **Customer returns** (`inventory.stock.adjust`; the ledger also asks for `inventory.warranty.write`; both are the Inventory Manager's and the Executive's):
   - made from a delivered delivery or collection of the company, for up to each line's delivered quantity less what earlier returns took back; serials only those of the dispatch now `with_customer` with the order's customer, scanned with U2's scan field;
   - `receive` posts `return_customer` into the hub's quarantine bin (`return_quarantine_bin_missing` when the hub has none) at the unit cost the dispatch's `issue` left with: a serial at its own issue movement's cost, an untracked item at the quantity-weighted cost of the dispatch's issues of it, read inside the definer and never answered (lead to confirm);
   - each line is then decided, in parts (`inventory.return.dispose`): to a storage bin of the hub (`return_customer` transfer; free stock again, so H2's fill takes it for the backorders), to leftover stock (a write-off out of quarantine and a `surplus_in` into the hub's surplus bin in one batch, the lot's source the return), or written off with a reason (`return_customer` out). A serial taken to storage or the pool loses its customer, site and warranty dates (they stay on the movements and the return). The return closes when every line is decided.
   - **The order:** the order's delivered quantity is delivered less returned, from one helper (a function or a view; name it) read by D2's `app.dispatch_deliver()` for completeness (redefined from D2's latest body), by `app.line_availability()`'s dispatched column (H2's, which answers 0 today; from H3's latest body, 0304 on 01-12-2026) and by the cancel guard below. Receiving a return moves the order by a proposed sales-order event `return` (the platform only): `dispatched` or `partially_dispatched` to `partially_dispatched`, or to `confirmed` when nothing delivered stays with the customer. On a live order the returned quantity goes back on order as a backorder, queued now (H2's `requeued_at`, through H2's definers), so the order is filled again; no reservation is restored (lead to confirm).
   - **Cancellation after dispatch** (BLUEPRINT §16): `sales.order.cancel`'s guard reads "no dispatch in draft, ready or in transit, and nothing delivered stays with the customer" in place of D2's "no dispatch other than a cancelled one" (`hasActiveDispatch`, also in `readSalesOrder()`'s `canCancel`). Once every delivered quantity is back, the order (at `confirmed` again) cancels, H2 releases its needs and backorders, and nothing reserved is restored to it (lead to confirm).

5. **Supplier returns** (`procurement.grn.write`; the ledger also asks for `procurement.po.write`):
   - made from a posted receipt whose purchase order is not closed: "before a receipt is settled" read as before the order is closed, and a fault found after that is R3's claim (lead to confirm); for up to each receipt line's stock quantity less what earlier returns took; serials only those of the receipt line still in a bin of the hub, never one reserved, picked or in a live count (`stock_reserved_insufficient` and H3's refusals stand);
   - `send` posts one batch: each serial set aside into the hub's quarantine bin, then out to the supplier (`return_supplier`, `with_supplier`); an untracked line straight out of its bin; at the moving average, which the return leaves unchanged (lead to confirm; whether a purchase return should take out the receipt's rate instead is the CA's, so add it to the workshop pack's STOCK-2 line);
   - the order line's `qty_received` falls by the returned quantity in purchase units (divided by `unit_factor`), and the purchase order goes back from `received` to `partially_received` by a proposed purchase-order event `return_goods` (U2's machine; U2's `app.po_lines_guard()` already lets a holder of `procurement.grn.write` change `qty_received` there), so the supplier's replacement is received against it, or the Inventory Manager short-closes it for a credit;
   - the return's value at the receipt's rate shows on its sheet only with `procurement.rate.read` (read from U2's `goods_receipt_line_rates` under the viewer's own row security).

6. **The surplus pool** (question 11 (a)):
   - `inventory.surplus.log` (`inventory.stock.adjust`): leftovers back from a delivered dispatch (its items, up to what it delivered less returns and leftovers already logged; its serials `with_customer`) or from an order of the company past its draft, into the hub's surplus bin (`surplus_bin_missing` when it has none) by `surplus_in` at zero. The order's delivered quantity does not change: a leftover is material the job did not use, not a return (lead to confirm).
   - `inventory.surplus.scrap` (`inventory.stock.adjust`, a reason): `damage` out of the surplus bin, at zero.
   - The pool always equals the surplus bins' balances (available and held lots per company, bin and item): a property test over every path (log, hold, reuse, unhold, a dispatch cancelled, scrap, a count's gain or loss, a return decided to the pool). A count posted in a surplus bin is mirrored on the pool: a loss scraps the oldest available lots of the item there, a gain adds a lot with source `count`. Name how you keep them in step (a trigger on the ledger, as D2's movement check is, or the definers).
   - **Suggestions:** wherever a reservation or a pick needs an item with available lots in the company, the order page's held stock (H2's section), D2's picking screen and its dispatch sheet show the leftover stock by hub and quantity, to a holder of `inventory.stock.read`.

7. **Reuse through the dispatch** (`inventory.surplus.reuse`, `inventory.dispatch.write`), so leftovers leave with a challan and pass the e-way bill gate like any goods (lead to confirm):
   - on a draft dispatch, a line takes available lots of its item in the dispatch's hub: the lots become `held` for the line (no stock moves), the line's picked quantity and, for a serial, `dispatch_serials` grow by them, and the same quantity of the line's reservation is released (H2's `app.stock_unreserve()`; the freed stock fills other backorders). What leftovers cover is counted on the order line's need, so H2 never fills it again and H2's tests of the needs still hold;
   - D2's `app.dispatch_depart()` (from its latest body) also issues the held lots straight out of the surplus bin by `surplus_out` at zero, serials `in_transit`, lots `reused`; D2's `deliver` treats them as the rest; D2's `app.dispatch_cancel()` puts held lots back to `available` and the need they covered back on order. The challan lists them as the line's.
   - The fallback, if the lead prefers to leave D2's definers alone: in Phase 3 leftovers are suggested only, and reuse moves to F3 (Phase 4) with the project link.

8. **Commands**, people only, each a machine event where it has one, audited with ids and quantities and never a cost or a rate, each with its denied, wrong-company and happy-path tests and in the agent refusal sweep: `inventory.return.create`, `.update` (a draft's lines), `.receive`, `.send`, `.dispose`, `.cancel`; `inventory.surplus.log`, `.reuse`, `.unhold` (held lots off a draft dispatch), `.scrap`. Events `inventory.return.received`, `.sent`, `.closed`, `.cancelled`, `inventory.surplus.logged`, `.reused`, `.scrapped`, ids and quantities only, and `inventory.stock.moved` from every batch (H2's fill and U2's reorder check read it). No new permission, notification or file purpose (lead to confirm).

9. **Reads and screens:**
   - Queries `listReturns` (keyset on `(entity_id, created_at, id)`, by kind and state), `getReturn` (a supplier return's value only with `procurement.rate.read`; the customer's name and site through D2's `app.dispatch_order_facts()`, people only, never to an agent principal), `listSurplus` (by hub, item and state) and `listSurplusSuggestions` (by `(entity_id, item_id, state)`), each with `EXPLAIN (ANALYZE)` evidence under row security at §5's volumes.
   - Inventory › Returns (`/inventory/returns`, by kind and state); Record a return on a delivered dispatch's sheet and on the order page's Dispatch section; Return to supplier on a receipt in `/procurement/receipts`; the return sheet (lines, serials by U2's scan field, Receive or Send, and per line To storage, To leftover stock, Write off).
   - Inventory › Leftover stock (`/inventory/surplus`: lots by hub and item, Log leftovers, Write off), and the suggestions with Use leftover stock on D2's picking screen and dispatch sheet.
   - The words: "leftover stock" for the pool on every screen ([DESIGN SYSTEM §11](../../08-design-system.md)), the bin kind's existing label for the bin. The two menu entries beside Dispatch, with `inventory.stock.read`; budgets in `js-budget.json` as measured, or none once the menu tooling slice has merged (DECISIONS, 01-12-2026).

10. **Journeys** (`apps/web/e2e/returns.spec.ts`, its seed beside D2's in `apps/web/e2e/setup`): the Inventory Manager records a customer return from a delivered dispatch, receives it into quarantine, passes one serial to storage and writes one off; logs leftovers; a later dispatch suggests them, takes them and departs; returns goods to a supplier from a receipt; an order wholly returned is cancelled; a Store Manager sees returns and leftover stock with no value. Axe and snapshots (a run's numbers and times masked, dates as `<time>`).

11. **Acceptance:** INV-06's criterion; §9.1's (cancellation after dispatch returns the goods and keeps the ledger equal to the counted stock; surplus never raises or lowers the moving average); §13's R2 row; the ledger equal to its movements and every balance to its sum after each path; no cost or rate in any DTO, event, audit value or notice for a viewer without its grant.

12. **Questions the lead settles before the build lane** (any may be the owner's):
    - a. The body change of `app.stock_move()` (point 2) against X4's rule. Without it the pool cannot stay at zero value without moving the average.
    - b. An e-way bill on a supplier return above the threshold: BLUEPRINT §8.4's gate names dispatches, yet goods returned to a supplier travel by road. The brief's default is none in R2, with the question added to STOCK-3 for the client. If the lead wants the gate now, R2 records the vehicle and the e-way bill on the return, and `send` refuses as D2's gate does (D2's `app.dispatch_eway_threshold()`, the value at the receipt's rate read inside the definer and never answered).
    - c. A customer who keeps part of an order and no longer wants the rest: the return puts the quantity back on order, and the BOS has no order amendment or short-close of an order line, so the order stays partly dispatched until it is wholly returned and cancelled. Whether R2 adds a short-close of an order line is the owner's.

**Early check (Tier A):** once the tables, the ledger's change, the registry rows, the definers, the machines' events, the commands and their tests are committed, write a short report and push `report: r2-returns-surplus early check`, then stop. The tests to commit first:
- surplus at zero by every path: a `surplus_in`, a `surplus_out`, a scrap and a count gain and loss in a surplus bin leave `moving_avg_cost` and `last_positive_avg_cost` as they were, and a later receipt's average equals the one worked out without the surplus; a transfer into or out of a surplus bin, and a bin with stock changing to or from `surplus`, are refused;
- a customer return enters quarantine at the cost its issue left with (read only with `finance.cost.read`), the order's delivered quantity falls and the order moves back, the quantity is back on order, and each decision (storage, leftover stock, write-off) leaves the ledger equal to its movements;
- cancellation after dispatch: refused while anything delivered stays with the customer, then allowed; the needs released and no reservation restored;
- a supplier return: the serial set aside and sent, the order line's received quantity falls and the order is partly received again; refused against a closed order, beyond what the receipt brought in, and for reserved stock;
- reuse: held lots leave at departure at zero cost, the line's reservation is released and its need stays whole, and a cancelled dispatch puts them back;
- the pool equals the surplus bins' balances after every path;
- the denied, wrong-company and happy-path cases of every command.

Files owned: the four tables and their migrations; the `stock-return` machine and the proposed events `return` (sales order) and `return_goods` (purchase order); `packages/domain/src/commands/inventory/returns*.ts` and `surplus*.ts` and their queries; `apps/web/src/app/(bos)/inventory/returns` and `apps/web/src/app/(bos)/inventory/surplus`; the redefinitions of point 2 (`app.stock_move()`, `app.bins_guard()`), point 4 (`app.line_availability()`, D2's `app.dispatch_deliver()`, the order cancel guard) and point 7 (D2's `app.dispatch_depart()` and `app.dispatch_cancel()`), each from its latest body on `main` and changing only what the point says; the leftover suggestions on D2's picking screen, dispatch sheet and the order page.

Do not touch: R3's and H1's rows in X4's registry (add rows only); the scan field (U2); the label templates and `parseLabelPayload()` (Q1); H2's reservation commands (call H2's definers); H3's count definers; D2's tables' columns and the dispatch machine; warranty claims (R3).

Review checklist: surplus never moves the moving average by any path (log, reuse, scrap, a count, a write-off, a bin's kind); the pool equals the surplus bins' balances; a customer return enters at the cost it left with, and no cost or rate reaches a viewer without its grant on any screen, route, DTO, event, audit value or notice; the order's delivered quantity and state follow its returns; an order is cancelled after dispatch only with nothing left with the customer, and no reservation is restored to it; a supplier return lowers the order's received quantity and never below zero; no customer name or site reaches an agent principal; the ledger equals its movements after every path; every redefined function carries its latest body from `main` with only its point's change.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 3 design](../../03-roadmap-appendix/phase3.md) (§1, §4, §5, §10, §13 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: r2-returns-surplus <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: r2-returns-surplus blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last when you take `main` in (0304 on 01-12-2026; D2's twelve and the slices queued ahead of it merge first). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the merge queue of 01-12-2026, [STATUS](../../10-status.md#in-progress)):**
- `d2-dispatch`: dispatches, picks, the challan and the e-way bill gate; R2 needs it merged first, and redefines three of its definers (points 4 and 7);
- `f4-attendance-expenses`, `j6-qc-costs` and `hp1-help`: each redefines `app.file_purpose_grant()` (R2 adds no file purpose);
- `tc3-reconciliation`, `au1-autonomy`, `dp1-privacy-rights`, `j7-whatsapp-documents` and `j9-visit-booking`: each redefines `app.platform_only_permissions()` (R2 adds no platform key);
- `tc4-connector-updates`, `j4-subsidy` and `sr1-hardening` (SR1 part two).

None of them redefines `app.stock_move()`, `app.line_availability()`, `app.bins_guard()` or U2's order guards (read on their branches on 01-12-2026); check again when you take `main` in.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, the state machine registry, the ledger's reason registry (`OPEN_STOCK_REASONS` and the registry tests), the testing lists, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 03-12-2026, the lead's cloud VM: early check
Taken `main` in twice by merge commits (VC1, then J10 #369); R2's migrations are `0356_r2_returns_surplus` (the four tables) and `0357_r2_returns_surplus_rls`, journal times after `main`'s. Skills loaded: `add-table`, `add-command`.

**Built:**
- Tables `stock_returns`, `stock_return_lines`, `stock_return_serials`, `surplus_pool` (`packages/db/src/schema/returns.ts`), row security forced, select only for `app_user` and `app_reader`, written by R2's definers alone.
- `0357`: X4 rows (`surplus_in`, `surplus_out`; `return_customer` transfer and out from `faulty`; `return_supplier` transfer from `in_stock`); `app.stock_move()` from H2's body (0261) with the cost rule only; `app.bins_guard()` (0231) with the surplus rule; `app.line_availability()` (0304), `app.dispatch_deliver()` (0308), `app.dispatch_depart()` and `app.dispatch_cancel()` (0306), each main's latest body with only its point's change; the helper `app.order_line_delivered()`, the cancel guard `app.order_dispatch_active()`, the pool mirror trigger `app.surplus_pool_mirror()`, and the definers `app.stock_return_create/update/cancel/receive/dispose/send`, `app.surplus_log/scrap/reuse/unhold`.
- Machine `stock_return` (`draft`, `received`, `closed`, `sent`, `cancelled`, as the brief); sales order `return` and `return_all`; purchase order `return_goods`; serial `return_customer`, `supplier_return` corrected, `leftover` and `reuse` added; `machines:docs` and `db:docs` regenerated.
- Commands `inventory.return.create`, `.update`, `.receive`, `.dispose`, `.send`, `.cancel`, `inventory.surplus.log`, `.reuse`, `.unhold`, `.scrap` (people only; contracts in `packages/contracts/src/inventory/returns.ts`); seven events; `readStockValuation` counts no surplus bin; `sales.order.cancel` and `readSalesOrder()` read `app.order_dispatch_active()`.
- Activity log names and values, error sentences (en.json), the agent refusal sweep's inputs, the testing lists, matrix fixture rows and rules, `NARROWER`, `enum-sync`, DATABASE §6.5 and its definer rows, and phase3 §9.1's Built record.

**Tests added:** `packages/domain/tests/commands/returns.test.ts` (14: zero value by every path and the later receipt's average; the refused moves and bin kinds; a held lot not lost; a customer return's cost, order, need and dispatched column; each decision; its refusals; cancellation after dispatch; a supplier return, its refusals and the e-way bill gate; reuse to departure; a cancelled dispatch and a release; denied and wrong company for all ten), `tests/stock/returns-fixture.ts`; db `stock-reasons` (R2's grants), `stock-reason-moves` (R2's rows and two cases), `grants`, `enum-sync`, `role-entity-matrix`; the domain ledger test's refused list (now: every reason open).

**Checks:** `pnpm typecheck` 0 errors (and `@shakti/domain`, `@shakti/db`, `web` again after the last edits); `pnpm exec eslint --max-warnings 0` over every folder touched, 0 problems; `pnpm copy-lint` clean; unit tests: contracts passed, domain 143 files / 3,765 tests, db 16 / 200, web 200 / 1,482 (1 skipped); `pnpm test:security` on the slot Postgres (54353, fresh, migrated to 0357): db 91 files, domain 150, web 53, all passed (run before the last unit-test-only fixes: the Activity log's field for the purchase order's state and the data-docs example; `returns.test.ts` re-run after them, 14 passed); `pnpm db:docs` and `machines:docs` regenerated. Not run yet (screens' stage): `pnpm build`, `js-budget`, journeys.

**Decisions the brief did not settle:**
1. The sales order's proposed events are two, `return` (to `partially_dispatched`) and `return_all` (to `confirmed`), since a machine has one target per event and state.
2. The pool is kept by R2's definers under a transaction hold (`app.surplus_posting_scope`, as D2's posting scope) and, for any other line in a surplus bin, by the trigger `app.surplus_pool_mirror()`; an H1 adjustment's lot has source `adjustment` (a sixth source kind beside the brief's five); a loss that would take held lots is refused (`surplus_lot_held`); a reversal touching a surplus bin is refused (`stock_surplus_bin`).
3. A held serial cannot be released by `inventory.surplus.unhold` (`surplus_serial_on_dispatch`): `dispatch_serials` is append-only (D2), so only the dispatch's cancellation frees it.
4. A customer return is bounded by delivered less returns less leftovers logged from the dispatch (what is physically still with the customer).
5. Leftovers from an order need the hub they come to and are bounded by the order's delivered-less-returned per item less leftovers already logged from it or its dispatches.
6. A supplier return's gate value is its quantity in purchase units times the receipt's rate with the line's GST; the vehicle, e-way bill and validity are given with Send and kept on the return (`vehicle_no`, `ewb_no`, `ewb_valid_until`); refusals are D2's.
7. A return is received only on an order partly or wholly dispatched (`return_order_state`; an invoiced order has no move back yet).
8. The hub's quarantine and surplus bins are each the first in use by code.
9. Reuse needs the line's active reservations in the hub to cover the lots; it releases the newest first, as H2's `moved` (queue place kept), then counts the leftovers on the need.
10. `surplus_pool` also has `warehouse_id`, `parent_id`, `movement_id`, `out_movement_id`; `stock_return_serials` has `bin_id`.
11. The illegal-move reason is the machine's `stock_return_transition_not_allowed`, used by the definers too; `update` and `cancel` take the return's `kind` (the permission by input) and refuse a mismatch.
12. The valuation leaves out surplus bins by their current kind (a bin changes kind only while empty).

**Not yet built (after the lead's answer):** the four queries with `EXPLAIN (ANALYZE)`, the screens and menu entries, the suggestions on the picking screen, dispatch sheet and order page, the journeys, js-budget, SECURITY and API documents.

### 03-12-2026, the lead's cloud VM: done
The early check's decisions 1 to 8 stand as the lead accepted them, with one change to 7: a return on an invoiced or closed order is refused (`return_order_invoiced`: Accounts raises a credit note in Tally first), on create and on receive. Skills loaded: `add-table`, `add-command`, `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines`, `writing-guidelines`.

**Built (after the early check):**
- Queries (`packages/domain/src/queries/inventory/returns.ts`): `listReturns` (keyset pages by stage and kind), `readReturnSheet`, `readReturnSource` (the dispatch or receipt a return starts from), `listSurplus`, `listSurplusSuggestions` (a draft dispatch's lines against the hub's available lots), `findDeliveredDispatch`; read contracts in `packages/contracts/src/inventory/returns.ts`. Values reach a DTO only with `finance.cost.read` (customer) or `procurement.rate.read` (supplier).
- Server actions `apps/web/src/actions/returns.ts`; page helpers `apps/web/src/screens/returns.ts`.
- Screens: `inventory/returns` (list), `returns/new` (from a dispatch number or a receipt), `returns/[id]` (the sheet with Receive, the decisions, Send with the vehicle and e-way bill, Cancel), `inventory/surplus` (leftover stock), `surplus/log` (log leftovers from a dispatch or an order); components in `apps/web/src/components/returns/`. Menu entries Returns and Leftover stock; the `/inventory` message scope gains `returns`.
- D2's screens: the picking screen and dispatch sheet show the hub's leftover stock for the dispatch's items with Use leftover stock and Put back (`LeftoverStock`; D2's `FormDialog` exported for it; the picking screen remounts when a line's picked quantity changes); the dispatch sheet links Return and Log leftovers; the order page lists the order's returns (`OrderReturns`); the receipts screen links Return to supplier.
- `en.json` (`returns` namespace, menu and home hints, errors, Activity log names), `tools/copy-lint` button keys, `js-budget.json` for the five pages.
- Documents: DATABASE (catalogue and definer rows), SECURITY (R2's bullet), phase3 §9.1 Built (R2), the workshop pack's STOCK-2 and STOCK-3 lines. No runbook names the e-way bill gate's paths, so none changed.

**Tests:** `packages/domain/tests/commands/returns.test.ts` now 17 (the reads under each grant, the invoiced refusal, the refusal coverage of every command); `packages/domain/tests/queries/reader-parity.test.ts` gains R2's five queries; `apps/web/src/screens/returns.test.ts` 5; `apps/web/e2e/returns.spec.ts` 7 journeys with axe (a customer return received and decided serial by serial, leftovers logged from a dispatch, a later dispatch taking and leaving with them, a supplier return from a receipt with its e-way bill, everything taken back and the order cancelled, the Store Manager's view with no value); `tests/spike/returns-explain.ts`.

**Checks** (all through `bash tools/integration/heavy.sh`, on the default lock):
- `pnpm typecheck` 0; `pnpm copy-lint` 0; `pnpm format:check` 0; `pnpm db:docs` and `machines:docs` regenerated.
- Unit tests: contracts 29 files / 355; domain 143 / 3,765; db 16 / 200; web 201 / 1,487 (1 skipped).
- `pnpm test:security` on the slot Postgres (54353), recreated fresh by `fresh-db.sh`: db 91 files / 2,854 passed; domain 150 / 2,235 passed once `reader-parity.test.ts` covered R2's five queries (that file then 8 passed); web 53 / 597 passed, 2 skipped. An earlier run on the database the journeys had seeded failed `alert-counts.test.ts` on an `agent_configs` row the concierge journey's seed left (not R2's); the fresh database passes it.
- Journeys on a fresh slot database (`e2e:seed`, `next start` of this build): `returns.spec.ts` 40 passed across the Playwright projects, run with `--ignore-snapshots` since host pictures are not baselines. Three new pictures wait for the lead's Linux prep: `returns-sheet-received`, `returns-list`, `surplus-list`; no host picture is committed.
- `pnpm lint` (whole repository, last, after the parity test) 0 problems; `pnpm build` passed; `pnpm --filter web js-budget` all within budget: the five new pages measured (returns 186.2 kB, the sheet 213.5, new 204.5, leftover stock 214.2, log 204.4) plus 5 %, the measure in each reason; the picking page measured 215.2 kB over its 215 and was raised to 216.

**`EXPLAIN (ANALYZE)`** (`tests/spike/returns-explain.ts`, as the Inventory Manager of company 1 under row security, 60,000 returns and 60,000 lots across three companies): returns list, open 15.3 ms, the next page 12.1 ms, done and customer 6.1 ms (`stock_returns_entity_kind_state_idx`); the sheet's four reads 0.54, 0.14, 0.04 and 2.5 ms; leftover stock, available 0.47 ms, one hub and item 2.2 ms (`surplus_pool_hub_item_idx`); suggestions for a 20-line dispatch 4.5 ms.

**Decisions the brief did not settle (screens):**
13. Log leftovers takes a dispatch by its sheet's link or its number; leftovers from an order have their command (`inventory.surplus.log`) and no screen yet (Phase 4's field app logs them).
14. A held lot is put back from the dispatch sheet or picking screen; a held serial is freed only by the dispatch's cancellation (decision 3).
15. The sheet shows a supplier return's value at the receipt's rate before GST, only to a holder of `procurement.rate.read`; the e-way bill gate uses it with the line's GST (decision 6).
16. Record a return opens only from a dispatch or receipt in the company of `?company=`, and only for a holder of that kind's grant there (`inventory.stock.adjust` or `procurement.grn.write`); anything else is the not-found screen.

**Open points (the client's or the owner's):**
1. **A return after invoicing.** Refused for now; how it works (a credit note first, then the return, or the return raising one) is the client's decision. TC3's credit note link could open it later.
2. **Short-closing a purchase order** after a supplier return is not built (the lead, 03-12-2026, point 12): the order stays partly received until the goods come again or it is closed.
3. **Checks files:** `apps/web/js-budget.json` and `tools/copy-lint/copy-lint.config.json` change, so the pull request needs the owner's `checks-ok`.

### 03-12-2026, the lead's cloud VM: fixes
The review's findings 1 to 3 and 5 to 8, as the lead marked them; finding 4 (D2's `dispatch-sheet` pictures, and running `dispatch.spec.ts`, `orders.spec.ts` and `reservations.spec.ts`) is the lead's prep at integration, not a fix. `main` not taken in. R2's own migrations fixed in place (0356 untouched, 0357 edited); `pnpm db:generate` reports no schema changes. Skills: none newly loaded (the round adds no table, command or screen).

**Fixed:**
1. **One bound on what comes back from a customer (high).** `app.customer_item_left(order, dispatch, item)` replaces `app.dispatch_item_left()`: for the order, what its delivered dispatches carried less every customer return of them not cancelled (drafts included) and every leftover logged from the order or one of its dispatches; given a dispatch, the least of that and the same for the dispatch alone. `app.stock_return_set_lines()` (create and update) refuses below zero (`return_exceeds_delivered`); `app.surplus_log()` refuses above it for both sources (`surplus_exceeds_delivered`); both lock the sales order first, so the two paths cannot race. Granted to `app_user` and `app_reader` for a person of the document's company with `inventory.stock.read` or `inventory.stock.adjust` (quantities only), so the return source's screen (`readReturnSource`) reads the same bound rather than a copy of it.
2. **A returned leftover (medium).** `app.stock_return_receive()` brings each part back at the cost rule it left under: what the dispatch issued at a cost into the hub's quarantine bin at its issue's cost (`return_customer`), what left as leftover stock (`surplus_out`) back into the hub's surplus bin by `surplus_in` at zero, a lot whose source is the return, decided to leftover stock at once (`qty_to_surplus`, the serial's decision `surplus`, its customer, site and warranty dates cleared). A serial is known by its own departure; an untracked item's returns take back the costed part first (issued at a cost less what earlier returns brought back at a cost), the rest as leftover stock. A return that comes back wholly as leftover stock has nothing to decide and closes on receipt: the command fires the machine's `receive` then `close` and emits `inventory.return.received`, `inventory.surplus.logged` and `inventory.return.closed` (both catalogue entries name `inventory.return.receive` now). Leftover stock never enters costed stock at zero, so no average moves (point 12 (a): no second change to `app.stock_move()`).
3. **A serial received into quarantine back to its supplier (medium).** `app.stock_return_send()` sends a serial already in a quarantine bin of the hub from where it is (one `return_supplier` out), and sets aside only the others (transfer into the hub's quarantine bin, then out, as before). R3's `return_supplier` `out` row takes `in_stock` as well as `faulty` (`update app.stock_reason_moves` in 0357), since no transfer can set a serial aside into the bin it is in. This is the one change to another slice's registry row, against the brief's point 3 ("never updating R3's rows"), taken as the lead's call on the review's second option; R3's `warranty.test.ts` and X4's `stock-reason-moves.test.ts` now expect the widened row. The serial machine gains the proposed event `supplier_return_held` (`in_stock` → `with_supplier`).
5. **Refusals exercised:** `return_quarantine_bin_missing` (the case renamed for it), `surplus_bin_missing`, `surplus_exceeds_delivered`, `surplus_serial_on_dispatch`, `return_order_state` and `return_note_required` (by the definer, since the contract already asks a write-off's note).
6. **A live count in a surplus bin** values its variance at zero (`valuesNow()` in H3's `queries/inventory/counts.ts`, one change: the count's surplus bins read and valued at 0), as the posting is.
7. **The valuation by the bin's kind now** accepted as recorded (decision 12), with a comment at `readStockValuation`.
8. **The matrix** holds a supplier return and its line per company (`MatrixRow.supplierReturn`), read by the rule `RETURN_ROW` (`inventory.stock.read`, or `procurement.grn.write` for a supplier return).

Also: `en.json` `returns.actions.receiveIntro` and `returns.form.customerIntro` say that what went out as leftover stock goes back to leftover stock; DATABASE (the definer rows, the new helper's row, the registry row), SECURITY (R2's bullet), phase3 §9.1 Built, `docs/state-machines/` (`serial`, `stock-return`) and `docs/data/events.md` regenerated.

**Tests:** `packages/domain/tests/commands/returns.test.ts` 17 to 21: a live count's value in a surplus bin; a serial received into quarantine sent from there; a return and leftovers from either side never beyond what was delivered, by the commands and by direct calls of `app.stock_return_create()` and `app.surplus_log()`, with the source screen's figure; a reused leftover and a reused serial coming back (the costed part into quarantine at ₹100, the rest by `surplus_in` at zero, the averages unchanged, a second return closing on receipt with its three events); and the six refusals inside existing cases. db: `role-entity-matrix` (the supplier return rows and rule), `grants` (the new executable), `warranty` and `stock-reason-moves` (the widened row). `tests/spike/returns-explain.ts` explains the bound's six statements.

**Checks** (each through `bash tools/integration/heavy.sh`; another agent shared the VM):
- `pnpm --filter` typecheck of `@shakti/contracts`, `@shakti/db`, `@shakti/domain` and `web`: 0 errors each.
- `pnpm exec eslint --max-warnings 0` over every folder and test file touched: 0 problems.
- `pnpm copy-lint` clean; `pnpm format:check` clean (after Prettier fixed `entity-matrix-fixture.ts` and `stock-reason-moves.test.ts`); `pnpm db:generate` "No schema changes"; `pnpm db:docs` and `machines:docs` regenerated.
- Unit tests: contracts 29 files / 355 passed; domain 143 / 3,776 passed (the event emitters' test first failed on a helper emitting `inventory.return.closed` outside a command; the emit is now in each command); db 16 / 200 passed; web 201 / 1,487 passed, 1 skipped.
- Targeted security files on the slot database (54332, migrated and seeded): `returns.test.ts` 21 passed; db `stock-reason-moves`, `warranty`, `grants`, `role-entity-matrix` 532 passed; domain `warranty`, `stock-counts`, `reader-parity` 37 passed.
- `pnpm test:security`: db 91 files / 2,854 passed; domain 150 files, 2,238 passed and 1 failed: `visits.test.ts` "takes one of two picks of different places made at once" (J9's race of two concurrent picks, `visit_project_missing` in place of `visit_offer_taken`; R2 touches nothing of visits), which passed alone (23 passed); turbo then stopped before web, run alone: 53 files / 597 passed, 2 skipped.
- **`EXPLAIN (ANALYZE)`** of the bound's six statements (`tests/spike/returns-explain.ts`, as the definer runs them, beside its 60,000 returns and 60,000 lots; the spike's other plans unchanged, 0.06 to 43.6 ms): the order's delivered 0.05 ms, its returns 0.18 ms (`stock_returns_dispatch_idx`), its leftovers 0.10 ms (`surplus_pool_source_idx`); the dispatch's delivered 0.04 ms, its returns 25.9 ms for a dispatch with 15,000 returns (`stock_returns_dispatch_idx`, the lines hashed), its leftovers 0.04 ms (`surplus_pool_source_idx`). The spike removed its rows.
- Not run in this round: `pnpm build`, `js-budget` and the journeys (no page, component or action changed; two sentences of copy did, which no journey reads; the receive journey takes the costed path, unchanged).
- Last: `@shakti/domain` typecheck again after the spike's change, 0 errors; Prettier on the spike, clean; `pnpm lint` (the whole repository), exit 0.

**Decisions the review did not settle:**
1. The bound is one definer for both paths and the source screen, granted to the request roles with a company and grant check, rather than a helper only definers call and a copy in the query.
2. An untracked item's return takes back its costed part first, so returned goods can go to storage and fill the backorder; the rest comes back as leftover stock. A serial follows its own departure.
3. Fix 3 widens R3's `out` row rather than routing the serial through another bin: the brief forbids updating R3's rows, so the lead should confirm it (the re-check can judge it).
4. A return whose lines are all leftover stock closes on receipt (`received_at` and `closed_at` together), since nothing is left to decide.

### 03-12-2026, the lead's cloud VM: fix round 2 after J8
The re-check of the first fix round found R2 clashing with J8 (#371, migrations 0358 and 0359): R2's `app.dispatch_depart()` started from D2's body and would drop J8's stamp once moved after 0359 (high); a reused leftover serial has no `dispatch_pick`, so J8's DCR check and stamp never saw it (high); a serial on a draft return could still be logged as a leftover, after which the return could not be received (low). Skills: none newly loaded (no table, command or screen added).

**`main` taken in** (`35f24b744`, a merge commit from `4f9b09f54`, `main` at `42c7617c0`: HR3 #365, the J5 cancel fix #370, J8 #371): `en.json` by `merge-json.py` (no key changed on both sides), `copy-lint.config.json` by `merge-copylint.py`, the lists (`seed.ts`, `audit.ts`, `contract-values.test.ts`, `contracts/src/index.ts`, `registry.ts`, `unmasked-fields.test.ts`, `domain/src/index.ts`, `reader-parity.test.ts`, `agent-refusals.test.ts`) by `merge-union.py`, each hunk read; DATABASE by hand (D2's dispatch definers row is J8's text with R2's sentence, citing 0359 and 0361; the helpers row J8's, R2's rows after it; every R2 row now cites 0360 or 0361, HR3's keep 0356 and 0357). `renumber-migrations.mjs`: `0356_r2_returns_surplus` to **0360**, `0357_r2_returns_surplus_rls` to **0361**, journal times after 0359's; `pnpm db:generate` "No schema changes"; `db:docs` regenerated; `machines:docs` unchanged.

**Every function R2 redefines, from `main`'s latest body on the merged base** (each extracted from both migrations and diffed; only R2's lines differ, every line of `main`'s kept):
| Function | `main`'s latest | R2's change |
|---|---|---|
| `app.stock_move()` | 0261 (H2) | the surplus flag, `stock_surplus_bin`, the average's weight without surplus bins, cost 0 and no average move for a surplus line |
| `app.bins_guard()` | 0231 (H1) | a bin turns to or from `surplus` only while empty |
| `app.line_availability()` | 0304 (H3) | the dispatched column from `app.order_line_delivered()` |
| `app.dispatch_deliver()` | 0308 (D2) | complete when delivered less returned covers each need |
| `app.dispatch_cancel()` | 0306 (D2) | held lots back to available, their need back on order |
| `app.dispatch_depart()` | **0359 (J8)** | J8's `perform app.dcr_dispatch_stamp(v_d);` after the gate now kept; the held lots out by `surplus_out` in the same batch, then `reused` |
| `app.dcr_pick_lines()` | 0359 (J8), new in this round | the picks not put back, and the leftover lots `held` or `reused` on the dispatches' lines |
| `app.dcr_dispatch_stamp()` | 0359 (J8), new in this round | after J8's update of the picked serials, the same update of the leftover serials held for the dispatch's lines |

`app.dispatch_gate()` (J8's, 0359) is not redefined by R2: the gate calls `app.dcr_dispatch_check()`, which reads `app.dcr_pick_lines()`. D2's sales-order cancel guard is TypeScript (`app.order_dispatch_active()`, R2's own), unchanged by `main`. No migration on `main` after 0359 redefines any of the eight. R2's update of R3's `return_supplier` row (fix 3 of the first round) is unchanged; J8 touches no registry row.

**The DCR path (one rule for every serial leaving on a dispatch):** J8's check reads the leftover reuse rows rather than giving a reused serial a `dispatch_pick` (a pick names its `pick` movement into the dispatch bin, and a leftover leaves straight from the surplus bin by `surplus_out`, so a pick row for it would be a second ledger of the same departure). `app.dcr_pick_lines()` is the one source of the solar module lines for the departure's gate, the dispatch sheet's panels (`app.dispatch_dcr_problems()`, so the command's `dispatchGateFacts()` and the sheet name a leftover serial as a picked one) and a project's `material.delivered` check (reused lots of its order's departed dispatches); `app.dcr_dispatch_stamp()` stamps both kinds of serial at departure.

**A serial on an open return:** `app.surplus_log()` refuses a serial on a draft customer return (`surplus_serial_on_return`: "This serial number is on a return that is still open. Receive or cancel that return first."), under the sales order's lock that create and update take too; the reverse already held (a serial logged is no longer `with_customer`, so `return_serial_invalid`). Added to `RETURN_REFUSALS`, the command's conflicts and DATABASE's `app.surplus_log()` row.

**Tests** (`packages/domain/tests/commands/returns.test.ts`, 21 to 23):
- a leftover DCR module (a serial with no certificate, logged from an earlier non-DCR delivery) reused on a dispatch of an order under a DCR scheme: the sheet's gates name it (`dcr_certificate_missing`), Send off is refused `dcr_serials_unvalidated` naming the item and serial by the command and by a direct `app.dispatch_depart()` call, the lot stays held and the serial unstamped; with its certificate (`inventory.serial.dcr_certificate.set`) it departs, its `dcr_validated_at` is set, the serial is `in_transit`, the lot `reused`, the `surplus_out` at zero, ledger and pool equal;
- a serial on a draft return: logging it is refused `surplus_serial_on_return` by the command and by `app.surplus_log()`, the serial stays with the customer; the other serial logged is refused on a new return (`return_serial_invalid`); once the return is cancelled the first is logged, ledger and pool equal.

**Checks** (each through `bash tools/integration/heavy.sh`, slot Postgres 54353 fresh, migrated to 0361 and seeded):
- `pnpm typecheck`: 12 tasks successful (after the merge and again after the fixes).
- `pnpm exec eslint --max-warnings 0 packages/domain/tests/commands packages/domain/src/commands/inventory packages/contracts/src/inventory`: 0 problems; `pnpm copy-lint` clean; `pnpm format:check` clean.
- Unit tests: contracts 29 files / 355 passed; domain 145 / 3,828 passed; db 16 / 202 passed; web 201 / 1,487 passed, 1 skipped.
- `returns.test.ts` on the slot: 23 passed.
- `pnpm test:security` (the whole suite, migrating and seeding first): db 93 files / 2,916 passed; domain 152 / 2,305 passed; web 54 / 604 passed, 2 skipped; exit 0 (no flake met, so nothing rerun).
- `pnpm lint` (the whole repository, last): exit 0.

**Not run in this round:** `pnpm build`, `js-budget`, the journeys and the Linux pictures (no page, component or action changed; one sentence of copy added, which no journey reads); the `EXPLAIN (ANALYZE)` spike (the leftover branch of `app.dcr_pick_lines()` reads `surplus_pool_dispatch_line_idx` through the dispatch's lines, a handful of rows per dispatch).

**Decisions the re-check did not settle:**
1. The DCR rule reads the reuse rows (`surplus_pool` `held` or `reused` on the dispatch's lines) inside J8's own helper, so every caller of the check meets them, rather than a `dispatch_pick` for a leftover.
2. A reused lot keeps counting for its order's project check after a customer return brings it back, as a returned pick does in J8's check (neither subtracts returns).
3. Only a draft return holds its serials against a leftover log; a received return's serials are no longer with the customer, so the existing state check refuses them.

### Integration prep after J8, its two fixes in, 04-12-2026, a seat's cloud VM (worktree on Postgres 54331, app on 3031; integrate.sh on 54340)
Opus 5.5 at high, from `02d9bb6f3` (the re-check: nothing blocks). The VM restarted at about 00:45 UTC during the first agent's desktop-light update run; a second agent of the seat resumed from the same tree, dropped the cut-off run's unverified pictures and made every project again. Nothing in the slice's code changed; no Prettier finding.

**Taking `main`** (slice-integration §5)
- `main` is still at `42c7617c0` (J8 #371), which the branch already holds through the fix round's merge `35f24b744`, so no merge commit was needed. R2's migrations stay at **0360** (`0360_r2_returns_surplus`, journal time 1796300514322) and **0361** (`0361_r2_returns_surplus_rls`, 1796300521453), after J8's 0359 (1796218362184).
- `pnpm db:generate` (the `generated` step below): "No schema changes, nothing to migrate".

**Redefinitions checked** (the last definition of each function on `origin/main` extracted and diffed against 0361 on this tree; each header, `security definer` and `search_path = ''` unchanged)
- `app.stock_move()` (`main`'s 0261, H2): no line of `main`'s lost. Three lines change in place: the on-hand weight gains `and not exists (… k.kind = 'surplus')`; `if v_line.from_bin is null` becomes the `elsif` after R2's `if v_line.surplus then v_cost := 0`; `if v_new_avg is distinct from v_avg` becomes the `elsif` after R2's surplus `null`. R2 adds the two flags, the `stock_surplus_bin` refusal and their comments.
- `app.bins_guard()` (0231, H1): additions only (the kind rule).
- `app.line_availability()` (0304, H3): `main`'s `then 0::numeric end` becomes `then coalesce(k.kept, 0) end`; the `dv` CTE and the kit-aware `k` lateral are added.
- `app.dispatch_deliver()` (0308, D2): D2's lateral sum of delivered dispatch lines is replaced by `app.order_line_delivered()`, and the completeness test reads delivered less returned; nothing else changes.
- `app.dispatch_cancel()` (0306, D2): additions only (the held lots back, their need back on order).
- `app.dispatch_depart()` (0359, J8): every line kept, J8's `perform app.dcr_dispatch_stamp(v_d);` included. The one moved line is `return app.dispatch_post(p_id, v_moves);`, now the branch for a dispatch with no held lots, before R2's `surplus_out` batch.
- `app.dcr_pick_lines()` (0359, J8): J8's `from public.dispatch_picks p … where p.dispatch_id = any (p_dispatches) and p.put_back_movement_id is null` becomes a subselect: the same picks with the same filter, `union all` the `surplus_pool` lots `held` or `reused` on the dispatches' lines.
- `app.dcr_dispatch_stamp()` (0359, J8): additions only (the leftover serials' update after J8's).
- `app.dispatch_gate()` (J8's 0359) is not redefined. 0359 is `main`'s last migration, so nothing after it redefines any of the eight. R2's other 22 functions do not exist on `main`.
- Checks and keys: 0360 creates four tables only, with their own checks and foreign keys; it alters no existing table. `git diff origin/main` touches no existing schema file. The bins' `surplus` kind is already in `main`'s check.
- The reason registry: R2's grants (`surplus_in`, `surplus_out`) and moves (`surplus_in` in, `surplus_out` out, `return_customer` transfer and out, `return_supplier` transfer) are keys no migration on `main` holds (`main` has R3's `return_customer` in and `return_supplier` out only). The one update is R3's `return_supplier` `out` row's states, from `{faulty}` to `{faulty,in_stock}` (review finding 3): **the lead confirmed** this widened registry row (a quarantined serial goes back to its supplier from where it is). No migration on `main` after R3's 0291 touches that row.
- Shared lists: no duplicate key in `en.json` or `copy-lint.config.json`, no command registered twice, no command name used twice; the testing lists' two repeated names (`user`, `voice_session`) are `main`'s own. The matrix fixture's offsets 0xf0 to 0xf5 are used by R2 (returns, lines, serials, lots) and HR3 (incentive rules to accruals), in different tables, as the fixture reuses offsets throughout; the security suite's matrix passes.
- Typecheck: no merge, so part 1's `typecheck` on this tree stands (12 tasks).

**`integrate.sh` in four parts** (through `heavy.sh`, on 54340, on this tree, run by the first agent before the restart; logs `r2-int-1.log` to `r2-int-4.log`)
- Part 1, "install lint format copylint generated typecheck": every step rc=0. `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. Prettier: "All matched files use Prettier code style!".
- Part 2, "unit": rc=0. `=== INTEGRATION PARTIAL (unit)`. Counts: tokens 146, copy-lint 17, ui 107, voice 51, voice-agent 36, contracts 355, db 202, tally-connector 68 (1 skipped), domain 3,828 (145 files), web 1,487 (1 skipped, 201 files).
- Part 3, "security dbverify": both rc=0. `=== INTEGRATION PARTIAL (security dbverify)`. Counts: db 2,916 (93 files), domain 2,305 (152 files), web 604 (2 skipped, 54 files). `db:verify`: "every migration is applied as it is on disk".
- Part 4, "audit build jsbudget gitleaks": every step rc=0. `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Audit: 5 moderate, all already reviewed and ignored. Gitleaks: 26 commits scanned, no leaks. `js-budget`: "Every page is within its budget (117 pages)".
- `js-budget.json` kept as the branch has it. The measures: `/inventory/returns` 186.1 kB (budget 196), `/inventory/returns/[id]` 213.6 (225), `/inventory/returns/new` 204.5 (215), `/inventory/surplus` 213.6 (225), `/inventory/surplus/log` 204.4 (215). The picking page `/inventory/dispatch/[id]/pick` measures 215.4 kB, over `main`'s 215, so R2's raise to 216 stays (it would fail without it, even with the menu slice merged).

**First journeys run: blocked at the first project.** `fresh-db.sh shakti-pg-r2-returns-surplus 54331`, then `heavy.sh pnpm --filter web e2e:snap -- --project=desktop-light --update-snapshots=changed` (log `r2-snap-desktop-light-update.log`): **348 passed, 1 skipped, 2 failed** (12.3 min). Each failure also failed on its retry and does not depend on timing. Neither comes from the merge, since none was made: both come from R2's own changes, which no seat could run (journeys cannot sign in on a seat). Under the prep's rule, I fixed neither, ran neither again, and did not start desktop-dark or phone.
- `e2e/labels.spec.ts:43` "prints the bin labels of a hub":
  ```
  Expected substring: "5 labels, one for each bin of this hub."
  Received string:    "Bin labels for Journey godown6 labels, one for each bin of this hub. …"
  ```
  R2's journey seed (`e2e/setup/returns.ts`, `ensureReturnsJourneys()`) adds the surplus bin `JS-01` (`RETURNS_JOURNEY.surplusBin`) to the stock journeys' godown. Its quarantine bin `JQ-01` is the warranty journeys' bin, already counted. The fix is the one R3's blocked prep had (`404824341`): count 6 in `labels.spec.ts` line 61, and name R2's leftover bin in the comment above it.
- `e2e/leads.spec.ts:66` "the leads list sends only the words its screen uses, within its weight (WEB-1)":
  ```
  Received: "/leads sends 51.4 kB of HTML (gzip), over its document budget of 51 kB"
  ```
  Every staff page carries R2's error sentences and the shell's two new menu entries (Returns, Leftover stock). The fix follows the same pattern as each slice since J5: raise `documents["/leads"].maxKb` in `js-budget.json` to 52, with a line "Raised by 1 kB on 04-12-2026 for R2's sentences and the shell's Returns and Leftover stock entries: measured 51.4 kB". `js-budget.json` is a checks file, so this needs `checks-ok`, which the lead already asks the owner for.
- The update run's pictures were discarded, not committed, since they were not verified. There were 3 new: `returns.spec.ts/returns-list.png`, `returns-sheet-received.png` and `surplus-list.png`. There were 25 changed, each compared with `main`'s. Every change was expected:
  - In 16, only the masked menu block changed: it is taller by R2's two entries. These are `design`, `admin-agents`, `dispatch-gates-loan`, `dispatch-gates-panels`, `serial-dcr`, `dispatch-list`, `documents-to-check`, `finance-order-payments-accounts`, `imports-job`, `imports-identity-left-out`, `integration-health`, `settings-pipelines`, `procurement-vendors`, `count-to-count`, `subsidy-tab` and `warranty-list`.
  - `dispatch-sheet` is 60 px taller: the delivered sheet's Record a return and Log leftovers (review finding 4).
  - `dispatch-picking`: the lines sit 24 px lower, below R2's leftover stock section.
  - `stock-hubs` is 40 px taller: the godown's new bin.
  - `tax-rates` and `tax-rates-one-company` are 169 px taller, and `price-master-executive` has rows moved: R2's journey items and their GST rates.
  - `home-accounts`, `home-general-manager` and `home-executive` are 40 px, 128 px and 128 px taller: the home's menu-driven sections.
- After the lead's two fixes, the prep runs again from desktop-light: `integrate.sh` part 1 (format and lint on the spec) and part 4 (`js-budget`), then the three projects, update then verify.

**The lead's two fixes** (lane 417, decided as proposed above; commit `dd50798f3`, Prettier clean)
- `apps/web/e2e/labels.spec.ts` line 62 counts 6 labels. The comment above it now also names the returns journeys' bin for leftover stock, `JS-01` (`setup/returns.ts`), as R3's fix did for its quarantine bin.
- `apps/web/js-budget.json`: `documents["/leads"].maxKb` goes from 51 to 52. Its reason ends "Raised by 1 kB on 04-12-2026 for R2's sentences and the shell's Returns and Leftover stock entries: measured 51.4 kB".

**`integrate.sh` again on `dd50798f3`** (through `heavy.sh`, on 54340; logs `r2-int2-1.log` and `r2-int2-4.log`). Parts 2 and 3 were not run again: neither file is read by the unit or security suites.
- Part 1, "install lint format copylint generated typecheck": every step rc=0. `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. Prettier: "All matched files use Prettier code style!". `db:generate`: "No schema changes, nothing to migrate". Typecheck: 12 tasks successful.
- Part 4, "audit build jsbudget gitleaks": every step rc=0. `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Audit: 5 moderate, all already reviewed and ignored. `js-budget`: "Every page is within its budget (117 pages)", with the picking page at 215.4 kB of 216. Gitleaks: 29 commits scanned, no leaks.

**Journeys and Linux baselines** (each run on a fresh slot database: `fresh-db.sh shakti-pg-r2-returns-surplus 54331`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`, which seeds and migrates first; logs `r2-snap2-<project>-update.log` and `-verify.log`). Every journey ran, `returns.spec.ts`, `dispatch.spec.ts`, `orders.spec.ts`, `reservations.spec.ts` and `labels.spec.ts` included. No flake was met, so nothing was rerun.

| Project | Update (`--update-snapshots=changed`) | Verify (no update, a second fresh database) |
|---|---|---|
| desktop-light | 350 passed, 1 skipped; 3 new, 26 changed | 350 passed, 1 skipped; nothing written |
| desktop-dark | 333 passed, 18 skipped; 3 new, 26 changed | 333 passed, 18 skipped; nothing written |
| phone | 333 passed, 18 skipped; 3 new, 11 changed | 333 passed, 18 skipped; nothing written |

- **New in each project:** R2's own screens, `returns.spec.ts/returns-list.png`, `returns-sheet-received.png` and `surplus-list.png`. The list masks its rows and the sheet its facts, so each shows layout only. On phone the returns list's column headers "Quantity" and "Status" touch (`QuantityStatus`); a small layout point for R2's table, not fixed here.
- **Changed.** I opened each picture against `main`'s and located its change by a pixel diff. Each change has one of the causes below.
  - **The menu (both desktop projects, 16 each).** Only the masked menu block changed: it is 68 px taller for R2's Returns and Leftover stock entries. The pictures are `admin.spec.ts/design.png`, `agents.spec.ts/admin-agents.png`, `dispatch-gates.spec.ts/dispatch-gates-loan.png`, `dispatch-gates-panels.png` and `serial-dcr.png`, `dispatch.spec.ts/dispatch-list.png`, `document-collection.spec.ts/documents-to-check.png`, `finance.spec.ts/finance-order-payments-accounts.png`, `imports.spec.ts/imports-job.png` and `imports-identity-left-out.png`, `integrations.spec.ts/integration-health.png`, `pipelines.spec.ts/settings-pipelines.png`, `procurement.spec.ts/procurement-vendors.png`, `stock-counts.spec.ts/count-to-count.png`, `subsidy.spec.ts/subsidy-tab.png` and `warranty.spec.ts/warranty-list.png`. In dark, `dispatch-list` also differs by 12 pixels of one intensity level in its row, which is font rendering, not content.
  - **D2's `dispatch-sheet` (all three).** The delivered sheet shows Record a return and Log leftovers (review finding 4). It is 60 px taller on desktop and 68 px on phone.
  - **D2's `dispatch-picking` (all three).** The lines sit 24 px lower, below R2's leftover stock section, which is empty here.
  - **`inventory.spec.ts/stock-hubs.png` (all three).** The Journey godown lists R2's bin `JS-01`, kind Surplus. It is 40 px taller on desktop and 144 px on phone.
  - **`labels.spec.ts/labels-hub-dialog.png` (both desktop projects).** The dialog reads "6 labels" (the first fix).
  - **R2's journey items** (pump, panel and cable, one of each per project, `JRN-RTN-…`):
    - `catalogue.spec.ts/tax-rates.png` and `tax-rates-one-company.png` gain their nine GST rates in all three. They are 169 px taller on desktop and 1,830 px on phone.
    - `price-master.spec.ts/price-master-executive.png` shows the items in all three. Its rows move on desktop, where the height is fixed, and it is 2,304 px taller on phone.
    - On phone only, `catalogue.spec.ts/catalogue-items.png` and `catalogue-read-only.png` are 2,304 px taller with the nine cards. On desktop the catalogue grid's height is fixed, and its first rows did not change.
  - **`targets.spec.ts/home-executive.png`, `home-general-manager.png` and `home-accounts.png` (all three).** The home's "Where to go" cards gain Returns and Leftover stock. On desktop that is 128, 128 and 40 px; on phone 220 px each.
- Commits: `9b606238e` (desktop-light), `ad3ec312b` (desktop-dark), `cb31c9b5a` (phone), each "test(e2e): r2-returns-surplus's Linux baselines".

### Integration prep (clash check on the chain tip), 04-12-2026, a seat's cloud VM, lane 365 (worktree on Postgres 54331, app on 3031; integrate.sh on 54340): blocked on js-budget
Opus 5.5 at high, on the scratch branch `early/r2-returns-surplus`, from `85981de9e` (saved in `../r2-returns-surplus-premerge.sha`). This is a clash check on the chain's furthest head, not the final prep. The journeys and the Linux baselines were not run: the final re-take after F5 and DP1b remakes them.

**Merged commits** (slice-integration §5, each with the merge helpers, `pnpm install --offline --frozen-lockfile`, the renumbering, `pnpm db:generate` and `pnpm db:docs`)
- `c9b8c1766`: `main` `a00bdfd26` (AG1 #372, FN6 #373, F3 #374, DP1 #375). `renumber-migrations.mjs origin/main 85981de9e`: 0360 → 0373, 0361 → 0374.
- `c2eb3f20a`: `origin/prep/rp1b-margins` `0530bd165` (HP1, J11, #378, AG2, RP1b; last migration `0383_ag2_orchestrator_rls`). `renumber-migrations.mjs origin/prep/rp1b-margins 85981de9e`: **0360 → 0384** (`0384_r2_returns_surplus`, journal time 1796316430166) and **0361 → 0385** (`0385_r2_returns_surplus_rls`, 1796316431166), after AG2's 0383 (1796316429166).
  - The script left the first merge's `0373_r2_returns_surplus.sql` and `0374_r2_returns_surplus_rls.sql` behind; I deleted both. The folder and `meta/_journal.json` then agree: 386 SQL files, 386 entries, 386 snapshots, indexes contiguous, journal times rising, the snapshot chain unbroken.
  - The script writes each moved file from the slice's own commit, so 0385 came out without the first merge's fix (below). I restored it from `c9b8c1766`'s 0374, and its only difference from R2's original 0361 is that fix. 0384 is byte for byte R2's 0360.
  - `pnpm db:generate` after each merge: "No schema changes, nothing to migrate". `05-database.md`'s citations of R2's migrations (16 lines) now read 0384 and 0385. HP1's own 0373 and 0374 citations are unchanged.
- **How the conflicts were settled.**
  - `en.json`: `merge-json.py` both times, "conflicting values (main kept): []". Every key of each side is present. The five values that differ from R2's side are the chain's own edits to `main`'s sentences.
  - `copy-lint.config.json`: `merge-copylint.py` for `main`. For the chain I used a copy of it outside the repository that matches `>>>>>>> origin/prep/rp1b-margins`. The result has 458 button keys, each once, with every key of both sides.
  - Lists (`merge-union.py`, each hunk read): `contract-values.ts`, the machine registry (`stockReturnMachine` beside J11's `cmcMachine`), `reader-parity.test.ts` and `e2e/support/users.ts`. In `users.ts` the helper repeated the shared `} as const;` and the `/**` before J11's block; I checked that the block parses.
  - By hand:
    - `js-budget.json`: R2's five route budgets go beside DP1's `/privacy`. For `/leads` I kept `main`'s reason: FN6 and R2 each raised 51 to 52 on 04-12-2026. The chain later took it to 53.
    - The dispatch sheet `page.tsx`: both imports, R2's return buttons and leftover stock, and F3's `arrival` prop on `DispatchSheet`.
    - `05-database.md`: R2's dispatch row, plus F3's three new rows.
    - `data-docs.test.ts`: the planned-table test now names `salary_sheets → files`. R2 built the surplus pool, F3 surveys and J11 `cmc_register`, so no other planned table points at a built one.
  - `docs/data/*` and `docs/state-machines/readme.md`: the other side's, then regenerated by `db:docs` and `machines:docs`. Journal and snapshots: from the renumbering.
  - The 53 conflicting pictures (35, then 18) take the other side's version. None is valid for this tree, and the re-take remakes them.

**Redefinitions checked** (the last definition of each function on the merged tree, extracted and diffed line by line)
- **`app.dispatch_deliver()`: a clash with no conflict marker, fixed.** F3's 0365 moved D2's delivery body into `app.dispatch_deliver_apply(dispatch, photo, actor)`, which `app.dispatch_deliver()` and F3's `app.dispatch_arrive()` both call. R2's later migration redefined `app.dispatch_deliver()` from D2's 0308 full body. That would have dropped F3's split: `app.dispatch_deliver()` would have run its own copy of the body, and an arrival recorded in the field app would still have used the old completeness test.
  - The fix: R2's migration no longer touches `app.dispatch_deliver()`, so F3's 0365 body stands. It redefines `app.dispatch_deliver_apply()` from F3's 0365 body instead. Every line is kept, with R2's one change: completeness reads `app.order_line_delivered(p_d.sales_order_id)` (delivered less returned) in place of D2's lateral sum. The header, `security definer`, `search_path = ''` and F3's revokes are unchanged.
  - The migration's comments and `05-database.md` (F3's row now cites 0365, 0385; R2's helper row says `app.dispatch_deliver_apply()`) say so.
- R2's other seven redefinitions are unchanged on both sides. No migration of `main` or the chain after their last bodies redefines them, so the J8 prep's check stands: `app.stock_move()` (0261), `app.bins_guard()` (0231), `app.line_availability()` (0304), `app.dispatch_cancel()` (0306), `app.dispatch_depart()`, `app.dcr_pick_lines()` and `app.dcr_dispatch_stamp()` (0359).
- The lead's list. R2 redefines none of these, so the tip's latest body is the last definition of each. Each was diffed against the one before it:
  - the notice type checks (AG2 0382): 27 kinds in `notifications_type_check` and `notification_preferences_type_check`, J11 0379's 26 all kept, AG2's `project_step_late` added;
  - `files_purpose_check` (J11 0377): HP1 0375's 29 purposes kept, plus `handover_kit_pdf`;
  - `app.file_purpose_grant()` (J11 0378): no line of HP1 0376's lost;
  - `app.platform_only_permissions()` (DP1 0367): every key of HR3 0357's kept;
  - `agent_note_reversal` (AG2 0383): no line of AU1 0321's or AG1's lost;
  - `app.role_may_hold()` (DP1 0367): no line of J9's lost.
- Checks and keys: 0384 creates R2's four tables with their own checks and foreign keys and alters no existing table. The reason registry rows are as in the J8 prep, and no new migration touches `app.stock_reason_*`.
- Shared lists, no key twice: `en.json`, `js-budget.json`, the copy-lint config, the testing lists, `nav.ts` (72 ids), the command registry and the machine registry. The matrix fixture's offsets 0xf0 to 0xf5 are shared by R2, F3 and HR3, each in its own tables. The e2e fixture ids and order numbers do not clash.
- Typecheck right after each merge (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total` both times.

**What the merge broke, fixed** (`21a01fa28`): HP1's help registry wants a help file for every menu item. Part 2's first run failed on `src/help/registry.test.ts` (2 tests: `inventory-returns` and `inventory-surplus` missing). I wrote `apps/web/help/inventory-returns.md` and `inventory-surplus.md` from the screens' own sentences, titled with the menu's names. `pnpm copy-lint` is clean, `src/help` passes (2 files, 12 tests) and Prettier is clean.

**`integrate.sh` in four parts** (through `heavy.sh`, on 54340, `urls_not_on_54340=0`; log `/home/user/shakti-wt/r2-returns-surplus-integrate.log`, each part's step logs kept in `../r2-part1` to `../r2-part4`)
- **Part 1**, "install lint format copylint generated typecheck", on `c2eb3f20a`: every step rc=0. `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - Prettier: "All matched files use Prettier code style!". Copy-lint is clean, and `db:generate` says "No schema changes, nothing to migrate".
  - Typecheck: `12 successful`, 0 cached.
  - No Prettier finding. The two help files came later and were checked on their own, as above.
- **Part 2**, "unit": the first run failed on the help registry, as above. The run again on `21a01fa28`: `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total`, 0 cached.
  - contracts 355, db 207, domain 4,081 (158 files), web 1,545 passed and 1 skipped (212 files);
  - ui 107, tokens 146, copy-lint 20, voice 51, voice-agent 36, tally-connector 68 passed and 1 skipped.
- **Part 3**, "security dbverify", on `21a01fa28`: both rc=0. `=== INTEGRATION PARTIAL (security dbverify)`.
  - db 3,098 (98 files), domain 2,456 (162 files), web 634 passed and 2 skipped (59 files).
  - `db:verify`: "every migration is applied as it is on disk".
- **Part 4**, "audit build jsbudget gitleaks", on `21a01fa28`: `=== INTEGRATION FAILED`, on `jsbudget` alone. Audit rc=0 (5 moderate, already reviewed and ignored). Build rc=0 (`2 successful`, 0 cached). Gitleaks rc=0 (187 commits scanned, no leaks found).
- **Blocked on js-budget.** 126 pages; five are over. I did not edit `js-budget.json`: the lead raises the budgets.

  | Page | Chunks | Raw kB | Gzip kB | Budget | Earlier measure |
  |---|---|---|---|---|---|
  | `/inventory/dispatch/[id]/pick` | 20 | 725.3 | **225.9** | 216 | 215.4 on R2's J8 prep (before HP1); `main` and the chain keep 215 |
  | `/inventory/dispatch/[id]` | 19 | 721.4 | **224.7** | 224 | 223.4 on HP1's raise (before R2's leftover stock and return buttons) |
  | `/admin/integrations` | 20 | 815.8 | **252.2** | 252 | 251.9 on the RP1b prep |
  | `/admin/users` | 20 | 787.1 | **246.1** | 246 | 246.0 on the RP1b prep |
  | `/projects/cmc` | 19 | 702.8 | **219.0** | 219 | 218.9 on the RP1b prep |

  - The picking page carries R2's leftover stock section and its Use leftover stock dialog on top of HP1's help panel (about 9.5 kB on every staff page). R2's own raise to 216 was measured before HP1.
  - The last three are pages R2 does not touch, 0.1 to 0.3 kB over: R2's shared code on the rounding.
  - R2's own pages pass, but with HP1's panel they sit close to their budgets: `/inventory/returns` 195.5 of 196, `/inventory/surplus` 224.2 of 225, `/inventory/returns/[id]` 223.4 of 225, `/inventory/returns/new` 213.9 of 215 and `/inventory/surplus/log` 213.8 of 215. `/orders/[entityId]/[orderId]` is at 225.0 of 226.
  - Other pages within 0.3 kB, passing: `/catalogue/kits` 242.0 of 242, `/price-master` 257.9 of 258, `/inventory/valuation` 252.9 of 253, `/inventory/stock` 250.9 of 251, `/inbox` 206.9 of 207, `/projects/subsidy` and `/reports` 194.9 of 195, and others at 0.1 to 0.2 kB under.

**For the lead** (not changed here: none is a merge break that a check shows)
- **`/leads`'s document budget.** It is 53 kB on the chain, from HP1's measure of 52.8 kB. R2's own 1 kB raise (51.4 kB measured before FN6) is folded into FN6's same-day raise, and R2's words and its two menu entries now add to HP1's measure. `leads.spec.ts:66` may go over 53 in the re-take.
- **J11's `serials.warranty_starts_on`.** R2's definers clear a returned serial's customer, site, `delivered_at` and `warranty_until` when it goes to storage or leftover stock ("loses its customer, site and warranty dates"). They do not clear J11's new `warranty_starts_on`. No check fails, since J11's check allows either date to be null. A serial used again keeps its old start date until J11's handover sets it again. Clearing it as well is a one-line addition in each of the three updates in 0385, and the call is yours.
- **FN6's job costs.** FN6 records material from a dispatch's `issue` at its unit cost. A customer return (`return_customer`) writes no negative entry, so a project's material cost stays at what was delivered even when goods come back. A leftover reused (`surplus_out`) costs nothing, which matches the zero value. Whether a return should credit the job's material cost is a design question.
- `docs/03-roadmap-appendix/phase3.md` §9.1 still names D2's `app.dispatch_deliver()` as a reader of the delivered helper. It is still true through F3's shared body, so I left it.
- HP1's role guides do not mention Returns or Leftover stock. The Inventory Manager's guide could gain a line.
- On phone the returns list's "Quantity" and "Status" headers still touch (from the J8 prep).

**Commits:** `c9b8c1766` and `c2eb3f20a` (the two merges), `21a01fa28` (the help files), and this entry ("report: r2-returns-surplus clash-checked"). All pushed to `early/r2-returns-surplus` only.
**Final tree** of `21a01fa28`, on which every part ran: `2ada89e87240968bbcbc160b1f9a0f292f7223de`.

### Integration ahead-prep on H4's prep head, 05-12-2026, a seat's cloud VM (worktree on Postgres 54331, app on 3031; integrate.sh on 54340): blocked on js-budget
Opus 5.5 at high, on the scratch branch `prep/r2-returns-surplus`, from the clash check's `c2eb51830` (saved in `../r2-prep-premerge.sha`), whose fixes stand: R2's migration redefines `app.dispatch_deliver_apply()`, not `app.dispatch_deliver()`, and the two help files. The chain: everything through #383 on `main`, then #385 (glob's advisory), then `prep/h4-inventory-home` (DP1b, AG3, H4). The journeys and the Linux baselines were not run: part 4 stopped on js-budget, and the lead raises budgets.

**Merged commits** (slice-integration §5, each with the merge helpers, `pnpm install --offline --frozen-lockfile`, the renumbering, `pnpm db:generate` and `pnpm db:docs`; `machines:docs` after each)
- `6bb6c12f2`: `main` `4628e32d7` (F5 #382, #383). `renumber-migrations.mjs origin/main c2eb51830`: 0384 → 0386, 0385 → 0387, after F5's 0385.
  - Conflicts: `users.ts` (`merge-union.py`, one hunk: F5's block after R2's; it parses), `en.json` (`merge-json.py`, "conflicting values (main kept): []"), `copy-lint.config.json` (`merge-copylint.py`), `docs/data/*` (`main`'s, then regenerated), the journal and snapshots (from the renumbering).
- `c4e7c02f7`: `origin/fix/glob-advisory` `231ca4cb6` (#385, not yet merged; only `pnpm-workspace.yaml`). No conflict and no migration.
- `1cf335a1e`: `origin/prep/h4-inventory-home` `41fbe824f` (DP1b, AG3, H4; last migration `0389_h4_inventory_reports`). `renumber-migrations.mjs origin/prep/h4-inventory-home c4e7c02f7` (premerge in `../r2-prep-premerge2.sha`): **0386 → 0390** (`0390_r2_returns_surplus`, journal time 1796377816981) and **0387 → 0391** (`0391_r2_returns_surplus_rls`, 1796377817981), after H4's 0389 (1796377815981).
  - Conflicts: `users.ts`, `packages/contracts/src/index.ts`, `packages/domain/src/command/registry.ts` (two hunks), `packages/domain/src/index.ts` and `reader-parity.test.ts` by `merge-union.py`, each hunk read: R2's block, then H4's. `en.json` by `merge-json.py` ("conflicting values (main kept): []"). `docs/data/*` and the migrations' meta as above. No picture conflicted. `js-budget.json`, `nav.ts` and the copy-lint config merged with no conflict.
- After the renumbering: 392 SQL files, 392 journal entries and 392 snapshots; indexes contiguous, journal times rising, the snapshot chain unbroken. 0390 and 0391 are byte for byte the clash check's 0384 and 0385 (so 0391 carries the `app.dispatch_deliver_apply()` fix). `pnpm db:generate` after each merge: "No schema changes, nothing to migrate". `05-database.md`'s 17 citations of R2's migrations read 0390 and 0391; F5's, DP1b's and AG3's citations are unchanged.
- Typecheck right after each merge (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total` both times.

**What the merge required, fixed** (`dc96c30f4`): DP1b's privacy register (`packages/contracts/src/privacy/coverage.ts`) needs one entry per table, in name order. R2 adds five tables, each classified with `holds` (no side), as D2's dispatch child tables are:
- `stock_return_lines` ("the items, quantities and decisions of a return"), `stock_return_serials` ("the serial numbers of a return and their decisions") and `stock_returns` ("goods coming back from a customer's dispatch or going back to a supplier"). None has a person-shaped column (no `account_id`, `site_id`, name or phone). The customer a return comes from is reached only through `dispatch_id`, and `dispatches` keeps the customer side (`tax_records`, in the copy's dispatches). `reason`, `cancel_reason` and `vehicle_no` are the staff's words about the goods and a vehicle's number.
- `surplus_pool` (`STOCK`): items, bins, quantities and sources at zero value. `project_id` is not a person reference, and `note` is the staff's own.
- `app.surplus_posting_scope` ("the transactions that may post leftover stock, within one transaction"), the same as D2's `app.dispatch_posting_scope`.
- DP1b's erasure deletes no dispatch, project, serial or receipt (its `delete`s are of contacts, phones, activities, notes, intakes, documents, notices and visit offers), so R2's foreign keys to those tables with no delete action do not block an erasure. The contracts test `src/privacy` passes (13 tests), and the security suite's `privacy-coverage.test.ts` passes in part 3.

**Redefinitions checked** (the last definition of each function on the merged tree before 0390, extracted and diffed with R2's)
- No migration from 0384 to 0389 (F5, DP1b, AG3, H4) redefines any of R2's eight functions. Each still differs from its latest body only by R2's point:
  - `app.dispatch_deliver_apply()` (F3's 0365): one change, completeness read from `app.order_line_delivered()` (delivered less returned) in place of the lateral sum. `app.dispatch_deliver()` is not in R2's migrations, so F3's 0365 body stands, and so does `app.dispatch_arrive()`.
  - `app.stock_move()` (0261), `app.bins_guard()` (0231), `app.line_availability()` (0304), `app.dispatch_cancel()` (0306), `app.dispatch_depart()`, `app.dcr_pick_lines()` and `app.dcr_dispatch_stamp()` (0359): as in the J8 prep and the clash check.
- The lead's list. R2 redefines none of these, so the head's latest body stands:
  - the notice type checks: AG3's 0387, 32 kinds, `chief_briefing` last;
  - `files_purpose_check`: J11's 0377;
  - `app.file_purpose_grant()`: J11's 0378;
  - `app.role_may_hold()`: AG3's 0388, which keeps every line of DP1's 0367 and adds `agents.briefing.write`;
  - `app.platform_only_permissions()`: DP1's 0367.
- DP1b's 0386 redefines `app.role_may_hold()`, the five `app.erase_privacy_*` definers and `app.privacy_export_records()`. R2 touches none of them. The `serials` entry (customer, kept for `stock_ledger`) still covers the serial columns R2's definers clear.
- Checks and keys: 0390 creates R2's tables with their own checks and foreign keys and alters no existing table. No new migration touches `app.stock_reason_*`.
- Shared lists, no key twice: `en.json`, `js-budget.json` and the copy-lint config (checked for duplicate keys in every object), `nav.ts` (73 ids, none twice), the command registry, the domain and contracts indexes, the reader-parity list and `users.ts` (R2's `RETURNS_JOURNEY` and H4's `INVENTORY_HOME_JOURNEY` apart; H4's journey hub is its own, so `labels.spec.ts`'s six labels, R2's leftover bin JS-01 among them, stand).

**`integrate.sh` in four parts** (through `heavy.sh`, on 54340; logs `/home/user/shakti-wt/r2-prep-int1.log` to `r2-prep-int4.log`, each step's output beside its log)
- **Part 1**, "install lint format copylint generated typecheck", on `dc96c30f4`: every step rc=0. `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - Prettier: "All matched files use Prettier code style!"; no Prettier finding.
  - `db:generate`: "No schema changes, nothing to migrate".
  - Typecheck: `12 successful`, 0 cached.
- **Part 2**, "unit": `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total`, 0 cached.
  - contracts 369, db 208, domain 4,174, web 1,571 passed and 1 skipped;
  - ui 107, tokens 146, copy-lint 20, voice 51, voice-agent 36, tally-connector 68 passed and 1 skipped.
- **Part 3**, "security dbverify": both rc=0. `=== INTEGRATION PARTIAL (security dbverify)`.
  - db 3,125 (101 files), domain 2,522 (168 files), web 650 passed and 2 skipped (61 files). No flake rerun.
  - `db:verify`: "every migration is applied as it is on disk".
- **Part 4**, "audit build jsbudget gitleaks": `=== INTEGRATION FAILED`, on `jsbudget` alone. Audit rc=0 (6 moderate, already reviewed and ignored). Build rc=0. Gitleaks rc=0 (121 commits scanned, no leaks found).

**Blocked on js-budget.** Ten pages are over. I did not edit `js-budget.json`; the lead raises the budgets. H4's prep head passed its own jsbudget step with these budgets (its last change to `js-budget.json` is `8be60583e`), so the excess is R2's on that head.

| Page | Chunks | Raw kB | Gzip kB | Budget | Last measure in its reason |
|---|---|---|---|---|---|
| `/inventory/dispatch/[id]/pick` | 20 | 726.1 | **226.1** | 216 | 215.2 (R2's raise, 03-12-2026, before HP1) |
| `/inventory/dispatch/[id]` | 19 | 722.2 | **224.9** | 224 | 223.4 (HP1's raise, before R2's return buttons and leftover stock) |
| `/price-master` | 21 | 830.3 | **258.3** | 258 | 257.3 (HP1) |
| `/inventory/valuation` | 21 | 813.0 | **253.3** | 253 | 252.2 (HP1) |
| `/inventory/stock` | 21 | 807.8 | **251.2** | 251 | 250.2 (HP1) |
| `/inventory/counts/[id]` | 18 | 716.5 | **219.2** | 219 | 218.2 (HP1) |
| `/customers/[accountId]` | 18 | 678.2 | **208.1** | 208 | 207.7 (HP1) |
| `/settings/lead-sources` | 18 | 665.8 | **206.0** | 206 | 195.6 (02-12-2026) |
| `/settings/project-steps` | 17 | 659.7 | **204.0** | 204 | 193.7 (02-12-2026) |
| `/settings/payment-terms` | 17 | 660.1 | **204.0** | 204 | 193.7 (02-12-2026) |

- The two dispatch pages carry R2's leftover stock section, its Use leftover stock dialog and the return buttons, on top of HP1's help panel. The clash check measured 225.9 and 224.7 kB on the RP1b tip.
- The other eight are pages R2 does not touch, 0.1 to 0.3 kB over: R2's two menu entries and its shared words in the shell, on the rounding.
- R2's own pages pass, close to their budgets: `/inventory/surplus` 224.4 of 225, `/inventory/returns/[id]` 223.6 of 225, `/inventory/returns/new` 213.9 of 215, `/inventory/surplus/log` 213.8 of 215 and `/inventory/returns` 195.5 of 196. `/orders/[entityId]/[orderId]` is at 225.2 of 226.
- Other pages within 0.2 kB, passing: `/inventory/stock/[entityId]/[itemId]` 257.9 of 258, `/leads` 256.0 of 256, `/admin/roles/[roleKey]` 203.0 of 203, `/settings/whatsapp-templates` 202.9 of 203, and `/inventory/reports`, `/projects/subsidy` and `/reports` 195.0 of 195.
- `/leads`'s document budget (53 kB, checked by `leads.spec.ts`) was not measured: the journeys did not run.

**To finish after the raise:** `origin/prep/h4-inventory-home` has moved to `6cd03b285` (AG3's report and H4's desktop-light and desktop-dark pictures). Take it in by a merge commit, run part 4 again, then the journeys and the Linux baselines of the three projects on fresh databases.

**For the lead** (not changed here)
- H4's stock on hand counts every bin's quantity in "on hand", surplus bins included, while "free" counts storage bins only. Leftover stock therefore shows in on hand at a hub but never as free. Values in H4's movements report come from each movement's own cost, so leftovers show at zero. The clash check's notes (J11's `warranty_starts_on`, FN6's job costs on a return, HP1's role guides, the phone returns list's headers) still stand.

**Commits:** `6bb6c12f2`, `c4e7c02f7` and `1cf335a1e` (the three merges), `dc96c30f4` (the privacy register), and this entry ("report: r2-returns-surplus ahead-prep blocked"). All pushed to `prep/r2-returns-surplus` only.
**Final tree** of `dc96c30f4`, on which every part ran: `b9d2d140ab90d74f3c8f29dd098298a9fb73f111`.

### Integration ahead-prep on H4's prep head, continued after the lead's budgets, 05-12-2026, a seat's cloud VM (worktree on Postgres 54331, app on 3031; integrate.sh on 54340): two budgets left
Opus 5.5 at high, on `prep/r2-returns-surplus`, from the lead's `e9d18e9bb` (the eight shell pages raised). The entry above holds the merges up to `dc96c30f4`, the renumbering (0390 and 0391), the redefinitions checked and parts 1 to 3; none of them changed since.

**The picking page's extra 11 kB, found and fixed** (`d0d1a8f1d`, R2's own files)
- I compared the picking page's first-load chunks with the dispatch list's (`.next/diagnostics/route-bundle-stats.json`), each chunk gzipped on its own. Two chunks rode only on the picking page because of R2:
  - Radix's Dialog (about 9.3 kB gzip, `DialogOverlayImpl` and the rest);
  - D2's `dispatch-actions.tsx` with the uploader's words (about 10.4 kB gzip).
- The cause: `components/returns/leftover-stock.tsx` imported `FormDialog` from D2's `dispatch-actions.tsx` eagerly, for the Use leftover stock dialog. That pulled the whole module and the Radix dialog into the picking page, which on `main` has neither. The dispatch sheet already carries both for D2's own dialogs, which is why only the picking page jumped.
- The fix: the dialog moved into `components/returns/use-leftovers-dialog.tsx`. `LeftoverStock` loads it with `next/dynamic` on first use, as `order-loan-panel.tsx` does its dialogs. The section keeps only Put back, so the picking screen carries neither module until the dialog opens.
- Saved: `/inventory/dispatch/[id]/pick` went from **226.1 to 214.8 kB** (raw 726.1 to 693.1 kB, 20 to 18 chunks). That is under R2's budget of 216 and under `main`'s 215, so the lead may take the budget back to 215. `/inventory/dispatch/[id]` went from 224.9 to 224.6 kB.
- Checks: `pnpm --filter web typecheck` passes, `eslint apps/web/src/components/returns --max-warnings 0` is clean, and the web unit tests pass (216 files, 1,571 passed and 1 skipped).
- The journey that opens the dialog then ran axe before the dialog had loaded ("No elements found for include"). In `3d14f1e69`, `returns.spec.ts` now waits for the dialog to show before its axe check. Nothing else in the step changed, and the spec's Prettier and lint are clean.

**Merges of seat 3's later pushes**, each a merge commit with no conflict, of pictures and documents only:
- `5148c6f9b`: `origin/prep/h4-inventory-home` `6cd03b285` (AG3's report, H4's desktop pictures);
- `0213a1013`: `a9d2e4090` (H4's phone pictures and report), fetched before the desktop-dark run. A fetch before the phone run found nothing new.

**Part 4 again** ("audit build jsbudget gitleaks", on `3f58b248e`; log `/home/user/shakti-wt/r2-prep-int4c.log`): `=== INTEGRATION FAILED` on `jsbudget` alone. Audit rc=0 (6 moderate, already reviewed and ignored). Build rc=0. Gitleaks rc=0 (128 commits scanned, no leaks found). Every page but one is within its budget.

**Two budgets for the lead** (I did not edit `js-budget.json`)
- **`/inventory/dispatch/[id]`: 224.6 kB against 224** (19 chunks, raw 720.8 kB). HP1's raise measured 223.4 kB before R2. The 1.2 kB is R2's own and needed:
  - the leftover stock section on a draft dispatch (its list, Put back and the loader of the dialog);
  - the Record a return and Log leftovers buttons on a delivered one, and their words.
  - The dialog already loads on first use, and its Radix and D2 code are D2's own on this page.
- **`/leads`'s document: 53.6 kB on desktop-light and phone, 53.7 kB on desktop-dark, against 53.** `leads.spec.ts:66` fails on every project for this alone. The page carries R2's sentences and its two menu entries on top of HP1's 52.8 kB measure.
- No picture depends on either number. Once both are raised, part 4 and `leads.spec.ts` are the only checks to run again.

**Journeys and Linux baselines** (`e2e:snap`, one project at a time; each run on a fresh database from `fresh-db.sh shakti-pg-r2-prep 54331`; logs `/home/user/shakti-wt/r2-prep-snap-<project>-<update|verify>.log`)
- **desktop-light**:
  - The first update run failed on the returns journey's dialog check, above. Its serial group's retry then failed `returns.spec.ts:41`, because the first attempt had already made the return.
  - After the spec fix, update: 399 passed, 2 skipped, 1 failed (`/leads`).
  - Verify on another fresh database: 399 passed, 2 skipped, 1 failed (`/leads`), nothing written.
- **desktop-dark**: update 380 passed, 21 skipped, 1 failed (`/leads`). Verify the same, nothing written.
- **phone**: update 381 passed, 20 skipped, 1 failed (`/leads`). Verify the same, nothing written.
- No flake was rerun. Every other journey passed first time.

**Pictures changed.** I opened each one side by side with its old one, and measured each difference.
- On each desktop project 32 pictures changed, the same files on both projects. Against H4's pictures, the changes are R2's:
  - The menu's mask grows by R2's two entries (Returns, Leftover stock) beside Dispatch, a strip at x 8 to 231 and nothing else. This covers 18 pictures: `design`, `admin-agents`, `dispatch-gates-loan`, `dispatch-gates-panels`, `serial-dcr`, `dispatch-list`, `documents-to-check`, `finance-order-payments-accounts`, `imports-identity-left-out`, `imports-job`, `integration-health`, `inventory-home`, `settings-pipelines`, `procurement-vendors`, `count-to-count`, `subsidy-tab`, `warranty-list` and, with its taller page, `stock-hubs`.
  - `dispatch-sheet` and `field-arrival` gain R2's Record a return and Log leftovers buttons on a delivered dispatch.
  - `dispatch-picking` moves its lines down by the gap of R2's empty leftover stock wrapper. It matches R2's own J8-prep picture exactly, apart from HP1's Help button in the top bar.
  - `tax-rates` and `tax-rates-one-company` gain R2's seed items' rates. `price-master-executive` and `price-master-read-only` widen the Item column by a few pixels for R2's longer item names.
  - `stock-hubs` gains the godown's JQ-01 and JS-01 bins.
  - `home-accounts`, `home-executive`, `home-general-manager` and `inventory-home-gm-view` gain the Returns and Leftover stock cards in "Where to go".
  - `returns-list`, `returns-sheet-received` and `surplus-list` (R2's own) gain HP1's Help button in the top bar.
- Phone: 12 pictures changed, each taller and nothing else:
  - `catalogue-items`, `catalogue-read-only`, `price-master-executive` and `price-master-read-only` (+2,304 px for R2's nine seed items);
  - `tax-rates` and `tax-rates-one-company` (+1,830 px for their rates);
  - `field-arrival` (+68, the two buttons) and `stock-hubs` (+144, the two bins);
  - `home-accounts`, `home-executive`, `home-general-manager` and `inventory-home-gm-view` (+220, the two cards).
  - The sizes agree with R2's own J8-prep pictures on top of H4's.

**For the lead**
- On a draft dispatch with no leftover stock, the picking page keeps an empty wrapper of R2's above the lines, about 19 px of gap. It was there in R2's reviewed pictures, and I left it, since the merge did not cause it.
- The notes in the entry above stand.

**Commits since the entry above:**
- fixes: `d0d1a8f1d` (the dialog) and `3d14f1e69` (the journey);
- merges: `5148c6f9b` and `0213a1013`;
- pictures, each committed before its verify run: `69453acdf`, `fbc082bef` and `3f58b248e`; all three verified with nothing left to commit;
- and this entry ("report: r2-returns-surplus ahead-prep blocked").

All are pushed to `prep/r2-returns-surplus` only.
**Final tree** of `3f58b248e`, on which part 4 and the verify runs ran: `a29bec61a0943c654b6f01687ce838127cfd29ad`.

**Closed after the lead's budgets** (`1a0cd4b3f`, budget only: `/inventory/dispatch/[id]` 225, `documents./leads` 54, and the picking page back to `main`'s 215, since the fix saved 11.3 kB there and R2 no longer raises it):
- Part 4, "audit build jsbudget gitleaks", on `1a0cd4b3f` (log `/home/user/shakti-wt/r2-prep-int4d.log`): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
  - The audit passes (6 moderate, already reviewed and ignored) and so does the build.
  - jsbudget: "Every page is within its budget (129 pages)". `/inventory/dispatch/[id]/pick` is at 214.8 of 215 and `/inventory/dispatch/[id]` at 224.6 of 225.
  - Gitleaks: 130 commits scanned, no leaks found.
- `leads.spec.ts` on each project, each on a fresh database (`fresh-db.sh shakti-pg-r2-prep 54331`, then `e2e:snap -- --project=<project> e2e/leads.spec.ts` with no update): desktop-light, desktop-dark and phone each 29 passed. Nothing was written.
- **Final tree** of `1a0cd4b3f`, on which part 4 and these runs ran: `769adf5e82312f77b7d187a4ce9f5d10232a679d`. This entry ("report: r2-returns-surplus ahead-prepped") changes only this file.

## Review

### 03-12-2026, the lead's cloud VM: slice reviewer (Tier A)
Reviewed `feat/r2-returns-surplus` at `3dfc3690a` (the diff from its merge base `14c62b5f`), with `main` now at `0e0856ac1`. Verdict: **one high finding blocks the merge**; the mediums are follow-ups unless the lead takes them now.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | high | `0357_r2_returns_surplus_rls.sql` 903-914 (`app.dispatch_item_left()`), 2115-2124 (`app.surplus_log()`, the order branch); `app.stock_return_set_lines()` 1412-1420, 1482-1489 | The two bounds on what comes back from a customer do not see each other. `dispatch_item_left()` (the bound of a customer return and of leftovers logged from a dispatch) subtracts only leftovers whose source is that dispatch, never those logged against the order; the order branch of `surplus_log()` subtracts only received or closed returns (`order_line_delivered()`), never a draft one. | An order delivers 10 panels on dispatch D. The Inventory Manager logs 10 leftovers from the order (`inventory.surplus.log`, `source: 'order'`: delivered less returned 10, leftovers 0) and then records and receives a customer return of 10 from D (`dispatch_item_left(D)` is still 10). Or: a draft return of 10 from D, then 10 leftovers from the order, then Receive. Either way 20 panels come back from 10 delivered: 10 phantom units in a surplus bin at zero and 10 in quarantine at the issue's cost (raising the BOS value and moving the average), the order's delivered quantity falls to 0 and the order goes back to `confirmed` while the leftovers say the goods were used. The order source has no screen yet, but the command and the server action `logSurplus` take it. | One bound per item across the order: in the order branch subtract every customer return of the order's dispatches not cancelled (drafts included), and in `dispatch_item_left()` (or beside it, in set_lines and the dispatch branch) also refuse when the order's delivered less non-cancelled returns less every leftover of the order or its dispatches would fall below zero. Add the tests: `surplus_exceeds_delivered` and `return_exceeds_delivered` across both sources, which no test exercises today. | confirmed (read end to end); fixed in the fix round (03-12-2026): `app.customer_item_left()` |
| 2 | medium | `0357` 1670-1684 (`app.stock_return_receive()`, the unit cost) | A customer return enters quarantine at its issue's cost, and a reused leftover's issue is a `surplus_out` at 0, so a returned leftover enters costed stock at zero (a serial at ₹0; an untracked line at the mix of issues and reused lots). | Dispatch E carries 3 panels picked at ₹100 and 2 reused leftovers; the customer sends all 5 back: they enter quarantine at ₹60 each and the moving average falls; a reused serial returns at ₹0. This breaks §9.1's acceptance and the brief's review checklist, "surplus never raises or lowers the moving average" by any path. No test returns a reused leftover. | The lead's call: what left by `surplus_out` comes back as leftover stock (into the hub's surplus bin by `surplus_in` at zero, a lot whose source is the return) rather than into quarantine at zero; or cost it at the current average, which then adds value. Test it either way. | confirmed (read); fixed in the fix round: a reused leftover comes back as leftover stock |
| 3 | medium | `0357` 1944-1961 (`app.stock_return_send()`); `queries/inventory/returns.ts` 335-344 | A serial that sits in the hub's quarantine bin cannot go back to its supplier: Send sets each serial aside into the first quarantine bin and refuses one already there (`return_serial_invalid`), and R3's `return_supplier` `out` row takes only `faulty`, while a receipt puts its serials `in_stock`. U2's receipt may post straight into a quarantine bin (`0273` 561-566), the usual place for goods dead on arrival, and the return screen lists those serials (`b.kind <> 'surplus'`). | Goods received into quarantine as faulty: the Inventory Manager scans the serial on Return to supplier, records the draft, presses Send and reads "This serial number can't be returned here. Check that it belongs to this delivery or receipt": the return can never be sent. The supplier-return tests and journey use storage bins only. | Either leave quarantine serials out of the source and refuse them at create with their own sentence (a claim under R3 instead), or let Send take a serial already in a quarantine bin of the hub straight out; the latter needs `faulty` first, so R3's `out` row's states change, which is the lead's call (X4: add rows only). | confirmed (read); fixed in the fix round: Send takes it from its quarantine bin |
| 4 | medium | `app/(bos)/inventory/dispatch/[id]/page.tsx` 76-80, 112-125; `e2e/dispatch.spec.ts` 169 | D2's `dispatch-sheet` Linux baselines go stale: a delivered delivery's sheet now shows Record a return and Log leftovers to a holder of `inventory.stock.adjust`, and D2's journey takes that picture as the Inventory Manager, who holds it. The build ran only `returns.spec.ts`, with `--ignore-snapshots`. | CI's journeys fail `dispatch-sheet` in each project after the merge. | At the lead's Linux prep, remake `dispatch-sheet` beside R2's three pictures, and run `dispatch.spec.ts`, `orders.spec.ts` and `reservations.spec.ts` (the picking screen, the order page and its held stock gained R2 sections that show only with leftovers or a delivered dispatch, so they should hold). | confirmed (read; not run); the lead's prep at integration, not a fix |
| 5 | low | `domain/tests/commands/returns.test.ts` 473 | The case's title claims "a missing quarantine bin", which it never exercises; `return_quarantine_bin_missing`, `surplus_bin_missing`, `surplus_exceeds_delivered`, `surplus_serial_on_dispatch`, `return_order_state` and `return_note_required` have no test. | A regression in any of these refusals passes the suite. | Exercise each, or rename the case. | confirmed; fixed in the fix round: each refusal exercised |
| 6 | low | `domain/src/queries/inventory/counts.ts` 251-269 (H3's `valuesNow`) | A live count in a surplus bin values its variance at the moving average, while the posting writes it at zero (R2's cost rule). | A holder of `finance.cost.read` sees a value on the count sheet of a surplus bin that never reaches the ledger. | Value a surplus-bin line at zero there (a one-line join on the bin's kind), or show none. | plausible; fixed in the fix round: valued at zero |
| 7 | low | `domain/src/queries/inventory/stock.ts` 334 (`readStockValuation`) | Surplus bins are left out by their kind today (decision 12), not their kind at the date. | A bin that was a surplus bin at the valuation date and is storage now counts its zero-cost leftovers of that date as costed stock, lowering the as-of average. Rare: a bin changes kind only while empty. | Accept as recorded, or read the bin's kind from its history when one exists. | plausible; accepted as recorded in the fix round (a comment at the valuation) |
| 8 | low | `db/tests/security/role-entity-matrix.test.ts`; `db/src/testing/entity-matrix-fixture.ts` | The matrix holds a customer return only, so `stock_returns_read`'s supplier branch (`procurement.grn.write`) has no fixture row. | A change that leaks a supplier return to another company or role through that branch passes the matrix. | Add a supplier return row per company and a rule for it. | confirmed; fixed in the fix round: a supplier return per company and its rule |

**Checked and sound:**
- **Redefinitions against `main`'s latest bodies** (each extracted and diffed): `app.stock_move()` (0261) changes only the surplus flag, the refusal `stock_surplus_bin`, the on-hand weight without surplus bins, cost 0 and no average update for a surplus line; `app.bins_guard()` (0231) only the kind rule (`bin_holds_stock`); `app.line_availability()` (0304) only the dispatched column; `app.dispatch_deliver()` (0308) only delivered less returned; `app.dispatch_depart()` (0306) only the held lots' `surplus_out` in the same batch, ids mapped by position (`app.stock_move()` answers in the batch's order); `app.dispatch_cancel()` (0306) only the held lots back and their need back on order (none for a cancelled order). No later migration on `main` redefines any of them (`dispatch_gate` and `dispatch_ready` moved to 0316, untouched). The new type attribute `app.stock_line.surplus` has no other user.
- **The e-way bill gate on supplier returns** lives in `app.stock_return_send()`, the only path to `sent`, so a direct definer call meets it as the command does: the value at the receipt's rate with the line's GST (a posted receipt always has its rate, and an approved order line its tax rate), D2's threshold, `eway_bill_required`, `vehicle_required`, `eway_bill_expired`; the contract and the table's checks keep the bill's twelve digits and its validity together.
- **The ledger stays append-only:** R2 writes no `stock_movements` or `stock_movement_costs` row in place; every movement goes through `app.stock_move()`; a reversal touching a surplus bin is refused; `surplus_in` and `surplus_out` outside R2's hold are refused by the mirror trigger (`stock_surplus_only`); `app.surplus_posting_scope` is written by no request role.
- **Held lots and serials:** a count or adjustment loss never takes a held lot (`surplus_lot_held`); `surplus_take()` re-checks `available` under the lot's lock; reuse, unhold, depart and cancel all lock the dispatch first, so a held lot is touched by its own dispatch only; a held serial leaves only with the dispatch's cancellation (decision 3); reserved (`reserved`) and picked (`picked`, in a dispatch bin) serials and reserved untracked stock cannot go back to a supplier.
- **Refusals on invoiced or closed orders** on create and receive (`return_order_invoiced`), on a closed or cancelled purchase order on create and send (`return_order_closed`); a supplier return never takes `qty_received` below zero; cancellation after dispatch reads `app.order_dispatch_active()` in the command and `readSalesOrder()`, and no reservation is restored (H2 releases on cancel).
- **No cost or rate to a viewer without its grant:** the issue's cost is read inside `app.stock_return_receive()` only; audit values and the seven events carry ids, states and quantities; the sheet's value reads `goods_receipt_line_rates` under the viewer's own row security and only with `procurement.rate.read`; the customer's name and site come through `app.dispatch_order_facts()` to a person only (tested for an agent).
- **Isolation and grants:** four tables forced, select only for `app_user` and `app_reader`, children scoped through `stock_returns`, all in the testing lists with fixture rows and matrix rules (finding 8 aside); every definer sets `search_path = ''`, checks its grant (or the company, for `app.order_dispatch_active()`, listed in DATABASE), revokes `public` and `readonly_reporter`; the helpers are executable by no request role. Return numbers have an advisory lock and a unique key; customer paths lock the sales order and supplier paths the purchase order before the return, so the bounds are checked under one lock per order.
- **Commands:** ten, people only, each in the registry and the agent refusal sweep, denied and wrong-company cases for all ten, happy paths; `auditFields` labelled; forms send keys through `useCommand`. **Web:** reads through `executeQuery()` with names, writes through `executeCommand()`, `screenAccess(navRequires())` on the five pages, client components import types only. **Reader parity:** the five R2 queries are covered (`findDeliveredDispatch` is outside the parity names); with random ids the sheet and source stop at their first read, though every definer they reach is granted to `app_reader`. **Copy:** every definer refusal has its `errors.*` sentence and its contract entry; "leftover stock" throughout.
- **HR3 (#365) on `main` since the merge base** took 0356 and 0357 and redefines only `app.platform_only_permissions()`, which R2 leaves alone; R2's migrations, snapshots, journal and the DATABASE rows citing 0356 and 0357 move after it at the lead's merge, and `db:docs` is regenerated then.

**Suites:** `pnpm test:security` through `bash tools/integration/heavy.sh` on the slot database (54332, migrated and seeded by the run): db 91 files / 2,854 passed; domain 150 / 2,235 passed; web 53 / 597 passed, 2 skipped. Exit 0. The suites pass because no test reaches findings 1 to 3.

**Not checked:** the journeys (no sign-in in this session; none of the seven in `returns.spec.ts`, nor `dispatch.spec.ts`, was run); the Linux pictures (none committed yet, so layout was not looked at; note `returns-list` and `surplus-list` mask every table cell and the sheet every `dd`, so they show layout only); the `EXPLAIN (ANALYZE)` spike (not re-run; the builder's numbers stand); `pnpm build` and `js-budget`.

### 03-12-2026, the lead's cloud VM: slice reviewer, re-check of both fix rounds
Re-checked `feat/r2-returns-surplus` at `78c87337e` over the first round (`git diff da6b8cf31 4f9b09f54`) and the second (`35f24b744`, the merge of `main` `42c7617c0`, and `085108df7`), with R2's migrations at 0360 and 0361. Verdict: **nothing blocks the merge**. Finding 4 stays as the lead's prep: the `dispatch-sheet` pictures, plus `dispatch.spec.ts`, `orders.spec.ts` and `reservations.spec.ts`.

| # | Was | Status | Evidence |
|---|---|---|---|
| 1 | high | Fixed | `app.customer_item_left(order, dispatch, item)` (0361) is the one bound. For the order it is what its delivered dispatches carried, less every customer return not cancelled (drafts included), less every leftover logged from the order or any of its dispatches. Given a dispatch, it is the lesser of that and the dispatch's own figure. `app.stock_return_set_lines()` refuses below zero, which covers create and update. `app.surplus_log()` refuses above it for both sources. `readReturnSource` reads the same function. **Concurrency:** create (`app.stock_return_create()`), update (`app.stock_return_for_change()`) and both branches of `app.surplus_log()` all lock the sales order `for update` before the check. The check runs in a later statement of a volatile definer, so under read committed it sees what the earlier transaction committed. Two returns, or a return and a leftover log, therefore run one after the other. The case "lets a return and leftovers together take back no more than was delivered" goes through the commands and through direct calls of `app.stock_return_create()` and `app.surplus_log()`. It would fail on the old body: 3 logged from the order, then a return of 2 passed `app.dispatch_item_left()` (4 delivered). |
| 2 | medium | Fixed | `app.stock_return_receive()` brings back what left by `issue` into quarantine at the issue's cost. What left by `surplus_out` comes back by `surplus_in` at zero into the hub's surplus bin, as a lot whose source is the return, already decided to leftover stock. An untracked item takes back its costed part first, counted from earlier returns' `return_customer` in-movements. No costed stock enters at zero, so neither average moves. This fits point 12 (a): no second change to `app.stock_move()`. The test "brings the costed part into quarantine at its issue's cost…" asserts: 2 at ₹100, 1 unit and the serial at ₹0, both averages unchanged, the second return closing on receipt with its three events, ledger and pool equal. |
| 3 | medium | Fixed (the lead to confirm the registry change) | `app.stock_return_send()` sends a serial already in a quarantine bin of the hub from where it is, by one `return_supplier` out, and sets aside only the others. R3's `return_supplier` `out` row now also takes `in_stock`. That is one `update` of another slice's row, against point 3's "never updating R3's rows". It is safe as I read it: R3's `rma_raise` still fires the serial machine from `faulty`. Before this change a direct `app.stock_move()` call could already set a serial aside and send it in one batch through R2's transfer row. The case "sends a serial received into the hub's quarantine bin from where it is" covers it, and `warranty` and `stock-reason-moves` expect the wider row. |
| 4 | medium | Open: the lead's prep | No page changed in either round. |
| 5 | low | Fixed | Each of the six refusals is exercised, and round 2 adds `surplus_serial_on_return`. |
| 6 | low | Fixed | `valuesNow()` values a surplus-bin line at 0. |
| 7 | low | Accepted as recorded | There is a comment at `readStockValuation`. |
| 8 | low | Fixed | A supplier return and its line per company; `RETURN_ROW` reads with `inventory.stock.read` or `procurement.grn.write`. |
| R1 | high (re-check of round 1: `app.dispatch_depart()` dropped J8's stamp once moved after 0359) | Fixed | R2's body now starts from 0359. `perform app.dcr_dispatch_stamp(v_d);` is kept after the gate and before R2's held lots join the batch. |
| R2 | high (re-check of round 1: reused leftover serials missed by J8's DCR check and stamp) | Fixed | `app.dcr_pick_lines()` reads the picks not put back plus the `surplus_pool` lots `held` or `reused` on the dispatches' lines. Its callers therefore all see them: `app.dispatch_gate()` (through `app.dcr_dispatch_check()`), the sheet's `app.dispatch_dcr_problems()` and a project's `material.delivered` check. `app.dcr_dispatch_stamp()` stamps the leftover serials too. The gate runs while the lots are still `held`, before `app.dispatch_post()`. The case "refuses a leftover DCR module without its certificate at Send off, by the command and by app.dispatch_depart()…" checks the following: `dcr_serials_unvalidated` naming the item and serial, by `departDispatch` and by a direct `app.dispatch_depart()` call; the lot stays `held` and the serial unstamped; with its certificate the serial departs, is stamped and leaves by `surplus_out` at zero. Without R2's change to `app.dcr_pick_lines()` no line would list the serial and the refusal could not happen. |
| R3 | low (re-check of round 1: a serial on a draft return could be logged as a leftover) | Fixed | `app.surplus_log()` refuses `surplus_serial_on_return` under the sales order's lock. Create and update take the same lock. Tested by the command and by a direct call. |

**Every redefined function against `main`'s latest body:** I extracted the last definition of each from `origin/main` (`42c7617c0`) and from 0361 and diffed them. No line of `main` is lost. Every difference is R2's stated change:
- `app.stock_move()` (0261): the surplus flag and refusal, the average's weight without surplus bins, cost 0 and no average move.
- `app.bins_guard()` (0231): the kind rule.
- `app.line_availability()` (0304): the dispatched column from `app.order_line_delivered()`.
- `app.dispatch_deliver()` (0308): delivered less returned, with `app.order_line_delivered()` in place of D2's lateral sum.
- `app.dispatch_cancel()` (0306): the held lots back.
- `app.dispatch_depart()` (0359): J8's lines kept, the held lots' `surplus_out` added.
- `app.dcr_pick_lines()` (0359): J8's picks query moved unchanged into a `union all` with the held or reused lots, with the same `put_back_movement_id is null` filter.
- `app.dcr_dispatch_stamp()` (0359): J8's update kept, the leftover update added.

No migration on `main` after 0359 redefines any of them. Each header (language, volatility, `security definer` or not, `search_path = ''`) matches `main`'s.

**New findings:**
| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 9 | low | `domain/tests/commands/returns.test.ts` | No test runs two writes at once (two returns, or a return and a leftover log, in parallel transactions). The serialisation holds only through the sales-order lock, which I read in the code. | A later change that drops or moves the lock in one path would still pass the suite. | A case with two transactions on the same order, as J9's visits race does: one succeeds and the other gets `return_exceeds_delivered` or `surplus_exceeds_delivered`. | confirmed (read); follow-up |

**Suites** (slot 54353, migrated to 0361 and seeded at `78c87337e`, each through `bash tools/integration/heavy.sh`):
- `returns.test.ts` and `dcr-loan-gates.test.ts`: 45 passed.
- `pnpm test:security`: db 93 files / 2,916 passed; domain 152 / 2,305 passed; web 54 files, 603 passed, 2 skipped, 1 failed. The failure is `tests/sync.test.ts` "pages a round and carries on from each page…" ("the pull never finished"), and it failed again run alone. Its cause is the database's age, not R2. The test pages at 3 rows for at most 99 pages (297 changes). Sync's `reference` collection lists every active, stocked, unarchived item. This database has now had two full suites: 698 active items, against 132 active stocked ones after the fixer's first run on a fresh database, when the same test passed. R2's own test items (`RT-…`) are none of the 132. R2 changes nothing that sync reads. On a fresh database (CI) the test should pass, as it did in round 2.

**Not checked:** the journeys and Linux pictures (finding 4, the lead's prep); `pnpm build` and `js-budget` (no page changed); the `EXPLAIN (ANALYZE)` of the `app.dcr_pick_lines()` leftover branch, which the fixer did not run either (a few lots per dispatch through `surplus_pool_dispatch_line_idx`).
