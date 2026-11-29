# Lead handover (the lead writes this; seats ignore it)

Updated 28-11-2026 13:55 UTC by the lead of day 2 (fresh conversation from 13:45 UTC). Read this with `docs/10-status.md` and `docs/11-decisions.md` on `main` before acting. Everything below is pushed; nothing runs in the lead's VM.

## Merged on 28-11 (all CI-green on `main`; hosted steps done)
- **#300 J2 customer loans:** migrations 0243 to 0246.
- **#303 TC1 Tally connector, #304 the axe title wait, #305 the calling-hours fix:** no migrations.
- **#306 F1 field app foundation:** migrations 0247 to 0252. The first native Android build failed on AGP 9 (`BuildConfig` in WatermelonDB). It was fixed by the config plugin `apps/field/plugins/with-watermelondb-build-config.js`, after which the Android job passed.
- **#307 J1 projects:** migrations 0253 to 0259.
- **Dev and staging:** migrated through 0259, `db:verify` passed, `/api/v1/health` and `/health/ready` 200 on both (12:10 UTC).
- **#308 H2 merged** at 14:02 (migrations 0260 to 0262, `main` 2cd02a14). CI on `main` green; dev and staging migrated through 0262 (seeded, `db:verify` passed), both health routes 200 serving 2cd02a14 (14:18 UTC). Owner to create the QStash schedules `reservation-scan-dev` and `-staging` (`/api/v1/workers/reservations/scan`, `50 18 * * *`, retries 3, timeout 60; production's at the next release).
- **FN1's re-prep after H2 runs in the lead's VM** (worktree `/home/user/shakti-wt/fn1-proformas`, Postgres 54331): it ends `report: fn1-proformas prepped after h2`; migrations 0263 to 0268.
- **J5's packages:** the lead added `@dnd-kit/core` 6.3.1 and `maplibre-gl` 6.18.0 (question 12; 6.19 and 6.20 were under two weeks old) to `apps/web` on `feat/j5-scheduling` (`c0ff052c`).

## Owner decisions today (record in DECISIONS at end-session, with the documents PR)
- H3's question A (b): a counting-only permission `inventory.count.record` for the Store Manager, the Inventory Manager and the Executive. Question B (a): restrictive policies hide a live count's bins from holders of `inventory.count.record` without `inventory.stock.adjust`; nobody else is affected.
- "seats baselines: yes": seats' preps also run the whole journey set and make the Linux baselines. This amends the approved plan's §6 "seats do no browser work". The readme on `ops/seats` carries the prompt.
- Lead (engineering): the waiting-for-integration limit rises from 6 to 10 while seats run full preps.

## Seats now (`seats/seat-<n>.md`; check each branch's tip)
- **Seat 1** (max 2): reviews of J5 (127), F2 (128) and J6 (129), each waiting for its `done`.
- **Seat 2** (max 5): J5 continue (121); full preps of R3 (123), then U2 (124).
- **Seat 3** (max 5): HR1's full prep (115, baselines running at 14:00); J6 build (116, early check not yet); J3's full prep (126) after 115.
- **Seat 4** (max 2): F2 continue (122; the site merge check moved into `crm.site.upsert`'s transaction); TC2's full prep (125).
- **Seat 3** also: H3's full prep after H2 with C1 (lane 130), after 126.
- **Seat 3** also: J6 continue (131); the owner was asked whether Accounts gets a cost-only permission (J6 question 1).
- **Fix rounds (16:25):** J5 (132, seat 2), F2 (133, seat 4; re-check 135 on seat 1), J6 (134, seat 3). Triage at the end of each Review section.
- **17:50:** F2's re-check passed (finding 9, low, goes into F2's prep, lane 136 on seat 4); J6's fixes read and accepted, prep lane 137 on seat 2 after R3; J5's fix round still running (132). U2 prepped after J1 at 17:46 with H2 but not FN1.
- **18:35:** J5's fixes read and accepted; prep lane 138 on seat 2 after 123 and 137. R3's restart (123) had not committed by 18:30: if still nothing by 19:10, replace the lane.
- **19:10:** R3's lane 123 (seat 2) never restarted; replaced by lane 139 on seat 4 after F2's prep.
- **19:55:** F2 prepped on 055332d8 (migrations 0269, 0270; finding 9 fixed; phone's two catalogue pictures carry the 29-11 date: take `main`'s at the next merge). J6 and U2 are on their baselines.
- **20:35:** J6's prep blocked on its own phone Costs tab (Reverse off screen); second fix round 140 and prep 141 on seat 3. #310 green, waiting for `checks-ok`.
- **22:00:** J5's prep blocked on its own queue clash text; lane 138 taken off, second fix round 142 and prep 143 on seat 2. Seat 4 has pushed nothing since 19:31 (R3's lane 139 not started): owner asked to check it.
- **22:40:** seat 4 restarted by the owner (R3's lane 139 should start); seat 1 was idle: J6's prep moved there (lane 144, replacing seat 3's 141).
- **00:10:** seat 4 never started R3's lane 139 after its restart: R3 moves to the lead VM after U2; seat 4 gets H3's light re-take after HR1 (lane 145). H3 prepped after H2 at 23:44 on FN1's main (0269 to 0271, C1 in).
- **00:50:** J5 prepped after fixes 2 (00:23) and J6 prepped (00:21), both on HR1's main (migrations from 0272, like U2 and TC2); F2 prepped on FN1's main. Each needs a light re-take as the queue merges. Seat 4 works again (H3's re-take, lane 145). R3's prep runs in the lead VM.
- **02:15:** H3's re-take after HR1 (lane 145, seat 4) blocked on its review order; lane 145 taken off; fix round 146 and prep 147 on seat 2. R3's journeys running in the lead VM. #311 green, waiting for `checks-ok`.
- **02:55:** H3's fixes 3 read and accepted (the review ordered by bin code, SKU and serial number; `reservations_count_blind` matches the other three blind policies); its prep 147 follows on seat 2. R3's journeys passed desktop-light and desktop-dark (update and verify); phone running. J3's prep on HR1's main (0272 to 0274) is at its budget step on seat 3.
- **04:40:** the lead's container restarted; Docker came back after clearing a stale containerd pid (`rm /var/run/docker/containerd/containerd.pid`, then `ensure_docker` from `tools/integration/lib.sh`), and `shakti-postgres` was started again. Worktrees under `/home/user/shakti-wt` survived.
- **06:00:** J3 prepped after J1 (05:34; on HR1's main, migrations 0272 to 0274). FN3 briefed from `main` 680b67c1 (`feat/fn3-collections`), its build lane 148 on seat 3. J4 still needs J3 merged; TC3 and FN4 need TC2 merged. The last usage reading is from 13:45 on 28-11: until a new one, at most 2 agents per account.
- **06:50:** FN3's early check accepted (1 to 7; 8: app_user only; the partial index on payment_milestones in FN3's migration); continue lane 149 (seat 3), review lane 150 (seat 1).
- **08:50:** FN3 built and reviewed (H1 high: a ₹0 milestone stops the daily run; H2: carry U2's platform-only keys at the prep). Fix round 151 (seat 3), re-check 152 (seat 1).
- **09:40:** FN3's re-check: H1 fixed; new N1 (high, one word: `for update` in the facts definer, a deadlock otherwise) and N2 (low); second round 153 on seat 3, the lead reads the diff. Then FN3's prep (after TC2 merges, to save a re-take).
- **10:00:** F2's re-take after HR1 and U2 runs in the lead VM (worktree `/home/user/shakti-wt/f2-sync`, Postgres 54336), ends `report: f2-sync prepped after u2`; its PR merges itself on green (no checks file).
- **10:15:** FN3's fixes 2 accepted. The seats take U2's main into the queue in parallel so each final re-take is small: FN3's prep (154, seat 3), J5 (155, seat 2), J6 (156, seat 1), H3 (157, seat 4), J3 (158, seat 2 after 155). R3 stays in the lead VM after F2.
- The next lane id is **159**.
- A full prep ends with `report: <slug> prepped after j1`, the journeys run and the baselines committed. The lead then takes `main` again if it moved, renumbers, reruns what the change touches, and opens the pull request. When `js-budget.json` or another checks file changes, the owner adds `checks-ok`; a push that changes a checks file again takes the label off, so ask for it again.

## Integration queue, in order (each built, reviewed, fixed; all migrations renumber after `main`'s last)
1. **H2:** #308 open (prepped after J1 first, so it goes first). C1 is carried by H3, which merges after it.
2. **FN1:** #309 merged 16:43 (`main` 055332d8, migrations 0263 to 0268). CI on `main` green; dev and staging migrated through 0268 (seeded, `db:verify`), health 200 on both serving 055332d8 (17:00 UTC).
3. **HR1:** #310 merged ~22:05 (migrations 0269 to 0271; the catalogue date fix). CI on `main` green; dev and staging migrated through 0271 (seeded, `db:verify`), health 200 on both serving 680b67c1 (22:37 UTC). U2's light re-take after HR1 and TC2's (told to take HR1) run in the lead VM.
5a. **TC2:** re-prepped after U2 in the lead VM (`b754c963`; migrations 0281, 0282; `/price-master` 250, `/admin/integrations` 245). Needs `checks-ok`, so F2 (no checks file) goes first while the owner is away; TC2 then renumbers after F2 and opens its PR.
4. **R3:** prepped on HR1's main in the lead VM (migrations 0272 to 0275; `/admin/integrations` 244), journeys and baselines done (`213690b8`: 261 / 247 / 247 passed, update and verify). Waits for U2 (#311) and TC2, then a light re-take and its PR (needs `checks-ok`). Worktree `/home/user/shakti-wt/r3-warranty`, Postgres 54335 (stopped).
5. **TC2:** full prep queued (lane 125).
6. **U2:** #311 merged 07:50 on 29-11 (migrations 0272 to 0280; `checks-ok` by the owner). CI on `main` green; dev and staging migrated through 0280 (seeded, `db:verify`), health 200 on both serving ea57a87f (08:08 UTC). Owner to create `procurement-reorder-dev` and `-staging` (`/api/v1/workers/procurement/reorder`, `30 0 * * *`, retries 3, timeout 60). TC2's light re-take after U2 runs in the lead VM (ends `report: tc2-tally-ingest prepped after u2`, migrations 0281, 0282).
7. **J3:** full prep queued (lane 126) with its three J1 items (the FK to `projects`, `app.project_missing_documents()`, `app.file_purpose_grant()` from 0242 plus `customer_document`).
8. **H3:** prepped after fixes 3 on HR1's main (04:30, seat 2; migrations 0272 to 0274, C1 and the reservations blind policy in). Waits behind U2 for a light re-take.
- **Wave 2, building:** J5 and F2 passed their early checks (continue lanes 121, 122); J6 (`feat/j6-qc-costs`, seat 3) has not reached its early check yet: read it, write its continue lane on seat 3.
- **Briefs ready in the lead's scratchpad, to branch when their needs merge:** J4 (needs J3), TC3 (needs TC2 and FN1), FN3 (needs FN1), FN4 (needs TC2). Their texts are in `seats/briefs/` on this branch, with `how4b.md` and `how5b.md` (the "How this slice runs" sections, migrations after 0259). To brief one: make its branch from `main`, write `docs/runs/phase<N>/<slug>.md` as the brief, then the how section with `<slug>` replaced, then empty `## Report`, `## Review` and `## Integration` headings, and commit `docs(runs): <slug> brief`. Update each how section's "Built beside you" list.

## How a merge goes (the lessons of today)
- After a slice's PR is green and labelled, start a look: `gh api -X POST repos/techaust/shakti_prime/actions/workflows/automerge.yml/dispatches -f ref=main -f 'inputs[pull_request]=N'`. A held `pull_request` run (`action_required`) after the workflow took `main` in: `POST /actions/runs/{id}/rerun`, then a look again.
- After a merge, the merge workflow starts CI on `main` itself. When it is green, migrate dev and staging (`migrate.yml` with `environment` and `seed=true`) and curl both health routes.
- **Two open PRs with migrations from the same number:** put `hold` on the second until the first merges. Then take `main` in, renumber, regenerate `docs/data` after any citation edit, rerun the parts, take `hold` off, and ask for `checks-ok` again if a checks file changed.
- Use no `| tail -1` after a check in an `&&` chain (it hides failures; it let two bad commits through today).
- After a container restart, remove `~/.shakti-heavy.lock` (the stopped run cannot), restart stopped Postgres containers, and resume the interrupted run.

## The watch list at every merge (shared definers and checks; carry every line of `main`'s latest)
`notifications_type_check` and `notification_preferences_type_check` (J2 `loan_rejected`, J1 `project_order_cancelled` on `main`; H2 adds one); `notifications_subject_type_check` (J1 `project`); `app.next_document_no()` and `document_sequences_doc_type_check` (J1 `project` on `main`; R3, U2, FN1, H3 add); `app.platform_only_permissions()` (J1 `projects.draft` on `main`; H2, U2, FN1, TC2 add); `app.file_purpose_grant()` and `files_purpose_check` (Q1 on `main`; J3, U2, J6 add); `roles_key_check` (TC2); `app.status_summary()` (J1 on `main`); `app.order_loan_gate()` (J2 on `main`; FN1 adds); `app.stock_move()` (X4 on `main`; H2 adds one rule).

## Usage pacing (weekly resets, UTC)
Lead Thu 07:00 · seat 1 Thu 10:00 · seat 2 Mon 15:00 · seat 3 Tue 16:00 · seat 4 Fri 05:00. The weekly line is 100 % × hours since reset ÷ 168, plus 5. Above the line, drop an agent; more than 10 under, up to 5.
Last reading 28-11 13:45 UTC: lead 5h 2 wk 10 · seat 1 5h 0 wk 29 · seat 2 5h 22 wk 35 · seat 3 5h 2 wk 40 · seat 4 5h 21 wk 21 (lines then: seat 1 36, seat 2 76, seat 3 61, seat 4 25; maxes unchanged). A reading over 5 hours old allows at most 2 agents per account: ask the owner for one.

## Follow-ups to record in STATUS at end-session
- **Inventory:** H1 hub pairing (MAX_PARAMETERS past ~60 hubs); H1 stock card cursor drops microseconds.
- **Test data:** catalogueFixture against demo data price lists on a fresh database; the outbox backlog on aged local databases.
- **Tally:** TC4 sends snapshots in parts; TC2's per-connector cap is counted before the signature (SR1).
- **Field app:** F1's key pair required in productionConfigProblems before F5; F1's Sentry React Native package needs the owner's yes; the F1 phones picture's masks show over the panel (scope snap to the dialog).
- **Projects and documents:** J5 writes unavailability on `hr.leave.approved`; who records customer loans (Phase 4 §12); J3 L5 (unfiled customer uploads) and L6 (tesseract.js traced files); `app.file_is_sensitive` has no company filter; the J1 home cards' missing full stops.
- **Purchasing and HR:** U2 tax on a purchase from an unregistered vendor (CA's golden set); HR1 finding 7 (leave for a person with no sign-in, cancelling approved leave: HR-2).
- **Journeys:** the catalogue's Last changed was plain text; India's day turned at 18:30 UTC and #310's phone run failed on `catalogue-items` and `catalogue-read-only`. The lead's fix (a `<time>` element, masked) goes in with HR1 (#310), its pictures remade. Until it merges, any prep's journeys after 18:30 UTC remake those pictures with the new date: at the next merge take `main`'s. `click-to-dial.spec.ts:92` (T3 re-check 12) flaked once on #310's desktop-dark run (the workspace search found no lead; passed on retry; CI fails on flaky). R3's prep saw the catalogue picture's Last changed column showing the run's date in `main`'s baseline (`catalogue-items`); check it is masked, or it fails on another day. J6's builder saw `outbox-event-route.test.ts` (in-process delivery) fail once under load.
- **Element pictures mask the page behind them:** `snap()` masks every `time` on the page, so an element picture (a dialog) shows the masks of dates behind it, placed by the page's scroll. U2 fixed H2's extend dialog by scrolling to the top first; a lasting fix is `snap()` masking only inside `options.element` (remakes several pictures).
- **Process:** the JavaScript budget creep from menu entries (each merge raises shared pages; load the menu lazily or budget the shell once).
