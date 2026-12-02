# J6 QC and labour cost lines (Phase 4, wave 2)

| | |
|---|---|
| Branch | `feat/j6-qc-costs` on GitHub, from `main` after J1 merged |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): cost data behind finance.cost.read, and the QC sign-off |
| Usage | briefed 28-11-2026; built on Opus 5.5 at high effort (seat's own account), early check, done and fixes 28-11-2026 |
| State | prepped |
| Next step | the lead reads the prep after D2 (c17dedb5): migrations 0317 to 0319, `app.file_purpose_grant()` with D2's purposes, four page budgets raised by 1 kB |

## Brief
Build [phase4 §7.3](../../03-roadmap-appendix/phase4.md#73-j6-qc-and-labour-cost-lines) as written, with question 10 (a). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). Points the design leaves to you, settled here:

1. **Tables:**
   - `checklists`: a template per company, business line and step, with its items (`yes_no`, `number` with bounds, `text`, `photo_required`), versioned like J1's flow templates; a running inspection keeps its version.
   - `qc_inspections`: a project's filled checklist for a step, with its answers, photo file ids (a file purpose `qc_photo`, through `app.file_purpose_grant()` written from `main`'s latest with every purpose kept), the submitter, the signer and the state (`submitted`, `signed_off`, `rejected` with a reason).
   - `project_cost_lines`: `kind` `labour`, `contractor` or `other_direct`, `vendor_id` for a contractor, quantity, rate and amount `numeric(14,2)`, a note, and `reverses_id`. Append-only (DATABASE §5's trigger); a correction is a reversal line.
2. **Contractors** become a vendor `kind` in U1's master (`vendors.kind` with `supplier` the default and `contractor`), with the check widened and `enum-sync` paired.
3. **Cost isolation (PRJ-05):** `project_cost_lines` is read only with `finance.cost.read`, by RLS on the table and by a whitelisted DTO. Its values never appear in an event payload, an audit value (audit names the line's id and kind, never its rate or amount), a notification, an export or an agent's input. No agent principal holds `finance.cost.read`. Test every one of these paths, including the reader pool.
4. **Commands:** `projects.qc.submit`, `.signoff` (`projects.qc.signoff`; never the submitter), `.reject` (a reason); `projects.cost.add`, `.reverse` (`finance.cost.read` plus `projects.write`); `projects.checklist.publish` (Executive). The QC step of J1's flow completes only through a signed-off inspection when the step has a checklist (J1's guard reads `app.project_qc_signed_off()`, a definer you add).
5. **Screens:** the project page's QC tab (fill, submit, sign off or reject, with photos) and Costs tab (only with `finance.cost.read`: lines, reversals and the total), and Settings › Checklists. Journeys: a Project Manager submits a QC checklist and another signs it off; Accounts adds and reverses a labour line; a Field Engineer sees no Costs tab and gets not-found on its route. With axe and snapshots.

**Early check (Tier A):** once the tables, the policies, the commands and the cost-isolation tests are committed, write a short report and push `report: j6-qc-costs early check`, then stop.

Files owned: the three tables and their migrations; the vendor kind; `packages/domain/src/commands/projects/qc*.ts` and `cost*.ts` and their queries; the QC and Costs tabs; Settings › Checklists.

Do not touch: job costing roll-up and project profit (FN6); the field app's QC screens (F3).

Review checklist: no cost value on any path without `finance.cost.read` (RLS, DTO, events, audit, exports, agents, the reader pool); cost lines append-only; the signer is never the submitter; `app.file_purpose_grant()` keeps every purpose of `main`'s latest.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 4 design](../../03-roadmap-appendix/phase4.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: j6-qc-costs <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: j6-qc-costs blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0259 on 28-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (Phase 4 wave 2, from 28-11-2026):**
- `j5-scheduling`: crews, schedule slots, unavailability, the board;
- `j6-qc-costs`: checklists, QC inspections, project cost lines, the contractor vendor kind;
- `f2-sync`: the sync routes, the collections registry, the app's sync loop and Conflicts screen.

On `main` already: J1 (projects), J2 (loans), F1 (the field app and mobile sign-in). Being integrated beside you: J3, H2, U2, H3, R3, HR1, FN1, TC2.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 28-11-2026, seat (lane 116): early check
Skills loaded: `add-table`, `add-command`.

**Built (schema, row security, commands, reads, tests; no screen yet):**
- Schema `packages/db/src/schema/project-qc.ts`: `checklists` (company, segment, step key, version, items; append-only), `qc_inspections` (project, step, the checklist version kept, answers, photo file ids, submitter, decider, `submitted` / `signed_off` / `rejected` with a reason; one live inspection per step; `qc_inspections_signer_check`: the decider is never the submitter), `project_cost_lines` (`labour`, `contractor`, `other_direct`; vendor for a contractor only; quantity `numeric(12,3)`, rate and amount `numeric(14,2)`, amount checked equal to quantity × rate; note; `reverses_id`, unique; append-only). `vendors.kind` (`supplier` default, `contractor`) with `vendors_kind_check`.
- Migrations `0260_j6_qc_costs.sql` (generated) and `0261_j6_qc_costs_rls.sql` (custom): RLS enabled and forced on the three tables; `app.file_purpose_grant()` written from main's latest (0242) with every purpose kept and `qc_photo` added (write `projects.write:own`, read `projects.read`); checklists read with `projects.read`, published with `projects.write:all`; inspections read with the project, submitted on an open step of an active project on a checklist of its segment and step by whoever writes the project, as themselves, decided once with `projects.qc.signoff:entity` (column grants on the decision only); `app.qc_inspections_guard()` (no agent records or decides, answers never change); cost lines read only with `finance.cost.read:entity` on a readable project, inserted only with `finance.cost.read:entity` plus project write, as the caller; `app.project_cost_lines_guard()` (an active contractor vendor; a reversal mirrors its line; no agent); append-only triggers; `app.qc_step_clear()` (private, no request role) and the definer `app.project_qc_signed_off()` (projects.read; app_user and app_reader); the trigger `project_milestones_qc_guard` on J1's steps holds the line on every path.
- Contracts `packages/contracts/src/projects/qc.ts`, `costs.ts`; `VendorKindSchema` and `kind` on the vendor inputs and DTOs; events `projects.qc.submitted`, `.signed_off`, `.rejected` (ids only). Cost lines raise no event.
- Machine `qc_inspection` (`packages/domain/src/state-machines/machines/qc-inspection.ts`, in `MACHINES_IN_USE`); J1's `milestone.complete` gains the guard `qc_not_signed_off` (`project-standard.ts`, `move-project.ts`, `project-dto.ts`).
- Commands `projects.checklist.publish` (`qc-checklist.ts`), `projects.qc.submit`, `.signoff`, `.reject` (`qc-inspections.ts`), `projects.cost.add`, `.reverse` (`cost-lines.ts`, `finance.cost.read:entity` plus `projects.write:own`, `auditInput` keeps only ids and kind); all people only, registered. Pure helpers `projects/qc-answers.ts`, `projects/cost-amount.ts` (bigint paise). Reads `getProjectQc`, `listChecklists` (`qc-queries.ts`), `getProjectCosts`, `listContractors` (`cost-queries.ts`, refused without `finance.cost.read` before reading).
- Registration points: testing lists, matrix fixture rows and rules, `NARROWER`, `enum-sync`, `grants.test.ts` reader definer, agent refusal inputs, refusal coverage, reader parity, files suite, file purposes and upload limit, audit labels, actions, events and code groups (`screens/audit.ts`, `activity-details.tsx`, `en.json`), 17 error sentences, `docs/state-machines`, `docs/data`.
- A runner change: `Requirement.peopleOnly` (`define-command.ts`, `run-command.ts`), so `files.upload.begin` refuses an agent a QC photo (the orchestrator holds `projects.write`, and the sweep requires every agent be refused every purpose).

**Tests added:** `packages/db/tests/security/project-qc-costs.test.ts` (84: every role × company on both pools for the three tables, no context, cost writes and append-only, reversal and contractor checks, decisions, the signer check, the step guard, the purpose grant); `packages/domain/tests/commands/project-qc-costs.test.ts` (15: denied, wrong-company and happy paths of all six commands, audit rows with no cost value, no cost event, a voice session and agents read no cost on either pool); unit `qc-answers.test.ts` (5), `cost-amount.test.ts` (9), machine guard cases (5) and the `qc_inspection` fixture.

**Checks:** domain unit `2868 passed`; web unit `1187 passed, 1 skipped`; `pnpm test:security`: db `2111 passed`, domain `1612 passed`, web `499 passed, 1 failed` (`outbox-event-route.test.ts` in-process delivery, a timing failure under load: rerun alone `25 passed`); typecheck contracts, db, domain, web clean; eslint on `packages/contracts`, `packages/db`, `packages/domain`, `apps/web/src/screens`, `apps/web/src/components/activity`, `apps/web/src/components/procurement` clean; `pnpm copy-lint` clean; `pnpm format:check` clean. Not yet: build, js-budget, whole-repository lint, journeys.

**EXPLAIN (ANALYZE) as app_user under RLS** (400 projects, 2,000 inspections, 8,000 cost lines): QC tab, Index Scan Backward on `qc_inspections_project_idx`, 0.216 ms; Costs tab, Bitmap Index Scan on `project_cost_lines_project_idx`, 0.333 ms; newest checklist, 0.051 ms; contractors, 0.060 ms (the vendor master is small).

**Questions for the lead:**
1. **Accounts cannot add a cost line.** The brief (point 4, question 10 (a)) gives `projects.cost.add` and `.reverse` to holders of `finance.cost.read` *and* `projects.write`; SECURITY §3.2 gives Accounts `projects.read` only, so today only the Executive holds both. The brief's journey "Accounts adds and reverses a labour line" cannot pass without a matrix change, which is the owner's call. I kept the rule as written; the domain and security tests prove Accounts and the Project Manager are refused. For the journey I will use the Executive unless told otherwise.

**Decisions the brief did not settle:**
- "Business line" is the project's segment, as J1's templates. An empty checklist publish takes the checklist off the step.
- Item kinds are exactly `yes_no`, `number` (optional min and max), `text`, `photo_required` (one to five photos); every item must be answered.
- A step "has a checklist" when the newest version for the project's company, segment and step has items; a submit must name that version (`qc_checklist_changed` otherwise).
- The decider is never the submitter for a sign-off or a turn-down alike; a decided inspection is final, and a new one is submitted after a turn-down.
- A QC photo is the submitter's own ready upload, named by no other inspection.
- Cost lines may be added to a project in any state; a contractor's charge names an active contractor and only it.
- No cost event is emitted (none is needed in Phase 4; FN6 may add an ids-only one).
- The QC and cost reads were named `getProjectQc` and `getProjectCosts` so the reader-parity test covers them.
- The sync collections for `checklists` and `qc_inspections` wait for F2's registry, which is not on main.

**For the lead:** after the slot database was recreated and migrated, I changed migration 0261 (the step guard now asks the private `app.qc_step_clear()`, so a path without a request is held too); I re-applied its changed functions on my slot database by hand and recorded the file's new hash there, so the suites ran on it. Please migrate the branch on a fresh database at integration.

### 28-11-2026, seat (lane 131): done
Built on Opus 5.5 at high effort. Skills loaded in this lane: none new (`add-table` and `add-command` at the early check).

**Built since the early check:**
- Server actions `apps/web/src/actions/project-qc.ts`: `getProjectQc`, `getProjectCosts`, `listContractors`, `listChecklists`, `publishChecklist`, `submitQc`, `signoffQc`, `rejectQc`, `addCostLine`, `reverseCostLine`.
- The project page (`app/(bos)/projects/[entityId]/[projectId]/page.tsx`): `PROJECT_TABS` gains `qc` and `costs` (`screens/projects.ts`, `visibleProjectTabs()`); the Costs tab is offered only with `finance.cost.read`, and `?tab=costs` without it is the not-found screen. Panels `components/projects/qc-panel.tsx` (each step with a checklist; fill with one control per item and a photo uploader per photo item, submitted once every photo is checked; the waiting or signed-off check with its answers and Open photo; Sign off and Send back with a reason for a holder of `projects.qc.signoff` who did not submit it; the earlier checks) and `components/projects/costs-panel.tsx` (the charges with reversals, the server's total, Add a charge and Reverse for a person who also writes the project).
- Settings › Checklists: `app/(bos)/settings/checklists/page.tsx` and `components/projects/checklists-screen.tsx` (per company, business line and step; the item editor with kinds and bounds); menu entry `settings-checklists` (`projects.write:all`) in `nav.ts`.
- The vendor sheet's kind (`components/procurement/vendor-form.tsx`, `vendors-screen.tsx`).
- Copy in `en.json` (`projects.tabs`, `projects.qc`, `projects.costs`, `checklists`, `nav`, `home.hint`, the vendor form's kind); button keys added to `tools/copy-lint/copy-lint.config.json`; `i18n/client-namespaces.ts` (`files` on `/projects`, `checklists` on `/settings`); contract values (`CHECKLIST_ITEM_KINDS`, `QC_INSPECTION_STATES`, `COST_LINE_KINDS`, `VENDOR_KINDS`); pure helpers `screens/project-qc.ts`.
- Journeys `apps/web/e2e/qc-costs.spec.ts` with their seed `e2e/setup/qc-costs.ts` (wired into `seed.ts`; `QC_JOURNEY` in `support/users.ts`): the Project Manager fills a checklist with a photo and submits it, cannot mark the step done until the Executive (someone else) signs it off, then marks it done; the Executive adds a labour charge (2.5 × ₹1,200 = ₹3,000.00) and reverses it; the Field Engineer sees no Costs tab and gets not-found at its address (the Project Manager's missing Costs tab is checked too); Settings › Checklists opens a step's editor. Each with axe and snapshots `qc-form`, `qc-waiting`, `costs-form`, `costs-tab`, `qc-engineer`, `checklists`.
- Documents: phase4 §7.3's Built record, DATABASE (the three tables, `vendors.kind`, the definers and triggers, the indexes, retention) and SECURITY (quality checks and project costs); `docs/data` regenerated.

**Checks file changed:** `apps/web/js-budget.json` (needs the owner's `checks-ok`): `/settings/checklists` new, 219 kB (measured 207.7 kB plus 5 %); `/projects/[entityId]/[projectId]` 233 → 242 kB (measured 229.9 kB with J6, plus 5 %; it passed its old budget too).

**Tests added in this lane:** `screens/project-qc.test.ts` (6), contract-value pairs (5 lines in `contract-values.test.ts`), the journeys (4 tests per browser project).

**Checks (all on the slot database migrated afresh at the start of this lane, with the changed 0261):**
- `pnpm test:security`: db `2110 passed, 1 failed` — `alert-counts.test.ts`, whose fixture inserts an `agent_configs` row for company 3 that the journeys' seed had already written (`agent_configs_scope_unique`), because I ran `e2e:seed` on the same database before the suite; not J6. Domain `1612 passed`, web `500 passed` (run directly after the db suite stopped turbo). Before the seed ran, the J6 suites had passed at the early check.
- Unit: web `1193 passed, 1 skipped`; domain `2868 passed`; contracts `344 passed`; db `163 passed`.
- `pnpm lint` and `pnpm typecheck` (whole repository): 12 of 12 tasks successful.
- `pnpm build`: passed. `pnpm --filter web js-budget`: every page within its budget (70 pages).
- `pnpm copy-lint`: clean. `pnpm format:check`: clean. `pnpm db:docs` and `machines:docs`: regenerated and committed.
- `pnpm --filter web e2e:seed`: ran twice cleanly (the J6 fixtures replace themselves).
- Journeys: not run on the seat (no sign-in); the prep runs them and makes the Linux baselines.

**EXPLAIN (ANALYZE):** in the early check report (the QC tab, the Costs tab, the newest checklist and the contractors).

**Review checklist:** no cost value without `finance.cost.read` on RLS (both pools), the DTO, events (none), audit (ids and kind, input included), exports (none), agents and voice sessions (refused, tested); cost lines append-only; the signer is never the submitter (machine guard and database check); `app.file_purpose_grant()` keeps every purpose of 0242 and adds `qc_photo`.

**Uncertain or left:** the command's answer to `projects.cost.add` and `.reverse` (a `CostLineDto`, with the amount) is stored with its idempotency key for the same person's replay, as every command's answer is; only that caller reads it back. The sync collections wait for F2. A local slip: a stray `git checkout origin/main -- .` in my worktree was undone at once (`git reset`, `git checkout -- .`, `git clean -fd`) to the pushed commit; nothing was committed from it.

### 28-11-2026, seat (lane 134): fixes
Built on Opus 5.5 at high effort. The one fix round of the lead's triage, M1 and L1 to L5. L6 is the lead's, at integration.

| # | Fix | Where |
|---|---|---|
| M1 | The Costs tab shows the newest 500 lines (`COST_LINES_SHOWN`) and says how many there are in all when it is cut. The database adds up the total and the count over every line of the project, under the row policy. Each line's reversal is found among all the lines, so a line whose reversal is not shown is still marked Reversed and offers no Reverse. `costTotal()` is gone. | `contracts/projects/costs.ts` (`lineCount`), `queries/projects/cost-read.ts` (`readProjectCostLines`, `projectCostTotals`), `cost-queries.ts`, `costs-panel.tsx`, `en.json` (`projects.costs.cut`) |
| L1 | `Requirement.peopleOnly` now refuses every non-person, as `checkPerson` does: agents, voice sessions and `system:*`, with the reason `people_only`. The `alsoRequires` loop honours the flag too, through one helper, `checkRequirement()`. | `command/run-command.ts`, `define-command.ts`; 8 cases in `run-command.test.ts` (a person, an agent, a voice session and the workers, each by input and in `alsoRequires`) |
| L2 | The trigger now refuses any close of an open step with a checklist, marked done or skipped, until its check is signed off. | `0261` §7; security case "a step is not skipped past its check either" |
| L3 | Execute on `app.qc_step_clear()` is revoked from `app_user` and `app_reader` too. On the slot database, `has_function_privilege` answers false for both. | `0261` §6; security case for the Executive and the Project Manager |
| L4 | A photo of a check that was sent back may be named again in the next check; only a check waiting or signed off holds its photos. One photo under two items is refused (`qc_photo_repeated`, with its sentence). | `qc-inspections.ts`, `projects/qc-answers.ts` (`repeatedPhoto`, 1 unit case), `en.json`; the domain case resubmits with the sent-back check's photo |
| L5 | The QC tab offers Open photo only to a viewer who can read the photo: `projects.read` for the company, or the viewer who submitted the check. Anyone else reads "A photo was added. The project manager can open it." DATABASE and SECURITY say a reader at `own` scope opens only their own photos. | `qc-panel.tsx`, the project page (`readsAllPhotos`), `en.json`, `docs/05-database.md`, `docs/07-security.md` |

The documents follow:
- **DATABASE:** the step guard for done or skipped, the revoke, the photo rule, and the Costs tab's reads with new EXPLAIN figures.
- **SECURITY:** the photo readers, the people-only rule, and the step guard for done or skipped.
- **phase4 §7.3:** the Built record shows the newest 500 charges and the total of every charge.
- **`docs/data`:** regenerated.

No checks file changed in this round.

**Tests added:**
- 8 runner unit cases.
- 1 `repeatedPhoto` unit case.
- 2 db security cases (the skip, and the revoke).
- 1 domain case: a long project with 503 lines. It checks that 500 are shown, the count is 503, the total is ₹5,010.00 over every line, and the first line is marked reversed by a reversal that is not shown.
- The turned-down-check case now resubmits with the earlier photo.

**Checks:** every suite ran on the slot database, migrated and seeded afresh at the start of this lane, with the changed 0261 applied by migration. The journeys' seed never ran on it.

| Check | Result |
|---|---|
| `pnpm test:security`, db | 2113 passed |
| `pnpm test:security`, domain | 1613 passed |
| `pnpm test:security`, web | 500 passed |
| Unit tests, db | 163 passed |
| Unit tests, contracts | 344 passed |
| Unit tests, domain | 2876 passed |
| Unit tests, web | 1193 passed, 1 skipped |
| `pnpm lint` | 0 errors |
| `pnpm typecheck` | 0 errors |
| `pnpm build` | passed |
| `pnpm --filter web js-budget` | all 70 pages within budget (the project page 230.0 of 242 kB, Settings › Checklists 207.7 of 219 kB) |
| `pnpm copy-lint` | clean |
| `pnpm format:check` | clean |

`db:docs` and `machines:docs` were regenerated; only `docs/data/data-dictionary.md` changed. On the first pass, the db unit suite failed on a stale `docs/data` until that regeneration.

**EXPLAIN (ANALYZE), as app_user under RLS** (400 projects, one with 2,020 charges):

| Read | Plan | Time |
|---|---|---|
| The Costs tab's newest 500 lines with their reversals | Index Scan Backward on `project_cost_lines_project_idx`; each reversal by `project_cost_lines_reverses_unique` | 0.99 ms |
| The total and count over every line | Bitmap Index Scan on `project_cost_lines_project_idx` | 1.19 ms |
| The QC tab | unchanged plan | 0.14 ms |

**Journeys:** not run on the seat. The specs are unchanged except for one thing: Open photo is still asserted for the Executive, who reads every photo.

### 28-11-2026, seat (lane 140): fixes 2
Built on Opus 5.5 at high effort. This is the short second fix round, items 1 to 5 of the lead's triage of the blocked prep. The branch keeps the prep's merge of `main` (FN1) and the migrations at 0269 and 0270; `main` was not taken in again. `pnpm install --offline --frozen-lockfile` ran (the lockfile's own install).

| # | Fix | Where |
|---|---|---|
| 1 | On a phone, each charge is a card from the UI kit's `CardList` (the list is named by the table's caption, as FN1's `RowsTable` names its own). The card shows the kind with its contractor and its reversal state, then the date, quantity, rate, amount, note and who added it, with Reverse below, all in view. The eight-column table is kept for `md` and up inside `hidden md:block`, with the same markup and classes as before, so the desktop `costs-tab` should stay as it is. `KindCell` and `ReverseButton` are shared by both layouts. The journey finds the charges as the table or the list, whichever is shown. | `components/projects/costs-panel.tsx`, `e2e/qc-costs.spec.ts` |
| 2 | `qc-waiting` and `costs-tab` wait for `[data-sonner-toast]` to reach count 0 before `snap`. | `e2e/qc-costs.spec.ts` |
| 3 | A field's error goes as soon as that field changes. In the QC form this covers an item's select, number or text, and a new photo upload; in the cost form, the quantity, the rate, the contractor and the kind (the kind takes the contractor's error with it). Both forms use pure helpers. The journey now checks that the range error and the quantity error are gone after the corrected value is typed, before each form's picture. | `screens/project-qc.ts` (`costProblemAfterEdit`, `withoutProblem`), `qc-panel.tsx`, `costs-panel.tsx`, `e2e/qc-costs.spec.ts` |
| 4 | DATABASE's "Who creates and reads a file" has the `qc_photo` line: written with `projects.write` at `own` scope or wider (an agent, a voice session or the platform is refused at the upload's guard), read with `projects.read`, and read at `own` scope only by its uploader. | `docs/05-database.md` |
| 5 | `/price-master` 248 → 249 kB, with the lead's sentence. | `apps/web/js-budget.json` |

**Checks file changed:** `apps/web/js-budget.json`. The owner's `checks-ok` was already due for it.

**Tests added:**
- `components/projects/costs-panel.test.tsx` (3), a component test rendered as markup:
  - the phone's card list carries the kind, `2.5`, `₹1,200.00`, `₹3,000.00`, the note, the person and a Reverse button;
  - the table sits inside `hidden md:block`;
  - a reversal, a reversed charge, or a reader who may not write gets no Reverse on a phone.
- `screens/project-qc.test.ts` (2): the cost form clears only the changed field's problem, and the QC form clears only the changed item's.
- `apps/web` has no DOM environment for component tests: jsdom is no web dependency, and no package may be added. So the clearing on change is tested through the helpers the change handlers call, and the journey now asserts it in the browser.

**Checks:** all ran on the slot database, migrated and seeded afresh at the start of this lane, with 0269 and 0270. The journeys' seed never ran on it.

| Check | Result |
|---|---|
| `pnpm test:security`, db | 2171 passed |
| `pnpm test:security`, domain | 1677 passed |
| `pnpm test:security`, web | 506 passed |
| Unit tests, web | 1304 passed, 1 skipped |
| Unit tests, domain | 3021 passed |
| Unit tests, db | 166 passed |
| Unit tests, contracts | 347 passed |
| `pnpm lint` | passed |
| `pnpm typecheck` | passed |
| `pnpm copy-lint` | clean |
| `pnpm build` | passed |
| `pnpm --filter web js-budget` | all 71 pages within budget |
| `pnpm format:check` | clean |

The three budget lines this round touches:

| Page | Measured | Budget |
|---|---|---|
| `/price-master` | 248.1 kB | 249 kB |
| The project page | 231.3 kB | 242 kB |
| `/settings/checklists` | 208.4 kB | 219 kB |

`db:docs` and `machines:docs` left the tree unchanged.

**Journeys:** not run on the seat. The prep runs them on all three projects and makes the phone baselines. On the desktop projects, `costs-tab` and `qc-waiting` should now be taken without the notice, and `qc-form` and `costs-form` without the stale sentences, so those four pictures change.

### 30-11-2026, seat (lane 182): cost write
Built on Opus 5.5 at high effort, on the branch as prepped after J5 (`main` not taken in again). The `add-command` skill was loaded. This puts the owner's answer to question 1 (29-11-2026, option (a)) into the code.

**What changed** (9ef52c0b):
- **The permission.** `projects.cost.write`, scopes `entity` and `all`, in `PERMISSION_KEYS` and `PERMISSION_SCOPES`. Its role-editor description "Add and reverse project costs" is in the seed and `en.json` (`adminRoles.permissions.projects_cost_write`). The seed grants it to the Executive (all companies) and Accounts (their company) and to no other role. It is in `AGENT_FORBIDDEN_PERMISSIONS`, so the agent refusal sweep and `cost-permissions.test.ts` check that no agent or system principal holds it.
- **The commands.** `projects.cost.add` and `.reverse` require `finance.cost.read` with `projects.cost.write` at `entity` scope (`alsoRequires`) in place of `projects.write:own`. They stay for people only.
- **The database.** Migration 0290 `j6_cost_write` recreates the insert policy on `project_cost_lines`. It requires `finance.cost.read:entity` and `projects.cost.write:entity`, the caller writing as themselves, and a project of the row's company that the caller reads. `projects.write` no longer decides it. No definer checked the write, and the guard `app.project_cost_lines_guard()` is unchanged.
- **The screen.** The Costs tab shows Add a charge and Reverse to a holder of `projects.cost.write` for the company; it still shows only with `finance.cost.read`.
- **The journey.** `qc-costs.spec.ts`'s cost case runs as Accounts again, as the brief wrote it.
- **Documents:**
  - SECURITY §3.2: the row `projects.cost.write` (Executive all, Accounts entity), which is the oracle of `permission-matrix.test.ts`. The J6 rule now names both grants and the owner's decision, and §3.3's list of what no agent holds gains the key.
  - phase4 §7.3's Built record: the commands' grants, and the decisions line reads "kept through the slice's review" in place of "accepted by the lead" (review L6). A new line records the owner's decision.
  - DATABASE: `project_cost_lines` is Built (0288, 0290) and inserted with both grants.

**Decision the lead's note did not settle:** `app.role_may_hold()` is not changed. An Executive could still put `projects.cost.write` on another role in the role editor, but it writes nothing there: `finance.cost.read`, which only the Executive and Accounts may hold, is required beside it, by the command and by the policy. Both tests prove that each grant alone is refused.

**Tests:**
- `packages/domain/tests/commands/project-qc-costs.test.ts`:
  - New: Accounts adds a charge and reverses it, and the total comes to ₹0.00.
  - The refusal case now covers the Project Manager, the Field Engineer and an Accounts person of company 1 on company 2's project (refused for both add and reverse), and a Project Manager given `projects.cost.write` without `finance.cost.read`.
- `packages/db/tests/security/project-qc-costs.test.ts`: the write case now lets the Executive and Accounts insert. It refuses the Project Manager, the Field Engineer, both roles in another company, a Project Manager with `projects.cost.write` alone, and Accounts without it.
- The matrix, grants and enum-sync lists needed no change: no table, column grant or check changed. The permission lists in the tests derive from `PERMISSION_KEYS`.

**Checks before the parts:** a typecheck (12 of 12); the focused suites (db 175 passed, domain 80 passed); `permission-matrix.test.ts` 108 passed; contracts 347 passed; the roles and project component tests 9 passed; lint of every touched folder; `pnpm copy-lint` clean; `pnpm format:check` clean after Prettier on the security test.

**`integrate.sh` in parts** (through `heavy.sh`, never the e2e step), on 9ef52c0b:
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- `unit`: `=== INTEGRATION PARTIAL (unit)`. contracts 347, db 172, domain 3274, web 1348 (1 skipped), field 52, tokens 146, ui 107, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 (1 skipped).
- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 75 files, 2417 passed; domain 126 files, 1801 passed; web 47 files, 550 passed. `db:verify`: every migration is applied as it is on disk.
- `audit build jsbudget gitleaks`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Every page is within its budget (86 pages; the project page 233.5 of 242), gitleaks scanned 42 commits and found no leaks, and the audit found nothing new.

**Journeys and Linux baselines** (`e2e:snap`, one project at a time, each run on a fresh slot database from `fresh-db.sh shakti-pg-j6-qc-costs 54332`):

| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 272 passed; 1 picture written | 271 passed, 1 flaky, nothing written; committed 5bddb756 |
| desktop-dark | 257 passed, 15 skipped; 1 picture written | 257 passed, 15 skipped, nothing written; committed 16bd646e |
| phone | 257 passed, 15 skipped; 2 pictures written | 257 passed, 15 skipped, nothing written; committed ed7563b2 |

What the pictures show (I opened each one):
- **`costs-tab`, all three projects.** The charge is added by Accounts: the company switcher reads Shakti Supreme in place of All companies, and Added by names the Accounts person. The header has All projects alone, since Accounts runs no project moves, so the phone picture is 52 pixels shorter.
- **`roles`, phone.** The Executive's card reads 80 permissions in place of 79, and Accounts' 30 in place of 29. The desktop `roles` picture shows no counts and did not change.

**The flaky test (TC2's, not J6's):** on desktop-light's verify run, `tally.spec.ts:15` ("sets up a connector, links a company, rotates its key and turns it off") failed once at line 42. The card's text `RCREF … 2026-27, records go to RCREF` was not visible within 15 s after "The Tally company is linked." It passed on the retry, and in the update run. J6 changes nothing that page uses.

## Review

### 28-11-2026, slice reviewer (seat): reviewed `aaa52dbb`
Diff `origin/main...feat/j6-qc-costs` (merge base `eb0f3017`). No critical or high finding: nothing blocks the merge. One medium, six low.

| # | Severity | Where | What is wrong, and how it fails | Fix | Status |
|---|---|---|---|---|---|
| M1 | medium | `packages/domain/src/queries/projects/cost-read.ts` `readProjectCostLines` (`.limit(1000)`), `cost-queries.ts` `getProjectCosts` (`costTotal(lines…)`) | The Costs tab reads at most 1,000 lines and adds the total from those alone, with nothing to say the list was cut. A long commercial EPC project with daily labour lines per crew passes 1,000 lines; from then on the Costs tab shows a wrong total, the server's own figure. A line whose reversal is past the 1,000th shows no "Reversed" badge and still offers Reverse (the database then refuses it with `cost_line_reversed`). | Add the total up in SQL over every line of the project (`sum(amount)`, under the same policy), and either page the list or show that it is cut. | confirmed (code read end to end) |
| L1 | low | `packages/domain/src/command/run-command.ts` `guardPermission` (the new `peopleOnly` branch); `checkedInput`'s `alsoRequires` loop; `define-command.ts` `Requirement.peopleOnly` | `Requirement.peopleOnly` refuses only `isAgent()`, whereas `Command.peopleOnly` refuses everyone but a person (`isPerson()`: agents, voice sessions and `system:*`). A voice session holds the person's `projects.write` (`voiceSessionPrincipal` drops only cost grants), so it passes the `qc_photo` upload guard. The `alsoRequires` loop ignores the flag entirely, though the type allows it there. No command in `alsoRequires` uses it, and the voice routes run a fixed set of commands that does not include `files.upload.*`, so nothing is reachable today. The flag's name promises what `Command.peopleOnly` does, and `run-command.test.ts` has no case for it: only the agent sweep covers it. | Refuse `!isPerson(principal)` in that branch, the same rule as `checkPerson`, with the `people_only` reason. Either honour the flag in the `alsoRequires` loop or take it out of the type there. Add unit cases for an agent, a voice session, `system:workers` and a person. | confirmed |
| L2 | low | `packages/db/migrations/0261_j6_qc_costs_rls.sql` §7 `app.project_milestones_qc_guard()` | The guard checks only `new.state = 'done'`. A step also closes as `skipped` (`project_milestones_state_check`; `app_user` holds `update (state, …, skip_reason)`; J1's `project_milestones_guard` lets a `projects.write:entity` holder skip; `milestoneFacts` counts a skipped step as done). No command skips a step today. Once one does, a step with a checklist closes with no sign-off, which breaks "on every path". | One line: `if old.state = 'open' and new.state <> 'open' and not app.qc_step_clear(…)`, or record in DATABASE that skipping deliberately bypasses QC. | confirmed (no live path) |
| L3 | low | `0261` §6 `app.qc_step_clear()`; `docs/05-database.md` (its row says "no request role may call it") | 0000's default privileges grant `execute` on every `app` function to `app_user`, and the migration revokes it only from `public` and `readonly_reporter`. On the slot database, `has_function_privilege('app_user', 'app.qc_step_clear(uuid,text)', 'execute')` is `t`. It is an invoker function, so it answers under the caller's own row security and reveals nothing new. The document and the migration's comment are still wrong. | One line: `revoke execute on function app.qc_step_clear(uuid, text) from app_user;` (the definer and the trigger run it as the owner). | confirmed |
| L4 | low | `packages/domain/src/commands/projects/qc-inspections.ts` `assertPhotos`; `projects/qc-answers.ts` `photoIdsOf` | A photo named by any inspection is refused, a turned-down one included. After a send-back for one blurred photo, the engineer must take and upload every photo again before resubmitting. Separately, `photoIdsOf` removes duplicates before the count is compared, so one upload can answer two `photo_required` items. | Leave rejected inspections out of the `not exists` check, and refuse a photo id that appears under two items. | confirmed |
| L5 | low | `packages/domain/src/files/purposes.ts` (`qc_photo` read `projects.read`) and `components/projects/qc-panel.tsx` (`Open photo` for every viewer) | A holder of `projects.read` at `own` scope (the Field Engineer) reads only the `qc_photo` files they uploaded themselves (`files.test.ts` asserts this for the Lead Converter). An engineer on the project sees "Open photo" on a check the Project Manager filled, and opening it fails. | Show "Open photo" only when the viewer can read the file (entity scope, or the viewer submitted the check), or say in DATABASE and SECURITY that `own` readers see only their own photos. | plausible (the policy is confirmed; the failure screen was not run) |
| L6 | low | `docs/03-roadmap-appendix/phase4.md` §7.3 Built record | It says the builder's decisions were "accepted by the lead" before any review. The brief's journey "Accounts adds and reverses a labour line" runs as the Executive, because under question 10 (a) Accounts holds `finance.cost.read` without `projects.write`. The builder's question 1 is still open for the owner. | The lead confirms the decisions or edits that line at integration. If the owner wants Accounts to add charges, give Accounts a cost-only grant in a slice of its own. | confirmed |

**Checked and sound:**
- **Isolation:**
  - All three tables are in `ENTITY_TABLES`, with a fixture row per company and a matrix rule each.
  - RLS is enabled and forced on each table, and every policy fails closed: with no context, the suite reads 0 rows.
  - `app_reader` is on every select policy and has execute on `app.project_qc_signed_off()` (`grants.test.ts`).
  - Inspections are scoped through `projects`. Cost lines need `finance.cost.read:entity` plus a readable project.
  - Grants are revoked from `readonly_reporter` and the other login roles. Writes go only through column grants (the decision only), and the append-only triggers hold.
- **Cost isolation (PRJ-05):**
  - Cost lines are read under `finance.cost.read`, and the query checks it again before reading. `CostLineDto` is strict.
  - No cost event is raised, and the three QC events carry ids only.
  - Audit rows record `costKind` and `reversedLineId`. `auditInput` keeps ids and kind, and the refusal rows use it too (`execute.ts` `refusedInput`).
  - No log line carries the input. The stored idempotency answer is readable by its own caller only (0037) and kept for 7 days.
  - No agent and no voice session holds the grant: tests cover both pools, and `voiceSessionPrincipal` strips it.
- **Definers:**
  - `app.project_qc_signed_off()` checks its permission in the body, sets `search_path = ''`, revokes execute from `public` and `readonly_reporter`, and is granted to `app_user` and `app_reader`.
  - The trigger definers use the same pattern, and `postgres` holds `bypassrls` for their reads as the owner.
  - `app.file_purpose_grant()` keeps every purpose of main's latest version (0242, `label_sheet` included) and adds `qc_photo`; `files_purpose_check` already listed it.
  - No other shared function is redefined (`platform_only_permissions`, `stock_move`, `next_document_no`, the notification checks).
- **Commands:**
  - All six commands are `peopleOnly` and appear in `PEOPLE_ONLY_INPUTS`; cost add and reverse are also in `INPUTS`.
  - Each has denied, wrong-company and happy-path tests, `auditFields` labelled in `screens/audit.ts`, and one `ctx.audit()` per aggregate.
  - `constraintReasons` cover the live-inspection unique index, the signer check, the version race, the reversal unique key and the contractor and reversal checks.
  - Submit locks the project. A decision updates only `where state = 'submitted'`. The signer is never the submitter, enforced by the machine guard and by `qc_inspections_signer_check`.
  - The step's QC guard is held in the machine (`qc_not_signed_off`) and by the trigger. `projects.milestone.complete` is the only writer of `project_milestones.state`; L2 covers `skipped`.
  - Cost permissions are unchanged.
- **Money:**
  - Amounts are worked out in bigint paise and rounded half-up, matching `round(quantity * rate, 2)` in `project_cost_lines_amount_check`.
  - A reversal negates both quantity and amount. The overflow limit matches `numeric(14,2)`. There are no discounts and no prices.
- **Web:**
  - Reads go through `executeQuery` with names, and writes through `executeCommand`.
  - Settings › Checklists uses `screenAccess(navRequires('settings-checklists'))`. The Costs tab is not found without `finance.cost.read`.
  - Client components import only types from `@shakti/contracts`, and the forms use `useCommand`'s per-form keys.
- **Copy:** the new strings are plain and final.
- **Performance:** EXPLAIN evidence was given for the QC tab, the Costs tab, the newest checklist and the contractors.

**Runs on the slot database (54331, migrated and seeded afresh):**
- db security: `project-qc-costs`, `files`, `grants`, `enum-sync`, `role-entity-matrix`, `projects` (547 passed).
- domain security: `commands/project-qc-costs`, `security/agent-refusals`, `queries/reader-parity`, `commands/projects` (J1's step completion with the new guard) (110 passed).

**Not checked:**
- The journeys in `apps/web/e2e/qc-costs.spec.ts` (all four: the QC sign-off, the labour charge and its reversal, the engineer's missing Costs tab, Settings › Checklists): this seat cannot sign in.
- Layout (check 7): no Linux baselines or builder screenshots are on the branch.
- `pnpm build`, `js-budget`, the whole-repository lint and typecheck, and the web security suite.

**For the lead:**
- `apps/web/js-budget.json` changed, so the pull request needs the owner's `checks-ok`.
- Main now ends at `0262_h2_reservations_*`, so J6's `0260` and `0261` move after it.

## Integration

**The lead's triage (28-11-2026 16:25 UTC): fix M1 and L1 to L5 in one round; L6 is the lead's at integration.** No finding is high, so there is no re-check; the lead reads the fix diff.
- **M1:** the total is summed in SQL over every line of the project under the same policy, and the list pages (or says it is cut); a reversal's badge and the Reverse button come from the line's own state, not from the page.
- **L1:** `Requirement.peopleOnly` refuses `!isPerson(principal)` with the `people_only` reason, the same rule as `checkPerson`; the `alsoRequires` loop honours it too; unit cases for an agent, a voice session, `system:workers` and a person in `run-command.test.ts`.
- **L2:** the guard holds any close of a step with a checklist (`old.state = 'open' and new.state <> 'open'`), skipping included, with a test.
- **L3:** `revoke execute on function app.qc_step_clear(uuid, text) from app_user;` and DATABASE's row stays true.
- **L4:** a turned-down inspection's photos may be named again; one photo id under two items is refused. Tests for both.
- **L5:** "Open photo" only when the viewer can read the file (entity scope, or the viewer submitted the check); DATABASE and SECURITY say `own` readers see only their own photos.
- **L6:** the lead edits phase4 §7.3's Built record at integration once the owner answers question 1.

### Integration prep, blocked (28-11-2026, cloud VM, seat worktree `j6-qc-costs`, Postgres 54331; `integrate.sh` on 54340)
`main` at 055332d8 (#309 FN1, with #308 H2 before it; HR1 had not merged) taken in by the merge commit f31e29de, as [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice) says: `merge-union.py` on the lists, then every hunk read by hand; `merge-json.py` on `en.json` (no key changed on both sides); `merge-copylint.py`; the rest by hand; `pnpm install --offline --frozen-lockfile`; `renumber-migrations.mjs origin/main 5d369070`; `pnpm db:generate` "No schema changes, nothing to migrate"; `pnpm db:docs` and `machines:docs`. `.env` took F1's four keys, empty, from `.env.example`. A typecheck right after the merge passed (12 of 12 tasks).

**Migrations:** J6's two move after FN1's 0268, with journal times after it: 0260 → 0269 `j6_qc_costs`, 0261 → 0270 `j6_qc_costs_rls`. Their SQL is the slice's as written, except the one change below. DATABASE's J6 rows cite the new numbers (7 lines); the code cites none.

**Every redefinition, against `main`'s latest:**

| Object | `main`'s latest | Result |
|---|---|---|
| `app.file_purpose_grant()` | FN1's 0266 (Q1's `label_sheet`, FN1's `proforma_pdf`) | **Broken by the merge, fixed.** J6's 0270 was written from Q1's 0242 and would have dropped `proforma_pdf`. It now holds every line of 0266, plus `qc_photo` in write (`projects.write:own`) and read (`projects.read`). A diff against 0266 shows only those two added lines. The edit was made after `renumber-migrations.mjs` ran. |
| `files_purpose_check` | FN1's 0265 | Not redefined by J6. `qc_photo` has been in the check since 0040, and 0265 keeps it with `label_sheet` and `proforma_pdf`. The schema matches, since `db:generate` reports no change. |
| `vendors_kind_check` | None (J6's own new column and check) | No clash. Nothing in 0260 to 0268 touches `vendors`. `enum-sync` pairs `VENDOR_KINDS`. |
| J1's `project_milestones` and its step guard | J1's 0245 to 0259 | No clash. FN1 and H2 add nothing to `project_milestones`: no column, trigger or check in 0260 to 0268, and no change to its schema. J6's `project_milestones_qc_guard` trigger and its functions (`qc_step_clear`, `project_qc_signed_off`, `project_milestones_qc_guard`, `qc_inspections_guard`, `project_cost_lines_guard`) are new names that no other migration uses. |
| `app.platform_only_permissions()`, the activity and notification type checks | — | Not redefined by J6. |
| Foreign keys | — | J6 adds keys only on its own three tables, pointing to entities, principals, projects, milestones, vendors and checklists. It changes no key on `main`'s tables and adds none on a customer or lead id. |

**Shared lists:** I searched every merged list for a key used twice and found none: the menu's ids and labels, the command and machine registries, the event catalogue, the permissions, the copy-lint button keys, the journeys' users and the testing lists. The union in `nav.ts` had lost the closing `},` between J6's Checklists entry and FN1's Payment terms entry; I put it back. In `client-namespaces.ts`, `/projects` keeps J6's `files` and `/quotes` takes H2's `holds`. The matrix fixture's `per(e, 0xa0)` to `0xa2` are used both by J6 (checklist, inspection, cost line) and by FN1 (proforma, its line, a milestone). They name rows in different tables, and `main` already shares offsets the same way (0x90 four times). The security suite passes, so I left them.

**Fixed after a part ran, as the merge broke it:** the first `unit` run failed `data-docs.test.ts`, because I had run `db:docs` before correcting DATABASE's migration numbers. I regenerated it (3b2c1544).

**`integrate.sh` in parts** (through `heavy.sh`, never the e2e step), on 3b2c1544 except the first part, which ran on f31e29de. The first `security dbverify` run was killed by the VM's restart and run again:
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- `unit`: `=== INTEGRATION PARTIAL (unit)` (on the second run). contracts 347, db 166, domain 3021, web 1299 (1 skipped), field 31, tokens 146, ui 107, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 (1 skipped).
- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 71 files, 2171 passed; domain 121 files, 1677 passed; web 43 files, 506 passed. `db:verify`: every migration is applied as it is on disk.
- `audit build jsbudget gitleaks`: `=== INTEGRATION FAILED`, failed only by `jsbudget`. The audit found nothing new (3 moderate, already ignored), the build passed, and gitleaks scanned 31 commits and found no leaks. `/price-master` loads 248.1 kB against its budget of 248 kB. It measured 247.6 kB at FN1's prep, and J6 does not touch the page: the shared staff menu grew by J6's Checklists entry, and every staff page grew by 0.1 to 0.5 kB with it. Following the seat's note, `js-budget.json` is not edited. Measured against their budgets: `/price-master` 248.1 of 248, `/projects/[entityId]/[projectId]` 230.6 of 242, `/settings/checklists` 208.3 of 219, `/settings/project-steps` 207.7 of 217, `/settings/payment-terms` 198.5 of 208, `/home` 191.5 of 195.

**Journeys and Linux baselines** (`e2e:snap`, one project at a time, each run on a fresh slot database):

| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 255 passed; 11 pictures written | 255 passed, nothing written; committed c9316d6b |
| desktop-dark | 241 passed, 14 skipped; 11 pictures written | 241 passed, 14 skipped, nothing written; committed 7ae9e47b |
| phone | **240 passed, 1 failed, 14 skipped**; 11 pictures written | not run; no phone picture committed |

What the pictures show, on both desktop projects:
- **New (6):** `qc-costs.spec.ts`'s own screens: `qc-form`, `qc-waiting`, `costs-form`, `costs-tab`, `qc-engineer` and `checklists`.
- **Changed by the menu (4):** `design`, `admin-agents`, `integration-health` and `settings-pipelines`. In each, only the Executive's menu mask grew by one entry, Settings › Checklists (7,582 pixels at 8,1496 to 231,1530).
- **Changed on the home page (1):** `home-executive` shows the new Quality checklists card under Where to go, so the cards after it move along and the page is 20 pixels taller.

The QC project's number is 0031 on desktop-light and 0032 on desktop-dark. The seed sets it per project, and it was the same in each verify run.

**Why this is blocked (the slice's own, not the merge's).** On phone, `qc-costs.spec.ts:121` "a labour charge is added, its amount worked out, then reversed" fails at line 149, `table.getByRole('button', { name: 'Reverse' }).click()`. The click times out after 60 s with `<dt …>People on this project</dt> … subtree intercepts pointer events`, and on other tries `<th scope="col">` intercepts. The retry then fails at line 125, since the first try had already added the charge. The phone `costs-tab` picture shows the cause: in `components/projects/costs-panel.tsx`, the table's eight columns are squeezed into the phone's width inside `overflow-x-auto`. The amounts overlap ("Labour2.5", "₹1,200₹3,000"), the note wraps one letter at a time, and Reverse is cut off at the right edge, where it cannot be clicked. The merge changed nothing this panel uses (no change on `main` to `packages/ui`, `components/ui` or `components/projects`). The seat could not run its journeys, so this is the first time the test has run. It needs a fix by the slice, for example a phone layout for the charges or columns that keep their width. After the fix, phone needs its update and verify runs, and the desktop `costs-tab` pictures need checking too. The phone pictures of this run are kept outside the repository.

**Other problems to report (not fixed):**
- `qc-waiting` and `costs-tab` are taken while their notice is still on screen ("Quality check submitted.", "Charge added."). The spec waits for the notice to appear and then takes the picture, so whether the notice is caught depends on the runner's speed. That is [§10](../../runbooks/slice-integration.md#10-lessons)'s floating-notice lesson: wait for `[data-sonner-toast]` to reach count 0 before `snap`. Both desktop pictures show the notice and passed their verify here, but CI's faster runners may differ.
- `qc-form` shows "Enter a number in the range shown." under 231, which is inside 200 to 250. `costs-form` shows "Enter a quantity above zero, with at most three decimals." under 2.5. Both are left over from the journey's earlier refused submit, because the form clears its errors only on the next submit. The pictures are stable, but each shows a sentence that is wrong for the value beside it.
- Phone's `catalogue-items` and `catalogue-read-only` (`catalogue.spec.ts`, from `main`, not J6) changed only in the date each item was made: 28-11-20… became 29-11-20…, because the run crossed midnight IST. These pictures show a date that changes from run to run on phone, and nothing masks it. They are left as `main` has them.
- DATABASE's list of who writes and reads each file purpose ("Who creates and reads a file") still has no `qc_photo` line and says "the field purposes by no request yet". The slice's branch never had that line, so the merge did not drop it.

**The lead's triage of the blocked prep (28-11-2026 20:35 UTC): a short second fix round, then the prep again.** The prep's merge, renumbering (0269, 0270), redefinitions and the four parts stand; only these, in the slice's own files:
1. **The Costs tab on a phone:** a phone layout for the charges (each charge a stacked card or a definition list, with its kind, quantity, rate, amount, note and Reverse in view), or columns that keep their width inside the scroller with Reverse reachable; never an overlapping or one-letter-wide column. Check the desktop `costs-tab` stays as it is.
2. **Pictures taken under a notice:** `qc-waiting` and `costs-tab` wait for `[data-sonner-toast]` to reach count 0 before `snap` (slice-integration §10's floating-notice lesson).
3. **Stale form errors:** the QC form and the cost form clear a field's error when that field changes, so a picture never shows a sentence that is wrong for the value beside it.
4. **DATABASE's "Who creates and reads a file":** add the `qc_photo` line (written by people with `projects.write:own`, read with `projects.read`, `own` readers only their own photos).
5. **`/price-master` budget:** 249 kB, "Raised by 1 kB on 28-11-2026 for the shell's Checklists entry (J6) beside FN1's: measured 248.1 kB." (`js-budget.json` is a checks file; the owner's `checks-ok` was due anyway.)
Do not take `main` in; the prep after this round does, and runs the journeys on all three projects.

### Integration prep (29-11-2026, cloud VM, seat worktree `j6-qc-costs`, Postgres 54331; `integrate.sh` on 54340)
`main` at 680b67c1 (#310 HR1) taken in by the merge commit 25ef62c7, as [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice) says, over the first prep's merge of FN1. `merge-union.py` ran on `contract-values.ts` and the machine registry, and I read every hunk by hand. `merge-json.py` ran on `en.json` and found no key changed on both sides; `merge-copylint.py` took the copy-lint config. The ten desktop pictures both sides had changed came from `main`, along with the catalogue pictures (Last changed masked), `docs/data/` and the machine readme, which were then generated again. `js-budget.json` came from `main`, with J6's own two lines put back on it: the project page at 242 kB and `/settings/checklists` at 219 kB. Then `pnpm install --offline --frozen-lockfile`, `renumber-migrations.mjs origin/main cec362e5`, `pnpm db:generate` "No schema changes, nothing to migrate", `pnpm db:docs` and `machines:docs`. A typecheck right after the merge passed (12 of 12 tasks).

**Migrations:** J6's two now come after HR1's 0271, with journal times after it: 0269 → 0272 `j6_qc_costs`, 0270 → 0273 `j6_qc_costs_rls`. Their SQL is unchanged from the first prep. In DATABASE, the J6 rows now cite the new numbers (8 lines; HR1's rows keep 0269); the code cites none.

**Every redefinition, against `main`'s latest:**

| Object | `main`'s latest | Result |
|---|---|---|
| `app.file_purpose_grant()` | FN1's 0266 (`label_sheet`, `proforma_pdf`); HR1 does not redefine it | No clash. A diff of J6's 0273 against 0266 shows only the two added `qc_photo` lines: write `projects.write:own`, read `projects.read`. |
| HR1's functions (`app.hr_manages`, `app.hr_own_manager_name`, `app.leave_requests_guard`) | HR1's 0270 and 0271 | No clash. The names differ from J6's (`qc_step_clear`, `project_qc_signed_off`, `project_milestones_qc_guard`, `qc_inspections_guard`, `project_cost_lines_guard`), and neither side redefines the other's. |
| `vendors_kind_check`, `vendors.kind` | none | No clash. HR1's migrations do not touch `vendors`. |
| `project_milestones` and its guard trigger | J1's | No clash. HR1 touches neither `project_milestones` nor `files_purpose_check`, and adds no file purpose. |
| `app.platform_only_permissions()`, the activity and notification type checks | — | Neither side redefines them. |
| Foreign keys | — | J6 adds keys only on its own three tables; HR1 adds keys only on its own six. Neither changes a key on the other's tables, or one on a customer or lead id. |

**Shared lists:** I searched every merged list for a key used twice and found none: the menu's ids, labels and links; the client namespaces' scopes; the permission keys; the event catalogue; the command and machine registries; the keys of `en.json` and the copy-lint config; and the testing lists, whose repeated `'user'` and `'voice_session'` are the same as on `main`. The matrix fixture's offsets do not clash: HR1 uses 0xb0 to 0xbb and `id(0x0701)` to `0x0703`, and J6 uses 0xa0 to 0xa2, the same offsets FN1 uses on other tables, as the first prep found.

**Fixed after a part ran, because the merge broke it:** the first `audit build jsbudget gitleaks` run failed only `jsbudget`. `/admin/integrations` loaded 243.3 kB against its 243 kB budget, and `/calling` 208.1 kB against 208 kB. Each page fit with HR1's five menu entries alone (243.0 and 207.9 kB). Together with J6's Checklists entry, the shared shell goes over. Following the lead's rule of 1 kB per share, I raised them to 244 and 209 kB, each with the sentence "Raised by 1 kB on 28-11-2026 for the shell's Checklists entry (J6) beside HR1's", plus its measurement (f339e834). `/price-master` now measures 249.0 kB, under `main`'s 249 kB (HR1 had already raised it), so it was not raised again. Its reason now records that measurement. `js-budget.json` is a checks file; the owner's `checks-ok` was already due.

**`integrate.sh` in parts** (through `heavy.sh`, never the e2e step), on 25ef62c7 for the first three parts and f339e834 for the last:
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- `unit`: `=== INTEGRATION PARTIAL (unit)`. contracts 347, db 167, domain 3056, web 1305 (1 skipped), field 31, tokens 146, ui 107, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 (1 skipped).
- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 72 files, 2204 passed; domain 123 files, 1711 passed; web 43 files, 506 passed. `db:verify`: every migration is applied as it is on disk.
- `audit build jsbudget gitleaks`: first `=== INTEGRATION FAILED` (`jsbudget` only, above), then, after the fix, `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. The audit found nothing new (3 moderate, already ignored). The build passed, every page is within its budget (77 pages), and gitleaks scanned 36 commits and found no leaks. Measured against their budgets: `/price-master` 249.0 of 249, `/catalogue` 247.5 of 248, the project page 232.2 of 242, `/settings/checklists` 209.3 of 219, `/home` 192.0 of 195.

**Journeys and Linux baselines** (`e2e:snap`, one project at a time, each run on a fresh slot database from `fresh-db.sh shakti-pg-j6-qc-costs 54331`):

| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 260 passed; 11 pictures written | 260 passed, nothing written; committed 8f2ff2c7 |
| desktop-dark | 246 passed, 14 skipped; 11 pictures written | 246 passed, 14 skipped, nothing written; committed 9afd6c3f |
| phone | 246 passed, 14 skipped; 3 pictures changed, 6 new | 246 passed, 14 skipped, nothing written; committed dde39f60 |

`qc-costs.spec.ts` now passes on phone: the Costs tab shows each charge as a card, with Reverse in view.

What the pictures show (I opened each one), on both desktop projects:
- **J6's own screens (6, changed from the first prep's):**
  - `costs-tab` and `qc-waiting` no longer show the notice ("Charge added.", "Quality check submitted.").
  - `qc-form` and `costs-form` lose their stale error sentences, so each is 26 pixels shorter.
  - In `checklists` and `qc-engineer`, only the menu mask changed, now taller with HR1's entries beside J6's.
  - The desktop `costs-tab` table looks as it did.
- **Changed by the menu (4):** `design`, `admin-agents`, `integration-health` and `settings-pipelines`. In each, the Executive's menu mask grew by one entry, Settings › Checklists (8,1666 to 231,1700), on top of `main`'s pictures with HR1's entries. Two show a little extra, from anti-aliasing: 57 pixels on light `admin-agents`'s agent tabs, and 102 pixels on dark `settings-pipelines` (at most 2 levels apart).
- **Home (1):** `home-executive` shows the new Quality checklists card after Project steps. The cards after it move along, and the page is 108 pixels taller (2402 → 2510).

On phone:
- **New (6):** `qc-costs.spec.ts`'s own screens:
  - `costs-tab`: the charge as a card (kind, date, quantity, rate, amount, note, who added it, Reverse) under the three tabs;
  - `qc-waiting`, `qc-form`, `costs-form`, `qc-engineer` and `checklists`.
  - None shows a notice or a stale error.
- **Changed (3):** `project-page` and `project-page-engineer` (`projects.spec.ts`) show J6's Quality checks tab beside Steps. Their desktop pictures already had it from the first prep. `home-executive` shows the Quality checklists card (110 pixels taller).

The QC project's number is 0031 on desktop-light, 0032 on desktop-dark and 0033 on phone. The seed sets it per project, and each verify run matched its update run.

**Not run here:** Lighthouse (CI runs it on the pull request), and the e2e step of `integrate.sh`, as asked; the journeys ran through `e2e:snap` above.

### Integration prep after U2 (29-11-2026, cloud VM, seat worktree `j6-qc-costs`, Postgres 54331; `integrate.sh` on 54340)
`main` at ea57a87f (#311 U2, after #310 HR1) taken in by the merge commit 46e6a2b2, as [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice) says, over the HR1 prep (6f1884be):
- `merge-union.py` ran on the file-purpose lists (`purposes.ts`, `limits.ts`, `purposes.test.ts`, the security suite's `files.test.ts`) and the machine registry and its test. I read every hunk by hand.
- `merge-json.py` ran on `en.json` and found no key changed on both sides; `merge-copylint.py` took the copy-lint config.
- `docs/data/` and the machine readme came from `main` and were generated again.
- `js-budget.json` came from `main`, with J6's two lines put back on it: the project page at 242 kB and `/settings/checklists` at 219 kB.
- Then `pnpm install --offline --frozen-lockfile`, `renumber-migrations.mjs origin/main 6f1884be`, `pnpm db:generate` "No schema changes, nothing to migrate", `pnpm db:docs` and `machines:docs`.
- A typecheck right after the merge passed (12 of 12 tasks).

`main` has since taken #313, a documents-only pull request; F2 had not merged.

**Migrations:** J6's two now come after U2's 0280, with journal times after it: 0272 → 0281 `j6_qc_costs`, 0273 → 0282 `j6_qc_costs_rls`. In DATABASE, the J6 rows now cite the new numbers (8 lines; U2's rows keep 0272); the code cites none.

**Every redefinition, against `main`'s latest:**

| Object | `main`'s latest | Result |
|---|---|---|
| `app.file_purpose_grant()` | U2's 0280 (`label_sheet`, `proforma_pdf`, U2's `purchase_order_pdf`) | **Broken by the merge, fixed in the merge commit.** J6's 0282 was written from FN1's 0266 and would have dropped `purchase_order_pdf`. It now carries every line of 0280, and its comment names U2's list. A diff against 0280 shows only the two added `qc_photo` lines: write `projects.write:own`, read `projects.read`. |
| `files_purpose_check` | U2's 0279 | J6 does not redefine it. 0279 keeps `qc_photo`, which has been in the check since 0040. |
| `app.platform_only_permissions()` (U2's 0273, 24 keys), `notifications_type_check` and `notifications_subject_type_check` (U2's 0274 and 0277) | U2 | J6 does not redefine them. |
| U2's functions (`next_document_no`, `purchase_orders_guard`, `po_lines_guard`, `goods_receipt_post` and `_unpost`, `reorder_shortfalls`, `reorder_draft_po`, `notice_reorder_people`, `purchase_order_for_print`, `purchase_order_mail_to`) | U2's 0273 to 0278 | No clash: none shares a name with J6's five. |
| `vendors`, `vendors_kind_check` | J6's own column and check | No clash. U2 adds keys from its own tables (and `serials.vendor_id`) to `vendors`, but no column or check on it. |
| `project_milestones` and its guard | J1's | U2 does not touch them. |
| Foreign keys | — | J6 adds keys only on its own three tables, and changes no key on U2's or HR1's tables. |

**After the union:**
- `purposes.ts` had lost the closing `},` of J6's `qc_photo` rule before U2's `purchase_order_pdf`. I put it back.
- In the machine registry and its test, I put the two imports back in name order (`purchase-order` before `qc-inspection`).
- No line is doubled in the other files both sides changed: the journeys' seed and users, the activity details, the client namespaces, audit and contract values, the event catalogue, the schema index, the testing lists, `enum-sync`, `grants`, the command registry, the domain index, the reader-parity and agent-refusal tests.
- I searched every list for a key used twice and found none.
- The matrix fixture's offsets do not clash. HR1 uses 0xb0 to 0xbb and `id(0x0701)` to `0x0703`. U2 uses 0x90 to 0x94 (rule, order, line, receipt, receipt line) and 0xa0 for its `purchase_order_pdf` file. J6 uses 0xa0 to 0xa2 for a checklist, an inspection and a cost line. Each shared id names rows in different tables, as `main` already does.

**Fixed after a part ran, because the merge broke it:** the first `audit build jsbudget gitleaks` run failed only `jsbudget`, on `/price-master` at 249.3 kB against `main`'s 249 kB. I raised it to 250 kB under the 1 kB per share rule, with "Raised by 1 kB on 29-11-2026 for the shell's Checklists entry (J6) beside HR1's and U2's: measured 249.3 kB." (2bed32a7). `/admin/integrations` (243.6 of 244) and `/calling` (208.2 of 209) now fit within `main`'s raised budgets, so they were not raised. `js-budget.json` is a checks file; the owner's `checks-ok` was already due.

**`integrate.sh` in parts** (through `heavy.sh`, never the e2e step), on 46e6a2b2 for the first three parts and 2bed32a7 for the last:
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. Prettier found nothing.
- `unit`: `=== INTEGRATION PARTIAL (unit)`. contracts 347, db 170, domain 3176, web 1323 (1 skipped), field 31, tokens 146, ui 107, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 (1 skipped).
- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 73 files, 2247 passed; domain 124 files, 1750 passed; web 44 files, 515 passed. `db:verify`: every migration is applied as it is on disk.
- `audit build jsbudget gitleaks`: first `=== INTEGRATION FAILED` (`jsbudget` only, above), then, after the fix, `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. The audit found nothing new (3 moderate, already ignored). The build passed, every page is within its budget (83 pages), and gitleaks scanned 38 commits and found no leaks. Measured against their budgets: `/price-master` 249.3 of 250, `/catalogue` 247.8 of 248, `/admin/integrations` 243.6 of 244, the project page 232.5 of 242, `/settings/checklists` 209.6 of 219, `/calling` 208.2 of 209, `/home` 192.0 of 195.

**Journeys and Linux baselines** (`e2e:snap`, one project at a time, each run on a fresh slot database from `fresh-db.sh shakti-pg-j6-qc-costs 54331`):

| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 265 passed; no picture written | 265 passed, nothing written |
| desktop-dark | 251 passed, 14 skipped; no picture written | 251 passed, 14 skipped, nothing written |
| phone | 251 passed, 14 skipped; no picture written | 251 passed, 14 skipped, nothing written |

No picture is new or changed, so there is no picture commit in this round. The HR1 prep's baselines (8f2ff2c7, 9afd6c3f, dde39f60) still match on U2's `main`. U2's own journeys and pictures (`purchase-orders.spec.ts`) pass beside J6's Checklists entry, and `qc-costs.spec.ts` passes on all three projects.

### Integration prep after J5 (29-11-2026, cloud VM, seat worktree `j6-qc-costs`, slot 2: Postgres 54332, app 3032; `integrate.sh` on 54340)
`main` at e09d6aa8 (#312 F2, #314 TC2, #316 the four-part lint, #315 J5) taken in by the merge commit af38bd71, as [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice) says, over the U2 prep (d2b14be1). J6's question 1 is still with the owner, so the branch keeps its answer as it was.
- **Helpers:** `merge-union.py` ran on the plain lists (audit, contract values, the projects contracts' index, the schema index, the matrix fixture, the testing lists, `enum-sync`, `grants`, the command and machine registries, the domain index, the reader-parity and agent-refusal tests), and I read every hunk by hand. `merge-json.py` ran on `en.json` and found no key changed on both sides; `merge-copylint.py` took the copy-lint config.
- **By hand:**
  - `e2e/setup/seed.ts`: the union would have cut J6's `ensureQcJourneys({ … })` call, since both sides' calls share their closing `});`. I wrote both calls out whole, J6's then J5's.
  - `client-namespaces.ts`: `/projects` takes both sides' namespaces, `['common', 'files', 'projects', 'schedule']`, in one key.
  - DATABASE: both sides' definer, guard and index rows are kept. J6's three Built tables and J5's four Built tables replace both Planned rows (`checklists, qc_inspections` and `schedule_slots`).
  - SECURITY: J6's section, then J5's.
- **From `main`:** the eleven pictures both sides had changed, `docs/data/` and the machine readme (then generated again), and `js-budget.json`, with J6's two lines put back on it: the project page at 242 kB and `/settings/checklists` at 219 kB.
- **Then:** `pnpm install --offline --frozen-lockfile`, `renumber-migrations.mjs origin/main d2b14be1`, `pnpm db:generate` "No schema changes, nothing to migrate", `pnpm db:docs` and `machines:docs`.
- A typecheck right after the merge passed (12 of 12 tasks).

**Migrations:** J6's two now come after J5's 0287, with journal times after it: 0281 → 0288 `j6_qc_costs`, 0282 → 0289 `j6_qc_costs_rls`. Their SQL is unchanged from the U2 prep. In DATABASE, the J6 rows now cite the new numbers (8 lines; F2's rows keep 0281 and 0282); the code cites none.

**Every redefinition, against `main`'s latest:**

| Object | `main`'s latest | Result |
|---|---|---|
| `app.file_purpose_grant()` | U2's 0280; F2, TC2 and J5 do not redefine it | No clash. A diff of J6's 0289 against 0280 shows only the two added `qc_photo` lines. |
| `files_purpose_check` | U2's 0279 (has `qc_photo`) | J6 does not redefine it. |
| `app.platform_only_permissions()` | TC2's 0284 (U2's 24 keys plus `tally.connector.sync`) | J6 does not redefine it. |
| The notification and activity type checks, `app.next_document_no()`, `roles_key_check` (TC2's 0283) | U2, TC2 | J6 redefines none of them. |
| F2's, TC2's and J5's functions and triggers (`customer_sites_stamp_fields`, `sync_project_sites`, the `tally_*` definers, `crews_guard`, `crew_members_guard`, `unavailability_guard`, `schedule_slots_guard`, `schedule_busy`, `schedule_site_points`) | 0282 to 0287 | No clash: none shares a name with J6's five. |
| `project_milestones` | J1's | J5 adds only a key from `schedule_slots` to it, and reads it in its guard. J5 changes no column or trigger on it, so J6's `project_milestones_qc_guard` stands. |
| `vendors`, `vendors_kind_check` | J6's own | Nothing in 0281 to 0287 touches `vendors`. |
| Foreign keys | — | J6 adds keys only on its own three tables, and changes no key on F2's, TC2's or J5's tables. |

**After the union:**
- I compared every line each side added since the last merge with the merged files, for the 24 code and list files both sides changed. None was lost apart from the two merged by hand above, and none is doubled.
- `en.json` holds every key of both sides; its one changed value, `adminRoles.permissions.finance_read`, is `main`'s. The copy-lint button pattern holds both sides' keys.
- The matrix fixture's offsets do not clash. TC2 uses 0xc0 to 0xc6 and `id(0x0801)`. J5 uses 0xa0 to 0xa3 (crew, member, visit, time away), with its visit on J1's project 0x90 and step 0x92. J6 uses 0xa0 to 0xa2 on its own tables. Each shared id names rows in different tables.

**Fixed after a part ran, because the merge broke it:** the first `audit build jsbudget gitleaks` run failed only `jsbudget`, on three pages a little over `main`'s budgets: `/price-master` 251.2 of 251, `/catalogue` 249.1 of 249, `/inventory/serials/[id]` 242.3 of 242. Each fits on `main`; together with J6's Checklists entry, the shared shell goes over. Following the 1 kB per share rule, I raised them to 252, 250 and 243 kB, each with "Raised by 1 kB on 29-11-2026 for the shell's Checklists entry (J6) beside …" and its measurement (1c7ff378). `js-budget.json` is a checks file; the owner's `checks-ok` was already due.

**`integrate.sh` in parts** (through `heavy.sh`, never the e2e step), on af38bd71 for the first three parts and 1c7ff378 for the last:
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. This ran the four-part lint of #316; Prettier found nothing.
- `unit`: `=== INTEGRATION PARTIAL (unit)`. contracts 347, db 171, domain 3274, web 1348 (1 skipped), field 52, tokens 146, ui 107, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 (1 skipped).
- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 75 files, 2417 passed; domain 126 files, 1800 passed; web 47 files, 550 passed. `db:verify`: every migration is applied as it is on disk.
- `audit build jsbudget gitleaks`: first `=== INTEGRATION FAILED` (`jsbudget` only, above), then, after the fix, `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. The audit found nothing new (3 moderate, already ignored). The build passed, every page is within its budget (86 pages), and gitleaks scanned 40 commits and found no leaks. The project page measures 233.5 of 242 and `/settings/checklists` 210.6 of 219.

**Journeys and Linux baselines** (`e2e:snap`, one project at a time, each run on a fresh slot database from `fresh-db.sh shakti-pg-j6-qc-costs 54332`):

| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 272 passed; 7 pictures written | 272 passed, nothing written; committed 76873790 |
| desktop-dark | 257 passed, 15 skipped; 7 pictures written | 257 passed, 15 skipped, nothing written; committed 4e0e0e5f |
| phone | 257 passed, 15 skipped; 2 pictures written | 257 passed, 15 skipped, nothing written; committed e5afcc79 |

What the pictures show (I opened or measured each one):
- **The menu (desktop, 6 a project):** `design`, `admin-agents`, `integration-health`, `settings-pipelines`, `checklists` and `qc-waiting` change only because the Executive's menu mask grew by J6's Checklists entry (8,1768 to 231,1802 on the full pages), on top of `main`'s pictures with TC2's and J5's entries.
  - Three also carry anti-aliasing differences: light `settings-pipelines` (190 pixels) and light `checklists` (27 pixels), both at most 1 level apart, and dark `settings-pipelines` (29 pixels, at most 2).
- **Home (all three projects):** `home-executive` shows the Quality checklists card after Project steps. The cards after it move along, so the page is 108 pixels taller on desktop (2530 → 2638) and 110 on phone (6100 → 6210).
- **J5's phone `schedule-visit-clash`:** the dialog reads the same. Only the magenta masks over it moved, and the picture is one pixel shorter (957 → 956). The picture is taken of the dialog alone, but the masks of the board behind it show through. Behind it, the queue of projects waiting for a visit now holds J6's QC journey project as well, which shifts those masked rows. It was the same on the fresh database of the verify run. This is a fragility in J5's picture for the lead to know of, not a J6 change.

`qc-costs.spec.ts` and J5's `schedule.spec.ts` pass on all three projects.

### Integration prep after R3 (30-11-2026, cloud VM, seat worktree `j6-qc-costs`, slot 2: Postgres 54332, app 3032; `integrate.sh` on 54340)
`main` at 4534c16e (#317 R3, with #318, #323, #324 and #326 before it) taken in by the merge commit 2d01d60e, as [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice) says, over the cost-write round (4e230198). `main` has since taken #328, which this prep does not hold.
- **The merge:** no code conflicted, so `merge-union.py` had nothing to resolve. `merge-json.py` ran on `en.json` and found no key changed on both sides; `merge-copylint.py` took the copy-lint config.
- **From `main`:** the three `home-executive` pictures, `docs/data/` (then generated again) and `js-budget.json`, with J6's two lines put back on it: the project page at 242 kB and `/settings/checklists` at 219 kB. `main`'s raises (`/price-master` 252, `/catalogue` 250, `/inventory/serials/[id]` 243) are kept.
- **Then:** `pnpm install --offline --frozen-lockfile`, which installed #318's bumped packages from the store; `renumber-migrations.mjs origin/main 4e230198`; `pnpm db:generate` "No schema changes, nothing to migrate"; `pnpm db:docs` and `machines:docs`.
- A typecheck right after the merge passed (12 of 12 tasks).

**Migrations:** J6's three now come after R3's 0291, with journal times after it: 0288 → 0292 `j6_qc_costs`, 0289 → 0293 `j6_qc_costs_rls`, 0290 → 0294 `j6_cost_write`. Their SQL is unchanged. 0294 still drops and recreates the insert policy 0293 makes, and nothing between them touches `project_cost_lines`. In DATABASE, the J6 rows now cite the new numbers (8 lines; R3's rows keep 0288 to 0291); the code cites none.

**Every redefinition, against `main`'s latest:**

| Object | `main`'s latest | Result |
|---|---|---|
| `app.file_purpose_grant()` | U2's 0280; R3 does not redefine it | No clash. A diff of J6's 0293 against 0280 shows only the two added `qc_photo` lines. |
| `files_purpose_check` | U2's 0279 (has `qc_photo`) | J6 does not redefine it, and R3 adds no file purpose. |
| `app.next_document_no()`, `document_sequences_doc_type_check` | R3's 0289 and 0288 (the warranty claim series) | J6 redefines neither. |
| `app.platform_only_permissions()` | TC2's 0284 | Neither R3 nor J6 redefines it. |
| The notification and activity type checks | U2 | Neither R3 nor J6 redefines them. |
| R3's import checks (`import_jobs_kind_check`, `import_mapping_templates_kind_check`, `import_rows_created_type_check`) | R3's 0288 | J6 touches no import table. |
| R3's functions (`warranty_claims_guard`, `warranty_claim_record_credit`, `warranty_claim_record_cost`, `installed_base_add`, `installed_base_remove`) | 0289 to 0291 | No clash: none shares a name with J6's five. |
| `vendors` | J6's `kind` column and check | R3 adds only a key from `warranty_claims` to `vendors`, and no column or check. |
| `project_milestones`, `project_cost_lines` | J1's, J6's | R3 touches neither. |

**After the merge:**
- I compared every line each side added since the last merge with the merged files, for the 20 code and list files both sides changed. None is lost or doubled. The repeated `projects: {` in `e2e/support/users.ts` belongs to two different objects (`WARRANTY_JOURNEY`, `QC_JOURNEY`), and the repeated `'rejected'` in `contract-values.ts` sits in two different state lists.
- The matrix fixture's offsets do not clash: R3 adds `per(e, 0x83)` (a warranty claim), which J6 does not use.

**Fixed after a part ran, because the merge broke it:** the first `audit build jsbudget gitleaks` run failed only `jsbudget`, on four pages a little over `main`'s budgets: `/inventory/hubs` 247.2 of 247, `/admin/integrations` 245.2 of 245, `/inventory/serials/[id]` 243.0 of 243, `/admin/activity` 241.1 of 241. Each fits on `main`; with J6's Checklists entry beside R3's Warranty claims entry, the shared shell goes over. Following the 1 kB per share rule, I raised them to 248, 246, 244 and 242 kB, each with "Raised by 1 kB on 30-11-2026 for the shell's Checklists entry (J6) beside R3's: measured …" (b71fd9a5). `js-budget.json` is a checks file; the owner's `checks-ok` was already due.

**A test that failed twice and then passed (not the merge's):** the first two `security dbverify` runs failed one web test. `outbox-replay.test.ts` "sends a replayed event under a new deduplication id each time, so the queue delivers it again" failed at line 103, `expect(sentUnder(id)).toEqual([id])`, receiving `[]`: the publisher sent no batch with the event the test had just written. db and domain passed in both (2450 and 1826).
- The file passed alone twice on the slot database, and after the db and domain suites had left 745 events pending.
- The whole web suite passed on the slot (47 files, 550 tests), and so did a full `pnpm test:security` on the slot.
- The 42 web files that ran before it in the failed order left 2 due events. So no backlog explains it, and the web files run one at a time (`fileParallelism: false`).
- In the two failed runs, vitest's cached order put it 43rd, after five files that ran later in the cost-write round: `lead-anonymise`, `outbox-event-route`, `quote-expiry`, `ready` and `tally-alerts`.
- J6 changes no web test, no worker and no outbox code.
- The third `integrate.sh` run, with the file 41st, passed. The test depends on what ran before it in a way I could not pin down; I leave it to the lead.

**`integrate.sh` in parts** (through `heavy.sh`, never the e2e step), on 2d01d60e for the first three parts and b71fd9a5 for the last:
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. Prettier found nothing.
- `unit`: `=== INTEGRATION PARTIAL (unit)`. contracts 347, db 172, domain 3300, web 1353 (1 skipped), field 52, tokens 146, ui 107, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 (1 skipped).
- `security dbverify`: `=== INTEGRATION FAILED` twice (the web test above), then `=== INTEGRATION PARTIAL (security dbverify)`. db 76 files, 2450 passed; domain 129 files, 1826 passed; web 47 files, 550 passed. `db:verify`: every migration is applied as it is on disk.
- `audit build jsbudget gitleaks`: first `=== INTEGRATION FAILED` (`jsbudget` only, above), then, after the fix, `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. The audit found nothing new (3 moderate, already ignored). The build passed, every page is within its budget (88 pages), and gitleaks scanned 44 commits and found no leaks. The project page measures 233.7 of 242 and `/settings/checklists` 210.8 of 219.

**Journeys and Linux baselines** (`e2e:snap`, one project at a time, each run on a fresh slot database from `fresh-db.sh shakti-pg-j6-qc-costs 54332`):

| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 277 passed; 6 pictures written | 277 passed, nothing written; committed 65f63d59 |
| desktop-dark | 262 passed, 15 skipped; 6 pictures written | 262 passed, 15 skipped, nothing written; committed e04b8e1f |
| phone | 262 passed, 15 skipped; 1 picture written | 262 passed, 15 skipped, nothing written; committed 5eadaeb4 |

What the pictures show (I opened or measured each one):
- **The menu (desktop, 5 a project):** `design`, `admin-agents`, `integration-health`, `settings-pipelines` and `qc-waiting` change only because the Executive's menu mask grew by J6's Checklists entry (8,1802 to 231,1836 on the full pages), on top of `main`'s pictures with R3's Warranty claims entry. Dark `settings-pipelines` also carries anti-aliasing differences (102 pixels, at most 2 levels apart).
- **Home (all three projects):** `home-executive` shows the Quality checklists card after Project steps, and the cards after it move along. The desktop page is 20 pixels taller (2618 → 2638), as the card fills the gap R3's card had left in the last row; the phone page is 110 taller (6210 → 6320).

`qc-costs.spec.ts`, with its cost case run as Accounts, passes on all three projects, as do R3's journeys.

### Integration prep after 339 (01-12-2026, cloud VM, seat worktree `j6-qc-costs`, Postgres 54331, app 3031; `integrate.sh` on 54340)
`main` at 06d9c373 (#339, with J3 #329, #330, #331, LT1 #333, #334, FN3 #335, #336 and DR1 #338 since the prep after R3) taken in by the merge commit 4d520a11, as [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice) says, over the prep after R3 (60cd9ef9). FN4 #337 had not merged.
- **The merge:** four code lists conflicted (`schema/index.ts`, `command/registry.ts`, `activity-details.tsx`, `screens/audit.ts`); `merge-union.py` joined each as a plain union (J6's block, then FN3's), and I read every hunk. `merge-json.py` found no key changed on both sides of `en.json`; `merge-copylint.py` took the copy-lint config (333 button keys, none twice).
- **From `main`:** the eleven pictures both sides changed, `docs/data/`, the migration journal and snapshots, and `js-budget.json`, with J6's two lines put back: the project page at 242 kB and `/settings/checklists` at 219 kB. `main`'s raises for J3 and FN3 (`/admin/activity` 242, `/admin/integrations` 246, `/inventory/hubs` 248, `/inventory/serials/[id]` 244, the `/leads` document 47) are kept as they are.
- **Then:** `pnpm install --offline --frozen-lockfile` (nothing to install); `renumber-migrations.mjs origin/main 60cd9ef9`; `pnpm db:generate` "No schema changes, nothing to migrate"; `pnpm db:docs` and `machines:docs`. `.env.example` gained no key on `main`.
- A typecheck right after the merge passed (12 of 12 tasks).

**Migrations:** J6's three now come after #339's 0299, with journal times after it: 0292 → 0300 `j6_qc_costs`, 0293 → 0301 `j6_qc_costs_rls`, 0294 → 0302 `j6_cost_write`. Their SQL is as written, except the one line below in 0301. In DATABASE, the J6 rows now cite the new numbers (8 lines; J3's rows keep 0292 to 0294); the code cites none.

**Every redefinition, against `main`'s latest:**

| Object | `main`'s latest | Result |
|---|---|---|
| `app.file_purpose_grant()` | J3's 0293 (adds `customer_document`'s writer, `documents.write:own`; no reader, as the file is read with its document) | **Clash, fixed** (76dfb99c): J6's 0301 was written from U2's 0280, so, now after J3, it would have dropped `customer_document`. 0301 now carries J3's line; a diff against 0293 shows only J6's two `qc_photo` lines. |
| `files_purpose_check` | U2's 0279 (has `qc_photo` and `customer_document`) | J6 does not redefine it; J3, FN3 and #339 add no purpose. |
| `app.platform_only_permissions()`, `app.role_may_hold()` | FN3's 0296 adds `finance.reminders.process` | J6 redefines neither. |
| `app.next_document_no()`, `document_sequences_doc_type_check` | R3's | Neither J6 nor anything since R3 redefines them. |
| The notification and activity type checks | U2's | J6 does not redefine them. |
| `vendors` | J6's `kind` column and check | `main` adds no column, check or key on `vendors` since R3. |
| `project_milestones`, `projects` | J1's; J3's 0293 redefines `app.project_missing_documents()` and 0294 adds a key from `documents` to `projects` | No clash: J6's guard is its own trigger (`project_milestones_qc_guard`) and its keys to `projects (id, entity_id)` are J1's composite key. None of J6's five functions shares a name with `main`'s. |
| The matrix fixture's offsets | J3 and FN3 add rows (`0xc0` for a payment reminder) | J6's `0xa0` to `0xa2` are on its own three tables only; each table's ids stay distinct. |

**The shared lists:** no key twice in `BOS_PREFIXES`, any `CLIENT_SCOPES` scope, the file purposes, the testing lists or `nav.ts`. One clash the markers did not show: J3 and J6 both name the audit field `stepKey` (J3 as `documentStep`, J6 as `text`), and the union listed it twice, which `audit.test.ts` refused (2 tests). Fixed in 5ae76f62: one `stepKey`, J3's, whose `documentStep` shows a step of either project flow by its name and any other key in plain words, so a checklist's step reads as the step's name rather than its key. J6's tests use fixed ids (no random hex in text) and no phone or GSTIN, so #334's and #336's helpers do not apply.

**`integrate.sh` in parts** (through `heavy.sh`, never the e2e step):
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)` on 76dfb99c, and again on c7c9cb08 after the fixes. Prettier found nothing.
- `unit`: `=== INTEGRATION FAILED` on 76dfb99c (`audit.test.ts`, the `stepKey` above), then `=== INTEGRATION PARTIAL (unit)` on 5ae76f62. contracts 349, db 189, domain 3306, web 1373 (1 skipped), field 52, tokens 146, ui 107, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 (1 skipped).
- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)` on 5ae76f62, first time. db 78 files, 2514 passed; domain 132 files, 1870 passed; web 49 files, 569 passed (2 skipped). `db:verify`: every migration is applied as it is on disk.
- `audit build jsbudget gitleaks`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)` on 5ae76f62. The build passed, every page was within its budget (90 pages), gitleaks found no leaks (47 commits). `/calling` measured 208.9 kB of 209, within 0.1 kB, so I raised it by 1 kB to 210 in the file's pattern (c7c9cb08). The project page measures 234.0 of 242 and `/settings/checklists` 211.1 of 219.
- The same part again on c7c9cb08, after a container restart: `=== INTEGRATION FAILED`, on `audit` alone. `pnpm audit --audit-level=moderate` now reports a new advisory, GHSA-qxr8-q827-836c (moderate, `glob` 13.0.5 to 14.0.5, fixed in 14.0.6, by way of the field app's `expo` → `jest` chain; "1 vulnerabilities found, Severity: 1 moderate, 3 ignored"). It was published between the two runs (02:07 passed, 03:51 failed). The branch's `pnpm-lock.yaml` and every `package.json` are identical to `main`'s, so `main` fails the same audit: it is not the merge's and not J6's, and I left it for the lead (an ignore with its reason, or a bump on `main`). In that run the build, `jsbudget` (every page within its budget, 90 pages, `/calling` 208.9 of 210) and gitleaks (48 commits, no leaks) passed.

**The outbox replay test:** with #327 and #330 on `main`, `outbox-replay.test.ts` passed in the first `security dbverify` run, 42nd of the 49 web files; it did not fail this time.

**Journeys and Linux baselines** (`e2e:snap`, one project at a time, each run on a fresh slot database from `fresh-db.sh shakti-pg-j6-qc-costs 54331`, on the build of c7c9cb08):

| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 284 passed, 1 skipped; 5 pictures written | 284 passed, 1 skipped, nothing written; committed 0d9585e8 |
| desktop-dark | 269 passed, 16 skipped; 5 pictures written | 269 passed, 16 skipped, nothing written; committed 350c4662 |
| phone | 269 passed, 16 skipped; 1 picture written | 269 passed, 16 skipped, nothing written; committed dd0e3432 |

An earlier desktop-light update run was stopped by the container's restart before it wrote anything; the table's runs all came after it, each on a fresh database.

What the pictures show (I opened or measured each one against `main`'s):
- **The menu (desktop, 4 a project):** `design`, `admin-agents`, `integration-health` and `settings-pipelines` change only because the Executive's menu mask grew by J6's Checklists entry (8,1870 to 231,1904, 34 pixels taller), on top of `main`'s pictures with J3's Document requirements and FN3's entries. Light `admin-agents` also carries 57 pixels of anti-aliasing on its three buttons' labels, alike to the eye. J6's own `qc-waiting` did not change.
- **Home (all three projects):** `home-executive` shows the Quality checklists card after Project steps, and the cards after it move along. On desktop, J3's card had filled the last row, so Design preview opens a new row and the page is 108 pixels taller (2638 → 2746); the phone page is 110 taller (6430 → 6540).

`qc-costs.spec.ts` (its four journeys) passes on all three projects, as do J3's and FN3's journeys.

### Integration prep after D2 (01-12-2026, cloud VM, seat worktree `j6-qc-costs`, Postgres 54331, app 3031; `integrate.sh` on 54340)
`main` at c17dedb5 (#347 D2, with #340 and #341 (the audit advisories), FN4 #337, H3 #343 and the documents #344 to #346 since the prep after 339) taken in by the merge commit 1e5abcfd, as [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice) says, over the blocked prep (27dcd1ef). #340 answers that prep's block: `main`'s audit now ignores GHSA-qxr8-q827-836c, and the audit step passes.
- **The merge:** nine code lists conflicted (`contract-values.ts`, `schema/index.ts`, `testing/index.ts`, `enum-sync.test.ts`, `grants.test.ts`, `command/registry.ts`, `domain/src/index.ts`, `state-machines/registry.ts`, `agent-refusals.test.ts`); `merge-union.py` joined each as a plain union (J6's block, then `main`'s) and I read every hunk. `merge-json.py` found no key changed on both sides of `en.json`; `merge-copylint.py` took the copy-lint config (351 button keys, none twice).
- **From `main`:** the twelve pictures both sides changed, `docs/data/`, `docs/state-machines/readme.md`, the migration journal and snapshots, and `js-budget.json`, with J6's two lines put back: the project page at 242 kB (it measures 234.4, over `main`'s 233) and `/settings/checklists` at 219 kB (a page of J6's own). J6's earlier 1 kB raise of `/calling` is dropped: `main` has its own 210, and the page measures 209.1.
- **Then:** `pnpm install --offline --frozen-lockfile`; `renumber-migrations.mjs origin/main 27dcd1ef`; `pnpm db:generate` "No schema changes, nothing to migrate"; `pnpm db:docs` and `machines:docs`. `.env` has every key of `.env.example`, each database URL on 54331.
- A typecheck right after the merge passed (12 of 12 tasks).

**Migrations:** J6's three now come after D2's 0316, with journal times after it: 0300 → 0317 `j6_qc_costs`, 0301 → 0318 `j6_qc_costs_rls`, 0302 → 0319 `j6_cost_write`. Their SQL is as written, except the two lines below in 0318. In DATABASE, the J6 rows now cite the new numbers (8 lines; FN4's and H3's rows keep 0300 to 0302); the code cites none.

**Every redefinition, against `main`'s latest** (with the watch list of `seats/lead-handover.md`):

| Object | `main`'s latest | Result |
|---|---|---|
| `app.file_purpose_grant()` | D2's 0306 (adds `arrival_photo`, written with `inventory.dispatch.write:entity`, and `challan_pdf`, written with `files.process:entity`, both read with `inventory.stock.read`) | **Clash, fixed** (in the merge commit 1e5abcfd): J6's 0318 was written from J3's 0293, so, now after D2, it would have dropped both of D2's purposes. 0318 now carries D2's four lines; a diff against 0306 shows only J6's two `qc_photo` lines. `packages/domain/src/files/purposes.ts` holds all three purposes. |
| `files_purpose_check` | D2's 0305 (has `qc_photo`, `arrival_photo` and `challan_pdf`) | J6 does not redefine it. |
| `app.whatsapp_milestone_subject()`, `app.whatsapp_queue_milestone()` | D2's 0309 and 0310 | J6 redefines neither. |
| `app.platform_only_permissions()`, `app.role_may_hold()` | D2's 0310; 0223 | J6 redefines neither. |
| `app.next_document_no()`, `document_sequences_doc_type_check`, the notification and activity type checks, `app.stock_move()` | `main`'s | J6 redefines none of them. |
| `vendors` | J6's `kind` column, `vendors_kind_check` and `grant update (kind)` | No migration of `main` after R3's 0288 touches `vendors`. |
| `project_milestones`, `projects`, `project_cost_lines` | J1's, J5's; J6's | No migration of FN4, H3 or D2 touches them. J6's five functions (`qc_step_clear`, `project_qc_signed_off`, `project_milestones_qc_guard`, `qc_inspections_guard`, `project_cost_lines_guard`) share no name with `main`'s. |
| The matrix fixture's offsets | FN4, H3 and D2 add rows on their own tables | J6's `0xa0` to `0xa2` are on its own three tables only; each table's ids stay distinct. |

**The shared lists:** no key twice in `ENTITY_TABLES` and the other testing lists, `FILE_PURPOSES`, the state machines, `BOS_PREFIXES` (28), `CLIENT_SCOPES` (31 scopes), `nav.ts` (ids and links), the journey users (keys and emails) or the copy-lint button keys (351); the command registry, the event catalogue and the audit fields are checked by typecheck and the unit tests, which pass.

**Fixed after a part ran, because the merge broke it:**
- The first `unit` run failed one db test, `data-docs.test.ts` ("match the latest snapshot, the migrations and 05-database.md"): I had moved DATABASE's citations after `pnpm db:docs`. `db:docs` again (6df6fd01).
- The first `audit build jsbudget gitleaks` run failed only `jsbudget`: `/inventory/stock/[entityId]/[itemId]` 251.2 of 251, `/inventory/serials/[id]` 244.2 of 244 and `/imports/new` 205.1 of 205. Each fits on `main`; with J6's Checklists entry beside H3's, FN4's and D2's entries, the shared shell goes over. I raised them by 1 kB each, and `/inventory/hubs` (248.0 of 248, at its budget) too, each with "Raised by 1 kB on 01-12-2026 for the shell's Checklists entry (J6) beside the menu entries of H3, FN4 and D2: measured …" (1ac61548). `js-budget.json` is a checks file; the owner's `checks-ok` was already due.

**Two tests that failed at midnight in India (not the merge's):** the first `security dbverify` run failed two domain tests in `orders.test.ts`, "the referral commission (CRM-09)": "records a commission only for the rule in force …" (`expected the statement to fail`, line 990) and "uses no rule that is not in force on the confirmation date" (an accrual of 900.00 on the rule dated `tomorrow()`, line 1035). The suite reached them at about 18:30 UTC, 00:00 IST on 02-12-2026: the fixture's rule for tomorrow, made a few minutes before midnight IST, was in force by the time the order was confirmed. J6 touches neither the test nor commissions. The same part, run again from 18:40 UTC, passed.

**`integrate.sh` in parts** (through `heavy.sh`, never the e2e step):
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)` on 1e5abcfd. Prettier found nothing.
- `unit`: `=== INTEGRATION FAILED` on 1e5abcfd (`data-docs.test.ts`, above), then `=== INTEGRATION PARTIAL (unit)` on 6df6fd01. contracts 349, db 191, domain 3399, web 1393 (1 skipped), field 52, tokens 146, ui 107, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 (1 skipped).
- `security dbverify`: `=== INTEGRATION FAILED` on 6df6fd01 (the midnight tests above; db had passed, 2594), then `=== INTEGRATION PARTIAL (security dbverify)` on 6df6fd01. db 81 files, 2594 passed; domain 135 files, 1927 passed; web 49 files, 569 passed (2 skipped). `db:verify`: every migration is applied as it is on disk.
- `audit build jsbudget gitleaks`: `=== INTEGRATION FAILED` on 6df6fd01 (`jsbudget` only, above), then `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)` on 1ac61548. The audit found nothing new (4 moderate, all ignored), the build passed, every page is within its budget (98 pages) and gitleaks found no leaks (52 commits). The project page measures 234.4 of 242 and `/settings/checklists` 211.7 of 219.

**Journeys and Linux baselines** (`e2e:snap`, one project at a time, each run on a fresh slot database from `fresh-db.sh shakti-pg-j6-qc-costs 54331`, on the build of 1ac61548):

| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 294 passed, 1 skipped; 8 pictures written | 294 passed, 1 skipped, nothing written; committed 218763a2 |
| desktop-dark | 279 passed, 16 skipped; 8 pictures written | 279 passed, 16 skipped, nothing written; committed a0ad1f85 |
| phone | 279 passed, 16 skipped; 2 pictures written | 279 passed, 16 skipped, nothing written; committed 3c5fff45 |

What the pictures show (I opened or measured each one against `main`'s):
- **The menu (desktop, 6 a project):** `design`, `admin-agents`, `integration-health`, `stock-hubs` and `settings-pipelines` change only because the Executive's menu mask grew by J6's Checklists entry (8,1972 to 230,2005, 34 pixels taller), on top of `main`'s pictures with H3's, FN4's and D2's entries; J6's own `qc-waiting` changes only because the Project Manager's menu mask grew the same way (8,680 to 230,747), its tab and check as before. Light `admin-agents` also carries 57 pixels of anti-aliasing on its three buttons' labels, alike to the eye.
- **Roles (all three projects):** `roles` counts 81 permissions for the Executive (80 on `main`) and 30 for Accounts (29): J6's `projects.cost.write`, which both hold.
- **Home (all three projects):** `home-executive` shows the Quality checklists card after Project steps, and the cards after it move along: Design preview opens a new row on desktop, and the page is 108 pixels taller (2746 → 2854); the phone page is 110 taller (6780 → 6890).

`qc-costs.spec.ts` (its four journeys) passes on all three projects, as do D2's, H3's and FN4's journeys.

### Integration ahead-prep after FN5 (02-12-2026, cloud VM, an agent of the lead session, worktree `/home/user/shakti-wt/j6-qc-costs`, branch `prep/j6-qc-costs`, Postgres 54331, app 3031; `integrate.sh` on 54340): prepped
**Verdict: prepped.** Every `integrate.sh` part ends INTEGRATION PARTIAL, and all three projects' journeys pass in the verify run with nothing written. The merge broke three things, each fixed: J6's `app.file_purpose_grant()` would have dropped F4's two purposes, three shared pages' script budgets and the `/leads` document budget.

**Merges** ([slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice), premerge `3ec4b7808`, the prep after D2):
1. `origin/main` at `7e0c3bd86` (#349 F4, #350), by the merge commit `5d855fe8b`.
   - Code lists (`merge-union.py`, a plain union, J6's block then `main`'s; every hunk read): `contract-values.ts`, `schema/index.ts`, `command/registry.ts`, `state-machines/registry.ts`, `agent-refusals.test.ts`.
   - `en.json` (`merge-json.py`): no key changed on both sides. `copy-lint.config.json` (`merge-copylint.py`).
   - `05-database.md` by hand: J6's `qc_photo` line and F4's `attendance_selfie` and `expense_receipt` line both kept.
   - From `main`: the six pictures both sides changed, `docs/data/`, the journal and snapshots 0317 to 0319, and `js-budget.json`, with J6's own two lines put back (the project page at 242 kB, `/settings/checklists` at 219 kB). J6's four shared-page raises of 01-12-2026 are dropped: F4 raised `/inventory/hubs`, `/inventory/serials/[id]`, `/inventory/stock/[entityId]/[itemId]` and `/imports/new` to the same sizes; `/admin/integrations` takes `main`'s 247 (J6's branch had 246).
   - `pnpm install --offline --frozen-lockfile`.
2. `prep/fn5-expense-approval` at `b7d51e411` (AU1, TC3, J9 and FN5), by the merge commit `d1ad2bb12`.
   - Code lists (`merge-union.py`, after renaming the markers `>>>>>>> b7d51e411` to `>>>>>>> origin/main`; every hunk read): `e2e/setup/seed.ts` (J6's QC journeys, then FN5's expense approval journeys), `screens/audit.ts`, `events/catalogue.ts`, `schema/index.ts`, `enum-sync.test.ts`.
   - `en.json` (`merge-json.py`): no key changed on both sides. `copy-lint.config.json` (`merge-copylint.py`, marker renamed the same way): 380 button keys, none twice.
   - From FN5's prep: `docs/data/events.md` and two phone pictures (`project-page`, `schedule-visit-clash`). `js-budget.json` merged without a conflict: FN5's file with J6's two lines.
   - `pnpm install --offline --frozen-lockfile`, then `node tools/integration/renumber-migrations.mjs b7d51e411 3ec4b7808`; `pnpm db:generate` "No schema changes, nothing to migrate"; `pnpm db:docs` and `machines:docs`.
   - `.env` holds every key of `.env.example`, and every database URL stays on 54331.
   - A typecheck right after the merge passed (12 of 12 tasks).

**Migrations:** `0317_j6_qc_costs` → `0336`, `0318_j6_qc_costs_rls` → `0337`, `0319_j6_cost_write` → `0338`, after FN5's `0335_fn5_expense_guard_steps`.
- Journal times come after 0335's (1796170581880 + 1, 2 and 3 seconds); the snapshot chain 0333 to 0338 links (each `prevId` the one before's `id`).
- No stale `03xx_j6_*` file is left; the journal ends 0332 to 0335 (FN5), then 0336 to 0338 (J6).
- The SQL is as written, except 0337's `app.file_purpose_grant()` (below).
- `05-database.md` cites the new numbers in J6's eight lines (`app.project_qc_signed_off()`, the two definer rows, `qc_photo`, `vendors.kind`, `checklists`, `qc_inspections`, `project_cost_lines`); F4's and FN5's rows keep theirs. No code cites a number.

**Every redefinition, against the merged tree's latest:**

| Object | Latest before J6 | Result |
|---|---|---|
| `app.file_purpose_grant()` | F4's 0318 (adds `attendance_selfie`, written with `hr.attendance.record:own` and read with `hr.attendance.record`, and `expense_receipt`, written with `finance.expense.submit:own` and read with `finance.expense.submit`); AU1, TC3, J9 and FN5 leave it (FN5's 0333 says so) | **Clash, fixed** in `d1ad2bb12`: J6's 0337 was written from D2's 0306, so after F4 it would have dropped both of F4's purposes. 0337 now carries F4's four lines and names F4 in its comment; a diff against 0318's body shows only J6's two `qc_photo` lines. `purposes.ts` holds all three purposes. |
| `files_purpose_check` | F4's 0317 (has `qc_photo`, `attendance_selfie`, `expense_receipt`) | J6 does not redefine it. |
| `app.platform_only_permissions()`, `app.role_may_hold()` | J9's 0328 (after AU1's 0321 and TC3's 0325) | J6 redefines neither; `projects.cost.write` is a person's grant (Executive and Accounts). |
| The notice and activity type checks | AU1's 0322 | J6 redefines none. |
| `job_cost_entries` and its rules | FN5's 0332, 0333 | FN5's rules name no `project_cost_lines`, and J6 writes no `job_cost_entries`: no overlap. |
| `vendors`, `projects`, `project_milestones` | J6's `vendors.kind`; J9's `visit_offers` keys on `projects` and `project_milestones` | No migration of F4, AU1, TC3, J9 or FN5 touches `vendors`; J9 adds foreign keys from its own table only. J6's five functions share no name with theirs. |
| The matrix fixture's offsets | F4 and FN5 add rows on their own tables | J6's `0xa0` to `0xa2` are on its own three tables only. |

**The shared lists:** no key twice in the testing lists (`ENTITY_TABLES` 134, `SHARED_TABLES` 20 and the rest), `FILE_PURPOSES` (26), the state machines (25 in use), the command registry (347), the event catalogue (114), `BOS_PREFIXES` (29), `CLIENT_SCOPES` (32 scopes), `nav.ts` (59 ids and links), the journey projects' numbers or the copy-lint button keys (380). `screens/audit.ts` names `catalogue.pump_curve.set` in two of its maps, as `main` does.

**Fixed after a part ran, because the merge broke it:**
- The first `audit build jsbudget gitleaks` run failed only `jsbudget`: `/inventory/hubs` 249.1 of 249, `/admin/integrations` 247.1 of 247, `/inventory/serials/[id]` 245.3 of 245. Each fits on FN5's prep; with J6's Checklists entry beside the menu entries of F4, TC3 and FN5 the shared shell goes over. Each raised by 1 kB with its reason (`a0a3430b6`).
- The desktop-light update run failed one journey, `leads.spec.ts` "the leads list sends only the words its screen uses, within its weight (WEB-1)": "/leads sends 49.3 kB of HTML (gzip), over its document budget of 49 kB". J6's words and its Checklists entry beside F4's, TC3's and FN5's; the document budget raised to 50 kB with its reason (`4032764d4`). The verify runs pass it on all three projects.
- `js-budget.json` is a checks file, so the owner's `checks-ok` is due, as it was.

**`integrate.sh` in parts** (through `heavy.sh`, never the e2e step):
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)` on `d1ad2bb12`. Prettier found nothing.
- `unit`: `=== INTEGRATION PARTIAL (unit)` on `d1ad2bb12`. contracts 349, db 197, domain 3513, web 1410 (1 skipped), field 68, tokens 146, ui 107, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 (1 skipped).
- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)` on `d1ad2bb12`. db 86 files, 2734 passed; domain 140 files, 2061 passed; web 52 files, 595 passed (2 skipped). `db:verify`: "every migration is applied as it is on disk".
- `audit build jsbudget gitleaks`: `=== INTEGRATION FAILED` on `d1ad2bb12` (`jsbudget` only, above), then `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)` on `a0a3430b6`. The audit found nothing new (5 moderate, all ignored), the build passed, every page is within its budget (103 pages; the project page 235.6 of 242, `/settings/checklists` 212.8 of 219) and gitleaks found no leaks (201 commits).

**Journeys and Linux baselines** (`e2e:snap`, one project at a time, each run on a fresh slot database from `fresh-db.sh shakti-pg-j6-qc-costs 54331`):

| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 306 passed, 1 failed (the `/leads` document budget, fixed above), 1 skipped; 10 pictures written | 307 passed, 1 skipped, nothing written; committed `8f9ec3114` |
| desktop-dark | 291 passed, 17 skipped; 10 pictures written | 291 passed, 17 skipped, nothing written; committed `2cd54327b` |
| phone | 291 passed, 17 skipped; 6 pictures written | 291 passed, 17 skipped, nothing written; committed `33d22b721` |

What the pictures show (I opened or measured each one against FN5's prep, and J6's own against the prep after D2):
- **The menu (desktop, five a project):** `design`, `admin-agents`, `integration-health`, `stock-hubs` and `settings-pipelines` change only in the Executive's menu mask, 34 pixels taller (8,2074 to 231,2108) for J6's Checklists entry, on top of FN5's pictures.
- **J6's own (desktop):** `qc-engineer` changes only in the same menu band (8,340 to 231,374); `qc-waiting` is 14 pixels taller (800 → 814) because J9's "Book a visit for … on the visit schedule" link now sits above the tabs, with the same menu band. On phone `qc-waiting` shows the same link above the tabs.
- **Roles (all three projects):** `roles` counts 83 permissions for the Executive (82 on FN5's prep) and 31 for Accounts (30): J6's `projects.cost.write`.
- **Home (all three projects):** `home-executive` shows the Quality checklists card after Project steps; Design preview opens a new row on desktop, 108 pixels taller (2874 → 2982); the phone page is 110 taller (7110 → 7220).
- **Phone `project-page`** (J1's): J6's Quality checks tab beside Steps, under J9's link (FN5's picture had Steps alone).
- **J9's `visit-book-from-free-times`:** desktop (both themes) 35 pixels taller (872 → 907): the dialog is captured whole with its bottom padding, and the first suggested time is no longer drawn hovered; the words and the times are the same. Phone is 1 pixel shorter (1177 → 1176). J6 changes nothing in the visit dialog; the pictures were written fresh and each verify run passed them, so they hold on this tree. The cause (the page behind the dialog is longer with J6's menu entry and project tab) is my reading, not proven.
- **Phone `schedule-visit-clash`** (J5's): 1 pixel taller (1008 → 1009), the dialog's words the same; only the masked areas behind it moved.

`qc-costs.spec.ts` (its four journeys) passes on all three projects, as do the journeys of F4, AU1, TC3, J9 and FN5.

**Tree:** the pictures' commit `33d22b721` has the tree `546a207956b68d3789a9d4101b8e510d9ee7ce56`; the tree after this entry is in the commit "report: j6-qc-costs ahead-prepped" (`git rev-parse prep/j6-qc-costs^{tree}`).
