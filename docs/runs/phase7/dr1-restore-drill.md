# DR1 The restore drill as a script, and its first run (Phase 7)

| | |
|---|---|
| Branch | `feat/dr1-restore-drill` on GitHub, from `main` `747b63db` (last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the way back after losing production's data |
| Usage | briefed 30-11-2026 10:55 UTC; builder on Opus 5.5 at high effort (the seat's own account) |
| State | briefed |
| Next step | the builder, to its early check |

## Brief
Build [phase7 §4 DR1](../../03-roadmap-appendix/phase7.md#4-slices-in-detail) with question 2 as decided: point-in-time recovery is bought for production before go-live, and the drill covers both paths. The procedure it automates is [DATABASE §10](../../05-database.md#10-backups-and-recovery)'s restore drill, steps 1 to 7, and [INCIDENTS §6](../../runbooks/incidents.md#6-restore-from-a-backup). The copy's format is fixed by `infra/aws/backups.yaml`: `pg_dump --format=custom --compress=9` of the BOS's schemas as `app_backup`, its SHA-256 in the build log and the object's metadata. Points settled here:

1. **`tools/ops/restore-drill.sh`** (bash, the repository's Postgres 17 client tools, no new package):
   - Inputs: the copy's file, its expected SHA-256 (from the build log), and the target address. The target is a local Postgres, or a scratch Supabase project address the owner made. Production's project ref is refused by name, as `demoTarget` and the load seed refuse it, and every other address is refused unless `--scratch` is given.
   - It checks the hash before anything else.
   - It makes the roles and extensions of DATABASE §10 step 2 that are missing, and nothing else.
   - It runs `pg_restore --no-owner --role=postgres`, collects the errors it lists, and compares them with the expected list in the script, which the first run writes down. An unexpected error fails the drill.
   - It runs `pnpm db:verify` against the target.
   - It counts the rows of step 5's tables. With `--source <read-only address>` it compares them with the source's counts as of the copy's time where the tables allow (`created_at` up to the copy's time); without it, it prints the counts.
   - It times each step and the whole, against the 4-hour RTO, and gives the copy's age against the RPO (6 hours today; the minutes point-in-time recovery gives once bought).
   - It writes a Markdown record of the run that ends in pass or fail and names each step's figure.
2. **Point-in-time recovery:** a section of the runbook, and a `--pitr` mode of the script. That mode takes the restored project's address after the owner restores to a time in Supabase's dashboard, and runs steps 4 to 7 the same way. It cannot be run until the owner buys it; say so.
3. **The local proof:** on your slot database, migrate, seed and run the demo loader or the load seed for some volume. Make a copy exactly as CodeBuild makes it (the same `pg_dump` flags and schemas, a helper `tools/ops/make-copy.sh` for local use only). Restore it with the script into a second local database. Commit the record as the drill's first run on a local Postgres in `docs/04-architecture-appendix/restore-drill.md`, with the expected `pg_restore` error list. The first run on a scratch Supabase project is the owner's: write its steps.
4. **Quarterly:** a reminder the owner sees. A row in `docs/13-client-packs/exit-gate-actions.md`'s calendar, or the existing jobs check naming the last drill's date if a record of it is kept in the database (settle which, simplest first). INCIDENTS §6 and DATABASE §10 updated from the first run, in single targeted lines by hand.
5. **No secret** in the script, the record or the logs: addresses are read from the environment and printed with the password masked.

**Early check (Tier A):** once the script, the local copy helper and the first local run's record are committed, write a short report, push `report: dr1-restore-drill early check`, then stop.

Files owned: `tools/ops/`, the restore-drill appendix page, the runbook lines.

Do not touch: `infra/aws/backups.yaml` (the copy job), the application.

Review checklist: production can never be the target; the hash is checked first; an unexpected restore error fails the drill; counts and timings are recorded; no password is printed or written.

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

**Built beside you (from 30-11-2026):** Phase 6's AU1 and Phase 7's DP1, HP1, LT1 and SR1 part two, each on its own seat; the integration queue of Phases 3 to 5 merges meanwhile (J3, H3, FN3, J6, FN4, F4, D2, TC3, J9, TC4), so `main` moves under you: touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.
