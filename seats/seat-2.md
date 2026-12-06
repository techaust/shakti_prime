seat: 2
max_agents: 0
updated: 06-12-2026 07:35 UTC
note: END OF DAY (lead, 06-12-2026 07:35 UTC): the push of 01-12 to 07-12-2026 is closed. Every item in flight has merged (G6 #397, G5 #398 last). No lane is open and none will be added: start no agent, stop any running one after its push, and close this session. The next lead session starts with "start the day" and briefs the seats afresh. Protocol v2.1 (seats/readme.md).

lane: 273
role: prep
branch: feat/sr1-hardening
run_file: docs/runs/phase7/sr1-security-review.md
wait_for: none
done_when: report: sr1-security-review prepped
note: SR1 part two, its first prep (built, reviewed, fixes accepted). It changes no checks file: keep it that way (it merges without checks-ok). main is 825793f6 (H3 merged).

lane: 274
role: brief
branch: feat/h4-inventory-home
run_file: docs/runs/phase3/h4-inventory-home.md
wait_for: none
done_when: brief: h4-inventory-home drafted
note: Phase 3 design §3 and H4's section (Inventory home and stock reports; H2, U2, H3 and R3 have merged). Tier A (the valuation report reads costs).

lane: 275
role: brief
branch: feat/hr2-attendance-review
run_file: docs/runs/phase5/hr2-attendance-review.md
wait_for: none
done_when: brief: hr2-attendance-review drafted
note: Phase 5 design, HR2 (Attendance review and regularisation; needs HR1, merged, and F4, queued on feat/f4-attendance-expenses: read its run file docs/runs/phase4/f4-attendance-expenses.md there). Tier B.

lane: 291
role: brief
branch: feat/f5-uploads-push
run_file: docs/runs/phase4/f5-uploads-push.md
wait_for: none
done_when: brief: f5-uploads-push drafted
note: Phase 4 design, F5 (Uploads, push, navigation and the version gate; needs F3, being briefed on feat/f3-field-jobs). Tier B. The owner approved expo-file-system (DECISIONS 01-12-2026); @sentry/react-native still waits for the owner's yes, so leave it out. MOBILE_JWT_* required in productionConfigProblems() before F5's rollout (STATUS follow-up). Device builds cannot run in the cloud: say what CI's native build job covers and what goes to the owner's phone check.

lane: 302
role: fix
branch: feat/sr1-hardening
run_file: docs/runs/phase7/sr1-security-review.md
wait_for: none
done_when: report: sr1-security-review journey fixes
note: The lead's answer to the prep's block (Integration prep entry in docs/runs/phase7/sr1-hardening.md). Fix the slice's two journey defects, then commit "report: sr1-security-review journey fixes" (not "fixes"): (1) sign-ins.spec.ts: the second browser from browser.newContext() gets standInForTurnstile() as the fixture's context does (unless E2E_REAL_TURNSTILE=1); (2) profile.spec.ts's picture: the "Where you are signed in" panel's changing values (signed-in and last-active times, the network address) are masked, by rendering the times as <time> elements (snap() masks them) and masking the address element through snap()'s mask option, so the picture is stable across runs. Drop the worktree's stashed pictures (git stash drop) and do not commit them. Also update docs/04-architecture-appendix/asvs-l2.md's rows for what this slice fixes (review findings 6 and 10: say met, with this slice named); finding 6's read-only check on dev is the lead's at the merge. Run the slice's own checks (typecheck, eslint on apps/web, the web unit tests, format:check).

lane: 303
role: prep
branch: feat/sr1-hardening
run_file: docs/runs/phase7/sr1-security-review.md
wait_for: report: sr1-security-review journey fixes
done_when: report: sr1-security-review prepped
note: Resume the prep after lane 302: if main moved past 31e56c06, take it in again first (the steps of §5); otherwise go straight to the journeys and Linux baselines for desktop-light, desktop-dark and phone, update then verify on fresh databases, as the prep prompt says. Add to the existing Integration prep entry. No checks file changes.

lane: 305
role: prep
branch: feat/tc3-reconciliation
run_file: docs/runs/phase5/tc3-reconciliation.md
wait_for: none
done_when: report: tc3-reconciliation prepped
note: Its prep against main as it is when the lane starts (FN4 and H3, and whatever has merged since, came in after its prep after #339). Start it after lane 303 (one prep at a time). Drop its js-budget.json raises wherever the page passes without them. Carry every line of main's latest in each redefinition (the watch list in seats/lead-handover.md).

lane: 312
role: ahead
branch: prep/au1-autonomy
run_file: docs/runs/phase6/au1-autonomy.md
wait_for: none
done_when: report: au1-autonomy ahead-prepped
note: AU1 merges right after F4 (#349, head 268ed2d4f; use exactly that commit). Take main (c17dedb5, D2 merged), then origin/feat/f4-attendance-expenses at 268ed2d4f, then renumber AU1's migrations after F4's 0319. AU1 was prepped on 31e56c06, so D2 and F4 are both new to it: carry every line of D2's app.platform_only_permissions() (0310), the notice checks (0309) and app.file_purpose_grant() (F4's 0318) in each of AU1's redefinitions. Its workflow edits (agent-evals.yml, automerge.yml, checks-ok-lapse.yml) stay exactly as reviewed; take main's side of any workflow line main changed and say so. Drop AU1's js-budget.json raises wherever the page passes without them.

lane: 313
role: ahead
branch: prep/au1-autonomy
run_file: docs/runs/phase6/au1-autonomy.md
wait_for: none
done_when: report: au1-autonomy ahead-prepped
note: The lead's answer to lane 312's audit block: the fix is #350 (fix/minimatch-advisory, head ead0efb7f, use exactly that commit; it was 9737d4e53 before a second reviewed advisory), which merges first; then F4 (#349); then AU1. Continue your ahead-prep from the branch as pushed: take origin/fix/minimatch-advisory at ead0efb7f in by a merge commit (it changes only pnpm-workspace.yaml and pnpm-lock.yaml), pnpm install --frozen-lockfile, then integrate.sh's first part and the part "audit build jsbudget gitleaks" again, which must end INTEGRATION PARTIAL. Then the journeys and Linux baselines as the prep prompt says, the entry, and "report: au1-autonomy ahead-prepped" with the final tree.

lane: 314
role: ahead
branch: prep/au1-autonomy
run_file: docs/runs/phase6/au1-autonomy.md
wait_for: none
done_when: report: au1-autonomy ahead-prepped
note: The lead's answer to the second audit block: #350's head is now ead0efb7f (it adds GHSA-c859-jr93-m5j4 to auditConfig.ignoreGhsas, reviewed: build and test tools only). Take origin/fix/minimatch-advisory at ead0efb7f in by a merge commit (pnpm-workspace.yaml only), pnpm install --frozen-lockfile, then integrate.sh's part "audit build jsbudget gitleaks" again, which must end INTEGRATION PARTIAL. Then the journeys and Linux baselines as the prep prompt says, the entry, and "report: au1-autonomy ahead-prepped" with the final tree.

lane: 319
role: ahead
branch: prep/j9-visit-booking
run_file: docs/runs/phase4/j9-visit-booking.md
wait_for: none
done_when: report: j9-visit-booking ahead-prepped after tc3
note: J9 merges after AU1 (#351) and TC3 (from prep/tc3-reconciliation, head e078d2bb8; use exactly that commit, which already holds main 7e0c3bd8 and AU1's head). Continue on prep/j9-visit-booking as pushed (its ahead-prep on D2 fixed J9's redefinitions of the WhatsApp milestone functions, the subject check and platform-only permissions: keep those fixes). Take origin/main (7e0c3bd8: #350 and F4) and then origin/prep/tc3-reconciliation at e078d2bb8 by merge commits, then renumber J9's migrations after TC3's last; renumber-migrations.mjs leaves the earlier renumbering's files behind, so delete any stale 03xx_j9_* file by hand and check the journal. Carry every line of the latest version in each of J9's redefinitions: app.platform_only_permissions() and app.role_may_hold() (AU1's 0321, and TC3's if it redefines them), the notice checks (AU1's 0322), and the WhatsApp milestone functions (D2's 0310 plus J9's own). Then every integrate.sh part, the journeys and baselines, the entry with the final tree, and "report: j9-visit-booking ahead-prepped after tc3".

lane: 325
role: prep
branch: feat/dp1-privacy-rights
run_file: docs/runs/phase7/dp1-privacy-rights.md
wait_for: none
done_when: report: dp1-privacy-rights prepped after f4
note: Its prep against main as it is (7e0c3bd8: D2, #350 and F4 merged since its prep after #339), to settle the conflicts now; the chain ahead of it (AU1, TC3, J9, FN5) means one more light re-take before its pull request. Carry every line of main's latest in each redefinition (D2's 0306, 0309, 0310, 0314; F4's 0318). Drop its js-budget.json raises wherever the page passes without them. Review item 12 (AU1 and HP1 redefine the same objects) is for its final re-take. Commit "report: dp1-privacy-rights prepped after f4".

lane: 331
role: build
branch: feat/vc1-voice-command
run_file: docs/runs/phase6/vc1-voice-command.md
wait_for: none
done_when: report: vc1-voice-command early check
note: Tier A; stop at the early check. The brief is final (the lead read it). Take origin/main into the branch by a merge commit first (never a rebase): AU1 (#351) is on main. The live eval script lines stay with G6.

lane: 332
role: build
branch: feat/hr2-attendance-review
run_file: docs/runs/phase5/hr2-attendance-review.md
wait_for: none
done_when: report: hr2-attendance-review early check
note: Tier B; stop at the early check. The brief is final (the lead read it). Take origin/main into the branch by a merge commit first (never a rebase): F4 (#349) and FN5 (#355) are on main; the shared approver-scope helper is FN5's on main, so use it as the brief says.

lane: 335
role: build
branch: feat/hr2-attendance-review
run_file: docs/runs/phase5/hr2-attendance-review.md
wait_for: none
done_when: report: hr2-attendance-review done
note: continue. The lead read the early check (02-12): accepted, decisions 1 to 12 included. Go on to the screens (My attendance, the team and company views, the review queue, regularisation, HR › Offices), the journeys, the measures and the documents of the brief; then report: hr2-attendance-review done.

lane: 338
role: build
branch: feat/vc1-voice-command
run_file: docs/runs/phase6/vc1-voice-command.md
wait_for: none
done_when: report: vc1-voice-command done
note: continue. The lead read the early check (02-12): accepted, its decisions included. Go on to the route POST /api/v1/voice/command and its voice-token entry, the server actions, the card and mode picker on /voice, VoiceRoomMessage command, the worker (commandResponder, COMMAND_SYSTEM, the tool use in packages/voice), the journey and the documents of the brief; then report: vc1-voice-command done. No live vendor call in any test.

lane: 341
role: build
branch: feat/j10-discom-packs
run_file: docs/runs/phase4/j10-discom-packs.md
wait_for: none
done_when: report: j10-discom-packs early check
note: Tier B; stop at the early check. The brief is final (the lead read it). Take origin/main into the branch by a merge commit first (never a rebase): J4 (#357) and D2 are on main.

lane: 344
role: fix
branch: feat/hr2-attendance-review
run_file: docs/runs/phase5/hr2-attendance-review.md
wait_for: none
done_when: report: hr2-attendance-review fixes
note: The one fix round: all eight findings as the review proposes (finding 1 first: HR4 calls attendanceMonthTotals(); finding 6 bounds decided_at by the database clock as FN5's guard does; findings 3 and 4 put the seed back in a transaction and make the first test safe to retry; finding 5 adds HR › Offices to a journey with axe and a picture, and the helpers' unit tests). Rerun the security suite, the unit tests, typecheck, eslint, format:check and the journeys you can run; write the fix-round entry; commit "report: hr2-attendance-review fixes".

lane: 350
role: build
branch: feat/j10-discom-packs
run_file: docs/runs/phase4/j10-discom-packs.md
wait_for: none
done_when: report: j10-discom-packs done
note: continue. The lead read the early check (02-12): accepted, decisions 1 to 10 included; the DCR number waits for J8 (a follow-up, or J8 adds it if it merges first). Go on to the server action, the Subsidy tab's list, the journeys and the print snapshot, and the documents of the brief; then report: j10-discom-packs done.

lane: 354
role: review
branch: feat/rp1b-margins
run_file: docs/runs/phase6/rp1b-margins.md
wait_for: none
done_when: review: rp1b-margins done
note: Tier A; built in the lead's VM (the whole build, domain layer first: b4514fe5b to b091a7cb3; then the screens). Check above all: no margin, cost or variance figure reaches anyone without finance.cost.read for that company on either pool, through a DTO, the export file, the audit row (it must hold no amount, name, order number or phone), an event, the voice session (checkPerson) or an agent principal; the variance's rows and totals equal FN6's listJobCosts / readJobCostSummary (no new money arithmetic); the incentive statements' any-of rule (hr.incentive.read or hr.incentive.manage at all) checked in the query, and the library entry matching it; the 500-row cap refuses with report_too_large and writes no audit row; the Executive home's margin part is absent without both grants; the changes to FN6's and HR3's spike files touch tests only. The js-budget entry for /reports/job-cost-variance is a checks change (owner's checks-ok). Known and not RP1b's: tests/sync.test.ts on an aged slot database. HP1 (#376) adds a help test for every menu route: the re-take adds /reports/job-cost-variance's help if HP1 merges first. Usage reading is stale (last 03-12 09:00): at most 2 agents on this seat.


lane: 357
role: review
branch: feat/rp1b-margins
run_file: docs/runs/phase6/rp1b-margins.md
wait_for: none
done_when: review: rp1b-margins re-checked
note: Re-check of the fix round (report: rp1b-margins fixes, 123a00291), against your review of 04-12. Above all finding 1's fix, which changed the shared command runner: alsoRequiresByInput may now name an AnyOfRequirement (define-command.ts, checked in run-command.ts). Check that every existing command's guard behaves exactly as before (a plain requirement list is unchanged, the scope and company checks are the same, a refusal names the same reason and stage, a replay of a stored answer goes through the same guard), that the any-of passes only when one of its grants holds at its scope, and that the agent refusal sweep covers it. Then findings 2 to 5 (the CSV guard still stops every formula start: -1+1, -cmd, =, +, @, tab, CR) and 6. Run the runner's own tests, the RP1b and RP1a export suites and agent-refusals.test.ts on a fresh database. Usage reading is stale: at most 2 agents on this seat.

lane: 359
role: review
branch: feat/dp1b-privacy-coverage
run_file: docs/runs/phase7/dp1b-privacy-coverage.md
wait_for: none
done_when: review: dp1b-privacy-coverage done
note: Tier A; built on seat 1 (early check accepted by the lead 04-12, assumptions 1 to 12 as named defaults, assumption 4 to the legal adviser). It changes what an irreversible erasure removes and what leaves in a person's copy. Check above all: the register covers every table of public and app and every file purpose both ways, and the guard fails on a new person-shaped column, table or purpose (try one); erase_privacy_subject and privacy_export_records restated from main's latest bodies with every line kept (diff against 0372 and 0370); the four helper definers check privacy.write on the company, set search_path, are revoked from public, app_user, app_reader and readonly_reporter; an erasure never touches another company's rows, another customer's rows (the control subjects), or a shared customer's rows in a company not erased; kept records keep exactly what their reason needs; the copy carries only listed columns, Aadhaar by its last four, no cost or rate, no third party (vendor contacts, drivers, the grievance officer); the copy's audit partRows holds counts only. Usage reading is stale: at most 2 agents on this seat.

lane: 361
role: review
branch: feat/dp1b-privacy-coverage
run_file: docs/runs/phase7/dp1b-privacy-coverage.md
wait_for: report: dp1b-privacy-coverage fixes
done_when: review: dp1b-privacy-coverage re-checked
note: Re-check of DP1b's fix round against your review of 04-12 (two high findings). Reproduce high 1 and high 2 again on a fresh database and show both now fail closed (the unfiled upload erased and handed to the worker; the guard naming a new person column on a table with a side), medium 3 with two people on one customer, and each low. Look again at every line the fixes changed in 0373 for a new silent drop against 0370 and 0372. Usage reading is stale: at most 2 agents on this seat.

lane: 365
role: ahead
branch: early/r2-returns-surplus
run_file: docs/runs/phase3/r2-returns-surplus.md
wait_for: none
done_when: report: r2-returns-surplus clash-checked
note: Clash check on the chain tip (not the final prep). Take main in, then origin/prep/rp1b-margins (HP1, J11, #378, AG2 and RP1b: the furthest head prepped in the chain) by a second merge commit, with the merge helpers; renumber the migrations after that branch's last one (0383_ag2_orchestrator_rls). Check every redefinition against the tip's latest bodies: the notice type checks (AG2 0382, 27 kinds), files_purpose_check (HP1 0375 plus J11's handover_kit_pdf in 0377), app.file_purpose_grant() (HP1 0376 plus J11 0378), app.platform_only_permissions() (DP1 0367), agent_note_reversal (AU1 0321 plus AG1's case); keep every line of each. Run integrate.sh parts 1 to 4. Skip the journeys and the Linux baselines: the final re-take after F5 and DP1b remakes them. Fix only what the merge broke. A page over its js-budget: stop and report the measures (the lead raises budgets; never edit js-budget.json). Write the Integration prep entry naming both merge commits, the new migration numbers, each redefinition checked and its result, each part's verdict and suite counts, and the final tree. Commit "report: r2-returns-surplus clash-checked" and push to early/r2-returns-surplus only; never push to feat/r2-returns-surplus. Usage reading is stale: at most 2 agents on this seat, one prep at a time.

lane: 372
role: review
branch: fix/test-flakes
run_file: docs/runs/phase3/test-flakes.md
wait_for: report: test-flakes done
done_when: review: test-flakes done
note: Tier B review of seat 1's build (tests only: duplicates.test.ts's crossed pairs and click-to-dial :92 and :140). Check that each fix removes its cause, not the symptom (no retry, timeout or skip added), that every assertion the tests had is kept, and that the reproductions in the report hold up (rerun the forced collision; run the duplicates file several times on your database). Write findings into the Review section. Usage reading is stale: at most 2 agents on this seat.

lane: 385
role: build
branch: fix/inbox-identity-mask
run_file: docs/runs/phase3/inbox-identity-mask.md
wait_for: none
done_when: report: inbox-identity-mask done
note: Tier A, no early check. The brief is final (c968f55a1): mask typed identity numbers in webhook deliveries before webhook_inbox stores them, per provider's free-text paths only (never a phone number, wa_id, id or amount). Found by G4's identity sweep. The branch is from main 4628e32d7; take origin/fix/glob-advisory in by a merge commit first if #385 has not merged (CI's audit needs it). Change no checks file and add no package. At most 1 agent on this seat (this account must last until Mon 07-12 15:00 UTC).

lane: 388
role: fix
branch: fix/inbox-identity-mask
run_file: docs/runs/phase3/inbox-identity-mask.md
wait_for: review: inbox-identity-mask done
done_when: report: inbox-identity-mask fixes
note: Fix round on seat 3's review (all four findings). The lead's decisions, final:
(1) HIGH, the checksum as an oracle: compute payload_sha256, and every event id that falls back to it (WhatsApp's), from the MASKED payload, never from the raw bytes: sha256 of the stored JSON text exactly as it is stored (one serialisation, in one helper, used for both; say which). Keep the signature check on the raw bytes. A retry of the same delivery masks to the same text, so it still finds its row (prove it with a repeat-delivery test carrying a typed number). No HMAC and no new secret. Add a test that the stored checksum equals sha256 of the stored payload and differs from sha256 of the raw bytes when a number was typed, and that no stored column (event id, checksum, payload) lets the hidden digits be found: the reviewer's oracle script, adapted as a test that tries the candidates and finds no match. Say in the report that a delivery's checksum form changed (a retry across the deploy is stored as new once; WhatsApp is not connected in production).
(2) Low: apply the message paths under value.message_echoes[*] and value.history[*].threads[*].messages[*] as well, with a test.
(3) Low: walk every string of a Flow's parsed answers at any depth except the top-level flow_token, with a nested case.
(4) Low: align with the command runner's rule: a number written after a "+" is a phone and stays unmasked in a lead-form answer; a bare 12-digit run that passes the check is masked as now. Test both. Record it under the run file's decisions, not as an assumption.
Then pnpm typecheck, the folder's lint, the web unit tests, pnpm test:security, format:check, the documents (SECURITY §5, DATABASE's webhook_inbox cell: the checksum is of the masked payload), commit "report: inbox-identity-mask fixes" and push. At most 1 agent on this seat.

lane: 391
role: build
branch: feat/g4-phase4-exit
run_file: docs/runs/phase4/g4-phase4-exit.md
wait_for: none
done_when: report: g4-phase4-exit done
note: Taking over G4's build from seat 4 (lane 380, taken back by the lead: no push since its early check at 03:36 UTC). Start from origin/feat/g4-phase4-exit (ad0c60a6e, "report: g4-phase4-exit early check"). Read the brief, lane 380's answers (below) and the early-check report (what is built, the open schedule_slots plan, the observations), and carry on to done. If seat 4 later pushes "wip: g4-phase4-exit stopped by the lead", fetch it and take it in by a merge commit, keeping the better of each file where you both changed it. Lane 380's answers, final: (1) no pushable stock command is queued, so point 2 takes its fallback; (2) G3 merges after G4, so G4's sweep helpers are shaped for G3 and G5, and G4 takes the next INCIDENTS and exit-gate-actions section numbers; (3) every other "lead to confirm" stands as confirmed on 01-12. Before going on, take origin/main in by a merge commit (DP1b, AG3 and H4 are landing; renumber your migrations after main's last, journal times after its). The webhook_inbox observation is being fixed in fix/inbox-identity-mask (your own lane, done): G4 does not test the inbox. A page over its js-budget: report the measures. Journeys you write or touch: run them on a fresh database; no Linux baselines. Push after every commit. At most 1 agent on this seat (the account must last until Mon 07-12 15:00 UTC); the review will be on another seat.

lane: 397
role: review
branch: feat/g6-phase6-exit
run_file: docs/runs/phase6/g6-phase6-exit.md
wait_for: report: g6-phase6-exit done
done_when: review: g6-phase6-exit done
note: Tier A review of G6 (built by seat 1). Follow the run file's Review checklist and .claude/agents/slice-reviewer.md, hardest on the two workflows (agent-evals.yml: the key only in the eval step, SENTRY_DSN only in the alert job's last step, no cache or kept credentials in a job holding a secret, no fork run, SHAs pinned; automerge.yml: a prompt or model change cannot merge before its live eval passed, a branch the merge workflow updated gets its run, the jq path list equals the workflow's paths), the refusal and injection sweeps, the promotion path, the alerts (ids and codes only), the traces and shadow screens (audit.read only, texts as stored, EXPLAIN (ANALYZE) under RLS). Never run an eval script against the live model. Run pnpm test:security and the touched packages' unit tests through heavy.sh on a fresh database of your slot. Write ranked findings under Review, commit "review: g6-phase6-exit done". Change no code. Your second agent beside G4's build.

lane: 399
role: fix
branch: feat/g4-phase4-exit
run_file: docs/runs/phase4/g4-phase4-exit.md
wait_for: none
done_when: report: g4-phase4-exit fixes
note: Fix round on seat 3's review (review: g4-phase4-exit done). Fix: (1) HIGH, app.field_alert_counts()'s visits part: also set aside a visit whose company is archived, whose company's visit_reminder milestone is unmapped or inactive, whose customer has no chat with a wa_id, or whose chosen chat's number has no live WhatsApp consent, in app.whatsapp_queue_milestone()'s own order; a test case for each; DEPLOY §1 step 8, INCIDENTS and DATABASE name what is set aside. (2) mobile-sync-record: write the reported x-field-status whenever the header is readable and throttle only last_synced_at; a test of pull, push, pull inside one minute. (3) phase4-identity's J7 case: store the delivery through the real receive path (apps/web/src/webhooks/receive.ts or app.webhook_receive(), as the route does). The inbox fix (PR #391, fix/inbox-identity-mask) masks typed identity numbers in WhatsApp deliveries before webhook_inbox stores them: once #391 has merged, take main in by a merge commit and the scan must then find nothing anywhere, with no exception; until then write the case to expect that and say in the report it passes only with #391. SECURITY §11 item 8 says so. (4) INCIDENTS line 14: "the fourth alert rule (Phase 4 alerts)". (5) add inventory.serial.dcr_certificate.set to PHASE4_OTHERS. (6) the definer sweep counts as refused only SQLSTATE 42501 (or a named list per definer) and has a positive control per definer. (7) move the definer prober (definersNamingPhase4Tables generalised, argumentFor, call, isNothing) and the table observer into packages/db/src/testing/sweep.ts, taking the table list and rules as arguments; G3 and G5 will take your sweep.ts as is. (8) field.md: record the pull as met on the smaller set, naming the collections that wait. (10, from G3's early check) sweepPrincipals builds each voice session with its person's full grants, cost permissions included; build it as voiceSessionPrincipal does (SECURITY §3.4), and say whether any Phase 4 expectation changes. Leave finding 9 (main's renumbering, command-inputs.ts, HR4's definers' rules) to the lead's integration, but if you take main in for (3), do 9 too. Run pnpm test:security and the touched packages' unit tests through heavy.sh on a fresh database of your slot. Report "report: g4-phase4-exit fixes". The reviewer (seat 3) re-checks finding 1. Push after every commit.

lane: 402
role: review
branch: feat/g6-phase6-exit
run_file: docs/runs/phase6/g6-phase6-exit.md
wait_for: report: g6-phase6-exit fixes
done_when: review: g6-phase6-exit re-checked
note: Re-check of seat 1's fix round on your review (the diff since 157a666f3). Hardest on findings 1 and 3 (reproduce with jq on MERGE_RULE: each of the seven paths, and commands.ts and responders.ts, gives "skip: changes the checks" without checks-ok; the two workflows' checks_path equal) and 4 (the alert only from main), then 5 to 9. Finding 2 is the lead's prep. Run the merge-workflows and merge-evals-gate tests and the web unit tests through heavy.sh. Add a "Re-check" heading under Review with each finding's state and evidence; commit "review: g6-phase6-exit re-checked". Change no code. Your second agent beside lane 399 (G4's fixes).

lane: 404
role: review
branch: feat/g5-phase5-exit
run_file: docs/runs/phase5/g5-phase5-exit.md
wait_for: none
done_when: review: g5-phase5-exit done
note: Independent review of G5, Phase 5's exit pack (built in the lead's VM; report "05-12-2026, the lead's cloud session: done", head 9969966b5). Tier A: the full slice-reviewer checklist. Hardest on: (a) the Phase 5 isolation sweep's coverage and guards (every finance, HR and Tally table, view, definer and route; TC4's tables and definers included; no agent or voice principal reads cost, salary or Tally purchase values); (b) point 6, the per-connector cap counted only after the signature verifies (routes.ts and its tests; no unauthenticated way to fill a real connector's cap); (c) point 7, the snapshot in parts (apps/tally-connector/src/snapshot-parts.ts, sync.ts: order, ledger balances in part 1, supersession, the 20-part refusal, nothing lost or doubled at the BOS on a resend); (d) app.tally_vouchers_reread()'s index rewrite against main's latest definition (only the lookup changed; tombstones and RLS unchanged); (e) the Phase 5 alerts and their named thresholds; (f) the two measures that miss (ageing p95 ~426–501 ms, the job-cost summary 356 ms): is the cause read right, and is recording them as follow-ups honest in finance.md and exit-gate-actions. G5's migrations sit at 0400–0405 and collide with G4's (merging first): renumbering is the lead's integration, not a finding. Run pnpm test:security through heavy.sh on a FRESH database of your slot (the builder's slot was aged; its failures came from old rows), plus the tally-connector suite and the touched packages' unit tests. Write the findings under the run file's Review heading, ranked, each with evidence; commit "review: g5-phase5-exit done" (or "changes needed" in the heading when a high finding blocks). Change no code. Push after the commit.
