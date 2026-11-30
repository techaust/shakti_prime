# LT1 Load test harness and the staging run (Phase 7)

| | |
|---|---|
| Branch | `feat/lt1-load-test` on GitHub, from `main` `4534c16e` (last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | briefed 30-11-2026 06:45 UTC; builder on Opus 5.5 at high effort (the seat's own account), started 30-11-2026 06:35 UTC by the VM's clock |
| State | briefed |
| Next step | the builder, to its early check |

## Brief
Build [phase7 §4 LT1](../../03-roadmap-appendix/phase7.md#4-slices-in-detail)'s harness with question 1 as decided (k6, a workflow started by hand against staging). The staging run itself is the owner's: it needs the owner's yes and staging's compute raised for its hours. Points settled here:

1. **Scenarios** in `tools/load/` as k6 scripts:
   - ingestion: 10,000 leads a day with bursts, through the website lead route with its signature;
   - callers working queues: 100 users;
   - quote and order creation;
   - an import;
   - ⌘K search.
   Thresholds come from NFR-01 as k6 checks, each named after its requirement.
2. **Safety:** the scripts refuse any base URL other than the staging site or a local `next start` (a check at start, not a flag), and use their own test accounts. No production run, ever.
3. **Volume:** a seeding script reaches the target volume through the domain commands and the import path, never raw inserts. Run it locally against your slot database to prove it. Its staging run is the owner's, with the load run.
4. **The workflow:** `.github/workflows/load-test.yml`, `workflow_dispatch` only, inputs for the scenario and the duration, the staging environment's URL and test-account secrets (the owner's to add; list their names), and k6 from its official action or image pinned by commit SHA. Results go to the job summary and an artifact. It is a checks change.
5. **Local proof:** the lead runs one short scenario locally at integration, since a seat cannot run Docker or install k6. Validate the scripts with `node --check` and the repository's typecheck where it applies. Write `docs/04-architecture-appendix/load-test.md` with how to run each scenario, and leave its staging results table empty for the owner's run.

**Early check (Tier B):** once the scenarios, the URL guard and the seeding script (proven locally) are committed, push `report: lt1-load-test early check` and stop.

Files owned: `tools/load/`, the load-test workflow, the load-test appendix page.

Do not touch: application code. A regression the scenarios find becomes a follow-up in the report.

Review checklist: no run can reach production; the volume goes through commands; the thresholds are NFR-01's; the secrets are named, never written.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 7 design](../../03-roadmap-appendix/phase7.md) (§1 to §6, and your slice's lines in §4) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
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
- **Migrations:** number yours after `main`'s last (0291 on 30-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (from 30-11-2026):** Phase 6's AU1 and Phase 7's DP1, HP1, LT1 and SR1, each on its own seat; the integration queue of Phases 3 to 5 merges meanwhile (J3, H3, FN3, J6, FN4, F4, D2, TC3, J9, TC4), so `main` moves under you: touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.
