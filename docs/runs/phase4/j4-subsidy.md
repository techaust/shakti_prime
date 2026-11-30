# J4 PM Surya Ghar and subsidy gates (Phase 4, wave 2)

| | |
|---|---|
| Branch | `feat/j4-subsidy` on GitHub, from `main` `1f35b227` (J1 and J3 merged; last migration 0294) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): subsidy gates on a regulated scheme, the sanctioned load locked |
| Usage | briefed 28-11-2026, started 30-11-2026 (Opus 5.5 at high, the seat's own account) |
| State | done |
| Next step | the lead: review, integration, the Linux baselines of `subsidy.spec.ts` |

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


## Review

### 30-11-2026, slice reviewer (cloud VM, worktree `/home/user/shakti-wt/j4-subsidy`, Postgres 54331), Tier A
In progress: the security suite runs on this slot; the findings follow when the journeys have run.
