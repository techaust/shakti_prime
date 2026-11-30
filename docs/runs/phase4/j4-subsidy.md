# J4 PM Surya Ghar and subsidy gates (Phase 4, wave 2)

| | |
|---|---|
| Branch | `feat/j4-subsidy` on GitHub, from `main` `1f35b227` (J1 and J3 merged; last migration 0294) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): subsidy gates on a regulated scheme, the sanctioned load locked |
| Usage | briefed 28-11-2026, started 30-11-2026 |
| State | briefed |
| Next step | the builder |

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
