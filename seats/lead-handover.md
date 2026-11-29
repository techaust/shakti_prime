# Lead handover (the lead writes this; seats ignore it)

Updated 29-11-2026 21:50 UTC by the lead of day 3 (the owner asleep; the lead keeps working through the night on the owner's word: at least 3 to 5 agents per seat, and agents in the lead session too). Read it with `docs/10-status.md` and `docs/11-decisions.md` on `main`.

## Merged on 29-11 (all CI-green; hosted steps done)
#312 F2 (0281, 0282), #313 the documents, #314 TC2 (0283, 0284), #316 the four-part lint, #315 J5 (0285 to 0287). Dev and staging migrated through 0287 from `main` `e09d6aa8` (29-11 ~20:10 UTC), `db:verify` passed in the workflow, health and ready 200 on both. Not yet in STATUS or CHANGELOG: the end-of-day documents pull request records them.

## Open pull requests
- **R3** (`feat/r3-warranty`): main `e09d6aa8` taken in (`53c47f78`), migrations 0288 to 0291, every integrate.sh part passed after three budgets raised by 1 kB (`771e35c5`); journeys and pictures running in the lead VM (worktree `/home/user/shakti-wt/r3-warranty`, db 54342). Then its entry in the run file, push, the pull request. Needs the owner's `checks-ok` (`js-budget.json`), so it waits for the morning.

## The queue after R3 (each needs a light re-take after R3 merges)
J6, H3, J3, FN3: prepped on the seats tonight after J5 (lanes 173, 175, 177, 180). Then D2, F4, TC3, FN4: reviewed (169, 172, 170, 171) and fixed (178, 181, 174, 176) tonight; the lead reads each fix diff, then integrates. That is eight slices waiting, over the six-slice limit of 27-11; the owner asked for more agents, so the two new builds (J9, TC4) are the only ones whose dependencies are all on `main`.

## New tonight
- **J9** visit booking (`feat/j9-visit-booking`, Tier A): early check `9ea03c75` read and accepted (29-11 ~23:40 UTC); the builder continues to done in the lead VM (worktree `/home/user/shakti-wt/j9-visit-booking`, db `shakti-pg-j9` 54343). Owner items from it: the URL group `evt-projects.visit.booked` and the schedule `project-reminders-<env>` (18:00 IST).
- **TC4** connector updates (`feat/tc4-connector-updates`, Tier A): briefed from `e09d6aa8`; lane 179 on seat 4, to its early check. Its release workflow will need `checks-ok` and the owner's signing key secret.
- Not startable: J4 (needs J3), H4 (needs H3, R3), J7 (J3), HR2 and FN5 (F4), J8, J10, J11, F3 (unmerged dependencies).

## Seats now
`max_agents` 4 on every seat (the owner's word, 29-11 night). Usage at 21:55 UTC: lead 5h 3 wk 23 · seat 1 5h 7 wk 39 · seat 2 5h 5 wk 54 · seat 3 5h 2 wk 65 · seat 4 5h 1 wk 32; every account more than 10 points under its weekly line (lead 57, seat 1 55, seat 2 95, seat 3 80, seat 4 44), so up to five agents each. Seat 1: 169 review D2, 173 prep J6, 174 fix TC3. Seat 2: 170 review TC3, 172 review F4 (moved from seat 4, F4's builder; lane 168 withdrawn), 175 prep H3, 176 fix FN4. Seat 3: 171 review FN4, 177 prep J3, 178 fix D2. Seat 4: 179 build TC4, 180 prep FN3, 181 fix F4. One prep at a time per seat. Lane 182 (seat 1): J6's `projects.cost.write` after its prep. Lane 183 (seat 4): TC4 to done, with the ProgramData folder locked down. The next lane id is **184**.

## Waiting on the owner (also in STATUS)
`checks-ok` on R3 and each queued PR as it opens; a fresh usage line by 23:55 UTC keeps the gate open (two hours); the QStash schedules `reservation-scan-<env>` and `procurement-reorder-<env>` on dev and staging (later `eway-watch-<env>` from D2, `project-reminders-<env>` from J9, and the URL groups `evt-tally.batch.ingested` and `evt-tally.vouchers.tombstoned` from TC3 before it reaches a hosted environment); J6's question 1 answered (a) on 29-11 22:05 UTC (lane 182 on seat 1; a decisions row in the documents pull request); a decisions row for tonight's agent count and the six-slice limit.

## How a merge goes (the lessons of days 1 to 3)
- After a slice's PR is green and labelled, start a look: `gh api -X POST repos/techaust/shakti_prime/actions/workflows/automerge.yml/dispatches -f ref=main -f 'inputs[pull_request]=N'`. A held `pull_request` run (`action_required`) after the workflow took `main` in: `POST /actions/runs/{id}/rerun`, then a look again.
- After a merge, the merge workflow starts CI on `main` itself. When it is green, migrate dev and staging (`migrate.yml` with `environment` and `seed=true`) and curl both health routes.
- **Two open PRs with migrations from the same number:** put `hold` on the second until the first merges. Then take `main` in, renumber, regenerate `docs/data` after any citation edit, rerun the parts, take `hold` off, and ask for `checks-ok` again if a checks file changed.
- A pull request whose diff touches no checks file merges itself on green: put those first while the owner is away. `checks-ok` wakes no merge: after the owner adds it, start a look.
- Every merge renumbers the next slice's migrations and remakes the pictures both change (menu masks, `roles` counts, home cards, `notification-settings`, the catalogue). A re-take: merge `main`, `renumber-migrations.mjs`, carry `main`'s keys in each redefinition, check for lost braces after the union (every prep found some), re-raise a page's budget only if it still fails (by 1 kB per share, never to its measure plus 5 %), then the remade pictures per project on fresh databases, update then verify.
- Unmasked changing values break pictures on another day or run: dates in IST (the catalogue failed at 18:30 UTC), a run's serial or word typed into a field, a picture of a dialog that also masks the page's dates behind it (`snap()` masks every `time` on the page). Render dates as `<time>`; picture before typing run values; scroll to the top before a dialog's picture.
- After a lead VM restart: Docker may not start (`failed to save containerd pid`): `rm /var/run/docker/containerd/containerd.pid`, then `. tools/integration/lib.sh && ensure_docker`, then start the needed containers (`docker start shakti-postgres` and the slot databases).
- Use no `| tail -1` after a check in an `&&` chain (it hides failures; it let two bad commits through today).
- The whole-repository lint is `pnpm lint` in four parts (#316): one ESLint process outgrew 8 GB on 29-11. A pull request whose latest CI run failed is skipped by the merge workflow even after `main` fixes the cause: take `main` in by a merge commit; if that brings a changed `package.json` script, `checks-ok` lapses and the owner adds it again.
- After a container restart, remove `~/.shakti-heavy.lock` (the stopped run cannot), restart stopped Postgres containers, and resume the interrupted run.

## The watch list at every merge (shared definers and checks; carry every line of `main`'s latest)
- `app.whatsapp_milestone_subject()` and `app.whatsapp_queue_milestone()`: J9 (its 0289, from 0201 and 0227, the `project` branch) and D2 (its 0290, the `dispatched` milestone) both redefine them; and `whatsapp_milestone_sends` gains `occasion` in J9. Whichever merges second carries the other's lines. `app.role_may_hold()`: J9 adds `projects.visit.propose` (agent-only) to 0223's.
`notifications_type_check` and `notification_preferences_type_check` (J2 `loan_rejected`, J1 `project_order_cancelled` on `main`; H2 adds one); `notifications_subject_type_check` (J1 `project`); `app.next_document_no()` and `document_sequences_doc_type_check` (J1 `project` on `main`; R3, U2, FN1, H3 add); `app.platform_only_permissions()` (J1 `projects.draft` on `main`; H2, U2, FN1, TC2 add); `app.file_purpose_grant()` and `files_purpose_check` (Q1 on `main`; J3, U2, J6 add); `roles_key_check` (TC2); `app.status_summary()` (J1 on `main`); `app.order_loan_gate()` (J2 on `main`; FN1 adds); `app.stock_move()` (H2's reserved rule on `main`); `app.platform_only_permissions()` (U2's 24 keys on `main`: H2's `inventory.reservations.process`, FN1's `finance.milestones.process`, U2's `procurement.reorder.draft` and `procurement.po.print`; TC2 adds `tally.connector.sync`, FN3 `finance.reminders.process`); `app.file_purpose_grant()` and `files_purpose_check` (FN1's `proforma_pdf`, U2's purchase order PDF on `main`; J3 adds `customer_document`, J6 `qc_photo`); the matrix fixture's offsets (HR1 0xb0 to 0xbb and `id(0x0701)`, U2 0x90 to 0x94 and 0xa0, TC2 `id(0x0801)` and 0xc0 to 0xc6).

## Usage pacing (weekly resets, UTC)
Lead Thu 07:00 · seat 1 Thu 10:00 · seat 2 Mon 15:00 · seat 3 Tue 16:00 · seat 4 Fri 05:00. The weekly line is 100 % × hours since reset ÷ 168, plus 5. Above the line, drop an agent; more than 10 under, up to 5.
Last reading 28-11 13:45 UTC (none since: ask the owner first thing): lead 5h 2 wk 10 · seat 1 5h 0 wk 29 · seat 2 5h 22 wk 35 · seat 3 5h 2 wk 40 · seat 4 5h 21 wk 21 (lines then: seat 1 36, seat 2 76, seat 3 61, seat 4 25; maxes unchanged). A reading over 5 hours old allows at most 2 agents per account: ask the owner for one.

## Follow-ups
Recorded in STATUS's Open follow-ups by #313 (the screenshot element masks, click-to-dial `:92` flake, outbox route timing, the hub-pairing limit on aged databases, FN3's partial index, TC2 SR1, J3 L5 and L6, U2's unregistered-vendor tax and the rest).
