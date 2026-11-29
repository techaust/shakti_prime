# F2 Sync engine and conflict review (Phase 4, wave 2)

| | |
|---|---|
| Branch | `feat/f2-sync` on GitHub, from `main` after F1 and J1 merged |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): offline sync of commands, with conflicts |
| Usage | briefed 28-11-2026; built 28-11-2026 on Opus 5.5 at high effort, on the seat's own account (early check, done and the fix round) |
| State | prepped for integration (main 055332d8 taken in, finding 9 fixed) |
| Next step | the lead integrates and opens the pull request |

## Brief
Build [phase4 §7.4](../../03-roadmap-appendix/phase4.md#74-f2-sync-engine-and-conflict-review) as written, with ADR 0012 (accepted). Read `packages/contracts/src/api/sync.ts` first; it is the protocol. Follow [AGENTS §5](../../../AGENTS.md#5-domain-commands). Points the design leaves to you, settled here:

1. **Routes:** `GET /api/v1/sync/pull?since=` and `POST /api/v1/sync/push`, on F1's mobile bearer, through `withRequestContext()` as the person, with F1's `X-App-Version` gate.
   - The cursor is opaque (a signed, versioned encoding of per-collection high-water marks, never a raw timestamp the client can forge into another company's rows). An expired or foreign cursor answers a full pull.
   - Pull pages are bounded (named default) and each collection reads under the person's own row security.
   - Push takes 1 to 100 commands in order, each through `executeCommand()` with its idempotency key (F1's Redis front, then `idempotency_keys`), answered `applied`, `replayed`, `conflict` (with the server's record), `rejected` (a domain error's code and reason) or `held` (a later command on a record with an open conflict).
2. **The collections registry** (`packages/domain/src/sync/collections.ts`): each collection names its DTO, its scope rule and its conflict rule. F2 registers `projects`, `project_milestones`, `customer_sites` and `reference` (the person's companies, pipelines' segments and the items a field engineer may pick). Later slices add theirs with one entry.
3. **Conflict rules** as ADR 0012 and §7.4 say, each a pure function with unit tests: `state_changed`, per-field merge by `clientTime` (`field_newer_on_server`), `record_removed`, `stock_short`.
4. **The app** (`apps/field`): the WatermelonDB schema and models for the four collections; the sync loop (pull then push, on start, on regaining a network, every 5 minutes while open); the outbox of commands with client UUIDv7 ids; the Conflicts screen showing both versions and the person's choice; the copy in `apps/field/messages/en.json`. Nothing is discarded unseen.
5. **Tests:**
   - the protocol against the real API and Postgres with WatermelonDB's LokiJS adapter in Node (jest in `apps/field`, the API in the web suite);
   - a device offline for 5 days with 500 commands syncing without loss or duplicate effects (FLD-02);
   - two devices editing one record merging field by field;
   - a cursor of another person or company refused; a pull never returning a row the person cannot read.
   
   The native build job of `ci.yml` builds the app on CI; you cannot run Gradle in the seat.

**Early check (Tier A):** once the routes, the registry, the conflict rules and the protocol tests pass, write a short report and push `report: f2-sync early check`, then stop.

Files owned: `apps/web/src/app/api/v1/sync/**`; `packages/domain/src/sync/**`; the sync parts of `apps/field`.

Do not touch: the field screens of later slices (F3, F4); mobile sign-in (F1's).

Review checklist: the cursor cannot reach another person's or company's rows; every pushed command runs as the person through `executeCommand()` with its key; no duplicate effects after replays; nothing discarded without the person's choice.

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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: f2-sync <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: f2-sync blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0259 on 28-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (Phase 4 wave 2, from 28-11-2026):**
- `j5-scheduling`: crews, schedule slots, unavailability, the board;
- `j6-qc-costs`: checklists, QC inspections, project cost lines, the contractor vendor kind;
- `f2-sync`: the sync routes, the collections registry, the app's sync loop and Conflicts screen.

On `main` already: J1 (projects), J2 (loans), F1 (the field app and mobile sign-in). Being integrated beside you: J3, H2, U2, H3, R3, HR1, FN1, TC2.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 28-11-2026, seat (worktree `f2-sync`, Postgres 54332): early check
The server half is built and its protocol tests pass: the routes, the collections registry, the conflict rules and the cursor. The app half (WatermelonDB, the sync loop, the outbox, the Conflicts screen and the jest tests with LokiJS) waits for the lead's word. Skills: none loaded (the brief names none and no command or table was added; AGENTS §5 and §6 followed for the column and the definer).

**Built (files):**
- Contracts: `packages/contracts/src/api/sync-records.ts` (the strict records of `projects`, `project_milestones`, `customer_sites` and `reference`, `SYNC_RECORD_SCHEMAS`, `companyRecordId()`); `endpoints.ts` (both sync routes also answer `integration_unavailable`).
- Domain, `packages/domain/src/sync/`: `cursor.ts` (signed, versioned cursor), `conflicts.ts` (the four rules as pure functions and the failure answer), `collections.ts` (the registry: record, scope rule, source SQL, conflict rule and pushable commands per collection; `crm.site.upsert`'s field merge), `source.ts` (the working set: the projects the person runs or is on), `pull.ts` (`syncPull()`, a read-only query), `push.ts` (`syncPush()`, one `executeCommand()` per command); exported from `index.ts`. `WORKSHOP_DEFAULTS.field` gains `syncPageLimit` 500, `syncCursorDays` 30 and `finishedProjectDays` 7 (machines readme regenerated).
- Database: `customer_sites.field_changed_at` (generated migration `0260_f2_site_field_stamps`) and the custom migration `0261_f2_sync`: the trigger `app.customer_sites_stamp_fields()` and the definer `app.sync_project_sites(uuid[])` (`projects.read:own`, the projects the caller reads, the place without an address line, `app_user` and `app_reader`). `docs/data` regenerated.
- Web: `apps/web/src/sync/routes.ts` (`syncPullRoute`, `syncPushRoute`, the cursor key derived from the field app's key pair) and `route-deps.ts`; `apps/web/src/app/api/v1/sync/pull/route.ts` and `push/route.ts`; `withCaller` exported from F1's `auth/mobile-routes.ts` (one word, so the sync routes share F1's front); `errors.cursor_expired` and `errors.sync_command_unknown` in `en.json`.
- Documents: API §3.2 rows marked built, ARCHITECTURE §10, DATABASE (the definer row and the column).

**Tests added:** unit `cursor.test.ts` 5, `conflicts.test.ts` 9, `collections.test.ts` 5; web suite `apps/web/tests/sync.test.ts` 11 on real Postgres through the routes with real bearer tokens (own working set only, under row security; paging and only-what-changed; another person's, an edited and a malformed cursor expired; leaving and joining the working set; the version gate; apply and replay; `state_changed` with the server's record and `held`; `record_removed`; `sync_command_unknown`, a forbidden command, another company; two phones merging one site field by field; FLD-02: 20 projects × 25 steps, 500 commands with client times over five days, five batches of 100, the third sent twice and the whole outbox once more: every step done once, 500 events, 500 audit rows, and the pre-offline cursor brings all 500 steps).

**Checks:**
- `pnpm test:security`: db 68 files, 2,015 tests passed; domain 115 files, 1,597 passed; web 43 files, 511 passed (4 of 4 tasks).
- Unit tests: contracts 344 passed, db 163, domain 2,848, web 1,279 passed and 1 skipped.
- `pnpm typecheck`: 12 of 12 tasks. `pnpm exec eslint --max-warnings 0` on every touched folder and file: clean. `pnpm copy-lint`: clean. `pnpm format:check`: clean. `pnpm db:docs` and `machines:docs` regenerated.
- `pnpm build` and `pnpm --filter web js-budget`: every page within its budget (69 pages).

**`EXPLAIN (ANALYZE, BUFFERS)`** (`packages/domain/tests/spike/sync-explain.ts`: 35,000 projects, 175,000 steps, 69,662 assignments, 2,000 sites, 3,000 items; a Field Engineer on 12 projects, a Project Manager running 200), under the policies: every collection's membership hash, full page and changes since an hour ago ran in 0.4 to 4.0 ms for both people. The first version scanned every project of the company and ran `app.project_is_mine()` on each (200 ms); the working set now starts from the person's own assignments and owned projects by their indexes.

**Decisions the brief left open (Assumptions):**
1. An expired or foreign cursor answers `validation_failed` with `cursor_expired` (API §3.2's row), and the app pulls everything again, rather than the server answering a full pull itself: the strict `SyncPullResponse` has no flag that a page restarts the set, and a silent full pull would leave on the phone a record the person no longer reads.
2. Leaving the working set: a record the person can no longer read cannot be read to be sent as a removal. Each round starts by hashing the working set's ids; the part that was surely there at the last round's start (each row's `since`) must equal that round's hash, or the pull answers `cursor_expired`. So removals reach the phone through the full pull, and F2 sends no `delete` change; a record made since never forces one, as its change brings it.
3. The working set is the projects the person runs or is on (not every project their role reads), live or finished within `finishedProjectDays` (7, a named default), with their steps and sites; `reference` is the companies of the request (with their pipelines' segments) and every active stocked item.
4. Marks: one per collection by a versioned code (`rf1`, `pr1`, `pm1`, `cs1`); a collection added or versioned later is read from its start. Each round reads again 10 minutes before the last round's start (writes still open then), and a cursor lasts `syncCursorDays` (30, the refresh token's life). A step's change time is its project's, which every step command writes.
5. The cursor is signed with a key derived from the field app's key pair (`refreshKey`, under its own label) and bound to the person and their companies; it holds no id and no editable time.
6. Field merge for `crm.site.upsert`: the new `customer_sites.field_changed_at` holds per field the server's time and the person of the last change, kept by a trigger (a schema change on CRM's table). A field is `field_newer_on_server` when someone else changed it after the engineer's `clientTime` to another value; the other fields apply in the same command (the conflict carries the record after them), and the person's own earlier edit never conflicts. The merge check and the command run in separate transactions, so an office edit landing between the two is overwritten; the window is one round trip.
7. Sites reach a Field Engineer through the new definer `app.sync_project_sites()`, which gives the map point and state code that J1's `app.project_customers()` does not (no address line, no phone): for the lead to confirm.
8. Only `projects.milestone.complete` and `crm.site.upsert` may be pushed; any other name is rejected (`sync_command_unknown`). Later slices list theirs per collection.
9. `replayed` is told from `applied` by reading the person's own `idempotency_keys` for the batch's keys first (one query, the `app_user` pool), so the runner is unchanged. A batch needs its own `Idempotency-Key`, kept a day in the key-value store; the same key with other commands answers 409 `idempotency_mismatch`.
10. Each pushed command runs scoped to the company its input names; one outside the person's companies is rejected `forbidden`. A rejection with `concurrent_change`, `internal`, `integration_unavailable` or `rate_limited` is one the app should keep and send again (`RETRY_LATER_*`), to build with the app.
11. `apps/web/src/errors-catalogue.test.ts` skips `packages/domain/src/sync/conflicts.ts`, whose `reason:` values are conflict reasons the field app words from its own catalogue, as the test already skips the API fixtures; `grants.test.ts` lists the new reader definer.
12. Once, by mistake, I ran `npx --no-install drizzle-kit --help` (the local binary, output discarded, nothing installed or fetched) before generating the custom migration with `pnpm exec drizzle-kit`.

**Not yet done:** the app half of the brief (item 4 and the jest protocol tests with LokiJS), phase4 §7.4's Built record, and the journeys (none: no web screen in this slice).

### 28-11-2026, seat (worktree `f2-sync`, Postgres 54332): done
Built on from the early check (85756cd9) with the lead's two changes, then the app half. Skills: none loaded (the brief names none).

**The lead's changes:**
- (a) The site's field merge is decided inside `crm.site.upsert`, in one transaction. `UpsertSiteInput` takes an optional `editedAt` (a time per field, `SITE_EDIT_FIELDS`; the push sets every field the phone set to its `clientTime`; the website sends none and its edits apply as before). The command reads the row `for update` with its stamps, keeps a field someone else changed after its time (`fieldsNewerOnServer`, now taking a time per field), applies the rest and answers the kept fields in `CustomerChangeDto.newerOnServer`. The push answers `field_newer_on_server` with the record when that list is not empty, so a replay answers the same. The push's separate merge read is gone. New test: an office edit holding the site's row while the push starts, the push's command waiting on the lock (seen in `pg_stat_activity`), the office's edit committing: the office's village is kept, the phone's PIN applied, the answer a conflict with the record. The two-phone test stays.
- (b) `apps/field/src/sync/conflict-copy.test.ts` reads every `reason: '…'` of `packages/domain/src/sync/conflicts.ts` and checks `conflicts.reasons.<reason>` in `apps/field/messages/en.json`, and that every key the Conflicts screen can show exists.

**The app half (`apps/field`):**
- `src/sync/schema.ts`, `models.ts`, `database.ts`, `native-database.ts`: WatermelonDB schema version 1 with one table per F2 collection (the server's record kept whole as JSON, checked against `SYNC_RECORD_SCHEMAS` as it arrives, with the columns looked up by) and the outbox; models without decorators; the phone's store on WatermelonDB's SQLite adapter with JSI. `src/test/memory-database.ts`: the LokiJS store for the tests, outside the app bundle.
- `src/sync/engine.ts`: pull into the store a page at a time (the page and its cursor in one write; a full pull keeps its cursor at its end and drops every record it did not send, also after `cursor_expired`); push the outbox in order, batches of 100, each command with the key it got when made; then pull again when anything was sent. Applied and replayed leave the outbox; a conflict or a refusal stays with the server's record for the person; a later command for the same record waits behind it; `concurrent_change`, `internal`, `integration_unavailable` and `rate_limited` stay waiting and are sent again. `resolve()`: Keep the office's (the command leaves, seen) or Send mine again (an edit whose fields someone changed later, as a new command made now). A store of another person (by email) is emptied before the first sync.
- `src/sync/uuid.ts` (UUIDv7 from expo-crypto's random bytes), `loop.ts` (on start, back on the screen, every 5 minutes, every 30 seconds while the last try found no network; stops at a refusal, which goes to the session), `sync-context.tsx` (the provider, the transport through the session's bearer and refresh), `describe.ts`, `sync-status-panel.tsx`.
- Screens: `app/conflicts.tsx` and `src/screens/conflicts-screen.tsx`, the tab "To check" with its count, each change with why, both versions field by field, and the choice; Settings shows what was sent and what waits, with Send now. `app/_layout.tsx` wraps the tabs in the provider. Copy in `apps/field/messages/en.json` (`tabs.conflicts`, `sync.*`, `conflicts.*`).
- F1's files touched for the sync parts: `auth/api.ts` (`syncPull`, `syncPush`, a call may carry headers), `auth/session.ts` (`withBearer` and `refused` exposed), `screens/settings-screen.tsx` (the panel), `app/_layout.tsx` (the provider and the tab), `test/jest-globals.d.ts` (the matchers and timers the new tests call).

**Tests added since the early check:** web suite `sync.test.ts` now 12 (the concurrency case); domain unit tests now `conflicts.test.ts` 10 and `collections.test.ts` 5; field jest: `engine.test.ts` 7 (full and paged pull with a refused record, changes since the cursor and the full pull after a removal, the shared phone, FLD-02 with 500 commands made over five days offline, the third batch's answer lost, each command acting once and first sent in order, at most 100 a batch; `state_changed` kept with its record and the next held; `record_removed`, `sync_command_unknown` and a "not now" sent again; two phones merging one site and Send mine again), `loop.test.ts` 3, `uuid.test.ts` 1, `conflict-copy.test.ts` 2, `conflicts-screen.test.tsx` 1.

**Checks (one run through the lock, after the last code change):**
- `pnpm typecheck`: 12 of 12.
- Unit tests: contracts 344, db 163 (after regenerating `docs/data`, which the DATABASE row edit had made stale; `src/docs` 23 of 23 again), domain 2,849, web 1,279 and 1 skipped, field 45, ui 107, tokens 146, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 and 1 skipped.
- `pnpm test:security`: db 2,015, domain 1,597, web 512 (4 of 4 tasks).
- `pnpm format:check`, `pnpm copy-lint`: clean. `pnpm build` and `js-budget`: every page within its budget (69). `pnpm lint` (whole repository): no finding.
- `EXPLAIN (ANALYZE)`: as at the early check (the sources have not changed since).

**Not run:** the native build (Gradle), which CI's android job does; journeys: none, as the slice has no web screen (the app's screens are covered by jest).

**Further decisions:**
1. `editedAt` is a time per field rather than one time, as the lead asked; the push gives every field the command's `clientTime`.
2. Records are kept whole as the server's JSON with a few indexed columns, so a later record shape needs no column change; a later slice adds its table to the schema with a migration.
3. The app has no network listener (none of the approved packages gives one): a 30-second retry while offline stands in for "on regaining a network".
4. After a push that sent anything the app pulls once more, so the phone shows what the office made of it before the person looks.
5. Refusals that say "not now" stay waiting, counted in `attempts`, and are never shown as conflicts.
6. On a shared phone the store belongs to the person by email; another person's sign-in empties it before the first sync, unsent commands included (they were the earlier person's, and the server would refuse them under the new one).

### 28-11-2026, seat (worktree `f2-sync`, Postgres 54332): fixes
The one fix round, findings 1 to 8 as the lead's triage says, on the branch as pushed at 47d96430; `main` not taken in. Skills: none loaded (the brief names none; no table or command added). The fix diff is `47d96430..HEAD`.

**Findings fixed:**
1. **Only the fields the person changed.** `crm.site.upsert` with `editedAt` on a change to a site now changes only the fields `editedAt` names; one the input carries unnamed (the required `type`, any other copy the phone sends) stays as the row holds it, neither applied nor reported. The website sends no `editedAt` and is unchanged. The push's `dated()` (`collections.ts`) passes on the phone's own `editedAt`, keeping only fields the input sets; an edit naming none changes nothing. The app records the changed fields when the command is made (`NewCommand.edited`, written into the outbox row's input as `editedAt`), and Send mine again re-dates them. Web suite: the office makes the site a rooftop after the phone's pull, the phone changes only the village: `applied`, type kept, `newerOnServer: []`; then the office makes it a factory and an earlier phone edit of the district: no false conflict on the type. Field jest: the same against the in-memory office.
2. **Shared phone.** Each outbox row keeps its owner (the signed-in email, new `owner` column of the not-yet-shipped schema version 1). Another person's sign-in deletes the pulled records, the cursor and the last-sent time, never the outbox. Pushes, conflicts, holds and the status counts read only the signed-in person's rows; Settings says how many changes of someone else wait for them (`sync.othersWaiting`); `resolve()` ignores another person's row. Test rewritten: the first person's two steps survive the colleague's sign-in and sync (nothing pushed under the colleague, nothing shown), and go out under the first person's own sign-in.
3. **The phone's clock.** As triaged, an edit's time after the server's own counts as the server's, but in `fieldsNewerOnServer()` with the command's `ctx.now` rather than in `dated()`: the push's input is the command's idempotency hash, so a clamp at the push would change between a first send and a replay and answer `idempotency_mismatch`. Unit test in `conflicts.test.ts`. The clamp alone cannot change an outcome, since every stamp is written by the server's trigger at the server's time, so a phone time clamped to the receipt still beats any stamp before it. What closes the skew: the app now dates each command (and its `editedAt`) on the office's clock as the last answer's `serverTime` showed it (`sync.clockOffset`). Field jest: a phone three days ahead dates its edit at the office's time.
4. **Back-off.** A whole pull or push refused with any reason other than the session's (`endsSession()`, exported beside F1's sign-out list in `auth/session.ts`) no longer stops the loop: it tries again after 30 seconds, doubling to 5 minutes, or the server's `Retry-After` when longer (the API client now reads that header into `retryAfterMs`). Loop tests: `internal`, `unexpected` and `integration_unavailable` in a row (30, 60, 120 seconds), then back to every 5 minutes; a `Retry-After` of 90 seconds.
5. **Holding behind a refusal for now.** Server: a command refused with `concurrent_change`, `internal`, `integration_unavailable`, `rate_limited` or an unexpected error (`isRetryLater()`) holds every later command of the batch whose input names the same project; a conflict still holds only its record. Phone: the push round ends at the first refusal for now, so that command goes first next time, ahead of everything made after it. New `push.test.ts` (3, the runner mocked) and a field jest case (150 steps, one batch sent, the refused command first in the next).
6. **The kept fields.** `SyncConflict` carries an optional `fields` (the fields the server kept, `field_newer_on_server` only); the push fills it from `newerOnServer`, the app keeps it (`kept` column) and the Conflicts screen shows those fields first, the address included (the person's own text beside "Changed by someone else. This phone does not show it."), then the person's other changed fields, never a field they did not change. `describe.test.ts` (1); the web suite's two-phone and lock cases now check `fields`.
7. **Stock.** `isStockShort()` matches `stock_insufficient` and H2's `reservation_stock_short` (`STOCK_SHORT_REASONS`, the reason added as a string); unit test.
8. **SECURITY.** Two sentences at the end of the Mobile paragraph: the cursor (key, binding, life, what a forged one can reach) and the phone's offline store (what it holds, the shared-phone rule).

Documents also brought in line: API §3.2's push row, phase4 §7.4's Built record.

**Tests added or changed:** domain unit `conflicts.test.ts` 10 → 13, `collections.test.ts` 5 (the dating case rewritten), new `push.test.ts` 3; web suite `sync.test.ts` 12 → 13; field jest `engine.test.ts` 7 → 10 (shared phone rewritten; the clock, the type kept, the round stop added), `loop.test.ts` 3 → 5, new `describe.test.ts` 1.

**Checks (through the lock, after the last code change):**
- `pnpm typecheck`: 12 of 12.
- Unit tests: contracts 344 passed; domain 2,855; web 1,279 and 1 skipped; field 51 (13 suites); db 163.
- `pnpm test:security` (slot database migrated and seeded first): db 2,015, domain 1,597, web 513 (4 of 4 tasks).
- `pnpm format:check`: clean. `pnpm copy-lint`: clean. `pnpm build`: 2 of 2; `js-budget`: every page within its budget (69). `pnpm lint` (whole repository): no finding.
- `pnpm db:docs` and `machines:docs`: not needed (no schema, migration or default changed).
- `EXPLAIN (ANALYZE)`: as at the early check (no source query changed).

**Not run:** the native build (CI's android job); journeys (no web screen).

**Decisions in this round:**
1. Finding 3's clamp sits in the command's merge rule, not the push, for idempotent replays; the skew itself is closed on the phone by dating on the office's clock, a step beyond the triage's text.
2. A phone site edit with no `editedAt` changes nothing on an existing site (the app always names its fields); a new site (no `siteId`) is made whole as before.
3. The server holds by the input's `projectId` (the only grouping a pushed command names); a site edit is held by its record, and the phone's round stop covers the rest.
4. A row made while no email was known has the owner `''`; such a phone has no shared-phone rule, as before.
5. The conflict's new `fields` and the outbox's `owner` and `kept` columns change the protocol and the app's store in place: neither has shipped (`main` has neither the routes nor the store).

## Review

### 28-11-2026, slice reviewer (worktree `f2-sync`, Postgres 54332), at 191d8587
Two findings block the merge (1 and 2, both high). The cursor, the pull's scope, the push's runner path and replay safety hold up.

| # | Severity | Where | What is wrong, and the failure | Fix | Status |
|---|---|---|---|---|---|
| 1 | high | `packages/domain/src/sync/collections.ts:236` (`siteMerge.dated`), `packages/contracts/src/commands/crm/customer.ts:95` (`type` required) | The push dates every field the input carries at `clientTime`, including fields the engineer did not edit. `type` is required, so every phone edit sends the phone's copy of it, which may be out of date. Failure: the engineer pulls at 09:00 and goes offline. The office changes the site's type to rooftop at 11:00. At 14:00 the engineer changes only the village. The push applies the phone's old `borewell` and answers `applied` with `newerOnServer: []`: the office's edit is overwritten and nobody sees it. Reproduced on 54332 by running `upsertSite` as the push calls it: the row ends `{"type":"borewell","village":"phone village"}`. The same happens to any unedited field a later screen sends with the edit. The reverse case shows a false conflict: when the office's change came after `clientTime`, `type` is reported as `field_newer_on_server` although the engineer never touched it. | Date only the fields the person changed. Either the app sends per-field `editedAt` (or the base values it edited from) and `dated()` keeps those times, or `type` becomes optional on an update with `siteId` and `dated()` never dates a field the outbox row does not mark as edited. Add a web-suite case: the office changes the type after the phone's pull, the phone edits the village, and the office's type is kept. | confirmed (reproduced) |
| 2 | high | `apps/field/src/sync/engine.ts:240-244` (`claim`), asserted by `engine.test.ts:130` | When another person signs in on a shared phone, `unsafeResetDatabase()` deletes the first person's outbox before their first sync: unsent commands and conflicts still waiting for a choice. The brief says nothing is discarded without the person's choice. Failure: an engineer completes steps offline, signs out at the depot, and a colleague signs in on the same phone. The steps are gone with no trace on the phone or at the office. The test asserts that the outbox ends empty. | Keep each outbox row's owner and push only the signed-in person's rows. Wipe only the records the other person pulled, never their unsent commands. Or refuse the new sign-in's sync, with a message, while another person's commands wait. Change the test to assert that the first person's commands survive and go out under their own sign-in. | confirmed (code path and test read) |
| 3 | medium | `packages/domain/src/sync/push.ts:128`, `packages/domain/src/sync/conflicts.ts` (`fieldsNewerOnServer`) | `clientTime` is the phone's clock, trusted without a bound, and an office stamp counts as newer only when it is after `clientTime`. Failure: a phone whose clock runs hours or days ahead (manual time, a fresh battery) wins every field merge against office edits made in that window, silently, and so does an outbox replayed with future times. | Clamp the date to the server's time of receipt (`min(clientTime, now)`) in `dated()`, and add a unit test. | confirmed (read) |
| 4 | medium | `apps/field/src/sync/loop.ts:55`, `apps/field/src/sync/engine.ts:222,319` | Any non-offline failure of a whole pull or push ends the loop: route-level `internal` (500), `integration_unavailable` (key-value store or keys down), `rate_limited` (429), and `unexpected` (a gateway's HTML 502). The engine answers `refused`, `session.refused()` acts only on sign-out and update reasons, and the loop clears its timer and waits for the app to come back to the foreground. Failure: an engineer with the app open on site all day gets one 502 at 10:00, and nothing syncs again until they leave and reopen the app, against "every 5 minutes while open". | Treat `internal`, `integration_unavailable`, `rate_limited` and `unexpected` like `offline` (retry with a back-off, honouring `retry-after`), and stop only for the session's reasons. Add a loop test. | confirmed (read) |
| 5 | low | `packages/domain/src/sync/push.ts` (`blocked` keyed by `command.id`), `apps/field/src/sync/engine.ts:254,303` | Holding is per record, never per dependency or across batches. A step whose completion gets a retry-later rejection (`internal`, `concurrent_change`) stays pending. The next step's completion, a different record, runs in the same batch, or in the next batch of the same push. It is refused as out of order and shown as `state_changed` ("someone at the office moved this on"), with only OK to choose, so it is dropped. The same goes for two edits of one site split across batches: the older one is retried after the newer one and overwrites it. | Hold every later command of the same project (or of the batch) behind a retry-later command, on the server and on the phone. On the phone, also stop the push round at the first retry-later answer. | plausible |
| 6 | low | `apps/field/src/sync/describe.ts:104`, the `SyncConflict` result | A `field_newer_on_server` conflict does not say which fields the server kept (the output's `newerOnServer` is not passed on), and the screen never shows `address`, which the site record does not carry. When the kept field is the address, every row shown reads the same on both sides, and Send mine again overwrites the office's address unseen. | Carry `newerOnServer` in the conflict's record or result, and show those fields first, the address included, from the person's own input. | plausible |
| 7 | low | `packages/domain/src/sync/conflicts.ts:58` | `stock_short` matches only `stock_insufficient`. `main` (H2) now also refuses stock moves with `reservation_stock_short`, so once a stock collection is pushed (F3), that refusal will show as a plain rejection. | Match both reasons when taking `main` in. | plausible |
| 8 | low | `docs/07-security.md` (Mobile paragraph) | SECURITY does not describe the sync cursor: an HMAC key derived from the field app's private key, bound to the person and their companies, lasting `syncCursorDays`. Nor does it describe the phone's offline store of customer places and its rule when people share a phone. | Add one sentence for each. | confirmed |

**Checked and found sound:**
- **The cursor:**
  - It is signed with HMAC-SHA256 under a key derived from `refreshKey`, which comes from the private key. It is bound to the person and the sorted company ids, compared in constant time, and versioned.
  - Another person's cursor, another company's, an edited one, one past its days and one ahead of the clock all answer `cursor_expired`.
  - It carries only times, a 96-bit membership hash and a position, and every read is under row security, so a forged or replayed cursor can at most make the person's own pull miss rows. It cannot reach anyone else's.
  - Rotating the key pair invalidates every cursor, and the app then pulls everything again.
- **The pull:**
  - Every source reads as the person under row security, from their own assignments and owned projects, through `executeQuery` with a name.
  - `entities` is limited to the request's companies by `entities_read`. `items` holds no cost column.
  - The milestones are read through the projects under their own policy, and the customer's details only through the J1 definer and `app.sync_project_sites()`.
  - The membership hash catches a record leaving the set and an old one joining it.
- **`app.sync_project_sites()`:**
  - It runs as a definer with `search_path ''`, checks `projects.read:own` in its body, and filters by the request's companies and by `projects.read:entity` or `project_is_mine()`.
  - Execute is revoked from `public` and `readonly_reporter` and granted to `app_user` and `app_reader`, and the grants test lists it. It is listed in DATABASE.
  - It returns no address line and no phone. Every role holding `projects.read:entity` also holds `crm.account.read:entity`, so only Field Engineers and LC tele-callers gain the map point, and only for their own projects.
  - The trigger `customer_sites_stamp_fields` rebuilds the stamps from `old`, so no statement can write them, and it runs after `pin_fill`. Its execute grant is revoked from `public` and `readonly_reporter`.
- **The push:**
  - Each command runs through `executeCommand()` as the person with its own key (the front, then `idempotency_keys`), in its own transaction, scoped to the company its input names. Another company is refused `forbidden`.
  - Only the two listed commands can be pushed.
  - A concurrent repeat waits on the key's claim, so it has no second effect.
  - The batch key is stored per person and compared by hash, and a replay answers the first answer, `field_newer_on_server` included.
  - The site merge is decided under the row's `for update` lock, which the lock test proves with `pg_stat_activity`.
  - No new event, audit field or permission.
- **No other slice's functions redefined:** `main` has since taken 0260 to 0262 (H2), so F2's two migrations need renumbering. No function or check that H2 redefines is touched here.

**Run (slot database, through the lock):**
- `pnpm db:migrate` and `pnpm db:seed`.
- Web suite `tests/sync.test.ts`: 12 passed.
- Domain security suite `customer-edits`, `agent-refusals` and `duplicates`: 118 passed.
- Db security suite `grants.test.ts`: 230 passed.
- Domain unit tests `src/sync` and `src/commands/crm`: 20 passed.
- Field jest `src/sync` and the Conflicts screen: 14 passed.
- A scratch script (in the scratchpad, not in the repository) reproduced finding 1.

**Not run:**
- The whole `pnpm test:security`, typecheck, lint, build and `js-budget`. The builder's done report lists them green, and no code changed since.
- The Android native build (CI's job).
- Journeys and screenshots: the slice has no web screen. The app's screens have no screenshot baselines, and the app's engine is tested against an in-memory office (`fake-office.ts`), not the real routes. That is as the brief allows, but drift between the two protocol halves is untested.

## Integration

**The lead's triage (28-11-2026 16:25 UTC): fix all eight in one round; findings 1 and 2 are high, so the reviewer re-checks the fix diff.**
- **1:** date only the fields the person changed. The outbox row records which site fields the person edited, the push sends only those fields' times (per-field `editedAt` in the sync input, or `type` optional on an update with `siteId`, whichever keeps `crm.site.upsert`'s other callers unchanged), and `dated()` never dates a field that was not edited. Add the web-suite case: the office changes the type after the phone's pull, the phone edits the village, the office's type is kept; and the reverse, no false conflict on an unedited field.
- **2:** never delete another person's unsent commands or open conflicts. Each outbox row keeps its owner; a sign-in pushes only its own rows, the pulled records of another person are wiped, and their commands wait (shown as waiting for that person) until they sign in again. Change the test to prove the first person's commands survive and go out under their own sign-in.
- **3:** clamp to the server's time of receipt (`min(clientTime, now)`) in `dated()`, with a unit test.
- **4:** `internal`, `integration_unavailable`, `rate_limited` and `unexpected` retry with a back-off (honouring `retry-after`) like `offline`; only the session's reasons stop the loop. Add a loop test.
- **5:** hold every later command of the same project behind a retry-later answer, on the server within a batch and on the phone across batches; the phone stops the push round at the first retry-later answer.
- **6:** carry `newerOnServer` into the conflict, and show those fields first, the address included, from the person's own input.
- **7:** `stock_short` also matches H2's `reservation_stock_short` (on `main` now).
- **8:** SECURITY's two sentences (the cursor's key, binding and life; the phone's offline store of customer places and the shared-phone rule).
- **Follow-up for STATUS, not this round:** the app's engine is tested against `fake-office.ts`; a contract test that runs the app's engine against the real routes comes with F3.

### 28-11-2026, slice reviewer: the fix round checked (`47d96430..851bbd81`)
All eight findings are fixed and tested. Findings 1 and 2, the high ones, are proved on Postgres and in the app's tests, so nothing here blocks the merge. The round introduced one new low finding (9), which needs a one-line fix.

| # | Fixed? | Evidence |
|---|---|---|
| 1 | fixed, tested | **The office's edit is kept.**<br>- The app records the fields the person changed (`NewCommand.edited`) and dates only those in `editedAt`. `dated()` passes on only the times of named fields the input carries. Given `editedAt`, `crm.site.upsert` changes only the named fields; the stale `type` stays as the row holds it.<br>- Re-run of finding 1 through `syncPush` on a fresh 54332 (scratch `f2rc-repro`): the office makes the site a rooftop, then the phone sends `type: borewell` and `village`, naming only the village. Answer: `applied`, `newerOnServer: []`. Row: `{"type":"rooftop","village":"phone village"}`.<br>- New web case: the office's later type stays, and an earlier edit of another field gives no false conflict on the type. The app's matching jest case passes too.<br>- The website path, with no `editedAt`, is unchanged: `customer-edits` and `agent-refusals` pass, 86 tests. |
| 2 | fixed, tested | **A shared phone keeps the first person's work.**<br>- Each outbox row keeps its owner. `claim()` deletes only the pulled records, the cursor and the last-sync time. Every outbox query, `resolve()` and the hold check are filtered to the signed-in owner.<br>- The jest case: the first engineer completes two steps offline and a colleague signs in. The colleague's sync sends nothing (`other.pushes` is empty), shows nothing to check, and counts `othersWaiting: 2`. When the first engineer signs in again, both steps go out under their own sign-in, and the office's effects are those two steps.<br>- Settings tells the colleague that the other person's changes are kept. |
| 3 | fixed, tested | **Phone clocks no longer win by running ahead.**<br>- On the server, `fieldsNewerOnServer` treats an edit time after the command's time as the command's time (unit test).<br>- On the phone, commands are dated on the office's clock, using the offset from each answer's `serverTime` (jest case with the phone's clock three days ahead). A phone running ahead is now corrected at the source, not just clamped. |
| 4 | fixed, tested | **The loop no longer stops on a server failure.** Only `endsSession()` reasons stop it. Every other refusal backs off from 30 s, doubling up to 5 minutes, or waits the server's `Retry-After` when that is longer, which the API now reads. Two loop tests cover this. |
| 5 | fixed, tested | **Later commands no longer jump ahead of one refused "for now".**<br>- On the server, `isRetryLater()` (unexpected errors included) holds every later command of the same `projectId` in the batch (`push.test.ts`, 3 cases).<br>- On the phone, a push round ends at the first such refusal, and that command goes first next time (jest: one batch, then the refused command first; 150 effects, none twice). |
| 6 | fixed, tested | **A conflict now shows what the office kept.** The conflict carries `fields`, the fields the server kept, stored on the outbox row as `kept`. The screen shows those first. The address shows as "Changed by someone else. This phone does not show it." (`describe.test.ts`, and `fields` asserted in the web cases). |
| 7 | fixed, tested | `STOCK_SHORT_REASONS` now holds `stock_insufficient` and `reservation_stock_short` (unit test). |
| 8 | fixed | SECURITY's Mobile paragraph now describes the cursor (its key, binding, contents and life) and the phone's offline store under the shared-phone rule. API §3.2 and the design's Built record match the code. |

**New in the round:**

| # | Severity | Where | What is wrong, and the failure | Fix | Status |
|---|---|---|---|---|---|
| 9 | low | `packages/domain/src/sync/collections.ts` (`siteMerge.dated`), `packages/domain/src/commands/crm/customer.ts` (`edited`), `apps/field/src/sync/engine.ts` (`NewCommand.edited` optional) | A pushed site edit that names no field is answered `applied` and changes nothing. `dated()` turns a missing `editedAt` into `{}`, and the command then keeps every field as the row holds it. The phone removes the command from its outbox, so the person's edit is gone without anyone seeing it. Reproduced on 54332 with `syncPush`: an edit of `district` with no `editedAt` answered `applied`, and the row's district stayed null. No F2 screen makes a site edit yet, but a later screen that forgets `edited` would lose every edit this way. | Refuse a pushed change to an existing site (`siteId` set) that names no field (`validation_failed`, a new reason), or make `edited` required for a merge command in `NewCommand`. Add one test. | confirmed (reproduced), latent in the app |

**Checked for breakage:**
- **Hold, conflict and replay:** a command whose record conflicted still holds only that record's later commands. A replayed `field_newer_on_server` still answers with the same `fields`, from the stored output.
- **The `fields` key:** `fields` is strict (letters only, at most 50) and optional, so older answers still parse.
- **Clamping:** the clamp uses `ctx.now`, the command's own time.
- **Who may resolve:** `resolve()` refuses another owner's row.
- **The phone's store:** the outbox gains `owner` and `kept` within schema version 1. That is safe only because no F2 build has reached a phone, so a later change needs a WatermelonDB migration.

**Run on a fresh 54332, through the lock:**
- `pnpm db:migrate` and `pnpm db:seed`.
- Web `tests/sync.test.ts`: 13 passed.
- Domain unit `src/sync`: 26 passed.
- Domain security `customer-edits` and `agent-refusals`: 86 passed.
- Field jest, every suite: 51 passed.
- `pnpm typecheck`: 12 of 12.
- The scratch script `f2rc-repro` (in the scratchpad, not the repository), for findings 1 and 9.

**Not run:**
- The whole `pnpm test:security`, lint, build and `js-budget`, which the builder's fixes report lists.
- The Android build (CI's job).
- Journeys: the slice has no web screen.

**Placement:** the lead's triage sits under `## Integration`, not `## Review`, so this check sits beside it.

### 28-11-2026, cloud VM prep lane (worktree `f2-sync`, Postgres 54332, app 3032): Integration prep
**Main taken in:** `055332d8` (FN1 #309, after H2 #308), by the merge commit `d4556263`. HR1 had not merged when this entry was written (`origin/main` still `055332d8` at 19:31 UTC).

**The merge (runbook §5):**
- Conflicts:
  - `en.json`: resolved with `merge-json.py` ("conflicting values (main kept): []"). The helper writes ours' key order, which moved about 440 lines. I put the result back in `main`'s order, with F2's two keys after `app_update_required`, so the diff against `main` is those two lines. The flattened key sets were checked: nothing lost, and no value differs from `main`.
  - `docs/data/*`: regenerated by `pnpm db:docs`.
  - The journal and the `0260`/`0261` snapshots: restored by the renumbering.
- `pnpm install --offline --frozen-lockfile`: "Lockfile is up to date". No package was added and the lockfile is unchanged.
- `renumber-migrations.mjs origin/main 6080097a`: `0260_f2_site_field_stamps` became **0269**, and `0261_f2_sync` became **0270**. Their journal times (1795866212899 and 1795866226264) are F2's own, both after `main`'s last (0268, 1795821394220).
- `pnpm db:generate`: "No schema changes, nothing to migrate".
- `pnpm db:docs` was run after the last edit of `05-database.md`. Two numbers that DATABASE cites were corrected: `app.sync_project_sites` is now 0270, and the `field_changed_at` column is now 0269, 0270.

**Redefinitions checked (§10, "Merging with main"):**
- F2's migrations redefine nothing. 0269 adds one column. 0270 creates two new functions (`app.customer_sites_stamp_fields()`, `app.sync_project_sites(uuid[])`) and one new trigger (`customer_sites_stamp_fields`). None of the names exists on `main`.
- `main`'s 0260 to 0268 add no trigger, check, foreign key or policy on `customer_sites`. H2's 0261 and FN1's 0266 only read the table, in joins.
- No migration on `main` touches `app.project_is_mine()` or `app.has_perm()`, which `app.sync_project_sites` calls. The trigger order is unchanged: `customer_sites_pin_fill` < `customer_sites_refuse_anonymised` < `customer_sites_stamp_fields` < `set_updated_at`.
- `crm.site.upsert` and `packages/domain/src/commands/crm` are unchanged on `main` since the merge base (`eb0f3017`).
- Shared lists:
  - Each of `syncPageLimit`, `syncCursorDays` and `finishedProjectDays` appears once in `WORKSHOP_DEFAULTS`.
  - `app.sync_project_sites(uuid[])` appears once in `grants.test.ts`.
  - `cursor_expired` and `sync_command_unknown` appear once in `en.json`.
  - The `sync-records` export appears once in the contracts index, and the domain index's sync exports appear once.
- Typecheck right after the merge: 12 of 12.

**Changes besides the merge:**
- `6dbf3e32`, finding 9 (allowed by the lead, 17:50):
  - `crm.site.upsert` refuses an edit of an existing site whose `editedAt` names none of the fields it carries, with `validation_failed` and the new reason `site_edit_no_fields`. The check runs after the site's lock and existence check, so a removed site still answers `record_removed`.
  - The sentence is in `apps/field/messages/en.json` (`conflicts.refused.site_edit_no_fields`, mapped in `describe.ts`). The web catalogue's line is in `errors.site_edit_no_fields`, because the catalogue test requires every domain reason.
  - In the app, `NewCommand<N>` requires `edited` for a merge command (`crm.site.upsert`), and `enqueue` refuses one that names no field.
  - Tests: one web-suite case (`refuses an edit of a site that names no field it changed, and changes nothing`: both an unnamed field and a named field the edit does not carry, row and stamps unchanged) and one jest case (`refuses to keep a site edit that names no field the person changed`, with a `@ts-expect-error` proving the type).
  - API §3.2 and the design's Built record now say this. The design's web-suite count is now 14.
- `999343c9`: `STOCK_SHORT_REASONS` is checked against `main`'s names with `satisfies readonly (StockRefusal | ReservationRefusal)[]`. `main` exports no single constant for `reservation_stock_short`, only the `RESERVATION_REFUSALS` list and its type.

**`integrate.sh`, in four parts on a fresh 54340, each through the lock:**
- `install lint format copylint generated typecheck`: every step `rc=0` (`urls_not_on_54340=0`). Verdict: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. The lint step is the whole-repository `pnpm lint`.
- `unit`: `rc=0`, `=== INTEGRATION PARTIAL (unit)`. Counts:

  | Package | Tests |
  |---|---|
  | domain | 3000 |
  | web | 1293, 1 skipped |
  | contracts | 347 |
  | db | 166 |
  | tokens | 146 |
  | ui | 107 |
  | tally-connector | 68, 1 skipped |
  | field (jest) | 52, in 13 suites |
  | voice | 49 |
  | voice-agent | 23 |
  | copy-lint | 17 |

  No cache replay.
- `security dbverify`: both `rc=0`, `=== INTEGRATION PARTIAL (security dbverify)`. Counts: db 2073 (70 files), domain 1661 (120 files), web 520 (44 files). The web count includes `tests/sync.test.ts` with 14 cases.
- `audit build jsbudget gitleaks`: every step `rc=0`, `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
  - Audit: 3 moderate findings, already reviewed.
  - Build: from source, with `.env` aside.
  - `js-budget`: "Every page is within its budget (70 pages)".
  - gitleaks: 21 commits, "no leaks found".
- The e2e step was not run, as told.

**Journeys and Linux baselines** (the whole set, one project at a time). Before every run: `fresh-db.sh shakti-pg-f2-sync 54332`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<p>`.

| Project | `--update-snapshots=changed` | verify (fresh database, no update) |
|---|---|---|
| desktop-light | 251 passed, no picture changed | 251 passed |
| desktop-dark | 237 passed, 14 skipped, no picture changed | 237 passed, 14 skipped |
| phone | 237 passed, 14 skipped, 2 pictures changed | 237 passed, 14 skipped, nothing changed |

- The slice has no web screen, no menu entry and no seed rows. As expected, no picture changed for its own sake.
- The two phone pictures (`catalogue.spec.ts/catalogue-items.png`, `catalogue-read-only.png`) changed only in each item card's "Last changed" date, from 28-11-2026 to 29-11-2026. The runs crossed midnight in India. The journey seed writes the items at the run's time, so the date is today's. I opened both pictures and compared them with the old ones: 968 pixels differ, all in the 11 date values at x 182 to 191, and nothing else changed. They were committed in `9c413dc2`.
- **For the lead:** this is a defect on `main`, not something the merge caused. The phone's catalogue cards show `formatDate(r.updatedAt)` as plain text (`items-screen.tsx:183`, `kits-screen.tsx:167`), not as a `<time>` element, so `snap()` does not mask it. Each card's date is above the 300-pixel allowance on phone. On desktop the same dates stay under it. Every phone CI run on a day after its baseline's date fails these two pictures. The committed pictures pass on CI only while the date in India is 29-11-2026, until 18:30 UTC on 29-11. The lasting fix is to render the date as a `<time>` element (or mark it `data-dynamic`), as FN1 did for the payment's due date. That is a catalogue change, outside this slice.

**The lead, 28-11-2026 19:55 UTC:** the prep's report commit carried extra words in its subject, so the seat's lane (136) would not have counted it; this note closes the lane with the exact subject.

### 29-11-2026, cloud VM prep lane (worktree `f2-sync`, Postgres 54336, app 3036): Integration prep after U2
**Main taken in:** `ea57a87f` (U2 #311, after HR1 #310), by the merge commit `1b7cbdf4`. The branch was at `ef6b7adf` before the merge, and the merge base was `055332d8`.

**The merge (runbook §5):**
- Conflicts:
  - The two phone pictures `catalogue.spec.ts/catalogue-items.png` and `catalogue-read-only.png`: `main`'s taken. F2's 29-11 copies are gone, since HR1 masked the date on `main`. The branch's `apps/web/e2e` is now the same as `main`'s.
  - `docs/data/*`: regenerated by `pnpm db:docs`.
  - The journal and the `0269`/`0270` snapshots (add/add with HR1's): restored by the renumbering.
- Auto-merged files, each hunk read: `en.json`, `workshop-defaults.ts` and its test, the contracts and domain indexes, `grants.test.ts`, `05-database.md`, `06-api.md`, `07-security.md` and the state-machines readme. No conflict marker is left, no closing brace is lost and no line is doubled. Against `main`, each file differs only by F2's own lines.
- `pnpm install --offline --frozen-lockfile`: "Lockfile is up to date". The lockfile is unchanged.
- `renumber-migrations.mjs origin/main ef6b7adf`: `0269_f2_site_field_stamps` became **0281**, and `0270_f2_sync` became **0282**. The SQL is byte for byte F2's. The journal times (1795866212899 and 1795866226264) are F2's own, both after `main`'s last (0280, 1795830866500).
- `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` was run after the last edit of `05-database.md`, and then `machines:docs` (no change).
- DATABASE's two F2 citations were corrected: `app.sync_project_sites` is now 0282, and the `field_changed_at` column is now 0281, 0282.

**Redefinitions checked (§10, "Merging with main"):**
- F2 still redefines nothing. 0281 adds one column. 0282 creates `app.customer_sites_stamp_fields()`, `app.sync_project_sites(uuid[])` and the trigger `customer_sites_stamp_fields`. None of these names appears in any other migration.
- `main`'s 0269 to 0280 (HR1, U2) touch no part of `customer_sites`: no column, trigger, check, foreign key or policy. They define neither `app.project_is_mine()` nor `app.has_perm()`. HR1's 0270 and U2's 0273 and 0278 only call `app.has_perm()`.
- Since `055332d8`, `main` changed none of the files F2 builds on: the crm commands and contracts, `accounts.ts`, the sync contracts and endpoints, `mobile-routes.ts`, `apps/field`, `packages/domain/src/sync` and `apps/web/src/sync`.
- Matrix fixture: F2 adds no rows. `packages/db/src/testing` is the same as `main`'s, so HR1's offsets (0xb0 to 0xbb, `id(0x0701)`) and U2's (0x90 to 0x94, 0xa0) stand as they are on `main`.
- Shared lists:
  - `syncPageLimit`, `syncCursorDays` and `finishedProjectDays` each appear once in the interface and once in `WORKSHOP_DEFAULTS`.
  - `app.sync_project_sites(uuid[])` appears once in `grants.test.ts`.
  - `cursor_expired`, `sync_command_unknown` and `site_edit_no_fields` each appear once in the web `en.json`.
  - Neither catalogue (web or field) has a duplicate key.
  - The `sync-records` export appears once in the contracts index, and the three sync exports appear once each in the domain index.
- Typecheck right after the merge, through the lock: 12 of 12.

**`integrate.sh`, in four parts on a fresh 54340, each through the lock:**
- `install lint format copylint generated typecheck`: every step `rc=0` (`urls_not_on_54340=0`). Verdict: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. The lint step is the whole-repository `pnpm lint`. No Prettier finding.
- `unit`: `rc=0`, `=== INTEGRATION PARTIAL (unit)`. Counts:

  | Package | Tests |
  |---|---|
  | domain | 3155, in 125 files |
  | web | 1312, 1 skipped, in 175 files |
  | contracts | 347 |
  | db | 170 |
  | tokens | 146 |
  | ui | 107 |
  | tally-connector | 68, 1 skipped |
  | field (jest) | 52, in 13 suites |
  | voice | 49 |
  | voice-agent | 23 |
  | copy-lint | 17 |

- `security dbverify`: both `rc=0`, `=== INTEGRATION PARTIAL (security dbverify)`. Counts: db 2149 (72 files), domain 1734 (123 files), web 529 (45 files). The web count includes `tests/sync.test.ts` with 14 cases.
- `audit build jsbudget gitleaks`: every step `rc=0`, `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
  - Audit: 3 moderate findings, already reviewed.
  - Build: with `.env` aside.
  - `js-budget`: "Every page is within its budget (82 pages)". No budget was changed.
  - gitleaks: 24 commits, "no leaks found".
- The e2e step was not run, as told.

**Journeys** (the whole set, one project at a time, with no update). Before each run: `fresh-db.sh shakti-pg-f2-sync 54336`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<p>`.

| Project | Result |
|---|---|
| desktop-light | 261 passed |
| desktop-dark | 247 passed, 14 skipped |
| phone | 247 passed, 14 skipped |

- Every picture passed as `main` has it, and none was written.
- No journey was flaky, and none needed a retry.
- No baseline was remade, so there is no `test(e2e)` commit.
- Nothing besides the merge was changed: no Prettier commit and no fix.
