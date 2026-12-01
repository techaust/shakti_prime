# G4 Phase 4 exit pack (Phase 4, wave 4)

| | |
|---|---|
| Branch | `feat/g4-phase4-exit` on GitHub, from `main` `31e56c06` (the brief only); the build lane first takes `main` in by a merge commit once every Phase 4 slice has merged (below) |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the isolation sweep over row security, sensitive documents, cost lines and agent principals; a definer for the workers principal; identity digits |
| Usage | brief drafted 01-12-2026 by a brief lane in the lead's cloud VM (worktree `g4-phase4-exit`, Postgres 54334), Opus 5.5 at high |
| State | brief drafted |
| Next step | the lead reads the brief, settles every point marked lead to confirm and the owner's list (point 9), and commits `brief: g4-phase4-exit ready`; the build lane opens once every slice under "What this slice needs" has merged and the cap allows |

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

## Review
