# DR1 The restore drill as a script, and its first run (Phase 7)

| | |
|---|---|
| Branch | `feat/dr1-restore-drill` on GitHub, from `main` `747b63db` (last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the way back after losing production's data |
| Usage | briefed 30-11-2026 10:55 UTC; builder on Opus 5.5 at high effort (the seat's own account) from 30-11-2026 10:56 UTC to 11:15 UTC (stopped blocked) and 11:50 to 12:25 UTC (to the early check); the lead's local run (second) on Opus 5.5 at high effort, 30-11-2026 20:10 to 20:40 UTC |
| State | local run passed |
| Next step | the review lane, then integration; the owner's run on a scratch project |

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
