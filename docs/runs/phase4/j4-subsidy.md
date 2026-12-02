# J4 PM Surya Ghar and subsidy gates (Phase 4, wave 2)

| | |
|---|---|
| Branch | `feat/j4-subsidy` on GitHub, from `main` `1f35b227` (J1 and J3 merged; last migration 0294) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): subsidy gates on a regulated scheme, the sanctioned load locked |
| Usage | briefed 28-11-2026, started 30-11-2026 (Opus 5.5 at high, the seat's own account) |
| State | prepped for integration against `main` `c17dedb5` (FN4 #337, H3 #343, D2 #347): migrations 0317 and 0318, every check part and the three projects' baselines green (01-12-2026) |
| Next step | the lead checks the merge and opens the pull request (it changes `js-budget.json`, so it waits for the owner's `checks-ok`) |

## Brief
Build [phase4 §7.1](../../03-roadmap-appendix/phase4.md#71-j4-pm-surya-ghar-and-subsidy-gates) as written, with question 3 (a) (portal and DISCOM steps entered by hand: no scraping, no portal API) and question 5 (a) (DCR serials are J8's; until then `material.delivered` checks the items' DCR flags). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). Points the design leaves to you, settled here:

1. **Tables:**
   - `subsidy_applications`: one per PM Surya Ghar project, holding the portal application number, the consumer number, the DISCOM, `sanctioned_load_kw` (locked once `feasibility.approved`, by a guard trigger and the command), and the dates the portal shows.
   - `subsidy_gates`: one row per gate of the flow, with its state by `subsidy-gate`, the submitter, the approver, and each rejection's reason kept in `subsidy_gate_events` (append-only), so the history of rejections stays.
   - Row security through the project (`app.project_is_mine()` for `own`), `projects.read` and `projects.write`. Approving needs `projects.gate.approve`.
2. **The machines** `project-surya-ghar` and `subsidy-gate` come into use (`MACHINES_IN_USE`), one command per event. J1 drafts a PM Surya Ghar project with no steps: J4 gives it its flow when the project is drafted or opened (J1's report names the hook; follow it).
   - `qc.signoff` needs `projects.qc.signoff`. When J6 is on `main`, read its signed-off inspection. Until then, the gate is approved by the signoff permission alone, recorded as a named follow-up for J6.
   - Each gate's documents come from J3's requirements (`app.project_missing_documents()` for the gate's step): a gate is submitted only when its mandatory documents are filed.
3. **Screens:** the project page's Subsidy tab (each gate with its documents, submit, approve or reject with a reason, and the history of rejections) and `/projects/subsidy` (the gates waiting per stage, per company). Journey: a Project Manager submits a gate, a GM rejects it with a reason, it is resubmitted and approved, and the sanctioned load cannot change after feasibility. With axe and snapshots.
4. **Acceptance:** PRJ-02's criteria, each through every path (UI, `/api/v1` if any, agent refusal).

**Early check (Tier A):** once the tables, the machines' commands, the locked load and their tests are committed, write a short report and push `report: j4-subsidy early check`, then stop.

Files owned: the subsidy tables and migrations; `packages/domain/src/commands/projects/subsidy*.ts` and their queries; the Subsidy tab; `/projects/subsidy`.

Do not touch: DCR/ALMM serial checks and the loan gate on dispatch (J8); DISCOM packs (J10).

Review checklist: the sanctioned load immutable after feasibility on every path; a rejection keeps its reason in the history; no gate submitted with a missing mandatory document; approve needs `projects.gate.approve` and never by the submitter.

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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: <slug> <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: <slug> blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0294 on 30-11-2026; FN3's 0295 and 0296 may land first). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (from 30-11-2026):** J4 and J7 on their own seats; the integration queue (FN3, FN4, H3, F4, J6, TC3, D2, TC4, J9, HP1, AU1, DP1) merges meanwhile, so `main` moves under you: touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 30-11-2026, seat (cloud VM, worktree `/home/user/shakti-wt/j4-subsidy`, Postgres 54331, app 3031): early check
Skills loaded: `add-table`, `add-command`. Opus 5.5 at high effort.

**Built (the layers below the screens):**
- **Tables** (`packages/db/src/schema/subsidy.ts`, migrations `0295_j4_subsidy.sql` generated and `0296_j4_subsidy_rls.sql` by hand):
  - `subsidy_applications`: one per PM Surya Ghar project (composite key to `projects`); `state` is the `project_surya_ghar` stage; the portal application number, consumer number, DISCOM, `sanctioned_load_kw` with `sanctioned_load_locked_at`, `load_enhancement_required`, the portal's dates (registered, feasibility approved, net meter installed, inspected, subsidy credited) and `cancel_reason`.
  - `subsidy_gates`: one per gated stage (`portal_registration`, `feasibility`, `net_metering`), state by `subsidy_gate`, the last submitter and time, the decider and time, the current rejection reason; a check refuses an approver equal to the submitter.
  - `subsidy_gate_events` (append-only): every move of a gate with its actor, time and a rejection's reason, written only by the trigger `app.subsidy_gates_history()`.
- **Row security:** all three read with the project (`projects.read` for the company, or `own` through `app.project_is_mine()`), on `app_user` and `app_reader`. Updates by whoever writes the project, and by the company's holders of `projects.gate.approve` and `projects.qc.signoff`. No insert grant: `app.open_subsidy_flow()` opens a flow (the platform's `projects.draft`, or `projects.write` for the company as a person). Column grants limit what changes.
- **Guards on every path** (`app.subsidy_applications_guard()`, `app.subsidy_gates_guard()`):
  - a person only, never an agent or the platform;
  - the machines' edges only, each with its permission: a gated stage is left only with `projects.gate.approve` once its gate is approved, the QC signed off only with `projects.qc.signoff`, a cancellation only with `projects.write` for the company;
  - the stage's mandatory documents filed (`app.project_missing_documents()`) for each document-guarded move and for every gate submission;
  - a gate moves only at its stage; it is submitted and decided as the caller; an approval is never by the submitter;
  - the sanctioned load: the guard sets `sanctioned_load_locked_at` on the move out of feasibility (refused while the load is empty), and refuses any later change of the load; no role may write the lock column;
  - the load-increase decision changes only at the survey; nothing changes once the flow has ended.
- **`app.subsidy_module_lines(project)`:** the solar modules of the project's order (kits expanded) with each item's DCR flag and ALMM reference, for a reader of the project.
- **Contracts** (`packages/contracts/src/projects/subsidy.ts`): the stage, gate, gate-state and history enums, the inputs and the strict `SubsidyFlowDto` (the application, each gate with its missing documents and history, the current stage's missing documents). Five events in the catalogue (`projects.subsidy.opened`, `.stage_moved`, `.gate_submitted`, `.gate_approved`, `.gate_rejected`), ids and codes only.
- **The machines in use** (`MACHINES_IN_USE`, `stored`, `emits` set; `machines:docs` regenerated). One command per event, all people only:
  - `projects.subsidy.open`, `.application.update`, `.load.enhance`, `.survey.complete`, `.load.sanction`, `.registration.approve`, `.feasibility.approve`, `.agreement.sign`, `.material.deliver`, `.installation.complete`, `.qc.signoff`, `.net_meter.install`, `.credit` and `.cancel`;
  - `projects.subsidy.gate.submit`, `.resubmit`, `.approve` and `.reject`.
  - Files: `packages/domain/src/commands/projects/subsidy-flow.ts`, `subsidy-gates.ts`, `subsidy-shared.ts`; the read `packages/domain/src/queries/projects/subsidy.ts` (`readSubsidyFlow()`).
- **J1's hook:** `projects.project.draft` and `projects.project.create` open the flow of every PM Surya Ghar project they make, in the same change (`openSubsidyFlow()`, the machine's `create` and `open_gates`), and emit `projects.subsidy.opened`; their `auditFields` gain `subsidyStage` and `subsidyGates`. A project drafted before J4 is opened by `projects.subsidy.open` (the Subsidy tab's button, with the screens).
- **Registration points:** the registry and the domain index; `en.json` (the Activity log's actions, events, fields and values, and eleven error sentences); `apps/web/src/screens/audit.ts` and its code groups; the testing lists, the matrix fixture (a cancelled Surya Ghar project per company on its dealer order, so the order stays free for the suites that make a project of it), the role × company rules, `NARROWER`, `enum-sync` (eleven pairs), the agent refusal sweep (eighteen inputs), the unmasked fields' examples; DATABASE §6's three rows; `db:docs` regenerated.

**Tests added:**
- `packages/db/tests/security/subsidy.test.ts`, 14 cases:
  - reads on both pools for the manager, the engineer on the project, a company reader, an engineer on no project, a role without `projects.read`, another company's manager, and no context;
  - no request role inserts an application, a gate or a history row; the history is never changed or removed;
  - the opening definer: once, for a Surya Ghar project only, refused to an engineer, Accounts, an agent and another company;
  - a gate at its stage only, with its documents, as the person submitting; four eyes on the approval; a rejection needs its reason, which the history keeps after the resubmission;
  - a gated stage left only after its gate's approval and never skipped; the sanctioned load locked at feasibility and refused to the manager, the GM, the Executive and the engineer, as a new value or as empty, with the lock column itself refused;
  - the load-increase decision at the survey with its papers; QC only with `projects.qc.signoff`; cancellation by a manager with its reason; an ended flow changes nothing; an agent moves nothing; the module lines only for a reader of the project.
- `packages/domain/tests/commands/subsidy.test.ts`, 11 cases: the flow opened by drafting, by hand, and by `open` for an older project (once, never for a standard project); the whole PM Surya Ghar path with an engineer and a manager, a GM's rejection with its reason, the resubmission, the approvals moving the project, the feasibility letter, the sanctioned load missing then locked, the agreement, the DCR panels at delivery (none, then not DCR, then DCR), installation, QC by its permission, the net meter gate, the credit completing the project, and the events in order; the load increase path; cancellation (J1's cancel refuses it); every one of the 18 commands refused to a role without its grant and for another company.
- `packages/domain/src/state-machines/machines.test.ts`: 3 cases (a gate away from its stage, for submit and approve; four eyes on the gate's approval).
- The role × company matrix, `grants.test.ts`, `enum-sync.test.ts` and the agent refusal sweep cover the new tables and commands.

**Checks**, on this seat's Postgres (54331), every heavy one through `tools/integration/heavy.sh`:
- `pnpm test:security`, one workspace at a time: db 77 files, 2423 tests passed; domain 130 files, 1839 passed (the first run failed `reader-parity` once: `readSubsidyFlow` was exported without a parity entry, so the read stays out of the exports until its screen query); web 48 files, 557 passed, 2 skipped.
- `pnpm typecheck`: 12 of 12 tasks successful.
- Unit tests: domain 130 files, 3263 passed; contracts 26 files, 347 passed; db 13 files, 173 passed; web `src/screens`, `src/components/activity`, `src/components/inventory`, `src/components/projects`: 36 files, 276 passed (and `query-names.test.ts` before).
- `pnpm exec eslint --max-warnings 0` on `packages/contracts/src/projects`, `packages/contracts/src/events`, `packages/db/src`, the db and domain test files touched, `packages/domain/src`, `apps/web/src/screens`, `apps/web/src/components/activity`, `apps/web/src/components/inventory`, `apps/web/src/components/projects`: clean. The whole-repository `pnpm lint` waits for the final check.
- `pnpm copy-lint`: clean. `pnpm format:check`: clean.
- `pnpm build`: successful. `pnpm --filter web js-budget`: every page within its budget (88). The first run put `/inventory/serials/[id]` at 243.6 kB over its 243 kB: the page loaded the whole Activity catalogue (`screens/audit.ts`) for `wordsOf()` alone, so J4's labels tipped it. `wordsOf()` now lives in `screens/words.ts` (re-exported by `audit.ts`), imported from there by `use-inventory-text.ts` (H1) and `use-step-name.ts` (J1): the page is at 232.8 kB, with no budget change.
- `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs`: regenerated and committed.
- `EXPLAIN (ANALYZE)`: no list yet; `/projects/subsidy`'s query and its evidence come with the screens.

**Decisions the brief left open:**
1. **The stage lives on the application, not on the project.** `projects.state` stays J1's (`active` until the flow ends): its check, list, filters and screens are J1's and name four states. A Surya Ghar project's stage is `subsidy_applications.state` (DATABASE planned that column); the flow's end writes `completed` or `cancelled` (with the reason) onto the project in the same change. The machine's summary says so.
2. **`projects.sanctioned_load_kw` stays unused.** The brief puts the load on the application; J1's column has no update grant, so it stays empty. The lead may drop it later (expand and contract).
3. **A gate's approval moves the project** past its stage in the same change by that stage's own command through `ctx.run` (`registration.approved`, `feasibility.approved`, `net_meter.installed`), the gate machine's `advance_project`. If the move is refused (no sanctioned load at feasibility), nothing is approved. The inner command's events are stored before the outer's.
4. **Three gates**, one per stage whose move the machine guards with "the stage's subsidy gate is approved". A gate's documents are its stage's requirements in `document_requirements`, read live; DATABASE's `required_docs_json` is not copied, so an Executive's change of the requirements applies at once.
5. **Machine refinements** (marked by the guards' descriptions; `machines:docs` regenerated): a gate is submitted, resubmitted, approved and rejected only at its stage (`subsidy_gate_not_at_stage`); the approval is never by the submitter (`subsidy_gate_own_submission`); the submitter may record a rejection. Scopes: the gated events, QC, the credit, the opening and the cancellation are for the company; the other stage moves and the gate submissions are open at `own` (the engineer on the project). The effects `build_pack` (J10), `request_documents` (J7), `handover_kit` and `cmc_register` (J11) are marked for later slices.
6. **`material.delivered`** checks the order's solar modules with `dcrRule()`: at least one, every one DCR (`subsidy_modules_missing`, `subsidy_modules_not_dcr`). The ALMM reference and each serial are J8's.
7. **`qc.signoff`** is approved by `projects.qc.signoff` alone; J6's signed-off inspection is read once J6 is on `main` (named follow-up for J6).
8. **The credit** takes the day the subsidy reached the customer; the credit and the cancellation are for the company (`projects.write:entity`).
9. **The portal application and consumer numbers** are references without spaces (letters, digits, `-` and `/`), kept whole (`unmaskedFields`).

**For the lead:**
- One J1 file changed, at its hook: `packages/domain/src/commands/projects/create-project.ts` (the opening in `draftProject` and `createProject`, and their `auditFields`).
- One import line each in `apps/web/src/components/inventory/use-inventory-text.ts` (H1) and `apps/web/src/components/projects/use-step-name.ts` (J1), for the JavaScript budget above.
- Migrations 0295 and 0296 follow `main`'s 0294; FN3's may land first, and the lead renumbers them. Neither redefines a function or constraint of another slice.

### 30-11-2026, seat (cloud VM, worktree `/home/user/shakti-wt/j4-subsidy`, Postgres 54331, app 3031): done
The lead accepted the early check as built, with its decisions. Opus 5.5 at high effort. Skills loaded: `add-table` and `add-command` (the early check); the brief names no others.

**Built after the early check:**
- **Reads** (`packages/domain/src/queries/projects/subsidy.ts`, contracts in `packages/contracts/src/projects/subsidy.ts`):
  - `getSubsidyFlow`, the Subsidy tab: the flow, or null while a project drafted before J4 has none; the company's mandatory requirements per stage; the names of the people its gates and history name. Not found when the caller does not read the project; `subsidy_flow_standard` for a standard project.
  - `listSubsidyQueue`, `/projects/subsidy`: a company's running flows per stage, and the gates waiting at their project's stage (not sent, waiting for a decision, or returned), the longest waiting first, at most 200 with a `more` flag. The query is `subsidyQueueQuery()`, driven from the applications at a gated stage.
  - `readSubsidyFlow`, `getSubsidyFlow` and `listSubsidyQueue` are in the domain's exports, each with its `reader-parity` entry.
- **Actions** (`apps/web/src/actions/subsidy.ts`): the two reads and the fifteen commands the screens run. The three gated stage commands run only through a gate's approval.
- **The Subsidy tab** (`components/projects/subsidy-panel.tsx`, `subsidy-tab.tsx`; `PROJECT_TABS` and `TAB_PANELS` in J1's page, one line each, with the rights worked out in the page):
  - It is a PM Surya Ghar project's first tab, and a standard project has none.
  - It shows the stage with its one move as a button, only for who may make it: Survey done or Start load increase, Load increase sanctioned, Agreement signed, Material delivered and Installation done for whoever writes the project; Sign off quality check for `projects.qc.signoff`; Subsidy received, with its day, for a manager. Anyone else is told who makes the move.
  - It lists the stage's mandatory documents, filed or missing, with a link to the customer's Documents for a reader of the customer.
  - Each gate shows its state, who sent and decided it and when, the return's reason, its documents and its history. Send for approval or Send again is for whoever writes the project, at the gate's stage. Record approval and Record return, the latter with a reason, are for `projects.gate.approve`. The sender is told that someone else records the decision.
  - The portal and electricity details are editable by whoever writes the project. The load is read only once locked, and says why. The load decision is a checkbox at the survey only.
  - Start subsidy steps covers a project with no flow. Cancel subsidy steps, with a reason, is for a manager.
- **Subsidy approvals** at `/projects/subsidy` (`app/(bos)/projects/subsidy/page.tsx`; the menu entry `projects-subsidy` for `projects.gate.approve` at company scope; `home.hint`): company links, the flows per stage, and the table of approvals waiting, each opening its project's Subsidy tab.
- **Words:** `en.json` gains `subsidy`, `projects.tabs.subsidy`, `nav.projectsSubsidy` and `home.hint.projectsSubsidy`. The `/projects` client scope gains `documents` and `subsidy`. Fifteen button keys are added to the copy lint's limits.
- **Screen helpers:** `apps/web/src/screens/subsidy.ts` (badges, the move per stage and who may make it, the page's link).
- **The journey** `apps/web/e2e/subsidy.spec.ts`, with fixtures in `e2e/setup/subsidy.ts` and `SUBSIDY_JOURNEY` in `support/users.ts` (projects `JRN/PRJ/2098-99/0141` to `0143`, since J5 uses 0041 to 0053). It runs serially:
  1. The Project Manager sends the feasibility gate and is told the approval is left to someone else.
  2. The General Manager finds it in Subsidy approvals, returns it (the empty reason is refused first) with a reason.
  3. The Project Manager sends it again; the history holds the return's reason.
  4. The General Manager records the approval. The project moves to Agreement, and the sanctioned load field is read only and says it is fixed.

  axe runs on the tab, the approvals page, the return dialog and the page after the approval. Two pictures are taken, `subsidy-tab` and `subsidy-return-dialog`. Their local pictures were deleted and are not committed: the lead's prep makes the Linux baselines.
- **Documents:**
  - the design's Built (J4) record in §7.1;
  - DATABASE §4.1 (the two definers and the three guards) and §7 (the approvals index, with the plan);
  - SECURITY (a PM Surya Ghar paragraph beside the scheduling board's);
  - the PRD trace row for PRJ-01 to PRJ-03;
  - `apps/web/js-budget.json` gains `/projects/subsidy` at 202 kB (measured 191.9 kB, plus 5 %). This is a checks file, so the pull request needs the owner's `checks-ok`.

**Tests added since the early check:**
- `packages/domain/tests/commands/subsidy.test.ts`, now 14 cases (3 new):
  - the tab's read: the flow, the requirements and the people named; refused for a standard project and for another company;
  - a project with no flow reads as not opened;
  - the queue lists only the gate at the project's stage, with the stage counts. An engineer on no project sees none of it; another company and a role without `projects.read` are refused.
- `packages/domain/tests/queries/reader-parity.test.ts`: the three reads on both pools for every caller.
- `apps/web/src/screens/subsidy.test.ts`: 3 cases.
- `apps/web/e2e/subsidy.spec.ts`: 4 steps on each of the three Playwright projects.

**Checks**, on this seat's Postgres (54331), every heavy one through `tools/integration/heavy.sh`:
- The journey: `pnpm build`, then `pnpm --filter web e2e:seed` and `playwright test subsidy.spec.ts`: 31 passed (sign-in works on the seat), with axe clean. The first two runs failed on the journey's own faults: its project numbers clashed with J5's seeded orders, and the tab's link was matched loosely against the menu's Subsidy approvals. Both are fixed.
- `pnpm test:security`, one workspace at a time:
  - db: 77 files, 2422 passed and 1 failed. The failure, `alert-counts.test.ts`, hit a row the journeys' seed had left in this database (`agent_configs`, the Co-pilot of company 3, id `0199e2e0-…a002`). After removing that row, the file alone: 8 passed.
  - domain: 130 files, 1842 passed.
  - web: 48 files, 557 passed, 2 skipped.
- `pnpm typecheck`: 12 of 12. `pnpm lint` (the whole repository, the final check): clean.
- Unit tests: web 181 files, 1359 passed, 1 skipped; domain 130 files, 3263 passed; contracts 26 files, 347 passed; db 13 files, 173 passed.
- `pnpm copy-lint`: clean. `pnpm format:check`: clean. `pnpm db:docs` and `machines:docs`: no change.
- `pnpm build`: successful. `pnpm --filter web js-budget`: 89 pages within budget. No page is within 0.1 kB of its budget; the nearest is `/catalogue`, at 249.7 of 250 kB.
- `python3 tools/integration/check-doc-links.py`: 5 findings, all line citations in earlier slices' run files (R3, TC2) and LT1's orphan run file; none in this slice's edits.
- **`EXPLAIN (ANALYZE)` under the policies** (`packages/domain/tests/spike/subsidy-explain.ts`, run with `pnpm --filter @shakti/domain exec tsx tests/spike/subsidy-explain.ts`): 4,003 applications and 12,009 gates, of which 753 are waiting in company 1.
  - The gates waiting, as the General Manager: a bitmap scan of `subsidy_applications_entity_state_idx` (1,506 index rows, 753 kept by the policy), then `projects_pkey` and `subsidy_gates_gate_unique` per row, and a top-N sort of 201. Execution 6.0 ms; 16.0 ms as the Project Manager on the first, colder run.
  - The stage counts: the same index, 2,519 rows, 1.4 to 2.5 ms.
  - `listSubsidyQueue()` as a whole: 31, 23 and 15 ms.

**Decisions the brief left open (after the early check):**
1. **The approvals page** is for `projects.gate.approve` at company scope: the Project Managers and General Managers who send and decide gates. It lists the gate at each project's stage that is not yet approved, not every pending gate of a later stage.
2. **The Subsidy tab is a Surya Ghar project's first tab;** `?tab=subsidy` on a standard project falls back to Steps.
3. **The three gated stage commands** (`registration.approve`, `feasibility.approve`, `net_meter.install`) have no button of their own: a gate's approval runs them. The others each have their button.
4. **Documents are filed on the customer's page.** The tab shows each stage's and gate's mandatory documents as filed or missing and links there for a reader of the customer; it uploads nothing itself (J3's Documents section does).
5. **A project with no flow** offers Start subsidy steps to a manager only, as the command asks.

**Not done, or for others:**
- The Linux screenshot baselines of `subsidy.spec.ts` are the lead's prep.
- J6 reads its signed-off inspection at `qc.signoff`.
- J8 checks each serial and the ALMM reference at `material.delivered`.
- J10's DISCOM pack (`build_pack`), J7's request for papers on a return (`request_documents`), and J11's handover kit and CMC entry at the credit.


### 30-11-2026, seat (cloud VM, worktree `/home/user/shakti-wt/j4-subsidy`, Postgres 54331, app 3031): fixes
The review's five findings, each fixed with its test, as the lead's triage asked. `main` is not taken in. Opus 5.5 at high effort.

1. **The sanctioned load is frozen while the feasibility approval waits** (medium).
   - `app.subsidy_applications_guard()` refuses a change of the load while the feasibility gate is sent or approved (`sanctioned_load_under_review`). `projects.subsidy.application.update` refuses it too, with its sentence in `errors`. A return opens it again.
   - The Subsidy tab shows the load read only while the gate waits, and says why (`subsidy.details.sanctionedLoadUnderReview`).
   - Tests:
     - db: the manager, the engineer and the Executive are refused; the same value passes; after a return a new value passes.
     - domain: the feasibility case now records the load only after a return, sends again, and refuses the engineer's 50 kW while the gate waits.
     - The journey: the Project Manager sees the load read only with its sentence after sending.
2. **The guard holds the commands' lines** (low).
   - `dbt_tracking>completed` needs `projects.write:entity`.
   - A change of the portal's and the bill's facts needs `projects.write` (for the company, or `own` on the project): an approver or QC signer alone changes none.
   - `material>installation` needs at least one solar module on the order, every one DCR (`app.subsidy_module_lines()`, as `dcrRule()`; `subsidy_modules_missing`, `subsidy_modules_not_dcr`).
   - Tests (db): the engineer's credit refused and the manager's taken; a person holding only `projects.gate.approve` refused a detail; material refused with no module, then with a module that is not DCR, and taken once it is DCR.
3. **Documents are checked again at the approval and on every gated stage move** (low).
   - The guard refuses `submitted>approved`, and the moves out of portal registration, feasibility and net metering, with a mandatory document of the stage missing (`subsidy_documents_missing`).
   - The machines ask it too: the gate's `approve` adds `documentsComplete`, and `registration.approved`, `feasibility.approved` and `net_meter.installed` add `documents`. The approval command reads the stage's missing documents.
   - Tests:
     - db: an approval with the letter unfiled, and the move out of feasibility without it;
     - domain: the net meter certificate unfiled after the gate was sent stops the approval, and filing it again lets it through;
     - `machines.test.ts`: 2 cases.
4. **The project's end is recorded and announced as J1's** (low).
   - The credit and the cancellation audit the project's own change (aggregate `project`: `projectState`, `holdReason`, `cancelReason`, as J1's moves do) beside the application's.
   - They emit `projects.project.completed` and `projects.project.cancelled`: J1's catalogue entries name `projects.subsidy.credit` and `.cancel`, and their meanings say so.
   - Tests (domain): the event and the project's audit row, for the credit and for the cancellation.
5. **No day after today in India** (low).
   - The four portal dates and the credit's day are refused after today in IST by the commands (`subsidy_date_in_future`, named by its field, as `consent_given_in_future` does), and by the guard.
   - The company is checked before the day, so a request for another company is refused as such.
   - Tests: domain, a portal date and a credit day in 2099 refused; db, each date column and the credit's day refused at today + 2, and yesterday taken.
   - The suites' and the journey's dates are now past days.

`0296` is edited in place; it is not on `main`.

**Checks**, on this seat's Postgres (54331), fresh, migrated and seeded first, every heavy one through the lock:
- `pnpm format:check`: clean. `pnpm copy-lint`: clean. `pnpm typecheck`: 12 of 12. `pnpm lint` (the whole repository): clean.
- `pnpm test:security`, one workspace at a time:
  - db: 77 files, 2428 passed (`subsidy.test.ts` 19 cases, 5 new);
  - domain: 130 files, 1842 passed;
  - web: 48 files, 557 passed, 2 skipped.
  - Before the db suite, I removed the journeys' seed row in `agent_configs` (the Co-pilot of company 3) that `alert-counts.test.ts` collides with.
- Unit tests: web 181 files, 1359 passed, 1 skipped; domain 130 files, 3265 passed; contracts 26 files, 347 passed; db 13 files, 173 passed.
- `pnpm build`: successful. `pnpm --filter web js-budget`: 89 pages within budget; the project page is at 220.2 of 233 kB.
- The journey, `subsidy.spec.ts --project=desktop-light` after `e2e:seed`: 23 passed (the sign-ins and the 4 steps), with axe clean. Its local pictures were deleted.
- `db:docs` and `machines:docs`: regenerated (`docs/data/events.md`, the two machines).

## Review

### 30-11-2026, slice reviewer (cloud VM, worktree `/home/user/shakti-wt/j4-subsidy`, Postgres 54331), Tier A
Reviewed `git diff origin/main...feat/j4-subsidy` at `2de54894` (branch point `1f35b227`; `main` at `1454eaa0` has since gained FN3's 0295 and 0296 and 0297, so this slice's 0295 and 0296 are renumbered at integration; none of `main`'s new migrations redefines a function this slice uses). Opus 5.5 at high effort.

**Verdict:** no critical or high finding. The slice may merge once the lead has weighed the medium finding below. Its fix is small: one guard line and one command check.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | Medium | `packages/db/migrations/0296_j4_subsidy_rls.sql:66` (the lock refuses a change only once `sanctioned_load_locked_at` is set); `packages/domain/src/commands/projects/subsidy-flow.ts:520`; `apps/web/src/components/projects/subsidy-panel.tsx:853` | While the feasibility gate waits for its decision, whoever writes the project can still change the sanctioned load. The approval locks the value stored at that moment, so the approver may lock a value they never saw. The approval dialog names the load it read, but `projects.subsidy.gate.approve` carries no load and checks none. | The Project Manager sends feasibility with 5 kW. The General Manager opens Record approval, which says "The sanctioned load of 5 kW is fixed". Meanwhile the engineer on the project saves 50 kW. The approval locks 50 kW for good, and four eyes never saw the locked figure. Reproduced here as `app_user` in a rolled-back transaction: after the feasibility gate went to `submitted`, `update subsidy_applications set sanctioned_load_kw = 50.00` passed (`feasibility | 50.00`). The slice's own test does the same: `tests/commands/subsidy.test.ts:472` changes the load after the gate was sent, and the approval locks the new value. | Refuse a change of the load while the feasibility gate is `submitted`, in the guard and in `updateSubsidyApplication`, with a reason and its sentence such as "Return or decide the feasibility approval first". Alternatively, have the approval input carry the load the approver saw and refuse a mismatch. Add a case to `subsidy.test.ts` (db and domain). | confirmed (reproduced) |
| 2 | Low | `packages/db/migrations/0296_j4_subsidy_rls.sql:34`, `:77`, `:91` | The database guard is looser than the commands on three lines, while SECURITY and the design's Built record say the guards hold each line on every path. (a) `dbt_tracking>completed` is allowed for an `own` writer (an engineer on the project); `projects.subsidy.credit` and the machine need `projects.write` for the company. (b) `material>installation` has no DCR check in the guard. The check exists only in the command. (c) The update policy admits holders of `projects.gate.approve` or `projects.qc.signoff` alone, and a change that does not move the stage needs no `projects.write`. With an Executive-customised role holding approve but not write, such a person could edit the portal numbers and the load (before the lock) at the database level. | No path today: every write goes through the commands. A later path writing through the request role (a field-app sync, say) would let an engineer complete the flow and its project, or deliver material with non-DCR panels. | In the guard, require `projects.write:entity` on `dbt_tracking>completed`, and require the writer check on a change that does not move the stage. Name the DCR check as command-only in DATABASE §4.1, or call `app.subsidy_module_lines()` in the guard. Add the engineer's credit to `subsidy.test.ts`. | confirmed (code read) |
| 3 | Low | `packages/db/migrations/0296_j4_subsidy_rls.sql:203` (`submitted>approved`) | A gate's documents are checked when it is sent, not when it is approved. A mandatory document unfiled after the gate was sent does not stop the approval. The gated stage moves (`portal_registration>feasibility` and the others) check no documents either. | The sanctioned load letter is unfiled as filed in error after feasibility was sent. The General Manager records the approval, and the project moves on with the stage's mandatory document missing. | On `submitted>approved`, refuse with `subsidy_documents_missing` when `app.project_missing_documents(project, gate)` is not empty, and fire the machine's `documentsComplete` guard on `approve` too. | confirmed (code read) |
| 4 | Low | `packages/domain/src/commands/projects/subsidy-flow.ts:184` to `:212` | When a Surya Ghar flow completes or is cancelled, the project's state is written (`completed` or `cancelled`), but the change is audited only as a `subsidy_application` (with `projectState` in it), and no `projects.project.completed` or `projects.project.cancelled` is emitted. AGENTS §5 asks for an audit row per changed aggregate. | The project's own Activity history (aggregate `project`) never shows that the project completed or was cancelled. A later subscriber of `projects.project.completed` (J11's handover, say) misses every PM Surya Ghar project. | Add `ctx.audit({ aggregateType: 'project', … projectState })` beside the application's. Either emit J1's `projects.project.completed`/`cancelled` (adding the subsidy commands to their `emittedBy`), or state in the catalogue that a Surya Ghar project's end is `projects.subsidy.stage_moved`. | confirmed (code read) |
| 5 | Low | `packages/contracts/src/projects/subsidy.ts:79` (`creditedOn`), and the dates of `UpdateSubsidyApplicationInput` | The day the subsidy reached the customer, and the portal's dates, accept any day, including future ones. The catalogue already has the pattern (`consent_given_in_future`). | A typo of 2027 for 2026 completes the project with a credit dated a year ahead, and it can never be corrected once the flow has ended. | Refuse a `creditedOn` later than today (IST) with its sentence. Optionally do the same for the four portal dates. | confirmed (code read) |

**Checked and sound:**
- **Isolation:** the three tables are in `ENTITY_TABLES` with a fixture row per company, a matrix rule and `NARROWER`/`enum-sync` entries. `FORCE ROW LEVEL SECURITY` is on, and reads are on `app_user` and `app_reader`. The application reads `projects.read:entity`, or `own` through `app.project_is_mine()`. Gates and history read through `projects`' own policy, so they fail closed with no settings. No request role inserts. Column grants leave `sanctioned_load_locked_at` unwritable, and the guard also copies it from the old row. The history is append-only and written only by `app.subsidy_gates_history()`. The definers the reads call (`project_missing_documents`, `documents_missing`, `project_customers`, `project_is_mine`) are granted to `app_reader`.
- **Definers:** `open_subsidy_flow`, `subsidy_module_lines` and the three triggers each check their permission in the body, set `search_path = ''`, revoke from `public` and `readonly_reporter`, and are listed in DATABASE §4.1. The opening locks the project, opens once (`false` after), refuses a standard or ended project, and takes the platform's `projects.draft` or `projects.write:entity` as a person.
- **The machines:** every move goes through its own command with its permission, and every command is `peopleOnly`. In the database, `app.request_is_person()` refuses agents and the platform on both tables, and edges outside the machine are refused (`subsidy_stage_move`, `subsidy_gate_move`). A gated stage is left only with `projects.gate.approve` and its gate approved, and QC only with `projects.qc.signoff`. Four eyes hold in the machine (`notSubmitter`), the guard (`decided_by = old.submitted_by`, with the submitter's columns frozen on a decision) and a check constraint. A rejection's reason is required (check constraint and machine) and kept in `subsidy_gate_events` after resubmission, and the history is never changed or removed. The sanctioned load is locked on `feasibility>agreement`, refused when empty, and refused to the manager, GM, Executive and engineer afterwards, as a new value or as empty. The lock column is refused (`permission denied`). A gate is sent only at its stage with `app.project_missing_documents()` empty, in the command and in the guard. The requirement step keys (`DOCUMENT_STEP_KEYS.surya_ghar`) match the stage and gate keys.
- **J1's hook:** `draftProject` and `createProject` open the flow only when the scheme's flow is `surya_ghar`, and the definer re-checks `projects.flow`. It opens once (the unique `project_id` and the `exists` check after the row lock). J1's `cancel_for_order` keeps a Surya Ghar project, and J1's own moves refuse one (`project_subsidy_flow`).
- **Commands:** denied, wrong-company and happy-path tests exist for all 18 commands (`subsidy.test.ts`), and all 18 inputs are in the agent refusal sweep. `auditFields` are labelled in `screens/audit.ts` and `en.json`. The events are in the catalogue with ids and codes only. Idempotency is per form through `useCommand`. Concurrency is handled by `FOR UPDATE` on the application and the gate, plus `where state = old` on the gate. No cost permission is touched, and no money is involved.
- **Queue:** `/projects/subsidy` runs under the viewer's policies. The plan spike's `EXPLAIN (ANALYZE)` reads `subsidy_applications_entity_state_idx` and the gate's unique key, in 6 ms for 753 gates waiting.
- **Scope of the slice:** no portal scraping or portal API (no fetch or URL in the diff), and no subsidy amount or other scheme value invented. The DCR check uses `dcrRule()` on the items' flags (question 5 (a)).
- **Web:** reads go through `executeQuery()` with names, and writes through `executeCommand()`. The new page uses `screenAccess(navRequires('projects-subsidy'))`. Browser code imports only types from the contracts. Every string is in `en.json`.
- **`wordsOf`:** the move to `screens/words.ts` is re-exported from `screens/audit.ts`, so every other importer still resolves. `js-budget` here: 89 pages within budget, `/inventory/serials/[id]` at 232.8 of 243 kB and `/projects/subsidy` at 191.9 of 202 kB.
- **Documents:** DATABASE §4.1 and §6, SECURITY, the Built record, the PRD trace, and the regenerated `docs/data` and `docs/state-machines` match the code, apart from finding 2's "every path".

**Runs on this slot (Postgres 54331):**
- `pnpm test:security` on the migrated database: db 77 files, 2,423 passed; domain 130 files, 1,842 passed; web 48 files, 557 passed and 2 skipped.
- `pnpm build`: successful.
- `pnpm --filter web js-budget`: every page within its budget.
- The subsidy journey, `e2e:snap -- --project=<project> e2e/subsidy.spec.ts --ignore-snapshots`, each project on a fresh database from `fresh-db.sh`: `desktop-light`, `desktop-dark` and `phone` each 23 passed (the 19 sign-ins and the 4 steps), with axe clean. No pictures were written.

**Not checked:** the layout of `subsidy-tab` and `subsidy-return-dialog`. No baseline is committed and this run wrote no pictures, so the lead's Linux baselines need the layout look of checklist item 7. `apps/web/js-budget.json` is a checks file and gains `/projects/subsidy`, so the pull request merges only after the owner adds `checks-ok`.

## Integration

### Integration prep after 341, 01-12-2026, seat (cloud VM, worktree `/home/user/shakti-wt/j4-subsidy`, Postgres 54331, app 3031; integrate.sh on 54340): prepped
Opus 5.5 at high. `main` `96e9ad1a` (FN3 #335, #334, #331, #336, DR1 #338, #339, #340, #341) was taken in by the merge commit `84dba164`, from the pre-merge commit `b48cb389` (saved in `../j4-subsidy-premerge.sha`), as slice-integration §5 says. **`main` has since moved to `36608f4b` (FN4 #337, migrations 0300 and 0301)**. FN4 is not in this branch, and J4's two migrations now share its numbers, so the lead's light re-take moves them to 0302 and 0303.
- **Conflicts:** seven. `en.json` went through `merge-json.py` (no key changed on both sides) and the copy-lint config through `merge-copylint.py`. The generated data documents and the migration meta took `main`'s side, then `db:docs`, `machines:docs` and `renumber-migrations.mjs` rewrote them. Every list merged with no marker, so each was checked below.
- **`js-budget.json`:** no conflict, so J4's own `/projects/subsidy` entry stays (191.9 of 202 kB).

**Migrations:** `pnpm install --offline --frozen-lockfile` ran first; the lockfile is `main`'s, with #341's override. Then `renumber-migrations.mjs origin/main b48cb389`:
- 0295_j4_subsidy → **0300**
- 0296_j4_subsidy_rls → **0301**

Their journal times are 1796078177417 and 1796078178417, after #339's 0299 (1796078176417). `pnpm db:generate` reported "No schema changes, nothing to migrate". DATABASE's six J4 lines now cite 0300 and 0301; only lines J4 added were renumbered.

**Redefinitions checked against `main`'s latest:**
- J4 defines five functions (`app.open_subsidy_flow`, `app.subsidy_module_lines`, `app.subsidy_applications_guard`, `app.subsidy_gates_guard`, `app.subsidy_gates_history`). None has a definition on `main`.
- J4 redefines no shared definer or check: not `app.platform_only_permissions()`, `app.role_may_hold()`, `app.file_purpose_grant()`, `files_purpose_check`, `app.next_document_no()`, `document_sequences_doc_type_check`, J3's document requirement checks, or the notification, activity and WhatsApp checks. Its migrations alter no table but its own three, and add triggers only on those.
- None of the definers J4 calls (`app.project_missing_documents()`, `app.project_is_mine()` and the rest) is redefined by `main`'s migrations after J4's branch point (0295 to 0299).
- Matrix fixture: J4's rows 0xd0 to 0xd3 (its project, application, gate and event) are used nowhere on `main`. TC3, not yet merged, uses 0xd0 and 0xd1 in its own `reconciliation_links` and `payments`, which are other tables, so there is no clash either way. J4's fixture project `MX<e>/PRJ/2098-99/0002` points at the existing dealer order 0x32 and customer 0x02.
- Shared lists grepped for a key used twice, and none found:
  - `BOS_PREFIXES` (28), `CLIENT_SCOPES` (31 keys, and within each scope), `nav.ts` (53 ids and hrefs);
  - both `en.json` files, the copy-lint config and `js-budget.json` (by raw parse);
  - the audit labels in `screens/audit.ts` (470);
  - the testing lists, the command registry (320), the machine registry, the permission catalogue and its seed, the role grants, the system matrix and the event catalogue (106);
  - the fixture's row keys and the journey users (18).
- Journey seed numbers: J4's projects `JRN/PRJ/2098-99/0141` to `0143` (orders `JRN/SO/…/0141` to `0143`) are its own. Its fixed-id prefix `01990000-0000-7000-8000-0000e2e4` is used by no other seed (J1's is `e2e0`, J5's `e2e5`).
- Typecheck right after the merge: 12 of 12.

**#334 and #336** (`50cfd3e8`): the db and domain `subsidy.test.ts` wrote UUID slices into item codes and quote and order numbers; they now pass through `inLetters()`. The fixed ids built with `toString(16)` are ids, not text, and stay. J4's tests make no phone number or GSTIN.

**`.env`:** the four keys `.env.example` has and `.env` lacked (`FIELD_MIN_APP_VERSION`, `FIELD_LATEST_APP_VERSION`, `MOBILE_JWT_PRIVATE_KEY`, `MOBILE_JWT_PUBLIC_KEY`) were added empty. Every URL stays on 54331.

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340, all after `50cfd3e8`):
- **`install lint format copylint generated typecheck`:** `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- **`unit`:** `=== INTEGRATION PARTIAL (unit)`. Counts: contracts 349; db 188; domain 3,268; web 1,365 (1 skipped); tokens 146; ui 107; tally-connector 68 (1 skipped); voice 49; voice-agent 23; copy-lint 17; `@shakti/field` jest 13 suites, 52 tests.
- **`security dbverify`:** `=== INTEGRATION PARTIAL (security dbverify)`. db 78 files, 2,443 tests; domain 132 files, 1,867; web 49 files, 569 (2 skipped: J3's `customer-documents.test.ts` cases that need the real OCR). `db:verify`: every migration is applied as it is on disk.
- **`audit build jsbudget gitleaks`:** `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. The audit reports "All found vulnerabilities were already reviewed" (4 moderate ignored), with no new advisory. jsbudget: "Every page is within its budget (90 pages)", and no page within 0.1 kB of its budget. gitleaks: 24 commits, no leaks.

**Journeys and Linux baselines** (`e2e:snap -- --project=<project>`, each run on its own fresh database from `fresh-db.sh shakti-pg-j4-subsidy 54331`, then `db:migrate` and `db:seed`; the update run used `--update-snapshots=changed`, and the verify run used a second fresh database):

| Project | Update | Verify | Commit |
|---|---|---|---|
| desktop-light | 284 passed, 1 skipped; 10 changed, 2 new | 284 passed, 1 skipped, nothing changed | `ea1d042f` |
| desktop-dark | 269 passed, 16 skipped; 10 changed, 2 new | 269 passed, 16 skipped, nothing changed | `177986cb` |
| phone | 268 passed, 1 flaky, 16 skipped; 2 changed, 2 new | 269 passed, 16 skipped, nothing changed | `4f853956` |

- The skips are as on `main`: J3's `documents.spec.ts:48` upload on desktop-light, and the desktop-light-only journeys on the other two projects.
- The phone's flaky case is `click-to-dial.spec.ts:140`, a recent-activity count that arrives late. It flaked the same way in F4's prep, passed on retry and in the verify run, and is not a J4 screen.

Each picture was measured against its committed one (the comparison allows 300 pixels, so every menu change is rewritten), and I opened every new picture and crops of the changed home pages:
- **New, J4's own screens in each project:**
  - `subsidy.spec.ts/subsidy-tab.png`: the project's Subsidy tab at feasibility, with the portal registration's decision and history masked. Its one date is the seed's fixed 02-04-2026.
  - `subsidy.spec.ts/subsidy-return-dialog.png`: the Record a return dialog with its reason.
- **The menu's mask one entry (34 px) taller**, for Subsidy approvals, and nothing else (7,582 pixels in the 223 × 34 strip), in eight desktop pictures per theme. These are the pictures of the roles holding `projects.gate.approve`: `admin` design, `agents` admin-agents, `imports` identity-left-out and job, `integrations` health, `pipelines` settings, `projects` project page and `schedule` board.
- **The home pages' Where to go cards gain Subsidy approvals** (after Projects for the GM, after Visit schedule for the Executive); the cards after it move along. The Executive's desktop page grows 108 px and the GM's keeps its length; on the phone both grow 110 px. These are `targets.spec.ts`'s Executive and General Manager home pictures in all three projects.
- No picture shows today's date or a value that changes from run to run, and all three verify runs passed.

**For the lead (J4's own pictures, the slice's call):**
- **A stale error in the return dialog.** On desktop the picture shows "Write the reason, at least 3 characters." under a reason that is already valid. The journey sends an empty reason, types one, and takes the picture before sending again, so a stale error is recorded.
- **The page's masks are drawn across the dialog**, as in TC3's find-order picture. Two bars cross its text in each project, and on the phone one covers the line where the error stands.
- The pictures are stable, but the dialog is only partly checked. Masking only the dialog's own changing values, and taking the picture after the error clears, would fix both.

**Not done here:**
- The light re-take for FN4 (#337): J4's migrations then move to 0302 and 0303.
- The pull request, which waits for the owner's `checks-ok` because `js-budget.json` gains `/projects/subsidy`.
- A note for the order of merges: TC3's prep changed `main`'s `data-docs.test.ts` to use `subsidy_applications` as its planned example table, and J4 builds that table. Whichever of TC3 and J4 merges second must name another planned table there.

### Integration prep against `main` `c17dedb5`, 01-12-2026, prep lane (cloud VM, worktree `/home/user/shakti-wt/j4-subsidy`, Postgres 54332, app 3032; integrate.sh on 54340): prepped
Opus 5.5 at high. `main` `c17dedb5` (FN4 #337, H3 #343, D2 #347 and the documents #344, #345, #346) was taken in by the merge commit `5571519e`, from the pre-merge commit `2fd1ea07` (saved in `../j4-subsidy-premerge.sha`), as slice-integration §5 says.
- **Conflicts:** `en.json` through `merge-json.py` (no key changed on both sides); the copy-lint config through `merge-copylint.py`; `unmasked-fields.test.ts` through `merge-union.py` (J4's `projects.subsidy.application.update` and D2's `inventory.dispatch.eway_record` exemptions both kept; one hunk, read). The generated data documents, the migration meta and the 22 conflicting pictures took `main`'s side; `db:docs`, `machines:docs`, `renumber-migrations.mjs` and the update runs below rewrote them.
- **`.env`:** has every key of `main`'s `.env.example`; every URL stays on 54332.

**Migrations:** `pnpm install --offline --frozen-lockfile` first, then `renumber-migrations.mjs origin/main 2fd1ea07`:
- 0300_j4_subsidy → **0317**
- 0301_j4_subsidy_rls → **0318**

Their journal times are 1796078194417 and 1796078195417, after D2's 0316 (1796078193417). `pnpm db:generate` reported "No schema changes, nothing to migrate". DATABASE's eight J4 citations now name 0317 and 0318; FN4's own 0300 and 0301 citations are untouched.

**Redefinitions checked against `main`'s latest:**
- J4's migrations create five functions (`app.open_subsidy_flow`, `app.subsidy_module_lines`, `app.subsidy_applications_guard`, `app.subsidy_gates_guard`, `app.subsidy_gates_history`), three tables, their foreign keys, indexes, policies and triggers. No name among them appears in any of `main`'s migrations 0000 to 0316.
- J4 redefines nothing on the lead's watch list: not `app.platform_only_permissions()`, `app.role_may_hold()`, `app.file_purpose_grant()` or `files_purpose_check`, `app.next_document_no()` or `document_sequences_doc_type_check`, the notification and activity checks, `roles_key_check`, `app.status_summary()`, `app.order_loan_gate()`, `app.stock_move()` or the WhatsApp milestone functions. It alters no table but its own three.
- The definers J4 calls (`app.project_missing_documents()`, `app.project_is_mine()`, `app.has_perm()`, `app.request_is_person()`, `app.entity_ids()`, `app.user_id()`, `app.set_updated_at()`, `app.raise_append_only()`) are not redefined by `main`'s 0295 to 0316; FN4, H3 and D2 only attach the last two as triggers. Its foreign keys point at `entities`, `principals` and `projects (id, entity_id)`, which none of them alters.
- Matrix fixture: J4's rows 0xd0 to 0xd3 are used nowhere on `main`; the fixture's other repeated `per(e, …)` constants and table names are the same set as on `main` (separate blocks).
- Shared lists grepped for a key used twice, none found: both JSON files by raw parse (`en.json`, the copy-lint config, `js-budget.json`, the journal); the command names (336); `nav.ts` (56 ids and hrefs); the event catalogue (110); the journey users (18 signed-in keys); the journey numbers (J4's `JRN/PRJ/2098-99/0141` to `0143` and orders `JRN/SO/…/0141` to `0143` are its own; D2's are `D001` on); the fixed-id prefixes (J4's `0000e2e4` is its own). The object-literal lists (registry, audit labels, machine registry) are checked by TypeScript.
- Typecheck right after the merge: 12 of 12.

**What the merge broke, fixed:**
- `ae867a34`: D2 made `data-docs.test.ts`'s planned-table example `subsidy_gates }o--|| subsidy_applications`, which J4 builds, so the unit step failed. The example is now `survey_photos }o--|| surveys` (F3's, after J4), and the test asserts that J4's two tables are no longer planned, as D2 did for its own.
- `e1e7060f`: `/inventory/stock/[entityId]/[itemId]` measured 251.2 kB against 251 with J4's Subsidy approvals menu entry beside D2's Dispatch entry, so its budget is 252 kB (1 kB, the menu-share rule). J4 has no other raise: its `/projects/subsidy` entry is the new page's own budget, which every page needs (192.0 of 202 kB).

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340):
- **`install lint format copylint generated typecheck`** (on `5571519e`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. The later two commits were linted and Prettier-checked by folder and file.
- **`unit`** (on `ae867a34`; the first run on `5571519e` failed on `data-docs.test.ts` above): `=== INTEGRATION PARTIAL (unit)`. Counts: contracts 349; db 190; domain 3,361; web 1,385 (1 skipped); tokens 146; ui 107; tally-connector 68 (1 skipped); voice 49; voice-agent 23; copy-lint 17; `@shakti/field` jest 13 suites, 52 tests.
- **`security dbverify`** (on `ae867a34`): `=== INTEGRATION PARTIAL (security dbverify)`. db 81 files, 2,523 tests; domain 135 files, 1,924; web 49 files, 569 (2 skipped: J3's `customer-documents.test.ts` cases that need the real OCR). `db:verify`: "every migration is applied as it is on disk".
- **`audit build jsbudget gitleaks`** (on `e1e7060f`; the first run failed on the budget above): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. The audit: "All found vulnerabilities were already reviewed" (4 moderate ignored). jsbudget: "Every page is within its budget (98 pages)". gitleaks: 27 commits, no leaks.

**Journeys and Linux baselines** (`pnpm build` of `e1e7060f`, then per project `fresh-db.sh shakti-pg-j4-subsidy 54332`, `db:migrate`, `db:seed` and `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`; the update run with `--update-snapshots=changed`, the verify run without, each on its own fresh database):

| Project | Update | Verify | Commit |
|---|---|---|---|
| desktop-light | 294 passed, 1 skipped; 12 changed | 294 passed, 1 skipped, nothing changed | `d3bc2daa` |
| desktop-dark | 279 passed, 16 skipped; 12 changed | 279 passed, 16 skipped, nothing changed | `c348d801` |
| phone | 279 passed, 16 skipped; 2 changed | 279 passed, 16 skipped, nothing changed | `b3a85b7e` |

- No journey failed or flaked. The skips are as on `main`: J3's `documents.spec.ts:48` upload on desktop-light, and the desktop-light-only journeys on the other two projects.

Each picture was measured against its committed one, and I opened crops of every kind of change:
- **The menu's mask one entry (223 × 34 px, 7,582 pixels) taller**, for Subsidy approvals, in nine pictures per desktop theme, the roles holding `projects.gate.approve`: `admin` design, `agents` admin-agents, `imports` identity-left-out and job, `integrations` health, `inventory` stock-hubs (the Executive's; a full-page picture since H3), `pipelines` settings, `projects` project page and `schedule` board.
- **J4's own `subsidy-tab.png` (desktop):** the Project Manager's menu mask two entries taller (15,164 pixels), for D2's Dispatch and H3's Stock counts, which `main` added since J4's pictures were made and the role sees through `inventory.stock.read`. The tab itself is unchanged. `subsidy-return-dialog.png` did not change in any project.
- **The home pages' Where to go cards gain Subsidy approvals** (after Visit schedule for both); the cards after it move along. The Executive's desktop page grows 108 px and the GM's keeps its length (the card fills its last row); on the phone both grow 110 px. These are `targets.spec.ts`'s Executive and General Manager pictures in all three projects.
- No picture shows today's date or a value that changes from run to run.

**Carried from the earlier prep, still open for the lead:** the return dialog's picture records a stale reason error and the page's masks drawn across the dialog (J4's own picture, the slice's call); and whichever of TC3 and J4 merges second checks `data-docs.test.ts`'s planned example again (it still names `payments` as planned, a table TC3's fixture writes).

### Integration ahead-prep after J6, 02-12-2026, prep lane (cloud VM, an agent of the lead session, worktree `/home/user/shakti-wt/j4-subsidy`, branch `prep/j4-subsidy`, Postgres 54331, app 3031; `integrate.sh` on 54340): prepped
Opus 5.5 at high. From `8761727f` (the pre-merge commit, saved in `../j4-subsidy-premerge.sha`), two merge commits, as slice-integration §5 and its ahead-prep paragraph say:
- **`faed7c51`** takes `main` `44b76268` (F4 #349, AU1 #351 and the documents since `c17dedb5`). Conflicts: the command registry through `merge-union.py` (J4's and AU1's blocks, one hunk, read); `en.json` through `merge-json.py` (no key changed on both sides); the copy-lint config through `merge-copylint.py`; `js-budget.json`, the generated data documents, the migration meta and ten pictures took `main`'s side. `pnpm install --offline --frozen-lockfile` after it.
- **`ec1350a2`** takes `prep/j6-qc-costs` at `318062c43` (AU1, TC3, J9, FN5 and J6; both parents of `main`'s `44b76268` are in it). The copy-lint config's marker was renamed to `>>>>>>> origin/main` before `merge-copylint.py`; `en.json` through `merge-json.py`, which kept FN5's `activity.fields.rejectionReason` ("Reason for rejecting") over J4's ("Why it was returned"), a label that reads right for a returned gate too; 15 lists through `merge-union.py`, every printed hunk read. By hand:
  - `activity-details.tsx`: the union left J4's `case 'subsidyGateState': {` before TC3's cases; one block now, its comment naming J4.
  - `client-namespaces.ts`: one `/projects` entry with J6's `files` and J4's `documents` and `subsidy`.
  - The project page and `screens/projects.ts`: the tabs are Steps, Subsidy, Quality checks, Costs. J6's rule stands (the Costs address is not found without `finance.cost.read`), and J4's (the Subsidy tab only on a PM Surya Ghar project, which opens on it; any other tab falls back to Steps). `writes` is J6's; J4's panel keeps its own grant check.
  - `audit.ts`: J4 and FN5 each listed `rejectionReason` as `text` in `FIELD_KINDS`; FN5's one line stays, with a note where J4's was.
  - DATABASE's index list and SECURITY's project section: both sides kept, J6's and J9's first; J4's paragraph now says it signs a flow's QC with `projects.qc.signoff` as J6 does, since J6 is that permission's first user.
  - Matrix fixture: TC3's `reconciliation_links` and `payments` rows took offsets `0xd0` and `0xd1`, where J4's project and application sat (different tables, so no clash in a table, but two rows on one offset); J4's four rows move to `0xd8` to `0xdb`, used nowhere else.
- **`.env`:** every URL stays on 54331.

**Migrations:** `pnpm install` first, then `renumber-migrations.mjs 318062c43 8761727f`:
- 0317_j4_subsidy → **0339**
- 0318_j4_subsidy_rls → **0340**

Their journal times are 1796170585880 and 1796170586880, after J6's 0338 (1796170584880); the journal has 341 entries in order, no stale `03xx_j4_*` file is left, and both files' SQL is byte for byte the slice's own. `pnpm db:generate` reported "No schema changes, nothing to migrate"; `db:docs` and `machines:docs` were run again. DATABASE's six J4 citations now name 0339 and 0340; F4's own 0317 and 0318 citations are untouched.

**Redefinitions checked against `318062c43`'s latest:**
- J4's migrations create three tables (`subsidy_applications`, `subsidy_gates`, `subsidy_gate_events`), their foreign keys, indexes, policies and triggers, and five functions (`app.open_subsidy_flow`, `app.subsidy_module_lines`, `app.subsidy_applications_guard`, `app.subsidy_gates_guard`, `app.subsidy_gates_history`). None of these names appears in migrations 0317 to 0338. They alter no table but their own.
- J4 redefines nothing on the watch list: not `app.platform_only_permissions()` (F4's, AU1's, TC3's, FN5's and J6's latest stand as on `318062c43`), `app.file_purpose_grant()` or `files_purpose_check`, the notice checks, `app.next_document_no()` or `document_sequences_doc_type_check`, `app.role_may_hold()`, or the WhatsApp milestone functions (J9's 0331 stays their latest).
- The definers J4 calls (`app.project_missing_documents()`, `app.project_is_mine()`, `app.has_perm()`, `app.request_is_person()`, `app.entity_ids()`, `app.user_id()`, `app.set_updated_at()`, `app.raise_append_only()`) are not redefined in 0317 to 0338, and none of those migrations alters `projects`, `project_milestones`, `entities` or `principals`, which J4's keys and functions read. J6's `project_milestones_qc_guard` trigger does not reach J4, which never writes `project_milestones`.
- Shared lists grepped for a key used twice, none found: the four JSON files by raw parse (`en.json`, the copy-lint config, `js-budget.json`, the journal); the command names (364); `nav.ts` (60 ids, 60 hrefs); the event catalogue (119); the journey users (18 signed-in keys); `FIELD_KINDS` after the change above; the journey numbers (J4's `JRN/PRJ/2098-99/0141` to `0143` and their orders are its own); the fixed-id prefixes (`0000e2e4` is J4's alone; J6 has `e2e6`, J9 `e2e9`). `audit.ts`'s `ACTIONS` lists `catalogue.pump_curve.set` twice, already so on `318062c43`.
- Typecheck right after the merge: 12 of 12.

**What the merge broke, fixed:**
- `62b32119`: my resolution of the project page in Prettier's form; and J4's `/projects/subsidy` budget entry (202 kB), which taking `main`'s whole `js-budget.json` in the first merge had dropped.
- `b316f8f0`: TC3 made `data-docs.test.ts`'s planned-on-built example `subsidy_applications }o--|| projects`, which J4 builds; the example is now F3's `surveys }o--|| projects`.
- `98680278`: J6's `project-qc.test.ts` pins `visibleProjectTabs()`; its lists now hold J4's Subsidy tab, with a comment that the page leaves it out on a standard project.
- `2a4177d5`: `/price-master` measured 253.1 kB against 253 with J4's Subsidy approvals menu entry beside FN5's, J9's, TC3's and AU1's, so its budget is 254 kB (1 kB, the menu-share rule). J4's earlier raise of `/inventory/stock/[entityId]/[itemId]` is dropped: it passes without it (252.6 of 253 kB).

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340):
- **`install lint format copylint generated typecheck`** (on `62b32119`; the first run on `ec1350a2` failed on the page's format above): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. The later test and budget edits were linted by folder and Prettier-checked by file, and `pnpm typecheck` ran again through the lock on `2a4177d5`: 12 of 12.
- **`unit`** (on `98680278`; the runs on `62b32119` and `b316f8f0` failed on the two tests above): `=== INTEGRATION PARTIAL (unit)`. Counts: contracts 349; db 197; domain 3,522; web 1,413 (1 skipped); tokens 146; ui 107; tally-connector 68 (1 skipped); voice 49; voice-agent 23; copy-lint 17; `@shakti/field` jest 15 suites, 68 tests.
- **`security dbverify`** (on `98680278`): `=== INTEGRATION PARTIAL (security dbverify)`. db 87 files, 2,765 tests; domain 141 files, 2,075; web 52 files, 595 (2 skipped, as before). `db:verify`: "every migration is applied as it is on disk".
- **`audit build jsbudget gitleaks`** (on `2a4177d5`; the first run on `98680278` failed on the budget above): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. The audit: "All found vulnerabilities were already reviewed and decided to be ignored" (5 moderate ignored). jsbudget: "Every page is within its budget (104 pages)". gitleaks: 197 commits scanned, no leaks.

**Journeys and Linux baselines** (the build of `2a4177d5`, then per project `fresh-db.sh shakti-pg-j4-subsidy 54331`, `db:migrate`, `db:seed` and `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`; the update run with `--update-snapshots=changed`, the verify run without, each on its own fresh database):

| Project | Update | Verify | Commit |
|---|---|---|---|
| desktop-light | 311 passed, 1 skipped; 12 changed | 311 passed, 1 skipped, nothing changed | `d1107a99` |
| desktop-dark | 295 passed, 17 skipped; 12 changed | 295 passed, 17 skipped, nothing changed | `eef7e57a` |
| phone | 295 passed, 17 skipped; 3 changed | 295 passed, 17 skipped, nothing changed | `451a29e8` |

- No journey failed or flaked. The skips are as on `318062c43`: J3's `documents.spec.ts:48` upload on desktop-light, and the desktop-light-only journeys on the other two projects.
- The journeys compare with a fixed `maxDiffPixels: 300`, so a menu entry (thousands of pixels) cannot pass unrecorded under `changed`; the merged slices' other pictures of the Executive, General Manager and Project Manager (`qc-costs` checklists and qc-waiting, `roles`, `whatsapp-templates`) passed with no change.

Each changed picture was measured against its committed one, and I opened crops of every kind of change:
- **The menu's mask one entry (223 × 34 px, 7,582 pixels) taller**, for Subsidy approvals, in nine pictures per desktop theme, the roles holding `projects.gate.approve`: `admin` design, `agents` admin-agents, `imports` identity-left-out and job, `integrations` health, `inventory` stock-hubs, `pipelines` settings, `schedule` board-day, and `projects` project-page. The project page (a standard project, the Project Manager) also gains J6's Quality checks tab beside Steps; it has no Subsidy tab.
- **J4's own `subsidy-tab.png`** (44 px taller on desktop, 68 on the phone): the Project Manager's menu mask taller for the entries the merged slices added, J9's "Book a visit for … on the visit schedule" link above the tabs, and J6's Quality checks tab after Steps and Subsidy. The tab itself is unchanged; `subsidy-return-dialog.png` did not change in any project.
- **The home pages' Where to go cards gain Subsidy approvals** (after Visit schedule for the General Manager, first among the reports for the Executive); the cards after it move along. The Executive's desktop page keeps its length (the last row fills), the General Manager's grows 108 px; on the phone both grow 110 px. These are `targets.spec.ts`'s Executive and General Manager pictures in all three projects.
- No picture shows today's date or a value that changes from run to run.

**Tree:** the pictures' commit `451a29e8` has the tree `328b109d7336b94fec1e0b75c30e224b8cab3dea`; the tree after this entry is in the commit "report: j4-subsidy ahead-prepped" (`git rev-parse prep/j4-subsidy^{tree}`).

**Open for the lead:** the return dialog's picture still records a stale reason error and the page's masks across the dialog (carried, J4's own picture, the slice's call). J4's `projects.subsidy.qc.signoff` and J6's QC inspections are separate: a Surya Ghar flow's QC stage does not ask for a signed-off J6 inspection, and the design (phase 4 §7.1, §7.3) does not say it should; a question for the lead, not a merge fix.
