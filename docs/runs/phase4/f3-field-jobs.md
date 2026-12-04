# F3 Field jobs in the app (Phase 4, wave 3)

| | |
|---|---|
| Branch | `feat/f3-field-jobs` on GitHub, from `main` `31e56c06` (the brief only); the build lane first takes `main` in by a merge commit once F4, J6 and D2 have merged |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the field app's offline writes and their sync, a new transition on the dispatch machine, a new permission |
| Usage | brief drafted 01-12-2026 by a brief lane in the lead's cloud VM (slot 2), Opus 5.5 at high; build lane (early check) 02-12-2026 in the lead's cloud VM (worktree slot, Postgres 54333), Opus 5.5 at high; screens lane 02-12-2026, same VM, Opus 5.5 at high; fix round 02-12-2026, same VM, Opus 5.5 at high |
| State | fixes 02-12-2026 (the six findings of the review of 02-12-2026 fixed); for the re-check on another seat |
| Next step | once F4, J6 and D2 are on main: the lead takes main in and adds `expo-file-system` to `apps/field` (the owner's yes, 01-12-2026), then the build lane |

## Brief
**The lead, 01-12-2026:** contacts, option (a): the job shows the customer's main phone as its last four digits and the Project Manager's name, and the engineer calls through the office; the full number is never on the phone (SECURITY §2 unchanged; the owner may choose (b) after the pilot). `expo-file-system` is added by the lead on this branch before the build lane opens, so build the copy-to-documents path of point 3. Point 13 stands as written.

Build [phase4 §8.4](../../03-roadmap-appendix/phase4.md#84-f3-field-jobs-in-the-app) with question 7 (a) (ADR 0012: the Expo development build, WatermelonDB, 5 days offline) and the Phase 3 design's question 7 (a) (arrival by `inventory.dispatch.write` holders, with a photo; Phase 4 adds `inventory.dispatch.arrive` for a field engineer's own job). Read BLUEPRINT §8.4 (materials arrived in the app with a photo; leftovers into a zero-value surplus pool), §8.5, §8.7 and §16 (the field app offline for days), PRD FLD-01 and FLD-02, and ADR 0012. Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands), and build on F2's engine as its comment in `packages/domain/src/sync/collections.ts` says: one entry per collection, its record in `@shakti/contracts` `sync-records.ts`.

**What this slice needs before it starts.** The design lists F2, J5, J6 and D2. F2 and J5 are on `main`. The build lane waits for these three queued slices to merge:
- **J6** (`feat/j6-qc-costs`): `checklists`, `qc_inspections`, the `qc_photo` purpose and `projects.qc.submit`, which the app's QC screen calls. J6 added no sync collection; F3 adds them (point 6).
- **D2** (`feat/d2-dispatch`): the `dispatch` machine in use, `app.dispatch_deliver()`, the `arrival_photo` purpose and the dispatch sheet. `arrive` is a new event beside D2's `deliver` (point 9).
- **F4** (`feat/f4-attendance-expenses`): the phone's photo pipeline (`addPhoto()`; a command waits in the outbox until its photo has an office file id; the upload steps kept on the photo), the mobile bearer on `/files/presign` and `/complete` (`apps/web/src/auth/bearer-or-session.ts`), and the store's schema version 2. F3 reuses all of them and does not fork any (point 4). The design does not list F4 as a need, but F4 is first in the merge queue and F3's photos depend on its pipeline.

Points the design leaves open, settled here:

1. **Who is on a visit is on the project (lead to confirm).** F2's working set and the `own` scope read `project_assignments` through `app.project_is_mine()`. J5's `schedule_slots_read` also lets in a visit's engineer or crew member who is not on the project. Such a person sees the visit but not its project, its steps, its site or its dispatch. Recommended: J5's `projects.slot.confirm`, and `.move` to another engineer or crew, add the visit's engineer, or each member of its crew, to `project_assignments` in the same transaction when they are not on it already. Nobody is removed on a cancel; the Project Manager removes people as today. `app.project_is_mine()` stays the single `own` predicate, unchanged. If J9 has merged first, its effects on `.confirm` (the `visit_booked` message) stay as they are. The alternative is to widen `app.project_is_mine()` to "has a confirmed visit". That changes J1's predicate everywhere it is read, so it is not recommended.

2. **Today and the visits:**
   - Add the `schedule_slots` collection that the design gave J5 and that J5 did not build (lead to confirm). It holds the person's own visits (their engineer, their crew, or a project they are on, under `schedule_slots_read`), `confirmed` and `done` only. A `proposed` visit is not yet a booking (PRJ-04), so it never reaches the phone.
   - The window runs from the end of the visit, at most `WORKSHOP_DEFAULTS.field.finishedProjectDays` back, to its start, at most `WORKSHOP_DEFAULTS.field.visitDaysAhead` ahead. `visitDaysAhead` is new: 14, a named default under PROJ-4, so that at least the 5 offline days are covered (lead to confirm).
   - The record: `projectId`, `milestoneId`, `engineerId` or `crewId`, `startsAt`, `endsAt`, `travelMin`, `state` and `doneAt`. Conflict rule `state`. The phone may push `projects.slot.done` (J5's command, the person on the visit).
   - The app's Today shows the day's visits in time order, each with its project, customer, village and step, then the person's other live jobs. It replaces F1's empty Today, keeps F1's offline notice, and leaves F4's tabs as they are.

3. **The job:**
   - The screen shows the project's number, state and steps (J1's `projects.milestone.complete` is already pushable), its visits, the site (village, tehsil, district, PIN and map point from F2's `customer_sites`) and the customer's name.
   - **Contacts (lead to confirm; the full number is the owner's question):**
     - F2's offline store holds no phone number or address line (SECURITY §2). A Field Engineer reads no customer row, only the name and place through `app.project_customers()`.
     - Recommended: the job also shows the customer's main phone as its last four digits, the way the web's lists show it, through an extension of `app.project_customers()` (or a definer beside it) for a caller who reads the project. It also shows the Project Manager's name. The full number is never stored on the phone.
     - Dialling the customer from the app needs the full number, which changes SECURITY §2's rule for the offline store. **For the owner:** (a) keep the last four digits, and the engineer calls through the office (recommended until the pilot); (b) a Call button that fetches the number online at the tap, audited, never stored, and does nothing offline; (c) the full number offline on the engineer's own jobs.
   - **Navigation is F5's** (§9.2). F3 leaves a place for F5's button on the job screen and builds no link to the maps app (lead to confirm).

4. **Photos, with their place and time (FLD-01):**
   - Every photo F3 takes (survey, QC, arrival, signature) goes through F4's pipeline: it is kept on the phone, then uploaded in the foreground before the command that names it is sent. F4's substitution of a photo's local id must also reach a photo id inside a QC answer's list (`QcAnswerValueSchema`'s array). Extend F4's mechanism where it names only top-level fields.
   - **Place and time (lead to confirm):** store them once, on the file. `files` gains nullable `captured_at`, `captured_lat`, `captured_lng` and `captured_accuracy_m`. They are set by `files.upload.begin` from optional upload fields (`UPLOAD_FIELDS`, API §3.2a), accepted only for the field photo purposes (`survey_photo`, `qc_photo`, `arrival_photo`, `signature`, and F4's two if F4's owner agrees), and they are the phone's own reading. Every DTO that shows such a photo carries them, and the web shows them beside each photo it opens: F3's own screens, plus one line each in J6's QC tab and D2's arrival photo.
   - DATABASE's planned `survey_photos.geo` and `taken_at` become these file columns, and DATABASE is amended. A photo with no position (location off, no fix) is still kept, with its time and "no position" said plainly.
   - **`expo-file-system`** (the owner's yes, 01-12-2026; STATUS's follow-up "after F4"): F3 quadruples the photos kept in the camera's cache. Recommended: the lead adds `expo-file-system` to `apps/field` on this branch before the build lane opens (the builder installs nothing). F3 then copies each photo into the app's document folder when it is taken, and deletes the copy once `complete` has answered, for F4's photos too. Without it, F3 uses F4's pipeline as it is and the follow-up stays open (lead to confirm).

5. **Surveys** (`surveys`, `survey_photos`; DATABASE §6.6's planned rows):
   - **The fields (lead to confirm):** the survey's answers are the sizing inputs of the project's kind, which the code already defines: `PumpSizingInputs` for `farmer_pumps`, and `RooftopSizingInputs` for `residential_rooftop` and `commercial_epc`. Each field is optional until the survey is submitted, and there is one free-text `remarks` (masked by the runner like any typed text). The client's own survey list (checklist answers, item 01: roof dimensions, roof type, condition, shade, feasibility, proposed capacity, remarks) is a Received answer. It is applied in a client-answers slice of its own (CL1), not here, so nothing is invented. Validate the answers with a strict contract per kind.
   - **Table `surveys`:** `entity_id`, `project_id` (composite key; one survey per project, `surveys_project_unique`), `engineer_id` (who started it), `answers_json`, `field_changed_at` (per field, kept by a trigger as F2 does for `customer_sites`), `state`, `submitted_at`, `submitted_by`. Row security goes through the project: read with `projects.read`, written with `projects.write` at `own` scope through `app.project_is_mine()`, and never by an agent.
   - **A small `survey` machine** (`open` → `submitted`; lead to confirm: no reopen in Phase 4) in `MACHINES_IN_USE`, with its spec in `docs/state-machines/`.
   - **Commands:**
     - `projects.survey.save` creates the survey on its client UUIDv7 id or edits it while it is open. It merges per field under the row's lock exactly as `crm.site.upsert` does: the phone names in `editedAt` each field the person changed, with the time, clamped to the server's time on receipt. A field the office changed later stays, and is named in `newerOnServer` and the conflict's `fields`.
     - `projects.survey.submit` checks that every field of the kind is answered (`survey_incomplete`, naming the fields that are missing).
     - `projects.survey.photo.add` and `.remove` (open only) attach the person's own ready `survey_photo` file, with an optional `requirement_code`.
     - Each command is audited with no answer value, idempotent by its key, and has its denied, wrong-company and happy-path tests.
   - **Site photos and J3's requirement (lead to confirm):** J3's standard and PM Surya Ghar `survey` steps need `site_photos` (mandatory). A Field Engineer cannot file a customer document, because J3's `own` scope for documents is the customer's owner. Recommended: a survey photo tagged `requirement_code = 'site_photos'` meets that requirement. `app.documents_missing()` is redefined from `main`'s latest with one clause, tested both ways, and the photos stay `survey_photo` files (a roof or a borewell is no identity paper, so it is not masked). A tag naming any other requirement is refused (`survey_photo_requirement`). The alternative is to leave `site_photos` to the Project Manager's upload on the web, as today.
   - **Sync:** `surveys` (conflict rule `fields` for `save`, `state` for `submit`) and `survey_photos` (rule `state`; a photo of a submitted survey answers `state_changed`).

6. **Checklists and QC (J6's tables and commands):** add the `checklists` and `qc_inspections` collections that the design gave J6 and that J6 left for F2's registry (lead to confirm).
   - `checklists`: the newest version for each company, segment and step of the projects in the working set, under `checklists`' own read.
   - `qc_inspections`: the inspections of the working set's projects, with their answers and photo ids.
   - The app shows each step's checklist (yes/no, number with its bounds, text, and one to five photos per photo item) and pushes J6's `projects.qc.submit` as it stands. A newer checklist answers J6's `qc_checklist_changed`, which shows in Changes to check with a plain sentence. Sign-off stays on the web with `projects.qc.signoff`; the app shows the inspection's state and a turn-down's reason. No change to J6's tables, policies or commands.

7. **The customer's signature at handover (lead to confirm):**
   - **Table `project_signatures`:** `entity_id`, `project_id`, `milestone_id` (the project's `handover` step), `file_id` (purpose `signature`, a PNG, as `withUploadRules` already requires), `signer_name` (up to 120 characters, masked by the runner), `recorded_by` and `created_at`. It is append-only: a new signature replaces the old one for display, and both are kept. Read with the project; inserted with `projects.write` at `own` scope; no agent.
   - **The command** is `projects.handover.sign`, pushed under the `project_milestones` collection.
   - Whether the handover step then needs a signature to complete is J11's call (it owns handover). F3 adds no guard to J1's step.
   - **Drawing it with no new package (lead to confirm):** strokes are drawn with plain React Native (a `PanResponder`, each segment a thin View), and kept as points. On Accept they are drawn into a greyscale bitmap and encoded as a PNG by a small pure encoder in `apps/field`: stored deflate blocks, CRC-32 and Adler-32, unit-tested by decoding its output with Node's `zlib` in jest. That takes nothing outside question 12's package list. The alternative is the owner's yes to `react-native-svg` and `react-native-view-shot` (question 12: any other package asks first).
   - `UPLOAD_LIMITS` gains `signature` (PNG, 1 MB). The `signature` purpose gets its readers and writers in `FILE_PURPOSE_RULES` and `app.file_purpose_grant()`: write `projects.write:own`, read `projects.read`. `survey_photo` gets the same.

8. **Material on the job: the `material_issues` collection**, as §14 says ("a view over the ledger's issues to the engineer's dispatches"):
   - **The record:** one per delivery dispatch of an order whose project is in the working set, in `in_transit` or `delivered`. It carries the challan number, the state, `departedAt`, `deliveredAt`, the vehicle number and the driver's name (no driver phone), and the lines issued (item SKU, name, unit and quantity, summed from the ledger's `issue` movements for the dispatch) with their serial numbers. It never carries a value, a rate, a cost or a hub's stock.
   - **The read:** a security-definer function (`app.job_dispatches(project ids)`), or a view over one, for a caller who holds `inventory.stock.read` or `inventory.dispatch.arrive` and reads the project through `app.project_is_mine()`. D2's `dispatches_read` and its children's policies stay unchanged, so an engineer still reads no dispatch row directly. This answers H1's open note: an engineer reads the stock of their own job's dispatch, never a hub's.
   - The conflict rule is `state`.

9. **Arrival: `inventory.dispatch.arrive`** (Phase 3 question 7; phase4 §4):
   - **The permission:** catalogue, seed and SECURITY §3.2 row. Executive `all`; GM, Inventory Manager and Project Manager `entity`; Field Engineer `own`; Accounts and every agent none. `own` is a delivery whose order's project the caller reads through `app.project_is_mine()`.
   - **The machine:** a new event `arrive` on `dispatch`, from `in_transit` to `delivered`, by `inventory.dispatch.arrive`. Its guard is the arrival photo, and it has `deliver`'s effects (`advance_order`) and emits `inventory.dispatch.delivered` (ids and state only).
   - **The command:** `inventory.dispatch.arrive`, people only, takes the dispatch and the caller's own ready `arrival_photo`.
   - **The definer:** `app.dispatch_arrive(dispatch, photo)` checks the grant and the own-scope rule, and refuses a transfer or a collection (`dispatch_arrive_delivery_only`) and a dispatch not in transit. It then runs the same body as `app.dispatch_deliver()`.
   - **D2's deliver body:** move it into one private function both definers call, rebuilt from `main`'s latest `app.dispatch_deliver()`. The office's `deliver` must behave exactly as before; D2's suite passes unchanged.
   - **The photo's upload rule:** `arrival_photo`'s write rule becomes `inventory.dispatch.arrive:own`. Every holder of `inventory.dispatch.write` also holds `arrive` at `entity` or wider (§4's table), so no one loses the upload. `app.file_purpose_grant()` and `files_purpose_check` carry every purpose of `main`'s latest: D2's `arrival_photo` and `challan_pdf`, J6's `qc_photo`, F4's `attendance_selfie` and `expense_receipt`, FN1's, U2's and J3's. D2's restrictive `files_dispatch_people` still keeps agents and voice sessions out.
   - **Sync:** pushed under `material_issues`. If the office delivered first, the answer is `state_changed` with the server's record. A replay changes nothing and moves no order a second time.
   - **Out of scope (lead to confirm):** the project's `dispatch` step is not completed automatically on arrival; the engineer or the office marks it.

10. **Leftovers wait for R2 (lead to confirm):**
    - The design records leftovers "into R2's surplus pool with `project_id`". R2 (Phase 3, wave 4) has not started, so `surplus_pool` does not exist.
    - Recommended: F3 builds no leftovers, and no stand-in table that R2 would have to absorb.
    - R2's brief takes `surplus_pool.project_id` (projects exist now) and the own-scope command the engineer holds. The app's Leftovers screen is a small follow-on slice after both R2 and F3 merge, with `stock_short` (F2's rule, which matches `stock_insufficient` and `reservation_stock_short`) as its conflict.
    - If R2 has merged before this build lane opens, the lead adds leftovers here instead.

11. **The web (lead to confirm):**
    - The project page gains a Survey tab: the answers, the photos with their place and time, the submit time and who submitted. It is one line in J1's `PROJECT_TABS`, shown to whoever reads the project, and read-only on the web in Phase 4.
    - The Steps tab shows the handover signature (who signed, when, the place, and Open signature) beside the handover step.
    - D2's dispatch sheet names who recorded the arrival when it was recorded in the app.
    - No new menu entry. The project page's budget in `js-budget.json` is raised only as measured, which is a checks change that needs the owner's `checks-ok`.

12. **The app's store and screens:**
    - WatermelonDB's schema version 3, with a migration from F4's version 2. It adds `schedule_slots`, `checklists`, `qc_inspections`, `surveys`, `survey_photos`, `material_issues` and `project_signatures` (the phone's own, until sent).
    - The screens: Today; Job; Survey (answers per field, photos, Submit); Checklist (per step with a checklist); Material (each dispatch, Record arrival with the photo); Signature (the pad, the signer's name, Accept).
    - Code under `apps/field/src/jobs/`, routes under `apps/field/app/`, copy in `apps/field/messages/en.json` under the copy lint. Each pushed refusal F3 adds gets its sentence under `conflicts.refused.*`, and F2's `describe.ts` gets the new commands' names.
    - Nothing is discarded unseen: every refusal goes to Changes to check (F2's rule).

13. **What the cloud runs, and what goes to the owner's phone check** (device builds cannot run in a seat):
    - **CI's Field app native build** (`ci.yml` job `android`; not a required check; it runs when `apps/field` or the lockfile changes): `expo prebuild` and Gradle `assembleDebug` prove that the native modules compile and link (`expo-camera`, `expo-location`, and `expo-file-system` if added) and that the Android manifest is built from `app.json`. The APK is kept 7 days. The job does not run the app, and the debug APK loads its JavaScript from a development server.
    - **The app's jest tests** (`pnpm --filter @shakti/field test`, in CI's unit job) cover:
      - the screens with Testing Library and a stand-in camera and position (F4's `Capture` prop);
      - the PNG encoder;
      - F2's engine on LokiJS against `fake-office.ts`, taught every new collection and command;
      - **FLD-01's offline day for F3's tasks** (§13's F3 row): with no network, the engineer opens today's visit, fills and submits a survey with two photos, submits a checklist with a photo, records an arrival with its photo, takes the signature and marks the visit done. Back online, each command reaches the office once, in order, after its photos, with a lost answer in between. A replay sends nothing again.
      - two phones editing one survey, merging field by field.
    - **The web security suite** (`apps/web/tests/`, the real routes on Postgres) covers:
      - each new collection's pull: the person's own rows only, both pools, a cursor from another person refused;
      - each new pushable command applied, replayed and refused;
      - arrival by `own` scope only;
      - place and time stored at upload.

      Close F2's follow-up here (lead to confirm): the web suite checks that every record the routes answer for F3's collections parses against the contract records the app validates. This replaces the claim that "the app's engine against the real routes comes with F3", which a jest suite cannot reach.
    - **The owner's phone check** (after integration, from CI's APK, on an Android phone):
      - Sign in as a seeded Field Engineer with an assigned visit.
      - Turn on airplane mode. Walk Today, the job, a survey with two photos, a checklist with a photo, an arrival with its photo and the signature pad, and mark the visit done.
      - Turn the network back on. Check that Changes to check is empty, and that the web shows each record once, with each photo's place and time.
      - Also check the camera and location permission prompts, the signature's feel, and a photo taken with location off.

      The report lists these steps for the lead to hand to the owner. They are not a gate for the merge; they are recorded in §11's F1–F5 row.

**Early check (Tier B):** once the tables, the migrations, the definers, the machine's `arrive` event, the commands, the new sync collections and their tests are committed, write a short report and push `report: f3-field-jobs early check`, then stop. The tests to commit first:
- **Arrival:**
  - An assigned engineer records the arrival of an in-transit delivery with their own photo, by the command and by a direct definer call. The order moves to partly or wholly dispatched, and the serials go to the customer with their warranty.
  - The arrival is refused for: an engineer not on the project, another company, a transfer or a collection, a dispatch not in transit, someone else's photo, and every agent.
  - The office's `deliver` gives the same result as before.
- **The engineer's material:** the engineer reads their job's dispatches, lines and serials, with no value or cost and no hub's stock, and no other job's, on both pools.
- **Assignment on confirm:** confirming a visit puts its engineer or crew on the project.
- **Survey:**
  - Per-field merge on two devices, keeping an office edit with `field_newer_on_server`.
  - After submit, a save answers `state_changed`.
  - `survey_incomplete` names the missing fields.
  - The `site_photos` clause in `app.documents_missing()`, if point 5's recommendation stands.
- **Pull:** each new collection's scope; a proposed or cancelled visit never pulled.
- **Push:** each new command is applied once by its key, and a replay emits no second event.
- **Place and time:** stored at upload, returned with the photo, and refused for a purpose that is not a field photo.

Files owned: `surveys`, `survey_photos` and `project_signatures` and their migrations; the `files` capture columns; the `survey` machine and the `dispatch` machine's `arrive` event; `app.dispatch_arrive()`, `app.job_dispatches()` and the shared delivery body; the permission `inventory.dispatch.arrive`; `packages/domain/src/commands/projects/survey*.ts`, `handover-sign*.ts`, `packages/domain/src/commands/inventory/dispatch-arrive.ts` and their queries; the sync entries `schedule_slots`, `checklists`, `qc_inspections`, `surveys`, `survey_photos` and `material_issues`; the app's job screens (`apps/field/src/jobs/**`, Today, and their routes), the PNG encoder and the store's version 3; the project page's Survey tab and the signature line on its Steps tab.

Do not touch:
- D2's tables, its other definers and its screens, beyond the shared delivery body (point 9) and one line on the sheet;
- J6's tables, policies, commands and tabs, beyond one line in the QC tab for a photo's place and time;
- J5's board, conflict rules and finder, beyond the assignment on confirm (point 1);
- J9's booking tool and messages;
- F4's check-in and expense screens and its photo pipeline (extend it, do not fork it);
- F2's engine core (add entries only);
- R2's surplus pool and every leftover (point 10);
- F5's background uploads, push, navigation and version gate;
- J11's handover kit, warranty and any guard on the handover step;
- J8's DCR and loan guards;
- J3's documents, beyond the one clause of point 5.

Review checklist:
- Arrival only by `own` scope on every path: the command, a direct definer call, a push and an agent.
- No value, rate or cost reaches an engineer on any path: the dispatch read, the sync records, events, audit values or notices.
- The office's `deliver` is unchanged.
- The per-field survey merge never drops an office edit.
- Each pushed command runs once, so no order moves twice on a replay.
- Every photo has its place and time, or "no position" said.
- The phone's store holds no phone number beyond its last four digits and no address line.
- `app.file_purpose_grant()`, `files_purpose_check` and `app.documents_missing()` carry everything on `main`'s latest.
- Reader parity holds for every new read.
- The new collections run under the person's own row security.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 4 design](../../03-roadmap-appendix/phase4.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched (`@shakti/field`'s jest included);
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json` (the app's catalogue included);
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration. The app cannot be built or run on a seat either: point 13 says what CI and the owner's phone check cover.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: f3-field-jobs <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: f3-field-jobs blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0304 on 01-12-2026; F4's, J6's and D2's land before yours). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the merge queue of 01-12-2026, in order):**
- `f4-attendance-expenses`: attendance and expenses, the phone's photo pipeline and the store's version 2. **F3 waits for its merge.**
- `j6-qc-costs`: checklists, QC inspections, cost lines and the contractor vendor kind. **F3 waits for its merge.**
- `tc3-reconciliation`: payment reconciliation (Phase 5).
- `d2-dispatch`: dispatch, challans, the e-way bill gate, `app.dispatch_deliver()` and `arrival_photo`. **F3 waits for its merge.**
- `tc4-connector-updates`: the Tally connector's updates (Phase 5).
- `j9-visit-booking`: visit booking and the customer's messages. It builds on `projects.slot.confirm` as point 1 does, so carry its effect if it merges first.
- `hp1-help`: help and guides (Phase 7).
- `au1-autonomy`: agent autonomy (Phase 6), with the agent refusal sweep.
- `dp1-privacy-rights`: privacy rights (Phase 7). If it merges first, its erasure covers the signer's name and the signature.
- `j4-subsidy`: PM Surya Ghar and subsidy gates (the surya_ghar `survey` step reads the same `site_photos` clause).
- `j7-whatsapp-documents`: document collection on WhatsApp (it touches J3's documents too).
- `sr1-hardening`: SR1 part two (Phase 7).

Not started, and named above: R2 (leftovers, point 10), F5 (navigation, background uploads and push, after F3), J11 (handover, after D2) and J8 (DCR and loan gates on dispatch).

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json` (the web's and the app's), `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the sync collections registry, the file purposes' readers and writers, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 02-12-2026, early check (cloud VM worktree, Postgres 54333)

**Built** (the database, the domain and the sync layer; no screen yet):
- **Tables** (`packages/db/src/schema/field-jobs.ts`, migration `0341_f3_field_jobs`): `surveys` (one per project on the phone's id, `kind` pump or rooftop, `answers_json`, `field_changed_at`, the `survey` machine's `state`), `survey_photos` (the phone's id, a `survey_photo` file once, `requirement_code` only `site_photos`, removed and kept), `project_signatures` (append-only, on the `handover` step, a `signature` PNG, `signer_name` 1 to 120); `files.captured_at`, `captured_lat`, `captured_lng`, `captured_accuracy_m` with `files_captured_check` (added `NOT VALID`).
- **Row security, grants and definers** (`0342_f3_field_jobs_rls`, `0343_f3_field_jobs_guards`): the three tables read with the project on both pools, written by whoever writes the project, on a project in progress, by a person only (guards); `app.file_purpose_grant()` from 0337's text with `survey_photo` and `signature` (write `projects.write:own`, read `projects.read`) and `arrival_photo` written with `inventory.dispatch.arrive:own`; `files_purpose_check` unchanged (it already lists every purpose); the restrictive `files_signature_people`; `app.dispatch_deliver_apply()` (0308's delivery body, private), `app.dispatch_deliver()` (0308's checks, then the body), `app.dispatch_arrive()`; `app.job_dispatches()`; `app.project_contacts()`; `app.slot_assign_people()`; `app.documents_missing()` from 0293's text with the one `site_photos` clause.
- **Permission** `inventory.dispatch.arrive` (catalogue, scopes own/entity/all, seed, SECURITY §3.2 row, its label): Executive all; GM, Inventory Manager, Project Manager entity; Field Engineer own.
- **Machines:** `survey` (new, in `MACHINES_IN_USE`, `docs/state-machines/survey.md`); the `dispatch` machine's `arrive` (in transit to delivered, `inventory.dispatch.arrive`, the arrival photo, `advance_order`, emits `inventory.dispatch.delivered`).
- **Commands** (people only, each idempotent by its key, audited with no answer, position or signer): `projects.survey.save`, `.submit`, `projects.survey.photo.add`, `.remove` (`commands/projects/survey*.ts`), `projects.handover.sign` (`handover-sign.ts`), `inventory.dispatch.arrive` (`commands/inventory/dispatch-arrive.ts`); `projects.slot.confirm` and `.move` put a confirmed visit's engineer or crew on the project; `files.upload.begin` keeps a field photo's place and time. Query `readJobDispatches()` (`queries/inventory/job-dispatches.ts`).
- **Sync** (`packages/domain/src/sync/collections.ts`, records in `sync-records.ts`): `schedule_slots` (`ss1`, pushes `projects.slot.done`), `checklists` (`cl1`), `qc_inspections` (`qc1`, pushes `projects.qc.submit`), `surveys` (`sv1`, save by `fields`, submit by `state`), `survey_photos` (`sp1`), `material_issues` (`mi1`, pushes `inventory.dispatch.arrive`); `project_milestones` also pushes `projects.handover.sign`; the `projects` record gains `customerPhoneLast4` and `managerName` (code `pr2`). `WORKSHOP_DEFAULTS.field.visitDaysAhead` 14.
- **Copy:** the error sentences of every new reason, the Activity log's labels for the six commands and three fields, the survey's two states, the permission's label.
- **Documents:** DATABASE §6 rows for the three tables and the files columns; `docs/data` and `docs/state-machines` regenerated.

**Tests added:**
- `packages/domain/tests/commands/field-jobs.test.ts` (13, real Postgres): arrival by the assigned engineer (order dispatched, serial to the customer under warranty, one event, audit with states only), by a direct definer call, once per key; refused for an engineer not on the project, another company, an agent (command and definer), a Lead Converter, a dispatch not in transit, someone else's photo, a transfer (`dispatch_arrive_delivery_only`); the office's deliver as before; the engineer's material on both pools with no value or cost, no dispatch row read, none of another job's; a confirmed visit's engineer put on the project, a moved visit's new one too; the survey merged across two phones keeping the office's later edit (`newerOnServer`), `survey_edit_no_fields`, `survey_kind_mismatch`, `survey_incomplete` naming the missing fields, a save and a photo after submit refused; `site_photos` met by a tagged photo and not by an untagged or removed one, another tag and another's file refused; denied, wrong-company and agent cases of every survey command; the signature on the handover step, append-only, its file rules and denied cases; place and time kept at upload, refused for another purpose and by `files_captured_check`.
- `apps/web/tests/field-jobs.test.ts` (4, the real sync routes): each F3 collection's pull is the engineer's own rows only (a colleague and another company read none), a proposed, cancelled or too-far visit never, one checklist record per step at its newest version, every record parsed by `SYNC_RECORD_SCHEMAS`, no key naming a value, rate, cost or phone, the same on both pools, another person's cursor refused; the push of the survey, its photo, the visit done, the quality check and the signature applied, then replayed with nothing twice, two phones merged (`field_newer_on_server`), `survey_incomplete` rejected, a save and a photo removal after submit `state_changed`; the arrival refused to someone not on the job (`record_removed`), applied once and replayed with one event, and `state_changed` when the office delivered first; place and time stored through `presignUpload()` and refused for a selfie.
- Updated: the machine fixtures (`survey`, `arrive`), the conflict rules, the purposes, the workshop defaults, the agent refusal sweep (six inputs), the testing lists, the role × company matrix (three tables, two file purposes), the matrix fixture, `NARROWER`, `enum-sync` (five checks), the files suite (writers, readers, people-only), the reader's definers, reader parity, the data-docs check (R2's planned pool replaces the surveys example).

**Checks** (each through the lock):
- `pnpm typecheck`: 12 of 12 tasks successful.
- `pnpm exec eslint --max-warnings 0` on `packages/contracts`, `packages/db`, `packages/domain`, `apps/web/src`, `apps/web/tests`: clean.
- Unit: domain 3,559 passed (138 files); contracts 349 passed; web 1,317 passed, 1 skipped; db 198 passed.
- `pnpm copy-lint`: clean. `pnpm format:check`: clean.
- `pnpm test:security`: db 2,777 passed (87 files); domain 2,088 of 2,088 after reader parity took `readJobDispatches` (rerun alone, 8 passed); web 599 passed, 2 skipped (53 files), run alone after the domain stop.
- Not run at this stage: `pnpm build`, `js-budget`, journeys, the field app's jest (nothing in `apps/field` changed yet), `EXPLAIN` evidence (comes with the screens' reads and the sync spike).

**Decisions the brief did not settle:**
1. The contacts are a definer beside `app.project_customers()`, `app.project_contacts()` (the owner contact's primary number's last four digits and the Project Manager's name), so J1's function and its readers stay as they are.
2. The assignment on confirm is a definer, `app.slot_assign_people()`, checking `projects.schedule.write:entity`, so a scheduler adds the people whatever their `projects.write`; only a confirmed visit adds (a proposed one moved adds nobody); the audit row names the people added (`assigneeIds`).
3. A project has one survey: a save finds it by project, whatever id the phone gave (two phones that started it offline write the same survey; the answer carries the server's id). Answers are set, never cleared, in Phase 4. An edit of an existing survey naming no field is refused (`survey_edit_no_fields`, as F2 refuses a site edit); starting one with none is allowed.
4. The survey is read under the project's lock, not its own: a submitted survey cannot be locked under its update policy, and every survey command locks the project first.
5. A removed survey photo is kept and marked, so the phone receives the removal as a change rather than a full pull.
6. The place and time travel as `capture { at, lat, lng, accuracyM }` in `UPLOAD_FIELDS`, for F3's four purposes only (F4's selfie and receipt are left out: the check-in already keeps its place, and F4's owner gave no answer); the accuracy is kept in whole metres.
7. A signature is read by people only (`files_signature_people`), since the Orchestrator holds `projects.read`.
8. Two small additions to F2's engine: a pushed command may name its own conflict rule (`SyncCommandSpec.conflict`, used by `projects.survey.submit`), and the `fields` rule also answers `state_changed` for a refused transition (a survey submitted since).
9. The checklist record's id is one per company, segment and step (a UUIDv7 shape with a zero time, as a company's reference record), with the version's id in `checklistId`, so a new version replaces the old one on the phone without a full pull.
10. The visit window is the brief's; a visit leaving it makes the next round a full pull, as a finished project does (at most about once a day for an engineer with daily visits). The alternative, keeping every visit of the working set's projects, is the lead's call.
11. `material_issues` calls `app.job_dispatches()` only for a person holding one of its grants (a lateral guard), so a Lead Converter's pull still works.
12. The arrival command reads the dispatch through `app.job_dispatches()` for the engineer and through D2's own read for a holder of the grant for the company; `app.dispatch_arrive()` also refuses a request that is not a person's; an arrival emits no `inventory.stock.moved` (a delivery posts nothing on arrival).
13. `0343_f3_field_jobs_guards` corrects the three guards of 0342 (they refused the table owner's own statements, which the fixtures need), because 0342 was already applied to this slot's database; the lead may fold it into 0342 when renumbering on a fresh database.

**Left for the screens lane:** the web's Survey tab, the signature line on the Steps tab, the place-and-time line in J6's QC tab and on D2's arrival photo, the arrival recorder on D2's sheet; the app's store version 3, screens, PNG encoder, copy-to-documents with `expo-file-system`, the photo id substitution inside a QC answer, `describe.ts` and `conflicts.refused.*`; the jest tests and FLD-01's offline day; the documents (API §3.2a, SECURITY §8, phase4 §8.4 Built, the workshop pack's `visitDaysAhead` line under PROJ-4); `EXPLAIN` evidence; journeys.

### 02-12-2026, done (lead's cloud VM, worktree slot, Postgres 54333, app 3033)

**Built in this lane** (on top of the early check, 07c457cd9):
- **The web:**
  - The project page's Survey tab (one line in `PROJECT_TABS`, read-only; `components/projects/survey-panel.tsx`): the answers in the sizing form's words, the remarks, the photos with their place and time (or "no position recorded"; "No place or time recorded" for one with no reading), "Counts as a site photo", Open photo for those the viewer reads, and who submitted it and when.
  - The handover signature beside the handover step (`handover-signature.tsx`, a `stepExtras` prop on J1's `MilestonesPanel`): who signed, when, who recorded it, its place and time, Open signature.
  - A photo's place and time under each photo in J6's QC tab (a context in `qc-panel.tsx`, the captures read by the page) and, on D2's sheet, "Arrival recorded in the field app by" with the photo's place and time (`dispatch-sheet.tsx`).
  - The reads `readProjectSurvey()`, `readHandoverSignature()`, `readPhotoCaptures()` and `readArrivalRecord()` (`packages/domain/src/queries/projects/field-records.ts`) with their contracts and the actions `apps/web/src/actions/field-jobs.ts`; the copy (`projects.survey`, `projects.signature`, `fieldPhotos`, two lines of `dispatch.sheet`); the namespaces sent to `/projects` and `/inventory`.
- **The app** (`apps/field`):
  - The store's version 3 (`schema.ts`, `migrations.ts`, `models.ts`): the six collections' tables, `project_signatures` (the phone's own), and a photo's accuracy; the engine taught the six collections, the field photos' `capture` sent with `/files/presign`, the survey's save merged by field (`edited`), and a photo kept in the app's documents folder when taken and deleted once `complete` answered (`src/jobs/photo-files.ts` on `expo-file-system`, for F4's photos too; a drawn signature is written there directly).
  - The screens (`src/jobs/`, routes under `app/` and `app/job/`, hidden from the tabs): Today (the day's visits in time order with the project, customer, village and step, then the other live jobs; F1's offline notice kept), the job (the customer's phone as its last four digits, "To call the customer, ask the office", the Project Manager's name, the site's place and map point, the visits with Mark visit done, the steps with Mark done for the next one, and a comment marking where F5's navigation button goes), the survey, each step's checklist, the material with Record arrival, and the signature pad.
  - The PNG encoder (`png.ts`: greyscale, stored deflate blocks, CRC-32, Adler-32) and the pad (`PanResponder`, each segment a thin rotated View).
  - The photo id substitution: F4's `withPhotos()` replaces a local id wherever the input names it, inside a checklist answer's list included; proved by the offline day.
  - `describe.ts`: the eight new commands' titles, every new refusal's sentence under `conflicts.refused.*`, and the survey's fields beside the office's on a `field_newer_on_server`.
- **The journeys:** `apps/web/e2e/field-jobs.spec.ts` with its seed `e2e/setup/field-jobs.ts` (`FIELD_JOBS_JOURNEY` in `support/users.ts`, projects `JRN/PRJ/2098-99/0161`–`0163`).
- **The documents:** API §3.2 (the six collections) and §3.2a (`capture`), SECURITY §2 (the phone's last four digits) and a Field jobs block after J6's, DATABASE (four definers, the `site_photos` clause, the plans), the design's §8.4 Built record, the workshop pack's PROJ-4 line (`visitDaysAhead` 14).
- **A change to the early check's sync:** the `schedule_slots` source finds the person's own visits by their indexes first (engineer, crew, project), as `memberProjects()` does; the first version scanned the company's visits in the window under the policy (113 to 168 ms for the engineer).

**Tests** (added in this lane): app jest 85 in 19 files (new: `png.test.ts` 6, `offline-day.test.ts` 2, `job-screens.test.tsx` 7, `store.test.ts` 2); `field-jobs.test.ts` (domain) 14 (one added for the web's reads); reader parity takes the five new reads; the web's unit tests for the tab list; the journey 2 tests × 3 projects.

**Checks** (each through the lock):
- `pnpm typecheck`: every task successful. `pnpm lint` (whole repository, final): clean. `pnpm format:check`: clean. `pnpm copy-lint`: clean (both catalogues).
- `pnpm exec turbo run test --force`: 12 of 12 tasks successful (the app's jest 85 passed).
- `pnpm test:security`: db 2,776 of 2,777 with `alert-counts.test.ts` failing on `agent_configs_scope_unique` while other files ran beside it; rerun alone, 8 passed (a race between suite files, not F3's). domain 2,088 of 2,089 with reader parity missing the four web reads; after adding them, reader parity and `field-jobs.test.ts` rerun: 22 passed. web 599 passed, 2 skipped (53 files).
- `pnpm build`: successful. `pnpm --filter web js-budget`: every page within budget (104 pages); the project page 229.9 kB of 242, the dispatch sheet 218.9 of 228, so `js-budget.json` is unchanged.
- Journeys (`e2e:seed`, then `field-jobs.spec.ts`, `qc-costs.spec.ts` and `dispatch.spec.ts`): `field-jobs.spec.ts` passed in all three projects with axe. `qc-costs.spec.ts` and `dispatch.spec.ts` failed only on screenshots against the committed baselines (this VM's Chromium is not the Playwright image), and the dispatch journey's retry on its first run's dispatch. The pictures the run wrote were deleted, so no baseline is committed. The lead's prep makes the Linux baselines: `field-survey` and `field-signature` are new, and `qc-engineer` and `qc-waiting` change (the new Survey tab, and the place line under a QC photo).
- `EXPLAIN (ANALYZE)` (`tests/spike/sync-explain.ts`, now with a visit and a survey of each of 35,045 projects): every F3 collection's membership, full page and hour's changes ran in 0.3 to 20 ms for a Field Engineer on 12 projects and a Project Manager running 200 (visits 6 to 11 ms for the engineer after the fix above).
- `pnpm db:docs` and `machines:docs`: current.

**Decisions in this lane:**
1. The Survey tab reuses the sizing form's labels (`sizing.pump`, `sizing.rooftop`) rather than copying them.
2. Whether an arrival was recorded in the app is read from its photo: only the app sends a place and time, and both arrival paths take the recorder's own photo. No column was added to D2's tables.
3. A photo the viewer may not open (another engineer's, at `own` scope) shows no place and time and says "Taken by someone else".
4. A survey photo can be added once the survey has an answer saved (the office refuses a photo of a survey not started); the screen says so.
5. Today takes `offline` from its route, so the screen is testable outside the session provider.
6. The jest test types (`src/test/jest-globals.d.ts`) gain four matchers, and the setup mocks `expo-file-system` and `expo-crypto`'s `digest`.

**Unfinished or uncertain:**
- The app runs only in jest here: the native build is CI's `android` job, and the owner's phone check is below.
- `0343_f3_field_jobs_guards` stays its own migration, as the lead asked.
- The docs link check reports 10 problems, all in other slices' run files (line references), none from F3.

**For the owner's phone check** (after integration, from CI's APK, on an Android phone; recorded in §11's F1–F5 row, not a gate for the merge):
1. Sign in as a seeded Field Engineer with a visit booked for today.
2. Turn on airplane mode. On Today, open the visit's job; check the phone shows only the customer's last four digits and the Project Manager's name.
3. Fill the survey, save it, take two photos (one marked as a site photo) and submit it.
4. Fill a step's checklist with a photo and send it for sign-off.
5. Record an arrival with its photo, once with location turned off, to check it is kept with its time and "no position".
6. Take the customer's signature on the pad (check how it feels), type the name and accept.
7. Mark the visit done.
8. Turn the network back on. Check that Changes to check is empty, and that the web shows each record once with each photo's place and time (Survey tab, Steps tab, QC tab, the dispatch sheet).
9. Check the camera and location permission prompts.

### 02-12-2026, fixes (lead's cloud VM, worktree slot, Postgres 54333, app 3033)

From `6f6cb034e`; the six findings of the Review, as the lead's note for this lane decided them. Main was not taken in.

**The Review as it stands.** While this lane ran, the reviewer's seat pushed a second `review: f3-field-jobs done` (`7887bc0b5`, on `6f6cb034e`), and a merge `65c01d2a0` joined it to this lane's first commit; this lane took that merge by a fast-forward. `7887bc0b5` changes only this file: four lines under the Review, a **Run** paragraph with the reviewer's own counts (security suite db 2,777, domain 2,089, web 599 and 2 skipped; the app's jest 85, "these pass because of finding 1's fake office"). No finding is added or changed, and the merge brought in nothing beyond that file (its diff against this lane's commit is those four lines; the 30 files of its diff against `7887bc0b5` are this lane's own).

**Fixed:**
1. **(high) A field photo usable while its checks run.** F4's rule everywhere F3 names a file, so it is one rule: a file the caller uploaded whose upload completed and its checks have not refused (`status not in ('pending', 'rejected')`, 0318's policies and `assertOwnUpload()`).
   - Code: `UNUSABLE_UPLOAD_STATUSES` exported from F4's `files/own-upload.ts` (the set it already used), and used by `projects.survey.photo.add` (`survey-photos.ts`), `projects.handover.sign` (`handover-sign.ts`) and J6's `projects.qc.submit` (`qc-inspections.ts`, the one-line change the lead allowed).
   - Migration `0344_f3_field_jobs_fixes`: `survey_photos_insert` and `project_signatures_insert` take the rule (`alter policy`); `app.dispatch_arrive()` from 0342's text with the rule (D2's office `app.dispatch_deliver()` unchanged); `app.documents_missing()` from 0293's text with 0342's clause, every line kept, and the clause now joins the photo's file and skips one its checks refused or whose bytes were removed.
   - The fake office (`apps/field/src/test/fake-office.ts`) holds a file `pending`, `scanning`, `ready` or `rejected`, takes exactly what the real office takes (completed and not refused), and gains `checkFile()` (the checks pass or refuse a file) and `failNextPresign()`. The offline day passes unchanged in what it sends, and now says why its uploads are still `scanning` when applied.
2. **(medium) A survey's submit waits for its photos.** An outbox command may name the record it belongs to (`parentId`, a new `parent_id` column in the store's version 3, which is this slice's own and not shipped). `projects.survey.photo.add` and `.remove` name their survey. In `engine.ts`'s push, while such a command is in the outbox (its photo waiting, sent earlier and held, or waiting for the person on Changes to check), the survey's later commands wait; one sent in the current batch ends the round at the survey's next command, so the submit goes in the next round, after the photos' answers, and the outbox's order is kept.
3. **(medium) J6's and F3's own refusals reach the phone.** `SyncCommandSpec.refusals` names a command's `conflict` reasons that say something other than its record moving on; `answerFailure()` answers each as a refusal with its reason instead of `state_changed`, so the phone shows its sentence under `conflicts.refused.*`. Named: `projects.qc.submit` (`qc_project_not_active`, `qc_step_closed`, `qc_no_checklist`, `qc_checklist_changed`, `qc_already_submitted`), `projects.handover.sign` (`signature_project_not_active`, `signature_no_handover_step`), and the four survey commands (`survey_project_not_active`). A submitted survey still answers `state_changed`.
4. **(low) The phone's signature rows leave with their command.** `KEPT_UNTIL_SENT` in `engine.ts`: the `project_signatures` row naming the command's photo is removed when the office applies `projects.handover.sign`, or when the person discards it on Changes to check. The Signature screen's heading for them reads "Signatures waiting to be sent".
5. **(low) The visit's audit row writes the whole set.** `app.slot_assign_people()` (dropped and made again in 0344, the same body and grants) answers `{ before, after }`, the project's people sorted; `projects.slot.confirm` and `.move` audit `before: { assigneeIds }` and `after: { assigneeIds }` as J1's assign does, only when someone was added.
6. **(low) A journey for the arrival line.** `e2e/setup/field-jobs.ts` seeds, per project, a delivered dispatch of the journey's order (from the stock journeys' godown, its number the company's next) whose arrival photo has a place and time; `field-jobs.spec.ts` opens its sheet as the Inventory Manager, checks "Arrival recorded in the field app by" with "Taken … within 6 metres", runs axe and takes `field-arrival` (its number, times and challan masked). `FIELD_JOBS_JOURNEY.dispatchIds` in `support/users.ts`.

Copy: the app's four "was not ready" refusals now say the photo "could not be used" (a photo still being checked is no longer refused), in `apps/field/messages/en.json`. Documents: DATABASE (the three definers' rows, the two tables' file rule, 0344 cited), SECURITY's field jobs line, phase4's J6 line; `docs/data` regenerated.

**Tests added or changed:**
- `packages/domain/tests/commands/field-jobs.test.ts` 17 (was 14): an arrival with a file still being checked by the command and by a direct definer call, refused for one not uploaded or refused; a survey photo likewise, the insert policy refusing a direct statement with such a file and taking one being checked, and a site photo whose checks refuse it later no longer meeting `site_photos`; a signature likewise, the policy refusing a refused file; the visit's audit rows with the whole set before and after.
- `apps/web/tests/field-jobs.test.ts` 6 (was 4): through `presignUpload()`, the store and `completeUploadFor()` (each file left `scanning`), the survey photo, the quality check with its photo, the arrival and the signature applied in one push, and a signature whose file the checks refused later answered `signature_file`; a newer checklist published before the push answers `qc_checklist_changed` as a refusal, and a job put on hold answers `survey_project_not_active`, `signature_project_not_active` and `qc_project_not_active`.
- `packages/domain/src/sync/conflicts.test.ts`: a command's own refusal under `state` and `fields`.
- The app's jest 91 in 19 files (was 85): `offline-day.test.ts` 8 (was 2): the signature row gone once sent; a survey photo whose presign fails once, the submit sent alone after both photos joined; a photo gone from the phone holding the submit until the person lets it go; an arrival photo the checks refused (refused, shown with its sentence) and one they passed; a newer checklist shown as `qc_checklist_changed`; a refused signature leaving the phone once discarded. `store.test.ts`: the outbox's `parent_id`. Without `parentId` on the photo's command the two survey cases fail (checked).

**Checks** (each through the lock):
- `pnpm test:security` (migrated and seeded the fresh slot database itself): db 2,777 passed (87 files); domain 2,092 passed (142 files); web 601 passed, 2 skipped (53 files). No rerun was needed.
- `pnpm --filter @shakti/field test`: 91 passed (19 suites). Domain unit 3,559 passed (138 files); db unit 198 passed (16 files, the data-docs check included).
- `pnpm typecheck`: 12 of 12 tasks successful. `pnpm exec eslint --max-warnings 0` on `packages/domain`, `packages/db`, `apps/field`, `apps/web/e2e`, `apps/web/tests`: clean. `pnpm lint` (whole repository, final): clean. `pnpm copy-lint`: clean. `pnpm format:check`: clean. `pnpm db:docs` regenerated `docs/data` (committed); `machines:docs` current.
- `pnpm --filter web e2e:seed`: ran on the slot database; the three seeded deliveries are there (numbers 2 to 4, delivered, each arrival photo within 6 metres).
- Not run: the journeys (`field-jobs.spec.ts` with the new `field-arrival` test), `pnpm build` and `js-budget`. Another agent in this VM was running journeys with the browser, and nothing in the web's screens or bundles changed in this round. No picture was written or committed; `field-arrival` is a new baseline for the lead's prep.

**Decisions the note did not settle:**
1. `app.documents_missing()`'s clause also skips a photo whose file was removed (`deleted_at`), not only one refused: a photo with no bytes left meets nothing.
2. A record's dependants are named by the command (`parentId`) rather than found by the engine, so only the survey's photos hold it; a refused photo also holds a later save of the survey until the person has seen it, as a refused command holds its own record's.
3. The fake office's 5xx on presign answers `internal` with status 503, as the app's client reads an error envelope.
4. `app.slot_assign_people()` changes its return type, so 0344 drops and recreates it with 0342's grants; it answers null for a visit not confirmed, and the audit row is written only when someone was added.
5. The arrival journey's deliveries are delivered (never in D2's Ready view or its list picture), from the stock journeys' godown; their numbers move D2's journeys' later dispatch numbers by three, which D2's pictures already mask.

**For the lead at the prep:** 0344 is the fix round's own migration and may be folded into 0342 with 0343 (the end state is the same); DATABASE cites 0344 in three rows. J6's `projects.qc.submit` changed by its photos' rule and the comment above it, as the note allowed.

## Review

### 02-12-2026, slice reviewer (cloud VM, worktree `f3-field-jobs`, Postgres 54332), at d2743f4a2
Tier A review. One finding blocks the merge (1, high). The database side is sound: the arrival, the engineer's material read, the shared delivery body, the policies and guards, the definers and the per-field survey merge. The defect is where F3 meets F4's photo pipeline. F3's commands accept only a file whose checks have finished. The phone sends each command right after its photo's `complete`, while the file's checks are still running. The jest fake office hides this.

| # | Severity | Where | What is wrong, and the failure | Fix | Status |
|---|---|---|---|---|---|
| 1 | high | `packages/domain/src/commands/projects/survey-photos.ts:97`, `handover-sign.ts:72`, `0342_f3_field_jobs_rls.sql:130` (`survey_photos_insert`), `:196` (`project_signatures_insert`), `:443` (`app.dispatch_arrive()`); J6's `qc-inspections.ts:61`; the fake office `apps/field/src/test/fake-office.ts:253`, asserted by `offline-day.test.ts:277`; the web suite's `readyFile()` (`apps/web/tests/field-jobs.test.ts:287`) | F3's three commands, and J6's `projects.qc.submit`, require `files.status = 'ready'`. `files.upload.complete` leaves a file `scanning`, and only the `files.file.uploaded` worker, run later through the outbox and QStash, makes it `ready`. The phone sends each command in the same round, right after its photo's `complete`. F4 met the same timing by accepting any file whose upload completed (`assertOwnUpload()`, 0318's `f.status not in ('pending', 'rejected')`). F3 does not. The fake office counts `scanning` files as usable, and the offline day asserts every upload is still `scanning` when its command is applied, so the jest suite passes against a rule the real office does not have. The web suite inserts its files already `ready`. **Failure:** on a hosted environment, every survey photo (`survey_photo_file`), signature (`signature_file`), arrival (`arrival_photo_missing`) and checklist with a photo (`qc_photo_missing`) sent from the phone is refused. A refusal is not retried. On Changes to check, `resolve()` can only discard a refused command (`engine.ts:805`). Meanwhile the survey's submit, which names no photo, goes through. The result is a final survey with no photos and J3's `site_photos` still missing; a customer's signature that cannot be taken again once the customer has left; and an arrival that must be recorded again. FLD-01's offline day fails on its first sync. | Accept F4's rule (any file whose upload completed and was not refused) in the two commands, the two insert policies and `app.dispatch_arrive()`. Have the `site_photos` clause in `app.documents_missing()` skip a photo whose file was later refused. For `projects.qc.submit`, either the lead allows the same one-line change to J6's check, or F3 answers a photo still being checked as a retry-later refusal. Make the fake office refuse a `scanning` file wherever the real office does. Add a web-suite case that sends a command for a file left in `scanning` after `presignUpload()` and `complete`. | confirmed (code path read end to end; not run on a hosted stack) |
| 2 | medium | `apps/field/src/jobs/job-actions.ts:87`, `:110`; `apps/field/src/sync/engine.ts:604-622` | The engine holds back only the later commands of the same record when a photo cannot be uploaded yet (`waiting`, or `missing`). A survey photo's `photo.add` is keyed by the photo's id, but the survey's `submit` is keyed by the survey's id, so the submit does not wait for it. **Failure:** a presign that answers 5xx, or a failed upload of the bytes, leaves the site photo waiting. The submit is sent, and the survey is final (no reopen in Phase 4). The photo's `photo.add` then answers `state_changed`. The site photo never joins the survey, and the step's documents check stays short. Nothing on the phone can mend it. | Have `submitSurvey()` name the survey's photos not yet sent in `photos`, so it waits behind them. Alternatively, key `photo.add` and `photo.remove` by the survey's id. Add the case to the offline day: one survey photo whose presign fails once. | confirmed by reading; not reproduced |
| 3 | medium | `packages/domain/src/sync/collections.ts:584` (`qc_inspections`, rule `state`); `apps/field/src/jobs/job-actions.ts:157`; `apps/field/src/sync/describe.ts:66` | J6's refusals of `projects.qc.submit` carry code `conflict` (`qc_checklist_changed`, `qc_step_closed`, `qc_no_checklist`, `qc_already_submitted`). Under the collection's rule `state`, `answerFailure()` turns each into `state_changed`, and the server record is null, because the command's record id is the step's, not an inspection's. The `conflicts.refused.qc_*` sentences F3 added for these reasons are never reached. The same holds for `survey_project_not_active`, `signature_project_not_active` and `signature_no_handover_step`. **Failure:** when the office publishes a newer checklist, the engineer reads "Someone at the office moved this on before your change arrived" and has nothing to compare. Point 6 of the brief asks for a plain sentence saying the checklist changed. No test covers it. | Let each command keep its own reason: give `projects.qc.submit` a rule that answers a refusal with its reason (`SyncCommandSpec.conflict`, which F3 already added). Do the same for the signature and the survey's project-state refusals. Add a web-suite case that publishes a new version before the push. | confirmed |
| 4 | low | `apps/field/src/jobs/job-actions.ts:280-286`; no delete path | The phone's own `project_signatures` rows (the signer's name, the project, the time) are never removed. Point 12 of the brief says they are kept "until sent". **Failure:** customers' names pile up in the phone's store for as long as the app is installed, outside the working set's clean-up. | Remove the row once `projects.handover.sign` is applied, as the engine already deletes the PNG's copy. | confirmed |
| 5 | low | `packages/domain/src/commands/projects/schedule-slots.ts:59` | The audit row of a visit's people records `after: { assigneeIds: added }` with no `before`. J1's assign writes the whole set before and after. **Failure:** the project's Activity log reads as if the project's people were now only the ones just added. | Either write the whole set before and after, or use a key of its own (for example `assigneesAdded`) with its label in `en.json`. | confirmed |
| 6 | low | `apps/web/src/components/dispatch/dispatch-sheet.tsx` (the `arrivalInApp` line); `apps/web/e2e/` | D2's sheet shows "Arrival recorded in the field app by", with the photo's place and time, only for an arrival photo that has a capture. No journey seeds such an arrival: `dispatch.spec.ts` records its arrival on the web. **Failure:** the new line has no axe check and no screenshot in light, dark or phone width. The lead's note asks for the arrival line to be checked with axe. | Seed one arrival recorded in the app (an `arrival_photo` with `captured_*`) in `e2e/setup/field-jobs.ts`, and open its sheet in `field-jobs.spec.ts` with `expectNoAxeViolations()` and a snapshot. | confirmed |

**0343 at the prep:** fold it into 0342. Neither migration has reached a hosted database. J7 took 0341 to 0344 on `main`, so F3's three migrations move to 0345 to 0347, and every slot database applies them fresh anyway. 0343 exists only to correct 0342's three guard bodies on the builder's slot database. With the fold, 0342 carries 0343's text for `app.surveys_guard()`, `app.survey_photos_guard()` and `app.project_signatures_guard()`, and 0343's SQL, snapshot and journal entry are deleted. The end state is identical, and the correction stays safe: with no caller set, every insert and update policy still refuses a request role, because each compares the row's author with `app.user_id()`. DATABASE's rows cite 0341 and 0342 by number; renumber them with the migrations.

**Checked and found sound:**
- **The arrival on every path:**
  - The command is `peopleOnly` and in the agent refusal sweep.
  - `app.dispatch_arrive()` checks the grant and `app.request_is_person()` in its body. At `own` scope it requires a delivery whose order's project passes `app.project_is_mine()`. It refuses a transfer or a collection, a dispatch not in transit (under `app.dispatch_for_change()`'s lock on the order and the dispatch), and a photo that is not the caller's own. It sets `search_path ''`; execute is revoked from `public`, `readonly_reporter` and `app_reader`.
  - A replay changes nothing. When the office delivered first, the answer is `state_changed`, and the order moves once.
- **The office's `deliver` is unchanged:** `app.dispatch_deliver_apply()` is 0308's body, line for line (diffed). It is revoked from every request role. `app.dispatch_deliver()` keeps 0308's checks.
- **No value or cost reaches an engineer:** `app.job_dispatches()` returns no value, rate, cost, driver's phone or hub stock, and filters by the request's companies and `app.project_is_mine()`. The arrival's audit and event carry ids and states only. Cost permissions are untouched.
- **Data isolation:** the three tables are on `ENTITY_SCOPED_TABLES`, with a matrix rule and a fixture row per company. They are read through the project on both pools, have `FORCE ROW LEVEL SECURITY`, and deny when no company is set. Writes are held by column grants and the guards. A signature is append-only. `files_signature_people` keeps agents, the platform and voice sessions off the PNG.
- **The redefinitions match `main`'s latest:** `app.file_purpose_grant()` against 0337 (only F3's three lines differ). `app.documents_missing()` against 0293 (only the `site_photos` clause differs; J4's 0340 calls it and does not redefine it). `files_purpose_check` is untouched. J7's 0341 to 0344 and RP1a redefine none of them.
- **The per-field survey merge:** it runs under the project's `for update` lock. The stamps are rebuilt by a trigger from `old`, so no statement writes them. A field someone else changed after the phone's edit is kept and named, with the phone's time capped at the server's. A save after submit answers `state_changed`.
- **Contacts and identity:**
  - `app.project_contacts()` returns only `right(e164, 4)` and the manager's name, and the record's contract allows exactly four digits.
  - The phone stores no address line or full number.
  - Remarks and the signer's name pass the runner's identity masking. The audit rows carry field names, never values, positions or signer names.
- **Place and time:** stored at upload for the four field purposes only (in the contract and in `files_captured_check`), and shown only with a file the viewer reads.
- **The web layer:** the four reads go through `executeQuery()` with names, and the client components import only types from `@shakti/contracts`. No new menu entry. Every string is in `en.json`.
- **Performance:** the visits source now finds a person's visits through their own indexes first, and DATABASE records the plan evidence.

**Not checked here:** the journeys (no sign-in on a seat; `field-jobs.spec.ts` was read and covers the Survey tab and the signature line with axe in all three projects); the Linux screenshot baselines, which do not exist yet (`field-survey` and `field-signature` are new; `qc-engineer` and `qc-waiting` change), so no layout was looked at; `pnpm build` and `js-budget`; the Android build and the owner's phone check.

**Run (slot database 54332, through the lock):**
- `pnpm test:security` (it migrates and seeds first): db 2,777 passed (87 files); domain 2,089 passed (142 files), with `field-jobs.test.ts` 14 passed; web 599 passed and 2 skipped (53 files), with `field-jobs.test.ts` 4 passed.
- `pnpm --filter @shakti/field test`: 85 passed (19 suites). These pass because of finding 1's fake office.

### 02-12-2026, slice reviewer, re-check (cloud VM, worktree `f3-field-jobs`, Postgres 54332), at f838b363c
I re-checked the fix round (6bd4c10e8, 0f2c4c6bf, cfaa41a6b, b9d84e943) against the six findings of 6f6cb034e and 7887bc0b5. **All six are fixed, each as the review asked, and each has a test that fails without its fix. Nothing new at medium or above. Nothing blocks the merge.**

| # | Was | Now | Test that fails without the fix |
|---|---|---|---|
| 1 | high | **Fixed.** Every check now uses F4's rule, `f.status not in ('pending', 'rejected')`, and nothing looser: <br>• `projects.survey.photo.add`, `projects.handover.sign` and J6's `projects.qc.submit`, through the shared `UNUSABLE_UPLOAD_STATUSES` (exported from `own-upload.ts`, which F4's `assertOwnUpload()` also uses); <br>• `0344_f3_field_jobs_fixes.sql`'s `alter policy` on `survey_photos_insert` and `project_signatures_insert`; <br>• `app.dispatch_arrive()`, whose diff against 0342 is that one line. <br>No ready-only check is left on an F3 or J6 path, in code or migrations. <br>**`app.documents_missing()`:** diffed against `main`'s latest definition (0293; J4 and J7 do not redefine it), every line is kept. The only change is the `site_photos` clause, which now joins `files` and skips a photo whose file is `pending`, `rejected` or deleted. <br>**The fake office** now models `pending`, `scanning`, `ready` and `rejected`, and accepts what the real office accepts. | `apps/web/tests/field-jobs.test.ts`, "the F3 commands with a photo just uploaded": real `presignUpload()` and `completeUploadFor()`, with `scanning` asserted. The survey photo, checklist, arrival and signature are all applied, and a file later refused answers `signature_file`. Jest: "a photo the office's checks refused" (`checkFile` to `rejected`, then to `ready`). |
| 2 | medium | **Fixed.** `photo.add` and `photo.remove` carry `parentId` (the survey's id). While such a command is waiting for its upload, missing, held for the person, or sent in the same batch, the survey's later commands wait. A submit is never in a push with a photo of its survey. The phone store's version 3 (not yet released) gains `outbox.parent_id`. | "a survey whose photo cannot be uploaded at first": a presign that answers 503 once, and a photo lost on the phone. Without the hold, the submit would go before the first photo. |
| 3 | medium | **Fixed.** `SyncCommandSpec.refusals` keeps each command's own `conflict` refusals as rejections with their reason: J6's five, `signature_project_not_active` and `signature_no_handover_step`, and `survey_project_not_active` on the four survey commands. `answerFailure()` takes the list; any other `conflict` stays `state_changed`. | The web suite's "a newer checklist, and a job on hold" case; `conflicts.test.ts`; jest's "a checklist the office replaced" (the phone shows `conflicts.refused.qc_checklist_changed`). |
| 4 | low | **Fixed.** `KEPT_UNTIL_SENT` deletes the phone's signature row with its command, once it is applied or replayed, or once the person discards it. | Offline day: the signature row count goes from 1 to 0. "a signature the office refused" covers the discarded case. |
| 5 | low | **Fixed.** `app.slot_assign_people()` (dropped and remade in 0344, with execute revoked and granted as 0342 had it) now answers the project's whole set of people, before and after. The audit row records both, as J1's assign does, and nothing when nobody was added. | `field-jobs.test.ts` (domain), on confirm and on a move. |
| 6 | low | **Fixed.** The seed writes one app-recorded arrival per project (a `delivered` delivery whose `arrival_photo` carries `captured_*`). `field-jobs.spec.ts` opens its sheet as the Inventory Manager, checks the line and its place and time, runs `expectNoAxeViolations()`, and snaps `field-arrival` with the number, times and challan masked. | Journey (not run here; see below). I ran the seed itself on this slot's database: the three dispatches are made (`delivered`, numbers allocated as D2's max + 1, photo `ready` with its capture). |

**For the prep:**
- **The migrations:** 0343 is still separate. Folding it into 0342 remains my recommendation. 0344 can be folded the same way: it has reached no hosted database, so 0342 would take the two policies, the arrival definer, the J3 clause and `slot_assign_people()` in their final form, without the drop. Keeping 0344 is equally correct. Either way, F3's migrations move after J7's 0344, and DATABASE's citations (0341, 0342, 0344) move with them.
- **The new seed rows:** they add three delivered deliveries to company 1's dispatch list. `dispatch.spec.ts` snaps the Ready view only, but run it, and the stock journeys, on the prep's fresh database before trusting the baselines. `field-arrival` is a new baseline.
- **Next to the fixes:** the fix round also edited J6's Built line in `phase4.md` (J6's photo rule). The run file's state and the app's copy (`conflicts.refused.*_file`, "Signatures waiting to be sent") match the code.

**Run (slot database 54332, each through the lock):**
- `pnpm test:security`: db 2,777 passed (87 files); domain 2,092 passed (142 files), `field-jobs.test.ts` 17; web 601 passed and 2 skipped (53 files), `field-jobs.test.ts` 6.
- `pnpm --filter @shakti/field test`: 91 passed (19 suites).
- `pnpm --filter @shakti/domain test`: 3,559 passed (138 files).
- `pnpm --filter web e2e:seed`: finished ("18 roles and 3 projects ready").

**Not run:** the journeys (no sign-in on a seat), the Linux baselines (`field-survey`, `field-signature`, `field-arrival`, and the changed `qc-engineer` and `qc-waiting`), `pnpm build`, `js-budget` and the Android build.

## Integration

### 02-12-2026, cloud VM prep lane (worktree `f3-field-jobs`, Postgres 54333, app 3033): Integration prep
From `1ec49c30e`; `main` at `1ae04fd5a` (#362; J7, RP1a, the expense cursor fix and the lint and Chromium chores since F3's last merge base `dc34ceeb5`). FN6 had not merged, so nothing past J7's 0344.

**The fold** (`e72181917`, the lead's decision, before the merge): 0343 and 0344 folded into 0342, which takes the three guards (`app.user_id() is not null and not app.request_is_person()`), F4's photo rule in `survey_photos_insert`, `project_signatures_insert` and `app.dispatch_arrive()` (D2's office `app.dispatch_deliver()` keeps 0308's `ready`), J3's `site_photos` clause with its file join, and `app.slot_assign_people()` answering `{ before, after }` as `create or replace`, without the drop (0342 creates it). 0343's and 0344's SQL, snapshots and journal entries removed (their snapshots equal 0342's, `id` and `prevId` aside). DATABASE's three rows cite 0342 alone. Proved on the slot's empty database (no migration applied before): `pnpm db:migrate && pnpm db:seed`, then the db security suite 2,776 passed and 1 failed of 2,777 (87 files): `fail-closed.test.ts`'s `pin_codes ... empty entity scope`, which needs another file's pin code fixture to have run first on an empty database (no F3 line touches `pin_codes`); run alone straight after, it passed (340 of 340). The domain's `field-jobs.test.ts`, `schedule.test.ts` and `project-qc-costs.test.ts`: 61 passed.

**The merge** (`bb61b6022`, slice-integration §5): conflicts in the project page's `TAB_PANELS` (J7's Documents panel, then F3's comment on the steps), `client-namespaces.ts` (`/projects` takes both: J7's list is inside F3's), `audit.ts`'s code groups, `contract-values.ts` (imports and blocks), `projects.ts`'s `PROJECT_TABS` and `project-qc.test.ts` (tabs in order: milestones, survey, documents, subsidy, qc, costs), each by `merge-union.py` or by hand; `docs/data` and the migration meta taken from `main`, then regenerated. `pnpm install --offline --frozen-lockfile` stopped on `@expo/modules-macros-linux-x64` missing from the offline metadata cache (in the lockfile on `main`, the merge base and F3 alike), so `pnpm install --prefer-offline --frozen-lockfile` ran (nothing resolved anew, "Lockfile is up to date"). Then `node tools/integration/renumber-migrations.mjs origin/main e72181917`: **0341 to 0345 (`0345_f3_field_jobs`), 0342 to 0346 (`0346_f3_field_jobs_rls`)**, SQL verbatim, journal times 1796204689546 and 1796204705327 after J7's 1796170590880, snapshots chained (0345's `prevId` is 0344's `id`). `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` regenerated; `machines:docs` unchanged. DATABASE's F3 rows cite 0345 and 0346 (the three tables, `files.captured_*`, and five definer rows). Typecheck straight after: 12 of 12.

**Redefinitions checked against `main`'s latest** (each function's last definition in `main`'s migrations, diffed with 0346's):
- `app.documents_missing()`: `main`'s latest is J3's 0293 (J4's 0340 and J7's 0341 to 0344 do not redefine it). Every line kept; the only difference is the `site_photos` clause with its file join.
- `app.file_purpose_grant()`: `main`'s latest is J6's 0337 (J7 adds no file purpose and does not redefine it). Differences: `survey_photo` and `signature` (write `projects.write:own`, read `projects.read`), and `arrival_photo`'s write moving from `inventory.dispatch.write:entity` to `inventory.dispatch.arrive:own`, as the review read it.
- `app.dispatch_deliver()`: `main`'s latest is D2's 0308. Its checks are 0308's line for line (with `ready`), and its body is now a call to `app.dispatch_deliver_apply()`, whose body is 0308's with `v_d`, `p_id` and `v_actor` renamed to `p_d`, `p_d.id` and `p_actor` and nothing else (diffed whitespace-blind).
- J6's `projects.qc.submit` rule: `qc-inspections.ts` and F4's `own-upload.ts` are unchanged on `main` since the merge base, so F3's one-line change stands as reviewed.
- `app.platform_only_permissions()`: not touched by F3 (J7's 0342 stays the latest). `app.dispatch_deliver_apply()`, `app.dispatch_arrive()`, `app.job_dispatches()`, `app.project_contacts()`, `app.slot_assign_people()` and the three guards: F3's own, defined nowhere on `main`.
- Checks and keys: F3 adds `files_captured_check` and foreign keys on its three new tables only; it redefines no check and no key of `main`. Policies on `files`: F3's restrictive `files_signature_people` (only `purpose = 'signature'`) beside J7's permissive `files_document_intake_read`; neither names the other's purpose.
- Shared lists: no key twice in the web's or the app's `en.json` or the copy-lint config (parsed for duplicates); `CODE_GROUPS`, `PROJECT_TABS` and the namespaces hold each key once; the matrix fixture's offsets: F3's `0xf0` to `0xf4` and J7's `0xd0` to `0xd4` are used by no other row of the same table (`0xd0` and `0xd1` recur only for other tables' ids), and the role and company matrix passed in the security suite.

**`integrate.sh` in parts** (each through the lock, on a fresh Postgres on 54340, no e2e step):
- `install lint format copylint generated typecheck`: the first run failed only `format` (`project-qc.test.ts`, the merge's own resolution of the tab list); `prettier --write` on it (`5f1c4e4ef`, "style: Prettier on apps/web/src/screens/project-qc.test.ts"), then the part again: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`; typecheck 12 of 12.
- `unit`: `=== INTEGRATION PARTIAL (unit)`. 12 of 12 tasks: domain 3,597 (141 files), web 1,428 and 1 skipped (195 files), contracts 349, db 200 (the data-docs check included), tokens 146, ui 107, tally-connector 68 and 1 skipped, voice 49, voice-agent 23, copy-lint 17; the field app's jest 91 in 19 suites (again alone through the lock after the merge: 91 passed, 19 suites).
- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 2,798 passed (88 files); domain 2,180 passed (146 files); web 601 passed and 2 skipped (53 files); `db:verify` clean. No rerun needed.
- `audit build jsbudget gitleaks`: the first run failed only `jsbudget`: `/admin/activity` measured 243.0 kB against 243. F3 adds the survey states and survey field names to the Activity log's labels (`audit.ts`, `contract-values.ts`) and J7 its document intake states and review reasons, so the page is raised to 244 with that measure in the reason (`e7b8413af`). Then: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`; every page within its budget (107 pages); audit: only the already reviewed findings; gitleaks: no leaks in the branch's 34 commits.

**A merge break found by the phone pictures, and fixed** (`fix(web)`, `apps/web/src/app/(bos)/projects/[entityId]/[projectId]/page.tsx`): with F3's Survey beside J7's Documents, the project page has up to six tabs, and on a phone the bar was wider than the screen, so the page scrolled sideways (the first phone run's `subsidy-tab` was 431 px wide, `costs-tab` 413, and the subsidy return dialog 399 against 368). Neither side alone overflowed. The bar now wraps (`flex-wrap`), as the visit schedule's tab bar does; desktop is unchanged (all tabs on one line). Rebuilt, `js-budget` again within budget, and the phone baselines were made again from a fresh database; both desktop projects verified again on the rebuilt app.

**Journeys and Linux baselines** (`e2e:snap`, the Linux image, each run on a fresh slot database by `fresh-db.sh shakti-pg-f3-field-jobs 54333`, the whole set of journeys per project; every journey passed in every run, `dispatch.spec.ts` 4, `inventory.spec.ts` 5, `stock-counts.spec.ts` 3, `stock-valuation.spec.ts` 3 and `field-jobs.spec.ts` 3 per project among them, with the three seeded deliveries in company 1):

| Project | Update (`--update-snapshots=changed`) | Verify (no update) |
|---|---|---|
| desktop-light | 326 passed, 1 skipped; 10 changed, 3 new | 326 passed, 1 skipped, nothing changed; again on the rebuilt app: 326 passed, 1 skipped, nothing changed |
| desktop-dark | 310 passed, 17 skipped; 10 changed, 3 new | 310 passed, 17 skipped, nothing changed; again on the rebuilt app: 310 passed, 17 skipped, nothing changed |
| phone | after the tab fix: 310 passed, 17 skipped; 10 changed, 3 new | 310 passed, 17 skipped, nothing changed |

The skips are the journeys that run in one project only, and `documents.spec.ts`'s upload, which needs the OCR model (`OCR_LANG_PATH`) this server lacks.

**Every new or changed picture, opened and compared with its old one** (the same set in each project):
- New, F3's own (`field-jobs.spec.ts`): `field-survey` (the Survey tab, submitted, every pump answer, two site photos, the first counting as a site photo, place and time masked), `field-signature` (the handover step's signature line and Open signature), `field-arrival` (D2's sheet of a delivery with "Arrival recorded in the field app by Ravi Meena", its place and time masked). On the phone, the first site photo's Open photo sits under its text and the second's beside it, as the longer "Counts as a site photo" line wraps; F3's layout, left as it is.
- The Survey tab in the tab bar (F3's tab beside J7's Documents): `projects.spec.ts`'s `project-page` and `project-page-engineer`, `qc-costs.spec.ts`'s `costs-tab`, `qc-engineer` and `qc-waiting`, `subsidy.spec.ts`'s `subsidy-tab`; on the phone each also takes the bar's second row. `qc-waiting` also shows F3's "No place or time recorded" beside the inspection photo's Open photo.
- `roles.spec.ts`'s `roles`: the permission counts of the roles granted F3's `inventory.dispatch.arrive` (for example 84 to 85, 47 to 48).
- `projects.spec.ts`'s `projects-engineer`: Ravi Meena's project list shows F3's three seeded journey projects (JRN/PRJ/2098-99/0161 to 0163, "Journey field survey customer") above the three it showed. F3's journey seed puts its rows where another journey's picture reads them; the numbers are the same on every fresh database, and the verify runs matched.
- `schedule.spec.ts`'s `schedule-visit-clash` and `visits.spec.ts`'s `visit-book-from-free-times`: the dialog's words and fields are unchanged; it sits 1 px higher and the masks of the board behind it, at its right edge, now run its whole height, as F3's seeded journey projects change what lies under it (no word or field in the dialog moves).

The pictures went up in three commits made before their verify runs (`bbbf508b1` desktop-light, `99ba8d9aa` desktop-dark, `a0db14541` phone), and the commit "test(e2e): f3-field-jobs's Linux baselines" marks them verified.

**For the lead:**
- The branch is prepped at the commit of this entry: `main` `1ae04fd5a` in, F3's migrations 0345 and 0346, every `integrate.sh` part PARTIAL with no failed step, every project's baselines made and verified.
- `pnpm install --offline` cannot run in this VM (the offline metadata cache lacks `@expo/modules-macros-linux-x64`); `integrate.sh`'s install step falls back to the online install, so its part passed.
- On an empty database the db suite's `fail-closed.test.ts` (`pin_codes`, empty entity scope) depends on another file's pin code fixture running first; it failed once on the slot's empty database and passed alone and in `integrate.sh`'s suite. Not F3's, and noise of the same kind as the known `alert-counts.test.ts` one.
- `projects-engineer` now shows F3's three journey projects; they are deterministic, but a later slice that seeds projects for Ravi Meena moves this picture again.

### 03-12-2026, cloud VM prep lane (worktree `f3-field-jobs`, Postgres 54331, app 3031): Integration prep, ahead-prepped on VC1
On the scratch branch `prep/f3-field-jobs`, made from `feat/f3-field-jobs` at `3633861c8` (the prep of 02-12-2026, the premerge commit). The lead's note for the lane: ahead-prep on VC1's head (D4); AG1, J10 and J8 (also ahead-prepped on VC1, from 0353) merge first, and the lead renumbers and re-checks after each.

**The two merges** (slice-integration §5, its ahead-prep paragraph):
- `d39ec4949` takes `main` at `fbc80351c` (#367; #363 the expense cursor, #352 the menu slice, #364 HR2 since the prep of 02-12-2026). Conflicts: `contract-values.ts`'s imports, `enum-sync.test.ts`'s imports and the machine registry's list, each by `merge-union.py` (both sides kept); `en.json` by `merge-json.py` (no key changed on both sides); `docs/data`, `docs/state-machines/readme.md`, the migration meta (0345 and 0346 were HR2's and F3's alike) and eleven pictures from `main`, regenerated or remade later.
- `f82238cb2` takes VC1's head `origin/feat/vc1-voice-command` at `fba3bb18b` (VC1's migrations 0349 to 0352). Conflicts: `en.json` by `merge-json.py` (none changed on both sides) and the machine registry's list by `merge-union.py`.
- No `.sql` was taken by hand: the renumbering writes F3's migrations from the premerge commit.

**The migrations.** `pnpm install --offline --frozen-lockfile` ran ("Lockfile is up to date"), then `node tools/integration/renumber-migrations.mjs origin/feat/vc1-voice-command 3633861c8`: **0345 to 0353 (`0353_f3_field_jobs`), 0346 to 0354 (`0354_f3_field_jobs_rls`)**. Their SQL is the premerge commit's, byte for byte, with 0343 and 0344 still folded into 0342 (now 0354) as at the prep of 02-12-2026; nothing was folded or split again. Journal times 1796215105589 and 1796215106589, after VC1's 0352 at 1796215104589. Snapshots chained (0353's `prevId` is 0352's `id`, 0354's is 0353's). No stale `03xx_f3_*` file was left, since the script removes every file past the base's last. `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` and `machines:docs` regenerated (`survey.md` beside VC1's `voice-command.md`). DATABASE's F3 citations moved: the three tables and `files.captured_*` to 0353, and the five definer rows to 0354 (`app.documents_missing()` reads "0289, 0354"). Typecheck straight after the merge: 12 of 12.

**Redefinitions checked** (each function's last definition outside F3's migrations, diffed with 0354's, whitespace-blind; HR2's 0345 to 0348 and VC1's 0349 to 0352 searched for every name F3 defines):
- `app.documents_missing()`: the latest outside F3 is still J3's 0293; HR2 and VC1 do not redefine it. Every line of 0293 is kept; the only difference is the `site_photos` clause, which skips a photo whose file is `pending`, `rejected` or deleted (the refused-photo clause).
- `app.file_purpose_grant()`: the latest outside F3 is still J6's 0337 (HR2 and VC1 add no file purpose). Differences: `survey_photo` and `signature` (write `projects.write:own`, read `projects.read`), and `arrival_photo`'s write moving from `inventory.dispatch.write:entity` to `inventory.dispatch.arrive:own`, as reviewed.
- D2's dispatch definers: `app.dispatch_deliver()`'s latest is still 0308; its checks are 0308's line for line, and its body is a call to `app.dispatch_deliver_apply()`, whose body from the `update public.dispatches` on is 0308's with `p_d`, `p_d.id` and `p_actor` read as `v_d`, `p_id` and `v_actor` (diffed: identical).
- J6's `projects.qc.submit` photo rule (F4's upload rule, `UNUSABLE_UPLOAD_STATUSES` from `own-upload.ts`): neither `main` nor VC1 changed `qc-inspections.ts` or `own-upload.ts` since the prep of 02-12-2026.
- `app.platform_only_permissions()`: F3 does not redefine it (J7's 0342 stays the latest), nor do HR2 and VC1.
- Checks, keys and policies: F3 alters only `files` (`captured_*`, `files_captured_check`, the restrictive `files_signature_people`) and its own three tables. HR2 and VC1 alter only `attendance_events`, `attendance_event_reviews`, `regularisations`, `voice_commands` and `voice_sessions`, add no file purpose and no policy on `files`; no function, check or key is defined on both sides.
- Shared lists: no key twice in the web's or the app's `en.json`, the copy-lint config or `js-budget.json` (parsed for duplicate keys); the command registry, the seeded permissions and the event catalogue hold no name twice beyond the repeats `main` and VC1 already have (F3's `inventory.dispatch.arrive` appears once as a key and once in its scope list); the machine registry lists `surveyMachine`, `voiceCommandMachine` and `regularisationMachine` once each; the matrix fixture's offsets: F3's `0xf0` to `0xf4` (with `0xf2` and `0xf4` again only as its own file references) and VC1's `0xa9` and `0xaa` are used by no other row.
- `js-budget.json`: F3's one raise of a shared page (`/admin/activity` 243 to 244, `e7b8413af`) is dropped (`e7f4b7b9b`) now that the menu slice took the menu out of the shared JavaScript; the `jsbudget` step below judges it.

**A merge break found by the lint, and fixed** (`83778d5b3`, `fix(domain)`). The first run of part 1 failed only `lint`: the part `packages/domain/src` of `tools/lint/run.mjs` ran out of its 6 GB heap (6.4 GB resident, "JavaScript heap out of memory", on two runs). VC1's head and its three other preps pass the same part, and F3 alone passed it on `main` (the prep of 02-12-2026). Linted part by part and file by file with the peak resident memory sampled, every other part fits (1.3 to 4.3 GB) and the one file that does not is `packages/domain/src/command/unmasked-fields.test.ts`. A probe of one line, `Object.values(commands)`, ran out alone (with `Object.keys` 1.5 GB): inferred, the values are the union of every command's own type, and with F3's commands beside VC1's the type-aware rules outgrow the heap on it (`tsc` copes). The test now reads the registry as `Object.values<AnyCommand>(commands)` (what `getCommand()` returns); its 90 cases are unchanged and pass, and the domain source part peaks at 2.8 GB. `tools/lint/run.mjs` is unchanged.

**`integrate.sh` in parts** (each through the lock, on its fresh Postgres on 54340, no e2e step; `urls_not_on_54340=0` in each):
- `install lint format copylint generated typecheck`: after the fix, `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0; no Prettier finding; typecheck 12 of 12.
- `unit`: `=== INTEGRATION PARTIAL (unit)`; 12 of 12 tasks, 0 cached: domain 3,696 (143 files), web 1,468 and 1 skipped (199 files), contracts 355, db 201, tokens 146, ui 107, tally-connector 68 and 1 skipped, voice 51, voice-agent 36, copy-lint 17; the field app's jest 91 in 19 suites.
- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 2,836 passed (90 files); domain 2,227 passed (149 files); web 601 passed and 2 skipped (53 files); `db:verify`: "every migration is applied as it is on disk". No rerun needed.
- `audit build jsbudget gitleaks`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Audit: only the five moderate advisories already reviewed. Build passed. `js-budget`: "Every page is within its budget (110 pages)", `/admin/activity` 236.2 kB against 243 without F3's raise, the project page 224.1 kB against 235; F3 has no page of its own in the budget. Gitleaks: no leaks in the branch's 74 commits.

**Journeys and Linux baselines** (`e2e:snap`, the Linux image, each run on a fresh slot database by `fresh-db.sh shakti-pg-f3-field-jobs 54331`, the e2e seed migrating and seeding it; the whole set of journeys per project; every journey passed in every run, among them `dispatch.spec.ts`, `inventory.spec.ts`, `stock-counts.spec.ts`, `stock-valuation.spec.ts` and `field-jobs.spec.ts`, 18 cases per project, with F3's three seeded deliveries in company 1):

| Project | Update (`--update-snapshots=changed`) | Verify (no update) |
|---|---|---|
| desktop-light | 332 passed, 1 skipped; 7 changed, none new | 332 passed, 1 skipped, nothing changed |
| desktop-dark | 316 passed, 17 skipped; 7 changed, none new | 316 passed, 17 skipped, nothing changed |
| phone | 316 passed, 17 skipped; 1 changed, none new | 316 passed, 17 skipped, nothing changed |

The skips are the journeys that run in one project only, and `documents.spec.ts`'s upload, which needs the OCR model this server lacks.

**Every changed picture, opened and compared with its committed version** (a difference box per picture, and the region side by side). Each is one the merge took from `main`, or one of F3's own whose menu moved; F3's other pictures (`project-page`, `costs-tab`, `qc-waiting`, `field-signature`, `schedule-visit-clash`, `visit-book-from-free-times`, and every phone picture but `roles`) stand as F3 made them, since neither `main` nor VC1 changed them, and the comparison's 300-pixel allowance would have caught any change.
- The Survey tab beside Documents in the project tab bar (`main`'s pictures lacked it): `project-page-engineer`, `qc-engineer` and `subsidy-tab`, light and dark; nothing else moves.
- `roles` (light, dark and phone): the counts of the roles granted F3's `inventory.dispatch.arrive` go up by one over `main`'s (which HR2 had already moved), for example 85 to 86, 48 to 49, 23 to 24, 26 to 27, 12 to 13.
- `projects-engineer` (light and dark): Ravi Meena's list shows F3's three seeded journey projects (JRN/PRJ/2098-99/0161 to 0163, "Journey field survey customer") above the three `main`'s picture shows, as at the prep of 02-12-2026.
- `field-survey` and `field-arrival` (light and dark), F3's own: only the menu's mask runs 34 px further down (the Project Manager's and the Inventory Manager's menus are longer on `main`, with the menu slice and HR2's entry); the Survey tab, the photos and the arrival line are as reviewed.

**For the lead:**
- The prep's commits on `prep/f3-field-jobs`: `d39ec4949` (merge of `main` `fbc80351c`), `f82238cb2` (merge of VC1's head `fba3bb18b`, the migrations at 0353 and 0354), `e7f4b7b9b` (the Activity log's raise dropped), `83778d5b3` (the lint fix), `874756796` (the baselines), and this entry. The tree at the baselines commit is `deaed65b4fc3896a109e03bb07d5c481373539a8`; the tree at this entry's commit is given in the lane's report.
- 0343 and 0344 stay folded into 0342 (now 0354), as the lead decided at the prep of 02-12-2026; nothing was folded again.
- When AG1, J10 and J8 merge first (each from 0353), F3's two migrations move again after the last of theirs; the renumbering then runs against `main` with `3633861c8` as the premerge commit, and DATABASE's eight F3 citations (0353 for the tables and `files.captured_*`, 0354 for the definers) move with them. Re-check `app.documents_missing()`, `app.file_purpose_grant()` and `app.dispatch_deliver()` against whatever those three slices add.
- The lint fix is in a test file only; a later slice that iterates `Object.values(commands)` under the type-aware rules in the domain package can meet the same heap limit (`apps/web`'s `errors-catalogue.test.ts` and `audit.test.ts` do it today and fit).
- `pnpm install --offline --frozen-lockfile` ran in this VM this time.

### 04-12-2026, cloud VM prep lane (worktree `f3-ahead`, Postgres 54331, app 3031): Integration prep, ahead-prepped on FN6
On the scratch branch `prep/f3-field-jobs` at `1f6f969b2` (the VC1 ahead-prep, the premerge commit, saved in `f3-ahead-premerge.sha`). The lead's note for the lane: the morning's chain AG1 (#372) → FN6 → F3; take in `main` and then FN6's prep head, F3's migrations after FN6's 0363.

**The merges** (slice-integration §5, its ahead-prep paragraph):
- `061ce8ba7` takes `main` at `42c7617c0` (#371; J10, HR3, J8 and #370 since VC1). Conflicts: `client-namespaces.ts`'s `/projects` list by hand (J10's `discomPacks` beside F3's `fieldPhotos` and `sizing`); `audit.ts`, `contract-values.test.ts`, `projects/index.ts`, `schema/index.ts`, the command registry, `files/limits.ts`, the machine registry, the matrix fixture, `enum-sync.test.ts`, `role-entity-matrix.test.ts` and `purposes.test.ts` by `merge-union.py` (both sides kept, every hunk read); `files.test.ts` by hand (F3's `arrival_photo` at `inventory.dispatch.arrive:own`, `survey_photo`, `signature`, and J10's `discom_pack_pdf`); `en.json` by `merge-json.py` (no key changed on both sides); `unmasked-fields.test.ts` is `main`'s (#368's narrow view; F3 added no example line, so its own `AnyCommand` fix is dropped); DATABASE by hand (J8's dispatch row with F3's three definer rows after it, J10's `discom_packs` row with F3's three tables in place of the planned rows); `docs/data`, `docs/state-machines/readme.md`, the migration meta and twelve pictures from `main`, regenerated or remade later.
- `560d12088` takes FN6's prep head `origin/prep/fn6-job-costing` at `28ad17c70` (`main` + AG1's head + FN6; AG1's 0360 and 0361, FN6's 0362 and 0363). Conflicts: the journeys' seed by `merge-union.py` (F3's field job journeys, then FN6's job cost journeys, the same three people), `en.json` by `merge-json.py` (none on both sides), and the three `costs-tab` pictures from FN6.
- FN6's head moved twice while the lane ran, each time taken in by a merge commit before the journeys it touched: `f78db88af` takes `ada28bdc2` (FN6's desktop-dark and phone baselines, pictures only) and `c03c61fb6` takes `1ff5422de` (FN6's report and its `/leads` document budget at 52 kB). Neither changed code or a migration; the checks below stand on them, and the journeys ran after the first.

**The migrations.** `pnpm install --offline --frozen-lockfile` ("Lockfile is up to date"), then `node tools/integration/renumber-migrations.mjs origin/prep/fn6-job-costing 1f6f969b2`: **0353 to 0364 (`0364_f3_field_jobs`), 0354 to 0365 (`0365_f3_field_jobs_rls`)**. Their SQL is the premerge commit's byte for byte (compared), 0343 and 0344 still folded in. Journal times 1796218367184 and 1796218368184, after FN6's 0363 at 1796218366184; snapshots chained (0364's `prevId` is 0363's `id`, 0365's is 0364's). `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` and `machines:docs` regenerated. DATABASE's nine F3 citations moved: the three tables and `files.captured_*` to 0364, the five definer rows to 0365 (`app.documents_missing()` reads "0289, 0365"). Typecheck straight after: 12 of 12.

**Redefinitions checked** (each function F3 defines, searched in every migration outside F3's, the latest diffed with 0365's, whitespace-blind):
- `app.file_purpose_grant()`: **a clash the merge did not show, fixed** (`c364a0d4b`, `fix(db)`). J10's 0354 redefined it with `discom_pack_pdf` (`files.process:entity`, the render worker); F3's redefinition, written from J6's 0337, dropped it. 0365 now carries J10's line; against 0354 the only differences are F3's own (`arrival_photo` write at `inventory.dispatch.arrive:own`, `survey_photo` and `signature` written at `projects.write:own` and read with `projects.read`). The domain mirror (`purposes.ts`, from `main`) and its comparison in the suites pass.
- `app.documents_missing()`: the latest outside F3 is still J3's 0293; every line kept, the one difference F3's refused-photo `site_photos` clause.
- D2's dispatch definers: `app.dispatch_deliver()`'s latest outside F3 is still 0308; its checks are 0308's and its body calls `app.dispatch_deliver_apply()`, whose body from `update public.dispatches` on is 0308's with `p_d`, `p_d.id` and `p_actor` read as `v_d`, `p_id` and `v_actor` (normalised and compared: identical). J8's 0359 redefines `app.dispatch_depart()`, `app.dispatch_gate()`, `app.dcr_dispatch_stamp()` and its DCR functions; F3 defines none of them, so arrival keeps them all.
- J6's `projects.qc.submit` photo rule (F4's upload rule): neither `main` nor FN6 changed `qc-inspections.ts` or `own-upload.ts` since `1f6f969b2`.
- `app.platform_only_permissions()`: F3 does not redefine it (HR3's and FN6's definitions stand).
- Checks, keys and policies: F3 alters only `files` (`captured_*`, `files_captured_check`, the restrictive `files_signature_people`) and its own three tables; J10 redefines `files_purpose_check` (F3 does not touch it) and adds the permissive `files_discom_pack_read`; HR3, J8, AG1 and FN6 add nothing on `files` or F3's tables, and grant nothing on `files`. Of the 58 functions J10, HR3, J8, AG1 and FN6 define, only `app.file_purpose_grant()` (J10) is one of F3's 12, the clash above.
- Shared lists: no key twice in the web's or the app's `en.json`, the copy-lint config (arrays too) or `js-budget.json`; no command twice in the registry, no machine twice in the machine registry; no journey user key twice. The matrix fixture: F3's `0xf0` to `0xf4` are also HR3's incentive rows' offsets, in other tables (`incentive_rules`, `_slabs`, `_closes`, `incentive_accruals`), so no id is used twice in one table; F3's two files (`0xf2`, `0xf4`) are the only files at those offsets. The journeys' id prefixes (`e2f3`, FN6's `e2f6`) and project numbers (`0161` to `0163`, FN6's `0901`) are distinct.
- `js-budget.json`: F3 raises no page (identical to FN6's head); F3 has no page of its own in the budget.

**`integrate.sh` in parts** (each through the lock, on its fresh Postgres on 54340, no e2e step; `urls_not_on_54340=0` in each):
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0 (the lint fits with `main`'s #368); no Prettier finding.
- `unit`: `=== INTEGRATION PARTIAL (unit)`; 12 of 12 tasks, 0 cached: domain 3,813 (150 files), web 1,489 and 1 skipped (202 files), contracts 355, db 203, tokens 146, ui 107, tally-connector 68 and 1 skipped, voice 51, voice-agent 36, copy-lint 17; the field app's jest 91 in 19 suites.
- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 2,995 passed (94 files); domain 2,334 passed (154 files); web 610 passed and 2 skipped (55 files); `db:verify`: "every migration is applied as it is on disk". No rerun needed.
- `audit build jsbudget gitleaks`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Audit: the five moderate advisories already reviewed. Build passed. `js-budget`: "Every page is within its budget (114 pages)" (`/admin/activity` 236.4 kB against 243, `/projects` 227.5 against 239, the project page 225.6 against 235). Gitleaks: no leaks in the branch's 106 commits. After FN6's budget commit came in, `scripts/js-budget.test.ts` passed again (14) and Prettier found `js-budget.json` clean.

**Journeys and Linux baselines** (`e2e:snap`, the Linux image, each run on a fresh slot database by `fresh-db.sh shakti-pg-f3-ahead 54331`, the e2e seed migrating and seeding it; the whole set per project):

| Project | Update (`--update-snapshots=changed`) | Verify (no update) |
|---|---|---|
| desktop-light | 355 passed, 1 skipped, 1 failed (below); 8 changed, none new | first 355 passed, 1 skipped, 1 failed (the same), nothing changed; after FN6's budget, `leads.spec.ts` alone 29 passed, then the full set again on a fresh database: 356 passed, 1 skipped, nothing changed |
| desktop-dark | 338 passed, 18 skipped, 1 failed (the same); 8 changed, none new | 339 passed, 18 skipped, nothing changed |
| phone | 339 passed, 18 skipped; 2 changed, none new; `roles` remade with `--update-snapshots=all --grep "the roles, and a change undone on one role"` (its change was under the allowance) | 339 passed, 18 skipped, nothing changed |

The one failure: `leads.spec.ts` "the leads list sends only the words its screen uses, within its weight (WEB-1)", "/leads sends 51.0 kB of HTML (gzip), over its document budget of 51 kB", on both tries. F3's sentences beside J10's, HR3's, J8's and FN6's tipped it; this lane's own raise was refused by the permission check, and FN6's prep then raised the budget to 52 kB itself (`1ff5422de`, measured 51.3 kB there), which `c03c61fb6` took in; the journey passed after it. The skips are the journeys that run in one project only, and `documents.spec.ts`'s upload, which needs the OCR model this server lacks.

**Every changed picture, opened and compared with its committed version** (a difference box per picture, and the region side by side):
- The Survey tab beside Documents in the project tab bar (`main`'s and FN6's pictures lacked it): `project-page-engineer`, `qc-engineer`, `subsidy-tab` and FN6's `costs-tab`, light and dark; on phone `subsidy-tab` and `costs-tab`, where the tab bar now wraps to a second line (each page 21 px longer).
- `roles` (light, dark and phone): the roles granted F3's `inventory.dispatch.arrive` count one more than `main`'s: 86 to 87, 49 to 50, 24 to 25, 27 to 28, 13 to 14.
- `projects-engineer` (light and dark): Ravi Meena's list shows F3's three seeded journey projects (JRN/PRJ/2098-99/0161 to 0163, "Journey field survey customer") above the three `main`'s picture shows.
- `field-survey` and `field-arrival` (light and dark), F3's own: only the menu's mask runs 34 px further down (the menus are longer on `main` with J10's, HR3's and J8's entries).

**For the lead:**
- The prep's commits on `prep/f3-field-jobs`: `061ce8ba7` (merge of `main` `42c7617c0`), `560d12088` (merge of FN6's prep head `28ad17c70`, the migrations at 0364 and 0365), `c364a0d4b` (the `discom_pack_pdf` fix), `f78db88af` and `c03c61fb6` (FN6's head again at `ada28bdc2` and `1ff5422de`), `c7e815dd6`, `ea4cc371f` and `ce66ef0a2` (the desktop-light, desktop-dark and phone baselines), and this entry. The tree at the phone baselines' commit `ce66ef0a2` is `f88f6d5a7ac94232396e5ca8b6bf58a7382ac2a9`; this entry changes only the run file, and the tree at its commit is given in the lane's report.
- When FN6 merges, the renumbering runs against `main` with `1f6f969b2` as the premerge commit, so it writes 0365 without `c364a0d4b`'s line: take the scratch resolution (`git checkout prep/f3-field-jobs -- .`), which carries it, or put J10's `discom_pack_pdf` line back after the renumbering.
- The `/leads` document budget is FN6's (52 kB); this lane measured `/leads` at 51.0 kB on F3 with FN6, under it.
