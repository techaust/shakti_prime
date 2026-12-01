# G3 Phase 3 exit pack (wave 4)

| | |
|---|---|
| Branch | `feat/g3-phase3-exit` on GitHub, from `main` `31e56c06` (the brief only; the build takes `main` in once D2, H4 and R2 have merged) |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the cost and rate isolation sweep (the exit gate's second item), the ledger check, a definer fix in R3's import undo |
| Usage | brief drafted in a `brief` lane (the lead's cloud VM, worktree `g3-phase3-exit`, Postgres 54333), Opus 5.5 at high, 01-12-2026 14:45 UTC |
| State | briefed (the lead read it 01-12-2026: every point marked lead to confirm is confirmed) |
| Next step | the build lane opens once D2, H4 and R2 have merged; the staging rehearsal waits for the owner's yes |

## Brief
Build [phase3 §9.2](../../03-roadmap-appendix/phase3.md#92-g3-phase-3-exit-pack) as written, with [§11](../../03-roadmap-appendix/phase3.md#11-final-phase-verification)'s closing paragraph: ROADMAP §5's exit gate reads in two parts. Supplier-rate isolation verified in the security suite and the count tool proven on the rehearsal close with G3. The physical audit at both sites closes in the final phase. Also §4's last paragraph (cost and rate isolation), §13's G3 row (the sweep over every Phase 3 table and route; the ledger check alert on a synthetic difference) and BLUEPRINT §12 (the runbooks). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) for the migration. Points the design leaves to you, settled here:

**What it needs and waits for.** G3 reads every Phase 3 slice, so it is built last. Three slices are not on `main` yet:
- **D2** (`feat/d2-dispatch`): prepped after #339, fourth in the merge queue.
- **H4** (`feat/h4-inventory-home`): briefed. Its build lane waits for the cap, and its dispatch figures wait for D2.
- **R2** (`feat/r2-returns-surplus`): briefed. Its build waits for D2.

The build lane opens once all three have merged. The builder takes `main` in by a merge commit before any code, so the sweep, the alerts and the runbooks read their tables, definers, commands and screens as merged. Nothing in this brief is built against an unmerged branch. If the lead starts G3 with one of them still queued, the lead names it in the lane. G3 then covers what is on `main` and lists the rest as unfinished (lead to confirm).

1. **The isolation sweep** (§9.2's first bullet, the exit gate's second item). It proves `procurement.rate.read` and `finance.cost.read` hold on rows, columns, DTOs, routes, exports, events, audit values and notifications, over every Phase 3 table, view and definer, as every role and agent principal.
   - **One registry of what is restricted**, in `packages/db/src/testing` (name the file): each Phase 3 table, column, view and definer holding a cost, a supplier rate or H3's expected quantity, with the permission that opens it. On `main` and the queued branches on 01-12-2026 that is:
     - `procurement.rate.read`: `vendor_quotes`, `po_line_rates`, `goods_receipt_line_rates` and `tally_purchase_vouchers`;
     - `finance.cost.read`: `item_costs`, `stock_movement_costs`, `warranty_claim_costs`, `stock_valuation_checks` and D2's `dispatch_costs`;
     - `inventory.stock.adjust`: `stock_count_lines.expected_qty`.

     Read the list again from `main` at the build, R2's tables included.
   - **A structural guard, so the registry cannot fall behind** (lead to confirm):
     - every column of a Phase 3 table (the testing lists' Phase 3 blocks) whose name says cost, rate, value, amount, price or margin is in the registry, or in a reviewed list with its reason. One such reason: `dispatches.consignment_value` is a sale's value with GST from the order, read by the order's readers.
     - every `security definer` function whose body reads a registry table is in the registry with the permission it checks.

     A new column or definer fails the test until it is reviewed.
   - **Rows and columns:** the sweep runs as every staff role (`STAFF_ROLE_KEYS`), every agent principal (`AGENT_ROLE_KEYS`) and `system:workers`. Each reads on both pools (`app_user` and `app_reader`), acting in one company and in two.
     - A holder reads.
     - A non-holder reads no row of a restricted table. A restricted column or definer answers it with nothing, or with a permission error.
     - `system:workers` reads rates only through U2's `app.purchase_order_for_print()` (`procurement.po.print`). The registry names it as the one exception.
   - **DTOs, events, audit values and notifications, by sentinel** (lead to confirm):
     1. Seed figures no other fixture uses: a moving average, a receipt rate, a supplier quote's rate, a warranty claim's replacement cost and a transfer's value.
     2. Run each Phase 3 flow once: a receipt, a transfer, an adjustment, a reservation, a pick, a dispatch to delivery, a customer and a supplier return, a count posted, a warranty claim and the valuation.
     3. Then read, and find none of the figures in:
        - the answer of every Phase 3 query and server action, as each role without the grant;
        - every `outbox_events` payload the flows wrote;
        - every `audit_logs` row's before and after;
        - every `notifications` row.
   - **Routes and exports**, as each role:
     - the purchase order's PDF (`/procurement/orders/[id]/pdf`);
     - H4's `inventory.report.export`, and RP1a's `reports.report.export` for the stock valuation if it has merged;
     - the CSV downloads of the Phase 3 lists;
     - the worker routes (reorder, reservation scan, e-way watch), which answer counts only.
   - **Agents:** design §4 gives no agent principal a Phase 3 grant. One test reads the registry and fails on any `inventory.*` or `procurement.*` command, or any Phase 3 `catalogue.*` command, that is neither restricted nor people only (the two lists of `agent-refusals.test.ts`) (lead to confirm).
   - **Where:**
     - rows, columns, definers and the guard in `packages/db/tests/security/phase3-isolation.test.ts`;
     - DTOs, events, audit values and notifications in `packages/domain/tests/security/phase3-isolation.test.ts`;
     - routes and exports in `apps/web/tests/phase3-isolation.test.ts`.

     The slices' own tests stay.
   - **A hole found:** do not fix it in another slice's file. Report it in the early check with the table, the path and the role; the lead decides where it is fixed.

2. **The alerts in Sentry** (§9.2's fourth bullet). D2's e-way watch only logs its count for this slice.
   - **The names:** four alert names in `ALERT_NAMES` (`apps/web/src/observability/sentry-on.ts`), under a comment naming G3 (lead to confirm the names): `stock.eway_lapsed`, `stock.reservations_lapsing`, `stock.backorder_old` and `stock.ledger_mismatch`.
   - **The thresholds,** in one place: `PHASE3_ALERT_THRESHOLDS` in `apps/web/src/workers/phase3-alerts.ts`. Each is a named default for the owner to confirm, as G2's are. Each alert carries company codes and counts only, never an item's name, a customer, a quantity of stock or a value.
     - `stock.eway_lapsed`: a company's dispatches in transit whose latest e-way bill's validity has passed (D2's `eway_bills`), at 1 or more. It carries `company`, the count and the oldest lapse in hours. It reads the bills themselves, so it fires even when D2's watch schedule (the owner's) is not set.
     - `stock.reservations_lapsing`: a company's active holds ending within `WORKSHOP_DEFAULTS.stock.reservationReminderDays` (2), at 10 or more (lead to confirm the number, and "ending soon" rather than "lapsed in the last day").
     - `stock.backorder_old`: a company's backorders (H2's `reservation_needs` with `qty_backordered > 0`) queued 14 days ago or more (§9.2's 14), at 1 or more. It carries the count and the oldest in days. The queue time is the one H2's fill order reads.
     - `stock.ledger_mismatch`: any company, bin and item for which H1's `app.stock_balance_check()` answers a row. It carries the number of rows and the company codes.
   - **The counts:** read as `system:workers` through one new definer, `app.stock_alert_counts()`, under `platform.jobs.check:all` (the pattern of G2's `app.alert_counts()`). It answers counts, codes and ages only. The ledger check is H1's `app.stock_balance_check()`, as it is.
   - **Where they run:** in the hourly jobs check (`jobs-check.ts`, one block under a comment naming G3), after the Tally and Phase 2 alerts.
     - A fault never fails the check. It is told once a day as `job.problem` for `phase3-alerts`, as the Phase 2 alerts' fault is.
     - Each alert is raised at most once a day per company, through the key-value store as G2's are.
     - The ledger check runs once a day: the first jobs check after 02:00 IST (lead to confirm).
     - No new QStash schedule: a schedule is the owner's step on every environment.
   - **Time:** the route has 30 seconds, and the Phase 2 alerts may take 15 of them. Give the Phase 3 alerts a time limit of their own. The ledger check scans every movement; record its time at two million movements in `stock.md` (point 5). If it cannot fit beside the Phase 2 alerts, stop and report with the plan. The two ways out are a longer `maxDuration` on the route, or a nightly pg_cron job that keeps its answer for the check to read (lead to confirm).
   - **Tests on synthetic counts:**
     - each alert fires at its threshold and stays silent below it;
     - it is raised once a day per subject;
     - it carries only the allowed fields (a list, as `ALERT_FIELD_KEYS`);
     - the ledger alert fires on a synthetic difference: a balance changed as the table owner inside the test (§13);
     - the definer: only the workers principal may call it, and it answers counts only.
   - **The owner's steps,** in [DEPLOY §1](../../runbooks/deploy.md#1-before-the-first-deploy-once-per-environment) step 8: a fourth alert rule per environment, `Phase 3 alerts (<environment>)`, field by field as the Phase 2 rule is, then each alert with its threshold, the fields it carries and the INCIDENTS section it points to (lead to confirm: a fourth rule, or the four messages added to the third rule's filters). The lead adds the owner's line to STATUS.

3. **The audit rehearsal** (§9.2's second bullet; §11's H3 and G3 row). The rehearsal is a script, `apps/web/scripts/stock-audit-rehearsal.ts`, with the actions `run` and `remove`.
   - **Where it may run:** the demo data's target guard (`demoTarget` in `demo-data-target.ts`, reused, not copied): a database on this machine, or the staging project named by its ref, never production. It acts as the first Executive, through the domain commands only, as `demo-data.ts` does. The Executive holds both `inventory.count.record` and `inventory.stock.adjust`, so the Executive does every step, and the form records who would sign for each role (lead to confirm).
   - **The seeded copy:** two hubs standing for the two sites, named with a "(rehearsal)" mark and a code prefix of their own. Each has storage and quarantine bins (each hub gets its receiving and dispatch bins when made). They hold about 40 items, some serial-tracked, for two companies side by side, as the sites will. The stock goes in through H1's opening stock import or adjustments; the script's costs are the rehearsal's own and are marked so.
   - **The scripted count:**
     1. Start one whole-hub count per company and hub: four counts.
     2. Record the scripted results: a gain, a loss, a serial missing with its reason, a serial found, one line counted again, and a transfer into a counted bin while the count is live.
     3. Submit and post.
   - **The reconciliation it prints,** per hub and company:
     - the lines counted;
     - the ledger quantity when each line was counted, the quantity counted, and the differences (the number of lines, and each item's difference);
     - whether the ledger after posting equals what was counted;
     - whether `app.stock_balance_check()` answers nothing.

     The script fails loudly when either check fails. Quantities only; values stay on H3's review for a holder of `finance.cost.read` (lead to confirm). The output is Markdown, for the record.
   - **The form the final-phase audit fills in:** a new `stock-audit.md` in `docs/13-client-packs/`, per hub and company:
     - the count's date and the people who counted, by role;
     - the lines and the differences;
     - "the ledger after posting equals the count", yes or no;
     - sign-off by role: the Store Manager counted; the Inventory Manager reviewed and posted; Accounts checked the values; the General Manager or the Executive approved (lead to confirm the roles).

     H3's count sheet is attached for the line detail. No new screen (lead to confirm).
   - **Runs:** run it on the slot's database and record its output in `stock.md` under "Audit rehearsal (G3)". The staging run is a hosted step: the lead runs it once the owner says yes (the same go-ahead as the demo data on staging, STATUS) and records it beside the local run. The builder never runs it on staging.
   - **`remove`:** writes off what the rehearsal left, with a reason, and archives its hubs. The movements and audit rows stay, since the ledger is append-only, and carry the mark (lead to confirm).
   - **Tests:** the target guard refuses production and any other host. A domain test runs the rehearsal's core on the test database and checks the reconciliation's sums, so the script cannot rot unnoticed.

4. **Runbooks** (§9.2's third bullet; BLUEPRINT §12), as sections of [INCIDENTS](../../runbooks/incidents.md) numbered after the last on `main` at the build (18 on 01-12-2026; SR1 part two also edits the file):
   - a stock difference found outside a count: a count of the bins or items concerned (H3), not an adjustment by guess; a wrong movement reversed within `WORKSHOP_DEFAULTS.stock.reversalDays` (`inventory.stock.reverse`);
   - an e-way bill lapsed in transit (`stock.eway_lapsed` and D2's notices): extend it on the portal or in Tally, then record the extension on the dispatch as a new e-way bill;
   - a wrong receipt posted: `procurement.grn.reverse` while nothing has moved on since, else R2's supplier return or a count;
   - the label printer down: print Q1's labels to PDF and hand-write the serial and bin on a plain label, then reprint once it is back (a reprint is audited);
   - the e-way bill portal down (BLUEPRINT §12: manual generation, number entered on return): D2's gate holds departure until a number is recorded. Say what staff do meanwhile, and what the dispatch then records as its departure time;
   - the nightly ledger check found a difference (`stock.ledger_mismatch`): a defect for the developer; nobody adjusts stock to hide it (lead to confirm: a section of its own);
   - holds lapsing in bulk and old backorders (`stock.reservations_lapsing`, `stock.backorder_old`) (lead to confirm: a section of its own, or folded into the first).

   Write each as INCIDENTS §13 to §18 are: how it shows, who acts, numbered steps naming real screens and commands, what staff and customers see meanwhile, how to recover and how to check. Where the code does not do what BLUEPRINT promises, say plainly what staff do instead, and list it in the report as a gap. Update the contents line. Load the `writing-guidelines` skill for these documents.

5. **Measures** in a new record, `stock.md` in `docs/04-architecture-appendix/` (§9.2's fifth bullet), each with the date, the machine, the commit, the figures and the target, met or missed:
   - `app.stock_move()` under 50 concurrent writers on one item in one bin: each call's p50, p95 and longest; the moves a second; no deadlock; the balance equal to the movements afterwards.
   - The stock list and the stock card at §5's volumes, again on `main`: H2's reservations, H3's blind-count policies and R2's surplus rule have changed the reads since H1's figures. Measure as the Inventory Manager, and as the Store Manager during a live count.
   - A receipt of 500 serials (`procurement.grn.post`), end to end.
   - Availability for a 40-line order with kits (H2's `app.line_availability()`).
   - The ledger check at two million movements (point 2).

   Compare each with NFR-01's 300 ms where it applies. Extend H1's spike (`packages/domain/tests/spike/stock-explain.ts`) or add one beside it. Add no `package.json` script: that is a checks change. Everything is measured locally; list each hosted measure with what it waits on. Add `stock.md` to `docs/04-architecture-appendix/readme.md`.

6. **The exit gate's record** (§9.2's sixth bullet), in [exit-gate-actions](../../13-client-packs/exit-gate-actions.md), after §7:
   - **§8, Phase 3 exit gate,** in the form of §6, one row per item:
     - supplier-rate isolation verified in the security suite: Engineering, the sweep's files as evidence;
     - the count tool proven on the rehearsal: Engineering, the local run, and the staging run waiting for the owner's yes;
     - the physical audit at both sites reconciling with the ledger: Final phase.
   - **§9, Phase 3 final-phase checklist:** design §11's rows in the columns of §7 (Slice, Live step, Needs, Who acts, Result recorded in). The physical audit's row points to `stock-audit.md`.
   - The contents line.
   - **`currentPhase`:** the owner closes a phase, as on 20-11-2026 for Phase 2 (DECISIONS). Then the lead moves `currentPhase` to 4 in `.claude/tooling.json` and records the decision. G3 does not edit `.claude/` (lead to confirm). Phase 4 brings the `expo` plugin into the PC's tooling check.

7. **Follow-ups folded in** (STATUS, Open follow-ups):
   - **`3 / now`, R3's `app.installed_base_remove()`.** It skips a serial that any row names: H3's `stock_count_lines` (whose foreign key has no delete action), and D2's and R2's serial rows if they lack movements. Redefine it from its latest body on `main` (R3's), changing only the skip. Test: an installed-base serial named by a count line is kept, and the undo removes the rest without a foreign key error.
   - **`3 / any slice`, microseconds in Phase 3 keyset cursors.** H1's stock card (`getStockCard`, `new Date(...)`), H3's counts list, and U2's purchase orders and receipts lists each drop microseconds from their timestamp cursor. Check D2's and R2's lists too. Fix each by R3's pattern: the time as Postgres text to the microsecond (`warranty.ts`'s `createdAtCursor`). One change per file, the cursor only. One test per list: two rows of one transaction across a page edge, neither lost nor repeated.
   - **`3 / any slice`, the hub pairing limit.** Already closed by #326 (`insertBatches()` and the 140-site test in `inventory.test.ts`), so nothing to build. The report tells the lead to drop the follow-up (lead to confirm).
   - **`3 / any slice`, `catalogueFixture()`.** Its price lists (version 1) collide with the demo data's shared lists when the web suite runs first on a fresh database. Make the fixture take versions no seed or demo list uses; a test-only change (lead to confirm).
   - **Not folded in, for the lead:**
     - the lint's heap: a watch, with nothing to build;
     - `lead-anonymise-complete.test.ts`'s flake: not Phase 3 code, its cause unread;
     - `procurement.spec.ts:33`'s axe flake: a journey of U1's screen; fold it in only on the lead's word;
     - the outbox backlog on an aged database: tooling;
     - whether the audit redactor masks real barcodes: tagged `3 / H2`;
     - the tax on a purchase from an unregistered vendor: with the CA.

8. **Documents:**
   - design §9.2's "Built (G3)" record;
   - SECURITY: a paragraph beside H3's on the sweep and its registry;
   - TESTING: the sweep's three files;
   - DATABASE §4.1: `app.stock_alert_counts()` and the redefined `app.installed_base_remove()`;
   - `pnpm db:docs` if the schema documents change.

   No change-log wording. The run files' readme and STATUS are the lead's.

9. **What G3 adds:** no table, no permission, no command, no screen and no `en.json` key; one migration of definers (lead to confirm). If a point needs any of those, stop and report before adding it.

**Early check (Tier A):** once `main` is taken in and the sweep, the alerts' definer and checks, and the follow-up fixes are committed with their tests, write a short report and push `report: g3-phase3-exit early check`, then stop. The tests to commit first:
- the registry and its structural guard;
- rows, columns and definers as every role, agent principal and `system:workers` on both pools;
- the sentinel scan of DTOs, events, audit values and notifications;
- the agent coverage of every Phase 3 command;
- `app.stock_alert_counts()`: only the workers principal may call it, and it answers counts only;
- each alert on synthetic counts, the ledger alert on a synthetic difference included;
- `app.installed_base_remove()` keeping a serial a count line names;
- one test per corrected cursor;
- any hole the sweep found, listed with its table, path and role.

Files owned:
- G3's migration (`app.stock_alert_counts()`; `app.installed_base_remove()` redefined);
- the restricted-reads registry in `packages/db/src/testing`, and the three `phase3-isolation.test.ts` files;
- `packages/domain/src/queries/platform/stock-alert-counts.ts` (name yours);
- `apps/web/src/workers/phase3-alerts.ts` and its test;
- `apps/web/scripts/stock-audit-rehearsal.ts`, its module and its tests;
- the measuring spike;
- `stock.md` in `docs/04-architecture-appendix/` and `stock-audit.md` in `docs/13-client-packs/`;
- the new INCIDENTS sections, and §8 and §9 of exit-gate-actions.

One block or one change each, under a comment naming G3:
- `ALERT_NAMES`;
- `jobs-check.ts`;
- DEPLOY §1 step 8;
- the cursor of each list in point 7;
- `catalogue-fixture.ts`;
- INCIDENTS' contents line;
- the appendix readme;
- the Built record, SECURITY, TESTING and DATABASE lines.

Do not touch:
- `app.stock_move()` and X4's reason registry;
- H3's count policies and definers;
- H2's reservation definers and scan;
- D2's e-way watch, gate and tables;
- U2's receipt definers;
- R2's returns and surplus;
- H4's home and reports;
- `.claude/tooling.json`;
- INCIDENTS §1 to §18 and SR1 part two's sections;
- every other line of a merged slice's file beyond the single changes listed above.

Review checklist:
- every Phase 3 cost, rate and expected quantity is in the registry, and the guard fails on a new one not reviewed;
- no cost or rate reaches a non-holder on any row, column, definer, DTO, route, export, event, audit value or notification, on either pool, for any role or agent principal;
- no Phase 3 command is open to an agent;
- each alert fires on its synthetic count, stays silent below it and is raised once a day per subject;
- no alert carries a name, an item, a quantity or a value;
- no new schedule, and the jobs check stays inside its time;
- the rehearsal's posted counts leave the ledger equal to what was counted, and its script cannot reach production;
- every runbook step names something that exists on `main`;
- each measure states its machine, commit and target, met or missed;
- `app.installed_base_remove()` carries its latest body with only the skip changed;
- each cursor keeps microseconds.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 3 design](../../03-roadmap-appendix/phase3.md) (§1, §4, §5, §10, §11, §13 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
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
  - `pnpm build` and `pnpm --filter web js-budget`;
  - `python3 tools/integration/check-doc-links.py` when you touched documents.

  G3 adds no screen and no journey. The seat's integration prep runs every journey and makes the Linux baselines (owner, 28-11-2026 and 01-12-2026).
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: g3-phase3-exit <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: g3-phase3-exit blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0304 on 01-12-2026; D2's twelve, H4's and R2's merge first). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; the rehearsal on staging; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the merge queue of 01-12-2026, [STATUS](../../10-status.md#in-progress)):**
- `f4-attendance-expenses`: attendance and expenses (Phase 4);
- `j6-qc-costs`: QC and labour cost lines (Phase 4);
- `tc3-reconciliation`: payment reconciliation (Phase 5);
- `d2-dispatch`: dispatch, challans and the e-way bill gate. G3 waits for it to merge;
- `tc4-connector-updates`: the Tally connector's updates (Phase 5);
- `j9-visit-booking`: visit booking (Phase 4);
- `hp1-help`: help and guides (Phase 7);
- `au1-autonomy`: agent autonomy (Phase 6);
- `dp1-privacy-rights`: privacy rights (Phase 7);
- `j4-subsidy`: subsidy (Phase 4);
- `j7-whatsapp-documents`: WhatsApp documents (Phase 4);
- `sr1-hardening`: the security review's hardening, part two (Phase 7). It also edits INCIDENTS and DEPLOY, so number your sections after whatever it adds;
- `chore/chromium-158`: `@sparticuz/chromium` 158, held for the owner;
- `h4-inventory-home`: the Inventory home and stock reports (Phase 3, wave 3). G3 waits for it to merge;
- `r2-returns-surplus`: returns and the surplus pool (Phase 3, wave 4). G3 waits for it to merge.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, the state machine registry, the import kinds' registry, the print document registry, the testing lists, `nav.ts`, `turbo.json`, `.env.example`, `js-budget.json`, the audit field labels and `ALERT_NAMES`.

## Report

## Review
