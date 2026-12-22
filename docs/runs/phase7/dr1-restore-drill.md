# DR1 The restore drill as a script, and its first run (Phase 7)

| | |
|---|---|
| Branch | `feat/dr1-restore-drill` on GitHub, from `main` `747b63db` (last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the way back after losing production's data |
| Usage | briefed 30-11-2026 10:55 UTC; builder on Opus 5.5 at high effort (the seat's own account) from 30-11-2026 10:56 UTC to 11:15 UTC (stopped blocked) and 11:50 to 12:25 UTC (to the early check); the lead's local run (second) on Opus 5.5 at high effort, 30-11-2026 20:10 to 20:40 UTC; the builder's fix rounds on Opus 5.5 at high effort, 30-11-2026 20:50 to 21:20 UTC and 21:35 to 22:00 UTC |
| State | merged (#338, 30-11-2026) |
| Next step | the owner's scratch drill on a copy made after exit-gate action 19 |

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

## Report

### 30-11-2026 seat (cloud VM worktree `/home/user/shakti-wt/dr1-restore-drill`, Postgres 54331): blocked
**The question.** The first run on a local Postgres (Brief point 3, and the early check) needs the PostgreSQL 17 client tools, and this VM has only the 16 client (`/usr/lib/postgresql/16`, `postgresql-client-16`). `pg_dump` 16 refuses the slot's Postgres 17.6 (`aborting because of server version mismatch`, tried), and `pg_restore` 16 cannot read a copy made by `pg_dump` 17. The 17 tools exist on the VM only inside Docker's image storage, the local `postgres` role is no superuser and lacks `pg_execute_server_program` (no way to run the server's own tools), and installing a package is not mine. The lead's choice: install `postgresql-client-17` on the VM (the PostgreSQL project's apt source, as the backup job's install phase does) or name its folder in `PG_BIN`, then start me again with the note continue; or have the local run made on the PC, whose PostgreSQL 17 client DATABASE §10 step 3 names. The continuation is the five steps of the page's *The local run*: `make-copy.sh`, a database `drill_restore` made with SQL on 54331, the restore with `--source`, the expected errors written into `EXPECTED_RESTORE_ERRORS` with their `--list` lines, and the record under *Runs*; then DATABASE §10 step 3's list and INCIDENTS §6 from that run.

**Built** (commits `8898f3a6e`, `cf55435b5` and this report):
- `tools/ops/restore-drill.sh`: DATABASE §10 steps 1 to 7 as one script ending in a Markdown record (pass or fail), and `--pitr` for steps 4 to 7 on a project restored to a time. The SHA-256 is checked before any tool runs or anything connects; production's ref (read from `PRODUCTION_PROJECT_REF` in `packages/db/src/backup-login.ts`, as written, in capitals or percent-encoded) and `BOS_ENVIRONMENT=production` are refused whatever else is given; any address not on this machine needs `--scratch`; an address with settings (`?`) or several hosts is refused; a copy goes only into a target without the BOS's tables. Step 2 makes only the missing roles and extensions; step 3 reads every `pg_restore` error with its TOC entry, and an error off `EXPECTED_RESTORE_ERRORS` (empty until the first run), or a count of ignored errors the log does not account for, fails the drill; step 4 runs `pnpm db:verify` on the target; step 5 counts the six tables and, with `--source`, compares them with the source for rows made before the copy's time; step 6 asks the person at the terminal; step 7 records the whole time against the 4-hour RTO and the copy's age against the RPO. Each step is timed. Addresses come only from the environment (`RESTORE_TARGET_URL`, `RESTORE_SOURCE_URL`, `DATABASE_CA_CERT`); the tools get each address without its password (through `PGPASSWORD`), and every line printed or recorded passes a filter that masks the passwords as written and decoded.
- `tools/ops/make-copy.sh`: the local copy as CodeBuild makes it (the schemas read from `infra/aws/backups.yaml`, `--format=custom --compress=9`, as `app_backup` through `--role`, the same table check, UTC, the same `Kept … (SHA-256 …)` line); local addresses only.
- `tools/ops/restore-drill-test.sh`: 50 checks with a stand-in `pg_restore` and the real `psql` on its own database `drill_test` (made and dropped): every refusal, the hash first with no tool called, the error reading (entries with spaces, a second error of an entry, an error outside the entries, the ignored count), an unexpected error failing step 3 and listed in the record, the count mismatch, a clean restore reaching step 4, the extensions made, no password on any command line, the screen or the record, and `--pitr` on the slot database (pass, compared with a source, the same database under another name refused, an old restore point failing step 7).
- `docs/04-architecture-appendix/restore-drill.md` (what the script does, the local run, the owner's run on a scratch project, point-in-time recovery, the expected errors, the runs), its row in the appendix readme, action 19 in `docs/13-client-packs/exit-gate-actions.md` (the quarterly reminder), and one line each in DATABASE §10 (the script; `webhook_receiver` in step 2) and INCIDENTS §6.

**Checks:**
- `bash tools/ops/restore-drill-test.sh` (through the lock): `restore-drill-test: every check passed`, 50 checks.
- `--pitr` on the migrated, seeded slot database after `e2e:seed`, by hand: steps 4 to 7 pass (`db: every migration is applied as it is on disk`; entities 4, accounts 93, opportunities 65, stock movements 17, `payments` not in the database yet, the month's audit rows 460).
- `pnpm format:check` (through the lock): `All matched files use Prettier code style!`.
- `python3 tools/integration/check-doc-links.py`: `bad 5`, the same five as before this slice (four paths in older run files and this run file's orphan entry); none new.
- Not run, as no TypeScript, schema or application file changed: typecheck, ESLint, the unit tests, the security suite, the build and `js-budget`. No list or search was added, so no `EXPLAIN (ANALYZE)`.
- Skills loaded: none (the brief names none; `add-command` and `add-table` do not apply).

**Assumptions (calls the brief did not settle):**
1. `webhook_receiver` is made in step 2 too: the copy grants to it and the migrator makes it, while DATABASE §10 step 2 left it out; the line is updated.
2. `--source` is a flag and its address is `RESTORE_SOURCE_URL`, so no address is ever on the command line (point 5). The source's login must read past the policies (production's migrator address in a real drill), and the script reads it only in read-only transactions.
3. An address carries no settings; a hosted one is reached with `PGSSLMODE=verify-full` and the certificate from `DATABASE_CA_CERT`, as the backup job does, because `db:verify`'s driver and libpq read an address's settings differently.
4. The copy's time is the archive's own time (`Archive created at`), read with `TZ=UTC0`, since pg_dump keeps it in the copying machine's local time and CodeBuild runs in UTC. The comparison counts rows made more than 5 minutes before it (a transaction in flight at the copy), on `created_at`, and `moved_at` for `stock_movements` (it has no `created_at`; set by default at insert); a table missing at both ends (`payments` today) is recorded, not failed; more rows in the restore pass as rows removed at the source since.
5. Over the RTO or the RPO fails the drill: 6 hours for a copy, NFR-03's 5 minutes for point-in-time recovery, `--rpo-minutes` otherwise. Step 6 with no person at the terminal is recorded as not checked and does not fail; the whole time then stops before it.
6. The quarterly reminder is a row in exit-gate actions (the simpler of the two), in the first week of January, April, July and October.
7. The expected-error key is the TOC entry's type, name and owner with the error text, without the entry's numbers, which change from copy to copy.

**Open, for the lead:**
- Step 6 on a scratch project needs a site that uses it, with the login roles' passwords and production's sign-in secret (the two-step codes are sealed with it); how that site is set up is not settled here, and the page says the lead sets it up before the owner's run.
- The dashboard path for point-in-time recovery into a new project (Database › Backups › Point in time) is written from Supabase's documentation as I know it, not read from a project; the owner confirms it once point-in-time recovery is bought.
- `restore-drill-test.sh` is not in CI (no `package.json` script may change in this slice); it runs by hand, as `heavy-queue-test.sh` does.

#### 30-11-2026, the lead: answer to the blocked question
Do not install anything. Give both scripts one option for where the Postgres 17 client tools are, read from the environment (for example `PG_TOOLS`, a directory or a command prefix such as `docker exec -i <container>`), defaulting to the tools on the `PATH`; check the tools' major version at the start and refuse anything below 17 with a plain sentence. Test the option in `restore-drill-test.sh` with the stand-ins. The first local run (Brief point 3) is the lead's at integration, through the Postgres 17 tools in the local Docker image; write in the page how the lead runs it, and leave its record's place empty. The open points you list (step 6's site, the dashboard path for point-in-time recovery) stay open for the lead and the owner. Then `report: dr1-restore-drill early check`.

### 30-11-2026 seat (cloud VM worktree, Postgres 54331): early check
Done as the lead's answer says; commits `482c1266b`, `e1310fd8d` and this report.

**`PG_TOOLS`, in both scripts.** It names where the PostgreSQL 17 client tools are: a folder that holds them, or a command that the tool's name and arguments follow (for example `docker run … <image>`). When it is empty, the scripts use the tools on `PATH`. `PG_BIN` is gone.
- **Version check.** The tools are checked at the start: `psql`, plus `pg_restore` for a copy, or `pg_dump` and `pg_restore` in `make-copy.sh`. Anything below 17 is refused in one sentence, for example "The drill needs the PostgreSQL 17 client tools, and pg_restore in the folder PG_TOOLS names is 16.4. Name the version 17 tools in PG_TOOLS." A `PG_TOOLS` that runs nothing is refused too. In the drill the check comes straight after step 1, because the review checklist keeps the SHA-256 first. Nothing connects before the check.
- **The copy on standard input.** The copy now reaches `pg_restore` on its standard input, for the listing and the restore, and `pg_dump` writes to its standard output. This works the same wherever the tools run. A copy made this way carries no offsets of its tables' data, which matters only to a restore that skips around, and the drill reads the copy from start to end.
- **A command only for this machine.** A command in `PG_TOOLS` is refused for a hosted target or source, because the certificate file would not reach the tools.

**The first local run is the lead's.** The page's *The local run* says how: `PG_TOOLS="docker run --rm -i --network host -e PGPASSWORD -e PGAPPNAME -e PGCONNECT_TIMEOUT -e TZ <the image of compose.yaml>"`.
- The tools then reach the worktree's Postgres at the same address as `pnpm db:verify`, and `-e` passes them the password, the time zone and the session's name.
- `docker exec -i <the slot's container>` does not fit, because inside the container the database is on 5432, not the worktree's port.
- The record's place under *Runs*, *The first local run*, is empty.
- I have not run Docker. The image's tools on `PATH` under `docker run`, and whether the image's entry point passes the command through, are unproven: the lead's `$PG_TOOLS pg_restore --version` shows both.

**A change found by the test.** `make-copy.sh` can no longer take `app_backup`'s role with `--role`. The local `postgres` is not a superuser on the Supabase image, and the migrator's grant of `app_backup` carries neither SET nor INHERIT (`permission denied to set role "app_backup"`). The helper therefore copies as the local migrator, which reads past the policies as `app_backup` does on production. Everything else matches the backup job: the schemas, the flags, the table count check, UTC and the last line. The page says so.

**Checks:**
- `bash tools/ops/restore-drill-test.sh`, through the lock, on the migrated and seeded slot database: `restore-drill-test: every check passed`, 72 checks (50 before). The 22 new ones cover:
  - the tools' versions: `pg_restore` 16, `psql` 16 in a folder and on `PATH`, `pg_dump` 16;
  - a `PG_TOOLS` that runs nothing, and a command in `PG_TOOLS` with a hosted target;
  - every tool run through a command in `PG_TOOLS`, and the tools on `PATH` with no `PG_TOOLS`;
  - the copy listed and restored from standard input, and never named by its path;
  - `make-copy.sh`: the backup job's flags and the six schemas, no password on a command line or the screen, a copy missing tables not kept, a remote address refused, and a copy made through a command.
- `pnpm format:check`, through the lock: `All matched files use Prettier code style!`.
- `check-doc-links.py`: `bad 5`, the same five as before the slice.

**Still open (the lead's and the owner's):** step 6's site on a scratch project, and the dashboard path for point-in-time recovery into a new project.

### 30-11-2026 lead's local run (cloud VM, worktree `/home/user/shakti-wt/dr1-restore-drill`, Postgres 54346): blocked
The page's *The local run*, steps 1 to 6, with `PG_TOOLS="docker run --rm -i --network host -e PGPASSWORD -e PGAPPNAME -e PGCONNECT_TIMEOUT -e TZ <the image of compose.yaml>"`; `$PG_TOOLS pg_restore --version` printed `pg_restore (PostgreSQL) 17.6`, and `pg_dump` and `psql` 17.6, so the image's entry point passes the command through. **It did not pass: step 3 found a real gap outside this slice's files, so I stopped as the brief says.**

**The gap.** The backup job copies the schemas `public app audit_archive audit_partitions crm_partitions drizzle` (`SCHEMAS` in `infra/aws/backups.yaml`), and `app_backup`'s grants cover the same six. The migrations also make `messaging_partitions` (the WhatsApp slice), which holds every partition of `whatsapp_messages` (DATABASE §7). A copy therefore holds the parent `whatsapp_messages` empty and none of its rows, while `whatsapp_message_keys` (in `public`) keeps its 18 rows, so `pg_restore` cannot add `whatsapp_message_keys_message_fk`. On production every copy so far lacks every WhatsApp message. The job's table check does not see it, because it counts only the tables of the schemas it copies. `app_backup` has neither usage on `messaging_partitions` nor select on its tables (checked on the slot database), so the fix is in two places outside this slice: a migration granting `app_backup` usage, select and the default privileges on `messaging_partitions`, and `messaging_partitions` added to `SCHEMAS` in `infra/aws/backups.yaml`. `make-copy.sh` reads the schemas from that template and its test names the six flags, so both follow by one line. A guard against the next schema being missed is the lead's call. One option is a unit test that every schema the migrations create is in `SCHEMAS`. Another is the job's table check counting the tables of every schema that is not Supabase's.

**Each step, with its time:**
1. `fresh-db.sh shakti-pg-dr1-restore-drill 54346`: 15 s. `pnpm db:migrate && pnpm db:seed && pnpm --filter web e2e:seed` (through the lock): 35 s. The demo loader (`demo-data.ts load`) took the local target and made 81 changes and 11 demo accounts in 6 s. The demo log held set-password links and was deleted at once.
2. `make-copy.sh`: 2 s. `Kept …/local.dump (SHA-256 becbcfee297a8496f6a88a6e9ba2a6630df4e8a1227b5d3f202b02d1d3bb6926), the data of 158 tables, 2.3M` (2,359,845 bytes; archive time 2026-11-30 12:24:48 UTC, 3,757 TOC entries).
3. `drill_restore` was made with SQL on 54346, and the drill was run with `--source` (`< /dev/null`, no person at the terminal): 10 s, fail at step 3. Steps 1 and 2 passed: the extensions `pg_trgm`, `btree_gist` and `vector` were made, and the seven roles were already there. `pg_restore` listed 5 errors.
4. The errors, read one by one:
   - Four are expected and are now in `EXPECTED_RESTORE_ERRORS`, each with its `--list` line under the page's *Expected pg_restore errors*: `SCHEMA public pg_database_owner` (`schema "public" already exists`), and `DEFAULT ACL … FOR SEQUENCES / FUNCTIONS / TABLES supabase_admin` (`permission denied to change default privileges`). The last three are Supabase's own default privileges in `public`; only `supabase_admin` may set them, and the BOS makes nothing as it.
   - The fifth, `FK CONSTRAINT whatsapp_message_keys whatsapp_message_keys_message_fk postgres`, is the gap above. It is not a fault of the script, so it stays off the list.
   - A second run on a dropped and recreated `drill_restore` took 8 s: step 3 failed with `errors listed: 5, not on the expected list: 1`, as it should.
5. **Diagnosis only, not a record:** a copy made by hand through `PG_TOOLS` with the same flags, as the migrator, with `--schema=messaging_partitions` added. Its SHA-256 is `8baba14a…ee53fe3`, with the data of 163 tables. It restored into a recreated `drill_restore` and passed in 16 s:
   - step 3: 4 errors, all expected, 163 tables' data restored;
   - step 4: `db: every migration is applied as it is on disk`;
   - step 5: entities 4, accounts 98, opportunities 71, stock movements 17, `payments` in neither database, audit rows of 2026-11 541, all the same as the source;
   - step 6: not checked, as no person was at the terminal;
   - step 7: whole drill 15 s against the 4-hour RTO; the copy was 1 min 24 s old against the 6-hour RPO.

   Step 5's comparison counts only rows made more than 5 minutes before the copy. On a database seeded minutes earlier that is almost none (opportunities 1, stock movements 2, the rest 0), so the local run proves the totals more than the comparison does. A run on an older database, or the owner's on production's copy, tests the comparison properly.
6. Not done, because nothing passed on the backup job's copy: the record under the page's *Runs*, and DATABASE §10 step 3's list and INCIDENTS §6 from it. The page's status lines now say the first attempt stopped on this gap. Step 6 (the sign-in) is not checked, with no person at the terminal.

**Changed** (this commit):
- `tools/ops/restore-drill.sh`: `EXPECTED_RESTORE_ERRORS` now holds the four entries, each with a comment saying why it is expected.
- `tools/ops/restore-drill-test.sh`: the unexpected case now has one expected and three unexpected errors. Among the unexpected is the same `DEFAULT ACL … FOR TABLES` error owned by `postgres`, not `supabase_admin`, which stays unexpected. A new case with only the four expected errors passes step 3.
- The page: its status lines, and *Expected pg_restore errors* with the list lines and the gap.

**Checks:**
- `bash tools/ops/restore-drill-test.sh` (through the lock): `restore-drill-test: every check passed`, 77 checks (72 before).
- `pnpm format:check` (through the lock): `All matched files use Prettier code style!`.
- `check-doc-links.py`: `bad 5`, the same five as before.
- No password in any record or log of the runs (searched for the local password: 0 matches in each).

The scratch copies, the records and `drill_restore` were removed afterwards.

**Calls I took:** the four expected errors are written in now, though no run has passed, because each was read and the diagnostic run shows they are the only ones once the gap is closed. The diagnostic copy was made by hand and not with `make-copy.sh`, because the helper reads the schemas from `infra/aws/backups.yaml`, which this slice may not touch.

### 30-11-2026 lead's local run (second) (cloud VM, worktree `/home/user/shakti-wt/dr1-restore-drill`, Postgres 54346): local run passed
**`main` taken in** (commit `3b01a3c67`, pre-merge `3639328e9`): #331 (`messaging_partitions` in `SCHEMAS` of `infra/aws/backups.yaml` and in `app_backup`'s grants, with the guard test `packages/db/src/backup-schemas.test.ts`) and #336. One conflict, in `docs/13-client-packs/exit-gate-actions.md`: `main` took action 19 (the backup stack's update), so the drill's quarterly reminder is now action 20, and the page cites both. `pnpm install --offline --frozen-lockfile`: up to date. DR1 has no migrations to move. `restore-drill-test.sh`'s make-copy flags check now names the seven schemas.

**The run**, as the page's *The local run* says, with `PG_TOOLS="docker run --rm -i --network host -e PGPASSWORD -e PGAPPNAME -e PGCONNECT_TIMEOUT -e TZ <the image of compose.yaml>"` (`pg_restore`, `pg_dump` and `psql` 17.6):
1. `fresh-db.sh shakti-pg-dr1-restore-drill 54346`: 12 s. `pnpm db:migrate && pnpm db:seed && pnpm --filter web e2e:seed` through the lock: 33 s. The demo loader on the local target: 81 changes in 5 s; its log (set-password links) deleted at once.
2. `make-copy.sh` (the seven schemas): 2 s. `Kept …/local.dump (SHA-256 adb0fb1d75d10728ef678c0383ccdfdf5a936fee923180f1743cb2c99d4b494c), the data of 167 tables, 2.4M` (2,473,440 bytes; archive time 2026-11-30 20:19:03 UTC; 3,937 TOC entries).
3. `drill_restore` made with SQL on 54346; the drill with `--source` and `--record`, `< /dev/null`: **pass**.
   - 1 the copy: pass, 0 s (SHA-256 matches).
   - 2 roles and extensions: pass, 5 s (made `pg_trgm`, `btree_gist`, `vector`; the seven roles there already).
   - 3 restore: pass, 3 s; 4 errors, all on the expected list (`SCHEMA public pg_database_owner`, and Supabase's `DEFAULT ACL … FOR SEQUENCES / FUNCTIONS / TABLES supabase_admin`); the data of 167 tables restored.
   - 4 `db:verify`: pass, 2 s (`db: every migration is applied as it is on disk`).
   - 5 row counts: pass, 10 s. Restored totals: entities 4, accounts 105, opportunities 71, stock movements 17, `payments` in neither database, audit rows of 2026-11 553. Rows made before the copy's time less 5 minutes, restore and source the same: 0, 4, 1, 2, -, 0.
   - 6 sign-in: not checked (no person at the terminal).
   - 7 recovery targets: pass; the whole drill 22 s against the 4-hour RTO; the copy 11 s old at the start against the 6-hour RPO.
4. Beside the record (by hand, read-only): `whatsapp_messages` 27 rows and `whatsapp_message_keys` 21 in both databases, and `messaging_partitions` with its 5 partitions in the restore, so the gap of the first attempt is closed.

**Written from it:** the record under the page's *Runs › The first local run*, with a note that step 5's comparison is thin on a database seeded minutes before (the owner's run on production's copy tests it properly); the page's status lines (local run passed; the owner's run waits for a copy made after production's backup stack is updated, action 19); *Expected pg_restore errors*' paragraph on the gap, now closed; DATABASE §10 step 3 (the four entries named, kept in `EXPECTED_RESTORE_ERRORS`); INCIDENTS §6 (the run's time, and timing each run against the RTO). One line each, by hand.

**Checks:**
- `bash tools/ops/restore-drill-test.sh` (through the lock): `restore-drill-test: every check passed`, 77 checks.
- `pnpm format:check` (through the lock): `All matched files use Prettier code style!`.
- `python3 tools/integration/check-doc-links.py`: `bad 8`, the same eight as on the tree without this commit's edits (four paths in older run files and three orphan run files, this one among them); none new.
- No password in the record, the drill's log, the preparation log or the checks' log: each of the six local passwords of `.env` searched, 0 matches. The only matches anywhere are the repository's committed local default (`.env.example`, `compose.yaml`, `tools/integration/lib.sh`) and other checkouts' copies of those files.

**Cleaned up:** `drill_restore` dropped (`drill_test` too, by the test itself: 0 of either left), the copy, the record and the logs removed from the scratch folder.

**Calls I took:** the drill's reminder renumbered to action 20, since `main`'s action 19 came first; the record placed under a `####` heading below *The first local run* as the script wrote it, after a short paragraph on how the run was made; the WhatsApp counts checked by hand beside the drill, as that was the first attempt's gap, and not added to the script's step 5 (its tables are DATABASE §10 step 5's).

**Still open (the lead's and the owner's):** step 6's site on a scratch project; the dashboard path for point-in-time recovery into a new project; the owner's run needs a copy made after action 19.

### 30-11-2026 seat (cloud VM worktree, Postgres 54332): fixes
The seven findings the lead's triage kept (review 1 to 7), each with its test, as the triage settled them; commits `c740d5ef2`, `f6e16c41b` and this report. The Review section's statuses are unchanged.

1. **No password on any command line.** `scrub` now exports each password with the shell's own `export`, in a subshell that then runs `exec awk`, so no `env` process ever starts with them. Elsewhere the passwords already reached tools only through `PGPASSWORD`, and `db:verify` only through its environment.
   - *Test:* `restore-drill-test.sh` runs a copy drill, a point-in-time drill with `--source`, and `make-copy.sh` under `strace -f -e trace=execve`, which records the command line of every process they start. Where strace is missing, the test reads `/proc/<pid>/cmdline` of every process while the run lasts. The database password appears in none of them.
2. **Point-in-time recovery into a new project only.**
   - The page names **Database › Backups › Restore to new project**, and says in bold never to use the *Point in time* tab's restore, which rewinds production itself.
   - The note that the owner confirms the names on the project once point-in-time recovery is bought stays.
   - `--pitr` refuses production's ref as before, through the same `check_target`.
3. **The source is `app_backup`.**
   - A source not on this machine must name the user `app_backup` (`app_backup.<ref>` on the pooler), checked before anything connects. Once connected, it must sign in as `app_backup`. The project's `postgres` or migrator address is refused with a plain sentence.
   - A local source stays the local migrator (`app_backup` has no password locally).
   - The page's owner step 4 reads the address from the backup secret the owner holds.
   - *Tests:* a hosted source as `postgres.<ref>` and as another login are both refused, and nothing connects.
4. **The owner's run is complete, and every production secret stays in the owner's hands.**
   - A new `--set-passwords` option works on a scratch project only, at a terminal. At step 6 it has the person at the terminal give `app_user`, `auth_service`, `outbox_publisher` and `app_reader` new passwords through psql's `\password`, which asks on the terminal, shows nothing and sends the server only the hash.
   - The page's owner steps 1 to 9 cover the whole run:
     - the site, either a second Git Bash window with the four addresses and production's `BETTER_AUTH_SECRET` (from the vault via `copy-production-secret.ps1`) typed into `read -rs` prompts, `BOS_ENVIRONMENT=local` and `pnpm --filter web start`, or the same values in a Vercel preview project the owner fills in the dashboard;
     - the sign-in;
     - the clean-up: the window closed or the Vercel project deleted, and the scratch project and the copy deleted.
   - The lead never sees a secret (DEPLOY §1 step 4 d, §4).
   - *Tests:* `--set-passwords` is refused on a database on this machine and without a terminal (nothing connects), and it calls `\password` for each of the four roles with no password on a command line.
5. **One `@` rule for every parser.**
   - Every parser now splits an address as libpq does: the authority runs to the first `/`, the user and password to its first `@`, and the user to the first `:`. `url_password`, `url_host`, `url_user`, `mask_url` and `url_without_password` share these helpers.
   - `check_address` refuses, with a plain sentence, an address with more than one `@`, or one with an `@` after the first `/` (a `/` written as it is in the password): "Write @ as %40 and / as %2F (and : ? # as %3A %3F %23)."
   - The page's owner step 4 says to encode these characters.
   - *Tests:* the `@` and `/` cases for the target and the source; nothing connects and no part of the password is shown. Also checked: the host, the user and a user with no password parse right.
6. **libpq's environment.**
   - `pg_run` unsets `PGHOST`, `PGHOSTADDR`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGSERVICE`, `PGSERVICEFILE`, `PGPASSFILE` and `PGOPTIONS` for every tool. That is the triage's seven, plus `PGHOST` and `PGOPTIONS`, as the review proposed. `db:verify` runs with the same variables (and `PGPASSWORD`) unset.
   - An IP literal or any host not on this machine needs `--scratch`, as before; I kept that rule rather than the review's pooler-only form, as the triage worded it.
   - *Tests:* a point-in-time drill with all of these set to misleading values (`PGHOSTADDR` an unroutable address, a missing service) still passes. `203.0.113.5`, `[2001:db8::1]` and `db.example.invalid` are each refused without `--scratch`.
7. **Step 3's two new failures.**
   - It fails when `pg_restore` exits 1 having named no error. This check runs after the ignored-count check, so a count mismatch keeps its own message.
   - It fails when fewer tables' data were restored (`processing data for table`) than the listing's `TABLE DATA` entries. The figure now reads "restored: N, of M".
   - *Tests:* a silent failure, one of three tables restored, and three of three passing. The stand-in restore now prints one `processing data` line per table.

**Beyond the seven:**
- `--started` now counts the whole time in copy mode too (review 8, a two-line move); the owner's steps give the time the recovery began. Tested.
- The test now stops at the start with "migrate and seed first" when the database is not migrated (part of review 10).
- Review 9 to 12 are otherwise left for the lead: no "not checked" in the result line, the two `--pitr` refusal cases, the readme row, action 20 and DATABASE §10's address line. The encoding sentence of 12 is in, with 5.

**Checks:**
- `bash tools/ops/restore-drill-test.sh`, through the lock, on the slot database migrated and seeded through the lock: `restore-drill-test: every check passed`, 111 checks (77 before). The strace path ran here.
- `pnpm format:check`, through the lock: `All matched files use Prettier code style!`.
- `check-doc-links.py`: `bad 13`, the same thirteen as at the review's commit `b8f1690d4` (the review's own `file:line` references among them); none new.
- Not run, because no TypeScript, schema or application file changed: typecheck, ESLint, the unit tests, the security suite and the build.

**Not checked:**
- psql's `\password` on a real terminal against a Supabase project.
- The owner's site with `BOS_ENVIRONMENT=local` against a hosted database. `localRuntime()` asks only for a local `BETTER_AUTH_URL` and no Vercel, and `connectionOptions` takes the certificate, so I expect it to start, but it has not been run.
- The Supabase dashboard's names, as before.

### 30-11-2026 seat (cloud VM worktree, Postgres 54332): fixes 2
I fixed the re-check's R1 to R4 as the lane note settled them, each with a test where code changed. The commits are `6a2d70a90` and this report. The Review section's statuses are unchanged.

- **R1: the address checks now run before step 1.**
  - `check_address` checks `RESTORE_TARGET_URL`, and `RESTORE_SOURCE_URL` when `--source` is given, right after the arguments are read. This runs before step 1 and before any record can be written.
  - A malformed address is now refused with nothing written, so no part of its password is shown. The check reads only the text, so the SHA-256 still comes before anything runs or connects.
  - *Tests:* a wrong SHA-256 combined with a raw `/` or a raw `@` in the target's password, and with a raw `/` in the source's. Each is refused (exit 2) with no record, step 1 never runs, and `secret` appears nowhere in the output.
- **R2: `--set-passwords` stays off the BOS's own projects.**
  - It now needs `--scratch`.
  - It refuses a target that names any hosted BOS project. `hosted_refs()` reads production's ref from `backup-login.ts` and dev's and staging's from the `project-ref` lines of `.github/workflows/migrate.yml`. Refs are matched as written and percent-decoded, in any case.
  - If fewer than three refs can be read, the script refuses (fails closed).
  - *Tests:* dev's and staging's refs (the test reads them from `migrate.yml` itself) are each refused, with nothing connected, and so is a percent-encoded dev ref.
- **R3: the owner's step 7 keeps only the local `next start` path.**
  - The Vercel alternative is gone, along with its clean-up in step 9.
  - Step 7 says why: `BOS_ENVIRONMENT=local` counts only off Vercel. On Vercel the build counts as hosted and needs production's vendor, mail and queue values, which would send the copy's waiting updates and mail to real workers and customers.
  - The intro now says every secret goes into a hidden prompt.
- **R4: psql's `\password` on Windows, and a rehearsal before the real drill.**
  - When `MSYSTEM` is set (Git Bash on Windows), `set_login_passwords` runs `psql` under `winpty`, as Git Bash's own `psql` alias does. Without `winpty` it stops at step 6 and points to the page.
  - The owner's step 6 says this. It also gives the PowerShell way to set the four passwords by hand if the question does not appear: `$env:PGSSLMODE`, `$env:PGSSLROOTCERT`, then `psql -h … -U postgres.<scratch ref> -c '\password <login>'`, with every password typed into psql's hidden questions.
  - The intro says, in bold, that the owner tries steps 1 to 9 once with the lead on a call, on a scratch project made for the try, before the first real drill.
  - *Tests:* with `MSYSTEM` set and a stand-in `winpty` on `PATH`, all four `\password` questions run under `winpty`; with `MSYSTEM` unset, none do.
- **Page rows.** The page's "Before anything" row now names the address check, and the refusals row names the `--set-passwords` rules.

**Checks:**
- `bash tools/ops/restore-drill-test.sh`, through the lock, on the slot database after migrating and seeding it through the lock: `restore-drill-test: every check passed`, 129 checks (111 before).
- `pnpm format:check`, through the lock: `All matched files use Prettier code style!`.
- `check-doc-links.py`: `bad 13`, the same thirteen as at `b8f1690d4` and `aa3ae77d3`; none new.
- Not run, because no TypeScript, schema or application file changed: typecheck, ESLint, the unit tests, the security suite and the build.

**Not checked:** psql's `\password` under a real `winpty` and a real terminal; the PowerShell path; the owner's site against a hosted database. The rehearsal of R4 is where these are tried.

## Review

### 30-11-2026 reviewer (cloud VM worktree, Postgres 54331), over `1afcdc5c1`
Tier A, on Opus 5.5 at high effort. Read the whole diff (`git diff origin/main...feat/dr1-restore-drill`: `tools/ops/` and the documents only), every line of both scripts, the test, the page and the lead's two local runs. Ran `bash tools/ops/restore-drill-test.sh` through the lock: on the slot database as found (not migrated) 13 checks failed; after `pnpm db:migrate && pnpm db:seed` on it, `restore-drill-test: every check passed` (77). Probed the refusals by sourcing the script and calling `check_target`, `url_host`, `mask_url` and `scrub` with made-up addresses (TEST-NET and `.invalid` hosts, made-up passwords). No Docker, no copy made, nothing hosted.

**Verdict: two high findings block the merge; both are one-line fixes.**

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | High | `tools/ops/restore-drill.sh`:146-148 (`scrub`) | The passwords reach a command line. `env "${env[@]}" awk …` runs `/usr/bin/env` (not a builtin) with `SCRUB_0=<password as written> SCRUB_1=<password decoded>` as its arguments; only awk then gets them through its environment. The header's "never its arguments" holds for awk, not for `env`. The test's "no password on any command line" reads the stand-ins' call list only, so it cannot see this. | `scrub` runs for each query, about 30 times a run. In the owner's run, `SECRETS` holds production's `postgres` password (the source). Each call puts it in the process table (`ps`, `/proc/<pid>/cmdline`) until `env` execs awk. On the owner's Windows PC, `env.exe` is a Windows process, so process-creation auditing (event 4688 with command lines) or Defender's telemetry keeps the password. Probe: an `env` shim on `PATH` logged `env argv: SCRUB_0=made-up-pw%21 SCRUB_1=made-up-pw! awk …`. | Set the variables with the `export` builtin in a subshell and exec awk: `( for i in "${!SECRETS[@]}"; do export "SCRUB_$i=${SECRETS[$i]}"; done; exec awk '…' )`. Add a test that runs the drill with a logging `env` (and `awk`) shim first on `PATH` and asserts that the password is absent from the log. | confirmed |
| 2 | High | `docs/04-architecture-appendix/restore-drill.md`:50 (Point-in-time recovery, step 1) | It sends the owner to production's **Database › Backups › Point in time**. As Supabase documents it, that tab's restore rewinds the project itself (the project goes offline and comes back at the chosen time). A restore into a new project is a separate tab, **Restore to new project**. The bold "into a new project, never over production" does not help on a page that has no such choice. The builder's report says the path was written from memory. | Once PITR is bought, the owner follows the page for a quarterly drill and starts the restore on the *Point in time* tab. Production loses everything written after the chosen time. `--pitr` then refuses the target by its ref, but only after the damage is done. | Name **Database › Backups › Restore to new project**, and write that the *Point in time* tab's restore overwrites production and is never used for a drill. Keep the "owner confirms the path once bought" note until it is read from a real project. | plausible (the dashboard cannot be read here) |
| 3 | Medium | `restore-drill.md:43` (owner's step 4); `restore-drill.sh:25-26` | The brief asks for `--source <read-only address>`. The owner's run gives production's `postgres` (migrator) address instead, the most powerful credential, and protects it only with the client-side `begin transaction read only`. | The owner types production's `postgres` password into a terminal for a check that needs only `select`. Combined with finding 1, it reaches the process table. Any mistake in the script's SQL, now or later, runs as the owner of every table. | Use a read-only login that reads past the policies: `app_backup` (`select` only, `bypassrls`; its address is in the secret `shakti-prime-production-backup-database`, and the drill's one session at a time fits its limit of two beside a running copy), read from the secret straight into `RESTORE_SOURCE_URL` without being shown. Or make a dedicated read-only login, and change the header and the page to match. | confirmed (design) |
| 4 | Medium | `restore-drill.md:45` (owner's step 6) | The owner's steps are incomplete and conflict with the secrets rule. Step 6 has "the site it needs … production's sign-in secret … set up by the lead", but under the runbooks' rule the owner types every production secret into a hidden prompt and the lead never sees it (DEPLOY §1 step 4 d, §4). Step 2 makes the login roles with no password, so no site can connect as `app_user` or `auth_service` until someone sets them, and no step says who sets them or how. Nothing says which site it is (a local `next start` cannot use `BOS_ENVIRONMENT=local` against a hosted database), or how production's secret is removed afterwards. | The owner reaches step 6 with no site. Either the sign-in is skipped and the record still ends in **Result: pass** (see 9), or production's `BETTER_AUTH_SECRET` is copied somewhere ad hoc. Either way the RTO's end point (a working sign-in) is never measured. | Before action 20 is offered to the owner, write step 6 out: which site; the role passwords and the secret typed by the owner into hidden prompts (`copy-production-secret.ps1`), never seen by the lead; and their removal with the scratch project. Until then, mark the owner's run blocked on it in action 20. | confirmed |
| 5 | Low | `restore-drill.sh:116-133`, `99-106`, `165-174` | The address parsers disagree about an `@` that is not encoded. `url_password` and `url_host` split at the last `@`; `mask_url`, `url_without_password` and libpq split at the first. | For `postgresql://u:pa@ss@localhost:…`, the script masks `u:***@ss@localhost`. libpq fails with `could not translate host name "ss@localhost"`, and the refusal prints that text, because the scrub masks only the whole `pa@ss`. Part of the password reaches the screen. Probed with a made-up password. | `check_address`: refuse an address whose part before the first `/` holds more than one `@` ("encode @ in the password as %40"). | confirmed |
| 6 | Low | `restore-drill.sh:199-213`, `271-286` | The production refusal and "on this machine" judge the address text, but libpq also reads `PGHOSTADDR`, `PGSERVICE`/`PGSERVICEFILE` and, for parts an address leaves out, `PGPORT`/`PGDATABASE`/`PGUSER`; `pg_run` clears only the SSL pair. An IP literal or a local tunnel also carries no ref (probe: `203.0.113.5` and `[2001:db8::1]` pass with `--scratch`). | A shell with `PGHOSTADDR` set, or a tunnel on `localhost`, points a "local" target at another server. The backstop holds: a copy goes only into a target without the BOS's tables, and `--pitr` and `db:verify` only read. So this is a gap in the stated guarantee, not a path to writing over production. | In `pg_run`, `unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGHOST PGPORT PGDATABASE PGUSER PGOPTIONS`. For `--scratch`, accept only the Supabase pooler form, `postgres.<20 letters>@aws-N-ap-south-1.pooler.supabase.com:5432/postgres`, with a ref that is not production's, as the backup job checks its own address. Say on the page that an IP literal is refused. | confirmed (parsing), plausible (libpq environment) |
| 7 | Low | `restore-drill.sh:608-616` | Step 3 passes when `pg_restore` exits 1 with no error read and no ignored count (`seen 0 == ignored 0`). | A `PG_TOOLS` wrapper, or a failure that prints no `pg_restore: error:` line, exits 1 and step 3 records a pass with the data of 0 tables. | Fail when `code == 1 && seen == 0`. Also compare `processing data for table` with the listing's `TABLE DATA` count. | plausible |
| 8 | Low | `restore-drill.sh:620` (copy mode), `484` | The RTO clock starts when the script starts. Making the project, the download and step 6's site all fall outside it. `--started` is parsed in copy mode but silently ignored there (only `--pitr` reads it). | A drill records "22 s against the 4-hour RTO" while the real path (a new project, the download, the site) is untimed. | Honour `--started` in copy mode, and tell the owner to give the time the recovery began. | confirmed |
| 9 | Low | `restore-drill.sh:699-714` | A run with nobody at the terminal ends in **Result: pass** with step 6 "not checked". | A quarterly record reads as a full pass without the sign-in that the RTO counts to. | End in "Result: pass, sign-in not checked", or require an explicit `--no-sign-in`. | confirmed |
| 10 | Low | `tools/ops/restore-drill-test.sh` | No case runs `--pitr` with production's ref or `BOS_ENVIRONMENT=production` (the code path is shared, read at `:508`). The test runs on a database that has not been migrated and fails 13 checks with grep noise, rather than refusing up front. | A later change that moves the refusal into the copy branch passes the test. A reviewer on a fresh slot reads false failures. | Add the two `--pitr` refusal cases. Check at the start that `drizzle.__drizzle_migrations` exists on the test's database, and say "migrate and seed first". | confirmed |
| 11 | Low | `docs/04-architecture-appendix/readme.md`:23; `docs/13-client-packs/exit-gate-actions.md`:43; `docs/05-database.md`:839 | Three documents disagree with the page. The readme row says "the first local run is the lead's at integration" and "Not run", but the page records the pass. Action 20's status says the local run "comes first". DATABASE §10's lead paragraph says every address is followed by `?sslmode=verify-full&sslrootcert=…`, which the script refuses. | The owner reads two different states. An address built as DATABASE §10 says is refused by the script (it fails closed). | One line each: the readme's status and last column; action 20's status; DATABASE §10 says the script takes the address alone, with the certificate in `DATABASE_CA_CERT`. | confirmed |
| 12 | Low | `restore-drill.md:43` | The hidden prompt takes a whole address, but no step says to percent-encode a password character that is reserved in an address. | A production password with `@`, `/`, `?` or `#` is refused or misread, with no hint why (and `@` triggers 5). | One sentence in step 4: encode `@ : / ? #` as `%40 %3A %2F %3F %23`. Or build the address in the script from separate hidden prompts for host, user and password. | confirmed |

**Checked and sound:**
- **Production as the target.** Production's ref is read from `backup-login.ts` and refused when it cannot be read (fails closed). It is matched anywhere in the address, as written and percent-decoded, in any case (probes: host, capitals, a fully encoded user, the ref as the database name). `BOS_ENVIRONMENT=production` is refused. `check_target` runs for both modes, so `--pitr` is refused on production's ref too. A non-local target needs `--scratch`. Addresses with settings or several hosts are refused. A command in `PG_TOOLS` is refused for a hosted address.
- **The empty-target backstop.** A copy goes only into a target without `drizzle.__drizzle_migrations` and `public.entities`; a query that errors also refuses. `--pitr` needs them. Source and target must be different servers or databases.
- **The SHA-256 comes first.** It is checked before `tools_from_env`, before any tool or connection, and a mismatch still writes a failed record (the test asserts that no tool ran).
- **Step 3's errors.** The expected list matches exactly on type, name, owner and the error text (normalised spaces). The same `DEFAULT ACL … FOR TABLES` owned by `postgres` stays unexpected (tested). Errors outside an entry are keyed "(no entry)". The ignored count must equal the errors read, and an exit above 1 fails.
- **Step 5.** Counts are read in read-only transactions. Rows made before the copy's time less 5 minutes are compared on `created_at` (`moved_at` for stock movements), and the audit log for the copy's month only. Missing rows fail; extra rows pass. A table in neither database is recorded. This matches the page's table.
- **Step 7.** RTO 4 h and RPO 6 h for a copy, or 5 min for PITR, and over either fails. The archive time is read with `TZ=UTC0`, and `make-copy.sh` exports `TZ=UTC0` (passed into the container with `-e TZ`).
- **Passwords elsewhere.** Tools get the address without its password and the password through `PGPASSWORD` in a subshell. `pnpm db:verify` gets the address through the environment, and dotenv does not override it. `db:verify`'s path only reads (`assertOwnerBypassesRls`, `assertAllApplied`, `assertBackupRole`). The record, every refusal that quotes a tool's output, and the restore log pass through `scrub`. Addresses are masked. The owner's steps use `read -rs` for both addresses.
- **`make-copy.sh`.** It refuses any address but a local one (`check_address`, then `is_local_host`). It reads the seven schemas from `backups.yaml` (checked: `public app audit_archive audit_partitions crm_partitions messaging_partitions drizzle`). It uses the job's flags (`--format=custom --compress=9 --no-password`, one `--schema` each), the job's table query and `-lt 50` floor, the same `-lt expected` check, and the job's last line. The two differences are documented and forced: the migrator in place of `app_backup`, which means a local copy cannot catch a missing `app_backup` grant (the job's own `pg_dump` and `backup-schemas.test.ts` cover that); and standard output in place of `--file`.
- **Scope.** No application, schema, `package.json` or `infra/` file changed. The brief's points 1 to 5 are all present. The first local run's record is on the page.

**Not checked:** the scripts against Postgres 17 tools or a copy (no Docker here; the lead's two local runs are the evidence); a scratch Supabase project (on Supabase, whether `postgres` may `create role … bypassrls`, and which errors Supabase adds); Git Bash on Windows (`/dev/tty`, `cygpath`, native `pg_restore` reading standard input); the Supabase dashboard's PITR tabs (finding 2).

### 30-11-2026 reviewer, re-check of the fix round (cloud VM worktree, Postgres 54332), over `aa3ae77d3`
Tier A, on Opus 5.5 at high effort. Read `git diff b8f1690d4..aa3ae77d3` (the script, the test, the page and the fix report) against the lead's triage (lane 245 on `ops/seats`). Migrated and seeded the slot database through the lock, then ran `bash tools/ops/restore-drill-test.sh` through the lock: `restore-drill-test: every check passed`, 111 checks; the strace path ran (strace works on this VM).

My own probes, all on 54332 with made-up passwords and unroutable addresses:
- The test's strace method catches the old fault. Under `strace -f -e trace=execve`, `b8f1690d4`'s `scrub` shows `execve("/usr/bin/env", ["env", "SCRUB_0=made-up-pw%21", "SCRUB_1=made-up-pw!", "awk", …` and the new one shows no such process. strace prints environments only as a count, so the check reads arguments alone, as it should.
- A traced `--pitr --source` drill (local target and source, a `psql` 17 wrapper) started 691 processes, 58 of them `pnpm` or `node` for `db:verify`. It passed with the local password in no process's arguments, the record or the screen.
- The address parsers, with ten made-up forms: they split at the first `@`, as libpq does, and `check_address` refuses a raw `@` or `/` in a password, a second `@` and an `@` after the path.

**Verdict: findings 1 and 2 (high) are fixed, and nothing high is open.** One new medium (R1) has a one-line fix, so it goes in before the merge; R2 to R4 are low follow-ups.

| Review finding | Status | Evidence |
|---|---|---|
| 1 Password in `env`'s arguments | fixed | `scrub` exports in a subshell and `exec`s awk (`restore-drill.sh:179-197`). The trace above, and the test's three traced runs (copy drill, `--pitr --source`, `make-copy.sh`). Every other place a password lives stays in the shell (`percent_decode` and `printf` are builtins), reaches the tools only through `PGPASSWORD`, and reaches `db:verify` only through its environment. `--set-passwords` sends `\password <role>` with no password, and the password typed is read by psql from the terminal. |
| 2 PITR pointed at the in-place restore | fixed in the text (the dashboard cannot be read here) | The page names **Database › Backups › Restore to new project** and says in bold never to use the *Point in time* tab's restore. As Supabase documents them, the *Point in time* tab restores the project itself (it is offline during the restore and comes back at the chosen time), and *Restore to new project* makes a new project from a backup or, with PITR, a time. That matches the page. `--pitr` still refuses production's ref through the same `check_target` (`:567`). **The owner confirms on production's dashboard, once PITR is bought and before the first PITR drill:** (a) the *Restore to new project* tab exists on the plan and offers a point in time, not only the daily backups; (b) its confirmation names a new project with its own ref, and production stays online; (c) the new project's region and Postgres version; (d) which `postgres` password the new project has. If it carries production's, it is a production secret: typed only into the hidden prompt, and the project is deleted after the drill. |
| 3 Source as production's `postgres` | fixed | A source not on this machine must name `app_backup` (or `app_backup.<ref>`) before anything connects (`:573-578`). Once connected, it must sign in as `app_backup` (`select current_user`, `:618-621`). Both refusals are tested, and nothing connects. A source on this machine (the local migrator) is not checked, which is right for the local run. A tunnel on `localhost` to production would also go unchecked, but that is contrived and the source is only read. |
| 4 Owner's run incomplete, and against the secrets rule | fixed, with R3 and R4 | Steps 1 to 9 cover the whole run, and every secret is typed by the owner into a hidden prompt. `--set-passwords` is refused for a database on this machine (`TARGET_KIND`, `:580-583`, tested). Production is refused by `check_target`, which runs before it (`:567`). Without a terminal it is refused too, and nothing connects (tested). |
| 5 The `@` split | fixed for the checks, with R1 | All parsers share `url_authority`, `url_userinfo` and `url_user`. The refusal sentence says how to encode each character, and the owner's step 4 says it too. |
| 6 libpq's environment | fixed | `pg_run` unsets `PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGSERVICE PGSERVICEFILE PGPASSFILE PGOPTIONS`, and `db:verify` runs without them and without `PGPASSWORD`. The test sets them all to misleading values (`PGHOSTADDR=203.0.113.9` among them) and still passes. IP literals and other hosts need `--scratch` (tested). |
| 7 Step 3's silent failures | fixed | Step 3 fails on exit 1 with no error named, and when fewer tables' data are restored than the listing names; both are tested, along with the passing case. |
| 8 `--started` in copy mode | fixed | It is read for both modes (`:540-543`), and tested. |
| 9, 11 | open (the lead's, as the fix report says) | The readme row, action 20 and DATABASE §10's `?sslmode` line are unchanged, and the result line still reads "pass" with step 6 not checked. |
| 10 | partly fixed | The test now stops on a database that is not migrated. The two `--pitr` refusal cases (production's ref, `BOS_ENVIRONMENT`) are still missing. |
| 12 | fixed | The owner's step 4 gives the encodings. |

**New in the fix round:**

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| R1 | Medium | `restore-drill.sh:552-560` (step 1) with `write_record` `:464-465` | The address checks run only after step 1, but a failed step 1 writes the record, and the record prints each address through `mask_url`. For an address with a raw `/` in its password, `url_password` finds no password, so nothing is remembered to scrub and `mask_url` leaves the password in place. For a raw `@`, only the part after it is shown. | Probed with a wrong SHA-256 and made-up passwords. The record read `| Target | `postgresql://postgres:madeup/secret@scratch.example.invalid:5432/postgres` |` (the whole password), and for `madeup@secret` it read `postgres:***@secret@…`. The owner's record goes to the lead and onto the page in this public repository, so a scratch project's `postgres` password (or production's, as a PITR clone may carry it) would be published. | Run `check_address` on `RESTORE_TARGET_URL`, and on `RESTORE_SOURCE_URL` when `--source` is given, before step 1. It only reads the text, so nothing runs or connects before the SHA-256. Add a test: a wrong SHA-256 with a raw `/` in the password is refused, and no record holds it. | confirmed |
| R2 | Low | `restore-drill.sh:580-583` | `--set-passwords` checks only that the target is not on this machine (and production by its ref). In `--pitr` mode, any non-production database that holds the BOS passes the target check. | The owner pastes staging's or dev's address as the target of a PITR drill with `--scratch --set-passwords`. Staging's four login passwords are replaced and its site stops connecting until they are rotated back (the migrate workflow's `rotate_passwords`). A copy drill cannot do this, since its target must be empty. | Before `--set-passwords` writes, show the masked target and have the person type its project ref to go on. Or allow it only in copy mode, or only on a target whose `pg_postmaster_start_time()` is after `--started`. | confirmed (by reading) |
| R3 | Low | `restore-drill.md`, owner's step 7, "Or … a Vercel preview project" | The alternative will not start with the values listed. On Vercel, `BOS_ENVIRONMENT=local` is not honoured (`localRuntime()` refuses Vercel), so the runtime counts as hosted and needs `PRODUCTION_ENV`'s list (Turnstile, Upstash, `MAILER`, the QStash keys, `DATABASE_URL_OUTBOX`). Filling those from production would point the copy's pending outbox and jobs at production's QStash and mail. | The owner fills in production's values to make the preview start, and the restored copy's queued events reach real workers, mail and customers. | Strike the Vercel alternative and keep the local `next start`. Or list every value the preview needs and say that none of production's vendor, mail or QStash values go into it. | confirmed (by reading `auth/deps.ts`) |
| R4 | Low | owner's steps 1, 6 and 7 | Nobody has run the owner's path on Windows. psql's `\password` reads from the console, and Git for Windows' default terminal (mintty) gives native console programs none: Git Bash aliases `psql` through `winpty` for this reason, and a script does not use the alias. The site's list (four addresses, the secret, the certificate, `BOS_ENVIRONMENT=local`, `BETTER_AUTH_URL`) has not been started either (Turnstile keys and the rest). The fix report says so. | At step 6, the prompt waits for input that never arrives, or the site fails at sign-in. Either fails safely, but the owner's run stops part-way. | Before the owner's run, the lead rehearses steps 5 to 8 on the PC against a local `drill_restore` (with a temporary local address in place of `--scratch`'s). Name the terminal in step 1 (Windows Terminal's Git Bash profile, which has a console), and add any variable the site needs. | plausible |

**Not checked:** psql's `\password` at a real terminal, and on Windows; the owner's site against a hosted database; the Supabase dashboard's tab names and what *Restore to new project* sets as the new project's `postgres` password; the scripts with the Postgres 17 tools (the lead's local runs remain the evidence). `drill_test` and my probe database were dropped (0 left).
