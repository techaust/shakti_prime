seat: 2
max_agents: 2
updated: 03-12-2026 19:50 UTC
note: protocol v2.1 (seats/readme.md: the brief and ahead roles are new); the push of 01-12 to 07-12-2026. Start lanes in the order listed. Usage reading 03-12-2026 09:00 UTC: 44 of its weekly bar, at its line of 44 (reset Mon 07-12 15:00): 2 agents, no more until it falls under. Overnight 03-12 (the 09:00 reading is over 5 hours old, D6): at most 2 agents (seat 3: 1, above its line); a running agent finishes its lane.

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

lane: 355
role: fix
branch: feat/vc1-voice-command
run_file: docs/runs/phase6/vc1-voice-command.md
wait_for: none
done_when: report: vc1-voice-command fixes
note: VC1's fix round from seat 4's review (no high). Fix M1 (one confirmed reading per group across every company: a partial unique index for the confirmed state per group and its constraintReasons entry, and lockGroup/discardOthers not relying on the request's companies; a test with a group spanning two companies), L1 (honorifics ji, sahab, bhai, sir, madam dropped in nameAnswers' words(), COMMAND_SYSTEM and the field description told to leave them out, one eval case), L2 (a voice_command_time_past line in TALK_PROMPTS, Hinglish and English, and the mapping), L3 (the Hinglish ready line opens "Screen par aa gaya hai", never "Ho gaya"), L4 (SECURITY §3.4 names Command in both sentences), L6 (commandTypes and command made .default([]) and .optional() for one release, with a test that an older dispatch still parses). Leave M2 and L5 (the lead's at the merge) and L7 (a follow-up) marked so in the Status column. Do not merge main. Run the touched suites and the security suite through heavy.sh, then report: vc1-voice-command fixes. The lead reads the diff; no re-check.

lane: 360
role: fix
branch: feat/j10-discom-packs
run_file: docs/runs/phase4/j10-discom-packs.md
wait_for: none
done_when: report: j10-discom-packs fixes
note: J10's fix round from seat 4's review (no high). Fix all five: 1, the earthing and structural declarations only on the gates after installation (none on portal_registration or feasibility packs), with a test per gate; 2, a pack's PDF read only by a person who holds the customer read the pack's own screen needs (no agent principal, no voice session: app.request_is_person() and the customer grant in files_discom_pack_read and discom_packs_read), with denied tests for agent:orchestrator and a voice session; 3, the inverter count in plain copy ("Two inverters of 5 kW each, three phase" or as the copy rules give it, through ICU plural); 4, the diagram's inverter box holds every line it prints (cap and summarise, or grow the box), with a test of three inverters without phase; 5, one read of the project's packs for the tab, split by gate, the cap per gate. Do not merge main. Run the touched suites and the security suite through heavy.sh, then report: j10-discom-packs fixes. The lead reads the diff; no re-check.

lane: 361
role: prep
branch: feat/vc1-voice-command
run_file: docs/runs/phase6/vc1-voice-command.md
wait_for: none
done_when: report: vc1-voice-command prepped
note: VC1's first prep against main (the lead accepted its fix round d0e43b1a5; no re-check). Take origin/main (30060024c, J7 #359 merged, or later) by a merge commit (slice-integration §5): VC1's migrations (0336–0339 on the branch) move after main's last (0344) with renumber-migrations.mjs and journal times after main's; DATABASE §6's Built number corrected (review L5). Check every function, check and key VC1 redefines against main's latest (none expected beyond its own; confirm app.platform_only_permissions() is untouched, the lead-anonymise trigger is its own, and VOICE_SESSION_MODES and the agent refusal sweep keep main's entries). Review M2: measure /inventory/serials/[id] after the merge and raise its js-budget by 1 kB only if it is over, with the measure in the reason (checks file). Then every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify. Report: vc1-voice-command prepped.

lane: 364
role: prep
branch: feat/vc1-voice-command
run_file: docs/runs/phase6/vc1-voice-command.md
wait_for: none
done_when: report: vc1-voice-command prepped
note: VC1's prep continues (lane 361 blocked at the slice's own journey; parts 1–4 passed on 90471cbba). Fix the three things the prep found, each its own commit: voice-command.spec.ts reads the Tasks section (page.getByRole('region', { name: 'Tasks' }) or the section by aria-labelledby), not its heading; the journey seed's Command sessions leave the Executive's and the General Manager's minutes for today as they were (put each seeded session's minutes back to 0 in the seed's owner transaction, or start them outside today's window), so voice.spec.ts sees 30 minutes left; shrink-0 on the mode radio in voice-screen.tsx (:354, :363). If main has moved past 30060024c, take it in first (renumber after its last). Rerun the parts those fixes touch (lint, typecheck, unit), then the journeys and the Linux baselines, each project on a fresh database, update then verify; voice-start changes only for the third mode. Report: vc1-voice-command prepped.

lane: 367
role: prep
branch: feat/j10-discom-packs
run_file: docs/runs/phase4/j10-discom-packs.md
wait_for: none
done_when: report: j10-discom-packs prepped
note: J10's first prep against main (the lead accepted its fix round 04c7eec3d; no re-check). Take origin/main (e8073244f, RP1a #361, or later) by a merge commit (slice-integration §5): J10's migrations (0341–0343 on the branch) move after main's last (0344, J7's) with renumber-migrations.mjs and journal times after main's. Check every function, check, policy and key J10 redefines against main's latest: files_purpose_check and app.file_purpose_grant() (J6's 0337, or J7's if later: keep every purpose of main and add J10's), app.platform_only_permissions() if touched (J7's 0342 is the latest), the policies on files (J7's files_document_intake_read and the others stay). Then every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify. js-budget.json raises only with the measure in the reason. Report: j10-discom-packs prepped.

lane: 370
role: review
branch: feat/f3-field-jobs
run_file: docs/runs/phase4/f3-field-jobs.md
wait_for: none
done_when: review: f3-field-jobs done
note: Tier A review of F3 (built by seat 3), with the slice-reviewer's checklist and the phase4 design's F3 section: the field app's offline sync (F2's engine) for jobs, surveys, photos with place and time, signatures and arrivals; every pushed command is a domain command with its permission, company and conflict rule; the contacts show only the last four digits; a signature is read by people only; the arrival refuses anyone but a person; no Aadhaar or unmasked identity number reaches the phone, a log or a model; the jest suites and FLD-01's offline day; the web's Survey tab, signature line and arrival recorder with axe. Its 0343 corrected 0342's guards on the slot's database: say whether they should be folded at the prep. Run the security suite on your slot's database (it does not use integrate.sh's 54340, so it may run beside lane 367). Write the findings into the run file's Review section, then review: f3-field-jobs done.

lane: 373
role: prep
branch: feat/dp1-privacy-rights
run_file: docs/runs/phase7/dp1-privacy-rights.md
wait_for: none
done_when: report: dp1-privacy-rights prepped
note: DP1's prep against today's main (its last prep was after #339; since then D2, F4, AU1, TC3, J9, FN5, J6, J4, J7, RP1a and the lint and chromium changes merged). Take origin/main (e8073244f or later) by a merge commit (slice-integration §5); renumber DP1's migrations after main's last (0344, or later if main moves) with journal times after main's. Its review item 12: AU1 and HP1 redefine the same objects; AU1 has merged, so check every function, check and key DP1 redefines against main's latest (app.platform_only_permissions(): J7's 0342 is the latest; the anonymisation scope and its triggers (AU1's 0323, VC1 not yet merged); the notice checks (AU1's 0322); the audit and export definers) and keep every line of main's latest body. Then every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify. js-budget.json raises only with the measure in the reason. Report: dp1-privacy-rights prepped.

lane: 374
role: review
branch: feat/f3-field-jobs
run_file: docs/runs/phase4/f3-field-jobs.md
wait_for: none
done_when: review: f3-field-jobs re-checked
note: Re-check of F3's fix round (your review 6f6cb034e and 7887bc0b5; the fixes up to "report: f3-field-jobs fixes"). For each of the six findings: fixed as the lead's decision and your fix asked, with a test that would fail without it? Finding 1 above all: F4's rule (status not in pending, rejected) in both commands, both insert policies, app.dispatch_arrive() and J6's projects.qc.submit, nothing looser; app.documents_missing() redefined from main's latest body with every line kept plus the refused-photo clause (diff it against main's latest migration defining it); the fake office refuses what the real office refuses; the web case for a scanning file. Anything new at medium or above? Run the touched suites, the field app's jest suites and the security suite on your slot's database (beside lane 373 is fine: it does not use 54340). Write a Re-check entry under the Review section, then review: f3-field-jobs re-checked.

lane: 381
role: ahead
branch: feat/j10-discom-packs
run_file: docs/runs/phase4/j10-discom-packs.md
wait_for: none
done_when: report: j10-discom-packs ahead-prepped on VC1
note: ahead-prep on VC1's head (D4): VC1 changes no checks file and merges tonight; this slice changes no checks file either, so it can merge without the owner's label right after. Make the scratch branch prep/j10-discom-packs from feat/j10-discom-packs, push it, and take in by merge commits origin/main (19776343d or later: HR2 #364, #363) and then VC1's head origin/feat/vc1-voice-command (0f99737d0 or later; VC1's migrations are 0349–0352). Renumber this slice's migrations after VC1's 0352 with renumber-migrations.mjs against VC1's head, journal times after VC1's last; db:generate no changes; DATABASE's numbers corrected. Redefinitions: files_purpose_check and app.file_purpose_grant() keep every purpose of main's latest (J6's, J7's) plus J10's; the files policies (J7's files_document_intake_read and the others) stay; app.request_is_person() grant to app_reader as J10's fix made it. Also app.platform_only_permissions() if touched (J7's 0342 is the latest). js-budget must hold with no change (this slice changes no checks file: if a page fails, stop and report, do not raise). Every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify. Push every 10 minutes. Report: j10-discom-packs ahead-prepped on VC1. The lead opens the pull request after VC1 merges.

lane: 384
role: ahead
branch: prep/f3-field-jobs
run_file: docs/runs/phase4/f3-field-jobs.md
wait_for: none
done_when: report: f3-field-jobs ahead-prepped on VC1
note: ahead-prep on VC1's head (D4). Make the scratch branch prep/f3-field-jobs from feat/f3-field-jobs, push it, and take in by merge commits origin/main (the docs #367 merged, or later) and then VC1's head origin/feat/vc1-voice-command (fba3bb18b or later; migrations 0349–0352). Renumber this slice's migrations after VC1's 0352 with renumber-migrations.mjs against VC1's head, journal times after; db:generate no changes; DATABASE's numbers corrected. Redefinitions: app.documents_missing() (every line of main's latest plus the refused-photo clause), J6's qc submit rule (F4's upload rule), D2's dispatch definers, app.platform_only_permissions() if touched (J7's 0342). js-budget.json: the menu slice has merged, so drop any raise this slice added to a shared page if it passes without it; its own pages at measure plus 5 % with the measure. Every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify. Push every 10 minutes. Report: f3-field-jobs ahead-prepped on VC1. AG1, J10 and J8 (also ahead-prepped on VC1 from 0353) merge first; the lead renumbers and re-checks after each.

lane: 403
role: prep
branch: prep/j8-dcr-loan-gates
run_file: docs/runs/phase4/j8-dcr-loan-gates.md
wait_for: none
done_when: report: j8-dcr-loan-gates ahead-prepped on HR3, the list fixed
note: finish J8's ahead-prep (the lead's VM, e7d2b3aee: every integrate.sh part passed; the update runs passed; every full verify failed only on D2's dispatch-list.png, which then shows J8's seeded panel dispatch; it passes alone). The lead's decision: the fix is J8's seed, not D2's picture: J8's journey seed puts its panel dispatch where D2's list picture does not look (another company or hub than the one D2's dispatch-list snaps, or a state D2's list view leaves out), so the picture again holds only D2's own rows. Then take origin/main in by a merge commit (HR3 #365 merged as 0e0856ac1; en.json via merge-json.py; nothing else expected), rerun the unit part, and the journeys: each project on a fresh database, update then verify in full, nothing may change on verify. Push prep/j8-dcr-loan-gates and report: j8-dcr-loan-gates ahead-prepped on HR3, the list fixed. The lead opens the pull request from that head.

lane: 405
role: prep
branch: prep/j8-dcr-loan-gates
run_file: docs/runs/phase4/j8-dcr-loan-gates.md
wait_for: none
done_when: report: j8-dcr-loan-gates ahead-prepped on HR3, the list fixed
note: the lead takes your blocked report (0186a8183): you are right, the seed cannot move it. The lead's decision: the fix is D2's picture, which should never have read rows other journeys leave in company 1's Ready view: in apps/web/e2e/dispatch.spec.ts, the dispatch-list snap masks every row of the Ready table except D2's own dispatch (or snaps D2's row and the table's header alone), with a comment saying why; no change to users.ts, no checks file. Remake dispatch-list.png on each project (fresh database, update then verify in full); nothing else may change on verify. Push prep/j8-dcr-loan-gates and report: j8-dcr-loan-gates ahead-prepped on HR3, the list fixed. The lead opens J8's pull request from that head.
