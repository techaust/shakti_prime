# G3 Phase 3 exit pack (wave 4)

| | |
|---|---|
| Branch | `feat/g3-phase3-exit` on GitHub, from `main` `31e56c06` (the brief only; the build takes `main` in once D2, H4 and R2 have merged) |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the cost and rate isolation sweep (the exit gate's second item), the ledger check, a definer fix in R3's import undo |
| Usage | brief drafted in a `brief` lane (the lead's cloud VM, worktree `g3-phase3-exit`, Postgres 54333), Opus 5.5 at high, 01-12-2026 14:45 UTC; built on seat 1 (worktree `g3-phase3-exit`, Postgres 54331, app 3031), Opus 5.5 (`claude-opus-5-5`) at high, from 05-12-2026 07:00 UTC; done 05-12-2026 at 09:56 UTC, Opus 5.5 at high throughout |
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

### 05-12-2026, seat 1: early check (cloud VM, worktree `g3-phase3-exit`, Postgres 54331, app 3031)
`origin/main` at `648b965f9` (D2, H4 #387 and R2 #388 merged) taken in by the merge commit `831e3145` before any code. Skills loaded: `add-table` and `add-command` read as checklists (no table and no command is added). Model and effort: Opus 5.5 (`claude-opus-5-5`) at high.

**Built so far (the early check's list):**
- **The registry** `packages/db/src/testing/restricted-reads.ts`, exported from the testing index under a G3 comment:
  - `PHASE3_TABLES`: the 35 Phase 3 tables by slice;
  - `RESTRICTED_TABLES`, `RESTRICTED_COLUMNS` (`stock_count_lines.expected_qty`), `REVIEWED_COLUMNS` (`dispatches.consignment_value`, `dispatch_lines.value`, `po_lines.tax_rate_id`, `po_lines.tax_rate_pct`, each with its reason);
  - `RESTRICTED_DEFINERS` (24, each with what it reads, what it checks and how it answers: nothing, gated or closed), `WORKERS_RATE_EXCEPTION` (`app.purchase_order_for_print()`), `RESTRICTED_VIEWS` (`unlinked_vouchers`) and `RESTRICTED_FIELD_KEYS`.
- **The db sweep** `packages/db/tests/security/phase3-isolation.test.ts` (142 tests):
  - the guard: the tables equal the Phase 3 schema modules' tables; restricted tables force row security; every column whose name says cost, rate, value, amount, price or margin is restricted or reviewed; the definers reading a registry word equal `RESTRICTED_DEFINERS`, each `reads` matches its body, the closed ones are executable by no request role; views are `security_invoker`; every read policy of a restricted table checks its permission; `expected_qty` is selectable by neither `app_user` nor `app_reader`;
  - rows: every principal of `sweepPrincipals(1)` (each seeded role as a person on nothing, each agent, `system:workers`, three voice sessions), acting in company 1 and in companies 1 and 2, on both pools: no other company's rows, a non-holder reads none, a holder reads some (the view's restricted rows counted too);
  - columns: `expected_qty` refused to every principal;
  - definers: each callable one called with the fixture's real company-1 records, with no context and as every principal, in an undone transaction; a forbidden key outside the definer's `openPaths` is a leak; positive controls for H3's review and U2's print definer.
- **The domain sweep** `packages/domain/tests/security/phase3-isolation.test.ts` (10 tests):
  - sentinels: a quote's rate (3,907.53), a receipt rate (4,817.29), a gain's cost (6,203.11, which moves the average to 5,163.745), a replacement's cost (7,314.67) and a supplier's credit (5,129.83); the transfer's value follows from the average. The flows, once each in company 2: a quote, a receipt, an adjustment, a bin transfer, an order reserved, picked and delivered, a customer return received and put away, a supplier return sent, a transfer to the other hub delivered, a count recorded blind by a Store Manager and posted, and a warranty claim through replacement, RMA and credit. Every rate and cost is then read back from the restricted tables, in its stored, two-decimal, truncated and Indian-grouped forms;
  - every Phase 3 query (55; a guard fails on a read a Phase 3 query module exports that is neither called nor listed with why) as every principal of the sweep: no answer holds a rate without `procurement.rate.read` or a cost without `finance.cost.read` (agents and the workers principal hold neither; the workers' purchase order print is the one rate exception); positive controls show the figures do reach their holders;
  - every command answer of the flows, against its caller's grants;
  - every outbox event, every audit row's input, before and after, and every notice written in company 2 since the flows began: none holds a figure (the flows' own events no restricted key either);
  - agents: every `inventory.*`, `procurement.*` and `catalogue.*` command is for people only, needs a restricted grant, or needs only platform permissions; no agent holds a Phase 3 grant beyond `inventory.stock.read`.
- **The alerts:**
  - the migration `packages/db/migrations/0410_g3_phase3_exit.sql` (number for the lead to move): `app.stock_alert_counts(lapsing days, backorder days)` under `platform.jobs.check:all`, codes, counts and ages only; `app.installed_base_remove()` with R3's latest body and only its skip widened;
  - `packages/domain/src/queries/platform/stock-alert-counts.ts`: `readStockAlertCounts` and `checkStockLedger` (H1's `app.stock_balance_check()` counted per company, with a statement limit of its own);
  - `apps/web/src/workers/phase3-alerts.ts`: `PHASE3_ALERT_THRESHOLDS`, the four alerts, the ledger check once a day from the first jobs check at 02:00 IST, raised once a day per company through G2's `raiseOnce`;
  - `ALERT_NAMES` (`sentry-on.ts`) and one block of `jobs-check.ts`, each under a G3 comment.
- **Tests of the alerts:** `packages/db/tests/security/stock-alert-counts.test.ts` (5: only the request roles may call it; refused to every person, agent, voice session and call with no context, the workers principal alone reads, keys only, negative days refused; the counts on synthetic rows as deltas; and H1's ledger check on a synthetic difference, with only the workers principal running it), `apps/web/src/workers/phase3-alerts.test.ts` (16, on synthetic counts: each alert at and below its threshold, once a day, companies kept apart, a failed read, the allowed fields, unchanged by the scrubber) and `apps/web/tests/phase3-alerts.test.ts` (4, on Postgres: the real reads as the workers principal; a synthetic difference told once by its company's code; a failed read told once a day as `phase3-alerts` after the jobs' and Phase 2's alerts; a hanging read stopped at its time limit); one line in `grants.test.ts`, one entry in `reader-parity.test.ts`, and in `apps/web/tests/jobs-check.test.ts` G2's fault test reads no Phase 3 counts (one block under a G3 comment), since its fault must stay the last alert and the suites' database holds lapsed e-way bills and ledger differences made by other fixtures.
- **Follow-ups (point 7):**
  - `app.installed_base_remove()` keeps a serial a count line, a pick, a dispatch serial, a return serial or a leftover lot names: `packages/db/tests/security/installed-base-remove.test.ts` (2; one checks that every foreign key to `serials` is named in the body);
  - microsecond cursors: H3's `listStockCounts`, D2's `listDispatches` and R2's `listReturns` and `listSurplus`, each a change under a G3 comment, with `packages/domain/tests/queries/phase3-cursors.test.ts` (4, each failing without its fix);
  - `catalogue-fixture.ts`: the price list versions take numbers of their own (9001).

**Holes found:** none. No cost, rate or expected quantity reached a non-holder on a row, column, view, definer, query answer, command answer, event, audit value or notice, on either pool, as any role, agent, voice session or the workers principal.

**Found on the way, for the lead:**
- G4's `sweepPrincipals` (`packages/db/src/testing/sweep.ts`, shared) builds each voice session with its person's grants, both cost permissions included, where `voiceSessionPrincipal` drops them (SECURITY §3.4). G3 maps its voice sessions to the real shape in both its sweeps, without changing the shared file; G4's own sweep may count a voice Executive as a cost holder. The lead decides whether the helper changes in G4.
- After the suites, the database holds ledger differences that other fixtures make by writing balances directly (items `AP-`, `SC-`, `BL-`, `JC-` and `SI-` of companies 1 and 2, 15 rows on this slot), and a lapsed e-way bill of D2's tests: the Phase 3 alerts fire there, as they should. No product path is behind them.
- The jobs check's blocks should stay in the order Phase 2, Phase 3 (G3), Phase 4 (G4) when the lead merges them: G4's fault test expects its own fault to be the last alert, and G3's alerts read the database before it.
- My own fault, fixed before this report: the ledger check ran on the reader pool, and H1 grants `app.stock_balance_check()` to `app_user` alone. `checkStockLedger` now runs on `app_user` (`pool: 'app_user'`), and the Postgres test above fails without it.

**Names that differ from the brief:**
- The cursor helper on `main` is `microsecondText()` in `packages/domain/src/queries/cursor-time.ts` (commit `b72bb32f`). H1's stock card, U2's order and receipt lists and H4's reports already used it, so G3 changed only the four lists above.
- The roles: the sweeps read as G4's `sweepPrincipals` (every role of `ROLE_SEED`, every agent of `AGENT_MATRIX`, `system:workers` and three voice sessions) rather than `STAFF_ROLE_KEYS` and `AGENT_ROLE_KEYS`; the set is the same or wider.
- R2's definers check their grant through `app.stock_return_grant()` (a customer's return `inventory.stock.adjust`, a supplier's `procurement.grn.write`); the registry records that.
- The hub pairing limit follow-up was closed by #326: the lead can drop it.

**Files G3 and G4 both touch:** `apps/web/src/workers/jobs-check.ts` (one block and the problems sum each, which will conflict), `apps/web/src/observability/sentry-on.ts` (G3's names sit after `'voice.spend_high'`, apart from G4's), `packages/db/src/testing/sweep.ts` (identical to G4's) and `packages/db/src/testing/index.ts` (G4's export block identical; G3's own line apart), `packages/db/tests/security/grants.test.ts`, `packages/domain/tests/queries/reader-parity.test.ts` and `packages/domain/src/index.ts` (one block each, apart from G4's). After "continue": `docs/runbooks/incidents.md`, `docs/13-client-packs/exit-gate-actions.md`, `docs/runbooks/deploy.md` (§1 step 8), `docs/04-architecture-appendix/readme.md`, and the SECURITY, TESTING and DATABASE lines. G3 leaves `agent-refusals.test.ts` alone, since G4 rewrites it.

**Decisions the brief did not settle:**
- The domain sweep reads the queries on `app_user` only: `reader-parity.test.ts` proves each answers the same on the reader pool.
- A sentinel is a figure of 100 or more with paise, so whole and small numbers that other rows share are not mistaken for one; costs that equal a rate count as rates, since an Inventory Manager holds the rate grant and not the cost one.
- The platform's own commands (`inventory.reservation.fill`, `inventory.reservation.scan`, `inventory.eway.watch`, `inventory.challan.pdf.attach`, `procurement.reorder.draft`) count as covered: they need only platform permissions no agent holds.
- The ledger check runs inside the jobs check's 5-second share for the Phase 3 alerts, with a 4.5-second statement limit; if the measure at 2 million movements (point 5) misses it, the check needs a schedule of its own, which is the lead's call.
- The ledger check's day is kept in the key-value store only after it finished, so a failed check runs again at the next hour.

**Checks run (seat 1, on `0b5a169f` and later):**
- `pnpm --filter @shakti/db exec vitest run --config vitest.security.config.ts tests/security/phase3-isolation.test.ts`: 142 passed;
- the same for `stock-alert-counts`, `installed-base-remove` and `grants`: 419 passed (3 files);
- `pnpm --filter @shakti/domain exec vitest run --config vitest.security.config.ts tests/security/phase3-isolation.test.ts`: 10 passed; `tests/queries/reader-parity.test.ts`: 8 passed; `tests/queries/phase3-cursors.test.ts` and `tests/security/agent-refusals.test.ts`: passed;
- `pnpm --filter web exec vitest run src/workers/phase3-alerts.test.ts`: 16 passed; `apps/web/tests/phase3-alerts.test.ts` and `jobs-check.test.ts` on the security config: 14 passed (the first two of `phase3-alerts` failed with the ledger check on the reader pool);
- `pnpm --filter @shakti/domain typecheck`, `pnpm --filter @shakti/db typecheck` and `pnpm --filter web typecheck`: no error;
- `pnpm exec eslint --max-warnings 0` over each folder touched: no problem; Prettier on each file touched: clean;
- `pnpm test:security` (through the lock, `--concurrency=1`, on `037763167`): db 104 files, 3,274 passed; domain 170 files, 2,536 passed; web 1 failed, 651 passed, 2 skipped. The failure was G2's fault test in `jobs-check.test.ts`, whose fault was no longer the last alert once the Phase 3 alerts ran after it; fixed in `574fcf59` as above;
- `pnpm --filter web test:security` again on `574fcf59`: 653 passed, 2 skipped, 1 failed: `orchestrator-scan.test.ts`'s hand-on case, which fails alone too on a database it has run on before (it expects its own project to be company 4's oldest, and the first run's project now is). G3 touches no project or orchestrator code; it passed in the first run. A fresh database would clear it; the lead's prep runs on one.

**Not yet done (after "continue"):** the routes and exports test (`apps/web/tests/phase3-isolation.test.ts`), the rehearsal script and `stock-audit.md`, the INCIDENTS sections, the measures in `stock.md` with the spike, exit-gate-actions §8 and §9, DEPLOY §1 step 8, the documents and the final checks (whole-repository lint, build, js-budget, `format:check`, the link check).

### 05-12-2026, seat 1: done (cloud VM, worktree `g3-phase3-exit`, Postgres 54331, app 3031)
From the early check (`79131d016`) to `394c9a2e0` and this report; no further merge of `main`. The slot's database was recreated empty by the lead and migrated and seeded by the suites first. Skills loaded: `writing-guidelines` for the INCIDENTS sections (its rules sit behind a GitHub address a builder may not reach, so the sections follow the repository's own copy rules, `docs/08-design-system.md` §11, and the form of INCIDENTS §13 to §18); `add-table` and `add-command` earlier, as checklists. Model and effort: Opus 5.5 (`claude-opus-5-5`) at high.

**Built after the early check:**
- **The routes and downloads sweep** `apps/web/tests/phase3-isolation.test.ts` (6 tests): two receipts at rates of their own, the order's stored PDF holding its rate, and the sweep's principals (G4's `sweepPrincipals`, voice sessions mapped without the cost grants as in the other two files). The PDF route: 401 signed out; the rate only to holders of `procurement.rate.read`, 404 to everyone else and to another company's Executive. Every inventory report download (each purchase order view too) and the stock valuation download through `executeCommand` as every principal: no rate or cost text reaches a non-holder, with positive controls. The reorder, reservation scan and e-way watch worker routes: 401 unsigned, 200 signed, their strict count answers, no figure.
- **The audit rehearsal** (point 3): `apps/web/scripts/stock-audit-rehearsal-loader.ts` (the core: `runRehearsal`, `reconcile`, `rehearsalMarkdown`, `removeRehearsal`) and `apps/web/scripts/stock-audit-rehearsal.ts` (`run` and `remove`; `demoTarget` before anything connects, then the first ready Executive; the companies are the Executive's first two unless `--companies` names them). `checkStockLedger` takes `binIds`, so the rehearsal checks its own bins only. Its run on the slot is in `stock.md` and `docs/04-architecture-appendix/results/g3-2026-12-05/audit-rehearsal-local.txt`; `remove` wrote off 56 balances with its reason and archived both hubs and the 40 items, and a second `remove` says none is in place.
- **The measures** (point 5): `packages/domain/tests/spike/stock-measures.ts` beside H1's spike (run after it; no `package.json` script), and `docs/04-architecture-appendix/stock.md` with the raw output under `results/g3-2026-12-05/`; the appendix readme has its row.
- **Documents:** `docs/13-client-packs/stock-audit.md` (the form: per site and company, the date, lines and differences, "the ledger equals the count", sign-off by role, the count sheet attached); INCIDENTS §19 to §25 and the contents line, with a header line naming the four alerts; exit-gate-actions §8 and §9, the contents line and the intro's section list; DEPLOY §1 step 8's fourth rule `Phase 3 alerts (<environment>)` with each alert's threshold, fields and INCIDENTS section; design §9.2's *Built (G3)*; SECURITY §4 *The Phase 3 sweep (G3)*; TESTING §3's rows for the three sweep files and their companions; DATABASE §4.1's `app.stock_alert_counts()` row and the widened `app.installed_base_remove()` row (each cites "G3" for its migration, not a number); `pnpm db:docs` (only the generated headers change, naming `0410`).
- **A fix of my own:** `apps/web/src/workers/phase3-alerts.ts` named its two reads through a helper, so `query-names.test.ts` (the web unit tests) failed on it; each `executeQuery` now carries its literal name (`stockAlertCounts`, `stockLedgerCheck`, the second on `app_user`).

**Tests added after the early check:** `apps/web/tests/phase3-isolation.test.ts` 6; `apps/web/tests/stock-audit-rehearsal.test.ts` 5 (the core on Postgres as an Executive of every company: four counts posted, each with the differences +2, −1 and −1 and none else, the lines netting to nothing, each line's difference equal to counted less the ledger when counted, the ledger after posting equal to the count, the ledger check answering nothing for its bins; quantities only in the Markdown; a second run refused; `remove` leaves the hubs empty and archived, the items archived and the movements kept, and a second `remove` is refused); `apps/web/scripts/stock-audit-rehearsal.test.ts` 3 (production refused before any connection, for both actions, by the project and by `BOS_ENVIRONMENT`; another host refused; the usage line).

**Checks (on `394c9a2e0` unless named):**
- `pnpm test:security` (through the lock, `--concurrency=1`, on `0d8af6fda`, the code as it stands but for the alerts' naming fix): db 1 failed, 3,273 passed: `fail-closed.test.ts`'s `pin_codes` case, which expects the PIN code master to hold rows and found it empty on the freshly recreated database (other files add them); it passed alone right after (386 passed), and the db suite again in full: 104 files, 3,274 passed. Domain 170 files, 2,536 passed; web 64 files, 665 passed, 2 skipped.
- After the naming fix: `tests/phase3-alerts.test.ts` and `tests/jobs-check.test.ts` on the security config, 14 passed (on the database holding the two million movements); `src/query-names.test.ts` and `src/workers/phase3-alerts.test.ts`, 18 passed.
- `pnpm typecheck` (on `5494e1933`): 12 successful; `pnpm --filter web typecheck` again after the fix: no error.
- Unit tests, `turbo run test --concurrency=1` (on `5494e1933`): every package passed but web's `query-names.test.ts` (fixed above); `pnpm --filter web test` after the fix: 218 files, 1,590 passed, 1 skipped.
- `pnpm exec eslint --max-warnings 0` over `apps/web/src/workers`, `apps/web/scripts`, the two new web test files, `packages/domain/tests/spike` and `packages/domain/src/queries/platform`: no problem.
- `pnpm build`: 2 successful; `pnpm --filter web js-budget`: every page within its budget (129 pages); `pnpm format:check`: all files use Prettier code style.
- `python3 tools/integration/check-doc-links.py`: bad 67, none of them in a file G3 touched (the baseline counted 71 while `stock.md` did not exist yet).
- `pnpm lint` (the whole repository, last, through the lock): no problem (exit 0).

**Measures** (`stock.md`, the slot's database after the suites and H1's spike: 2,009,146 movements, 1,021,844 balances, 266 hubs, 33,522 bins; 4 processors, 15 GB, Postgres 17.6):
- `app.stock_move()`, 50 concurrent writers on one item (1,000 transfers): p50 107 ms, p95 600 ms, longest 1,266 ms, 249 moves a second, no deadlock, the balances equal their movements. p95 misses NFR-01's 300 ms: the calls queue on the same two balance rows.
- **Missed, for the lead:** the first page of a company's whole stock list, 2.9 s as the Inventory Manager and 7.5 s as the Store Manager (H1's spike on the same database: 6.7 s and 9.0 s for the next page under `EXPLAIN (ANALYZE)`), where H1 recorded 0.9 ms. The planner now walks all 266 hubs over the company's 250,000 balances (a nested loop with 53 million rows removed by its join filter) instead of H1's key-order index scan. The suites' hubs and bins (H1 measured with 214 bins) and the policies' filters added since H1 are the likely causes; G3 touches no H1 query, so this waits on the lead: a run on a fresh database holding H1's data alone would show whether it holds at the client's two sites. The lists filtered by hub or bin (6 to 34 ms; a counter's counted hub during a live count 174 ms) and the stock card (8 to 12 ms) meet it.
- A receipt of 500 serials: 680 ms end to end. Availability of a 40-line order with eight kit lines: 8.7 ms as a draft, 6.3 ms reserved (confirming it, 1,116 ms). A count of ten bins started (12,548 lines): 492 ms.
- The ledger check at two million movements: p50 2,935 ms, longest 3,097 ms, inside the 4.5-second limit with about 1.4 s to spare; its plan (`EXPLAIN (ANALYZE)` 3,619 ms, a hash full join, its sort and hash spilling to disk) is in the results file. The code stays as it is.
- Hosted measures listed in `stock.md`: the same on staging, the ledger check at production's volume, and the staging rehearsal (the lead's, on the owner's yes).

**Gaps where the code differs from BLUEPRINT §12 or the design (in the runbooks as what staff do):**
- The e-way bill portal down (§23): BLUEPRINT §12 says manual generation, the number entered on return; D2's gate holds every dispatch above the limit until a bill is recorded, so the dispatch waits and **Left the hub** records the time **Send off** was pressed.
- The label printer (§22): the design gives a receipt's serial labels to U2, but no receipts screen prints them; each serial's label is printed from its own page.
- Holds lapsing in bulk (§25): `stock.reservations_lapsing` counts them, but no screen lists every hold ending soon across orders; the notices and each item's stock card are the way in.

**Found on the way, for the lead:**
- `fail-closed.test.ts`'s `pin_codes` case depends on another file having added PIN codes first, so it can fail on a freshly made database depending on the file order (as here); not G3's.
- The rehearsal's opening stock comes in by adjustment gains at the new items' moving average, which is nothing, so the counts' values are nil and Accounts' check of values has nothing to check in the rehearsal; quantities are what it proves.
- Synthetic voice sessions in the sweeps write no audit row on a denied call (the audit's row security refuses them); the runner logs it and the test is unaffected.
- The slot's database now holds H1's two million movements and the measures' rows (tags `STX-`, `G3M…`), and the rehearsal's archived rows (`RH-MFUGI-`); a local Executive `rehearsal.exec@example.invalid` was invited and given two-factor directly in the database so the script had a ready Executive (local data only).
- The hub pairing follow-up is closed by #326, as the lead said.

**Decisions the brief did not settle (after the early check):**
- The rehearsal's ledger check reads only its own bins (`checkStockLedger`'s `binIds`), since the suites' database holds differences other fixtures make.
- Its test acts as an Executive of every company: the catalogue commands (the 40 items) need every company in scope, as the first Executive has.
- The raw outputs (the rehearsal, the measures, H1's plans) went to `docs/04-architecture-appendix/results/g3-2026-12-05/`, as G2's did.
- Numbering: INCIDENTS §19 to §25, exit-gate-actions §8 and §9 and DEPLOY's "fourth" rule follow `main`; G4 uses the same numbers, so the lead renumbers mine after G4's at integration.

**Files G3 and G4 both touch** (in addition to the early check's list): `docs/runbooks/incidents.md` (the header line and contents, sections appended), `docs/13-client-packs/exit-gate-actions.md` (the intro, contents and sections appended), `docs/runbooks/deploy.md` (a block after the Phase 2 thresholds), `docs/04-architecture-appendix/readme.md` (one row), `docs/07-security.md`, `docs/09-testing.md` and `docs/05-database.md` (one paragraph or row each), and `docs/data/erd.md` and `data-dictionary.md` (generated headers, to regenerate after renumbering). The web sweep adds no shared file.

### 05-12-2026, seat 1: fixes (cloud VM, worktree `g3-phase3-exit`, Postgres 54331, app 3031)
The fix round on the review at `849f117f7`, lane 403; commits `e42463c1d`, `4f3d460d6`, `457993405` and this report. No merge of `main`. The slot's database was recreated empty by the lead, then migrated and seeded (`pnpm db:migrate`, `pnpm db:seed`) before the suites. Model and effort: Opus 5.5 (`claude-opus-5-5`) at high.

**Fixed:**
- **1** (`e42463c1d`): `runPhase3Alerts` raises the count alerts (`stock.eway_lapsed`, `stock.reservations_lapsing`, `stock.backorder_old`) first, then runs the ledger check on its own; a failed check is logged and thrown as before (the jobs check reports it as `job.problem` for `phase3-alerts`) without keeping the day, so the next hour tries it again. The unit test `raises the count alerts though the ledger check fails, and keeps the check due` replaces the old one: the ledger read rejects, the three count alerts still fire, the check stays due, and an hour later a good run raises only `stock.ledger_mismatch` and keeps the day. INCIDENTS §24 says the other three alerts are raised before the check runs.
- **2** (`4f3d460d6`), as the lead decided: `stock-audit.md` step 5 has an Executive open the review, check each difference's value and approve; step 6 the Inventory Manager posts; step 8 Accounts reads the posted count's values afterwards on **Inventory overview** › **Stock reports** › **Stock movements** (the company, the count's day, the reason **Stock count**), the report that shows values to holders of `finance.cost.read`. The For line and the sign-off rows follow the same roles (Counted: Store Manager; Reviewed and posted: Inventory Manager; Values checked and approved: Executive; Posted values read: Accounts). exit-gate-actions §9's last row says the same.
- **4** (`457993405`): the sweep's flows run the notify command as the workers principal for `procurement.po.sent`, `procurement.po.drafted` (from reorder), `inventory.reservation.expiring` (an order still holding its unit) and `inventory.dispatch.departed`, to real people of the company; "no notice" now requires a `po_mail_not_sent` among the Phase 3 notices it scans.
- **5** (`457993405`): the query sweep counts answers per read and fails on a read no principal answered or that answered only empty (nothing, empty lists, or a page whose lists are all empty; a row with an id is a record). Its first run named ten reads that answered only empty; the flows now make what each lists: a vendor contact and an order mailed to it (`purchaseOrderMailTo`), a tracked unit on a draft transfer (`resolveDispatchScan`), a project of the order owned by the sweep's Field Engineer (`readJobDispatches`), leftover stock from a second delivery (`listSurplus`, `listSurplusSuggestions`), a reorder rule, an order holding its unit (`listReservations`), a transfer on the road with its e-way bill lapsing in two hours (`listLapsingDispatches`), and a stock check of March 1994 recorded by Accounts (`listStockValuationChecks`, `readStockValuationHistory`; removed before and after the file). `sessions()` is built once, so the project's owner is the same principal in every test.
- **6** (`4f3d460d6`): SECURITY line 504 reads as the review worded it.
- **7** (`e42463c1d`): the thresholds' comment in `phase3-alerts.ts` points to DEPLOY §1 step 8.

**Left to the lead:** finding 3 (take G4's `sweep.ts` and export block at integration) and the migration's renumbering.

**Follow-up for the owner:** H3: open the review's values to Accounts. Today Accounts reads a count's values only after it is posted, on the Stock movements report.

**Checks** (on `457993405`, the code as reported; every command through `heavy.sh`):
- `pnpm exec turbo run test:security --concurrency=1 --force --filter=@shakti/domain --filter=web`: 3 tasks successful; domain 170 files, 2,536 passed; web 64 files, 665 passed, 2 skipped.
- `tests/security/phase3-isolation.test.ts` alone: 10 passed (the first run with the per-read count failed on the ten reads above, as intended).
- Unit tests, `turbo run test --concurrency=1 --force --filter=web --filter=@shakti/domain`: domain 160 files, 4,174 passed; web 218 files, 1,590 passed, 1 skipped (`phase3-alerts.test.ts` and `query-names.test.ts` among them).
- `pnpm --filter web typecheck` and `pnpm --filter @shakti/domain typecheck`: no error; `pnpm exec eslint apps/web/src/workers packages/domain/tests/security --max-warnings 0`: no problem; `pnpm format:check`: all matched files use Prettier code style.
- `python3 tools/integration/check-doc-links.py`: bad 69, none in a document this round changed; the two new ones are the Review section's `file:line` citations (`stock-audit.md:23-24`, `07-security.md:504`), read by the checker as paths.

**Decisions the lane note did not settle:**
- Accounts' place in the audit is the Stock movements report filtered by the reason Stock count, the one screen on `main` where Accounts reads the posted count's values.
- The sweep's empty test treats a row with an `id` as a record, so a sheet or a challan with empty sub-lists counts, and a page with only empty lists does not.
- The mail read uses a second order sent by email through the commands (the fixture's order was sent by hand, and a sent order cannot be changed); the valuation check uses March 1994 for company 2, outside every other file's months.

## Review

### 05-12-2026, slice reviewer (cloud VM, worktree `g3-phase3-exit`, Postgres 54331)
Tier A review of `feat/g3-phase3-exit` at `121ee2549` against `origin/main` at `88801baa3` (the branch took `main` in at `648b965f9`), Opus 5.5 (`claude-opus-5-5`) at high. G4's shared helpers were compared with `feat/g4-phase4-exit` at `a4c7e74ad` (G4 is not on `main`). No code changed; this section is the only edit.

**Checks run on a fresh database** (the slot recreated empty, then `pnpm db:migrate` and `pnpm db:seed`; every command through `heavy.sh`, one at a time):
- `pnpm --filter @shakti/db test:security`: 104 files, 3,274 passed;
- `pnpm --filter @shakti/domain test:security`: 170 files, 2,536 passed;
- `pnpm --filter web test:security`: 64 files, 665 passed, 2 skipped;
- no flake needed a rerun: neither J9's visits race nor fail-closed's `pin_codes` case failed;
- unit tests: `@shakti/db` 208 passed, `@shakti/domain` 4,174 passed, `web` 1,590 passed and 1 skipped;
- `pnpm typecheck` (12 tasks), ESLint over every folder and file G3 touched, Prettier on every changed source file, and the link check (67 bad links, none in a file G3 touched): all clean.

**Findings, by severity** (none critical or high):

| # | Severity | Where | What is wrong | How it fails | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | Medium | `apps/web/src/workers/phase3-alerts.ts:239-258` (`runPhase3Alerts`) | The ledger check runs between reading the counts and raising alerts, and its failure rejects the whole function, so `raiseOnce` never runs. The unit test `keeps the ledger check due when it failed` (`phase3-alerts.test.ts:224`) passes counts that should raise alerts, and checks only that the ledger check stays due. INCIDENTS §24 says a failed check comes as `job.problem` and is tried again. It does not say the other three alerts are lost too. | Once the full scan of `stock_movements` passes the 4.5 s statement limit (or the 5 s race), every hourly check from 02:00 IST fails. That can happen at production volume or on smaller hosted compute: `stock.md` measured 2.9 to 3.1 s at 2 M movements on a 4-processor VM, with the sort and hash spilling to disk. The failed day is not kept, so the next hour tries again. `stock.eway_lapsed`, `stock.reservations_lapsing` and `stock.backorder_old` are then not raised from 02:00 to midnight, every day. Only one `job.problem` for `phase3-alerts` arrives. A bill that lapses at 03:00 is not alerted until the next day's 00:00 or 01:00 check. | Raise the count alerts first, or catch the ledger read on its own: raise what the counts call for, then tell the ledger failure, without keeping the day, so it repeats. Add a test where the ledger read rejects and the count alerts still fire. One line in INCIDENTS §24. | Confirmed (code path read end to end) |
| 2 | Medium | `docs/13-client-packs/stock-audit.md:23-24`; `exit-gate-actions.md` §9, last row ("Accounts checks the values; the General Manager or an Executive approves") | H3's review (`getStockCountReview`, `counts.ts:355`) needs `inventory.stock.adjust`, which the seed gives only to the Executive and the Inventory Manager (`role-permissions.ts:143`). Its values show only with `finance.cost.read` (Executive and Accounts, `:220`). | Following step 5, Accounts opens the review and is refused. Following step 6, a General Manager can neither open the review nor see values. In the final-phase audit, only an Executive can see each difference's value. The form's sign-off rows "Values checked: Accounts" and "Approved: General Manager" describe steps those roles cannot do. | Rewrite steps 5 and 6, and the §9 row, to steps that exist. For example, the Executive checks the values on the review, or Accounts reads the posted count movements' values where Accounts can. Or record a follow-up for H3 to open the review's values to Accounts. The brief marked these roles "lead to confirm"; the lead decides which. | Confirmed (seed and query read) |
| 3 | Low | `packages/db/src/testing/sweep.ts` and `packages/db/src/testing/index.ts` | G3 carries G4's `sweep.ts` as of G4's `58bc65d22` (wip, 02:11 UTC). It is not identical to G4's head `a4c7e74ad` (370 lines of diff). G4 has since added the shared table observer and definer prober (`observeTables`, `callDefiner`, `definerShapes` and the rest) and builds voice sessions without the cost permissions. | The merge of the second of G3 and G4 conflicts on `sweep.ts` and the export block of `index.ts`. G3's own `seenOf` and `callAs` duplicate what G4 now shares. The exports G3 imports (`sweepPrincipals`, `forbiddenFields`, `asPrincipalOn`, `withoutContextOn`, `SWEEP_POOLS`) keep the same signatures in G4's head. G3's local voice-session mapping (filtering `COST_PERMISSIONS`) does the same thing on G4's version. So taking G4's file compiles and keeps G3's tests' meaning. | At integration, take G4's `sweep.ts` and export block as they are. G3's switch to the shared prober and observer can be a follow-up. | Confirmed (diffed) |
| 4 | Low | `packages/domain/tests/security/phase3-isolation.test.ts`, "no notice" | The notice scan asserts nothing about how many rows it read. The flows run no notice worker, so no Phase 3 notice is written: `reservation_expiring`, `eway_bill_lapsing`/`_lapsed`, `po_mail_not_sent` and `reorder_drafted` come from the scan, the watch, the mailer and the reorder workers. | The notifications leg of the sweep reads none of Phase 3's notices. There is no hole today: each payload in `notify.ts` is `{}` or `{ accountId }`. But a figure added to one later would pass this test. | Run the notify step for the flows' events (or the scan and watch on synthetic rows), and assert that some Phase 3 notices were scanned. | Confirmed (test and `notify.ts` read) |
| 5 | Low | same file, the query sweep (`catch { continue; }`) | A query that throws for every principal is skipped silently; `answered > 0` counts over all queries together. `purchaseOrderMailTo` (a random contact), `resolveDispatchScan` (a random line) and `readJobDispatches` (a random job) answer trivially with no figure. | A query whose inputs go wrong in a later change stops being swept, and the test stays green. | Count answers per query, and fail on a query that no principal answered or that answered only empty. | Plausible |
| 6 | Low | `docs/07-security.md:504` | "a count's expected quantity nobody": the registry and the db sweep both say H3's review answers it to holders of `inventory.stock.adjust` (`gated`). | A reader of SECURITY takes the expected quantity to be unreadable by anyone. | "...and a count's expected quantity only a holder of `inventory.stock.adjust`, through H3's review (no request role selects the column)". One line. | Confirmed |
| 7 | Low | `apps/web/src/workers/phase3-alerts.ts:19` | The thresholds' comment says they are for the owner to confirm in "exit-gate-actions §2", which has no alert or threshold. The owner confirms them through DEPLOY §1 step 8 and STATUS, as for the Phase 2 rule. | A reader looking for where the owner confirms them finds nothing. | Point it to DEPLOY §1 step 8. One line. | Confirmed |

**Checked and found sound:**
- **The registry's completeness** (D2, H4 and R2 as merged). Checked against the live schema of the slot:
  - The 35 tables equal the eight Phase 3 schema modules.
  - Every `numeric` and money-like column of those tables is restricted, a quantity, or reviewed. `dispatches.consignment_value` is held null for transfers by `dispatches_value_check`. `dispatch_lines.value` is set only on the sale branch of `app.dispatch_ready()`. A transfer's challan prints no value.
  - The 24 definers equal those whose body names a restricted table or `expected_qty`, each with its check and its answer.
  - The single view is `security_invoker`.
  - The column guard and the definer guard each fail on a new name. `main` since `648b965f9` (HR4, #391 to #394) and G4's three migrations add no definer that names a registry table, so the guard holds after both merges.
- **Rows, columns, definers:** every role, agent, voice session and the workers principal reads on both pools, in one company and in two. Holders are positively controlled. Settings absent, every pool answers nothing. `expected_qty` is selectable by no request role. The workers principal's one rate path is `app.purchase_order_for_print()`, asserted as the only `procurement.po.print` opener.
- **Sentinels:** the figures are unique to the test. The rates and costs are read back from the restricted tables in four written forms. The queries' guard covers every read a Phase 3 query module exports. Events (with key checks on the flows' own aggregates), audit input, before and after, and command answers are each scanned against the caller's grants. Every query is also covered on the reader pool by `reader-parity.test.ts`'s "every query the domain exports" guard.
- **Agents:** every `inventory.*`, `procurement.*` and `catalogue.*` command is for people only, restricted, or platform-only. No agent holds a Phase 3 grant beyond `inventory.stock.read`. `agent-refusals.test.ts`'s own guard keeps restricted commands' inputs.
- **Routes:**
  - the purchase order PDF answers 401 signed out, the file only to `procurement.rate.read` holders in the company, and 404 otherwise;
  - H4's report downloads and RP1a's valuation download are checked as every principal;
  - the three worker routes answer 401 unsigned and strict count answers when signed;
  - the file purposes `purchase_order_pdf` and `vendor_quote` are read with `procurement.rate.read`, and `challan_pdf`, `label_sheet` and `arrival_photo` carry no figure.
- **`app.stock_alert_counts()`:**
  - it checks `platform.jobs.check:all` in its body, sets `search_path = ''`, and revokes execute from `public`, `readonly_reporter`, `auth_service` and `outbox_publisher`;
  - it answers codes, counts and ages only, and refuses negative days;
  - DATABASE §4.1 matches it.
- **`app.installed_base_remove()`:** diffed against R3's body in `0290_r3_installed_base_rls.sql`. Only the five `not exists` lines are added, and `create or replace` keeps R3's grants. The test checks every foreign key to `serials` is named in the body.
- **The alerts:**
  - the four names are in `ALERT_NAMES` under a G3 comment;
  - the fields are limited to `PHASE3_ALERT_FIELD_KEYS`;
  - each alert is raised once a day per company through G2's `raiseOnce`, and fires at its threshold and stays silent below it (unit tests);
  - the ledger alert fires on a synthetic difference made as the table owner;
  - there is no new schedule;
  - the jobs check stays inside 30 s: 15 s for Phase 2 and 5 s for Phase 3, each in its own race, with G2's fault test kept last.
- **The cursors:** H3's counts, D2's dispatches and R2's returns and leftover stock now carry `microsecondText()`. The cursor keys stay out of the DTOs, and `phase3-cursors.test.ts` covers each list. `catalogueFixture()` uses version 9001.
- **The rehearsal:**
  - `demoTarget` is reused and runs before any connection (it reads every `DATABASE_URL_*`, refuses production by ref and by `BOS_ENVIRONMENT`, and refuses other hosts);
  - every step goes through the domain commands as the first Executive;
  - the scripted differences are a gain, a loss, a serial missing with its reason, a serial found elsewhere, a recount, and a transfer during the count;
  - the reconciliation compares the posted counts with the balances and with H1's check for the rehearsal's bins;
  - its test asserts the sums;
  - `remove` writes off and archives, and keeps the movements.
- **INCIDENTS §19 to §25:** every bold screen label and quoted message they name exists in `en.json`, and the commands and routes named exist on `main`. The three gaps (§22 receipt labels, §23 portal down, §25 no list of holds ending) are stated plainly.
- **`stock.md`:** every measure states the machine, the commit, the target, and met or missed. The readme row is added.
- **Documents:** exit-gate-actions §8 and §9 follow design §11. TESTING, DATABASE and the Built (G3) record match the code (35 tables, 24 definers). The generated `docs/data` headers name the migration as numbered.

**For the lead (not G3 defects):**
- The migration is `0410_g3_phase3_exit` with journal `idx` 392. It needs renumbering after `main`'s `0396` (and after G4's `0397` to `0399` if G4 merges first), then `pnpm db:docs` again.
- `stock.md` records NFR-01 misses on `main`'s code that G3 does not touch: the whole-company stock list at 2.9 s (Inventory Manager) and 7.5 s (Store Manager) on the builder's aged database with 266 hubs. The cause is unverified. It needs a run on a fresh database with H1's data alone before Phase 3 is closed.

**Not checked:**
- the journeys and screenshots: G3 adds no screen; a reviewer cannot sign in in this session, and no journey was run;
- the rehearsal script end to end, and the measures spike: the rehearsal's core ran in the web suite above, and the spike's two million movements were not reloaded on this slot;
- the staging rehearsal and the hosted measures: hosted steps;
- `pnpm build`, `js-budget` and the whole-repository `pnpm lint`: G3 changes no page; the builder reports them clean.

**Verdict:** no critical or high finding, so nothing blocks the merge. Finding 1 is a few lines plus a test, and I recommend fixing it before the merge, since it decides whether the e-way bill alert works on a large ledger. Finding 2 needs the lead's word on who checks the values. Findings 6 and 7 are one line each. Findings 3 to 5 can be follow-ups.

## Integration

### 05-12-2026, the lead (cloud session, worktree `g3-prep`, Postgres 54376, app 3076)
`main` taken in by a merge commit after G4 (#395) merged. The migration is `0403_g3_phase3_exit`, after G4's 0402, with its journal time after `main`'s; `pnpm db:generate` reports no changes; neither function it redefines (`app.installed_base_remove`, last defined in 0290; `app.stock_alert_counts`, new) is redefined by `main`'s 0392 to 0402. G4 took INCIDENTS §19 to §23 and exit-gate-actions §8 and §9 first, so G3's runbooks are INCIDENTS §24 to §30 and its exit-gate record §10 and §11, and its alert rule stays DEPLOY's fourth with G4's the fifth (every link and section reference moved; the report and review above keep the numbers they were written with). `packages/db/src/testing/sweep.ts` and its exports are `main`'s (G4's shared helpers, of which the branch held an earlier copy); the jobs check runs the Phase 2, Phase 3 and Phase 4 alerts in that order, each under its own time limit.

CI's first run of the pull request (#396) failed `packages/domain/tests/security/phase3-isolation.test.ts` after midnight in India: its supplier quote was valid for the UTC day only, which `recordVendorQuote` counts as ended once India's day has turned. The quote is now valid from India's today for a week; the file passed on a fresh database at 20:35 UTC (02:05 in India).
