# G4 Phase 4 exit pack (Phase 4, wave 4)

| | |
|---|---|
| Branch | `feat/g4-phase4-exit` on GitHub, from `main` `31e56c06` (the brief only); the build lane first takes `main` in by a merge commit once every Phase 4 slice has merged (below) |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the isolation sweep over row security, sensitive documents, cost lines and agent principals; a definer for the workers principal; identity digits |
| Usage | brief drafted 01-12-2026 by a brief lane in the lead's cloud VM (worktree `g4-phase4-exit`, Postgres 54334), Opus 5.5 at high; build lane from 04-12-2026 on seat 1 (worktree `g4-phase4-exit`, Postgres 54331, app 3031), Opus 5.5 at high; done lane 05-12-2026 in the same worktree, taken over from seat 4, Opus 5.5 at high to the end |
| State | briefed (the lead read it 01-12-2026: every point marked lead to confirm is confirmed) |
| Next step | the build lane opens once every Phase 4 slice has merged |

## Brief
Build [phase4 §9.3](../../03-roadmap-appendix/phase4.md#93-g4-phase-4-exit-pack): the engineering items of ROADMAP §6's exit gate ("pilot with 2–3 engineers on live jobs for two weeks; sync conflict cases exercised; staged rollout via EAS"). The pilot and the EAS rollout need the client's people and live accounts, so they are the final phase's (the owner's rule of 13-11-2026; design §11). This slice proves the rest on seeded data and writes down the live steps. Read design §1, §4, §5, §11, §13 and §14; BLUEPRINT §8.7, §12 and §16; PRD FLD-01 to FLD-03; ADR 0012; SECURITY §2, §3.2, §3.3, §5 and §11; TESTING §3; DEPLOY §1 step 8; INCIDENTS (its style and §11); [exit-gate-actions](../../13-client-packs/exit-gate-actions.md) §6 and §7 (the Phase 2 pattern); and the Phase 2 exit pack's four run files (`docs/runs/phase2/g2-*.md`), whose alerts, measures and runbooks this slice follows. Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands) for the one migration and definer it adds.

**What this slice needs before it starts.** G4 is built last: the design lists "all". The build lane waits for every Phase 4 slice to merge, so the sweep covers what the phase actually built:
- **Merged:** J1 (#307), J2 (#300), J3 (#329), J5 (#315), F1 (#306), F2 (#312).
- **In the merge queue (STATUS):** F4, J6, J9, J4, J7, and D2 (Phase 3), which J8, F3 and J11 need.
- **Briefed, not yet built:** J8 (D2, J4), J10 (D2, J4), J11 (J1, J4, D2), F3 (F4, J6, D2), F5 (F3, J9).
- **For point 2's short stock movement:** a stock command the phone can push. On the briefs as they stand, none exists after F3: F3's point 10 leaves leftovers to a small follow-on slice after R2 (`feat/r2-returns-surplus`, briefed) and F3, with `stock_short` as its conflict. That follow-on has no slug or run file yet (lead to confirm whether it is queued in this push; point 2 says what G4 does either way).
- **G3** (Phase 3's exit pack, not yet briefed) is not a hard need, but three things meet there: the sweep's shared helpers (point 1), the numbering of INCIDENTS and exit-gate-actions sections (points 5 and 7), and `currentPhase` (point 8). If G3 merges first, G4 builds on its helpers and numbers after it; if not, G4 writes the helpers in a shape G3 and G5 reuse (lead to confirm the order).

Points the design leaves open, settled here:

1. **The isolation sweep** (design §9.3's first bullet; SECURITY §11 items 1 to 3, 7 and 8). Every Phase 4 table, view, definer, route and sync collection, read as every role key in `ROLE_SEED`, every agent principal in `AGENT_MATRIX`, `system:workers` and a voice principal, on both pools (`app_user` and `app_reader`).
   - **Where (lead to confirm):** three files, one per suite, each a table-driven sweep:
     - `packages/db/tests/security/phase4-sweep.test.ts`: tables, views and definers under row security;
     - `packages/domain/tests/security/phase4-sweep.test.ts`: queries, DTOs, events, audit values, notices and the agent refusal sweep over every Phase 4 command;
     - `apps/web/tests/phase4-sweep.test.ts`: the routes and the sync collections through the real routes.

     Shared helpers (principals per role and agent, both pools, the forbidden-field check) go in `packages/db/src/testing` and `apps/web/tests/support`, in a shape G3's and G5's sweeps reuse. Reuse what the role × company matrix, `agent-refusals.test.ts` and `customer-documents.test.ts` already hold; never copy them.
   - **What each case proves:**
     - **`documents.sensitive.read`:** a sensitive document, its file and an identity document's last four digits are read only with that grant, on every table, definer, DTO, route and sync record, and by no agent.
     - **`finance.cost.read`:** `project_cost_lines` (J6) and every cost value Phase 4 touches (material issued to a project's dispatch, F3's `material_issues`, J10's packs, J11's handover kit) are read only with that grant: on rows, columns, DTOs, events, audit values, notices, exports and sync records. No agent and no Field Engineer holds it.
     - **A Field Engineer's `own` scope:** an engineer on project A of company 1 reads nothing of project B in the same company, nor of any other company, on every table, definer, route and collection. That covers the project, its steps, site, visits, survey, checklist answers, documents, dispatches and signatures, through `app.project_is_mine()` and each slice's own predicate.
     - **Agent principals:** each reads only what its declared grants give. The Concierge books only through J9's tool and reads no Phase 4 table directly. No agent reads a sensitive document, a cost line or an identity digit, and `system:workers` reads only through its narrow definers (ADR 0020).
     - **Fail closed:** with no settings, every Phase 4 table and view answers no rows and every definer refuses.
   - **Completeness guards (lead to confirm):** the sweep fails when something new escapes it.
     - Every table declared in a Phase 4 schema module (`projects.ts`, `schedule.ts`, `documents.ts`, `loans.ts`, `mobile-devices.ts`, `feature-flags.ts`, and those F4, J4, J6, J7, J9, J10, J11 and F3 add) is in the sweep's table list, read through the module's exports.
     - Every security-definer function whose body names a Phase 4 table (`pg_proc.prosrc` matched against the table list) is in the sweep's definer list, or holds no execute grant for any request role, which the guard checks.
     - Every view in `public` is in the sweep (none exists on `main` today).
     - Every entry of `SYNC_REGISTRY` is in the collections list.
     - Every route file under `auth/mobile`, `me`, `sync`, `attendance`, `expenses`, `workers/projects` and the bearer paths of `files` is in the route list.
   - **Routes and pages:** each Phase 4 route answers a missing bearer, another person's bearer, a signed-out phone, an app below the minimum version and (for worker routes) a call without QStash's signature, with no record in the answer. Pages are covered through their queries and server actions (every Phase 4 action as a role without the grant, and as an engineer on another project). The menu's `screenAccess()` check stays `nav.test.ts`'s.
   - **Identity digits nowhere (SECURITY §11 item 8, extended to the whole phase):** a generated photo and an image-only PDF, each carrying a valid twelve-digit Aadhaar number (`packages/contracts/src/masking/verhoeff.ts`), go through every Phase 4 path that takes a customer document:
     - J3's upload and filing on the web;
     - J7's WhatsApp collection, with the classifier's stand-in recording its input;
     - a project's documents in J10's pack and J11's handover kit;
     - the project's sync pull.

     Afterwards a scan as the migrator finds neither the number nor its first eight digits anywhere:
     - every text, character and JSON column of every table in `public` and `messaging_partitions`;
     - the outbox and the audit rows;
     - the captured log lines and Sentry events;
     - the key-value store and the file store's keys;
     - the stand-in model's inputs;
     - the kept copy read back by OCR.

     Only the last four digits are kept. The scan reuses `customer-documents.test.ts`'s helper, moved to `apps/web/tests/support` if it is not already shared. It runs where the OCR model is set, as CI's security job does.
   - **A leak the sweep finds (lead to confirm):** G4 fixes it in its own migration, rebuilt from `main`'s latest definition of the policy, grant or definer and changing only the leak. Each one is named in the report as a finding with its severity, so the reviewer reads it. A fix that needs an owner's decision, or a change to a command's behaviour, stops the lane with `report: g4-phase4-exit blocked`.

2. **The scripted sync test** (design §9.3's second bullet; FLD-02; ROADMAP §6's "sync conflict cases exercised"):
   - **Where (lead to confirm):** `apps/web/tests/sync-exit.test.ts`, through the real routes on Postgres. Two phones are played by a small scripted client in `apps/web/tests/support/field-phone.ts`, which speaks `@shakti/contracts` `sync.ts` exactly as the app does: an outbox, client UUIDv7 ids, one idempotency key per command, a cursor, batches of 100, photos through presign and complete. It does not import `apps/field`: the import fences keep apps apart, and WatermelonDB does not belong in the web suite. F2's and F3's jest suites keep proving the app's own engine against `fake-office.ts`.
   - **The script, one test:**
     1. A Project Manager, two Field Engineers on one project (E1 and E2, each with their own phone), a confirmed visit each, an open survey, a delivery in transit to the project, and the stock point 2's stock command needs. Both phones sign in and pull.
     2. Both phones work offline for 5 days (`WORKSHOP_DEFAULTS.field.offlineDays`). Each command's `clientTime` is spread over the days, and the cursor is the one the first pull answered. The stock command's 5 days are reached the way F2's 500-command test does.
        - E1 records 500 commands across every pushable collection on `main`: steps, site and survey edits, the QC submit, the arrival with its photo, check-ins and expense lines with their photos, the visit done, and the stock command.
        - E2 edits some of the same survey fields and some others, and completes a step E1 also completes.
     3. Meanwhile the office:
        - edits one survey field after E1's edit;
        - puts the project on hold on day 3, so E1's later step is a refused transition;
        - takes E2 off one visit's project;
        - uses the stock, so E1's stock movement is short.
     4. E1 reconnects and pushes in order. The answer to the third batch is lost and the batch is sent again. Then E2 pushes.
     5. Each command is answered once:
        - `applied`, or `replayed` for the re-sent batch;
        - `conflict` `state_changed` with the server's record, and `held` for that project's later commands;
        - `field_newer_on_server` for the office's later field only;
        - `record_removed` for E2's commands on the project they left;
        - `stock_short` for the stock command.
     6. The ledger has exactly one movement per applied stock command, and the outbox one event per applied command. No check-in, expense line, step or arrival is doubled. The survey holds each field's newest edit, and the office's field is kept.
     7. The office resumes the project, E1 chooses Send mine again for the held step, and it applies once. Both phones then pull again and hold exactly the server's records.
   - **The short stock movement (lead to confirm):**
     - **If the leftovers follow-on (or any pushable stock command) has merged when the build lane opens,** step 3's case runs through it as written.
     - **If not,** the case is proven one level down: a real `stock_insufficient` from `app.stock_move()` answered through F2's `answerFailure()` with the `stock` rule, in the domain suite. The end-to-end case stays open as a row in exit-gate-actions, named for the slice that adds the first pushable stock command. G4 adds no test-only entry to `SYNC_REGISTRY`, which is frozen so that a phone reaches only what the app uses.

3. **The Phase 4 alerts in Sentry** (design §9.3's fourth bullet), built as G2's are (`apps/web/src/workers/phase2-alerts.ts`): names in `ALERT_NAMES`, thresholds in one place (`PHASE4_ALERT_THRESHOLDS` in `apps/web/src/workers/phase4-alerts.ts`, each a technical default for the owner to confirm), checks as pure functions over counts, run by the hourly `jobs-check` after the Phase 2 and Tally alerts under a time limit of their own, each raised at most once a day per subject, carrying counts, ids and company codes only (never a name, phone number, place or file name; a test holds every alert to its field list, as `ALERT_FIELD_KEYS` does).
   - **`field.sync_failing`, per phone:**
     - **What counts (lead to confirm):** a sync call (pull or push) that answered a server failure (5xx), or a push whose first command was refused for now (`internal`, `integration_unavailable`, `concurrent_change`, `rate_limited`). A refusal for good (`rejected`) or a conflict is the person's to resolve in Changes to check, and is not counted. A phone with no network calls nothing, so it is never counted.
     - **Where it is kept (lead to confirm):** `mobile_devices` gains `last_synced_at` (the last sync call that answered 200), `sync_failures` (failed calls since then) and `sync_failing_since`. The auth module writes them through `auth_service`, as it writes `last_seen_at`, from the mobile routes' front after each sync answer, at most once a minute for a success. `app_user` and `app_reader` read them as they read the other columns without a secret.
     - **The threshold:** at least 5 failed calls in a row over at least 30 minutes. The subject is the phone's row id, and the alert carries `failures` and `minutes`.
   - **`field.uploads_pending`:**
     - **Per company, from the server:** field photo files (`survey_photo`, `qc_photo`, `arrival_photo`, `signature`, `attendance_selfie`, `expense_receipt`) begun more than 24 hours ago that are neither ready nor refused (stuck in the checks), plus those the files sweep refused as abandoned in the last 24 hours (begun, never completed). Carries `company`, `waiting` and `oldestHours`.
     - **Per phone, from the phone (lead to confirm):** an upload the phone has not even started is invisible to the server. The app sends its own count with every pull as a header defined in `@shakti/contracts` (`x-field-status`: photos waiting, the oldest one's age, commands waiting). The mobile front records it beside the sync columns. A phone that synced in the last hour while holding a photo older than 24 hours is counted. This is one line in F2's engine and a read of F5's uploader queue.
     - **The alternative:** the server's signal only. It misses an upload that fails before its presign.
   - **The reminders job failing:**
     - J9's daily run (`project-reminders` in `JOB_SCHEDULES`, `/api/v1/workers/projects/reminders`, with J11's CMC reminders in it) already raises `job.failing` on its third failed call in a row through `recordJobOutcome()`. G4 checks that on `main` and adds it if it is missing.
     - **New (lead to confirm):** `projects.reminders_failing`, when a run finished but left due reminders unsent for any reason other than a held template or an opt-out (WA-01's hold is not a failure). It carries `company`, `visits` and `cmc` counts, once a day.
     - **New (lead to confirm):** a missed run. The run keeps the time of its last finished run in the key-value store. The hourly check raises `job.problem` with state `late` for `project-reminders` when that time is older than 26 hours. A run that never happened is not late, since the schedule may not exist yet in that environment (as TC2's connector that never checked in is not silent). This covers a deleted schedule without a second Sentry cron monitor, which the free plan does not hold.
   - **Reading the counts:** one definer, `app.field_alert_counts()`, callable only by `system:workers` with `platform.jobs.check` (ADR 0020), answering ids and counts only. It has its security test: refused to every person, agent and other principal, and counts only, never a row.
   - **What G4 does not do:** create the Sentry rule. That is the owner's (point 9). G4 writes it into DEPLOY §1 step 8 as a fourth rule, field by field as the Phase 2 rule is written, and each alert into INCIDENTS (point 5).

4. **Where a phone's sync shows on the web (lead to confirm):** Admin › Team members › a person's Phones (F1's `phones-sheet.tsx`) gains two lines per phone, "Last synced" and "Waiting on the phone: N changes, N photos (oldest …)", read from point 3's columns. The runbook for a stuck phone (point 5) starts there. No new page and no new menu entry. `js-budget.json` changes only as measured, a checks change that needs the owner's `checks-ok`.

5. **Runbooks** (design §9.3's third bullet; BLUEPRINT §12): five INCIDENTS sections, numbered after the last one on `main` when the build lane opens (18 today; G3 may add its own first):
   - a lost or stolen phone: sign it out from Phones; what the thief can and cannot reach (the PIN or fingerprint, tokens only in the Keystore, the refresh family ended); unsent work on the phone is lost, and the engineer records it again;
   - sync stuck on a device: the Phones lines, the `field.sync_failing` and `field.uploads_pending` alerts, Settings' Send now on the phone, sign out and in again, the update gate;
   - a gate rejected by the DISCOM: J4's reject with the reason, what the customer is told, and the resubmission;
   - a misfiled customer document: J3's Unfile with a reason, J7's classifier queue, what the audit keeps, and telling the customer when a paper was filed against the wrong person;
   - a visit missed: J5's move or cancel, J9's message to the customer again, the reminder, and the engineer's record on the phone.

   Each section says how the problem shows (the alert, the screen's sentence), who acts, the steps, what staff and customers see meanwhile, and how to check it recovered. Every step names a screen, command or setting that exists on `main`. Where a promised fallback does not exist, say what staff do instead and list it in the report as a gap. INCIDENTS' contents line lists the new sections, and `python3 tools/integration/check-doc-links.py` passes.

6. **Measures** in a new record `field.md` in `docs/04-architecture-appendix/`, with its row in that folder's `readme.md`. One measuring command per measure in `apps/web/tests/measures/g4.ts`, run as `pnpm --filter web exec tsx tests/measures/g4.ts <measure|all>`. There is no new `package.json` script, since that is a checks change. Each runs against this machine's production build (`next start`, as `g2.ts` does), on seeded data that the command makes and removes, local database only. A base address other than this machine's is refused without the hosted-run flag `g2.ts` uses.
   - **`pull`:** a realistic working set, as the full pull and an hour's incremental pull. The set (lead to confirm): an engineer on 12 live projects and 3 finished within `finishedProjectDays`, 14 days of visits, each project's steps, survey, checklists, inspections, dispatches and signatures, F4's sites and claims, and the reference data, in a company of 20,000 projects (F2's `sync-explain.ts` volumes). Reports pages, bytes raw and gzip, and server time p50 and p95 over 20 rounds.
   - **`push`:** 500 commands in batches of 100 (FLD-02's case), time per batch p50 and p95, and the whole push.
   - **`board`:** `/projects/schedule`'s week at 30 engineers × 7 days × 6 visits (J5's volumes): time to first byte, the board visible in Playwright's browser, and the page's JavaScript from `js-budget`.
   - **`document`:** a customer document's masking (a photo and a three-page PDF, through the real OCR step, timed per page) and its classification on J7's path. The classifier's own time needs the AI key, which only dev and staging hold. Locally it runs on the stand-in and is marked as waiting for a hosted run with the owner's go-ahead (lead to confirm).

   Each result is recorded under "Measured (G4)": the date, the machine (processors and memory), the commit, the figures and the target, met or missed. Name what waits for a hosted run and what each waits on.

7. **exit-gate-actions** (design §9.3's last bullet): two sections numbered after the last one, as §6 and §7 are for Phase 2:
   - **The Phase 4 exit gate,** item by item from ROADMAP §6, in two parts:
     - the engineering items (the isolation sweep, the scripted sync cases, the alerts, the runbooks, the measures), each with its state and its evidence: the test files and their counts, or what it waits on;
     - the final-phase items: the pilot, the EAS builds and the staged rollout.
   - **The Phase 4 final-phase checklist:** design §11's six rows, one per slice or group, each with its live step, what it needs, who acts and where the result is recorded.
     - **The pilot's row (lead to confirm):** 2–3 engineers and their Project Manager on live jobs for two weeks. Each day, record from screens and alerts that exist (no new screen):
       - phones signed in and last synced (Phones);
       - `field.sync_failing` and `field.uploads_pending` raised;
       - commands in Changes to check, by reason, read from the phones;
       - the longest time a phone worked offline;
       - photos that arrived without their place.

       The exit gate is met when every conflict was shown to its engineer and resolved with nothing lost. Recorded in `field.md` §"Pilot".
   - **Owner rows** in exit-gate-actions §2 for point 9's steps, each with its state.

8. **`currentPhase`:** G4 does not edit `.claude/tooling.json`. The owner closes Phase 4 (as on 20-11-2026 for Phase 2). Then the lead moves `currentPhase` (G3 moves it from 3 to 4 first) and lists Phase 5's tools before it, as CLAUDE.md's tooling rules say (lead to confirm).

9. **What goes to the owner, as numbered steps.** G4 writes each into exit-gate-actions §2 (and step 1 into DEPLOY §1 step 8). The lead adds them to STATUS's Waiting on the owner. None is a gate for G4's merge.
   1. **Sentry, the Phase 4 alerts:** in Sentry › Alerts › Create Alert, one issue alert rule per environment, named `Phase 4 alerts (production)`, `(staging)` and `(dev)`. It is built like the Phase 2 rule: When a new issue, or an issue unresolved again; If the event's message equals `field.sync_failing`, `field.uploads_pending` or `projects.reminders_failing`; Then notify the owner, action interval 5 minutes. Then confirm or change the thresholds in `PHASE4_ALERT_THRESHOLDS`. The reminders job's `job.failing` and `job.problem` already reach the owner through the second rule.
   2. **QStash, the reminders schedule** (J9's): `project-reminders-<env>` on dev and staging (`/api/v1/workers/projects/reminders`, `30 12 * * *`, retries 3), and production's at the release that carries J9. Skip this step if J9's merge already put it on the owner's list.
   3. **Expo:** an Expo organisation in the group's name on expo.dev, with the developer invited. Then the EAS project for the app's slug `shakti-field`; its project id goes into `app.json` in the final phase's slice.
   4. **Google Play:** a Google Play developer account in the group's name, as an organisation (a D-U-N-S number and the identity checks take days, so start early; STATUS already lists it). Then the app "Shakti Field" with the package `com.shaktiprime.field`, which can never change once published. Play App Signing on, the upload key made by EAS's credentials, and an internal testing track with the pilot engineers' Google accounts.
   5. **Play Console API access for EAS Submit:** a Google Cloud service account with release rights on the app. Its key is kept in EAS's secrets, never in the repository or a chat.
   6. **Firebase for push** (F5's adapter, off until then): a Firebase project in the group's name with the Android app `com.shaktiprime.field`; its `google-services.json` given to the final phase's slice; a service account for FCM's HTTP v1, set as `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` and `FCM_PRIVATE_KEY` in each Vercel project, marked Sensitive.
   7. **The field app's key pair on production** (F5's point 10): `MOBILE_JWT_PRIVATE_KEY` and `MOBILE_JWT_PUBLIC_KEY` in production's Vercel project before the release that carries F5.
   8. **The staged rollout (lead to confirm):** an EAS production build (an Android App Bundle) to Play's internal track for the pilot, then Play's own staged rollout (10 %, 50 %, 100 %) on the production track once the pilot is met.
      - **EAS Update** (over-the-air updates, which ADR 0012 names) needs `expo-updates`, which is not on question 12's approved list. The owner either approves it, or rollouts stay as Play releases only, with `FIELD_MIN_APP_VERSION` raised to retire an old build.
      - **`@sentry/react-native`** is still waiting for the owner's yes (STATUS). Until then the phone sends no errors, and point 3's alerts are the server's.
   9. **The production map tiles account** (J5, question 6): the vendor chosen, its key set as `SCHEDULE_MAP_TILE_URL` on production, and `schedule_map` switched on there.
   10. **The pilot:** name the 2–3 engineers, their Project Manager and the live jobs; set the two weeks' dates; on the last day, read point 7's record with the developer and decide whether the gate is met (a DECISIONS row).

10. **EAS build profiles (lead to confirm):** `apps/field/eas.json` holds only F1's `development` profile. G4 adds `preview` (an internal APK against staging) and `production` (an Android App Bundle against `https://shaktiprime.com/api/v1`, the version code raised by EAS), plus a `submit.production` block for the internal track. It adds no project id and no credentials. Nothing runs EAS in this slice: an EAS build needs the Expo account of step 3, and a seat runs no `npx` or new package. CI's Field app native build is unchanged.

11. **Documents:**
    - design §9.3's "Built (G4)" lines;
    - SECURITY §11: items 1 to 3, 7 and 8 name the sweep's files, and item 3's sensitive-document line becomes true;
    - TESTING §3: the sweep and the scripted sync test;
    - DEPLOY §1 step 8: the fourth rule and the Phase 4 alerts with their thresholds;
    - DATABASE: `mobile_devices`' new columns and `app.field_alert_counts()`;
    - `pnpm db:docs`.

    The approved documents are edited by hand, in targeted lines, with no change-log wording.

**Early check (Tier A):** once the sweep (all three suites, with their completeness guards), the scripted sync test, the migration (`mobile_devices`' columns, `app.field_alert_counts()` and any leak's fix), the alert checks and their tests are committed, write a short report and push `report: g4-phase4-exit early check`, then stop. The tests to commit first:
- **The sweep:** every Phase 4 table, view and definer as every role, agent principal and `system:workers` on both pools: sensitive documents, cost lines, `own` scope, and fail closed. Every route and sync collection, with the missing, foreign and signed-out bearer and the old app. The completeness guards fail on a table, definer, view, collection or route left out (prove each with a temporary entry in the test, then remove it).
- **Identity digits nowhere** over every Phase 4 path (point 1).
- **The scripted sync test** (point 2), with the short stock movement as point 2 settles.
- **The alerts:** each check fires at its threshold, stays silent below it, and fires at most once a day per subject. No alert carries a field outside its list. `app.field_alert_counts()` refuses every principal but `system:workers` and answers counts only. The sync columns are written only by `auth_service`, and `app_user` reads them and no secret.
- **The leak list:** each leak found, with its fix and its test, or none found.

Files owned:
- `packages/db/tests/security/phase4-sweep*.ts`, `packages/domain/tests/security/phase4-sweep*.ts`, `apps/web/tests/phase4-sweep*.ts` and their shared helpers in `packages/db/src/testing` and `apps/web/tests/support`;
- `apps/web/tests/sync-exit.test.ts` and `apps/web/tests/support/field-phone.ts`;
- `apps/web/src/workers/phase4-alerts.ts` and its tests, the Phase 4 lines of `ALERT_NAMES`, and one call block in `jobs-check.ts`;
- `mobile_devices`' sync columns, `app.field_alert_counts()` and the migration holding them (with any leak's fix), and the recorder in the mobile routes' front (`apps/web/src/auth/`);
- the `x-field-status` header's contract, its line in F2's engine and its read of F5's queue (point 3);
- the two lines in `phones-sheet.tsx` (point 4);
- `apps/web/tests/measures/g4.ts` and its helpers;
- `apps/field/eas.json` (point 10);
- the new record `field.md` in `docs/04-architecture-appendix/` and its readme row; the five INCIDENTS sections; the Phase 4 sections and owner rows of exit-gate-actions; the document lines of point 11.

Do not touch:
- any Phase 4 slice's commands, screens or state machines; a leak is fixed in G4's own migration only (point 1);
- `SYNC_REGISTRY`'s entries and F2's conflict rules;
- F5's uploader, beyond reading its queue's count;
- the Phase 2 alerts, TC2's Tally alerts and their thresholds;
- G3's sweep, alerts and sections, if G3 is built beside G4;
- `.claude/tooling.json` (point 8);
- `.github/workflows`, `package.json` scripts, the lockfile, and every checks file except `js-budget.json` as measured.

Review checklist:
- The sweep reads every Phase 4 table, view, definer, route and collection as every role and agent principal on both pools. The completeness guards fail on anything new that it leaves out.
- Sensitive documents, identity digits and cost lines reach nobody without their grant, on any path: rows, columns, DTOs, events, audit values, notices, exports, sync records, logs or Sentry.
- A Field Engineer reads only their own projects' records, everywhere.
- The scripted test covers 5 days offline, two phones, a refused transition, a field merge, a removed record and a short stock movement (or point 2's stated fallback). Every command is answered once, and nothing is doubled or lost.
- Each alert fires at its threshold, at most once a day per subject, with counts and ids only. Counts are read only by `system:workers`, and nothing is added to a hosted service.
- Each leak found is fixed from `main`'s latest definition and tested, or reported as blocked.
- Every runbook step names something on `main`. Every measure says where it ran and whether its target was met.
- The owner's steps are numbered, and none is presented as done.
- No new package and no `package.json` script.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 4 design](../../03-roadmap-appendix/phase4.md) (§1, §4, §5, §10, §13 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: g4-phase4-exit <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: g4-phase4-exit blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0304 on 01-12-2026; every Phase 4 slice's land before yours). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the merge queue of 01-12-2026, in order; STATUS):**
- `f4-attendance-expenses`: attendance and expenses, the phone's photo pipeline (`attendance_selfie`, `expense_receipt`). **G4 waits for its merge.**
- `j6-qc-costs`: checklists, QC inspections and `project_cost_lines` behind `finance.cost.read`. **G4 waits for its merge.**
- `tc3-reconciliation`: payment reconciliation (Phase 5).
- `d2-dispatch`: dispatch, challans and the e-way bill gate (Phase 3); J8, F3 and J11 need it. **G4 waits for its merge.**
- `tc4-connector-updates`: the Tally connector's updates (Phase 5).
- `j9-visit-booking`: visit booking, the customer's messages, the Concierge's `projects.visit.propose` and the daily reminders run (`project-reminders`). **G4 waits for its merge.**
- `hp1-help`: help and guides (Phase 7).
- `au1-autonomy`: agent autonomy (Phase 6), which changes the agent refusal sweep this slice extends.
- `dp1-privacy-rights`: privacy rights (Phase 7). If it has merged, the identity-digits scan (point 1) also runs after an erasure.
- `j4-subsidy`: PM Surya Ghar and subsidy gates. **G4 waits for its merge.**
- `j7-whatsapp-documents`: document collection on WhatsApp and the classifier. **G4 waits for its merge.**
- `sr1-hardening`: SR1 part two (Phase 7).
- `chore/chromium-158`: the print engine's update (#342, held for the owner); J10's packs and J11's kit print through it.

Not in the queue yet, and named above: **J8** (`feat/j8-dcr-loan-gates`), **J10** (`feat/j10-discom-packs`), **J11** (`feat/j11-handover-cmc`), **F3** (`feat/f3-field-jobs`) and **F5** (`feat/f5-uploads-push`), all briefed, **G4 waits for each one's merge**; **R2** (`feat/r2-returns-surplus`, briefed) and the leftovers follow-on F3's point 10 names (no branch yet), for point 2's short stock movement; **G3** (not briefed), for the shared sweep helpers and the section numbers; the menu budget slice (`fix/shell-menu-budget`), after which point 4's lines may need no budget raise.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `ALERT_NAMES`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, the testing lists, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 05-12-2026, seat 1: early check

Built on `feat/g4-phase4-exit` after `main` (`4628e32d7`) and `fix/glob-advisory` were merged in (the lead's merges; `pnpm-workspace.yaml`'s glob entry comes from `231ca4cb6`, not from G4). Skills loaded: `add-table` and `add-command` (read as checklists for the columns, the definer and their tests; G4 adds no table and no command). Every check ran on this worktree's Postgres (54331).

**What is committed**

- Migrations (numbered after `main`'s last as the lane notes say; the lead renumbers them):
  - `0392_g4_field_sync`: `mobile_devices`' sync columns (`last_synced_at`, `sync_failures`, `sync_failing_since`, `photos_waiting`, `oldest_photo_at`, `commands_waiting`, `status_reported_at`) with their two checks, and the partial indexes `files_field_checking_idx` and `files_field_refused_idx`.
  - `0393_g4_field_sync_rls`: `select` on the sync columns for `app_user` and `app_reader` (no update; `auth_service` writes them), and `app.field_alert_counts()`, callable only with `platform.jobs.check:all` (the workers principal), answering ids, codes, counts and ages only.
  - `0394_g4_sweep_fixes`: the three leaks below, each from `main`'s latest definition, changing only the leak.
- The recorder: `apps/web/src/auth/mobile-sync-record.ts` (`withSyncRecord`, `pushRefusedForNow`), `DeviceStore.recordSync` in `mobile-devices.ts`, and the two sync routes behind it (`apps/web/src/sync/routes.ts`); the header's contract `packages/contracts/src/api/field-status.ts` (`x-field-status`, `parseFieldStatus`, `formatFieldStatus`).
- The alerts: `apps/web/src/workers/phase4-alerts.ts` (`PHASE4_ALERT_THRESHOLDS`, `field.sync_failing`, `field.uploads_pending`, `projects.reminders_failing`, `job.problem` `late` for `project-reminders`), its block in `jobs-check.ts`, the last finished run kept by `project-reminders.ts`, the Phase 4 lines of `ALERT_NAMES`, and `readFieldAlertCounts` in `packages/domain/src/queries/platform/field-alert-counts.ts`. The reminders run's own `job.failing` on its third failed call was already on `main` (`nightlyWorkerRoute` with `job: 'project-reminders'`).
- The sweep helpers, in a shape G3 and G5 can reuse: `packages/db/src/testing/sweep.ts` (`sweepPrincipals`, `SWEEP_POOLS`, `asPrincipalOn`, `withoutContextOn`, `forbiddenFields`, `isPersonOwn`), `packages/domain/tests/security/command-inputs.ts` (the refusal inputs, moved out of `agent-refusals.test.ts` and shared with the domain sweep), `apps/web/tests/support/field-phone.ts` (the scripted phone), `field-fixture.ts` (a company's field records under one id prefix) and `identity-scan.ts` (the identity search, moved out of `customer-documents.test.ts`).

**Tests added** (counts are cases; every file passes on 54331)

| File | Cases | What it holds |
|---|---|---|
| `packages/db/tests/security/phase4-sweep.test.ts` | 67 run (15 written, two pools and each principal) | Every Phase 4 table as every seeded role, agent principal, the workers principal and voice sessions on both pools: fail closed, nothing of company 2, sensitive files and last four digits only with `documents.sensitive.read`, cost lines only with `finance.cost.read`, the Field Engineer on project A only; every definer naming a Phase 4 table refuses or answers nothing; the sync columns are read without any secret. Guards: tables, definers, views, and no agent holding either grant. |
| `packages/db/tests/security/field-alert-counts.test.ts` | 3 | `app.field_alert_counts()`: only the request roles hold it, every person, agent, voice session and context-less call is refused, and it counts phones, photos and unsent reminders as ids and counts only. |
| `packages/domain/tests/security/phase4-sweep.test.ts` | 34 run (12 written) | Every Phase 4 command (over 80) refused at the guard to each principal that does not hold it, each service command held only by its declared agents and the workers principal; a Field Engineer refused every command on project A's records (never at the input stage); 14 Phase 4 reads on both pools as every principal (no cost key, no last four, no sensitive id, nothing of company 2 without the grant) with positive controls; events, audit values and notices carry no cost, identity number or personal key; the stock fallback (below). |
| `apps/web/tests/phase4-sweep.test.ts` | 13 | The 12 route files under `auth/mobile`, `me`, `sync`, `attendance`, `expenses`, `workers/projects` and the bearer paths of `files`: missing, another person's, forged, signed-out bearer and the old app, and the reminders route without QStash's signature, each answered with an error alone; the token and refresh routes; an engineer's pull holds nothing of another project or company and no cost or last-four key. Guards: route files and collections. |
| `apps/web/tests/phase4-identity.test.ts` | 6 (1 needs OCR) | Identity digits nowhere (below). |
| `apps/web/tests/sync-exit.test.ts` | 1 (about 27 s) | The scripted sync test (below). |
| `apps/web/tests/mobile-sync-record.test.ts` | 6 | The recorder: the real pull's answer and the phone's report kept; failures counted from the first (5xx, a throw, a push refused for now) and not for 400, 403, 409 or 422; at most one success a minute, the first after a failure always; a signed-out phone left alone; a record that cannot be kept logged and the answer unchanged; `pushRefusedForNow`. |
| `packages/domain/tests/queries/reader-parity.test.ts` | +1 line | `readFieldAlertCounts` in the reader pool's parity list (its guard). |
| `apps/web/tests/jobs-check.test.ts` | +2 | A Phase 4 read that fails or hangs is told once a day as `phase4-alerts` `failed`, after the jobs' and Phase 2's alerts, and the check still answers. |
| `apps/web/src/workers/phase4-alerts.test.ts` | 12 | Each check fires at its threshold and is silent below it, once a day per subject; `late` past 26 hours and never for a run never seen; every alert in `ALERT_NAMES`, only its listed fields, each a count, id or code, unchanged by the Sentry scrubber. |
| `packages/contracts/src/api/field-status.test.ts` | 3 | The header's form, both ways, and what is ignored. |

`agent-refusals.test.ts` keeps its 76 cases on the moved inputs.

**Completeness guards, each proved with a temporary change, then restored** (`git checkout` after each run):
- db: dropping `lenders` from the table rules failed "has a rule for every table"; dropping `app.attach_discom_pack` from the definer rules failed the definer guard. (The view guard reads the live list: Phase 4 made no view, and the list must equal it.)
- domain: dropping `projects.visit.remind` from the service commands failed the command guard; declaring it held by nobody failed the holders guard.
- web: dropping the token route from the route map failed the route guard; dropping `material_issues` failed the collection guard.

**Identity digits nowhere** (`phase4-identity.test.ts`). A made-up Aadhaar number on a base of the suite's own (Verhoeff check digit), as a generated photo and an image-only PDF, goes through:
- J3: the Project Manager's upload (with the number in the file name), the file checks with the real masking step, and the filing as an identity paper (last four kept);
- J7: the customer's WhatsApp photo, delivered through `whatsappHandler` with the number typed in its caption too, its checks, and `takeInWhatsAppDocument` with a stand-in model that keeps every request;
- J10: the PM Surya Ghar pack of the customer whose identity paper is filed, printed through `renderPdfJob` with a stand-in Chromium that keeps the page;
- J11: a scan carrying the number uploaded as the commissioning report. The masking step finds the number, so filing it as a certificate is refused (`document_identity_kind`) and it is filed as an identity paper, which the kit never prints (the kit prints the certificate as not recorded);
- the engineer's sync pull of both projects.

Afterwards a search of every text, character and JSON column of every table in `public` and `messaging_partitions` (the partitions themselves; positive controls on `projects` and a chat partition prove it reads through row security), the outbox, the captured log lines, console output and Sentry calls, the key-value store's writes, the file store's keys, the printed pages, the pull and the model's requests finds neither the number, its spaced form nor its first eight digits; and OCR reads no eight of its digits off any kept copy, any picture the model was shown or any picture a page printed. Run with the OCR model (`@tesseract.js-data/eng` 1.0.0, the checksum CI pins, unpacked into the scratchpad as CI does): 6 passed. Without it the stand-in masker runs and the OCR case is skipped: 5 passed, 1 skipped.

**The scripted sync test** (`sync-exit.test.ts`): two phones (E1, E2) through the real routes, 5 days offline (`WORKSHOP_DEFAULTS.field.offlineDays`), E1 pushing 500 commands in batches of 100 with the third batch's answer lost and sent again. Answers: `applied`, or `replayed` for the re-sent batch; `state_changed` with the server's record for the project put on hold; `field_newer_on_server` for the office's later field; `record_removed` for E2's step on the project they left; `held` for the same record's later command. Counts: each applied command's rows and events once (events counted from the run's start), the survey holds each field's newest kept edit, and the left project's steps and slot as the office left them. Then the office resumes the project, the held commands are sent again and apply once, "Send mine again" re-dated applies, and each phone holds exactly what a fresh pull answers.

**The short stock movement** (lane answer 1): no pushable stock command exists, so the case is proved one level down in the domain sweep: an Inventory Manager's `adjust_loss` past on-hand meets the ledger's own `stock_insufficient`, `answerFailure(e, 'stock', true)` answers it `stock_short` (the `none` rule a rejection), and on-hand is unchanged. A guard asserts that no `SYNC_REGISTRY` command uses the stock rule yet, so the end-to-end case is written once one does. Nothing is added to `SYNC_REGISTRY`; the exit-gate-actions row comes after `continue`.

**The leak list** (fixed in `0394_g4_sweep_fixes`, each tested by the db sweep's definer cases):
1. **Low.** `app.project_qc_signed_off(project, step)` told any holder of `projects.read` in the company whether a step's QC was signed off, so a Field Engineer learned it of a project they are not on. Now only a caller who reads the project (from 0337).
2. **Low.** `app.file_is_filed(file)` and `app.file_is_sensitive(file)` answered for a file of any company. Each now looks only at the request's companies' documents (from 0293).
3. **Low, defence in depth.** `app.document_intake_file_by_person()` and `app.document_intake_reject()` let any principal with `projects.write` and `documents.write` act at the database, the Project Orchestrator's agent principal among them; only people-only commands call them. Each now refuses a request that is not a person's (from 0344 and 0343).

The db sweep's agent guard read `AGENT_MATRIX` as keys while it holds lists of grants, so it passed whatever the grants were; it now reads each grant's key and requires a non-empty list.

**`EXPLAIN (ANALYZE)` of `app.field_alert_counts()`'s parts** (54331, test volumes: 387 files, 43 phones, 4 visits):
- stuck photos: `Index Scan using files_field_checking_idx`, 0.067 ms; abandoned photos: `Index Scan using files_field_refused_idx`, filter on the reject reason, 0.022 ms;
- phones: a sequential scan of `mobile_devices` (one row per phone signed in), 0.040 ms;
- unsent visit reminders: a sequential scan of `schedule_slots` at 4 rows; with sequential scans off the planner takes `schedule_slots_milestone_idx`, not a range of `schedule_slots_entity_starts_idx`, because the read names no company. **Open:** at volume this read should range over each company's `(entity_id, starts_at)`; I will rewrite it to join `entities` first and show the plan at volume in the measures (point 6);
- CMC terms: a sequential scan of `cmc_register` (one row per CMC), 0.108 ms;
- the whole call as the migrator with no context is refused (`platform.jobs.check:all is required`).

**Checks** (each through `heavy.sh`):
- `pnpm --filter web typecheck`, `pnpm --filter @shakti/domain typecheck`, `pnpm --filter @shakti/db typecheck`: clean.
- `pnpm exec eslint --max-warnings 0` over `apps/web/src`, `apps/web/tests`, `packages/db/tests`, `packages/domain/tests` and `packages/domain/src/index.ts`: clean.
- `pnpm format:check`: "All matched files use Prettier code style!" (twelve of G4's files were reformatted first).
- Unit: `apps/web` `src/workers/phase4-alerts.test.ts`, `src/workers/jobs-check*`, `src/sync`, `src/auth`: 10 files, 96 passed; `@shakti/contracts` `src/api/field-status.test.ts`: 3 passed.
- `pnpm test:security`: db "101 passed (101)", "3159 passed (3159)"; domain "1 failed | 162 passed (163)", "1 failed | 2478 passed (2479)": `reader-parity.test.ts`'s guard wanted the new `readFieldAlertCounts` in its list. With that line added (the testing list's G4 line), the file alone passed ("8 passed (8)"), and the web suite run on its own after it passed: "64 passed (64)", "670 passed | 3 skipped (673)" (the three skipped are the OCR cases, as the run had no `OCR_LANG_PATH`; the identity file ran with the model separately, above).

**Observations for the lead** (behaviour on `main`, outside G4's files; the test follows `main` and names each):
- Taking an engineer off a project leaves their confirmed visit on it theirs, and they can still mark it done; the script has the office cancel the visit too.
- A cancelled visit's "done" is answered `state_changed` with no server record, not `record_removed`.
- The survey merge stamps a field with the time its edit reached the server, so between two phones the first to arrive is kept and the other's later offline edit is answered `field_newer_on_server`; the brief's "for the office's later field only" does not hold for two phones.
- A `state_changed` conflict holds the same record's later commands, not the project's (the brief's step 5 says the project's).
- A Field Engineer cannot edit sites (`crm.account.write` is the office's), so E1 records no site edit.
- J5's board answers another company's visit id inside a conflict (`conflicts[i].slotId` with no project number), by design; the domain sweep allows exactly that path.
- A number typed into a WhatsApp text or caption is masked in `whatsapp_messages`, but `webhook_inbox` keeps Meta's delivery as received until its purge. This is not a document path, so G4 does not test the inbox; the masking of an inbox payload, or a shorter keep for WhatsApp deliveries, is for the lead (and perhaps the owner) to decide.
- A page on which the masking step finds the word "Aadhaar" but cannot place the number is refused (`file_mask_failed`), which is safe; the identity test uses the masking step's own test wording.

**Name differences from the brief:** `material_issues` is a sync collection over dispatches, not a table. The lane notes' answers settled the stock fallback and the section numbers.

**Assumptions:**
- The fixtures are company 1 (`...0000e5`, `...0000e7`) and company 2 (`...0000e4`, `...0000e6`), each removed by its own prefix, so the suites run again on the same database.
- `field-fixture.ts`'s `job()` takes a known customer (`accountId`) and a PM Surya Ghar flow, for J7 and J10.
- The identity search reads `relkind = 'r'` tables, so each partitioned row is read once, from its partition.

**Not yet done (after `continue`):** the `x-field-status` line in F2's engine and the read of F5's queue; the Phones lines; the five INCIDENTS sections; `tests/measures/g4.ts`, `field.md` and its readme row; the exit-gate-actions sections and owner rows (with the stock row); `eas.json`'s profiles; DEPLOY's fourth Sentry rule and the other document lines; `pnpm db:docs`; `pnpm build`, `js-budget` and the journeys (I will stop for a fresh database on 54331 before the journeys); the reminders read rewritten for volume (above). Real OCR ran here only through the scratchpad model; CI runs the same.

### 05-12-2026, seat 1 (the lead's cloud VM, worktree `g4-phase4-exit`, Postgres 54331, app 3031): done

Taken over from seat 4 at `ad0c60a6e`, with the lane's answers: no pushable stock command is queued (point 2's fallback stands); G3 merges after G4 (G4's sweep helpers are shaped for G3 and G5, and G4 takes the next INCIDENTS and exit-gate-actions numbers); every other "lead to confirm" is confirmed. No skill was invoked in this lane (the early check loaded `add-table` and `add-command`). Every check ran on this worktree's Postgres (54331), each heavy one through `heavy.sh`.

**`main` taken in** (`84abc76a2`, a merge commit, slice-integration §5 and §10): DP1b and AG3. G4's migrations move to `0389_g4_field_sync`, `0390_g4_field_sync_rls` and `0391_g4_sweep_fixes`; the folder and the journal agree; `pnpm db:generate` reported no changes; `pnpm db:docs` regenerated; `main`'s 0386 to 0388 redefine none of the functions, checks or keys G4's migrations redefine. The counted list the merge changed: AG3's `app.notice_briefing_people(smallint)` names `projects.read` (a grant, which the sweep's word match reads as the table), so the db sweep's definer guard failed until it was listed (`22031763b`). No checks file was edited.

**What this lane built**
- **The phone's report (point 3):** F2's engine sends `x-field-status` on each page of a pull (`apps/field/src/sync/engine.ts`: `phoneStatus()`, the owner's unsent commands, and photos from F5's queue through the new `photosWaiting` option, read once per pull and capped at the contract's `FIELD_STATUS_MAX_WAITING` and `FIELD_STATUS_MAX_AGE_MINUTES`); `apps/field/src/auth/api.ts` (`syncPull` sends the header only when given a status), `src/sync/sync-context.tsx`, and `app/_layout.tsx` (F5's `uploader.refreshStatus()` and `getStatus()`, read only).
- **The Phones lines (point 4):** `MobileDeviceDto` gains `lastSyncedAt`, `syncFailures`, `syncFailingSince` and `waiting` (`packages/contracts/src/commands/field/devices.ts`), read by `packages/domain/src/queries/field/devices.ts`; `phones-sheet.tsx` shows "Last synced …" or "Not synced yet", the failing tries in the danger colour, and "Waiting on the phone at …: n changes, n photos (the oldest taken …)"; five `users.phones` keys in `en.json`.
- **The reminders read at volume:** `app.field_alert_counts()`'s visits part now ranges over each company's `(entity_id, starts_at)` (in `0390`, not on `main`), the early check's open point.
- **The measures (point 6):** `apps/web/tests/measures/g4.ts` with `field-measures.ts` and `field-volumes.ts`; `browser.ts` exports `newContext` and `signIn`; `apps/web/tests/support/field-phone.ts` takes the issuer; `@shakti/domain` exports `classifyPictures`. Results in the new record [field](../../04-architecture-appendix/field.md), its readme row, and the reports in `docs/04-architecture-appendix/results/g4-2026-12-05/`.
- **Runbooks (point 5):** INCIDENTS §19 to §23 (a lost or stolen phone; a phone's work not reaching the office; a subsidy step the electricity company returned; a document filed wrongly; a visit missed), with the contents lines and a field-work paragraph. Each step names a screen, command or setting on `main`, checked against `en.json`.
- **exit-gate-actions (points 7 and 9):** the owner's actions 21 to 30 in §2 (none presented as done; action 22 notes it is already on STATUS's QStash list), §8 the Phase 4 exit gate (engineering and final-phase items, each with its state and evidence, and the stock row waiting on F3's point 10), §9 the final-phase checklist (the pilot's row as the brief gives it).
- **Documents (point 11):** design §9.3's "Built (G4)" lines; SECURITY §11 items 1, 2, 3, 7 and 8; TESTING §3's rows; DEPLOY §1 step 8's fourth rule and the thresholds; DATABASE's `mobile_devices` sync record, `app.field_alert_counts()` and the three fixed definers' rows; `docs/data` regenerated.
- **EAS (point 10):** `apps/field/eas.json` gains `preview` (internal APK, staging's API), `production` (an App Bundle, `https://shaktiprime.com/api/v1`, `autoIncrement`) with `appVersionSource: remote`, and `submit.production.android` to the internal track as a draft. No project id, no credentials; nothing ran EAS.

**Tests added in this lane**

| File | Cases | What it holds |
|---|---|---|
| `apps/field/src/sync/field-status.test.ts` (jest) | 3 | Each pull page carries the phone's status (unsent commands before the push, none after); no uploader or an empty queue reports nothing waiting; the API sends `x-field-status` only when given a status. |
| `packages/domain/tests/queries/phones-sync.test.ts` | 1 | The Phones list carries the sync record, and `waiting` only when the phone has reported. |
| `apps/web/e2e/field-phones.spec.ts` | 2 assertions in the existing journey | "Last synced …" and "Waiting on the phone at …: 3 changes, 2 photos (the oldest taken …)" on the seeded phone (`e2e/setup/field.ts`, `e2e/support/users.ts`). |
| `packages/db/tests/security/phase4-sweep.test.ts` | 67 (unchanged count) | AG3's definer listed; `document_intakes`' row rule corrected (below). |

**Measured (G4)**, 05-12-2026, this VM (4 processors, Intel Xeon at 2.1 GHz, 16 GB), product code as at `09bc6ea1b`, `next start` of this branch's build; NFR-01's 300 ms p95 for reads:

| Measure | Figures | Target |
|---|---|---|
| Full pull at the working set (179 records, one page) in a company of 20,069 projects | p50 94 ms, p95 122 ms; 66 KB raw, 4.7 KB gzip | met |
| An hour's changes (9 records) | p50 82 ms, p95 94 ms; 3.9 KB raw, 0.7 KB gzip | met |
| Push of 500 commands in batches of 100 | a batch p50 4,351 ms, p95 5,415 ms; the whole push p50 22.0 s; 1,500 applied, none lost | none set |
| The board, 30 engineers × 7 days × 6 visits | first byte p50 31 ms, p95 80 ms; visible p50 972 ms; 248 KB gzip of script | met (first byte) |
| Masking (real OCR) | a picture p50 1,209 ms; a PDF page drawn 46 ms, masked 1,213 ms (p95 1,378 ms) | none set |
| Classification on the stand-in | p50 9.5 ms (the path alone) | the model's time waits for dev |
| `app.field_alert_counts()` at 25,000 visits | p50 3.8 ms, p95 48 ms (the first call) | met |

Waiting for a hosted run with the owner's go-ahead: pull and board on dev (a pilot phone's bearer, a Project Manager's sign-in), and the classifier on dev's AI key. Push never runs on a hosted site.

**`EXPLAIN (ANALYZE)`**: `app.field_alert_counts()`'s visits read at the company-sized set: `Index Scan using schedule_slots_entity_starts_idx` on the next day's starts, 417 rows set aside by state and time, execution 0.604 ms (in `results/g4-2026-12-05/alerts.json`). The early check's plans of the other parts stand (`files_field_checking_idx` 0.067 ms, `files_field_refused_idx` 0.022 ms, `mobile_devices` 0.040 ms, `cmc_register` 0.108 ms). The Phones list adds columns only to F1's read of one person's phones, with no new filter.

**Checks**
- `pnpm test:security --continue` (through the lock): db "1 failed | 3175 passed (3176)"; domain "167 passed (167)", "2518 passed (2518)"; web "65 passed (65)", "676 passed | 3 skipped (679)" (the three skipped are the OCR cases, with no `OCR_LANG_PATH` in the suite's run; the identity file ran with the model in the early check). The db failure is G2's `alert-counts.test.ts`: its `agent_configs` insert for `agent:copilot` in company 3 met the journeys' seed row `0199e2e0-…a002` on this database, which the measures' `e2e:seed` put there; run alone afterwards, with that row gone, "8 passed (8)". CI's suites run with no journey seed. `phase4-sweep.test.ts` alone after its fix: "67 passed (67)".
- Unit: `web` (`src/workers`, `src/sync`, `src/auth`, `src/components/users`, `scripts/measures`) "372 passed | 1 skipped (373)"; `@shakti/contracts` "372 passed (372)"; `@shakti/domain` `src` "4057 passed (4057)"; `apps/field` jest over `src/sync`, `src/auth`, `src/uploads`: 12 suites, 81 passed.
- `pnpm typecheck --concurrency=1`: "12 successful, 12 total". `pnpm lint` (the whole repository, the final check): exit 0. `pnpm format:check`: "All matched files use Prettier code style!". `pnpm copy-lint`: "catalogues, templates and help files are clean".
- `pnpm build`: exit 0. `pnpm --filter web js-budget`: "Every page is within its budget (121 pages)", `/admin/users` 246.3 of 247 KB, `/projects/schedule` 226.4 of 227 KB; no budget raised.
- `python3 tools/integration/check-doc-links.py`: no line names a file G4 touched (the 67 left are other run files' and the help guides' paths).
- Journey `e2e/field-phones.spec.ts` on this slot's database (not a fresh one; this lane may not run `fresh-db.sh`): 22 passed, 3 failed, each the `team-member-phones` screenshot, which the two new lines change as intended. Its Linux baselines are the lead's to remake on a fresh database.

**On a fresh database** (the seat recreated 54331 with `fresh-db.sh`; then `pnpm db:migrate` and `pnpm db:seed`, each through the lock):
- G2's `alert-counts.test.ts` alone on the security config: "8 passed (8)". The suite's one db failure above came from the journeys' seed on the old database, not from G4.
- The build (`.next` of 07:01) postdates the last product change (`09bc6ea1b`, 06:53), so it was not remade. The only spec G4's diff changes is `e2e/field-phones.spec.ts` (with `e2e/setup/field.ts` and `e2e/support/users.ts`, which only it and the seed read). It ran one project at a time, each after `e2e:seed`, through the lock: desktop-light "1 failed, 20 passed", desktop-dark "1 failed, 20 passed", phone "1 failed, 20 passed".
- The failure in each project is G4's expected one: `field-phones.spec.ts` › "sees a person's phones" › the `team-member-phones` screenshot (2,270, 2,167 and 8,497 pixels, a ratio of 0.01). The test's text checks before it passed ("Last synced …" and "Waiting on the phone at …: 3 changes, 2 photos (the oldest taken …)"). The actual picture is the baseline with those two lines added to the phone's card, the content under them moved down, and the page behind the sheet unchanged. No baseline was updated or made; the Linux baselines are the lead's.

**Notes for the lead**
- I edited `0390_g4_field_sync_rls.sql` after this database had applied it, so I re-applied the function by hand and set its row's hash in `drizzle.__drizzle_migrations` to the file's (this database only). A fresh database applies the file as it stands; nothing hosted has it.
- The sweep's row rule for `document_intakes` was stricter than the design: J7's queue shows an intake to whoever files (`projects.write`) and opens the masked copy of an identity paper only with `documents.sensitive.read` (design §7.5). The rule failed once J7's own suite left sensitive intakes on the database. The row now counts as a queue line, and the sweep's file case reads each sensitive intake's masked copy (two here) and passed for every principal.
- The measures leave no rows of their own (each removes its prefix), but `board` needs the journeys' seed, so a database the measures ran on needs `fresh-db.sh` before the journeys or the baselines.

**Decisions the brief did not settle**
- The Phones lines needed F1's DTO and list read extended (`devices.ts` in contracts and domain), beyond `phones-sheet.tsx`.
- `eas.json`: `appVersionSource: remote` (EAS keeps the version code, as `autoIncrement` needs), and the internal track's release as a draft.
- `classifyPictures` exported from `@shakti/domain`, and `newContext` and `signIn` from `tests/measures/browser.ts`, for the measures.
- A fifth measure, `alerts`, gives the volume plan of the reminders read that the early check left open.
- `board` signs in as the journeys' Project Manager on this machine (it needs `e2e:seed`) and puts its week in 2099 so no seeded visit falls in it.
- The pull's "hour's changes" is pulled with the cursor of a round that started more than `SYNC_OVERLAP_MS` after the set was made; without that wait it reads the whole new set again, as the design intends.
- The pull's working set holds no QC inspection, signature or expense claim (F2's fixture makes none); each would add rows to the same page.

**Gaps (the runbooks name what staff do instead)**
- The alerts name a phone by its record's id only; no screen maps it to a person, so the developer reads it (INCIDENTS §20).
- No message reaches the customer on a returned subsidy step or a cancelled visit; the Project Manager tells them (INCIDENTS §21, §23).
- The push takes about 44 ms a command; 500 at once (a phone offline for days) takes about 22 seconds in five batches. No target is set.

**Unfinished:** nothing in the brief. The pilot, the EAS builds and the hosted measures are the final phase's and the owner's, as exit-gate-actions §8 and §9 say.

### 05-12-2026, seat 1 (the lead's cloud VM, worktree `g4-phase4-exit`, Postgres 54331, app 3031): fixes

The one fix round on the review above, from `a0f16ba09` on a fresh slot database (migrated and seeded by this lane only; no journey or measure seed). #391 merged while the security suite ran, so `main` (`82937e560`) was taken in afterwards and finding 9 was done too. The security suite then ran on the merged tree, on a fresh slot database (see the end).

**Each finding**
1. **The reminders alert** (`9e7b447cf`). `app.field_alert_counts()`'s visits part now sets aside, in `app.whatsapp_queue_milestone()`'s order, a visit whose company is archived, whose company's `visit_reminder` milestone is unmapped or switched off, whose customer has no chat with a `wa_id`, whose chosen chat (latest inbound first, as the queue picks it) is opted out, and whose chosen chat's number has no live WhatsApp consent. The migration is now `0398_g4_field_sync_rls.sql`. `field-alert-counts.test.ts` rewrites the inline case so that a reachable customer's two visits are the ones counted, and adds one case per reason with a control (it went from 3 to 10 tests). DEPLOY §1 step 8, INCIDENTS §23 and DATABASE name what is set aside.
2. **Every report is kept** (`9e7b447cf`). `mobile-sync-record.ts` writes the reported `x-field-status` whenever the header is readable. Only `last_synced_at` is throttled to once a minute; a failure always counts. `DeviceStore.recordSync` takes `{ outcome: 'synced' | 'answered' | 'failed', status }`. New case: pull, push (a real `syncPushRoute`), pull inside one minute keeps the last report (`reportedAt` 10:34, `lastSyncedAt` 10:30). `mobile-sync-record.test.ts` went from 6 to 7 tests.
3. **J7 through the real receive path** (`034d573da`; item 8 reworded at the merge). The J7 case signs Meta's delivery and sends it through `receiveWebhook()`, which stores it with `app.webhook_receive()`. `processWebhook()` then processes it from the inbox with the test's handler. The case checks the 200 and one processed inbox row. The identity scan sets nothing aside. Before #391 it failed on `public.webhook_inbox` alone (the pre-merge suite below). With #391 the inbox holds no number. SECURITY §11 item 8 says so.
4. **INCIDENTS line 14** (`9e7b447cf`) now reads "the fourth alert rule (`Phase 4 alerts`)".
5. **`inventory.serial.dcr_certificate.set`** is in the domain sweep's `PHASE4_OTHERS` (`bf0175388`).
6. **Refusals by SQLSTATE, a control each** (`bf0175388`). The db sweep counts as refused only `42501`, or a code a rule names with its reason (`app.dispatch_arrive`'s `23514` `dispatch_missing`). A new case gives each definer its control: the principal it is for (the Executive by default, `system:workers`, the concierge, or `owner:<role>`, the fixture's owner in that role) is answered on company 1's project A, or is refused past its permission check with a named SQLSTATE and message. Where the default arguments do not reach the check, a rule gives its own (`args`).
7. **Shared prober** (`bf0175388`). `packages/db/src/testing/sweep.ts` now holds `observeTables`, `definersNaming(tables)`, `definerShapes`, `argumentFor`, `callDefiner`, `isNothing` and `REFUSED`, with the table rule types (`SweepTable`, `ownProject`, `OWN_COMPANY`, `OWN_CUSTOMER`). They take the table list and the rules as arguments, and `testing/index.ts` exports them.
8. **The pull** (`134ad4e65`). `field.md` records the pull as met on a smaller set than the brief's. The QC inspections, customer signatures, attendance sites and expense claims wait, and the appendix readme's row says the same.
9. **The merge** (`a4c7e74ad`). G4's migrations moved to 0397 to 0399 with `renumber-migrations.mjs`. `pnpm db:generate` reports no changes. The folder and the journal agree (400 each, times rising). `main`'s new migrations redefine nothing G4 defines, and none names G4's five definers, `mobile_devices` or `app.platform_only_permissions()`. R2's and HR4's refusal inputs (and H4's `inventory.report.export`) moved into `command-inputs.ts`, and `agent-refusals.test.ts` is G4's version. HR4's two definers that name Phase 4 tables have db sweep rules, both people only: `app.salary_sheet_attendance` (`attendance_events`) and `app.salary_sheet_claims` (`expense_claims`). The claims one is called on company 1's fixture sheet, since a missing sheet is refused with the same 42501 as its check. DATABASE cites the new numbers, and `pnpm db:docs` is rerun.
10. **Voice sessions as `voiceSessionPrincipal()` builds them** (`bf0175388`). `sweepPrincipals` drops `COST_PERMISSIONS` from each voice session, and a new case holds that. No Phase 4 expectation changed: the voice Executive now holds no `finance.cost.read`, so the sweep requires it to see no cost line, and it passes.

**Tests added or changed:** db `field-alert-counts` 3 → 10; db `phase4-sweep` 67 → 69 (the control case and the voice case; two HR4 rules added after the merge); web `mobile-sync-record` 6 → 7; web `phase4-identity` 6 (the J7 case through the receive path); domain `phase4-sweep` 34 (one more command swept).

**Checks before the merge** (each through `heavy.sh`, with `OCR_LANG_PATH` set, so the OCR cases ran)
- `pnpm test:security --continue`: db "Test Files 103 passed (103)", "Tests 3185 passed (3185)"; domain "Test Files 167 passed (167)", "Tests 2518 passed (2518)"; web "Test Files 1 failed | 64 passed (65)", "Tests 1 failed | 679 passed (680)". The one failure was `phase4-identity` › "keeps neither the number nor its first eight digits anywhere afterwards": `expected [ 'public.webhook_inbox' ] to deeply equal []`, the case waiting on #391. G4's files: db `phase4-sweep` 69, `field-alert-counts` 10; domain `phase4-sweep` 34, `phones-sync` 1; web `phase4-sweep` 13, `sync-exit` 1, `mobile-sync-record` 7, `jobs-check` 12, `phase4-identity` 6 (5 passed).
- Unit: `web` "Test Files 214 passed (214)", "Tests 1565 passed | 1 skipped (1566)"; `@shakti/db` "16 passed (16)", "208 passed (208)"; `@shakti/domain` "160 passed (160)", "4057 passed (4057)".
- `pnpm format:check` "All matched files use Prettier code style!"; `pnpm typecheck --concurrency=1` "Tasks: 12 successful, 12 total"; `pnpm lint` exit 0.

**Checks after the merge** (`a4c7e74ad`)
- Unit: `web` "Test Files 219 passed (219)", "Tests 1608 passed | 1 skipped (1609)"; `@shakti/db` "16 passed (16)", "208 passed (208)"; `@shakti/domain` "162 passed (162)", "4201 passed (4201)"; `@shakti/contracts` "31 passed (31)", "372 passed (372)".
- `pnpm format:check` clean; `pnpm typecheck --concurrency=1` "Tasks: 12 successful, 12 total"; `pnpm lint` (the final whole-repository run) exit 0.
- **`pnpm test:security` on the merged tree**, on 54331 recreated fresh by the coordinator, through `heavy.sh`, with `OCR_LANG_PATH` set.
  - The root script at `e829d410f`: db "Test Files 1 failed | 103 passed (104)", "Tests 1 failed | 3233 passed (3234)". The failure was G4's own: `packages/db/tests/security/phase4-sweep.test.ts` › "answers its control" for `app.salary_sheet_attendance` and `app.salary_sheet_claims`, which were refused with 42501 "hr.export for the company is required". The two HR4 rules I added at the merge used the sweep's default Executive, whose fresh id has no `principals` row, so `app.request_is_person()` refuses it.
  - The fix (`8999a440b`): both rules' control is `owner:executive`, the fixture's owner, as `app.agent_note_reversal`'s is. The file alone: "Tests 69 passed (69)". `field-alert-counts` passed in the full run (10).
  - The db failure stopped the suites after it. Meanwhile the lead and the reviewer had pushed `main` (#393, #394, no migration) and the re-check notes, so I took them in (`89d75310a`, `git pull --no-rebase`). Then `turbo run test:security --continue --concurrency=1 --filter=@shakti/domain --filter=web` gave: domain "Test Files 171 passed (171)", "Tests 2582 passed (2582)"; web "Test Files 66 passed (66)", "Tests 684 passed (684)", none skipped. G4's files: domain `phase4-sweep` 34, `agent-refusals` 86, `phones-sync` 1; web `phase4-identity` 6 of 6 (the scan finds the number nowhere, with no table set aside), `phase4-sweep` 13, `sync-exit` 1, `mobile-sync-record` 7, `jobs-check` 12.

**Notes for the lead**
- Before the merge, this database had applied `0390_g4_field_sync_rls.sql` (now 0398) before finding 1's edit. I re-applied the file as the migrator and set its `drizzle.__drizzle_migrations` hash to the file's, on 54331 only. A fresh database applies the file as it stands.
- Another agent of this session wrote a log with the same scratch name (`sec.log`) during my suite run. The summary lines above are my run's, matched by its turbo header and its 21m44s time.

**Decisions the brief did not settle**
- The alert also leaves out an archived company's CMC terms, since the run skips that company too.
- "The chosen chat" is the one the queue picks: the customer's latest inbound chat with a `wa_id` in the company, latest first, then by id. A customer whose latest chat is opted out is set aside even when an older chat is not, because the queue sends nothing then either.
- A sync answer within the minute writes the report alone and leaves `last_synced_at`, the failure count and its start as they were. An answer with no readable header writes nothing.
- The definer controls accept a named refusal past the permission check where company 1's fixture has no record the definer can act on. Each such refusal is listed in its rule with its SQLSTATE and message.

**Unfinished:** nothing in the fix round. The journeys and the Linux baselines are the lead's, as before.

## Review

### 05-12-2026, review (slice-reviewer, Opus 5.5 at high; worktree `g4-phase4-exit`, Postgres 54332, app 3032): changes needed

Reviewed `ca29c8275` (the done report and its fresh-database note) against `origin/main` `6859376fa`; the diff is from the merge base `632b662e6`. Tier A: the review checklist above and `.claude/agents/slice-reviewer.md`, in full. One high finding blocks the merge; the rest are follow-ups unless the lead takes the one-line fixes.

**Findings**

| # | Severity | Where | What is wrong | Failure scenario | Fix | |
|---|---|---|---|---|---|---|
| 1 | High | `packages/db/migrations/0390_g4_field_sync_rls.sql`, `app.field_alert_counts()`'s `visits` part; `packages/db/tests/security/field-alert-counts.test.ts` lines 219 to 264 | `projects.reminders_failing` counts every confirmed visit of the next day with no `whatsapp_milestone_sends` row, setting aside only an opted-out chat. J9's run records nothing, by design, for a milestone not mapped or switched off (`not_mapped`), a customer with no WhatsApp chat (`no_chat`) or without WhatsApp consent (`no_consent`) (`app.whatsapp_queue_milestone()`, 0380; `visit-remind.ts`: "not at all with no map, chat or consent"). After a finished run every due visit has had an outcome, so what the alert counts is almost only the visits J9 chose not to message: it reports reachability, not the run failing. The test encodes it: `accountA` has no chat, and its two visits are the "counted" ones. An archived company's visits are counted too, though the run skips that company. | `visit_reminder` is not seeded, so on any hosted site with confirmed visits for tomorrow every company raises `projects.reminders_failing` every evening until an Admin maps an approved template, and afterwards for each customer without a chat or consent. The owner's fourth Sentry rule emails each, and a real failure (a batch the cursor skipped, a subject that vanished) looks the same. The exit gate's "the reminders run failing" item is claimed built on it. | In the definer, also set aside a visit whose company is archived, whose company's `visit_reminder` milestone is unmapped or inactive, whose customer has no chat with a `wa_id`, or whose chosen chat's number has no live WhatsApp consent, in the queue's own order; a test case for each; DEPLOY §1 step 8, INCIDENTS §23 and DATABASE name what is set aside. (Or the run keeps, per company, the visits whose outcome was none of J9's chosen ones, and the check alerts on that.) | confirmed |
| 2 | Medium | `apps/web/src/auth/mobile-sync-record.ts` `record()` (the `setIfAbsent` throttle), with `apps/field/src/sync/engine.ts` `syncOnce()` | The phone's `x-field-status` is kept only when a success is written, at most once a minute (the test "A second answer within the minute writes nothing, its report included" holds it). `syncOnce()` pulls (the status before the push), pushes, then pulls again (the status after it) within seconds, so the first status stands and the second is dropped. | An engineer records 3 changes and syncs; all 3 arrive. Phones reads "Waiting on the phone at 10:02: 3 changes, no photos" until a sync more than a minute later. INCIDENTS §19 step 4 (what a stolen phone lost) and §20 step 5 (sign out only at "no changes, no photos") send staff to that line. | Write the reported status whenever the header is readable and only throttle `last_synced_at`; a test of pull, push, pull inside one minute. | confirmed |
| 3 | Medium | `apps/web/tests/phase4-identity.test.ts` (the J7 case calls `whatsappHandler` directly); `docs/07-security.md` §11 item 8's new sentence | The J7 case hands Meta's delivery to the handler without storing it, so the scan never sees `webhook_inbox`. On the real route the delivery, with the number typed in its caption, is kept as received in `webhook_inbox.payload` until its purge (SECURITY §5 puts that raw body outside the masking rule; the run file's report names it only as an observation). Item 8 now says that afterwards "no column of any table in `public`" holds the number, which the real path contradicts. | A customer answers the document request with a photo captioned with their Aadhaar number: the full number sits in a `public` table on every hosted site, while SECURITY §11 says the sweep proved none does. | Store the J7 delivery as the route does (`app.webhook_receive()`), and let the scan allow exactly `webhook_inbox.payload`, by name and reason, so any other holder fails; reword item 8 to name that exception; put the inbox's masking or a shorter keep for WhatsApp deliveries to the owner (the brief's rule for a leak whose fix needs a decision). | confirmed |
| 4 | Low | `docs/runbooks/incidents.md` line 14 | "through the third Phase 4 rule of DEPLOY §1 step 8": DEPLOY's step 8 makes it the fourth alert rule (`Phase 4 alerts (…)`). | The owner looks for a third Phase 4 rule. | "through the fourth alert rule (`Phase 4 alerts`) of …". | confirmed |
| 5 | Low | `packages/domain/tests/security/phase4-sweep.test.ts` `PHASE4_PREFIXES`, `PHASE4_OTHERS` | J8's `inventory.serial.dcr_certificate.set` (people only, `inventory.stock.adjust`) is a Phase 4 command outside the prefixes and not in `PHASE4_OTHERS`, so the role sweep never tries it; a guard by prefix cannot see a Phase 4 command named under another module. | A later grant change lets a role set DCR certificate numbers and the Phase 4 sweep stays green (`agent-refusals.test.ts` still covers agents). | Add it to `PHASE4_OTHERS`. | confirmed |
| 6 | Low | `packages/db/tests/security/phase4-sweep.test.ts` `call()` and the definer cases | Any error counts as a refusal, and no case shows an authorised caller gets an answer, so a definer whose made-up arguments fail a check (a text argument of `'survey'` or `'project'`, a fresh id) passes without its permission check being reached. | A definer that skipped its permission check but refuses the sweep's made-up arguments goes unnoticed. | Count as refused only SQLSTATE `42501` (or a named list per definer), and add a positive control per definer (an Executive of company 1 is answered or refused for a named reason). | plausible |
| 7 | Low | the shared sweep helpers (`packages/db/src/testing/sweep.ts`) | The principals, pools and the forbidden-field check are shared as the brief says, but the definer prober (`definersNamingPhase4Tables`, `argumentFor`, `call`, `isNothing`) and the table observer live inside the Phase 4 test file. | G3 and G5 copy about 200 lines to sweep their phases' definers, and the copies drift. | Move them into `sweep.ts`, taking the table list and the rules as arguments. | confirmed |
| 8 | Low | `docs/04-architecture-appendix/field.md` *Pull: met* | The working set holds no QC inspections, signatures, attendance sites or expense claims, which the brief's set names (disclosed there); "met" stands on 179 records of a smaller set. | The pilot's pull is heavier than the measured one. | Add them to the measure's set, or record the pull as met on the smaller set with the missing collections named as waiting. | confirmed |
| 9 | Low (integration) | the merge with `main` | `main` moved after the build (H4 #387, R2 #388, HR4 #389): its 0389 to 0395 take G4's numbers; its `agent-refusals.test.ts` gained R2's and HR4's inputs, which after G4's move belong in `command-inputs.ts`; HR4's `app.salary_sheet_attendance()` and `app.salary_sheet_claims()` name `attendance_events` and `expense_claims` and are granted to the request roles, so the db sweep's definer guard fails after the merge until they are listed (the guard working as meant, as with AG3's). No function, check or key G4 redefines is redefined by `main`'s new migrations. | A merge that keeps the inputs in the old file, or lists HR4's definers without rules, loses cover. | At the merge: renumber after 0395 with later journal times; move the new inputs into `command-inputs.ts`; give each HR4 definer a rule. | confirmed |

**Checked and sound**
- **The leak fixes (0391):** each of the five definers differs from `main`'s latest definition (0337, 0293, 0344, 0343) only in the leak's lines; `file_is_filed()` and `file_is_sensitive()` are called only by `files_customer_document_read`, which already holds the file to the request's companies, so the narrowing loses no reader; both intake definers are called only by the people-only `documents.intake.file` and `.reject`.
- **`app.field_alert_counts()`:** checks `platform.jobs.check:all` first, `search_path = ''`, execute revoked from `public`, `readonly_reporter`, `auth_service`, `outbox_publisher` and `webhook_receiver`; answers ids, codes, counts and ages only; the CMC part matches `app.cmc_reminders_run()`'s anniversary rule; the abandoned reason matches `sweep-uploads.ts`.
- **The sync record:** `app_user` and `app_reader` hold select and no update on the seven columns, no grant on a token, hash or the push token (the db sweep checks it); the writes go through `authDb()`; the checks keep the failure and report columns together; a signed-out phone is left alone; a record that fails never changes the answer; the header is parsed strictly and capped.
- **The sweep's coverage:** every table of the 14 Phase 4 schema modules has a rule (guarded); every definer naming one is listed or closed (guarded, and it caught AG3's); views guarded; routes and `SYNC_REGISTRY` guarded; fail closed on both pools; no agent holds `documents.sensitive.read` or `finance.cost.read`. The refusal inputs moved to `command-inputs.ts` unchanged (`agent-refusals.test.ts` keeps its cases).
- **The scripted sync test:** two phones, five days offline, 500 commands in batches of 100 with a lost answer sent again, a refused transition, field merges, a removed record, nothing doubled; point 2's fallback with its guard and its exit-gate row; nothing added to `SYNC_REGISTRY` (R2 on `main` adds no pushable stock command, so the fallback still stands).
- **The alerts:** thresholds in one place; once a day per subject through `raiseOnce`; their own time limit and `phase4-alerts` failure in the jobs check; `late` only for a run seen; field lists held by a test.
- **Runbooks:** every screen, button and sentence INCIDENTS §19 to §23 names exists in `apps/web/messages/en.json` or `apps/field/messages/en.json`, and `field.device.revoke` is held by the roles §19 names. **exit-gate-actions §8:** every test it cites exists (`engine.test.ts` on `main`, the rest on this branch), and its counts match this run. The owner's actions 21 to 30 are numbered and none is shown as done.
- **Measures:** each figure in `field.md` matches its report in `results/g4-2026-12-05/`; product code after `09bc6ea1b` changed only `eas.json` and tests; a hosted base address is refused without `--hosted-run-approved`, and `push` never runs against one.
- No new package, no `package.json` script, no checks file (`js-budget.json` unchanged); `eas.json` holds no project id or credentials and its addresses are the ones DEPLOY names.

**Runs on this slot (54332, recreated empty; each through `heavy.sh`)**
- `pnpm test:security --continue`: db "Test Files 103 passed (103)", "Tests 3176 passed (3176)"; domain "167 passed (167)", "2518 passed (2518)"; web "65 passed (65)", "676 passed | 3 skipped (679)". G4's files: db `phase4-sweep` 67, `field-alert-counts` 3; domain `phase4-sweep` 34, `phones-sync` 1; web `phase4-sweep` 13, `phase4-identity` 6 (1 skipped), `sync-exit` 1, `mobile-sync-record` 6, `jobs-check` 12.
- Unit: `web` (`src/workers`, `src/sync`, `src/auth`, `src/components/users`) "347 passed | 1 skipped (348)"; `@shakti/contracts` "372 passed (372)"; `@shakti/domain` `src` "4057 passed (4057)"; `field` jest over `src/sync`, `src/auth`, `src/uploads` "12 passed" suites, "81 passed" tests.

**Not checked**
- The OCR cases (`phase4-identity` 1, `customer-documents` 2): no `OCR_LANG_PATH` here, so the masking ran on the stand-in.
- The journey `e2e/field-phones.spec.ts` (I cannot sign in on this seat), read only: its two new text checks are sound. The `team-member-phones` screenshot changes in all three projects and no baseline exists for the new lines, so the layout of the two lines (point 7 of the review) waits for the lead's Linux baselines.
- `pnpm build`, `js-budget` and lint: not re-run (the builder's are in the report).

### 05-12-2026, re-check (slice-reviewer, Opus 5.5 at high; worktree `g4-phase4-exit`, Postgres 54332, app 3032): every finding fixed

Re-checked the diff `a0f16ba09..e829d410f`: the fixes (`9e7b447cf`, `bf0175388`, `134ad4e65`, `034d573da`) apart from the merge of `main` (`a4c7e74ad`: H4, R2, HR4, #391, #392), then the lead's later merge `3252b2e2a` (#393, #394: no migration, nothing G4 defines). The ten findings are fixed. The merged tree's security suite, which the fix round could not run, failed one G4 case (finding 11, below); seat 2 fixed it in parallel (`8999a440b`, `d3346aa7a`), and it passes here. Nothing blocks the merge from this review.

| # | State | Evidence |
|---|---|---|
| 1 | Fixed | `0398_g4_field_sync_rls.sql`: the visits part ranges only over live companies with `visit_reminder` mapped and on, and counts a visit only when the customer's chosen chat (picked as `app.whatsapp_queue_milestone()` picks it with no thread named) is not opted out and its number has live WhatsApp consent, the queue's own joins; held sends are set aside by their recorded row; an archived company's CMC terms are left out too. `field-alert-counts.test.ts` has a control (two reachable visits counted) and one case per reason (archived, unmapped, switched off: 0; no chat, opted out, no consent: 1 of 2). DEPLOY step 8, INCIDENTS §23 and DATABASE name what is set aside. |
| 2 | Fixed | `record()` writes a readable report on every answer; only `last_synced_at` is held to once a minute, and an answer with no report inside the minute writes nothing. New case: pull, a real `syncPushRoute`, pull inside one minute keeps the last report (10:34) beside the kept sync (10:30). |
| 3 | Fixed | The J7 case signs Meta's delivery and sends it through `receiveWebhook()` (stored by `app.webhook_receive()`), then `processWebhook()` takes it from the inbox; it checks one processed inbox row. The scan sets nothing aside; #391 (on `main`, merged in) masks typed numbers before the inbox stores them, and SECURITY §11 item 8 now says so. |
| 4 | Fixed | INCIDENTS line 14 names "the fourth alert rule (`Phase 4 alerts`)". |
| 5 | Fixed | `inventory.serial.dcr_certificate.set` is in `PHASE4_OTHERS`. |
| 6 | Fixed | `refusedOrNothing()` takes only `42501`, or a code the rule names with its reason (one: `app.dispatch_arrive`'s `23514`). The control case calls every listed definer as the principal it is for: 53 must be answered, 21 must be refused past their check with a named SQLSTATE and message (none with the bare permission message). |
| 7 | Fixed | `sweep.ts` exports `observeTables`, `definersNaming`, `definerShapes`, `argumentFor`, `callDefiner`, `isNothing`, `REFUSED` and the table rule types, taking the lists and rules as arguments. |
| 8 | Fixed | `field.md` and the appendix readme record the pull as met on a smaller set, with the four collections waiting. |
| 9 | Fixed | G4's migrations are 0397 to 0399 after `main`'s 0396; 400 files and 400 journal entries, times rising. No refusal input of `main`'s `agent-refusals.test.ts` was lost (every key is in that file or `command-inputs.ts`; 31 cases each side). HR4's `app.salary_sheet_attendance` and `app.salary_sheet_claims` have rules (people only). |
| 10 | Fixed | `sweepPrincipals` builds each voice session without `COST_PERMISSIONS`, as `voiceSessionPrincipal()` does; a new case holds it for every voice session. |

**New finding**

| # | Severity | Where | What is wrong | Failure scenario | Fix | |
|---|---|---|---|---|---|---|
| 11 | High (the suite fails) | `packages/db/tests/security/phase4-sweep.test.ts` lines 759 to 765, the rules for `app.salary_sheet_attendance(smallint,date)` and `app.salary_sheet_claims(uuid)` added at the merge | Neither rule names a control principal, so the control case calls each as the sweep's default `executive`, a fresh id with no `principals` row. `app.salary_sheet_caller()` requires `app.request_is_person()`, which looks the id up in `principals`, so both are refused with the bare permission message "hr.export for the company is required" (42501), and the control case fails. Reproduced in the full suite and with the file alone ("1 failed, 68 passed (69)"). | CI's security job fails on G4's pull request. | `control: { by: 'owner:executive' }` on both rules (the fixture's owner, a real person holding `hr.export` at all scope), then the file alone and the suite again. | confirmed; fixed |

**Finding 11's fix:** `8999a440b` and `d3346aa7a` give both rules `control: { by: 'owner:executive' }`, with the reason in a comment. On this slot at `10bf38b83`: `phase4-sweep.test.ts`, `field-alert-counts.test.ts` and `fail-closed.test.ts` together "Test Files 3 passed (3)", "Tests 471 passed (471)". The later commits change only that test file and the run file, so the domain and web results below stand.

**Runs on this slot** (54332, recreated empty, migrated and seeded by the suite; each through `heavy.sh`, at `83f5587df`)
- `pnpm test:security --continue`: db "Test Files 2 failed | 102 passed (104)", "Tests 2 failed | 3232 passed (3234)"; domain "Test Files 171 passed (171)", "Tests 2582 passed (2582)"; web "Test Files 66 passed (66)", "Tests 681 passed | 3 skipped (684)" (the three OCR cases; no `OCR_LANG_PATH` here, so `phase4-identity` ran its J7 case through the receive path on the stand-in masker and passed with no table set aside).
- The two db failures: finding 11, and `fail-closed.test.ts` › "pin_codes returns zero rows when the context has an empty entity scope" ("expected 0 to be greater than 0"). The second is not G4's: `pin_codes` is not seeded, so that case passes only while another file's fixture rows are there (`fixtures/crm.ts`, `pin-codes.test.ts`); run alone afterwards it passed ("2 passed"), and no G4 or merge change touches those files. A follow-up for the lead outside G4.
- `phase4-sweep.test.ts` alone: "Tests 1 failed | 68 passed (69)", the control case as above.

**Not run:** the OCR cases (no model here); the journeys and baselines (the lead's).
