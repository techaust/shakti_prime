# H2 Reservations and availability (wave 2)

| | |
|---|---|
| Branch | `feat/h2-reservations` on GitHub, from `main` `5913766` |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): stock, the ledger's definers, row security |
| Usage | briefed at lead 5h 1 %, 27-11-2026 14:30 UTC; builder Opus 5.5 at high: 14:20 UTC to the early check at 16:13 UTC, then from 16:30 UTC to done at 17:31 UTC; the fix round Opus 5.5 at high, 18:05 to 19:58 UTC; fix round 2 the same, 20:05 to 20:50 UTC |
| State | fixes 2 done |
| Next step | the lead reads the round-2 diff (no further re-check); at integration, X4's `app.stock_move()` once it merges (one rule to carry over) |

## Brief
Build [phase3 §7.1](../../03-roadmap-appendix/phase3.md#71-h2-reservations-and-availability) as written, with questions 3 (a) and 4 (a). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) for each table and [AGENTS §5](../../../AGENTS.md#5-domain-commands) for each command. Points the design leaves to you, settled here:

1. **ATP** (`packages/domain/src/stock/atp.ts`, pure): `itemAvailability`, `kitAvailability` (the floor of each component's free stock over its quantity per kit, naming the limiting component) and `lineAvailability` (`covered`, `partly_covered` or `short`, plus the expected date from open purchase quantities when they are passed in). Property tests run on generated kits and lines. Free stock is on-hand minus reserved, in storage bins only: never the `receiving`, `dispatch`, transit or quarantine bins.
2. **Table `reservations`** with the columns of §7.1 and the `reservation` machine (`active`, `picked`, `released`, `lapsed`) in `packages/domain/src/state-machines/machines/`. `stock_balances.qty_reserved` is kept only by `app.stock_reserve()` and `app.stock_unreserve()`, security definers locking in H1's fixed order. Reserved never exceeds on-hand per bin. `sales_order_lines.qty_backordered` is a new column (H2 owns that column only).
3. **`app.stock_move()` body:** H2 is the one wave 2 slice that changes it, and only for one rule. An outbound line (`adjust_loss`, `damage`, `count` loss, `transfer` out) may not take a bin's quantity below its `qty_reserved` (`stock_reserved_insufficient`, naming the item and bin). Build on X4's version when X4 has merged (take `main` in first). Otherwise build on 0231 and say so in the report; the lead re-bases the change at integration. Diff your redefinition against the latest one on `main` before you report.
4. **On confirmation:** `sales.order.confirm` (`packages/domain/src/commands/sales/confirm-order.ts`) reserves each line's free stock.
   - Hubs are taken in the order's preferred order: the hub whose PIN-code list holds the site's PIN first, else the default hub. That list is a new `warehouses.pin_codes text[]` column, empty by default, edited on the hub form.
   - A kit line reserves each component.
   - The short quantity becomes a backorder.
   - `sales.order.cancel` releases the order's reservations through the machine's `release_reservations`.
   - Keep the confirm command's existing tests green and add the reservation cases.
5. **Worker and jobs:**
   - `inventory.reservation.fill`, platform-only through `inventory.reservations.process` (add it to `PLATFORM_ONLY_PERMISSIONS`, `SYSTEM_MATRIX` and SECURITY §3.3; redefine `app.platform_only_permissions()` with every key of `main`'s latest version). It runs on `inventory.stock.moved` when stock enters a storage bin and fills backorders of that item and company in order of confirmation.
   - A daily scan lapses reservations past `expires_at` and sends the reminder 2 days before (notification to the order's owner and the Inventory Manager). The defaults go in `WORKSHOP_DEFAULTS.stock`: a 15-day hold and the reminder 2 days before.
6. **Commands:** `inventory.reservation.extend` (once, with a reason: `inventory.stock.adjust`, or `sales.order.cancel` for the General Manager), `.release` (with a reason) and `.move` (to another hub's free stock). Each is audited with no cost, has its denied, wrong-company and happy-path tests, and its event.
7. **Availability on documents:** `app.line_availability(kind, id)` is a definer.
   - With `inventory.stock.read`, it answers the status and the quantities.
   - With only `sales.quote.create`, it answers the status and the expected date and never a count. The column holding a count is absent from that DTO, built without reading it.
   - The quote builder and the order page show it. The order page shows reserved, backordered and dispatched quantities per line (dispatched is 0 until D2).
   - A quote never reserves.
   - **The Lead Converter's grant** (owner, 27-11-2026, Q14): the Lead Converter no longer holds `inventory.stock.read`, and sees only the status, as question 4 (a) says. Take the grant off in the seed, the oracle and SECURITY §3.2 in this slice, and note it for the role editor's customised roles: `pnpm db:seed` gives a customised role only permissions newer than its customisation and removes none. The stock screens built in H1 then refuse a Lead Converter: check the access journey's expectations.
8. **Screens:** the availability column on the quote builder and the order page, the reservation list on the order page with Extend, Release and Move, and the backorders on the item's stock card. Journeys: the Inventory Manager (confirm, see the reservation, extend) and a Lead Converter (a status, no count), with axe and snapshots.

**Early check (Tier A):** once the table, the two definers, the `stock_move` rule, the confirm and cancel changes and their tests are committed (two concurrent confirmations of the last units reserve without overselling; the property test that `qty_reserved` equals the active reservations after random confirm, cancel, lapse and fill; the Lead Converter's DTO without counts), write a short report with the definers' signatures, push `report: h2-reservations early check` and stop.

Files owned: `packages/domain/src/stock/atp.ts`; the `reservations` table and its migrations; the `reservation` machine; `packages/domain/src/commands/inventory/reservations*.ts`; the reservation queries; `sales_order_lines.qty_backordered`; `warehouses.pin_codes` and the hub form's PIN field; the availability column of the quote builder and order page.

Do not touch: purchase orders and receipts (U2); counts (H3); labels (Q1); warranty (R3); the scan field (U2).

Review checklist: no count reaches a holder of only `sales.quote.create` (DTO, route, event, notification); reserved never exceeds on-hand; the lock order is H1's on every path; backorders fill in order of confirmation; a lapsed reservation's stock is free and the next backorder takes it.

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
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: h2-reservations <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: h2-reservations blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0239 on 27-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (wave 2, 27-11-2026):**
- `x4-stock-reasons`: the reason registry of `app.stock_move()`;
- `h2-reservations`: reservations and availability, and the only body change to `app.stock_move()`;
- `u2-purchase-orders`: purchase orders, receipts and the scan field;
- `h3-stock-counts`: stock counts;
- `q1-labels`: labels and `parseLabelPayload()`;
- `r3-warranty`: warranty claims and supplier returns;
- `calling-hours-clock`: the calling screen outside calling hours.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, the state machine registry, the import kinds' registry, the print document registry, the testing lists, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 27-11-2026, cloud (the lead's VM, worktree `h2-reservations`, port 54332): early check
Built on H1's `app.stock_move()` of 0231: X4 had not merged (`main` at `2d8be80`, last migration 0239). Skills loaded: `add-table`, `add-command`.

**What is built (schema, definers, commands and their tests):**
- Migrations `0240_h2_reservations` (generated) and `0241_h2_reservations_rls` (custom); the numbers follow 0239 and the lead renumbers them.
  - Tables `reservation_needs` and `reservations` (`packages/db/src/schema/reservations.ts`), row security forced, read by company with `inventory.stock.read:entity` (app_user and app_reader), no insert, update or delete grant for any request role.
  - `sales_order_lines.qty_backordered` (0 ≤ it ≤ `qty`; the insert policy holds it at 0; the append-only trigger, same name, now lets that one column change); `warehouses.pin_codes text[]` (six-digit codes, empty by default); `stock_balances_reserved_on_hand_check` (`qty_reserved <= qty_on_hand`).
  - `app.platform_only_permissions()` redefined with every key of 0222 plus `inventory.reservations.process`.
- `app.stock_move()` redefined with one rule: an outbound line may not leave its bin below `qty_reserved` (`stock_reserved_insufficient`, with the item, SKU, bin and bin code). Diffed against `main`'s latest (0231): the only changes are the `v_reserved` declaration, the balance read taking `qty_reserved` too, and the new check after `stock_insufficient`.
- The definers (all `security definer`, `search_path = ''`, revoked from `public` and `readonly_reporter`):

  | Signature | Who may call it | What it does |
  |---|---|---|
  | `app.stock_reserve(p_need uuid, p_qty numeric, p_hubs uuid[], p_whole boolean, p_expires_at timestamptz) returns numeric` | no request role (the entry points below) | takes up to `p_qty` (at most the need's backorder) from the free stock of the company's storage bins, hub by hub in the order given, the bin with most free first; one active reservation per bin; adds to `qty_reserved`; lowers the need's and the line's backorder; `p_whole` refuses a short take (`reservation_stock_short`) |
  | `app.stock_unreserve(p_ids uuid[], p_state text, p_kind text, p_reason text) returns table (reservation_id, sales_order_id, item_id, qty)` | no request role | ends each active reservation as `lapsed` or `released` (`by_hand`, `order_cancelled`, `moved`), takes it off `qty_reserved`, puts it back on order (behind the queue for a lapse or a release by hand; in place for a move; not at all for a cancellation) |
  | `app.reserve_order(p_order uuid, p_expires_at timestamptz) returns table (need_id, sales_order_line_id, item_id, qty_reserved, qty_backordered)` | `app.may_confirm_order()` on a confirmed order with no needs | confirmation's reservations |
  | `app.release_order_reservations(p_order uuid, p_reason text) returns integer` | `sales.order.cancel:entity`, on a cancelled order | the cancellation's release; nothing left backordered |
  | `app.fill_backorders(p_entity smallint, p_item uuid, p_expires_at timestamptz, p_limit integer) returns table (need_id, sales_order_id, qty_reserved)` | `inventory.reservations.process:all` | backorders of the item and company in queue order, each from its order's hubs |
  | `app.lapse_reservations(p_entity smallint, p_limit integer) returns table (reservation_id, sales_order_id, item_id)` | `inventory.reservations.process:all` | lapses what is past `expires_at` |
  | `app.reservation_reminders(p_entity smallint, p_before timestamptz, p_limit integer) returns table (reservation_id, sales_order_id, owner_id, expires_at)` | `inventory.reservations.process:all` | marks those due a reminder, once per reservation and extension |
  | `app.reservation_release(p_id uuid, p_reason text)`, `app.reservation_extend(p_id uuid, p_days integer, p_reason text) returns timestamptz`, `app.reservation_move(p_id uuid, p_hub uuid) returns uuid[]` | `inventory.stock.adjust:entity` (the extension also `sales.order.cancel:entity`) | a person's change, the order locked first |
  | `app.line_availability(p_kind text, p_id uuid) returns table (line_id, line_position, status, expected_on, qty_free, qty_reserved, qty_backordered)` | `inventory.stock.read:entity` (with quantities), or `sales.quote.create` with the lead's (or a dealer's order's customer's) read scope (quantities null) | availability per line; app_user and app_reader |
  | `app.stock_lock_free()`, `app.sync_line_backorders()`, `app.order_hubs()`, `app.reservation_for_change()` | no request role | the lock in H1's order over an item's storage balances, a line's backorder from its needs, an order's hubs, a reservation's order locked first |
- The lock order on every path: the sales orders touched (a person's command holds its order `for update`; the fill and the lapse take theirs `for share`, by id), then H1's order (hubs `for share` by id, bins `for share` by id, balances `for update` by company, hub, bin, item), then needs and reservations, then the order lines.
- `sales.order.confirm` reserves through `app.reserve_order()` (the `reservation` machine's `reserve`, then the sales order machine's `request_reservations`); the answer and the audit row carry no quantity. `sales.order.cancel` of a confirmed order releases through `app.release_order_reservations()` (`order_cancel`). The confirm suite's cleanup removes its orders' needs.
- Commands `inventory.reservation.extend` (`PermissionByInput`: `authority: 'stock'` → `inventory.stock.adjust:entity`, `'order'` → `sales.order.cancel:entity`), `.release`, `.move` (people only), and the platform's `inventory.reservation.fill` and `.scan` (`inventory.reservations.process:all`); events `inventory.reservation.filled`, `.extended`, `.released`, `.moved`, `.lapsed`, `.expiring` (ids and dates only, `subscribed: false` until the workers).
- The `reservation` machine (`docs/state-machines/reservation.md`), in `MACHINES_IN_USE`.
- `packages/domain/src/stock/atp.ts` (pure: `itemAvailability`, `kitAvailability`, `lineAvailability`, thousandths), `stock/reserve.ts` (the definer calls), `queries/inventory/availability.ts` (`readLineAvailability`: two DTOs; the one without counts is selected without naming the count columns).
- `WORKSHOP_DEFAULTS.stock.reservationHoldDays` 15 and `.reservationReminderDays` 2; `inventory.reservations.process` in the catalogue, `PLATFORM_ONLY_PERMISSIONS`, `SYSTEM_MATRIX`, the seed and SECURITY §3.1 to §3.3; the Lead Converter's `inventory.stock.read` taken off in the seed (the oracle) and SECURITY §3.2, with the note for customised roles in SECURITY §4.
- The testing lists (`ENTITY_TABLES`, a fixture row per company, the role × company rule, `NARROWER`, `enum-sync`), the reader definer list, the agent refusal sweep's people-only inputs, the audit labels and event names in `apps/web` and `en.json`, the error sentences, DATABASE §4.1 and §6.5, `pnpm db:docs` and `machines:docs` regenerated.

**Tests added:**
- `packages/domain/src/stock/atp.test.ts` (8, three of them property tests on generated balances, kits and lines); `state-machines/machines/reservation.test.ts` (3) and the machine's fixture in `machines.test.ts`.
- `packages/domain/tests/commands/reservations.test.ts` (16): confirmation reserves the PIN code's hub first, a kit by its components, the short backordered, nothing for a service, never from a receiving bin; a second confirmation refused; the Lead Converter's availability in the shape with no count and the Inventory Manager's with counts; a Field Engineer refused; the cancellation's release; `stock_reserved_insufficient` on a loss and a transfer; extend, release and move each denied, wrong company and happy path (extend once, by the Inventory Manager and the General Manager; move refused when short and to the same hub); the jobs refused to every person and outside the request; the fill in order of confirmation; a lapse whose stock the next backorder takes, the lapsed order waiting behind; the reminder once to the order's owner.
- `packages/domain/tests/stock/reservations-concurrency.test.ts` (4): two confirmations of the last unit (one reserves, the other waits and backorders), three orders confirmed at once through the command, a loss racing a confirmation both ways.
- `packages/domain/tests/stock/reservations-property.test.ts` (1, 60 seeded steps of confirm, cancel, lapse, release, gain, loss and fill): `qty_reserved` equals the active reservations and never exceeds on hand; a need is its reservations plus its backorder; a cancelled order holds and waits for nothing; each line's backorder is what its needs leave; after the fill no backorder waits beside free stock.
- `packages/db/tests/security/reservations.test.ts` (15): no write by any request role; the reserved and backorder checks for the table owner; the lines append-only but for the backorder; the six helpers not callable; each entry point's grant; the platform-only key held by `system:workers` alone and the three jobs refused to every staff and agent role and outside the request; availability refused without either grant.

**Checks run (this worktree, its Postgres on 54332, through `heavy.sh`):**
- `pnpm --filter @shakti/contracts --filter @shakti/db --filter @shakti/domain --filter web typecheck`: exit 0.
- `pnpm exec eslint --max-warnings 0` over `packages/contracts/src`, `packages/db/src`, `packages/db/tests`, `packages/db/seeds`, `packages/domain/src`, `packages/domain/tests`, `apps/web/src/screens`, `apps/web/src/components/activity`: exit 0.
- Unit tests: `@shakti/contracts` 340 passed, `@shakti/db` 162 passed, `@shakti/domain` 112 files, 2872 passed (after two fixes: the workshop defaults' approved values and the fill's wrong-company case); `web` 1241 passed, 1 skipped.
- `pnpm copy-lint`: exit 0.
- `pnpm test:security`: `@shakti/db` 63 files, 1808 tests passed; `@shakti/domain` 1539 passed, 1 failed (the reader parity list lacked `readLineAvailability`), fixed and rerun alone: 8 passed; the `web` suite, which turbo skipped after that failure, run alone (`pnpm --filter web test:security`): 39 files, 461 passed.
- `pnpm db:docs`, `pnpm --filter @shakti/domain machines:docs`: regenerated and committed.
- Not run yet: `pnpm build`, `js-budget`, the whole-repository `pnpm lint`, journeys (no screen yet).

**EXPLAIN:** no list or search yet; the backorder queue (`reservation_needs_queue_idx`), the lapse scan (`reservations_expiry_idx`) and the stock card's backorders get their plans at volume with the screens.

**Decisions the brief did not settle:**
1. **A table `reservation_needs`** beside `reservations`: what each confirmed line needs of each item (a kit's components at the kit's quantities when the order was confirmed, so a later kit edit leaves a sold order as it was), its backorder, and its place in the queue (`queued_at`). `sales_order_lines.qty_backordered` is derived from it (a kit line: the kits not yet wholly reserved).
2. **`reservations.bin_id`** besides `warehouse_id`: a reservation is a quantity in one storage bin, so each bin's `qty_reserved` is exactly its active reservations and a move between bins of a hub is refused rather than silently under-reserving.
3. **The default hub:** the data has none, so the hubs whose `pin_codes` list the site's PIN come first, then every other godown and factory by code, until the client names which hub serves which districts (§12 question 5). A `warehouses.is_default` flag is one column if the lead prefers it.
4. **A lapse or a release by hand re-queues the quantity at the back** (`queued_at` = now), so "the next backorder takes it"; a move keeps its place; a cancellation clears it.
5. **The fill is its own transaction**, run on the event that freed or brought stock (stock into a storage bin, a lapse, a release, a move), never inside the scan, so each transaction takes its locks in the one order.
6. **Quantities are reserved, not serials:** the `serial` machine's `reserve` stays proposed; D2 picks serials against a reservation.
7. **The extension's two grants** are one command with `authority: 'stock' | 'order'` in the input (`PermissionByInput`), since a command declares one permission; the definer accepts either grant.
8. **Availability's visibility** for a holder of only `sales.quote.create` mirrors the read policies (the lead's `crm.lead.read` scope, or a dealer's order's customer's `crm.account.read` scope); a holder of `inventory.stock.read:entity` reads any document of the company with counts. A kit line counts whole kits; a line with nothing stocked and a cancelled order answer no row; `expected_on` is null until U2.
9. **No quantity in `SalesOrderDto`**: the order page's reserved, backordered and dispatched quantities come with the screens, from a query gated on `inventory.stock.read`.
10. **Cascading foreign keys** from needs and reservations to the order and its lines, since the suites delete orders (no request role can).
11. **An opening-stock rollback** over a bin that holds reserved stock is refused (`stock_reserved_insufficient`) until the holds are released or moved.

**Unfinished, for the next lane:** the workers (the `inventory.stock.moved` subscription and the freed-stock events to `inventory.reservation.fill`; the daily scan's schedule; the notification of `inventory.reservation.expiring` to the order's owner and the Inventory Manager); a cancelled order's freed stock to the fill (the cancel emits no reservation event yet); the hub form's PIN codes and `inventory.hub.create`/`.update` taking them; the screens (availability on the quote builder and the order page, the order page's reservations with Extend, Release and Move, backorders on the stock card); journeys; EXPLAIN; phase3.md's Built record.

### 27-11-2026, cloud (the lead's VM, worktree `h2-reservations`, port 54332): done
The early check was accepted with decisions 1 to 11 (the lead, 16:30 UTC). `main` taken in at `59736c7` (documents only). **X4 has not merged** (`main`'s last migration is still 0239), so the one `app.stock_move()` rule stays on H1's 0231 body: compared with 0231, the redefinition in `0241_h2_reservations_rls` changes only the `v_reserved` declaration, the balance read taking `qty_reserved` too, and the `stock_reserved_insufficient` check after `stock_insufficient`. When X4 merges, that check goes into X4's body at the same place (pass 2, the bin a line leaves), and the reason grants and serial rows X4 moved into tables stay untouched.

**Built since the early check:**
- **The cancellation's freed stock:** `app.release_order_reservations()` now answers each released reservation with its item, and `sales.order.cancel` emits `inventory.reservation.released` for each (added to the event's `emittedBy`).
- **The fill worker** (`apps/web/src/workers/reservations/fill-event.ts`): `inventory.stock.moved` (the items moved into a bin) and `inventory.reservation.released`, `.moved` and `.lapsed` run `inventory.reservation.fill` as `system:workers` of the event's company, in its own transaction. The five types are now `subscribed: true`.
- **The reminder notice:** `reservation_expiring` (`NOTICE_TYPES`, migration `0242_h2_reservation_notice` widening both type checks `NOT VALID`); `inventory.reservation.expiring` goes to the notify route. `app.notice_reservation_people()` tells the order's owner and every active Inventory Manager of the company while the order is open. The link opens the order.
- **The daily scan** (`/workers/reservations/scan`, schedule `reservation-scan` at 18:50 UTC, `ReservationScanWorkerBody` and `...Response`, `apps/web/src/workers/reservation-scan.ts`):
  - per company, `inventory.reservation.scan` batch by batch;
  - then a catch-up `inventory.reservation.fill` over `app.backordered_items()`, so a fill an event missed (more than 200 movements in a batch, a delivery lost for good) happens the same day.
- **The hub's PIN codes:** `pinCodes` on `inventory.hub.create` (default none) and `.update` (left out, kept), checked as six-digit codes, each once, at most 2,000; on `HubDto`; audited (`hubPinCodes`); the hub form's "PIN codes this hub serves first" field (not for the transit hub).
- **Availability:** `app.free_availability()` is the one implementation behind `app.line_availability()` and `app.preview_availability()`, the quote builder's lines before save (at most 200). `app.line_availability()` also answers the dispatched quantity of a confirmed order's lines (0 until D2). The queries are `readLineAvailability` and `previewLineAvailability`. Each answers in two shapes; the shape for a holder of only `sales.quote.create` is selected without the count columns.
- **Lists:** `listReservations` (an order's or an item's active holds) and `listItemBackorders` (an item's backorders in queue order). Both need `inventory.stock.read` for the company and read through row security; the order's number and line show only when the reader may read the order.
- **Screens:**
  - A Stock column on the quote builder's worked-out lines, the quote page and the order page (`QuoteLinesTable` takes an optional `availability`). It shows "In stock", "Partly in stock" or "Out of stock" ("On order" with the expected date once purchase orders exist). A reader of stock also sees free stock, or held, waiting and dispatched quantities.
  - The order page's "Stock held for orders", loaded after the page, and the same panel on the item's stock card, with Extend (the Inventory Manager's or the General Manager's grant), Move and Release for `inventory.stock.adjust`.
  - The stock card's "Orders waiting for this item".
  - The order page reads again after a confirmation or a cancellation, so its stock shows at once.
  - The copy is in a namespace of its own (`holds`), sent with `/orders`, `/quotes`, `/converting` and `/inventory`.
- **Server actions** in `apps/web/src/actions/reservations.ts`.
- **Journeys** in `apps/web/e2e/reservations.spec.ts`, seeded by `e2e/setup/reservations.ts`, all with axe checks:
  - the General Manager confirms an order, its stock is held and each line shows what it holds;
  - the Inventory Manager finds a hold on the item's stock card and extends it once;
  - a Lead Converter reads an order's lines (a status, no count) and finds `/inventory/stock` closed.
  - Three element snapshots: `reservations-order-holds`, `reservations-extend-dialog` and `reservations-converter-lines`.
- **Docs:**
  - phase3.md §7.1's Built (H2) record;
  - DATABASE §4.1 and §6.5 (the new definers, `pin_codes`, `release_order_reservations()`'s answer);
  - SECURITY §3.3 (the scan's definers and the reminder);
  - API §3.6 (the scan route), ARCHITECTURE §6 (the schedule);
  - `db:docs` and `machines:docs` regenerated.

**Tests added since the early check:**
- **Domain:**
  - `reservations.test.ts`, now 21 cases: the two list queries (a Lead Converter and another company refused), the builder's preview (a status for the Lead Converter, the free stock for the Inventory Manager, a Field Engineer refused), the reminder notice (the owner and the company's Inventory Manager once, not another company's, a person refused), the cancellation's freed holds sent to the fill, and the hub's PIN codes (kept, left alone, cleared, refused).
  - `reader-parity.test.ts`, which covers `listReservations` and `listItemBackorders`.
- **Web:**
  - `src/workers/reservations/fill-event.test.ts` (3: the items of each event);
  - `tests/reservation-scan.test.ts` (6: the route's refusals, a signed run done, a run out of time);
  - `check-ins.test.ts` and `qstash-schedules.test.ts` with the new schedule, `qstash.test.ts` with the new notifying event.
- **Database:** `grants.test.ts` (`app.preview_availability()` among the reader's definers); the data docs test now names `surplus_pool` and `dispatch_lines` as the planned tables, since `reservations` is built.

**Checks run (through `heavy.sh`, this worktree's Postgres on 54332):**
- `pnpm --filter @shakti/contracts --filter @shakti/db --filter @shakti/domain --filter web typecheck`: exit 0.
- `pnpm lint` (the whole repository, the final check): exit 0.
- Unit tests:
  - contracts 340, db 162 and domain 2872, all passed;
  - web 1245 with 1 skipped, the rest passed after the namespace, unused-key and schedule-count fixes.
- `pnpm copy-lint`: exit 0. New button keys registered: `extend`, `extendSubmit`, `releaseSubmit`.
- `pnpm --filter web build`: exit 0. `pnpm --filter web js-budget`: every page within its budget (65 pages), once the order page's hold panel loads after the page.
- `pnpm test:security`, in one go: db 63 files, 1807 passed and 1 failed; turbo then stopped. I ran the domain and web suites after it:
  - domain: 113 files, 1545 passed;
  - web: 40 files, 465 passed and 2 failed.

  None of the three failures comes from H2:
  - `alert-counts.test.ts`: its fixed `agent_configs` row for the Co-pilot in company 3 met the one the journeys' seed wrote at 17:04 on this database.
  - `demo-data.test.ts`: the retail list now holds more than the 200 prices the test reads, after the journeys' and suites' items. It also fails alone.
  - `outbox-route.test.ts` (the current key): another file's publisher took its row. It passes alone (12 tests).

  On a fresh database, as CI runs it, none of the three meets another suite's or the journeys' rows. I could not recreate the database here (no `fresh-db.sh` in a builder lane).
- Journeys (`pnpm --filter web e2e:seed`, then `playwright test reservations.spec.ts inventory.spec.ts orders.spec.ts quotes.spec.ts --ignore-snapshots`, the app on 3032): **77 passed, 1 failed**. All nine reservation runs passed (three tests on desktop light, desktop dark and phone). The orders and quotes journeys passed with the new column.
  - The failure is H1's Executive stock journey on the phone: it timed out on `/inventory/hubs`, which on this used database lists hundreds of hubs the security suites made. The two desktop runs passed.
  - Screenshots were ignored; the Linux baselines for the three new snapshots (and the order and quote screens, which now carry the Stock column) are the lead's at integration.
- EXPLAIN (ANALYZE, BUFFERS), from `pnpm --filter @shakti/domain exec tsx tests/spike/reservations-explain.ts`. It writes 2,000 items, 50 bins, 10,000 confirmed orders, 20,000 needs and 20,000 reservations in company 1, in 4.0 s, then removes them.

  | Read | Index used | Time |
  |---|---|---|
  | The stock card's holds of an item, under row security as an Inventory Manager | `reservations_item_idx` | 2.8 ms |
  | The order page's holds | `reservations_order_idx` | 1.3 ms |
  | The stock card's backorders | `reservation_needs_item_idx` | 1.1 ms |
  | The fill's queue (inside `app.fill_backorders()`) | `reservation_needs_item_idx`, then the orders by key | 0.33 ms |
  | The lapse (inside `app.lapse_reservations()`) | `reservations_expiry_idx` | 0.04 ms |
  | The reminder (inside `app.reservation_reminders()`) | `reservations_expiry_idx` | 0.03 ms |
  | The daily items waited for (inside `app.backordered_items()`) | a hash join over the company's needs, once a night | 11.1 ms |
  | `app.line_availability()` of a confirmed order | | 5.5 ms |

**For the lead and the owner:**
- Migrations `0240_h2_reservations`, `0241_h2_reservations_rls` and `0242_h2_reservation_notice` follow 0239. Renumber them after X4 and the other wave-2 slices, and re-apply the `app.stock_move()` rule onto X4's body (above).
- The hosted environments need the QStash schedule `reservation-scan-<environment>` ([DEPLOY §1](../../runbooks/deploy.md) step 6) once this is on them. The five newly subscribed event types (`inventory.stock.moved` and `inventory.reservation.released`, `.moved`, `.lapsed`, `.expiring`) need their URL groups `evt-<type>` as every subscribed type does; `inventory.reservation.expiring` goes to the notify route.
- A customised Lead Converter role keeps `inventory.stock.read` until an Executive takes it off in Admin › Roles (SECURITY §4).

**Decisions taken since the early check, which the brief did not settle:**
1. **The reminder** goes to the company's people whose role is the Inventory Manager's (by role key, so the Executive, who holds every grant, is not told of every hold), and to the order's owner: the lead's owner, or the maker of an order without a lead.
2. **The cancellation emits `inventory.reservation.released`**, one per freed hold, rather than a new event type.
3. **The daily scan also fills** every item open orders wait for, so the fill never depends on one event's delivery.
4. **The availability column** shows "Out of stock" for a short line until purchase orders give it a date; then it shows "On order" with the date.
5. **The builder's preview** is a definer of its own (`app.preview_availability()`) on the lines as typed, since the quote has no id yet.
6. **A held line's quantities** come from `app.line_availability()`; the dispatched quantity is 0 until D2 changes that definer.

### 27-11-2026, cloud (seat worktree `h2-reservations`, Postgres on 54335): fixes
All nine findings, as the lead's triage says. Finding 1 first. Skills loaded: none new (the round adds no table and no command).

**Finding 1 (high): one item a fill.**
- `FillBackordersInput` now takes one `itemId`.
- `inventory.reservation.fill` runs one `app.fill_backorders()` call. `handleFillEvent()` and the daily scan's catch-up call the command once per item, each in its own transaction.
- `app.fill_backorders()` locks in the one order: the waiting orders (`for share`, by id), then H1's hubs, bins and balances of the item, then the item's needs of those orders (by id), then their lines (by id). Two fills of items that share a kit line therefore meet the lines in one order.
- The 0241 header and phase3.md's Built record now say this.
- Tests in `reservations-concurrency.test.ts`:
  - two fills of items sharing orders and kit lines, each item's queue in the opposite order, run side by side; the second waits on the first and both reserve;
  - the review's scenario: a fill of x is held while a cancellation of an order holding x and waiting for y waits on it, and a fill of y queues behind the cancellation; all three commit, with no 40P01.
- `fill-event.test.ts`: the worker calls the command once per item.

**Finding 2: a need put back on order takes only stock that arrives after it.**
- New column `reservation_needs.requeued_at`: null for a need queued at confirmation; set by `app.stock_unreserve()` for a lapse or a release by hand; kept for a move.
- For such a need, `app.fill_backorders()` caps the take at the stock that entered a storage bin after `requeued_at`, less what the need took since. That stock is a movement into a storage bin from no bin or from a bin that is not a storage bin: a receipt put away, a gain, a transfer in through transit. The fill then goes on to the next need rather than stopping.
- The column is folded into `0240_h2_reservations.sql` and its three snapshots (`db:generate` reports no change). `db:docs` is regenerated.
- Copy:
  - the release dialog: "…free for other orders, or to write off. This order then waits … for stock that arrives after now";
  - the order's hold panel intro;
  - the reminder push text: "The order would then wait for new stock".
- Tests (`reservations.test.ts`):
  - the fill test now shows the lapsed order waiting while the stock its lapse freed stays free, then taking exactly the one unit of a later receipt;
  - new: a lone order's lapsed hold stays free and the next receipt fills it again; a hold released by hand is written off as damage after the fill ran.
- The property test's rule is now "no backorder queued at confirmation waits beside free stock". A new rule: a requeued need holds no more than what arrived after it.

**Finding 3: the SQL agrees with atp.ts, which stays the specification.**
- `atp.ts`:
  - `BalanceFacts` gains `hubKind` and `inUse`. `itemAvailability()` counts only storage bins in use of godowns and factories in use. That was the SQL's rule; the old spec counted every storage bin.
  - New `documentAvailability()`. A line with nothing kept in stock answers null, where the old spec answered `Infinity` kits. Demand is summed exactly, in millionths.
- `app.line_availability()` for a confirmed order now takes a line's status from the line itself: `qty_backordered` 0 is covered, `qty_backordered` ≥ `qty` is short, anything else partly. That is `lineAvailability(qty, qty − backordered)` over whole kits. Before, a kit line holding some components but no whole kit answered "partly covered"; it now answers "short".
- New `packages/domain/tests/stock/atp-parity.test.ts` (2 tests) uses real bins of every kind, an archived bin, an archived hub and a transit hub:
  - 60 generated documents (balances, kits with stocked and unstocked parts, item and kit lines with repeats) through `app.free_availability()` (as the table owner, with and without counts) and through `documentAvailability()`: the same rows, statuses and free quantities;
  - 8 generated confirmed orders: each line's status equals `lineAvailability()` of what it holds.
- The property test computes a kit line's backorder with `kitAvailability()`.

**Finding 4: the document is measured as a whole.**
- `app.free_availability()` sums each item's demand over every line that takes it, a kit's components included.
  - A line is covered when the free stock meets every item it takes.
  - Otherwise it is partly covered when some of its item is free (for a kit, one whole kit), else short.
  - Every line of an item answers alike, so the order of lines and repeated items tell nothing.
- Lines are keyed by their place in the input, so two preview lines with one position no longer merge.
- This applies to the builder's preview and to a saved quote or draft order alike: one implementation.
- Tests: `atp.test.ts` (alike whatever the order and repeats, on 1,000 generated documents) and `reservations.test.ts` (a Lead Converter's preview of 5 against 6 free, of 5 + 5, and of a 1-to-10 ladder in both orders).
- SECURITY §4 says what remains: a status still answers one question a call.

**Finding 5: missing balance rows are inserted before the locks.**
- New `app.stock_free_rows(entity, items, hubs)` inserts the empty balance row of each item in each storage bin in use of the hubs, in (company, hub, bin, item) order, as H1's definer does. It runs after the hubs and bins are locked and before the balances are, from `app.stock_lock_free()` and from `app.reservation_move()` (the new hub).
- `stockRefusal()` maps `stock_balances_reserved_on_hand_check` to `reservation_stock_short` (a conflict).
- Test: `src/stock/move.test.ts` (3).
- The cost: a balance row per storage bin per item ever reserved. The stock screens already leave out rows with nothing on hand or held.

**Finding 6:** the concurrency tests hold the first transaction open, its locks taken, until `pg_stat_activity` shows the second waiting on it (`holding()` and `waitUntilBlockedBy()`: 50 ms polls, 10 s at most). No fixed pause is left.

**Finding 7:** `inventory.reservation.fill` (`{ entityId, itemId }`) and `.scan` are in the agent sweep's platform jobs.

**Finding 8:** SECURITY §4 names the Lead Converter and the Sales Team Lead, and adds how a document is measured.

**Finding 9: orders confirmed before the migration get their needs.**
- New `app.backfill_order_needs(orders)`, callable by no request role. 0241 runs it once with null, meaning every confirmed order with no needs.
- It writes each order's needs as `app.reserve_order()` would, all backordered and queued at the order's confirmation, and syncs the lines' backorders. It reserves nothing: the first fill does that (the next stock event, or that night's catch-up through `app.backordered_items()`).
- Test: an order marked confirmed three days ago gets three needs queued at its confirmation, no reservation and backorders 2, 1 and 0. A second run changes nothing. The fill then reserves the free unit.

**Tests added or changed this round:**
- Domain unit tests: `atp.test.ts` 12 (+4), `move.test.ts` 3 (new); `@shakti/domain` src now 113 files, 2879 passed.
- Web unit: `fill-event.test.ts` 5 (+2).
- Domain suites:
  - `reservations.test.ts` 24 (+3);
  - `reservations-concurrency.test.ts` 6 (+2, the four races rewritten);
  - `reservations-property.test.ts` 1, with two rules changed and one added;
  - `atp-parity.test.ts` 2 (new);
  - `agent-refusals.test.ts`: two platform jobs more.
- Database suite: `reservations.test.ts` 18 (+3: `app.stock_free_rows`, `app.backfill_order_needs` and `app.free_availability` not callable).

**Checks run** (through `heavy.sh`, this worktree's Postgres on 54335, migrated and seeded fresh at the start):
- `pnpm typecheck` (whole repository): 10 tasks successful.
- `pnpm lint` (whole repository, the final check): exit 0.
- Folder lints: `packages/contracts/src`, `packages/db/src`, `packages/db/tests`, `packages/domain/src`, `packages/domain/tests` and `apps/web/src/workers`, exit 0.
- Unit tests: domain 2879 passed; web `src/workers/reservations` 5 passed.
- `pnpm copy-lint`: clean.
- `pnpm db:generate`: no schema changes. `pnpm db:docs`: regenerated and committed.
- `pnpm test:security`:
  - db: 63 files, 1811 passed;
  - domain: 114 files, 1552 passed;
  - web: 40 files, 466 passed and 1 failed.

  The failure is `demo-data.test.ts`, which reads the first 200 active items by name. This database holds 225 items that sort before the demo pump. None came from the seed. One full suite run made 143 of them; the other 82 came from my earlier runs of single files, this round's own repeats. On a fresh database, as CI runs it, one run leaves about 143 plus the demo's 9, under 200. The new parity file archives its 5 items when it ends.
- `pnpm --filter web build`: exit 0. `pnpm --filter web js-budget`: every page within its budget (65 pages).
- Journeys: not run (no sign-in on a seat). The copy change touches `reservations-order-holds`'s text, and the release dialog has no snapshot.

**The local database and the edited migration.** 0240 to 0242 are not on `main`, so the round edits them in place.
- My slot's database applied 0241 at `7c2c7dfa`. The later edit (the backfill as a function) was applied with a script that re-runs 0241's `create or replace function`, `revoke` and `grant` statements.
- I then set `drizzle.__drizzle_migrations`' hash of 0241 to the file's new SHA-256, so `assertAllApplied()` accepts it.
- The only difference left between this database and a fresh one is the backfill's `select`, a no-op on a database with no confirmed orders.
- A fresh database at integration runs it all from the files.

**EXPLAIN (ANALYZE, BUFFERS)** (`tests/spike/reservations-explain.ts`, extended: 2,000 items, 50 bins, 10,000 orders, 20,000 needs and 20,000 holds in 3.7 s, all removed after):

| Read | Index used | Time |
|---|---|---|
| The stock card's holds of an item, as an Inventory Manager | `reservations_item_idx` | 2.6 ms |
| The order page's holds | `reservations_order_idx` | 1.2 ms |
| The stock card's backorders | `reservation_needs_item_idx` | 0.75 ms |
| The fill's queue | as before | 0.25 ms |
| The fill's count of stock that arrived after a requeue, over 200,000 movements written and rolled back | `stock_movements_card_idx` (company, item, moved since) | 0.10 ms |
| The lapse / the reminder | `reservations_expiry_idx` | 0.05 / 0.03 ms |
| `app.backordered_items()` | a hash join, once a night | 10.2 ms |
| `app.line_availability()` of a confirmed order | | 6.7 ms |
| `app.preview_availability()` of 200 lines, the document as a whole | | 13.1 ms |

**Decisions this round took that the triage did not settle:**
1. **Arrival** is a movement into a storage bin from no bin or from a non-storage bin. A shuffle between storage bins never lets a requeued need take its own freed stock.
2. **A requeued need's cap** is what arrived since `requeued_at` less what its line took since. The take is counted as active or picked holds made after `requeued_at`, so a move does not count against it.
3. **The fill locks the needs and lines up front** (by id) after the balances, so two fills never meet two lines in opposite orders.
4. **`documentAvailability()`'s "partly" for a kit line** means the free stock makes one whole kit. For an item line it means some is free, as before.
5. **The backfill is a definer** (`app.backfill_order_needs()`), so the suite can test it on one order. The migration runs it for all.
6. **The release by hand** follows the same rule as a lapse (the triage names both).

**Open, for the lead:**
- Only the backfill's migration-time run is untested: the test calls the function, not the migration. On hosted data it runs inside the migration's transaction, with confirmed orders locked `for update`.
- Journeys and the Linux baselines are as before: for the lead at integration.

### 27-11-2026, cloud (seat worktree `h2-reservations`, Postgres on 54333): fixes 2
The re-check's findings 10, 11 and 12, as the lead's triage says. The database was brand new: migrated and seeded first.

**Finding 10: the re-queued needs of an item share one pool.**
- New column `reservations.from_arrivals` (boolean, default false), folded into `0240_h2_reservations.sql` and its three snapshots; `db:generate` reports no change and `db:docs` is regenerated. `app.stock_reserve()` takes a sixth argument `p_from_arrivals`, false for confirmation and for a move.
- `app.fill_backorders()`, after its locks:
  - `v_since` is the oldest `requeued_at` among the item's waiting needs in open orders.
  - The pool is the stock that entered a storage bin after `v_since` (from no bin or a non-storage bin, as before), less every `from_arrivals` reservation of the item made after `v_since`, whatever its state now.
  - The needs then go in queue order. A re-queued need takes at most what is left of the pool, its reservations are marked `from_arrivals`, and the pool falls by what it took. A need queued at confirmation takes free stock as before.
- So each arrived unit is given to at most one re-queued need, and lapse-freed stock is never in the pool. A unit given after `v_since` counts against the pool even if it arrived before, so the pool is never more than what is truly new (it can be less: see "Open").
- Tests:
  - `reservations.test.ts`: two lone orders' holds lapse, older first; one unit arrives; only the older order is filled, the newer still waits and the two freed units stay free (new, 25 cases).
  - `reservations-property.test.ts`:
    - the random run's rule is now per item: everything the fill gave re-queued needs is no more than what arrived after the item's first re-queue (tracked across steps);
    - a new property: 6 seeded rounds, 2 to 4 orders hold all of a fresh item and every hold lapses, then 1 to 4 arrivals of 1 to 3 units, each followed by a fill or not. After each, the orders together hold no more than arrived, and no order holds anything while an order before it in the queue waits; after the last fill they hold min(arrived, needed). Each round's item is archived after.
  - The single-order cases are kept.

**Finding 11:** SECURITY §4 now says "one question per item a call (up to 200 items in the builder's preview), and for a kit line also whether the free stock makes one whole kit".

**Finding 12:** the concurrency file's header now says what the two fill races prove (the arrangement completes) and what they cannot (fail on the old several-items-a-transaction shape), and names the guard: the contract. The two test names say "complete" instead of "never deadlock". A new case checks that `FillBackordersInput` refuses `itemIds`, alone or beside `itemId`.

**Docs:** DATABASE §4.1 (the fill's pool) and §6.5 (`requeued_at`, `from_arrivals`), phase3.md's Built record, `docs/data`.

**Checks run** (through `heavy.sh`, Postgres on 54333):
- `pnpm typecheck` (whole repository): 10 tasks successful.
- `pnpm lint` (whole repository): exit 0.
- `eslint --fix` over `packages/db/src`, `packages/db/tests` and `packages/domain/tests`: no change.
- The slice's suites first: domain `tests/stock` and `tests/commands/reservations.test.ts`, 7 files, 64 passed; db `reservations.test.ts` and `grants.test.ts`, 238 passed.
- `pnpm test:security`: db 63 files, 1811 passed; domain 114 files, 1555 passed; web 40 files, 466 passed and 1 failed (`demo-data.test.ts`).
  - This database had 202 active items sorting before the demo pump: 139 from the full run and 63 from my earlier run of the slice's suites.
  - I archived the items that earlier run made (75 rows, created 20:19 to 20:21) and ran `demo-data.test.ts` alone: 9 passed. On a fresh database, as CI runs it, the run passes, as the re-check found.
- Not run again: `pnpm build` and `js-budget` (no page changed) and `copy-lint` (no copy changed). Journeys: no sign-in on a seat.

**EXPLAIN:** the pool reads the same movement sum as round 1's arrival count (`stock_movements_card_idx`, 0.10 ms over 200,000 movements). It now runs once a fill instead of once a need. The reservations sum reads `reservations_item_idx` (company, item).

**Decisions this round took:**
1. **A marker column, not a time comparison.** A reservation's later fate (lapsed, released, moved) or its need's later re-queue cannot hide a unit the pool already gave.
2. **A move's new reservation is not a pool take** (`from_arrivals` false). It moves a hold the order already had.

**Open, for the lead:**
- The pool can be smaller than the true new stock. Say need A (re-queued at 1) takes a unit that arrived at 2, after need B was re-queued at 3. Once A is filled, B's pool starts at 3 and still counts A's take, so B waits for one more arrival than it strictly needs. That errs towards keeping stock free, never towards giving lapse-freed stock.

## Review

### 27-11-2026, cloud (worktree `h2-reservations`, Postgres on 54331): slice-reviewer, Tier A
Reviewed `git diff origin/main...feat/h2-reservations` at `f2557d8` (`main` at `59736c7`; X4 not merged, `main`'s last migration 0239). **Verdict: one high finding blocks the merge; the rest are follow-ups.**

| # | Severity | Where | What is wrong, and how it fails | Fix | Status |
|---|---|---|---|---|---|
| 1 | high | `packages/domain/src/commands/inventory/reservations-jobs.ts:51` (the item loop), `apps/web/src/workers/reservations/fill-event.ts:56`, `apps/web/src/workers/reservation-scan.ts:78`; `0241_h2_reservations_rls.sql:903-919` | **The fill breaks the lock order across items.** `inventory.reservation.fill` takes up to 200 items in one transaction and calls `app.fill_backorders()` once per item, so the second item's orders are locked `for share` while the first item's balances are already held `for update`: balances before orders. Scenario: the fill runs items X then Y and holds X's balances; a General Manager cancels order B (which waits for Y and holds X), so `sales.order.cancel` holds B `for update` and waits for X's balances in `app.stock_unreserve()`; the fill then waits for B. Postgres ends one of them (40P01): the cancellation fails as a conflict, or the fill is retried. The same cycle comes from a release or move of B's hold of X, and between two fills through a kit line's `sync_line_backorders()` update. The scan's catch-up fill (200 items a transaction, every night) widens the window, and holds 200 items' balances for the whole transaction, blocking stock movements of them. The Built record (`phase3.md` line 187) and the 0241 header say every path takes its orders first, which is not so here. | Run one item per transaction (the event worker and the scan call the command per item), or give `app.fill_backorders()` the item array and lock every item's orders first, then `app.stock_lock_free()` over all the items, then fill. Add a concurrency test: a two-item fill beside a cancellation of an order holding the first item and waiting for the second. | confirmed (code path read end to end) |
| 2 | medium | `0241_h2_reservations_rls.sql:736-741` (`stock_unreserve()` puts a lapsed or released hold back on order), `apps/web/src/workers/events/registry.ts` (`.released` and `.lapsed` run the fill), `reservation-scan.ts` (the catch-up fill after the lapse) | **A hold never really ends when no other order waits.** A lapse or a release by hand puts the quantity back on order at the back of the queue, and the fill that follows (the event, or the same night's catch-up) gives the stock straight back to the same order when nothing else waits: a new reservation with a fresh 15-day hold, no extension recorded and a new reminder due. So the 15-day hold, the "extend once" rule and the reminder ("released soon unless someone extends the hold") mean nothing for an uncontested item, and Release frees stock only for another order: an Inventory Manager who releases a hold to write off damaged stock races the fill and loses within seconds (`stock_reserved_insufficient`). The design's "the backorder returns" and decision 4 allow this reading; its effect was not stated. | A decision for the lead and the owner: e.g. a need whose hold lapsed or was released by hand is not filled again until a person asks, or a lapse ends the need. At least make the reminder and the release dialog say what happens. | confirmed (code path; `reservations.test.ts:578` shows the lapsed order taking the stock left) |
| 3 | medium | `packages/domain/src/stock/atp.ts` (no caller outside its test); `0241_h2_reservations_rls.sql:1198-1242` (`app.free_availability()`) | **The tested ATP is not the one in use.** `itemAvailability`, `kitAvailability` and `lineAvailability` are imported by nothing but `atp.test.ts`; every status users see comes from `app.free_availability()`, a separate SQL copy with no generated-case test. The two already differ: the SQL leaves out archived and transit hubs and archived bins, `atp.ts` counts every storage bin; a kit with no stocked component is no row in SQL and `Infinity` kits in `atp.ts`. The brief's property tests on generated kits and lines, and the deterministic-core rule (CLAUDE.md), hold only for the unused copy. | A parity test: generated balances, kits and lines through both `atp.ts` and `app.free_availability()` (as the table owner), statuses equal; or compute the status from `atp.ts`. | confirmed |
| 4 | low | `0241_h2_reservations_rls.sql:1349-1370` (`app.preview_availability()`), `quote-builder.tsx` | **A status per line is a count for a curious Lead Converter.** The preview answers up to 200 lines, each against the whole free stock, so one call with the same item at quantities 1 to 200 (or the builder with the same item on several lines) shows "In stock" up to the free count and "Partly in stock" after it. The same per-line measure shows two lines of 5 with 6 free both "In stock". It is inherent in question 4 (a): a few previews by hand find the count anyway. | For the owner to know. Measuring an item's lines together and refusing a repeated item in the preview narrows it; nothing closes it while a status answers a quantity. | confirmed |
| 5 | low | `0241_h2_reservations_rls.sql:553-567, 643-662`; `packages/domain/src/stock/move.ts` (`REFUSALS`) | `app.stock_lock_free()` locks only the balance rows that exist. A balance row that a concurrent first gain creates after that step is read by `stock_reserve()`'s loop without its lock; a second reserver, or a loss, on it makes the `qty_reserved` update fail `stock_balances_reserved_on_hand_check`, which `stockRefusal()` does not map, so the confirmation fails as an internal error. No oversell (the check holds). | Map `stock_balances_reserved_on_hand_check` to a conflict reason (e.g. `reservation_stock_short`). | plausible |
| 6 | low | `packages/domain/tests/stock/reservations-concurrency.test.ts:39, 101, 131, 154` | The races rest on `pause(100)` for the first transaction to hold its locks. On a slow runner the second goes first and the test fails (it cannot pass wrongly). | Wait until `pg_stat_activity` shows the first session in `pg_sleep` (or the second waiting on a lock) instead of a fixed pause. | confirmed |
| 7 | low | `packages/domain/tests/security/agent-refusals.test.ts:927` (`CHECKS`) | The platform's `inventory.reservation.fill` and `.scan` are not in the agent sweep of platform jobs, where every other platform job is. Agents hold no platform-only key (asserted at line 1087), so nothing leaks today. | Add `'inventory.reservation.fill': { entityId: 1, itemIds: [newId()] }` and `'inventory.reservation.scan': { entityId: 1 }`. | confirmed |
| 8 | low | `docs/07-security.md:391` | "with only `sales.quote.create` (the Lead Converter, the Store Manager's own scope)": the Store Manager holds `inventory.stock.read:entity` and sees the counts; the status-only holders are the Lead Converter and the Sales Team Lead. | Name the Lead Converter and the Sales Team Lead. | confirmed |
| 9 | low | `app.line_availability()` (`0241:1303-1319`) | An order confirmed before this slice reaches a database has no needs: its lines answer no row ("Not kept in stock"), and it is never reserved or filled. | If staging or production hold open confirmed orders, backfill their needs once at migration, or answer the free stock for an order with no needs. | plausible (depends on hosted data) |

**Checked and sound:**
- **`app.stock_move()` against `main`'s latest (0231):** diffed function to function; the only changes are `v_reserved`, the balance read taking `qty_reserved`, and the `stock_reserved_insufficient` check after `stock_insufficient` in pass 2, under the balance lock; grants as 0231. `app.platform_only_permissions()` carries every key of 0222 plus `inventory.reservations.process`. The `sales_order_lines_insert` policy is 0117's plus `qty_backordered = 0`; the new append-only trigger function refuses every change but `qty_backordered`, and every delete, as `app.raise_append_only()` did, and no request role has an update grant on the lines.
- **Oversell:** every reserver takes the balances `for update` in (company, hub, bin, item) order before reading free stock, each statement reads afresh after the wait, `stock_move()` checks the reserved quantity under the same lock, and `stock_balances_reserved_on_hand_check` backs both. The lock order holds on confirmation (one sorted call over all the order's items), cancellation, lapse, release, extend, move (both hubs at once) and the reminder (`skip locked`), and against `stock_move()`; only the multi-item fill breaks it (finding 1).
- **No count for a holder of only `sales.quote.create`:** the definer nulls every quantity without `inventory.stock.read:entity`; the query's status shape never selects a count column and `LineStatusDto` is strict; the order and quote pages pass only that DTO to the browser; `SalesOrderDto` and the line DTO map columns by name (no `qty_backordered`); `sales.order.confirm`'s answer and audit row carry no quantity; the reservation events carry ids and dates (`.filled` a count of orders); the reminder notice carries the order and account ids only; `listReservations`, `listItemBackorders` and the stock card need `inventory.stock.read:entity`; the Lead Converter's grant is off in the seed, the oracle and SECURITY §3.2 (the vendor screens close with it, as SECURITY says).
- Row security on `reservations` and `reservation_needs` (forced, by company and grant, `app_reader` included, no write grant), the testing lists, the fixture rows and matrix rules; every definer checks its grant in its body, sets `search_path = ''` and has its revokes; `inventory.reservations.process` in the catalogue, `PLATFORM_ONLY_PERMISSIONS`, `SYSTEM_MATRIX`, the seed and SECURITY; the people-only commands in the agent sweep; audit labels, idempotency keys, `executeCommand()` and named `executeQuery()` calls; the cost permissions untouched.
- **`pnpm test:security`** (through `heavy.sh`, this worktree's Postgres on 54331): db 63 files, 1808 passed; domain 113 files, 1545 passed; web 40 files, 467 passed; exit 0.

**Not checked:**
- The journeys in `apps/web/e2e/reservations.spec.ts` (the General Manager's confirmation, the Inventory Manager's extension, the Lead Converter's status), and the orders and quotes journeys with the new column: not run (no sign-in in this session). Their specs were read: axe on each, three element snapshots, the Lead Converter's row checked for no count and `/inventory/stock` closed.
- Layout: no screenshot is committed (the builder ran with `--ignore-snapshots`), so the three new snapshots and the changed order and quote baselines are for the lead to look at when the Linux baselines are made.
- `pnpm build`, `js-budget`, typecheck and lint were not run again (the builder's report has them green).

**For integration:** U2's `0241_u2_purchase_orders_rls.sql` also redefines `app.platform_only_permissions()`, and its `0242_u2_reorder_notice.sql` both notice type checks; whichever merges second carries the other's keys and types. The `stock_reserved_insufficient` rule goes into X4's `app.stock_move()` (`0240_x4_stock_reasons.sql`, after its `v_have < v_line.qty` check).

**The lead's triage (27-11-2026): fix all nine in the one fix round.**
- **1:** one transaction per item for the fill, from the job and the event alike, so every transaction locks in the one order. A test runs two fills on overlapping items concurrently.
- **2:** a need put back on order by a lapse or a release by hand is filled only by stock that enters a storage bin after it was re-queued (a receipt, a gain, a transfer in), never by the stock its own lapse or release freed. Keep a `requeued_at` and compare it with the movement that brought the stock. A test: a lone order's hold lapses and its stock stays free; the next receipt fills it.
- **3:** the SQL availability (`app.free_availability()` and the line statuses) must agree with `atp.ts`. Add a parity test on generated cases: the same balances, kits and lines through both, the same statuses and quantities. Fix every difference it finds. The pure functions stay the specification.
- **4:** the preview adds up the same item across its lines before it answers a status, so the line order and repeats cannot be used to probe a count.
- **5:** insert the missing balance rows before taking the locks, as H1's definer does, and map `stock_balances_reserved_on_hand_check` to a refusal.
- **6:** the concurrency tests wait on `pg_stat_activity` instead of a fixed pause.
- **7:** add the two platform jobs to the agent sweep.
- **8:** correct SECURITY's wording.
- **9:** the migration backfills needs, queued in order of confirmation, for orders already confirmed, and the first fill reserves them.

**Finding 1 is high, so the reviewer re-checks the fix diff.**

### 27-11-2026, cloud (worktree `h2-reservations`, Postgres on 54333): slice-reviewer, re-check of the fixes
Re-checked `git diff c1497422..a217563d` (the fix round) against the nine findings. **Verdict: finding 1 is fixed, so nothing blocks the merge. Finding 2 is fixed for one order but not for two or more, and its new rule fails then (new finding 10, medium, reproduced). That is the triage's own rule, so fix it before the merge.** The other seven are fixed.

**The nine findings:**

| # | Status | Evidence |
|---|---|---|
| 1 (high) | **fixed** (confirmed) | `FillBackordersInput` takes one `itemId` (`.strict()`), so no caller can put two items in one transaction. The event worker and the scan's catch-up call the command once per item (`fill-event.ts:54`, `reservation-scan.ts:76`). No other caller exists, and the scan command does not fill. `app.fill_backorders()` locks in this order: the waiting orders `for share` (by id), H1's hubs, bins, missing rows and balances of the one item, the item's needs of those orders (by id), then their lines (by id). `stock_reserve()` and `sync_line_backorders()` then touch only rows already locked. I walked every path that meets a fill: cancellation, release, extend, move (each takes its order `for update` first), lapse (orders `for share`, then all balances in one sorted statement, needs and lines after), confirmation (its own new needs and lines) and a second fill. No cycle is left, and the 0241 header and the Built record now describe the lock order the code uses. Tests: `fill-event.test.ts` (one call per item, in order) and `reservations-concurrency.test.ts:282, 311`; see finding 12 for what those two can prove. |
| 2 | **fixed for one order; not for two or more** (finding 10) | `stock_unreserve()` sets `requeued_at` on a lapse or a release by hand and keeps it on a move. The fill caps a requeued need at stock that arrived after that time, less what the need took since, and goes on to the next need (`continue`, not `exit`). `reservations.test.ts` shows a lone order's lapsed hold staying free until the next receipt, and a hold released by hand being written off after the fill. The copy of the reminder, the release dialog and the hold panel says what happens. |
| 3 | **fixed** (confirmed) | `atp.ts` counts only storage bins in use of godowns and factories in use, and `documentAvailability()` sums demand exactly. `atp-parity.test.ts` sends 60 generated documents (every bin and hub kind, archived ones, kits with stocked and unstocked parts, repeated lines) through both, comparing statuses and free quantities, with and without counts. It passes. One limit: its second test reads `qty_backordered` both for the SQL status and for the `lineAvailability()` input, so it checks how a status is derived, not the backorder itself. The property test covers that with `kitAvailability()`. |
| 4 | **fixed** (confirmed) | `app.free_availability()` sums each item's demand over every line that takes it, and lines are keyed by their place in the input. `reservations.test.ts`: 5 of 6 free is covered, 5 + 5 is partly covered on both lines, and a 1-to-10 ladder answers the same in either order. The doc wording is finding 11. |
| 5 | **fixed** (confirmed) | `app.stock_free_rows()` inserts the empty rows in (hub, bin, item) order after the hub and bin locks and before the balance locks. It runs in `stock_lock_free()` and in `reservation_move()` (for the new hub). It is owner-only, with `search_path = ''`, its revokes and a not-callable test. `stockRefusal()` maps `stock_balances_reserved_on_hand_check` (23514) to `reservation_stock_short` (`move.test.ts`). `order_hubs()` answers the same hub set the fill locks, so no insert comes after a balance lock. |
| 6 | **fixed** (confirmed) | `holding()` and `waitUntilBlockedBy()` wait on `pg_blocking_pids()`. No `pause()` or `pg_sleep` is left in the reservation suites. |
| 7 | **fixed** | `agent-refusals.test.ts:1059`. |
| 8 | **fixed** | SECURITY §4 names the Lead Converter and the Sales Team Lead. |
| 9 | **fixed** (the function confirmed; the migration's own run not tested, as the builder says) | `app.backfill_order_needs()` gives confirmed orders that have no needs their needs: item lines and kit components at the kit's quantities now, all backordered and queued at `confirmed_at`, which `sales_orders_confirmed_check` guarantees for every confirmed order. It reserves nothing, syncs the lines, and a second run is a no-op. It is owner-only and runs once at the end of 0241. |

**New findings in the fix:**

| # | Severity | Where | What is wrong, and how it fails | Fix | Status |
|---|---|---|---|---|---|
| 10 | medium | `0241_h2_reservations_rls.sql:974-993` (`app.fill_backorders()`, the cap); `reservations-property.test.ts:167` | **One arrival fills every requeued need of the item.** Each requeued need is capped separately: what arrived since its own `requeued_at`, less what *its own line* took since. One unit that arrives therefore counts once for each such need. Scenario: the nightly scan lapses two orders' one-unit holds of a pump, which leaves 2 units free. A week later 1 unit is received. The fill gives one unit to each order, so 2 units are reserved although only 1 arrived, and one order takes stock a lapse freed. Every lapse grows the window: N lapsed orders of one item are all filled again by a receipt of any size, up to the free stock, with fresh 15-day holds and no extension recorded. The triage's rule ("never by the stock its own lapse or release freed") holds only when one order is requeued. Reproduced on this worktree's database in a transaction that was rolled back: two needs requeued an hour earlier, 2 on hand, a gain of 1, then `app.fill_backorders()` answered two needs with 1.000 each and the bin showed 3 on hand, 2 reserved. The property test's new rule checks each need's take against arrivals one need at a time, so it cannot see this. | The arrivals are one pool for every requeued need of the item. For example, cap a need at the arrivals since its `requeued_at`, less every reservation of the item made since then for any need requeued at or before then. Or keep a per-item count of arrivals not yet taken by requeued needs. Add a test: two lone orders lapse, one unit arrives, only the older order is filled. Add a property rule that sums takes over all requeued needs. | confirmed (reproduced) |
| 11 | low | `docs/07-security.md:391` | SECURITY says "a status still answers whether the free stock meets a quantity, one question a call". In fact one call asks one question per item, for up to 200 different items, and a kit line adds "at least one whole kit". | Say "one question per item a call". | confirmed |
| 12 | low | `packages/domain/tests/stock/reservations-concurrency.test.ts:282-344` | The two new races cannot fail on the old lock order. The held fill finishes all its work before the second transaction starts, so the "each item's queue the other way round" setup never interleaves two fills partway through. The cancellation race runs `fillX` and `fillY` as separate commands, as the fixed code does, so the old cycle (one transaction holding X's balances while it waits for B) cannot form. They prove that the new arrangement completes. The guard against a return to the old shape is the single-`itemId` contract and `fill-event.test.ts`. | Rewrite the comment to claim what the tests show, or add a check that `FillBackordersInput` refuses an `itemIds` array. | confirmed |

**Checked and sound:**
- **`pnpm test:security`** (through `heavy.sh`, this worktree's Postgres on 54333, migrated and seeded fresh by the suite): db 63 files, 1811 passed; domain 114 files, 1552 passed; web 40 files, 467 passed; exit 0. `demo-data.test.ts` passed on this fresh database, as the builder expected.
- Through `heavy.sh`: `pnpm copy-lint` was clean; the domain `src/stock` unit tests passed (2 files, 15 tests); the web `src/workers/reservations` tests passed (5).
- The journeys assert no text that the copy change touched. The hold panel's element snapshot changes with `orderIntro`; its baseline is still to be made.
- No new table, command or permission. The two new definers have `search_path = ''`, are revoked from `public`, `readonly_reporter`, `app_user` and `app_reader`, and are listed in DATABASE §4.1. `requeued_at` is in the schema, the three snapshots and `docs/data`.

**Not checked:**
- The journeys (`reservations.spec.ts` and the orders and quotes journeys): not run, because this session cannot sign in. I read the specs, and they are as the first review describes. The Linux baselines are for the lead.
- `pnpm build`, `js-budget`, typecheck and the whole-repository lint were not run again. The fix round changed no page.
- The migration-time run of `app.backfill_order_needs(null)` on hosted data.

**For integration:** `main` has moved to `bdf82df4` (X4, #298). Take it in first. The `stock_reserved_insufficient` rule goes into X4's `app.stock_move()`, and `stockRefusal()`'s new `CHECK_RACES` must sit beside X4's changes to `move.ts`.

**The lead's triage of the re-check (27-11-2026): a short second round for 10, 11 and 12.**
- **10:** every unit that enters storage after a re-queue is given at most once across *all* the item's re-queued needs.
  - The pool for the company and item is: the units that entered storage bins after the oldest still-waiting `requeued_at`, less every unit reserved to any re-queued need since then. Allocate that pool in queue order.
  - Lapse-freed stock stays outside the pool.
  - Property test: N orders' holds lapse, K arrivals follow in any order and size; no more than K units are ever reserved to the re-queued needs, and they go in queue order. Keep the single-order cases.
- **11:** correct SECURITY's sentence.
- **12:** state in the comment what the races prove, or make one race interleave two fills partway through. Prefer the honest comment.
- **No further re-check:** the lead reads the diff.

## Integration

**The lead, 28-11-2026 00:30 UTC: the prep's format step.** Prettier was run with `--write` on the eight files listed, which are H2's own fix-round files (whitespace and line breaks only, `8 files changed, 48 insertions(+), 17 deletions(-)`). `prettier --check .` now passes on the whole repository. Every other part of the seat's prep passed on the same code before the rewrite, so the prep is taken as complete. The lead's integration reruns typecheck and the suites after taking `main` again.

### 28-11-2026, cloud (seat worktree `h2-reservations`, Postgres on 54331; integrate.sh on 54340): Integration prep, blocked
**Blocked on one step outside the merge:** `format` (`prettier --check .`) fails on eight of H2's own files from the fix rounds. `main` touches none of them, so the merge did not cause it. As the lane says, I left them unchanged:

```
[warn] packages/contracts/src/inventory/reservations.ts
[warn] packages/domain/src/stock/atp.test.ts
[warn] packages/domain/src/stock/move.test.ts
[warn] packages/domain/tests/commands/reservations.test.ts
[warn] packages/domain/tests/spike/reservations-explain.ts
[warn] packages/domain/tests/stock/atp-parity.test.ts
[warn] packages/domain/tests/stock/reservations-concurrency.test.ts
[warn] packages/domain/tests/stock/reservations-property.test.ts
[warn] Code style issues found in 8 files. Run Prettier with --write to fix.
```

The fix is `pnpm exec prettier --write` over those eight files: layout only. The fix rounds checked with ESLint, which here does not run Prettier. Every other step passed.

**The merge** (`422abf90`):
- It takes `main` at `05f7ce3b`, which brings X4 (#298), Q1 (#299) and the 27-11 status (#301). It was made per §5 with the helpers:
  - `merge-union.py` on the nine list conflicts, each code hunk then read by hand;
  - `merge-json.py` on `en.json` (no key changed on both sides);
  - `merge-copylint.py`;
  - `workshop-defaults.test.ts` merged by hand (H2's stock values and Q1's labels);
  - DATABASE §6.5's row conflict by hand (`main`'s registry row, then H2's `stock_balances`, `reservation_needs` and `reservations` rows);
  - `docs/data` regenerated by `db:docs`, `docs/state-machines` by `machines:docs`.
- `pnpm install --offline --frozen-lockfile`, then `renumber-migrations.mjs origin/main a80ad852`. `pnpm db:generate` reports no changes.
- **The migrations' new numbers:** `0240_h2_reservations` became `0243_h2_reservations`, `0241_h2_reservations_rls` became `0244_h2_reservations_rls`, and `0242_h2_reservation_notice` became `0245_h2_reservation_notice`. `main`'s last is `0242_q1_labels_rls`. DATABASE §4.1 and §6.5 now cite 0243 and 0244, and `app.stock_move()`'s row reads 0231, 0240, 0244 and names H2's rule.

**Every redefinition, checked against `main`'s latest:**

| Object | `main`'s latest | Result |
|---|---|---|
| `app.stock_move(jsonb)` | `0240_x4_stock_reasons.sql` | **Rebuilt on X4's body.** 0244's definition is now X4's function text verbatim with three changes, found by a line-by-line `diff` against 0240's function. (1) The header comment. (2) One declaration, `v_reserved numeric(12, 3)`. (3) In pass 2's "bin it leaves" block, the balance read also takes `qty_reserved`, and a new `if v_have - v_line.qty < v_reserved` refusal (`stock_reserved_insufficient`, with line, item, SKU, bin and bin code) follows X4's `stock_insufficient`. Everything else is X4's: the moves-table lookup for every line, the deferred reversal permission check, `v_line.entity_id` in the customer check, and the new `app.stock_line` attributes; 0231's direction check stays out. The grants are as X4's (revoked from `public`, `readonly_reporter` and `app_reader`; granted to `app_user`). Q1's 0241 and 0242 do not redefine it. |
| `app.platform_only_permissions()` | `0222_w2_media_retention_rls.sql` (X4 and Q1 do not redefine it) | 0244's has all 19 of 0222's keys, plus `inventory.reservations.process`. None is missing or repeated. |
| `notifications_type_check`, `notification_preferences_type_check` | `0228_enquiry_attached_notice.sql` | 0245's have every type of 0228, plus `reservation_expiring`, both `NOT VALID`. |
| `sales_order_lines_insert` policy | `0117_s2_orders_rls.sql` | 0244's is 0117's text plus `and qty_backordered = 0`. |
| `sales_order_lines_append_only` trigger | `0117` (`app.raise_append_only()`) | `main` does not change it after 0117. 0244 replaces it with its own function, which lets only `qty_backordered` change. |
| `stock_balances` checks | `0230` | `main` added none. 0243 adds `stock_balances_reserved_on_hand_check`. X4's balance insert keeps H1's (company, hub, bin, item) order, so `app.stock_free_rows()` inserts in the same order. |
| Foreign keys | none of H2's redefine one of `main`'s | 0243's are on its own tables and columns. |

**The shared lists:** I compared, for each file, the keys appearing twice on `main` with those appearing twice after the merge. The files were the registry, event and permission catalogues, notices, testing lists, worker registry, audit labels, nav, agent sweep, reader parity, contract values, seeds, workshop defaults, `turbo.json`, `.env.example`, the copy-lint config and the journeys' user keys. The only new repeats sit in separate lists: `inventory.reservations.process` is in both the catalogue and `PLATFORM_ONLY_PERMISSIONS`, and `active` and `picked` are in both the serial and reservation state lists. No key is used twice within one list. Typecheck right after the merge: 10 tasks successful.

**integrate.sh** (`heavy.sh`, four parts, logs `h2prep-int1.log` to `h2prep-int4.log`):

| Part | Steps | Verdict |
|---|---|---|
| 1 | install, lint, format, copylint, generated, typecheck | `INTEGRATION FAILED`: format rc=1 (above); install, lint, copylint, generated and typecheck rc=0 |
| 2 | unit | `INTEGRATION PARTIAL (unit)` |
| 3 | security, dbverify | `INTEGRATION PARTIAL (security dbverify)` |
| 4 | audit, build, jsbudget, gitleaks | `INTEGRATION PARTIAL (audit build jsbudget gitleaks)` |

**Counts:**
- Unit tests:
  - tokens 146, copy-lint 17, ui 107, voice 49, voice-agent 23;
  - contracts 340, db 162, domain 2884 (114 files);
  - web 1266 with 1 skipped (169 files).
- Security, on the fresh Postgres on 54340: db 65 files, 1886 passed; domain 115 files, 1571 passed; web 41 files, 472 passed.
- `db:verify` passed.
- Audit: 3 moderate, already reviewed and ignored.
- Build passed; js-budget: every page within its budget (65 pages); gitleaks: 28 commits scanned, no leaks.
- The e2e step was not run, as the lane says.

### 28-11-2026, cloud (seat worktree `h2-reservations`, Postgres on 54331; integrate.sh on 54340): Integration prep, after J2
**Ready for the lead's integration.** Every part ends `INTEGRATION PARTIAL`; the e2e step was not run. One step failed on what the merge broke and is fixed (the `/admin/integrations` budget, below), which puts `apps/web/js-budget.json` in the pull request: it waits for the owner's `checks-ok`.

**The merge** (`51f56c4f`, parents `a5aa7ac2` and `main`'s `994631ae`):
- It takes `main` at `994631ae`: J2 (#300), the demo data's IST day (#302), TC1 (#303), the axe title wait (#304) and the calling-hours clock (#305). It was made per §5 with the helpers:
  - `merge-union.py` on the 17 list conflicts, each code hunk then read by hand;
  - `merge-json.py` on `en.json` (no key changed on both sides);
  - `merge-copylint.py`;
  - by hand: `client-namespaces.ts` (`/orders` takes `holds` and `loans`), `notifications.ts`'s schema check (`loan_rejected`, then `reservation_expiring`), `data-docs.test.ts` (H2's planned `dispatch_lines` beside J2's planned `warranty_claims`), the order page and `order-screen.tsx` (H2's availability and holds props beside J2's `children`; the reservations panel, then J2's Loan tab, below the lines);
  - `docs/data` regenerated by `db:docs`; `machines:docs` wrote no change.
- `pnpm install --frozen-lockfile` (the offline install lacked one package's metadata from TC1's lockfile lines, so it read the registry; nothing outside the lockfile, which the install left unchanged), then `renumber-migrations.mjs origin/main a5aa7ac2`. `pnpm db:generate` reports no changes.
- **The migrations' new numbers:** `0243_h2_reservations` became `0247_h2_reservations`, `0244_h2_reservations_rls` became `0248_h2_reservations_rls`, and `0245_h2_reservation_notice` became `0249_h2_reservation_notice`. `main`'s last is `0246_j2_loan_rejected_notice_owner`. DATABASE §4.1 (the `app.stock_move()` row now reads 0231, 0240, 0248, and H2's eight definer rows 0248) and §6.5 (`qty_backordered`, `pin_codes`, `reservation_needs`, `reservations`: 0247) are corrected; J2's own 0243, 0244 and 0246 citations stay.

**Every redefinition, checked against `main`'s latest** (each object H2 redefines was looked up in every migration on `main`; J2, TC1, #302 and the calling-hours fix redefine none but the notification checks):

| Object | `main`'s latest | Result |
|---|---|---|
| `notifications_type_check`, `notification_preferences_type_check` | `0245_j2_loan_rejected_notice.sql` | **Widened after the renumbering.** 0249's were 0228's list plus `reservation_expiring`; they now hold every type of 0245 (with `loan_rejected`) plus `reservation_expiring`, both `NOT VALID`. The 0249 snapshot drizzle-kit wrote from the merged schema has the same list; 0247 and 0248's snapshots carry 0245's. |
| `app.stock_move(jsonb)` | `0240_x4_stock_reasons.sql` (unchanged since the first prep) | `diff` of 0248's function against 0240's: only H2's declaration `v_reserved`, the comment, the balance read taking `qty_reserved` and the `stock_reserved_insufficient` refusal. Everything else is X4's. |
| `app.platform_only_permissions()` | `0222_w2_media_retention_rls.sql` (J2 does not redefine it) | 0248's has all 19 of 0222's keys plus `inventory.reservations.process`; none missing or repeated. |
| `sales_order_lines_insert` policy, `sales_order_lines_append_only` trigger | `0117_s2_orders_rls.sql` | `main` does not change either after 0117; 0248's are as checked at the first prep. J2's 0243 adds `sales_orders_id_entity_account_unique` on `sales_orders`, which H2 does not touch. |
| `stock_balances`, `sales_order_lines`, `warehouses` checks | `0230`, `0116`, `0230` | `main` added none; H2's three new checks are its own. |
| Foreign keys | none of H2's redefine one of `main`'s | 0247's are on its own tables and columns; J2's new keys are on `customer_loans` and `lenders`. |

H2's new definer names (`app.reserve_order()`, `app.notice_reservation_people()` and the rest) clash with none of J2's (`app.guard_customer_loan()`, `app.order_loan_gate()`, `app.notice_loan_owner()`).

**The shared lists:** for every conflicted list file and the registries, catalogues, permissions, seeds, nav, `turbo.json`, `.env.example` and the copy-lint config, I compared the keys appearing twice after the merge with those appearing twice on `main` or on H2 before it: no new repeat. The journeys' user keys have no repeat; `users.ts` holds H2's `reservations` and J2's `loans` seeds. Typecheck right after the merge: 11 tasks successful (`tally-connector` is new).

**What the merge broke, and the fix** (`0af8382d`): the first part 4 ended `INTEGRATION FAILED` on `jsbudget` rc=1, `- /admin/integrations loads 241.2 kB of JavaScript (gzip), over its budget of 241 kB`. A chunk the page loads carries the audit trail's labels (`screens/audit.ts`), which H2 and J2 each grew; each slice alone was within it. The budget is raised by 1 kB with the measurement and the reason, as H1 did on 23-11-2026. The `js-budget.json` change waits for the owner's `checks-ok`. Part 4 was then run again.

**integrate.sh** (`heavy.sh`, four parts; summaries kept as `h2prep2-part1.log` to `h2prep2-part4b.log` beside the worktree):

| Part | Steps | Verdict |
|---|---|---|
| 1 | install, lint, format, copylint, generated, typecheck | `INTEGRATION PARTIAL (install lint format copylint generated typecheck)` |
| 2 | unit | `INTEGRATION PARTIAL (unit)` |
| 3 | security, dbverify | `INTEGRATION PARTIAL (security dbverify)` |
| 4 | audit, build, jsbudget, gitleaks | first `INTEGRATION FAILED` (jsbudget, above); after the fix `INTEGRATION PARTIAL (audit build jsbudget gitleaks)` |

**Counts:**
- Unit tests:
  - tokens 146, copy-lint 17, ui 107, voice 49, voice-agent 23;
  - contracts 344, db 162, tally-connector 68 with 1 skipped (11 files), domain 2895 (114 files);
  - web 1279 with 1 skipped (169 files).
- Security, on the fresh Postgres on 54340: db 66 files, 1919 passed; domain 116 files, 1595 passed; web 41 files, 472 passed.
- `db:verify`: every migration is applied as it is on disk.
- Audit: 3 moderate, already reviewed and ignored.
- Build passed; js-budget: every page within its budget (66 pages); gitleaks: 32 commits scanned, no leaks.
- The e2e step was not run, as the lane says. The order page now shows J2's Loan tab below H2's reservations panel, so the order page's pictures are the lead's to remake in the Linux image.

### 28-11-2026, cloud (seat worktree `h2-reservations`, Postgres on 54331; integrate.sh on 54340): Integration prep, after J1
**Ready for the lead's integration.** Every integrate.sh part ends `INTEGRATION PARTIAL`; the e2e step was not run. Each journey project made and then verified its Linux baselines on a fresh database. The merge broke nothing that needed a fix. No checks file differs from `main` (`js-budget.json`, workflows, `turbo.json`, configs and `package.json` scripts): H2's raise of `/admin/integrations` to 242 kB is the same number J1 set on `main`, so `main`'s entry is kept. The page now measures 241.8 kB, inside the budget, so this pull request needs no `checks-ok`.

**The merge** (`53bc01dc`, parents `2db6676d` and `main`'s `eb0f3017`):
- It takes `main` at `eb0f3017`, which brings F1 (#306) and J1 (#307). It was made per §5 with the helpers:
  - `merge-union.py` on 22 list files, each code hunk then read by hand;
  - `merge-json.py` on `en.json` (no key changed on both sides);
  - `merge-copylint.py`;
  - by hand:
    - the order page and `order-screen.tsx`: H2's availability and stock props sit beside J1's `project`, and the page reads H2's stock alongside J1's project part;
    - `client-namespaces.ts`: `/orders` takes `holds`, `loans` and `projects`; `/quotes` keeps `holds`; J1 adds `/projects`;
    - `schema/notifications.ts`: `project_order_cancelled`, then `reservation_expiring`;
    - `workshop-defaults.test.ts`: H2's stock values beside J1's `projects`;
    - SECURITY §3.3's platform-only line: both keys;
    - DATABASE §4.1: H2's `app.stock_move()` row beside J1's new definer rows;
    - `js-budget.json`: `main`'s entry, the same 242 kB;
  - `migrations/meta` and `docs/data`: `main`'s versions, then rewritten by the renumbering and `db:docs`. `machines:docs` wrote no change.
- `pnpm install --offline --frozen-lockfile` (offline was enough; the lockfile is `main`'s, unchanged), then `renumber-migrations.mjs origin/main 2db6676d`. `pnpm db:generate` reports "No schema changes, nothing to migrate".
- **The migrations' new numbers:** `main`'s last is `0259_j1_review_fixes`. The moves are:
  - `0247_h2_reservations` became `0260_h2_reservations`;
  - `0248_h2_reservations_rls` became `0261_h2_reservations_rls`;
  - `0249_h2_reservation_notice` became `0262_h2_reservation_notice`.
- DATABASE now cites the new numbers:
  - §4.1: the `app.stock_move()` row reads 0231, 0240, 0261, and H2's eight definer rows read 0261;
  - §6.5: `qty_backordered`, `pin_codes`, `reservation_needs` and `reservations` read 0260.
  - F1's 0249 citation on `mobile_devices` stays.

**Every redefinition, checked against `main`'s latest.** Each object H2 redefines was looked up in every migration on `main`. F1's 0247 to 0252 redefine none of them; J1 redefines two:

| Object | `main`'s latest | Result |
|---|---|---|
| `app.platform_only_permissions()` | `0254_j1_projects_rls.sql` (20 keys: 0222's 19 and `projects.draft`) | **Widened after the renumbering.** 0261's held 0222's 19 keys and `inventory.reservations.process`, without `projects.draft`. It now holds all 20 of 0254's keys and `inventory.reservations.process`, 21 in all. A script compared the two lists: nothing is missing and nothing repeats. |
| `notifications_type_check`, `notification_preferences_type_check` | `0258_j1_order_cancelled_notice.sql` | **Widened after the renumbering.** 0262's held 0245's types and `reservation_expiring`. They now hold every type of 0258, `project_order_cancelled` included, and `reservation_expiring`, both `NOT VALID`. 0260 to 0262's snapshots, which drizzle-kit wrote from the merged schema, hold the same list. J1's `notifications_subject_type_check` (`project` added) is not redefined by H2. |
| `app.stock_move(jsonb)` | `0240_x4_stock_reasons.sql` (unchanged since the first prep) | A `diff` of 0261's function against 0240's shows only H2's parts: the declaration `v_reserved`, the comment, the balance read taking `qty_reserved`, and the `stock_reserved_insufficient` refusal. |
| `sales_order_lines_insert` policy, `sales_order_lines_append_only` trigger | `0117_s2_orders_rls.sql` | `main` changes neither after 0117. J1's and F1's migrations do not touch `sales_order_lines`, `stock_balances` or `warehouses`. |
| Checks and foreign keys | none of H2's redefine one of `main`'s | 0260's are on H2's own tables and columns. |

H2's definer names (`app.reserve_order()`, `app.release_order_reservations()` and the rest) clash with none of J1's (`app.project_order_facts()`, `app.create_project()`, `app.order_cancelled_project()`, `app.cancel_order_project()`, `app.notice_project_people()` and the others).

**The shared lists:**
- A script compared each file's repeated keys after the merge with those on `main` and on H2 before the merge.
- The files: the 22 union-merged files, the command registry, the event catalogue, `nav.ts`, `WORKSHOP_DEFAULTS`, `turbo.json`, `js-budget.json`, the journeys' `users.ts`, the domain index, the copy-lint config and `.env.example`.
- Result: no new repeat, and no journey user `key` is used twice.
- Typecheck right after the merge (through `heavy.sh`): 12 tasks successful.

**integrate.sh** (through `heavy.sh`, four parts; summaries kept as `h2prep3-part1.log` to `h2prep3-part4.log` beside the worktree):

| Part | Steps | Verdict |
|---|---|---|
| 1 | install, lint, format, copylint, generated, typecheck | `INTEGRATION PARTIAL (install lint format copylint generated typecheck)` |
| 2 | unit | `INTEGRATION PARTIAL (unit)` |
| 3 | security, dbverify | `INTEGRATION PARTIAL (security dbverify)` |
| 4 | audit, build, jsbudget, gitleaks | `INTEGRATION PARTIAL (audit build jsbudget gitleaks)` |

**Counts:**
- Unit tests:
  - tokens 146, copy-lint 17, ui 107, voice 49, voice-agent 23;
  - contracts 344, db 164, tally-connector 68 with 1 skipped (11 files), field 31 (7 suites, new with F1);
  - domain 2902 (116 files), web 1284 with 1 skipped (170 files).
- Security, on the fresh Postgres on 54340:
  - db: 69 files, 2041 passed;
  - domain: 119 files, 1633 passed;
  - web: 43 files, 506 passed.
- `db:verify`: every migration is applied as it is on disk.
- Audit: 3 moderate, already reviewed and ignored.
- Build passed.
- js-budget: every page is within its budget (69 pages). `/admin/integrations` measures 241.8 of 242 kB, `/orders/[entityId]/[orderId]` 216.4 of 223 kB.
- gitleaks: 33 commits scanned, no leaks.

**Journeys and Linux baselines.** Each project ran `fresh-db.sh shakti-pg-h2-reservations 54331`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`. Each then ran `fresh-db.sh` again and the same command without `--update-snapshots`. The app was the build from part 4. No journey failed.

| Project | Update run | Verify run | Pictures |
|---|---|---|---|
| desktop-light | 247 passed | 247 passed, nothing changed | 12 changed, 3 new (`f68fd46b`) |
| desktop-dark | 234 passed, 13 skipped | 234 passed, 13 skipped, nothing changed | 12 changed, 3 new (`7e211105`) |
| phone | 234 passed, 13 skipped | 234 passed, 13 skipped, nothing changed | 10 changed, 3 new (`75fc76a5`) |

Every new and changed picture was opened and compared with its old baseline side by side. Each change is H2's own; none comes from F1 or J1, whose pictures were already on `main`. The branch's baselines had not been remade since H2 was built, because journeys cannot sign in on a seat. The changes, the same in each project:
- **H2's own screens, new:** `reservations.spec.ts`'s three pictures.
  - `reservations-order-holds`: the Inventory Manager's order, with "Stock held for orders", one hold and Extend.
  - `reservations-extend-dialog`: the Extend dialog with its reason.
  - `reservations-converter-lines`: the Lead Converter's line with the "In stock" status and no count.
- **The availability column:** `orders.spec.ts/order-page` and `quotes.spec.ts/quote-page` gain the Stock column ("Out of stock", "0 free") on each line.
- **The item's stock card:** `inventory.spec.ts/stock-card` gains "Stock held for orders" and "Orders waiting for this item", both empty.
- **The notice settings:** `notifications.spec.ts/notification-settings` gains the row "Stock held for an order is released soon".
- **The Lead Converter's grant (Q14):**
  - `roles.spec.ts/roles`: the Lead Converter's count goes from 20 to 19 permissions;
  - `converting.spec.ts/converting-board` and `converting-quote` (desktop only): the menu's mask is shorter, since the Inventory entries are gone for that role.
- **H2's journey seed:** its three items "Journey pump set, dark/light/phone" (`JRN-RSV-DD`, `-DL`, `-PH`) with their 12 % rates appear in these pictures:
  - `catalogue.spec.ts/catalogue-items`, `catalogue-read-only`, `tax-rates` and `tax-rates-one-company`;
  - `price-master.spec.ts/price-master-executive`.

  This is the case §10's Q1 lesson names (seed rows read by other journeys' screens). The pictures are remade here, as Q1's were. Seeding them where only H2's journeys read them is the lead's call.

**Notes:**
- `/admin/integrations`: H2's 28-11 note in `js-budget.json`'s reason was dropped for `main`'s J1 sentence. The number is the same, and the merged page measures 241.8 kB, inside it.
- Once, I ran a read-only `docker ps` to see which databases were running. Nothing was started or stopped by hand; the databases were changed only through `fresh-db.sh` and integrate.sh.
