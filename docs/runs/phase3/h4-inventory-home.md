# H4 Inventory home and stock reports (wave 3)

| | |
|---|---|
| Branch | `feat/h4-inventory-home` on GitHub, from `main` `31e56c06` (H2 #308, U2 #311, R3 #317 and H3 #343 merged) |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the valuation report and every report's values behind `finance.cost.read` and `procurement.rate.read`, audited exports |
| Usage | brief drafted in a brief lane (slot 2), Opus 5.5 at high, 01-12-2026 14:20 UTC; built by a build lane in the lead's cloud VM, Opus 5.5 at high, from 03-12-2026; fix round by a build lane in the lead's cloud VM, Opus 5.5 at high, 03-12-2026 |
| State | fixes done (03-12-2026); the lead reads the diff and integrates |
| Next step | a build lane once the push's cap allows (8 built and unmerged); the screens wait for D2 |

## Brief
**The lead, 01-12-2026:** RP1a (`feat/rp1a-reports`, building) owns the Download on `/inventory/valuation` through its `reports.report.export` command. H4 does not add an Export to that page: point 6 is only the index's entry for holders of `finance.cost.read`. Every other point stands as written.

Build [phase3 §8.2](../../03-roadmap-appendix/phase3.md#82-h4-inventory-home-and-stock-reports) as written: PRD RPT-01 (the Inventory home), RPT-02 (audited, permission-gated exports), RPT-03 (serials in ⌘K), BLUEPRINT §8.10 ("Inventory: stock health and open RMAs"; the report library's stock valuation). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). H4 owns `/inventory` (the home) and `/inventory/reports` (§3). Points the design leaves to you, settled here:

**What it needs and waits for.** H2, U2, H3 and R3 are on `main`. The home's three dispatch figures (to pick, ready, e-way bills lapsing) read D2's tables and lists, and D2 is queued (`feat/d2-dispatch`, prepped after #339, fourth in the merge queue). Build everything else first; the early check needs no D2. Once D2 has merged, the lead takes `main` into this branch (a merge commit, migrations moved after D2's) before the `continue` lane, and the dispatch figures are built then. If D2 has not merged when the screens are done, ship the home without the three figures, say so in the `done` report, and the lead adds them in the fix round.

1. **One home, three places** (lead to confirm):
   - `/inventory` is the Inventory home, for every holder of `inventory.stock.read` at company scope, in each company of the request where they hold it; one new menu entry, "Inventory overview", first of the Inventory entries.
   - On `/home`, the Inventory Manager gets the same figures as their role's section (`HOME_SECTIONS` gains `inventory`, `SECTION_OF_ROLE.inventory_manager`), above the shortcuts.
   - The General Manager and the Executive get two tabs at the top of `/home`, their own section and Inventory, as plain links (`?view=inventory`, the pattern of `ProcurementTabs`), server-rendered; a tab reads only its own figures. The Store Manager, the Project Manager and Accounts get no home section and open `/inventory` from the menu.
   - One server component renders the figures in all three places; nothing is duplicated.
2. **The figures, each a count and a link to the list it counts**, per company (lead to confirm the predicates):
   - to pick, ready (D2's `listDispatches` sections) and e-way bills lapsing (D2's `listLapsingDispatches`), linking to `/inventory/dispatch`;
   - reorder alerts (U2's reorder drafts no person has edited, `source = 'reorder' and drafted_by = created_by`) and orders awaiting approval (every other draft), linking to `/procurement/orders`;
   - purchase orders overdue (U2's `purchaseOrderOverdue()`: approved, sent or part received, past the expected date by `WORKSHOP_DEFAULTS.procurement.overdueAfterDays`), linking to report 4 filtered to overdue, since U2's list has no such filter;
   - receipts today (received on today's date in India), linking to `/procurement/receipts`, newest first;
   - open counts (`open`, `counting`, `review`), linking to `/inventory/counts`;
   - open warranty claims (`raised`, `serial_identified`, `replacement_issued`) and claims with the supplier (`rma_raised`), linking to `/inventory/warranty` at those states;
   - stock health:
     - items below reorder level: reorder rules whose free stock at their hub (H2's free stock: on hand less reserved in storage bins) is below the level, open purchase quantities shown beside each in the list but not netted off;
     - items without movement for 180 days;
     - items held in quarantine bins.

     Each links to its report, filtered.
   - **Each figure is computed by the same SQL predicate as its list:** one shared fragment per figure, exported from the list's query module. That export is the only change H4 makes to a merged slice's query file.
   - Each figure runs under the viewer's own row security and grants, so H3's blind-count policies apply to a counter as they do on the lists.
   - A figure is shown only when its list's screen opens for the viewer (the list's own `navRequires`); otherwise it is left out, never shown as zero.
3. **No value on the home**, for anyone: counts only. Values live in the reports (lead to confirm; H1's valuation scans the company's movements and is too slow for every home load).
4. **Reports** at `/inventory/reports` (an index of the reports the viewer may open, then one page each), each by company, keyset-paged, read on the reader pool through `executeQuery()`:
   1. **Stock on hand** per hub and category: one row per item and hub (on hand, reserved, free, in quarantine), grouped by category. Filters: hub, category, bin kind, and "below reorder level". Quantities are never summed across items, since units differ (lead to confirm).
   2. **Movements by reason and period:** per reason in a period of at most 366 days in India (lead to confirm), the number of movements and of items, then the movements of one reason, newest first. Values in and out at the movements' own costs only with `finance.cost.read`.
   3. **Ageing:** each item the company holds, with its last movement date in the company (the stock card's index, `stock_movements_card_idx`), the days since, the hubs holding it, and "no movement" past `WORKSHOP_DEFAULTS.stock.noMovementDays`. Oldest first, with the value at the moving average only with `finance.cost.read`.
      - Add `stock.noMovementDays: 180` (design §10, a named default), with its line in the workshop pack under STOCK-1.
      - No ageing bands: the bands are the client's to give (lead to confirm).
   4. **Backorders:** H2's `reservation_needs` with a backorder, oldest confirmation first: item, quantity waiting, the order's number where the viewer reads the order (row security), and the expected date from open purchase orders as H2's availability gives it.
   5. **Purchase orders against receipts per vendor**, for orders made in a period:
      - orders, lines, lines fully received, part received and open, and orders overdue;
      - the ordered and received values only with `procurement.rate.read` (`po_line_rates`, `goods_receipt_line_rates`).
   6. **Stock valuation at a date** stays H1's page `/inventory/valuation` and its menu entry. The index lists it for holders of `finance.cost.read`, and the page gains Export, the one change to H1's page (lead to confirm).
   - **Two shapes for every report with values:** the shape without values has no value keys (strict schemas) and is built from a select that never joins `stock_movement_costs`, `item_costs`, `po_line_rates` or `goods_receipt_line_rates`, as U1's vendor sheet is. The value shape is read only after the grant is checked, and row security narrows it again.
5. **Exports** (RPT-02, the pattern of FN3's `finance.ageing.export`):
   - **The command:** one command, `inventory.report.export` (`packages/domain/src/commands/inventory/report-export.ts`), with an input naming the report and its filters. It requires `reports.export` with `inventory.stock.read` (and `finance.cost.read` for the valuation), and is people only.
   - **What it answers:** the same rows as the report, read by the same query under the caller's grants, so value columns come only with their grant. The CSV is made in the browser with `screens/csv.ts`.
   - **Its audit:** each export writes one audit row (`aggregateType` `inventory_report_export`) with the report, its filters, whether values were included and the row count. The audit carries no value and no row.
   - **The limit:** at most 10,000 rows a file. Above that it is refused with a sentence asking to narrow the filters (lead to confirm the number).
   - **Who gets Export:** the button shows only to a holder of `reports.export`. The Store Manager and the Field engineer hold none, and the command refuses them too.
   - **Its tests:** denied, wrong-company and happy path, the agent refusal sweep, and its `auditFields` labelled in `apps/web/src/screens/audit.ts`.
6. **Serials in ⌘K** (RPT-03), by the serial's last characters:
   - **How it matches:** `searchSerials` matches the typed text against the end of `lower(serial_no)`, so a whole serial matches itself. It starts at the palette's `SEARCH_MIN_CHARS`, shows 8 hits, an exact match first, then by serial (lead to confirm).
   - **Its index:** a new expression index, `reverse(lower(serial_no)) text_pattern_ops`, led by `entity_id` if the plan shows it helps; `EXPLAIN (ANALYZE)` at 200,000 serials decides.
   - **What a hit carries:** the serial, the item's name and stock code, the company and the state; never the customer.
   - **Where a hit goes:** it opens `/inventory/serials/[id]`.
   - **Who finds serials:** only a caller whose grants open the serial page (`PaletteSearchDto.serials`, `searchPalette`, `paletteSections`, `foundCount`, the shell's palette entry). Row security, H3's blind-count hide included, decides the rows.
7. **Schema:** one generated migration holding only the indexes the plans need: the serial search index, and for report 2 most likely `stock_movements (entity_id, moved_at)`.
   - Plain `create index if not exists`. Production's stock tables are created empty by the same release, so no build by hand is needed (DEPLOY §3); say so in the report.
   - No new table, definer or permission unless a plan proves one is needed; if one is, stop and report before adding it.
   - Do not redefine `app.stock_move()`, the reason registry, H3's policies or any definer.
8. **Speed:** `EXPLAIN (ANALYZE)` under row security, at §5's volumes (20,000 items, 200 bins, two million movements, plus 200,000 serials and 5,000 purchase orders), for each report's first page and next page, each home figure, the export at its limit and the serial search. Use a spike beside H1's `packages/domain/tests/spike/stock-explain.ts`.
   - The home as a whole must answer inside NFR-01's 300 ms at those volumes; any read that does not is named in the report with its plan.
9. **Screens:** server-rendered, built from the kit (`DataGrid`, `EmptyState`, `StatusBadge`), every word in `en.json`, dates as `<time>`, quantities in the stock unit, money in lakh and crore.
   - New pages in `js-budget.json` as measured. The shared pages' raises for the new menu entry follow the owner's 01-12-2026 menu-budget decision: none once the tooling slice has merged.
   - Journeys in `apps/web/e2e/inventory-home.spec.ts`:
     - the Inventory Manager's home: each figure opens its list and matches it;
     - the General Manager's Inventory tab, with no value anywhere;
     - the Executive on the reports, with values, an export and the audit row in Admin › Activity;
     - the Store Manager during a live count, whose figures leave out the counted shelves;
     - ⌘K finds a serial by its last four characters and opens its page.
   - Each with axe and light, dark and 400 px snapshots, the picture taken before typing a run's own serial.
10. **Documents:** design §8.2's "Built (H4)" record; SECURITY (a paragraph beside H3's on what the home, the reports, the exports and the search read and under which grant); DATABASE §6.5 for the indexes; `pnpm db:docs`; the workshop pack's line for `noMovementDays`.

**Early check (Tier A):** once the migration, the home and report queries, the export command, the serial search and their tests are committed, write a short report and push `report: h4-inventory-home early check`, then stop. The tests to commit first:
- no cost and no supplier rate in any report answer, export answer, audit row or log line for any role without the grant (the General Manager, the Store Manager, the Project Manager, and the Inventory Manager for costs), on both pools;
- each home figure but D2's equals the count of its list, for the Inventory Manager, the General Manager and the Executive, on seeded data with a live count; the Store Manager's figures and lists agree with the counted shelves hidden;
- the export command's denied, wrong-company and happy-path tests, the valuation export refused without `finance.cost.read`, and one audit row per export with the report, filters and row count;
- the serial search: matched by its last characters, only in the caller's companies, nothing for a role without the serial page's grant, nothing a live count hides from a counter;
- the plans of point 8 in the report.

Files owned:
- H4's migration;
- `packages/contracts/src/inventory/reports.ts` (the home, report and export contracts);
- `packages/domain/src/queries/inventory/home.ts`, `reports.ts` and `serial-search.ts`;
- `packages/domain/src/commands/inventory/report-export.ts`;
- `apps/web/src/app/(bos)/inventory/page.tsx` and `apps/web/src/app/(bos)/inventory/reports/`;
- `apps/web/src/components/inventory/home*` and `reports*`;
- `apps/web/src/actions/inventory-reports.ts`;
- `apps/web/src/screens/inventory-home.ts` and `inventory-reports.ts`;
- `apps/web/e2e/inventory-home.spec.ts`;
- the volume spike for the plans of point 8.

One block each, under a comment naming H4:
- `screens/home.ts`, the `/home` page and `actions/home.ts` (the section and the tabs);
- the palette's four files and `dto/search.ts`;
- the shared fragment exported from each list's query module (point 2);
- Export on `/inventory/valuation`.

Do not touch:
- D2's tables, commands, queries and screens (read them; after D2 merges, only the exports of point 2);
- `app.stock_move()` and X4's reason registry;
- H2's reservation definers and `app.line_availability()`;
- U2's order and receipt screens and `app.reorder_shortfalls()`;
- H3's count policies and definers (the figures inherit them);
- R3's claims;
- H1's `readStockValuation` (the export calls it as it is);
- FN4's `/finance/stock-valuation`.

Review checklist:
- every home figure equals its list, by the same predicate, under the viewer's own rules;
- no cost or supplier rate on the home, in a report, an export, an audit row, an event or a log line without its grant, on either pool;
- every export audited with its report, filters and row count, refused without `reports.export` or the report's own grant;
- serials found by their last characters only where the serial page opens, with H3's hide intact;
- the plans of point 8 under row security, and the home inside 300 ms;
- the JavaScript budgets hold.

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
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in in a build lane. Write your journeys and run them up to the sign-in, then say in the report which were not run. The seat's integration prep runs every journey and makes the Linux baselines (owner, 28-11-2026 and 01-12-2026).
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: h4-inventory-home <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: h4-inventory-home blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0304 on 01-12-2026; D2's twelve and the other queued slices' merge first). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the merge queue of 01-12-2026, [STATUS](../../10-status.md#in-progress)):**
- `f4-attendance-expenses`: attendance and expenses (Phase 4);
- `j6-qc-costs`: QC and labour cost lines (Phase 4);
- `tc3-reconciliation`: payment reconciliation (Phase 5);
- `d2-dispatch`: dispatch, challans and the e-way bill gate. This slice's dispatch figures wait for it to merge;
- `tc4-connector-updates`: the Tally connector's updates (Phase 5);
- `j9-visit-booking`: visit booking (Phase 4);
- `hp1-help`: help and guides (Phase 7);
- `au1-autonomy`: agent autonomy (Phase 6);
- `dp1-privacy-rights`: privacy rights (Phase 7);
- `j4-subsidy`: subsidy (Phase 4);
- `j7-whatsapp-documents`: WhatsApp documents (Phase 4);
- `sr1-hardening`: the security review's hardening, part two (Phase 7);
- `chore/chromium-158`: `@sparticuz/chromium` 158, held for the owner.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, the state machine registry, the import kinds' registry, the print document registry, the testing lists, `nav.ts`, `turbo.json`, `.env.example`, `js-budget.json` and the audit field labels.

## Report

### 03-12-2026, the lead's cloud VM: early check (Tier A)
`main` (to `d9fc9b04`, 0352) taken in by a merge commit; D2 is on `main`, so the dispatch figures are built now.

**Built:**
- Migration `0353_h4_inventory_reports`: one index, `stock_movements_entity_moved_idx (entity_id, moved_at)` (report 2's period), plain `create index if not exists`. Production's stock tables are created empty by the same release, so no build by hand is needed (DEPLOY §3).
- Contracts `packages/contracts/src/inventory/reports.ts` (home, five reports with their two shapes, the export, the serial hit); `PaletteSearchDto.serials`.
- Queries `packages/domain/src/queries/inventory/home.ts` (`readInventoryHome`, one statement, one count a figure), `reports.ts` (`readStockOnHand`, `readMovements`, `readStockAgeing`, `readBackorders`, `readPurchaseOrderReport`, the whole report for the download), `serial-search.ts` (`searchSerials`).
- Command `inventory.report.export` (`commands/inventory/report-export.ts`): `reports.export` with `inventory.stock.read`, each for the company; people only; one audit row (`inventory_report_export`) with `inventoryReport`, the filters, `withValues` and `rowCount`; refused above 10,000 rows (`inventory_report_too_large`).
- The shared fragments, one block each under a comment naming H4: `dispatchSection()`, `ewayLapsing()` (D2's list now uses them), `reorderAlert`, `awaitingApproval`, `purchaseOrderOverdueSql()`, `receivedToday()` (U2's list uses `reorderAlert`), `liveCount` (H3), `claimInStates()` (R3); the stock health ones (`balanceShown()`, `belowReorder`, `heldItem()`, `noMovementSince()`) live in H4's `reports.ts`, beside the report each counts.
- `WORKSHOP_DEFAULTS.stock.noMovementDays` 180. The palette's four files (serial hits open `/inventory/serials/{id}?company=`, drawn with the stock screen's menu icon, so no icon joins the shell's JavaScript); the Activity log's words for the export; `errors.inventory_report_too_large`.

**Tests (on the slot's Postgres):** `packages/domain/tests/queries/inventory-home.test.ts` 9 (every figure equals its list for the Inventory Manager, the GM and the Executive, now and 400 days on; the Store Manager's figures equal their lists during a live count with bin A's stock left out; no cost or rate key in any report, answer or log line for the GM, the Store Manager and the Project Manager on both pools, no cost for the Inventory Manager; values at the fixture's own costs and rates; serials by their last characters, only in the caller's companies, refused without the serial page's grant, none a live count hides), `tests/commands/inventory-report-export.test.ts` 6 (happy path equal to the screen, audit rows with filters and row count and no value, values only with their grant, denied at the guard for the Store Manager, Field engineer, a caller, a Sales Lead and an agent, wrong company both ways, 10,001 rows refused, the valuation's download refused without `finance.cost.read` in RP1a's command), fixture `tests/fixtures/inventory-home-data.ts`; seven queries added to `reader-parity.test.ts`, the input to `agent-refusals.test.ts`; web `palette.test.ts`, `contract-values.test.ts`, `tests/actions.test.ts` (the palette's answer) updated.

**Checks:**
- `pnpm test:security`: db 90 files passed; domain 149 of 150 (reader parity lacked the new queries; added, then `reader-parity` and `agent-refusals` 2 files, 81 tests passed); web 51 of 52 (`actions.test.ts`'s palette answer lacked `serials`; fixed, 41 passed). After the plan changes below, the three H4 files and reader parity again: 3 files, 23 tests passed. The whole suite has not run again since those changes.
- `pnpm --filter @shakti/domain typecheck`, `pnpm --filter web typecheck`: clean. `eslint --max-warnings 0` on every folder touched: clean. `pnpm copy-lint`: clean. Prettier check on the touched folders: clean. Web unit `palette`, `audit`, `contract-values`, `query-names`, `components/activity`: passed. `pnpm build` and js-budget: not run (no page yet).

**Plans (point 8):** `packages/domain/tests/spike/inventory-home-explain.ts` at 20,342 items, 2,007,393 movements, 1,004,213 balances, 200,981 serials, 5,065 orders, 2,010 reorder rules, 5,040 dispatches (`--clean` takes the volume rows away again). Execution times under row security, warm:
- The home, Inventory Manager: one statement 250 ms; as a whole through `executeQuery` 227 to 267 ms (first call 327, cold), inside 300 ms. Its three heavy figures: below reorder 95 ms, without movement 64 ms, in quarantine 78 ms; the other ten under 4 ms together.
- The home, Store Manager during a live count: **880 ms, over 300 ms**: below reorder 312 ms, without movement 502 ms, in quarantine 89 ms. Each balance and movement row the figures touch runs H3's `app.stock_count_hidden()` for a counter (a definer per row, about 20 µs), so the cost is the blind count's; the probes below already keep it to one row per item.
- Report 1: first page 20 ms, next 13, one hub and category 1, below reorder 69 and 57, quarantine 62. Report 2: per reason over this month 22 ms; **per reason over a year 324 ms, with values 912 ms (over 300 ms)**: 255,000 movements of the year read and sorted (the values join their costs); a reason's movements 6 and 6 ms a page. Report 3 (ageing): **385 and 428 ms a page (over 300 ms)**: each held item's last movement reads its movements in the company, since row security's list of companies (`entity_id = any(...)`) keeps the card's index from giving them newest first. Report 4: 9 and 8 ms. Report 5: per vendor over a year 26 and 24 ms; overdue 3 and 3 ms. Downloads: report 1 at 1,000 rows 87 to 97 ms; below reorder whole 81 ms; a month's gains refused at 10,001 rows in 88 to 163 ms. Serial search: 24 to 33 ms (`executeQuery` 25 to 38 ms); **369 ms for the Store Manager during a live count**.
- What the plans changed: the held-item and no-movement predicates are probes per item fenced with `offset 0` (a join over the window cost the counter 2.7 s and the Inventory Manager's ageing 2 s); below reorder finds the rules first (the planner's item-ordered join read 12.6 million pairs, 1.1 s).

**Decisions the brief did not settle (lead to confirm):**
1. **The serial index is not built.** Under row security only leakproof conditions reach an index, and `lower()` and `reverse()` are not, so `reverse(lower(serial_no)) text_pattern_ops` (with or without `entity_id` first) is never used; the search reads the company's serials by `serials_entity_item_idx` and filters (24 to 33 ms at 50,000 a company). A stored generated column of the reversed lower-cased number with its own `text_pattern_ops` index would serve it (leakproof operators on a plain column), but that is a column on H1's table, outside point 7: the lead's call.
2. An item-led index `(item_id, moved_at desc)` was tried for the last movement and dropped: the planner keeps the card's index.
3. The export has no valuation: RP1a's `reports.report.export` downloads it (the lead's note); the test of the valuation refused without `finance.cost.read` exercises that command.
4. `reports.export` is asked at `entity` scope (FN3 and RP1a ask `team`); the stock reports read with `inventory.stock.read` for the company, not `reports.read`, so the Store Manager reads them and exports none.
5. Report 1 pages by item (each item with all its hubs); its below-reorder view is one row per rule, by hub and category, and takes no bin kind. "In quarantine" counts the report's rows there, an item at a hub. The quantity on order counts drafts too, as U2's reorder job does.
6. Report 4's expected date: H2's availability answers none yet (null until U2), so the soonest expected date of an approved, sent or part-received order still bringing the item.
7. Report 5 counts orders made in the period that are neither drafts nor cancelled; the home's overdue figure opens its overdue view (no period), read as "report 5" where the brief says report 4. Report 2's values: in is a movement into a bin, out a movement out of one, so a transfer is both.
8. Audit keys `inventoryReport`, `movementReason`, `ordersView` (`report` is RP1a's, worded with its keys; no audit key is `reason`). The export's action will pass no idempotency key, so no answer with values is stored for a replay after a grant is withdrawn.

### 03-12-2026, the lead's cloud VM: done
The lead accepted the early check with decisions 2 to 5 as made; on 1, no generated column now.

**The Store Manager's home during a count:** the three stock health figures (below reorder level, no movement, in quarantine) cost it: each balance and movement they read runs H3's per-row `app.stock_count_hidden()` for a counter (312, 502 and 89 ms at §5's volumes). No index of H4's or cheaper query of the same meaning avoids that call, so the stock health tile is read after the page (`HomeStockHealth`, a client fetch through `readInventoryHome` and `executeQuery()`, for every viewer). The ten figures read on the server cost 6 ms together for the Store Manager during a count and 4 ms for the Inventory Manager (the per-figure times of the spike's plans), so the home renders well inside 300 ms; the tile arrives in about 900 ms for a counter during a count and in about 240 ms for everyone else.

**Built since the early check:**
- Screens: `/inventory` (`app/(bos)/inventory/page.tsx`; menu entry Inventory › Inventory overview, first of the Inventory entries, `inventory.stock.read` for a company), `/inventory/reports` and `/inventory/reports/[report]` (filters as a form that reloads the page, fifty rows a page with Next page and First page, Download file for holders of `reports.export`); components `components/inventory/home.tsx` (the one server component), `home-stock-health.tsx`, `home-tile.tsx`, `home-tabs.tsx`, `reports-grid.tsx`, `reports-download.tsx`, `reports-words.ts`; screen helpers `screens/inventory-home.ts`, `screens/inventory-reports.ts`; actions `actions/inventory-reports.ts`.
- `/home`: `HOME_SECTIONS` gains `inventory` (the Inventory Manager's section); the General Manager and the Executive get the views Overview and Inventory (`?view=inventory`), each reading only its own figures.
- The palette: `canSearch()` also for `inventory.stock.read` at company scope, so the Inventory Manager and the Store Manager search serials.
- Journeys `apps/web/e2e/inventory-home.spec.ts` (5 tests, with axe; the seed `e2e/setup/inventory-home.ts` and `INVENTORY_HOME_JOURNEY`), one picture `inventory-home` taken before a serial is typed; Linux baselines left to the lead's prep (host pictures not committed).
- Documents: phase3 §8.2's Built (H4), SECURITY (beside RP1a's paragraph), DATABASE §6.5, `pnpm db:docs`, the workshop pack's STOCK-1 line for the 180 days.
- `js-budget.json`: `/inventory` 197 (measured 187.5), `/inventory/reports` 195 (185.6), `/inventory/reports/[report]` 234 (222.7), each plus 5 %; `/home` stays inside its 195 (187.8); no shared page raised.

**Tests added since:** web unit `screens/inventory-home.test.ts` 5, `screens/inventory-reports.test.ts` 6, `home.test.ts` +1 and one changed, `palette.test.ts` +2 assertions.

**Checks (all through `heavy.sh`):**
- `pnpm test:security`: db 90 files, 2,824 tests passed; domain 150 files, 2,225 passed; web 52 files, 595 passed, 2 skipped.
- Journeys on a fresh slot database (`fresh-db.sh`, migrate, seed, `e2e:seed`), `playwright test e2e/inventory-home.spec.ts`: 34 passed (the 5 tests in three projects, with sign-in), axe clean in light, dark and phone.
- `pnpm build`: passed. `pnpm --filter web js-budget`: every page within budget once the three new ones were added. Web unit tests: 201 files, 1,479 passed, 1 skipped (before the last two unit files' changes; those files passed again alone).
- `pnpm --filter web typecheck`, `pnpm --filter @shakti/domain typecheck`: clean. `pnpm copy-lint`: clean. `pnpm format:check`: clean. `pnpm lint` (the whole repository, last): clean.

**Recorded, as the lead decided:** report 2 per reason over a year 324 ms (912 ms with values) and ageing about 400 ms a page are accepted for reports.

**Follow-up:** the serial search for a counter during a live count takes 369 ms at 50,000 serials a company (each serial row runs the blind count's definer, and no index serves the match under row security). A stored generated column of the reversed lower-cased number with a `text_pattern_ops` index would serve it; not built (the lead, 03-12-2026).

**Decisions since the early check:**
1. The stock health tile is read after the page for every viewer, not only a counter, so the home has one shape and one picture.
2. The stock reports open with `inventory.stock.read` (the Inventory overview's menu grant); they have no menu entry of their own: the overview links to them, and the index lists H1's stock value to holders of `finance.cost.read`.
3. The report pages are server-drawn with plain links for paging; the words of a file come from the server as plain text, so the browser loads no new message group.
4. The palette's serial hit uses the stock screen's menu icon from the sprite, so the shell's JavaScript does not grow.

### 03-12-2026, the lead's cloud VM: fixes
Every finding of the review's eight, as the lead's note asked; `main` not merged. Skills loaded: none (no command or table added; the brief names none for a fix round).

**1. Pictures of each new screen.** `apps/web/e2e/inventory-home.spec.ts` takes five, each in light, dark and the 400 px phone, masking only the figures' counts (`counts()`: the count `<span>` of each tile; every other word and box shows): `inventory-home-section` (the Inventory Manager's `/home` section, the element alone), `inventory-home` (`/inventory`), `inventory-home-gm-view` (the General Manager's `/home?view=inventory` with its tabs), `inventory-reports` (the index, the Executive's, with Stock value) and `inventory-report-stock-on-hand` (the filter form, Download file in the header and the grid, filtered to the project's own hub so it holds the seed's two rows alone). Host pictures were made by the journey run and two looked at (the dark home section and the phone's report page: masks on the counts only, the form and cards in line), then removed: the Linux baselines are the lead's prep.

**2. Each figure opens exactly the list it counts.**
- *Stock counts* and *warranty claims*, whose lists filter by one state (`?state=`), have one figure a state: counts not started, being counted, in review (H3); claims raised, with the serial identified, with a replacement given, with the supplier (R3). The home's groups are now Dispatch, Purchasing, Stock counts, Warranty claims, Stock health. The states live once in the contracts (`COUNT_FIGURE_STATES`, `CLAIM_FIGURE_STATES`), which the home's query reads and the screen's map is tested against.
- *Purchasing:* U2's lists have no filter for them, and the brief keeps H4 off U2's screens, so the four figures open the purchase order report's views, as overdue already did: `reorder_alerts`, `awaiting_approval` (newest first, by `purchase_orders_entity_state_idx`), `overdue`, and `received_today` (newest first), each paged by keyset. Each order's number there links to the order's sheet (`ReportCell.href`; the file keeps the text). The download takes the new views (no period, no value), audited with `ordersView`.
- Tests: `inventory-home.test.ts`'s equality now reads, for every figure, the list its link opens with the same filter, paged to its end (no arithmetic, no 20-row cap), for the Inventory Manager, the GM and the Executive now and 400 days on, and for the Store Manager during a live count; a new case checks each fixture row sits in the one list its figure opens (the reorder draft in reorder alerts only, the manual draft in waiting for approval only, the receipt in today's receipts, each claim and the count in its state's list, U2's alerts box equal to the report's first 20). The journey clicks every one of the 17 figures and compares its count with the rows its list shows (a page of 50 at most), read again until both agree since other journeys run beside it.

**3. PRD trace:** RPT-01, RPT-02 and RPT-03 name H4 and its tests, journeys and spike.

**4. The palette for stock readers:** SECURITY's H4 paragraph says the search now opens for every holder of `inventory.stock.read` for a company, that only the Inventory Manager gains by it, and what it gains (serials, and orders by number through its `crm.account.read`; no leads, quotes or people). `apps/web/tests/actions.test.ts` has the case: an Inventory Manager finds a serial by its last six characters and gets no lead, quote, order or person.

**5. The accepted timings** (report 2 per reason over a year, ageing, and for a counter the stock health tile and the serial search) are in design §8.2's Built record, for STATUS's follow-ups.

**6. Exact journey checks:** the Store Manager's row is read cell by cell (On hand 8, Free 5, In quarantine 3; `cellOf()` reads a table cell under its heading or a card's field on the phone), as are the Inventory Manager's below-reorder row (Reorder level 100, Free 30) and the Executive's hub row (On hand 33, In quarantine 3). The Executive now downloads ageing: the file's header ends in `Value`, the project's cable line ends in a rupee amount, and the audit sheet's change list says Values included, After Yes.

**7. No silent assertion:** `inventory-report-export.test.ts` reads the screen whole (`screenWhole()` pages to the end) and compares the export with it unconditionally, for the valued movements and the purchase orders; a new export of `awaiting_approval` is compared the same way, with its audit row.

**8. One fragment per figure, read by its list:** `countInState()` (H3's `listStockCounts`), `claimInState()` (R3's `listWarrantyClaims`) and `reorderAlert` (U2's alerts) are read by the merged lists; `awaitingApproval`, `purchaseOrderOverdueSql()` and `receivedToday()` (moved to H4's `reports.ts`) by the report's views the figures open; D2's two and the stock health ones as before. The Built record names them.

**Files:** `packages/contracts/src/inventory/reports.ts`; `packages/domain/src/workshop-defaults.test.ts`, `docs/state-machines/readme.md` (the first build's gaps, below); `packages/domain/src/queries/inventory/{home,reports,counts,warranty}.ts`, `queries/procurement/order-queries.ts`; `apps/web/src/screens/{inventory-home,inventory-reports,contract-values}.ts`, `components/inventory/{reports-grid.tsx,reports-words.ts}`, `messages/en.json`; tests `packages/domain/tests/queries/inventory-home.test.ts`, `tests/commands/inventory-report-export.test.ts`, `apps/web/src/screens/inventory-home.test.ts`, `inventory-reports.test.ts`, `apps/web/tests/actions.test.ts`, `apps/web/e2e/inventory-home.spec.ts`; the spike; `docs/02-prd.md`, `docs/03-roadmap-appendix/phase3.md`, `docs/07-security.md`.

**Tests added or changed:** domain `inventory-home.test.ts` 10 (one new), `inventory-report-export.test.ts` 6 (two made unconditional, one export added); web unit `inventory-home.test.ts` 6 (one new), `inventory-reports.test.ts` 7 (one new); web `actions.test.ts` +1; journeys 5 tests, now with 5 pictures each.

**Checks (all through `heavy.sh`, the slot's database on 54331):**
- `pnpm test:security` (the slot's database held no tables when this round began, so the suite migrated and seeded it afresh): db 90 files, 2,824 passed; domain 150 files, 2,226 passed; web 52 files, 596 passed, 2 skipped. `sync.test.ts` passed (14 tests) on the fresh database, as the review expected.
- Typecheck of `@shakti/contracts`, `@shakti/domain` and `web`: clean. ESLint `--max-warnings 0` on every folder touched: clean. `pnpm copy-lint`: clean. `pnpm format:check`: clean. Web unit (the six screen files): 58 passed.
- `pnpm build`: passed; `pnpm --filter web js-budget`: every page within its budget (113 pages); `/inventory/reports/[report]` 223.0 of 234 (222.7 before the order links), `/inventory` 187.5 of 197, `/inventory/reports` 185.6 of 195, `/home` 187.8 of 195.
- Journeys (`e2e:seed`, then `playwright test e2e/inventory-home.spec.ts`, on the slot's database after the suite and the spike's `--clean`, not a fresh one): 31 of 34 passed on the first run; the Executive's three failed on the audit sheet (the change list is a list, not terms), fixed; the Executive's test again with its set-up: 22 passed.
- Unit tests of the packages touched: contracts 29 files, 355 passed; web 201 files, 1,481 passed, 1 skipped; domain 143 files, 3 failed, all three from the first build and none run in its report: `workshop-defaults.test.ts` lacked the approved `stock.noMovementDays` 180, `docs/state-machines/readme.md` lacked its line (`machines:docs` run), and `refusal-coverage.test.ts` did not see the export's denied and wrong-company cases, whose helper reached the command through a second helper (the helper now names `exportInventoryReport`). Fixed; the three files then 42 passed, and the export's suite file again 6 passed.
- `pnpm lint` (the whole repository, last): clean.

**Plans (the spike at §5's volumes, warm, under row security; this run's VM was busier than the early check's, so every time is 10 to 30 % above it):**
- The new views: reorder alerts 7.9 ms (next page 5.2), waiting for approval 2.4 (5.7), received today 0.9 (1.0), each by its index (`purchase_orders_entity_state_idx`; `goods_receipts_warehouse_idx` for 41 receipts of today); overdue 6.4 (3.9).
- The home, one statement with all 17 figures: Inventory Manager 257 ms, as a whole through `executeQuery` 258 to 281 ms (359 cold), inside 300 ms; the seven count and claim figures under 0.5 ms each. Store Manager during a live count 1,076 ms (the stock health figures, read after the page, as decided).
- The rest as before, slower with the VM: report 2 per reason over a year 432 ms (1,316 with values), ageing 528 and 487 ms a page, the counter's serial search 488 ms; reports 1, 4 and 5 and the downloads under 135 ms.

**Decisions this round (lead to confirm):**
1. The counts and claims are one figure a state rather than a filter added to H3's and R3's screens, so no merged screen changes; the home has 17 figures, not 13.
2. The purchasing figures open H4's purchase order report, not U2's lists (the brief keeps H4 off U2's screens and set the precedent with overdue); the reorder alerts stay on top of U2's draft list as well. Each order's number in the report opens the order, for every reader (the order's sheet opens with `inventory.stock.read`, which every reader of the report holds).
3. The e-way bills lapsing figure opens the dispatch page, whose lapsing table (50 at most, drawn on every view) shows exactly those dispatches.
4. The journey compares a figure with its list up to one page (50) and reads the pair again until they agree, since journeys of other slices change company 1's lists while it runs.

## Review

### 03-12-2026, the lead's cloud VM: slice reviewer (Tier A), at `99a267c0`
Read: the brief, design §8.2 and §13, PRD RPT-01 to RPT-03 and NFR-01, AGENTS §5, §6 and §10, and the whole diff from `main` `d9fc9b04`. **No critical or high finding**; the merge is not blocked. Two medium findings and six low ones, below.

| # | Severity | Where | What is wrong, and how it fails | Fix | Status |
|---|---|---|---|---|---|
| 1 | Medium | `apps/web/e2e/inventory-home.spec.ts:112` (the only `snap`) | Brief point 9 and AGENTS §10 ask for light, dark and 400 px pictures of each new screen. The spec takes one picture, `inventory-home`, with every figure list masked (`mask: [main.getByRole('list')]`), so it shows the headings and grey boxes only. The reports index, a report page (the filter form, the grid, paging and Download in the page header) and the General Manager's `/home` tabs have no picture at any width, so a layout fault there (a filter row out of line, the Download button and its failure sentence overflowing the header on a phone) reaches `main` unseen. | Add `snap` for `/inventory/reports`, `/inventory/reports/stock-on-hand?company=1&category=cable` (masking only the counts and dates that change by run) and `/home?view=inventory` as the GM; mask the count `<span>`s on the home, not the lists. | confirmed (read) |
| 2 | Medium | `apps/web/src/screens/inventory-home.ts:71-95` (`figureHref`), design §8.2 Acceptance | Two figures open a list that does not show what they count, against "each figure on the home agrees with its list": *Orders waiting for approval* counts drafts less the unedited reorder drafts but opens `/procurement/orders?state=draft`, which lists every draft (2 reorder alerts and 3 others: the tile says 3, the list shows 5 rows, with the 2 again on top); *Warranty claims open* counts three states but opens the claims list at all states, closed and settled included. The test derives the "list" of the first by arithmetic (`counts.draft - reorderAlerts.length`, and `reorderAlerts` is capped at 20, so the test itself breaks once a shared database holds 21 alerts), not by reading the rows the link opens. | Either give the figures links that show exactly their rows (U2's list and R3's list take a filter; outside this brief, so the lead's call), or split *Warranty claims open* into one tile per state (`?state=`), and record the remaining gap in the Built record. | confirmed (read) |
| 3 | Low | `docs/02-prd.md:406-408` | The trace rows RPT-01, RPT-02 and RPT-03 name neither H4 nor its tests (`packages/domain/tests/queries/inventory-home.test.ts`, `tests/commands/inventory-report-export.test.ts`, `apps/web/e2e/inventory-home.spec.ts`, the spike). | Add H4 and the files to the three rows. | confirmed |
| 4 | Low | `apps/web/src/screens/menu-access.ts:27`, `docs/07-security.md` (H4's paragraph) | The widened `canSearch()` turns the palette's search on for one role only, the Inventory Manager: every other holder of `inventory.stock.read` at company scope (Executive, GM, Store Manager, Project Manager, Accounts) already held `crm.lead.read`. Besides serials, the Inventory Manager now gets order-number hits (`searchSalesOrders` is gated on `crm.account.read`, which they hold for the company): the order number, the customer's name and the state, the same rows `/orders` and `/customers` already show them under row security, so nothing new is read; leads, quotes and team members stay gated on `crm.lead.read` and `admin.users.write`, which they lack. Neither the run file ("the Inventory Manager and the Store Manager search serials") nor SECURITY says so, and no test pins what a stock reader's palette answers. | One line in SECURITY's H4 paragraph; a case in `apps/web/tests/actions.test.ts` for an Inventory Manager (serials and orders, no leads, quotes or people). | confirmed (read the four gates and the seed's matrix) |
| 5 | Low | `docs/03-roadmap-appendix/phase3.md` (Built (H4)) | The lead accepted report 2 per reason over a year (324 ms, 912 ms with values) and ageing (about 400 ms a page) above NFR-01's 300 ms, but only the run file says so; the Built record names the stock health tile and the serial search's timing, not these, and the run file's follow-up lists only the serial search for a counter. | One sentence in the Built record, and the two timings with the serial search in the follow-ups STATUS takes. | confirmed |
| 6 | Low | `apps/web/e2e/inventory-home.spec.ts:220`, `:154-197` | The Store Manager's row is checked with `toContainText('8')`, which passes for "18", "28" or a hub name with an 8; and the Executive's download is stock on hand, which has no value column, so no journey proves a value column reaches a holder's file or that the audit sheet says "Values included: Yes" (brief point 9: "with values, an export"). | Assert the Free and In quarantine cells exactly; download ageing or movements as the Executive and check the `Value` heading and the sheet's Yes. | confirmed (read) |
| 7 | Low | `packages/domain/tests/commands/inventory-report-export.test.ts:121`, `:162` | `if (screen.nextCursor === null) expect(valued).toEqual(screen)` skips its assertion silently when the shared database holds more than 100 opening movements this month (or orders), so the "export equals the screen" proof for the valued shapes can vanish without a failure. | Read the screen whole (page to its end) and assert unconditionally. | plausible |
| 8 | Low | `packages/domain/src/queries/inventory/counts.ts` (`liveCount`), `warranty.ts` (`claimInStates`), `procurement/order-queries.ts` (`awaitingApproval`, `purchaseOrderOverdueSql`, `receivedToday`) | Brief point 2 asks for one fragment per figure that the list itself uses. D2's two and `reorderAlert` are used by their lists; these five are exported beside lists that filter on their own terms (`c.state = $state`, the JS `purchaseOrderOverdue()`, no today filter), so a later change to a list's predicate does not move its figure. The equality tests would catch the drift, so this is a weaker guarantee rather than a fault today. | Accept and say so in the Built record, or have the lists read the fragments when their slices next change. | confirmed (read) |

**Checked and sound:**
- **Values and rates:** no report, export, audit row or log line carries a cost without `finance.cost.read` or a supplier rate without `procurement.rate.read`. Each value shape is chosen by `readsCosts()`/`readsRates()` before the select is built, the shape without values never names `stock_movement_costs`, `item_costs`, `po_line_rates` or `goods_receipt_line_rates`, the DTOs are strict unions on `withValues`, and the cost and rate tables' own policies narrow again. Report 1's "on order", report 4's expected date and report 5's line counts read quantities and dates only. The Inventory Manager gets rates and no cost; the GM, the Store Manager and the Project Manager neither (tests on both pools). The download leaves the valuation to RP1a's `reports.report.export`, refused without `finance.cost.read` (tested).
- **The export command:** `reports.export` at `entity` with `inventory.stock.read` at `entity` (`alsoRequires`), `peopleOnly`, in the registry and in `PEOPLE_ONLY_INPUTS`; one `ctx.audit()` (`inventory_report_export`) with `inventoryReport`, the filters by name (a hub's id, a category, a bin kind, the period, the reason, the view), `withValues` and `rowCount`, never a value, name or row; every `auditFields` key labelled in `screens/audit.ts` with words in `en.json`; no event; the action passes no idempotency key, so no valued answer is kept for a replay. Denied (Store Manager, Field Engineer, a caller, a Sales Team Lead, an agent, at the guard), wrong company both ways, happy path equal to the screen, 10,001 rows refused rather than cut. The CSV goes through `csvField`, which defuses formulas.
- **Figures equal their lists:** each figure runs under the viewer's own grants and row security in one statement through `executeQuery()`; the home checks the same `inventory.stock.read` the lists check; the tests compare every figure with its list for the Inventory Manager, the GM and the Executive, now and 400 days on, and for the Store Manager during a live count with the counted bin left out; a figure is shown only where its list's menu entry opens (`visibleFigures`), never as zero.
- **Stock health after the page:** `HomeStockHealth` calls the `readInventoryHome` action, which reads through `executeQuery()` (name `readInventoryHome`, the reader pool) under the viewer's own grants; it imports only types from `@shakti/contracts`; the figures it may ask for are checked again on the server.
- **Serial search:** `searchSerials` checks `inventory.stock.read` at `entity` (the serial page's grant), reads only the request's companies, and row security decides the rows, H3's `serials_count_blind` included (tested for a counter); a hit carries the serial, item, company and state, never a customer; `%`, `_` and `\` are escaped. The non-leakproof `reverse(lower())` runs only after the policies, so it leaks nothing; no index serves it, as recorded.
- **The index:** `stock_movements_entity_moved_idx (entity_id, moved_at)`, plain `create index if not exists` in a generated migration with its snapshot and journal entry; DATABASE §6.5 and `pnpm db:docs` match. No table, definer, policy or permission is added or redefined.
- **Plans:** the spike (`packages/domain/tests/spike/inventory-home-explain.ts`, not in any vitest include) reads `EXPLAIN (ANALYZE)` under row security at §5's volumes for every figure, each report's first and next page, the downloads and the serial search, with the timings in the early check; the over-300 ms reads are named (finding 5 for where they are recorded).
- **The web layer:** reads only through `executeQuery()` with names, the download only through `executeCommand()`; `/inventory`, `/inventory/reports` and the report pages call `screenAccess(navRequires('inventory-home'))`; an unknown report or a company outside the person's stock companies answers not-found; no connection or secret at import time.
- **Copy:** every new word in `en.json`, plain and final; `errors.inventory_report_too_large` says what to do. No skipped test, `.only` or sleep in the new tests.
- **The security suite** (`pnpm test:security` through `heavy.sh`, on the slot's database, 54331, at `99a267c0`): db 90 files, 2,824 passed; domain 150 files, 2,225 passed (H4's `inventory-home`, `inventory-report-export`, `reader-parity` and `agent-refusals` among them); web 51 of 52 files, 594 passed, 2 skipped, **1 failed**: `apps/web/tests/sync.test.ts` › "pages a round and carries on from each page" ("the pull never finished"). That test pulls at 3 changes a page and gives up after 99 pages; the slot's database, aged by the build's and this review's runs, holds 363 active stocked items (the suites' fixtures make items each run; H4's archives its hubs and leaves its three items active), which the sync's reference collection sends to every phone, so a round needs more than 99 pages. It touches nothing H4 changed and passes on a fresh database (the builder's run, and CI); not a finding against this slice, but the next fresh database is the check.

**Not checked:** the journeys (no sign-in in this session; I read `apps/web/e2e/inventory-home.spec.ts` and its seed and ran none of its five tests, nor the other specs beside the seed's live count of company 1's bin IH-01); the Linux baselines (none committed yet, so no picture to look at for layout); `pnpm build` and `js-budget` (the builder's measures stand); the spike's volumes (not re-run). The migration is `0353`, which `main` now also uses (`0353_j10_discom_packs`, to `0357`): the lead renumbers it at the merge. `js-budget.json` is a checks file, so the pull request needs the owner's `checks-ok`.

## Integration

### Integration prep after J8, 03-12-2026, cloud (the lead's VM, worktree `h4-inventory-home`, Postgres 54331; integrate.sh on 54340): prepped
Took `main` `42c7617c0` (J10 #369, #370, HR3 #365, J8 #371) into the branch from `0351f884e` (saved in `../h4-inventory-home-premerge.sha`) with a merge commit, following slice-integration §5: merge commit `15dd1697e`, pushed.
- **Install:** `pnpm install --offline --frozen-lockfile`: lockfile up to date; no `package.json` or lockfile changed.
- **Migration:** `renumber-migrations.mjs origin/main 0351f884e` moved `0353_h4_inventory_reports` to `0360_h4_inventory_reports` (`main`'s last is `0359_j8_dcr_loan_gates_rls`); its SQL is as written (one `create index if not exists "stock_movements_entity_moved_idx" … ("entity_id","moved_at")`), its journal time `1796302349339` follows `main`'s last (`1796218362184`). `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` and `machines:docs` ran. No document or code cites the old number (only this file's history and the generated data documents, which now name `0360`).
- **How the conflicts were settled:**
  - `merge-union.py` (each hunk read, both sides kept, H4's block then J8's): `packages/contracts/src/index.ts`, `packages/domain/src/command/registry.ts` (the import and the entry), `packages/domain/src/index.ts`, `packages/domain/tests/queries/reader-parity.test.ts` (the imports and the queries).
  - `en.json`: `merge-json.py`, "conflicting values (main kept): []".
  - The migration journal and the `0353` snapshot: `main`'s, restored by the renumbering; the data documents: `main`'s, then regenerated.
  - Merged without a marker and read: `nav.ts`, `screens/audit.ts`, `contract-values.ts` and its test, the e2e seed and users, `agent-refusals.test.ts`, `schema/stock.ts`, `js-budget.json`, the documents.
- **What the merge broke:** nothing; no fix commit.
- **Redefinitions checked against `main`'s latest:**
  - H4's one migration redefines no function, check constraint, foreign key, policy, grant or permission; it adds one index. No migration on `main` makes an index on `stock_movements (entity_id, moved_at)` under another name (the table's others are H1's 0230: card, from bin, to bin, serial, ref, batch, opening, reverses).
  - `packages/domain/src/queries/procurement/order-queries.ts`: #363's microsecond cursors were already in the branch's base; the merged file keeps them (`cursorTime`, `CursorTimeSchema`, `microsecondText`; the orders' and receipts' cursors), H4's figure fragments (`reorderAlert`, which `listPurchaseOrders`' alerts read; `awaitingApproval`; `purchaseOrderOverdueSql()`) and J8's `isDcr` on an order's lines and in the print loader.
  - The palette's `canSearch()` (`apps/web/src/screens/menu-access.ts`): `main` has not changed the file since the branch's base, and `main`'s role grants add no `inventory.stock.read` (HR3 adds only `hr.incentive.read` and the platform's `hr.incentives.process`), so the widening still opens the search for the Inventory Manager alone, as SECURITY's H4 paragraph says.
  - `js-budget.json`: against `main`, the branch adds only H4's three pages (`/inventory` 197, `/inventory/reports` 195, `/inventory/reports/[report]` 234); no shared page is raised.
  - `.env` holds every key of the merged `.env.example`.
- **Keys used twice:** none from the merge. Checked: `en.json`, `js-budget.json` and the copy-lint config (raw JSON, no repeated key); the audit field kinds and event map (its one repeated key, `catalogue.pump_curve.set`, is repeated on `main` too, with the same value); the menu's ids; the e2e users' keys; the registry's entries; `agent-refusals.test.ts`'s inputs (the keys repeated there are in its separate people and agent maps, as on `main`).
- **Typecheck right after the merge** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`), on `15dd1697e`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, `urls_not_on_54340=0`. No Prettier finding.
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, rc=0:
  - contracts 355 (29 files); db 202 (16 files); domain 3,711 (145 files); web 1,495 passed, 1 skipped (202 files);
  - ui 107 (11); tokens 146 (3); copy-lint 17 (1); voice 51 (5); voice-agent 36 (6); tally-connector 68 passed, 1 skipped (11).
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0:
  - db 2,897 passed (93 files); domain 2,298 passed (153 files); web 605 passed, 2 skipped (54 files);
  - `db:verify` rc=0.
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0:
  - audit: 5 moderate, already reviewed and ignored;
  - build passed with `.env` aside (back in place after);
  - jsbudget: "Every page is within its budget (115 pages)"; `/inventory` 187.5 of 197, `/inventory/reports` 185.6 of 195, `/inventory/reports/[report]` 223.0 of 234, `/home` 187.8 of 195;
  - gitleaks: 23 commits scanned, no leaks found.
- **Journeys and Linux baselines** (each project on a fresh slot database, `fresh-db.sh shakti-pg-h4-inventory-home 54331`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`, `--update-snapshots=changed` first, then a fresh database again and the same without it). No journey failed in any run; neither known flake (fail-closed's `pin_codes`, J9's visits race) came up. Each run's first outbox drain is the same (60 claimed, 50 published), as on an empty database.
  - desktop-light: update 348 passed, 1 skipped, 30 pictures written; verify 348 passed, 1 skipped, nothing written (`b26a8241f`).
  - desktop-dark: update 331 passed, 18 skipped, 30 pictures written; verify 331 passed, 18 skipped, nothing written (`2bf6bc198`).
  - phone: redone in full after the VM restart, from `main`'s phone pictures: update 331 passed, 18 skipped, 12 pictures written; verify 331 passed, 18 skipped, nothing written. The 12 are byte for byte those of `ae3a7606e`, so no further commit.
  - The desktop counts come from the first agent's logs; each verify ran on a fresh database after its update, and its pictures were committed after it passed.
- **The pictures, each opened against `main`'s:**
  - New in all three projects (5 each, `inventory-home.spec.ts`): `inventory-home` and `inventory-home-section` (the Inventory overview, a company's five groups of figures and Stock reports), `inventory-home-gm-view` (the GM's home on its Inventory tab), `inventory-reports` (the six reports) and `inventory-report-stock-on-hand` (Home store's two items, 33 on hand with 3 in quarantine, and 1). The figures are masked.
  - The new menu entry (desktop only, 18 pictures): the menu grows by one line for the roles that read stock, so the masked menu is longer and Collapse menu leaves the picture: `design`, `admin-agents`, `dispatch-list`, `dispatch-picking`, `dispatch-sheet`, `dispatch-gates-loan`, `dispatch-gates-panels`, `serial-dcr`, `documents-to-check`, `finance-order-payments-accounts`, `imports-job`, `imports-identity-left-out`, `integration-health`, `settings-pipelines`, `procurement-vendors`, `count-to-count`, `subsidy-tab`, `warranty-list`. Each differs by 7,582 pixels in that one band of the menu (`serial-dcr`, `subsidy-tab` and dark `imports-identity-left-out` by under 40 more, text smoothing).
  - H4's journey items and hubs (all three projects): `catalogue-items`, `catalogue-read-only` and `price-master-executive` list the six Home cable and Home pump items (JIH-…) before the Journey items; `stock-hubs` gains the three Home stores (JIH-DD, JIH-DL, JIH-PH) with their four bins each (and, on desktop, the longer menu).
  - The homes (all three projects): `home-executive` and `home-general-manager` gain the Overview and Inventory tabs and the Inventory overview tile; `home-accounts` gains the Inventory overview tile.
  - No shared screen changes by less than the 300-pixel allowance: the menu change is 7,582 pixels on every desktop picture that shows it, phone pictures show the menu closed, the palette's serial results and the two new activity value names appear in no picture (`activity-log` and the palette in `quotes.spec.ts` show neither); so no picture was deleted and made again.

### Clash check on the chain tip, 04-12-2026, cloud (seat VM, worktree `h4-early` on `early/h4-inventory-home`, Postgres 54331; integrate.sh on 54340): blocked on the JavaScript budget
An ahead-prep without the journeys or the Linux baselines, on the scratch branch `early/h4-inventory-home`, never opened as a pull request. It covers H4's head `4d77fd73e`, which is also `feat/h4-inventory-home`'s head, so the fix round's migration body is the one checked (the moved SQL is byte for byte `feat/h4-inventory-home`'s `0360_h4_inventory_reports.sql`).
- **Merges** (slice-integration §5, premerge `4d77fd73e` saved in `../h4-early-premerge.sha`):
  - `830f7b066`: `main` `a00bdfd26` (AG1, FN6, F3, DP1 and the rest). The 34 conflicted pictures took `main`'s (the final re-take remakes them); `en.json` by `merge-json.py` ("conflicting values (main kept): []"); PRD RPT-01 and RPT-02 by hand (H4's lines and FN6's together: phases 1, 3, 5, 6, slices R1, H4, FN6, RP1a); the data documents, the journal and the `0360` snapshot `main`'s.
  - `959aa6ad6`: `prep/rp1b-margins` `0530bd165` (HP1, J11, #378, AG2, RP1b), which holds `a00bdfd26`. `merge-union.py` on `contract-values.test.ts`, `reader-parity.test.ts` and `e2e/support/users.ts` (each hunk read; H4's block, then the tip's; the union put back the `/**` before J11's `HANDOVER_JOURNEY`); `en.json` by `merge-json.py` (`[]`); the 18 conflicted pictures the tip's; by hand: `home/page.tsx` (the Executive part keeps RP1b's `MarginsPart` beside `ExecutivePart`, and H4's `inventory` part stays), PRD RPT-01 and RPT-02 (H4's lines with RP1b's margins, variance and statements), SECURITY (H4's paragraph, then RP1a's as the tip has it and RP1b's). No copy-lint config conflict, so `merge-copylint.py` was not needed.
- **Install:** `pnpm install --offline --frozen-lockfile`, "Done"; no package or lockfile change.
- **Migration:** `renumber-migrations.mjs origin/prep/rp1b-margins 4d77fd73e` moved `0360_h4_inventory_reports` to `0384_h4_inventory_reports` (the tip's last is `0383_ag2_orchestrator_rls`); journal time `1796316430166`, after the tip's `1796316429166`; the `0384` snapshot's `prevId` is `0383`'s `id`, and it differs from `0383`'s only by `stock_movements_entity_moved_idx`. No stale renumbered file. `pnpm db:generate`: "No schema changes, nothing to migrate"; `pnpm db:docs` and `machines:docs` ran (the data documents name `0384`). DATABASE cites no H4 migration number (its `stock_movements` row says "Built (0230)" and names the index), so nothing there changed.
- **Redefinitions:** H4's one migration redefines no function, check constraint, foreign key, policy or grant; it adds one index, and no migration of the tip makes an index on `stock_movements (entity_id, moved_at)` under another name. The migrations folder differs from the tip's only by `0384`, its snapshot and its journal entry, so every body the lead named is the tip's own, unchanged by the merge:
  - the notice type checks: `notifications_type_check` and `notification_preferences_type_check` in AG2's 0382, 27 kinds each, 0379's 26 plus `project_step_late`;
  - `files_purpose_check`: J11's 0377, HP1's 0375 list plus `handover_kit_pdf` (30);
  - `app.file_purpose_grant()`: J11's 0378, with HP1's `role_guide` and J11's `handover_kit_pdf` branches;
  - `app.platform_only_permissions()`: DP1's 0367 (no later redefinition on the tip);
  - `app.agent_note_reversal()`: AG2's 0383 (after AU1's 0321 and AG1's 0361), whose DATABASE row names both Orchestrator branches.
- **Keys used twice:** none. Checked: `en.json`, `js-budget.json` and the copy-lint config parsed for repeated keys; the menu ids; the journey users' `key`s and exported names; the command registry (`inventory.report.export` once); the audit actions (435), code groups (139) and field kinds (566 pairs, no field with two kinds); H4 adds no event, so the event registry, the catalogue test, the testing lists, the seeds and `unmasked-fields.test.ts` are the tip's; H4's seed codes (`JIH-…`, bins `IH-…`) appear in no other seed, and it adds no journey project number. The palette's `canSearch()` widening is as before: no role grant of `main` or the tip adds `inventory.stock.read` (F3 adds `inventory.dispatch.arrive`, HP1 `help.feedback.read`, DP1 `privacy.*`).
- **What the merge broke, fixed:** HP1's help registry test wants a help file for every menu item, and H4 adds Inventory › Inventory overview: `261793e0b` adds `apps/web/help/inventory-home.md` (titled with the menu's name; the five groups of figures, the six reports, the download for those who may download reports, serials by ⌘K, counted shelves left out, values only with cost or rate permission). `src/help/registry.test.ts` 8 passed.
- **Typecheck right after the merges** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`), on `261793e0b`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, `urls_not_on_54340=0`; no Prettier finding; copy-lint "catalogues, templates and help files are clean".
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, rc=0, 0 cached:
  - contracts 355 (29 files); db 207 (16); domain 3,964 (158); web 1,553 passed, 1 skipped (213);
  - ui 107 (11); tokens 146 (3); copy-lint 20 (1); voice 51 (5); voice-agent 36 (6); tally-connector 68 passed, 1 skipped (11); field 91.
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0:
  - db 3,079 passed (98 files); domain 2,449 passed (163 files); web 635 passed, 2 skipped (59 files);
  - `db:verify` rc=0.
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION FAILED`, on the JavaScript budget alone:
  - audit rc=0: 5 moderate, already reviewed and ignored;
  - build rc=0 (`Tasks: 2 successful`, 0 cached), `.env` back in place after;
  - **jsbudget rc=1**: four pages over, by 0.1 kB on the three shell-only pages and 1.1 kB on the home. Gzip kB, this tree against the budget, and the tip's last measure from its preps:

    | Page | Here | Budget | Tip's measure |
    |---|---|---|---|
    | `/admin/integrations` | 252.0 | 252 | 251.9 (AG2's prep) |
    | `/admin/users` | 246.1 | 246 | 245.9 (AG2's prep) |
    | `/projects/cmc` | 219.0 | 219 | 218.9 (AG2's and J11's preps) |
    | `/home` | 197.1 | 196 | 195.5 (RP1b's prep) |

    H4's own pages pass: `/inventory` 196.8 of 197, `/inventory/reports` 194.9 of 195, `/inventory/reports/[report]` 232.3 of 234. The three shell-only pages grow by H4's menu entry and the palette's serial search, which every staff page carries; `/home` also by H4's Overview and Inventory tabs and the Inventory section. `js-budget.json` is not edited here: the lead raises the budgets.
  - gitleaks rc=0: 183 commits scanned, no leaks found.
- **Not run:** the e2e step, the journeys and the Linux baselines (the final re-take after F5 and DP1b remakes them).
- **Final tree:** `b3728519f8fd60ef14724a7769dbdd82a7b1ee70` at `261793e0b` (the code all four parts ran on; this entry adds only this file). Logs: `../h4-early.int.part1.log` to `../h4-early.int.part3.log`, `../h4-early.int.log` (part 4) and its `.<step>` files.

### Ahead-prep on AG3's prep head, 04-12-2026, cloud (seat VM, worktree `h4-inventory-home` on `prep/h4-inventory-home`, Postgres 54331; integrate.sh on 54340): blocked on the JavaScript budget and a new audit advisory
The scratch branch `prep/h4-inventory-home` starts at the clash check's `02829c874`, so its fixes stand (the help file `261793e0b`). Never opened as a pull request; `feat/` and `early/` untouched.
- **Merges** (slice-integration §5, premerge `02829c874` saved in `../h4-inventory-home-prep-premerge.sha`, the second's `bc83c7bd0` in `../h4-inventory-home-prep-premerge2.sha`):
  - `bc83c7bd0`: `main` `4628e32d7` (F5 #382, #383). `merge-union.py` on `e2e/support/users.ts` (H4's `INVENTORY_HOME_JOURNEY`, then F5's `FIELD_NOTICES_JOURNEY`; the hunk read, the `/**` in place); `en.json` by `merge-json.py` ("conflicting values (main kept): []"); the data documents, the journal and the `0384` snapshot `main`'s, then regenerated.
  - `504da8afc`: `prep/ag3-chief-of-staff` `dbc94aa39` (DP1b and AG3 on `main`; the head named in the lane prompt; the branch had since moved to `4ecc27ab2`, seat 1's desktop-light pictures before their verify, which is not taken in). `en.json` by `merge-json.py` (`[]`); the data documents, the journal and the `0386` snapshot the head's, then regenerated; by hand:
    - `home/page.tsx`: H4's companies, Inventory part and tabs kept with AG3's morning card; the card shows before the first Executive or Manager part in the person's own view, and the Inventory view still reads only its own figures (no card there).
    - `queries/inventory/dispatch.ts`: both slices had factored D2's lapsing predicate out of `listLapsingDispatches` (H4's `ewayLapsing`, AG3's `lapsingDispatchWhere` over `LATEST_EWAY_VALID_UNTIL`), with the same SQL. The merge keeps AG3's one helper; H4's copy is gone and `queries/inventory/home.ts` reads `lapsingDispatchWhere` (then `prettier --write` on `home.ts`).
  - `js-budget.json` merged without a marker: the head's file (its raised `/admin/integrations` 253, `/admin/users` 247, `/projects/cmc` 220) with H4's three page entries; not edited.
  - Merged without a marker and read: `e2e/setup/seed.ts`, `screens/audit.ts`, `contract-values.ts`, `contracts/src/index.ts`, the command registry, `domain/src/index.ts`, `workshop-defaults.ts` and its test (H4's `stock.noMovementDays`, AG3's `retention.chiefBriefingDays` and `briefing`), `reader-parity.test.ts`, `agent-refusals.test.ts`, DATABASE, SECURITY, the state machines' readme.
- **Install:** `pnpm install --offline --frozen-lockfile` after each merge: "Lockfile is up to date"; no `package.json`, lockfile or `pnpm-workspace.yaml` differs from `main`.
- **Migration:** `renumber-migrations.mjs origin/main 02829c874` moved `0384_h4_inventory_reports` to `0386`; then `renumber-migrations.mjs dbc94aa39 bc83c7bd0` moved it to **`0389_h4_inventory_reports`** (the head's last is `0388_ag3_chief_briefings_rls`). Journal time `1796377815981`, after the head's `1796377814981`. The SQL is byte for byte the branch's (one `create index if not exists "stock_movements_entity_moved_idx" … ("entity_id","moved_at")`); the `0389` snapshot's `prevId` is `0388`'s `id` and it differs from `0388`'s only by that index. `pnpm db:generate` after each: "No schema changes, nothing to migrate"; `pnpm db:docs` and `machines:docs` ran. No document or code cites the number.
- **Redefinitions:** H4's one migration redefines no function, check constraint, foreign key, policy, grant or permission, and no migration of the head makes an index on `stock_movements (entity_id, moved_at)` under another name (H1's 0230 has card, from bin, to bin, serial and the rest, each with other columns). The migrations folder differs from the head's only by `0389`, its snapshot and its journal entry, so every body the lead named is the head's own: the notice type checks (`notifications_type_check`, `notification_preferences_type_check`) in AG3's 0387; `files_purpose_check` in J11's 0377; `app.file_purpose_grant()` in J11's 0378; `app.platform_only_permissions()` in DP1's 0367; `app.role_may_hold()` in AG3's 0388; `app.agent_note_reversal()` in AG2's 0383. DP1b's 0386 redefines the `app.erase_privacy_*`, `app.erase_privacy_subject()` and `app.privacy_export_records()` definers, and AG3's 0388 `app.purge_chief_briefings()` and `app.notice_briefing_people()`: H4 touches none of them.
- **DP1b's privacy coverage register:** H4 adds no table (its schema change is the one index on `stock_movements`), so the register has nothing new to classify; its coverage tests pass in part 3.
- **Keys used twice:** none. `en.json`, `js-budget.json` and the copy-lint config parsed for repeated keys; the menu ids (71, `inventory-home` once); the journey users' `key`s and exported names; the command registry (`inventory.report.export` once). The head's role grants add only `agents.briefing.write`, to no person's role, so the palette's `canSearch()` widening still opens the serial search for the Inventory Manager alone. Help: `inventory-home.md` is in place for the menu item.
- **Typecheck right after the merges** (`heavy.sh pnpm typecheck`, on `504da8afc`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, `urls_not_on_54340=0`; no Prettier finding; copy-lint "catalogues, templates and help files are clean".
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, rc=0, 0 cached:
  - contracts 369 (30 files); db 208 (16); domain 4,057 (160); web 1,566 passed, 1 skipped (215);
  - ui 107 (11); tokens 146 (3); copy-lint 20 (1); voice 51 (5); voice-agent 36 (6); tally-connector 68 passed, 1 skipped (11); field 148.
- **Part 3** (`security dbverify`), three runs:
  - The first two: `=== INTEGRATION FAILED`, only db `fail-closed.test.ts` "pin_codes returns zero rows when the context has an empty entity scope" (`expected 0 to be greater than 0`), the known flake (DP1b's prep): the first run met it on the empty database before any CRM fixture had written a pin code, and vitest's local results cache (`packages/db/node_modules/.vite/vitest/…/results.json`, `failed: true`) then ran that file first again. Deleting that cache file, and changing no test, ended it. `db:verify` rc=0 each time.
  - The third: `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0. db 3,106 passed (101 files); domain 2,499 passed (167 files); web 650 passed, 2 skipped (61 files).
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION FAILED`, on two steps neither merge caused:
  - **audit rc=1**: a new advisory, `GHSA-c6wh-w8c3-cv3g` (moderate, `glob` <=14.0.5, "Absolute `ignore` pattern silently bypassed when `root`/`cwd` path contains braces", patched in >=14.0.6), 207 paths, every one shown through `apps__field` (`@sentry/react-native` › `expo` › … › `jest` › … › `test-exclude` › `glob`); "1 vulnerabilities found, Severity: 1 moderate, 5 ignored: 5 moderate". The lockfile and `pnpm-workspace.yaml` are `main`'s, so `main` has it too: the lead decides between an ignore with its reason and a bump.
  - build rc=0, `.env` back in place after.
  - **jsbudget rc=1**: five pages over (gzip kB):

    | Page | Chunks | Raw kB | Gzip kB | Budget kB |
    |---|---|---|---|---|
    | `/catalogue/kits` | 20 | 770.5 | 242.1 | 242 |
    | `/procurement/orders/[id]/receive` | 19 | 704.7 | 220.0 | 220 |
    | `/calling` | 18 | 688.9 | 213.1 | 213 |
    | `/inbox` | 18 | 669.6 | 207.0 | 207 |
    | `/home` | 17 | 640.3 | 197.1 | 196 |

    The head's own measure (AG3's prep): every page within budget; `/home` was 195.5 at DP1b's prep. The four shell-only pages grow by 0.1 kB with H4's menu entry and the palette's serial search, which every staff page carries; `/home` also by H4's Overview and Inventory tabs and the Inventory section (197.1, as at the clash check). Close: `/admin/integrations` 252.3 of 253, `/admin/users` 246.2 of 247, `/projects/cmc` 219.2 of 220, `/inventory/serials/[id]` 241.9 of 242. H4's own pages pass: `/inventory` 196.8 of 197, `/inventory/reports` 194.9 of 195, `/inventory/reports/[report]` 232.3 of 234. `js-budget.json` is not edited: the lead raises the budgets.
  - gitleaks rc=0: 84 commits scanned, no leaks found.
- **Not run:** the e2e step, the journeys and the Linux baselines, which wait for the budgets and the audit; so no third merge of `prep/ag3-chief-of-staff` (it was at `4ecc27ab2`, seat 1's wip desktop-light pictures).
- **Final tree:** `7a0b8c9a5cfd1bc186c5dc83302b736d543f3ac5` at `504da8afc` (the code all four parts ran on; this entry adds only this file). Logs: `../h4-prep.int.part1.log`, `part2`, `part3`, `part3b`, `part3c` and `part4`, each with its `.<step>` files.

### Ahead-prep continued, 05-12-2026, cloud (seat VM, worktree `h4-inventory-home` on `prep/h4-inventory-home`, Postgres 54331; integrate.sh on 54340): ahead-prepped
Continues the entry above from its block. The lead raised the five budgets on the branch (`8be60583e`, `/catalogue/kits` 243, `/procurement/orders/[id]/receive` 221, `/calling` 214, `/inbox` 208, `/home` 198) and put glob's advisory in the audit's ignore list on `fix/glob-advisory` (#385, not merged; `main` is still `4628e32d7`).
- **Merges** (each pushed to `prep/h4-inventory-home` only):
  - `0fc778e8f`: `fix/glob-advisory` `231ca4cb6` (one ignore entry with its reason in `pnpm-workspace.yaml`); no conflict.
  - `41fbe824f`: `prep/ag3-chief-of-staff` `a15ae7853` (seat 1's AG3 pictures, `4ecc27ab2`, `f868320b2` and `a15ae7853`); pictures only, no conflict.
  - `6cd03b285`: `prep/ag3-chief-of-staff` `179e1ff10` ("report: ag3-chief-of-staff ahead-prepped"), fetched again just before the phone journeys; its run file only. Its report says each of its three projects' verify passed with nothing written, so the phone pictures of `a15ae7853` are verified ones.
  - Earlier in this prep (the entry above): `bc83c7bd0` (`main` `4628e32d7`) and `504da8afc` (`prep/ag3-chief-of-staff` `dbc94aa39`).
- **What the merges changed:** after `504da8afc`, only `pnpm-workspace.yaml`'s ignore list, pictures and AG3's run file, so no code; parts 1 to 3 stand as run on `504da8afc` (the entry above), and only part 4 ran again. The migration stays `0389_h4_inventory_reports`.
- **Part 4 again** (`audit build jsbudget gitleaks`, on `0fc778e8f`): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0:
  - audit: "All found vulnerabilities were already reviewed and decided to be ignored", 6 moderate ignored;
  - build `Tasks: 2 successful`, 0 cached, `.env` back in place after;
  - jsbudget: "Every page is within its budget (124 pages)": `/catalogue/kits` 242.1 of 243, `/procurement/orders/[id]/receive` 220.0 of 221, `/calling` 213.1 of 214, `/inbox` 207.0 of 208, `/home` 197.1 of 198; H4's `/inventory` 196.8 of 197, `/inventory/reports` 194.9 of 195, `/inventory/reports/[report]` 232.3 of 234;
  - gitleaks: 88 commits scanned, no leaks found.
- **Journeys and Linux baselines**, each project on a fresh slot database (`fresh-db.sh shakti-pg-h4-inventory-home 54331`, then several queries in a row before the seed), `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`, then a fresh database again and the same without updating. No journey failed or was flaky in any run.

  | Project | Update | Written | Verify | Written on verify | Commit |
  |---|---|---|---|---|---|
  | desktop-light | 393 passed, 2 skipped | 32 | 393 passed, 2 skipped | 0 | `b0dfac43e` |
  | desktop-dark | 374 passed, 21 skipped | 32 | 374 passed, 21 skipped | 0 | `b80d0d314` |
  | phone | 375 passed, 20 skipped | 9 | 375 passed, 20 skipped | 0 | `e16e9c37b` |

- **The pictures, each measured against the merged tree's and the changed ones opened:**
  - H4's menu entry, desktop only (20 per project, with `job-cost-sheet`): `design`, `admin-agents`, `dispatch-gates-loan`, `dispatch-gates-panels`, `serial-dcr`, `dispatch-list`, `dispatch-picking`, `dispatch-sheet`, `documents-to-check`, `field-arrival` (F5's new picture), `finance-order-payments-accounts`, `imports-identity-left-out`, `imports-job`, `integration-health`, `settings-pipelines`, `procurement-vendors`, `count-to-count`, `subsidy-tab`, `warranty-list`: 7,582 pixels each, the one band of the menu's mask (a few more on `serial-dcr`, `subsidy-tab`, light `imports-identity-left-out` and dark `settings-pipelines`, text smoothing). `job-cost-sheet`: 446 pixels, the menu's mask now reaching the page's last two rows, over the allowance, so remade exactly.
  - H4's own pictures, desktop: `inventory-home`, `inventory-reports` and `inventory-report-stock-on-hand` gain the top bar's third masked button, which the shell gained after these pictures were made (3,545 pixels light, 4,701 dark); `inventory-home-gm-view` grows 2,796 to 2,816 px (the GM's home below the Inventory view) and, on phone, 6,910 to 7,130 px. `inventory-home-section` and the phone's H4 pictures are unchanged: the phone's top bar shows the same two masked buttons.
  - H4's journey seed (all three projects): `catalogue-items`, `catalogue-read-only`, `price-master-executive` and `price-master-read-only` list the six Home cable and Home pump items (JIH-…) before the Journey items; `stock-hubs` gains the three Home stores with their bins (desktop 2,548 to 3,737 px, phone 5,926 to 9,040 px).
  - The homes (all three projects): `home-executive` and `home-general-manager` gain the Overview and Inventory tabs above AG3's "This morning" card, and the Inventory overview tile among the shortcuts (desktop 4,465 to 4,635 and 2,881 to 2,943 px; phone 10,608 to 10,782 and 6,644 to 6,818 px); `home-accounts` gains the Inventory overview tile (desktop 1,706 to 1,794 px, phone 4,196 to 4,306 px).
  - Nothing H4 changes stays under the 300-pixel allowance: on every desktop picture whose menu shows H4's entry, the menu's mask ends either above the page's foot (a 7,582-pixel band) or already at it (no change); the one picture whose mask was two rows short (`job-cost-sheet`, light and dark) changed by 446 pixels and was remade. Phone pictures show the menu closed. So no picture needed deleting and remaking.
- **Final tree:** `5857fde25aeca319e4af604eac615a47345589e4` at `e16e9c37b` (the code and pictures checked; this entry adds only this file). Logs: `../h4-prep.int.part4b.log` and its `.<step>` files; `../h4-prep-snap-{dl,dd,ph}-{u,v}.log`.
