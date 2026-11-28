# J6 QC and labour cost lines (Phase 4, wave 2)

| | |
|---|---|
| Branch | `feat/j6-qc-costs` on GitHub, from `main` after J1 merged |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): cost data behind finance.cost.read, and the QC sign-off |
| Usage | briefed 28-11-2026; built on Opus 5.5 at high effort (seat's own account), early check, done and fixes 28-11-2026 |
| State | fixes |
| Next step | the lead reads the fix diff; the prep runs the journeys and makes the Linux baselines |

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
