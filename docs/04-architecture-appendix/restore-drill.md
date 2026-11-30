# The restore drill

> **Summary.** Targets: the way back from losing production's data within the 4-hour RTO, from a copy at most 6 hours old (RPO), and, once point-in-time recovery is bought, from a time minutes before the loss (NFR-03, [DATABASE §10](../05-database.md#10-backups-and-recovery), Phase 7 question 2).
> - **The script (DR1, 30-11-2026):** `tools/ops/restore-drill.sh` runs DATABASE §10's drill, steps 1 to 7, and writes its record; `--pitr` runs steps 4 to 7 on a project Supabase restored to a time.
> - **First run on a local Postgres:** not run yet. The machine the slice was built on has the PostgreSQL 16 client only, and a copy made by `pg_dump` 17 needs the 17 client to make and to restore ([Runs](#runs)).
> - **Still to run:** the first run on a local Postgres, which writes down the expected `pg_restore` errors; the owner's first run on a scratch Supabase project ([The owner's run](#the-owners-run-on-a-scratch-project)); point-in-time recovery once it is bought; then one drill a quarter ([exit-gate actions](../13-client-packs/exit-gate-actions.md#2-actions), action 19).

## What the script does
`tools/ops/restore-drill.sh` uses the PostgreSQL 17 client tools (`PG_BIN` names their folder when they are not on `PATH`), `pnpm` and the repository's own checks, and no package of its own. It reads every address from the environment, never from its command line, and gives the tools each address without its password (the password goes through `PGPASSWORD`); what it prints and records shows each address with `***` for the password.

| Step | What the script does | Fails when |
|---|---|---|
| Before anything | Reads its arguments | `--copy` or `--sha256` is missing (a copy), `--restore-point` is missing (`--pitr`) |
| 1 The copy | The SHA-256 of the file, before anything runs or connects | It is not the one the build's log names |
| Refusals | The target (`RESTORE_TARGET_URL`): production's project ref (`PRODUCTION_PROJECT_REF` in `packages/db/src/backup-login.ts`) anywhere in it, or `BOS_ENVIRONMENT=production`, is refused whatever else is given; an address with settings of its own (`?`) or several hosts is refused; an address not on this machine needs `--scratch`, and a hosted one `DATABASE_CA_CERT` (verified TLS, as the backup job); a copy goes only into a target that holds none of the BOS's tables, and `--pitr` needs one that holds them; the source (`RESTORE_SOURCE_URL`) may not be the target; both logins must read past the policies | Any of them: the script stops before it connects to anything else, and writes no record |
| 2 Roles and extensions | DATABASE §10 step 2's roles and `webhook_receiver`, and the extensions `pg_trgm`, `btree_gist` and `vector`, each made only when missing | One cannot be made |
| 3 Restore | `pg_restore --no-owner --role=postgres`, its errors read from its log and compared with the expected list in the script (`EXPECTED_RESTORE_ERRORS`, each an entry's type, name and owner and the error) | An error not on the list, an error count the log does not account for, or `pg_restore` stopping |
| 4 db:verify | `pnpm db:verify` with the target as `DATABASE_URL_MIGRATOR`: every migration present as written, and `app_backup` as made | It fails |
| 5 Row counts | `entities`, `accounts`, `opportunities`, `stock_movements`, `payments` and the copy's month of `audit_logs`, counted in read-only transactions; with `--source`, compared with the source for the rows made more than 5 minutes before the copy's time (`created_at`, `moved_at` for stock movements) | A row the source had then is missing from the restore. More rows in the restore are rows removed at the source since, and pass |
| 6 Sign-in | Asks the person at the terminal whether an Executive signed in and opened a lead, a quote and the activity log | The answer is no. With no person at the terminal it is recorded as not checked |
| 7 Recovery targets | The whole run, from the start to the sign-in, against the 4-hour RTO; the copy's age at the start (the archive's own time, read in UTC) against the RPO: 6 hours for a copy, 5 minutes for point-in-time recovery, or `--rpo-minutes` | Either is over its target |

The record is Markdown: the copy and its SHA-256, the copy's time, the target and source (masked), the tools' version, a row per step with its result, time and figure, the counts, each `pg_restore` error marked expected or not, and **Result: pass** or **Result: fail**. It is written for every run that reaches step 1, a failed one too.

`tools/ops/make-copy.sh <file>` makes a copy of the local database as the backup job makes production's: the login `app_backup` (taken with `--role` by the local superuser, since it has no password locally), the schemas read from `infra/aws/backups.yaml`, `pg_dump --format=custom --compress=9`, the check that the copy holds the data of every table `app_backup` may read, the time zone UTC, and the build's last line with the SHA-256. It refuses any address not on this machine.

`bash tools/ops/restore-drill-test.sh` checks the script without the 17 client: a stand-in `pg_restore` and the real `psql`, on a database of its own (`drill_test`) on the worktree's local Postgres. It is not part of CI.

## The local run
On a machine with the PostgreSQL 17 client and the worktree's Postgres:
1. `pnpm db:migrate && pnpm db:seed`, then `pnpm --filter web e2e:seed` and the demo loader (`pnpm --filter web exec tsx scripts/demo-data.ts load`) for some volume.
2. `bash tools/ops/make-copy.sh <folder>/local.dump` prints `Kept … (SHA-256 <sha>)`.
3. `psql "<the migrator address>" -c 'create database drill_restore'`.
4. `RESTORE_TARGET_URL=<the migrator address with /drill_restore> RESTORE_SOURCE_URL=<the migrator address> bash tools/ops/restore-drill.sh --copy <folder>/local.dump --sha256 <sha> --source --record <folder>/local.md`.
5. The errors it lists are those a new database on the Supabase image gives; each one is read, and those that are expected (objects the target has already) go into `EXPECTED_RESTORE_ERRORS`, with their `pg_restore --list` lines below; the run is repeated until it passes, and its record goes under [Runs](#runs).

## The owner's run on a scratch project
The owner's, once the local run has passed, with the lead on the PC; nothing here touches production but the read-only counts and the copy's download.
1. A checkout of the commit production runs (the newest release's tag), so `db:verify` reads the same migrations, with `pnpm install` done, the PostgreSQL 17 client and Git Bash.
2. The copy downloaded and its SHA-256 written down as DATABASE §10 step 1 says.
3. A scratch Supabase project in Mumbai on Postgres 17, made for the drill; its session pooler address for `postgres`, and the Supabase root certificate (Project Settings › Database › SSL).
4. In Git Bash, each address typed into a hidden prompt, so it lands in no file and no history: `read -rs RESTORE_TARGET_URL && export RESTORE_TARGET_URL` (the scratch project's address), `read -rs RESTORE_SOURCE_URL && export RESTORE_SOURCE_URL` (production's migrator address; the script only counts there, in read-only transactions), and `export DATABASE_CA_CERT="$(cat <the certificate file>)"`.
5. `bash tools/ops/restore-drill.sh --copy <the copy> --sha256 <the SHA-256> --scratch --source --record restore-drill-<date>.md`.
6. When it asks, the sign-in of step 6; the site it needs on the scratch project (the login roles' passwords, production's sign-in secret for the two-step codes) is set up by the lead before the run.
7. The record goes to the lead, who adds it below and any new expected error to the script; then the scratch project and the copy are deleted (DATABASE §10 step 7).

## Point-in-time recovery
It cannot run until the owner buys point-in-time recovery for production (Phase 7 question 2, decided (a)); until then `--pitr` is tested only on the local database.
1. The owner picks a time in the last day and writes it down in UTC, then, in production's Supabase dashboard (Database › Backups › Point in time), restores that time **into a new project**, never over production, and writes down when the restore started.
2. As for a copy, steps 1 and 4 above, with the new project's address as the target.
3. `bash tools/ops/restore-drill.sh --pitr --restore-point '<the time, UTC>' --started '<when the restore started, UTC>' --scratch --source --record restore-drill-pitr-<date>.md` runs steps 4 to 7: the restored project already holds the roles and the data, the counts compare rows made before the restore point, the RTO counts from the restore's start, and the RPO is NFR-03's 5 minutes.
4. The record is added below; the new project is deleted.

## Expected `pg_restore` errors
None written yet: the first local run writes them, each with its `pg_restore --list` line, and the first scratch run adds Supabase's.

## Runs
None yet. The first local run was due in slice DR1 and could not run where the slice was built: that machine has the PostgreSQL 16 client only, `pg_dump` 16 refuses a Postgres 17 server, and `pg_restore` 16 cannot read a copy made by `pg_dump` 17.
