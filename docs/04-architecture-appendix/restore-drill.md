# The restore drill

> **Summary.** Targets: the way back from losing production's data within the 4-hour RTO, from a copy at most 7 hours old (RPO: a copy every 6 hours and the hour one takes), and, once point-in-time recovery is bought, from a time minutes before the loss (NFR-03, [DATABASE §10](../05-database.md#10-backups-and-recovery), Phase 7 question 2).
> - **The script (DR1, 30-11-2026):** `tools/ops/restore-drill.sh` runs DATABASE §10's drill, steps 1 to 7, and writes its record; `--pitr` runs steps 4 to 7 on a project Supabase restored to a time.
> - **First run on a local Postgres:** passed on 30-11-2026, the lead's, with the PostgreSQL 17 tools of the local Docker image ([The first local run](#the-first-local-run)): a copy of 167 tables' data (2.4 MB) restored and checked in 22 s, with the four expected `pg_restore` errors only, and step 6 not checked (no person at the terminal). The first attempt that day stopped at step 3 on a real gap, since closed: the backup job's copy left out the schema `messaging_partitions`, which holds every WhatsApp message ([Expected errors](#expected-pg_restore-errors)).
> - **Still to run:** the owner's first run on a scratch Supabase project ([The owner's run](#the-owners-run-on-a-scratch-project)), with a copy made after production's backup stack holds `messaging_partitions` ([exit-gate actions](../13-client-packs/exit-gate-actions.md#2-actions), action 19); point-in-time recovery once it is bought; then one drill a quarter (action 20).

## What the script does
`tools/ops/restore-drill.sh` uses the PostgreSQL 17 client tools, `pnpm` and the repository's own checks, and no package of its own. `PG_TOOLS` says where the tools are: a folder that holds them, or a command that the tool's name and arguments follow (such as `docker run … <image>`, for a database on this machine only); with it empty, the tools on `PATH`. The script checks their version at the start and refuses anything below 17 in one sentence naming the tool, where it was found and its version. The copy reaches `pg_restore` on its standard input, so it is read the same way wherever the tools run. It reads every address from the environment, never from its command line, and gives the tools each address without its password (the password goes through `PGPASSWORD`); no process it starts has a password among its arguments, and what it prints and records shows each address with `***` for the password. It clears libpq's own variables (`PGHOST`, `PGHOSTADDR`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGSERVICE`, `PGSERVICEFILE`, `PGPASSFILE`, `PGOPTIONS`) for every tool and for `db:verify`, so the address alone says where each goes.

| Step | What the script does | Fails when |
|---|---|---|
| Before anything | Reads its arguments and the addresses' form (no record is written for a malformed address, so none can show its password); after step 1, the tools' version | `--copy` or `--sha256` is missing (a copy), `--restore-point` is missing (`--pitr`) |
| 1 The copy | The SHA-256 of the file, before anything runs or connects | It is not the one the build's log names |
| Refusals | The target (`RESTORE_TARGET_URL`): production's project ref (`PRODUCTION_PROJECT_REF` in the drill window's environment, copied from the GitHub environment `production`'s variable `SUPABASE_PROJECT_REF`, and preview's, `PREVIEW_PROJECT_REF`, when set) anywhere in it, or `BOS_ENVIRONMENT=production`, is refused whatever else is given; an address with settings of its own (`?`) or several hosts is refused, and so is one whose password holds an `@` or a `/` as it is (written `%40` and `%2F` it is read as libpq reads it); an address not on this machine, an IP address or any other host name included, needs `--scratch` and `PRODUCTION_PROJECT_REF`, and a hosted one `DATABASE_CA_CERT` (verified TLS, as the backup job); a copy goes only into a target that holds none of the BOS's tables, and `--pitr` needs one that holds them; the source (`RESTORE_SOURCE_URL`) may not be the target, and one not on this machine must sign in as `app_backup`; both logins must read past the policies; `--set-passwords` needs a scratch project given with `--scratch`, never one of the BOS's own projects (dev's, staging's or production's ref, read from `.github/workflows/migrate.yml` and `backup-login.ts`), and a terminal | Any of them: the script stops before it connects to anything else, and writes no record |
| 2 Roles and extensions | DATABASE §10 step 2's roles and `webhook_receiver`, and the extensions `pg_trgm`, `btree_gist` and `vector`, each made only when missing | One cannot be made |
| 3 Restore | `pg_restore --no-owner --role=postgres`, its errors read from its log and compared with the expected list in the script (`EXPECTED_RESTORE_ERRORS`, each an entry's type, name and owner and the error) | An error not on the list, an error count the log does not account for, `pg_restore` stopping, `pg_restore` failing with no error named, or fewer tables' data restored than the copy holds |
| 4 db:verify | `pnpm db:verify` with the target as `DATABASE_URL_MIGRATOR`: every migration present as written, and `app_backup` as made | It fails |
| 5 Row counts | `entities`, `accounts`, `opportunities`, `stock_movements`, `payments` and the copy's month of `audit_logs`, counted in read-only transactions; with `--source`, compared with the source for the rows made more than 5 minutes before the copy's time (`created_at`, `moved_at` for stock movements) | A row the source had then is missing from the restore. More rows in the restore are rows removed at the source since, and pass |
| 6 Sign-in | With `--set-passwords`, has the person at the terminal give the four login roles a site connects as (`app_user`, `auth_service`, `outbox_publisher`, `app_reader`) their passwords through psql's `\password` (typed twice, not shown, sent to the server hashed); then asks whether an Executive signed in and opened a lead, a quote and the activity log | The answer is no. With no person at the terminal it is recorded as not checked |
| 7 Recovery targets | The whole run, from the start (or `--started`, when the recovery began) to the sign-in, against the 4-hour RTO; the copy's age at the start (the archive's own time, read in UTC) against the RPO: 7 hours for a copy (420 minutes), 5 minutes for point-in-time recovery, or `--rpo-minutes` | Either is over its target |

The record is Markdown: the copy and its SHA-256, the copy's time, the target and source (masked), the tools' version, a row per step with its result, time and figure, the counts, each `pg_restore` error marked expected or not, and **Result: pass** or **Result: fail**. It is written for every run that reaches step 1, a failed one too.

`tools/ops/make-copy.sh <file>` makes a copy of the local database as the backup job makes production's: as the local migrator, which reads past the policies as `app_backup` does on production (`app_backup` has no password locally, and the migrator may not take its role), the schemas read from `infra/aws/backups.yaml`, `pg_dump --format=custom --compress=9`, the check that the copy holds the data of every table the login may read, the time zone UTC, and the build's last line with the SHA-256. It refuses any address not on this machine, and takes its tools from `PG_TOOLS` as the drill does. `pg_dump` writes to its standard output, so the copy carries no offsets of its tables' data; only a restore that skips around in a copy reads them, and the drill reads it from start to end.

`bash tools/ops/restore-drill-test.sh` checks both scripts without the 17 client: stand-ins for `pg_restore` and `pg_dump`, and a `psql` that answers its version and hands the rest to the real one, reached through `PG_TOOLS` as a folder, as a command and on `PATH`, on a database of its own (`drill_test`) on the worktree's migrated local Postgres. It is not part of CI.

## The local run
The lead's, at DR1's integration, in the slice's worktree on a fresh database, with the PostgreSQL 17 tools of the local Docker image (the image of `compose.yaml`), which the scripts reach through `PG_TOOLS`:
1. `pnpm db:migrate && pnpm db:seed`, then `pnpm --filter web e2e:seed` and the demo loader (`pnpm --filter web exec tsx scripts/demo-data.ts load`) for some volume.
2. `export PG_TOOLS="docker run --rm -i --network host -e PGPASSWORD -e PGAPPNAME -e PGCONNECT_TIMEOUT -e TZ $(. tools/integration/lib.sh && pg_image)"`, and `$PG_TOOLS pg_restore --version` prints 17. The tools run on this machine's network, so they reach the worktree's Postgres at the same address as `pnpm db:verify` does, and get the password, the time zone and the session's name through `-e`. `docker exec -i <the slot's container>` does not fit: inside it the database is on port 5432, not the worktree's port.
3. `bash tools/ops/make-copy.sh <folder>/local.dump` prints `Kept … (SHA-256 <sha>)`.
4. `psql "<the migrator address>" -c 'create database drill_restore'`.
5. `RESTORE_TARGET_URL=<the migrator address with /drill_restore> RESTORE_SOURCE_URL=<the migrator address> bash tools/ops/restore-drill.sh --copy <folder>/local.dump --sha256 <sha> --source --record <folder>/local.md`.
6. The errors it lists are those a new database on the Supabase image gives; each one is read, and those that are expected (objects the target has already) go into `EXPECTED_RESTORE_ERRORS`, with their `pg_restore --list` lines under [Expected errors](#expected-pg_restore-errors); the run is repeated until it passes, and its record goes under [Runs](#runs), *The first local run*; then DATABASE §10 step 3's list and INCIDENTS §6 are brought up to date from it.

## The owner's run on a scratch project
The owner's, once the local run has passed, on the owner's PC; the lead may follow on a call, but every secret below is typed by the owner into a hidden prompt and the lead never sees one ([DEPLOY §1](../runbooks/deploy.md#1-before-the-first-deploy-once-per-environment) step 4 d, [§4](../runbooks/deploy.md#4-the-first-executive)). Nothing here writes to production: the copy's download and the read-only counts as the backup login are all it does there. **Before the first real drill, the owner tries steps 1 to 9 once with the lead on a call** (on a scratch project made for the try, with a copy of production as for a drill), so a step that fails on the owner's PC is found and fixed before the drill is timed.
1. A checkout of the commit production runs (the newest release's tag), so `db:verify` reads the same migrations, with `pnpm install` and `pnpm build` done, the PostgreSQL 17 client on `PATH` or its `bin` folder in `PG_TOOLS`, and Git Bash.
2. The time the recovery begins written down in UTC (it goes to `--started`), then the copy downloaded and its SHA-256 written down as DATABASE §10 step 1 says.
3. A scratch Supabase project in Mumbai on Postgres 17, made for the drill; its session pooler address for `postgres`, and the Supabase root certificate (Project Settings › Database › SSL).
4. In a Git Bash window (the drill's), `export PRODUCTION_PROJECT_REF=<production's reference>` (the GitHub environment `production`'s variable `SUPABASE_PROJECT_REF`, not a secret), then each address typed into a hidden prompt, so it lands in no file and no history: `read -rs RESTORE_TARGET_URL && export RESTORE_TARGET_URL` (the scratch project's `postgres` address), `read -rs RESTORE_SOURCE_URL && export RESTORE_SOURCE_URL` (production's backup login `app_backup`, from the secret `shakti-prime-production-backup-database` the owner holds: it only reads, past the policies, so the counts are whole; never production's `postgres` or migrator address, which the script refuses as a source), and `export DATABASE_CA_CERT="$(cat <the certificate file>)"`. A password character that an address reserves is written encoded: `@` as `%40`, `:` as `%3A`, `/` as `%2F`, `?` as `%3F`, `#` as `%23`; the script refuses an `@` or `/` written as it is.
5. In the same window, `bash tools/ops/restore-drill.sh --copy <the copy> --sha256 <the SHA-256> --scratch --source --set-passwords --started '<the time of step 2, UTC>' --record restore-drill-<date>.md`.
6. At step 6 the script asks for a new password for each of `app_user`, `auth_service`, `outbox_publisher` and `app_reader` on the scratch project (psql's `\password`: typed twice, not shown, sent hashed). The owner makes four new passwords for this run only, never production's. Git Bash's window gives a Windows program such as `psql.exe` no console to ask on, so in Git Bash on Windows the script runs `psql` under `winpty`, which Git for Windows installs (as Git Bash's own `psql` does). If the question still does not appear, or `winpty` is missing (the script then stops at step 6), the owner sets the four passwords from PowerShell instead and runs step 5 again without `--set-passwords`: `$env:PGSSLMODE = 'verify-full'`, `$env:PGSSLROOTCERT = '<the certificate file>'`, then for each login `psql -h <the scratch pooler host> -p 5432 -U postgres.<scratch ref> -d postgres -c '\password app_user'` (psql asks for the scratch project's `postgres` password, then the new one twice, all hidden).
7. The site, in a second Git Bash window on the same PC: the owner types into hidden prompts (`read -rs <name> && export <name>`) `DATABASE_URL`, `DATABASE_URL_AUTH`, `DATABASE_URL_OUTBOX` and `DATABASE_URL_READER` (the scratch project's session pooler address for each of the four logins, `<login>.<scratch ref>`, with the password of step 6), `BETTER_AUTH_SECRET` (production's, copied from the vault with `copy-production-secret.ps1`, so the copy's two-step codes open), sets `DATABASE_CA_CERT` as in step 4, `BOS_ENVIRONMENT=local` and `BETTER_AUTH_URL=http://localhost:3000`, and runs `pnpm --filter web start`. The site runs only there, on the owner's PC: `BOS_ENVIRONMENT=local` counts only with neither `BOS_HOSTING` nor `AWS_LAMBDA_FUNCTION_NAME` set and the site on this machine, so on Amplify the same build counts as hosted and refuses to start without production's vendor, mail and queue values, which would send the copy's waiting updates and mail to real workers and customers.
8. On that site the owner signs in as an Executive, opens a lead, a quote and the activity log, and answers the script's question; the record ends the run.
9. Afterwards: the site's window is closed (its values go with it); the scratch project, with the four passwords, and the downloaded copy are deleted (DATABASE §10 step 7). The record goes to the lead, who adds it below and any new expected error to the script.

## Point-in-time recovery
It cannot run until the owner buys point-in-time recovery for production (Phase 7 question 2, decided (a)); until then `--pitr` is tested only on the local database. The dashboard's names below are Supabase's as documented; the owner confirms them on the project once it is bought.
1. The owner picks a time in the last day and writes it down in UTC, then, in production's Supabase dashboard, **Database › Backups › Restore to new project**, restores that time into a new project, and writes down when the restore started. **Never use the *Point in time* tab's restore for a drill: it rewinds production itself to the chosen time, and everything written since is lost.**
2. As for a copy, steps 1 and 4 above, with the new project's `postgres` address as the target and production's `app_backup` as the source.
3. `bash tools/ops/restore-drill.sh --pitr --restore-point '<the time, UTC>' --started '<when the restore started, UTC>' --scratch --source --set-passwords --record restore-drill-pitr-<date>.md` runs steps 4 to 7: the restored project already holds the roles and the data, the counts compare rows made before the restore point, the RTO counts from the restore's start, and the RPO is NFR-03's 5 minutes. The script refuses production's ref as the target here too. The site of step 6 is set up as for a copy (steps 6 to 9 above).
4. The record is added below; the new project is deleted.

## Expected `pg_restore` errors
Each is in `EXPECTED_RESTORE_ERRORS` in the script; the first scratch run adds Supabase's. From the first local run (30-11-2026, a new database on the Supabase image):

| `pg_restore --list` line | Error | Why it is expected |
|---|---|---|
| `18; 2615 2200 SCHEMA - public pg_database_owner` | `schema "public" already exists` | Every database has the schema `public` |
| `3724; 826 16454 DEFAULT ACL public DEFAULT PRIVILEGES FOR SEQUENCES supabase_admin` | `permission denied to change default privileges` | Supabase's own default privileges in `public`, which only `supabase_admin` may set; the BOS makes nothing as `supabase_admin` |
| `3726; 826 16456 DEFAULT ACL public DEFAULT PRIVILEGES FOR FUNCTIONS supabase_admin` | the same | The same |
| `3725; 826 16455 DEFAULT ACL public DEFAULT PRIVILEGES FOR TABLES supabase_admin` | the same | The same |

The entry numbers change from copy to copy; the script compares an entry's type, name and owner with the error. The first attempt listed one more error, which is not expected and is not on the list: `7395; 2606 22142 FK CONSTRAINT public whatsapp_message_keys whatsapp_message_keys_message_fk postgres`, `insert or update on table "whatsapp_message_keys" violates foreign key constraint`, because the copy held `whatsapp_message_keys` but none of `whatsapp_messages`' rows, whose partitions are in `messaging_partitions`, a schema the backup job (`SCHEMAS` in `infra/aws/backups.yaml`) and `app_backup`'s grants then left out. Both now hold it, and `packages/db/src/backup-schemas.test.ts` fails on a schema a migration makes that either leaves out; the passing run's copy restored with only the four errors above.

## Runs

### The first local run
The lead's, on 30-11-2026, in the cloud VM: the worktree's fresh Postgres 17.6 (the Supabase image) migrated and seeded, `e2e:seed` and the demo loader for some volume, the copy made with `make-copy.sh` (the seven schemas of `infra/aws/backups.yaml`), and the drill with `--source` into `drill_restore` on the same server, with no person at the terminal. Step 5's comparison counts only rows made more than 5 minutes before the copy, which on a database seeded minutes earlier is a handful, so this run proves the totals more than the comparison; the owner's run on production's copy tests the comparison properly. Beside the record, `whatsapp_messages` (27 rows) and `whatsapp_message_keys` (21) held the same counts in both databases, and `messaging_partitions` its 5 partitions.

#### 30-11-2026 copy drill, local Postgres

| | |
|---|---|
| Started | 2026-11-30T20:19:14Z |
| Copy | `local.dump`, SHA-256 `adb0fb1d75d10728ef678c0383ccdfdf5a936fee923180f1743cb2c99d4b494c` |
| Copy's time | 2026-11-30T20:19:03Z (the archive's own time) |
| Target | `postgres://postgres:***@127.0.0.1:54346/drill_restore` |
| Source | `postgres://postgres:***@127.0.0.1:54346/postgres` |
| Tools | psql (PostgreSQL) 17.6; pg_restore (PostgreSQL) 17.6 |

| Step | Result | Time | Figure |
|---|---|---|---|
| 1 The copy | pass | 0 min 0 s | SHA-256 matches the build |
| 2 Roles and extensions | pass | 0 min 5 s | made: pg_trgm btree_gist vector; there already: app_user auth_service outbox_publisher app_reader webhook_receiver app_backup readonly_reporter |
| 3 Restore | pass | 0 min 3 s | errors listed: 4, all on the expected list; tables whose data was restored: 167 |
| 4 db:verify | pass | 0 min 2 s | db: every migration is applied as it is on disk |
| 5 Row counts | pass | 0 min 10 s | no row the source had at the copy's time is missing |
| 6 Sign-in | not checked | 0 min 0 s | no person at the terminal: the whole time below stops before it |
| 7 Recovery targets | pass | 0 min 0 s | whole drill 0 min 22 s against the RTO of 4 h 0 min 0 s; the copy's age at the start 0 min 11 s against the RPO of 6 h 0 min 0 s |

Row counts ("before" is made before 2026-11-30T20:14:03Z, the copy's time less 5 minutes):

| Table | Restored | Restored, before | Source, before | Compared |
|---|---|---|---|---|
| entities | 4 | 0 | 0 | same |
| accounts | 105 | 4 | 4 | same |
| opportunities | 71 | 1 | 1 | same |
| stock_movements | 17 | 2 | 2 | same |
| payments | absent | | | in neither database |
| audit_logs (2026-11) | 553 | 0 | 0 | same |

pg_restore's errors:

| TOC entry | Error | Expected |
|---|---|---|
| SCHEMA public pg_database_owner | ERROR: schema "public" already exists | yes |
| DEFAULT ACL DEFAULT PRIVILEGES FOR SEQUENCES supabase_admin | ERROR: permission denied to change default privileges | yes |
| DEFAULT ACL DEFAULT PRIVILEGES FOR FUNCTIONS supabase_admin | ERROR: permission denied to change default privileges | yes |
| DEFAULT ACL DEFAULT PRIVILEGES FOR TABLES supabase_admin | ERROR: permission denied to change default privileges | yes |

- The copy: pg_dump 17.6 from PostgreSQL 17.6, tables with data: 167, size 2.4M.

**Result: pass**
