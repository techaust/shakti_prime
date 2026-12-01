# H4 Inventory home and stock reports (wave 3)

| | |
|---|---|
| Branch | `feat/h4-inventory-home` on GitHub, from `main` `31e56c06` (H2 #308, U2 #311, R3 #317 and H3 #343 merged) |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the valuation report and every report's values behind `finance.cost.read` and `procurement.rate.read`, audited exports |
| Usage | brief drafted in a brief lane (slot 2), Opus 5.5 at high, 01-12-2026 14:20 UTC |
| State | briefed (the lead read it 01-12-2026: every point marked lead to confirm is confirmed, except point 6's Export, below) |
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

## Review
