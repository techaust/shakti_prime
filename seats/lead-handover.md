# Lead handover (the lead writes this; seats ignore it)

Updated 29-11-2026 11:15 UTC by the lead of days 2 and 3, for a fresh lead conversation. Read it with `docs/10-status.md` and `docs/11-decisions.md` on `main` (the documents pull request #313 brings them up to date; it merges itself). Everything is pushed; nothing runs in the old lead's VM.

## Merged on 28 and 29-11 (all CI-green; hosted steps done)
#300 J2, #302, #303 TC1, #304, #305, #306 F1, #307 J1, #308 H2 (0260 to 0262), #309 FN1 (0263 to 0268), #310 HR1 (0269 to 0271), #311 U2 (0272 to 0280). Dev and staging migrated through 0280 from `main` `ea57a87f` (29-11 08:08 UTC), `db:verify` passed, health and ready 200.

## Open pull requests
- **#312 F2 the sync engine** (migrations 0281, 0282; no checks file): merges itself on green. After it merges: CI on `main` (the merge workflow starts it), migrate dev and staging through 0282, health on both, and add its CHANGELOG line with the next documents PR.
- **#313 the documents for days 2 and 3**: merges itself.

## The queue, in order (all prepped and reviewed; each needs a re-take after the merge before it)
1. **TC2** (`feat/tc2-tally-ingest`): prepped after U2 (0281, 0282 = F2's numbers: renumber after F2's 0282). Needs the owner's `checks-ok` (`/price-master` 250, `/admin/integrations` 245). Worktree in the old VM only; set up again.
2. **R3** (`feat/r3-warranty`): prepped on HR1's main, journeys and baselines done (`213690b8`); a re-take after U2, F2 (and TC2). Needs `checks-ok` (`/admin/integrations`).
3. **J5, J6, H3, FN3, J3**: the seats are taking U2's main into each now (lanes 155 J5 and then 158 J3 on seat 2, 156 J6 on seat 1, 157 H3 on seat 4, 154 FN3's first prep on seat 3); each ends `report: <slug> prepped after u2` (FN3: `report: fn3-collections prepped`). Then each needs only a small re-take before its PR. All change `js-budget.json`: `checks-ok`.
- **FN3** (Phase 5 wave 2): built, reviewed (H1 high fixed and re-checked; N1 fixed: `for update` in the facts definer, the concurrency test 6 of 6 alone), fixes 2 accepted. Its prep carries U2's platform-only keys (review H2) and checks the chat pictures (L4).
- **Briefs ready on this branch** (`seats/briefs/`): J4 (needs J3 merged), TC3 (needs TC2 and FN1), FN4 (needs TC2). The next lane id is **159**.

## Seats now
All four run one agent each on the re-takes above (seat 2 then J3). The usage reading is from 28-11 13:45: ask the owner; until then at most 2 agents per account.

## Waiting on the owner (also in STATUS)
`checks-ok` on each queued PR as it opens; the QStash schedules `reservation-scan-<env>` and `procurement-reorder-<env>` on dev and staging; J6's question 1 ((a) `projects.cost.write` for Accounts, recommended, or (b) as decided; J6 runs on (b)); a usage reading; the client's new questions (payment terms per company and business line, hubs per PIN code, the PO approval limit, the hold and reminder timing, leave types and holidays).

## How a merge goes (the lessons of days 1 to 3)
- After a slice's PR is green and labelled, start a look: `gh api -X POST repos/techaust/shakti_prime/actions/workflows/automerge.yml/dispatches -f ref=main -f 'inputs[pull_request]=N'`. A held `pull_request` run (`action_required`) after the workflow took `main` in: `POST /actions/runs/{id}/rerun`, then a look again.
- After a merge, the merge workflow starts CI on `main` itself. When it is green, migrate dev and staging (`migrate.yml` with `environment` and `seed=true`) and curl both health routes.
- **Two open PRs with migrations from the same number:** put `hold` on the second until the first merges. Then take `main` in, renumber, regenerate `docs/data` after any citation edit, rerun the parts, take `hold` off, and ask for `checks-ok` again if a checks file changed.
- A pull request whose diff touches no checks file merges itself on green: put those first while the owner is away. `checks-ok` wakes no merge: after the owner adds it, start a look.
- Every merge renumbers the next slice's migrations and remakes the pictures both change (menu masks, `roles` counts, home cards, `notification-settings`, the catalogue). A re-take: merge `main`, `renumber-migrations.mjs`, carry `main`'s keys in each redefinition, check for lost braces after the union (every prep found some), re-raise a page's budget only if it still fails (by 1 kB per share, never to its measure plus 5 %), then the remade pictures per project on fresh databases, update then verify.
- Unmasked changing values break pictures on another day or run: dates in IST (the catalogue failed at 18:30 UTC), a run's serial or word typed into a field, a picture of a dialog that also masks the page's dates behind it (`snap()` masks every `time` on the page). Render dates as `<time>`; picture before typing run values; scroll to the top before a dialog's picture.
- After a lead VM restart: Docker may not start (`failed to save containerd pid`): `rm /var/run/docker/containerd/containerd.pid`, then `. tools/integration/lib.sh && ensure_docker`, then start the needed containers (`docker start shakti-postgres` and the slot databases).
- Use no `| tail -1` after a check in an `&&` chain (it hides failures; it let two bad commits through today).
- After a container restart, remove `~/.shakti-heavy.lock` (the stopped run cannot), restart stopped Postgres containers, and resume the interrupted run.

## The watch list at every merge (shared definers and checks; carry every line of `main`'s latest)
`notifications_type_check` and `notification_preferences_type_check` (J2 `loan_rejected`, J1 `project_order_cancelled` on `main`; H2 adds one); `notifications_subject_type_check` (J1 `project`); `app.next_document_no()` and `document_sequences_doc_type_check` (J1 `project` on `main`; R3, U2, FN1, H3 add); `app.platform_only_permissions()` (J1 `projects.draft` on `main`; H2, U2, FN1, TC2 add); `app.file_purpose_grant()` and `files_purpose_check` (Q1 on `main`; J3, U2, J6 add); `roles_key_check` (TC2); `app.status_summary()` (J1 on `main`); `app.order_loan_gate()` (J2 on `main`; FN1 adds); `app.stock_move()` (H2's reserved rule on `main`); `app.platform_only_permissions()` (U2's 24 keys on `main`: H2's `inventory.reservations.process`, FN1's `finance.milestones.process`, U2's `procurement.reorder.draft` and `procurement.po.print`; TC2 adds `tally.connector.sync`, FN3 `finance.reminders.process`); `app.file_purpose_grant()` and `files_purpose_check` (FN1's `proforma_pdf`, U2's purchase order PDF on `main`; J3 adds `customer_document`, J6 `qc_photo`); the matrix fixture's offsets (HR1 0xb0 to 0xbb and `id(0x0701)`, U2 0x90 to 0x94 and 0xa0, TC2 `id(0x0801)` and 0xc0 to 0xc6).

## Usage pacing (weekly resets, UTC)
Lead Thu 07:00 · seat 1 Thu 10:00 · seat 2 Mon 15:00 · seat 3 Tue 16:00 · seat 4 Fri 05:00. The weekly line is 100 % × hours since reset ÷ 168, plus 5. Above the line, drop an agent; more than 10 under, up to 5.
Last reading 28-11 13:45 UTC (none since: ask the owner first thing): lead 5h 2 wk 10 · seat 1 5h 0 wk 29 · seat 2 5h 22 wk 35 · seat 3 5h 2 wk 40 · seat 4 5h 21 wk 21 (lines then: seat 1 36, seat 2 76, seat 3 61, seat 4 25; maxes unchanged). A reading over 5 hours old allows at most 2 agents per account: ask the owner for one.

## Follow-ups
Recorded in STATUS's Open follow-ups by #313 (the screenshot element masks, click-to-dial `:92` flake, outbox route timing, the hub-pairing limit on aged databases, FN3's partial index, TC2 SR1, J3 L5 and L6, U2's unregistered-vendor tax and the rest).
