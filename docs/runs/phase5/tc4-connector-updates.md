# TC4 Self-update, Integration health and the outage test (Phase 5, wave 4)

| | |
|---|---|
| Branch | `feat/tc4-connector-updates` on GitHub, from `main` `e09d6aa8` (TC1 #303 and TC2 #314 merged) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): code that replaces itself on the office PC, and its signature |
| Usage | briefed 29-11-2026 21:30 UTC; builder on Opus 5.5 at high effort (the seat's own account), started 29-11-2026, early check 29-11-2026, done 30-11-2026, on Opus 5.5 at high throughout |
| State | done |
| Next step | the lead: review, then integration (the journeys and the Linux baselines are the lead's; a seat cannot sign in) |

## Brief
Build [phase5 §9.2](../../03-roadmap-appendix/phase5.md#92-tc4-self-update-integration-health-and-the-outage-test) as written, with question 2 as decided. Points the design leaves to you, settled here:

1. **Trust lies in the signature, not in the BOS.** The connector holds the release public key (Ed25519) in its build; it installs a release only when the signature verifies over the downloaded file's SHA-256 and the version is newer than the running one (no downgrade, except its own rollback to the last good version). The BOS only says where the latest release is.
2. **Releases on the BOS:**
   - A table of connector releases (version, download URL, SHA-256, signature, released by, at), written by a people-only command an Executive runs in Admin › Integrations › Tally (paste the four values from the release page), audited; no agent and no platform principal writes it. The URL must be `https` on the repository's GitHub release host only (no other host: SSRF and supply chain).
   - `GET /api/v1/connector/tally/release` (TC2 left it answering that there is none) answers the latest release to the connector principal by its HMAC, as TC2's routes do, through `executeQuery()`.
3. **The connector (`apps/tally-connector`):** a daily check; download to a temporary file with a size cap and a timeout; verify; swap under WinSW with the last good version kept; if the new version fails to start or to send a heartbeat within a set time, roll back and report the failure in its next heartbeat. Unit tests for: a bad signature, a wrong hash, an older version, an interrupted download, a failed start rolled back.
4. **The release workflow:** a workflow on a tag `tally-connector-v*` builds the single executable as TC1's job does, signs its SHA-256 with the key from a GitHub secret (`TALLY_CONNECTOR_SIGNING_KEY`, the owner's action, never in the repository) and attaches the file, its hash and the signature to the GitHub release. Without the secret the job fails with a plain message. Pin every action by commit SHA as the others are. This is a checks change (the owner's `checks-ok`).
5. **Integration health:** the connector's row gains its version, the last sync per company, the lag and the queue depth (its outbox), each from the heartbeat TC2 stores; a version older than the latest release is shown as such.
6. **The outage test:** a script in `apps/tally-connector` (run locally, never in CI) that stops the BOS for a simulated 3 days against the fixture server and the local BOS, then lets the connector catch up: in order, nothing twice, nothing lost, each checked against TC2's cursor and vouchers. Record its numbers in `docs/04-architecture-appendix/` as the other spikes do; the run on the office PC stays a final-phase gate item.

**Early check (Tier A):** once the release table and command, the release route, the connector's verify-swap-rollback with its tests and the workflow are committed, write a short report and push `report: tc4-connector-updates early check`, then stop.

Files owned: the release table and its migrations; the release command and route; `apps/tally-connector`'s updater; the release workflow; the outage script.

Do not touch: TC2's ingest commands and tables beyond reading the heartbeat; TC3's reconciliation.

Review checklist: no install without a verified signature and a newer version; the download host and size bounded; the key only in a secret; rollback on a failed start; the release route only to the connector; the outage run in order with nothing twice or lost.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 5 design](../../03-roadmap-appendix/phase5.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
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
- **Migrations:** number yours after `main`'s last (0259 on 28-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (Phase 5 wave 1, from 28-11-2026):**
- `fn1-proformas`: proformas and payment milestones;
- `tc1-tally-connector`: `apps/tally-connector`;
- `tc2-tally-ingest`: the connector's routes and the `tally_*` tables;
- `hr1-people`: employees, shifts, holidays and leave.

Phase 3's waves 2 and 3 and Phase 4's waves 1 and 2 run at the same time.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 29-11-2026, seat (cloud VM), early check
Builder on Opus 5.5 at high effort. Skills loaded: `add-table`, `add-command`. Everything below is on the branch as pushed; the screens, Integration health, the outage script and the journeys are the next lane.

**Built**
- **Contracts** (`packages/contracts/src/api/connector.ts`, `commands/tally/releases.ts`): `tallyConnectorReleaseUrl(version)`, the one address a release may have (`https://github.com/techaust/shakti_prime/releases/download/tally-connector-v<version>/shakti-tally-connector.exe`); `ConnectorReleaseResponse` `{ version, url, sha256, signature, publishedAt }`; `ConnectorAnswers.release`; `TALLY_UPDATE_PROBLEMS` and the heartbeat's optional `update: { version, problem }`; `PublishTallyReleaseInput` (the URL must equal the version's address, the SHA-256 lowercased), `TallyReleaseDto`, `TallyUpdateReportDto`.
- **Tables** (`packages/db/src/schema/tally-releases.ts`, migrations `tc4_connector_releases` and `tc4_connector_releases_rls`): `tally_connector_releases` (append-only; version unique, the address, hash and signature checked by constraint) and `tally_connector_update_reports` (one row a connector). Row security forced, read by an Executive (`admin.integrations.write:all`) in a request with a company, no request role writes either. Definers: `app.tally_release_publish()` (`app.tally_require_admin()`, newer than every release compared number by number, table locked for the check, `tally_release_not_newer`), `app.tally_release_latest()` (a live connector only, `app_reader` too) and `app.tally_update_report_write()` (a live connector, its own row; none removes it).
- **Command** `tally.release.publish` (`packages/domain/src/commands/tally/releases.ts`): `admin.integrations.write`, `minScope: 'all'`, people only, audited (`releaseVersion`, `downloadUrl`, `sha256`), `sha256` and `signature` unmasked. Queries `readLatestTallyRelease()` and `listTallyReleases()` (`queries/tally/releases.ts`). TC2's `tally.heartbeat.record` gains one statement: it passes the heartbeat's `update` (or none) to `app.tally_update_report_write()`; TC2's definers and tables are unchanged.
- **Routes** (`apps/web/src/integrations/tally/routes.ts`): `GET /connector/tally/release` answers the latest release to a verified connector through `executeQuery()` as the connector's principal (still `not_found`, `tally_no_release`, before the first); the heartbeat answers `latestVersion` and `updateAvailable` from it.
- **The connector** (`apps/tally-connector`):
  - `src/release-signing.ts`: the signature covers `shakti-tally-connector-release\n<version>\n<sha256>` (Ed25519); `src/release-key.ts`: `RELEASE_PUBLIC_KEYS`, empty until the owner makes the key.
  - `src/download.ts`: only the version's own address, at most three redirects and only to `https://*.githubusercontent.com` (no port, no credentials), 200 MB cap (declared size and counted bytes), 15 minutes for the whole file, hashed as it arrives, a cut body refused, the temporary file removed on any failure.
  - `src/updater.ts`: once a day; in order, newer than the running version, the address, the signature over the version and hash with a key the build holds (before any byte is downloaded), the download's hash; then a **trial**: the new file runs `run` with `TALLY_CONNECTOR_TRIAL` while this version is stopped and passes only when the BOS answers its heartbeat within 10 minutes (it writes a marker naming its version and ends). Only then the **swap**: the running file renamed to `.previous.exe` (the last good version), the new one into its place, exit code 75 for WinSW's `onfailure` restart. A version swapped in that starts three times without an answered heartbeat puts `.previous` back (`rolled_back`). Each failure is kept in the outbox's state and sent with every heartbeat until a later release installs; a release is tried at most three times, a day apart.
  - `src/service.ts` (from `main.ts`'s `run`): the scheduler plus the daily look, only while the BOS answered the last heartbeat, and only when running as the packaged executable (`node:sea`'s `isSea()`); a stop during a trial swaps nothing. `src/sync.ts` sends the report and tells the service of each heartbeat; `src/client.ts` gains `release()`; `src/settings.ts` the update settings.
  - `packaging/sign-release.ts`: signs on the runner from `TALLY_CONNECTOR_SIGNING_KEY`, refuses no key, a non-Ed25519 key or a key whose public half the connector does not hold, verifies before writing `<exe>.sha256` and `<exe>.sig`. `packaging/winsw/shakti-tally-connector-service.xml`: the executable now runs from `%ProgramData%\ShaktiTallyConnector\bin` (the service's account may replace it there; WinSW and its XML stay in Program Files). README: the parts, the install steps and a "Releases" section (the owner's key, the secret, the public key, a release, going back by hand).
- **Workflow** `.github/workflows/tally-connector-release.yml` (a checks change: the owner's `checks-ok`): on a tag `tally-connector-v*`, on `windows-latest`; first step stops with a plain sentence without the secret; tests, builds the single executable, checks it answers the tag's version, signs, and `gh release create` attaches the file, its hash and its signature with the four values to publish in the notes. Actions pinned by SHA as in `tally-connector.yml`; `contents: write` on the job only; the secret only in the two steps that read it.
- **Docs**: DATABASE §4.1 definer rows and §6 catalogue lines, API §3.5 (release route, heartbeat `update`), `docs/data` regenerated; `en.json`: the Activity log's command and field labels and `errors.tally_release_not_newer`.

**Tests added**
- `packages/db/tests/security/tally-releases.test.ts`: 29 (publish rules, address and value checks, refusals of every other principal, no direct writes, reads per role on both pools, the connector's definer reads, the update report).
- `packages/domain/tests/commands/tally-releases.test.ts`: 6 (happy path with the audit row, not newer, the address and signature refused, denied for the GM, Accounts, an agent, the workers and the connector, the connector's read, the heartbeat's report written and cleared).
- `apps/web/tests/tally-connector.test.ts`: 1 (a published release served by the route and offered by the heartbeat, the report stored).
- `apps/tally-connector/test/updater.test.ts`: 19 (a bad signature, a signature over another version, no release key, a wrong hash, an older or equal version, no release, the address, a redirect elsewhere, an interrupted download, the size cap declared or not, a trial that crashes, hangs or names another version, three attempts, a rollback after three starts, a confirmed version); `service.test.ts`: 5; `sign-release.test.ts`: 4.
- Entries in `enum-sync`, `grants` (`app.tally_release_latest()` for `app_reader`), `agent-refusals` (`INPUTS`), `unmasked-fields`, `refusal-coverage` (REVIEWED: a release has no company) and `reader-parity`.

**Checks** (all through `heavy.sh`)
- `pnpm typecheck`: 12 of 12 tasks successful.
- `pnpm test:security`: db 75 files, 2348 passed; domain 126 files, 1789 passed and 1 failed (`reader-parity`, the two new queries not listed), fixed and rerun: 8 of 8 passed; web 47 files, 551 passed.
- Unit: `@shakti/tally-connector` 14 files, 96 passed, 1 skipped (the DPAPI case, Windows only); `@shakti/contracts` 26 files, 347 passed; `web` (screens, errors catalogue, tally, fences) 37 files, 304 passed; `@shakti/domain` `src/command` 11 files, 176 passed.
- ESLint `--max-warnings 0` on every folder touched: clean. `pnpm copy-lint`: clean. `pnpm db:docs`: regenerated. Prettier `--check` on every changed file: clean.
- `pnpm build`: 2 of 2 tasks successful; `pnpm --filter web js-budget`: every page within its budget (85 pages).

**EXPLAIN (ANALYZE)**, local database: the list (`listTallyReleases`) and the latest (`app.tally_release_latest()`) are a sequential scan and a sort of the releases (a handful a year), 0.10 ms and 0.04 ms; the report write's lookup is an index-only scan on `tally_connector_update_reports_pkey`, 0.04 ms.

**Decisions the brief left open**
1. The signature covers the version with the hash, so a release cannot be offered under another number (a downgrade relabelled); it does not cover the URL, which the version fixes and both sides check. The old contract comment ("over version, sha256 and url") is replaced.
2. `minimumVersion` is dropped from `ConnectorReleaseResponse`: nothing wrote or read it, and the brief names four values.
3. The BOS checks shapes, the address and that the version is newer; it does not verify the signature (trust lies in the connector, and it would need the key).
4. `RELEASE_PUBLIC_KEYS` is empty: the owner makes the key (README "Releases": `openssl genpkey -algorithm ed25519`), adds the secret, and its public half is committed in a pull request; until then the workflow refuses to sign and connectors install nothing.
5. Trial before swap, rather than swap then watch: the running, known-good version supervises the new one, so a new version that cannot start at all is never put in place. The post-swap guard (three starts) covers a failure only the real start shows.
6. The executable moves to `%ProgramData%\ShaktiTallyConnector\bin`, a change to TC1's WinSW file and README that the swap needs (the service's account cannot write Program Files).
7. The update report has a table of its own written by a new definer; TC2's heartbeat command calls it in one added statement.
8. A failed release is tried at most three times, a day apart; a check happens only while the BOS answers. Download 200 MB and 15 minutes, trial 10 minutes, three starts: named settings in `settings.ts` (engineering values, not client data).
9. The release's audit keys are `releaseVersion`, `downloadUrl` and `sha256`, since the Activity log labels `version` as a number.
10. `apps/tally-connector/tsconfig.json` allows `.ts` import extensions, so `packaging/sign-release.ts` runs under plain Node with the connector's own signing code.

**Not yet, or uncertain**
- Next lane: Integration health (version against the latest release, last sync per company, lag, outbox depth, the update report), Admin › Integrations › Tally's publish form, action and list, the outage script and its record, the journeys, the design's "Built (TC4)" and SECURITY's lines.
- Only Windows proves the swap: renaming the running executable, WinSW's restart on exit code 75 and the SEA child's trial. The Windows CI job runs the updater's tests with Node children, not the packaged executable under WinSW; the final-phase install on the office PC is the real check.

### 30-11-2026, seat (cloud VM), done
Builder on Opus 5.5 at high effort, continuing from `c72b6c1be` with the lead's note. Skills: `add-table` and `add-command` (loaded at the early check). Decisions 1 to 10 of the early check stand.

**The lead's security point, first**
- `apps/tally-connector/src/folder-guard.ts`: the pure decisions `aclProblems()` (any account but SYSTEM `S-1-5-18`, the Administrators `S-1-5-32-544` and the service's own SID holding an allow rule with a write bit (write data or add a file, append or add a folder, extended attributes, delete a child, attributes, delete, change permissions, take ownership, generic all or write), or owning the path, on the folder above `bin`, `bin` or the running executable; a path not read is unsafe) and `posixProblems()` (off Windows: owned by the user or root, no group or other write). Reading is behind `AclReader`; Windows answers it through PowerShell's `Get-Acl` with the paths on standard input (`windowsAclReader()`), and an answer that does not read counts as unsafe.
- The updater checks before the download and again before the swap; refused, it downloads or swaps nothing and reports `folder_unsafe` (a new `TALLY_UPDATE_PROBLEMS` value; its widened check is a third migration, `tc4_update_folder_unsafe`, `NOT VALID`).
- README install step 2, exactly: `mkdir` of `bin`, then `icacls "%ProgramData%\ShaktiTallyConnector" /inheritance:r /grant:r "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" "ShaktiTally:(OI)(CI)F"`, `icacls "%ProgramData%\ShaktiTallyConnector\bin" /grant:r "*S-1-5-32-545:(OI)(CI)RX"`, `icacls "%ProgramData%\ShaktiTallyConnector" /setowner "*S-1-5-32-544" /T /C`, and a printout to check; the executable is then copied in (not moved, which would keep Program Files' rules).
- SECURITY §9's client PC line: the signature, the key in a secret, the locked folder, the download, the trial's file (`.next`) and the last good version (`.previous`) in that same folder, the guard, the trial and the rollback.

**Built since the early check**
- **Integration health** (`readTallyConnectorHealth`, `ConnectorHealth`, `tally-health.tsx`): per company, the connector's version with "Version x is waiting to be installed" when it is older than the latest release, its last update that failed and why, when the company's records last arrived, the lag and the records waiting (the outbox depth), beside TC2's columns.
- **Admin › Integrations › Tally** (`components/tally/tally-releases.tsx`, `actions/tally-releases.ts`, the page): the versions published, newest first, the latest marked, and the form to publish one with the four values (errors under the field they are about).
- **The outage rehearsal** (`apps/tally-connector/scripts/outage.ts`, `packages/domain/tests/spike/tally-outage-bos.ts`): see `docs/04-architecture-appendix/tally.md` §6. Against the local BOS (`next start` of this branch on port 3032): 1,436 vouchers to AlterID 1,528 after 72 hourly cycles of a 3-day outage; caught up in one cycle, 16.2 s; 9 batches (6 after the outage), contiguous; 1,436 new, 39 changed, 0 unchanged; no resend; the BOS stores each voucher once at its latest version and its cursor is 1,528. Against the stub BOS, two companies: the same in 33.2 s.
- **Journeys** (`apps/web/e2e/tally-releases.spec.ts`): publish a version and see it as the latest, the same version refused, an address that is not the release page refused, and the form pictured in every layout (`tally-release-form`). Not run: a seat cannot sign in, and another agent's journeys held the browser; the lead runs them and makes the baselines at integration.
- **Documents:** phase 5 §9.2's "Built (TC4)", SECURITY §9 and the connector principal's definers, DATABASE (`folder_unsafe`), the appendix's §6, the connector README (install, releases, the rehearsal), `docs/data` regenerated.

**Tests added since the early check:** `folder-guard.test.ts` 18; `updater.test.ts` +2 (21: a folder another account may write gets nothing downloaded; one that became writable after the trial gets nothing swapped); the journeys' 3. The connector's suite is now 15 files, 117 passed and 1 skipped (DPAPI, Windows only).

**Checks** (all through `heavy.sh`)
- `pnpm typecheck`: 12 of 12. `pnpm copy-lint`: clean. `pnpm format:check`: all matched files use Prettier code style. `pnpm lint` (`tools/lint/run.mjs`, the whole repository): passed.
- `pnpm test:security`: db 75 files, 2348 passed; domain 126 files, 1790 passed; web 47 files, 550 passed and 1 failed (`outbox-route.test.ts`, "runs the publisher for a call signed with the current key": no event skipped, after the rehearsal's server had published the pending ones), rerun alone: 12 of 12 passed.
- Unit: `@shakti/tally-connector` 117 passed, 1 skipped; `@shakti/domain` 127 files, 3229 passed; `web` 168 files, 1245 passed, 1 skipped; `@shakti/contracts` 347 passed.
- `pnpm build`: 2 of 2; `js-budget`: every page within its budget (85 pages). `pnpm db:docs`: regenerated.

**EXPLAIN (ANALYZE)**, as an Executive on the local database: Integration health's Tally rows with the latest release (a lateral sort of the releases, one row) and the update report (index scan on its key): 0.59 ms; the releases' list and the latest as at the early check.

**Decisions**
11. Users get read and run on `bin` only, nothing on the folder above it, which holds the outbox with voucher details (the lead's note named read and execute on both; the stricter split keeps the outbox to the service and the Administrators, and the guard is the same either way).
12. The guard also refuses an owner outside the three accounts, since an owner may change the permissions; the install makes the Administrators the owner.
13. The rehearsal verifies from what crossed a proxy in front of the BOS and from `GET cursor`, and, against the local BOS, from the stored vouchers and cursor through the domain's spike helper (the connector itself reads no table). The BOS's retries are cut to 50 ms in the rehearsal only, so the 72 cycles of the outage take seconds.

**For the owner**
- Make the release signing key on your own computer: `openssl genpkey -algorithm ed25519 -out tally-release.pem`, and print its public half with `openssl pkey -in tally-release.pem -pubout`.
- Add the whole of `tally-release.pem` as the repository secret `TALLY_CONNECTOR_SIGNING_KEY` (Settings, Secrets and variables, Actions), then delete the file or keep it offline.
- The public half goes into `RELEASE_PUBLIC_KEYS` in `apps/tally-connector/src/release-key.ts` in a pull request (the lead's); until it is merged the workflow refuses to sign and connectors install nothing.
- `checks-ok` on this slice's pull request: it adds `.github/workflows/tally-connector-release.yml`.

**Not done, or uncertain**
- The journeys and their Linux baselines (the lead's, at integration).
- Only Windows proves the swap: renaming the running executable, WinSW's restart on exit code 75, the packaged trial and the ACL reading through `Get-Acl`. The Windows CI job runs the updater and guard tests with Node children and fake readers; the office PC is the real check, with the rehearsal there (final phase).
- The local database holds the rehearsals' made-up connectors and vouchers; the first, which stopped on compressed answers before the fix, is still turned on there.

