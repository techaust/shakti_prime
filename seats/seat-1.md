seat: 1
max_agents: 2
updated: 03-12-2026 19:50 UTC
note: protocol v2.1 (seats/readme.md: the brief and ahead roles are new); the push of 01-12 to 07-12-2026. Start lanes in the order listed. Usage reading 03-12-2026 09:00 UTC: 89 of its weekly bar against a line of 104, resetting at 10:00 UTC today: 4 agents. Overnight 03-12 (the 09:00 reading is over 5 hours old, D6): at most 2 agents (seat 3: 1, above its line); a running agent finishes its lane.

lane: 272
role: brief
branch: feat/ag1-sizing-agent
run_file: docs/runs/phase6/ag1-sizing-agent.md
wait_for: none
done_when: brief: ag1-sizing-agent drafted
note: Phase 6 design §3 and AG1's section (Sizing & Quote agent; needs AU1, queued on feat/au1-autonomy: read its run file docs/runs/phase6/au1-autonomy.md there). Tier A. The agent proposes quotes only after a person's sizing (decision 2 of phase6 §2).

lane: 284
role: brief
branch: feat/vc1-voice-command
run_file: docs/runs/phase6/vc1-voice-command.md
wait_for: none
done_when: brief: vc1-voice-command drafted
note: Phase 6 design, VC1 (Voice Command mode; needs AU1, queued on feat/au1-autonomy). Tier A. Command for Executives and General Managers, confirmed by a tap; the speaker's permissions only. (Replaces lane 282 of seat 4, never started.)

lane: 294
role: brief
branch: feat/sr1-sessions-lockout
run_file: docs/runs/phase7/sr1-sessions-lockout.md
wait_for: none
done_when: brief: sr1-sessions-lockout drafted
note: The slice after SR1 part two (queued on feat/sr1-hardening: read docs/runs/phase7/sr1-security-review.md there), from the owner's decisions of 01-12-2026 in docs/11-decisions.md: SR1-M1 (website sessions end 12 hours after sign-in, password and authenticator again; the field app keeps 30 days but asks for the authenticator code again every 12 hours for the three roles that use one) and SR1-M3 (an account-wide cap of 50 failed sign-ins an hour from any address, answered with the same locked wait; the owner's mail on a lock stays). Also SR1 review item 9 and the mail on a reused authenticator code (STATUS's follow-ups). Tier A. It builds after SR1 part two merges.

lane: 295
role: review
branch: fix/shell-menu-budget
run_file: docs/runs/phase3/shell-menu-budget.md
wait_for: report: shell-menu-budget done
done_when: review: shell-menu-budget done
note: Tier B; built on seat 4. Check above all: no client module imports nav.ts's table or a per-entry icon (grep the build's client chunks), the same entries for every role, and no checks file changed.

lane: 309
role: prep
branch: feat/j7-whatsapp-documents
run_file: docs/runs/phase4/j7-whatsapp-documents.md
wait_for: none
done_when: report: j7-whatsapp-documents prepped
note: The lead's answer to J7's prep block (the Integration prep entry): the fix is the spec's, as the entry says. In apps/web/e2e/document-collection.spec.ts put the Project Manager's block in test.describe.configure({ mode: 'serial' }) with the "asks the customer on WhatsApp for a step's papers, once a day" test (:66) first, so its project-documents picture is taken before :22 files and rejects. Commit it. If main moved past 31e56c06, take it in first (the prep steps of §5). Then, one project at a time on a fresh database (fresh-db.sh on your own slot), remake the three project-documents pictures with --update-snapshots=all --grep "once a day", look at each, then run each project's whole journey set without updating on a fresh database: it must pass with nothing changed. Commit the pictures, add to the Integration prep entry, commit "report: j7-whatsapp-documents prepped" and push. Run before lane 308.

lane: 308
role: review
branch: fix/shell-menu-budget
run_file: docs/runs/phase3/shell-menu-budget.md
wait_for: report: shell-menu-budget fixes
done_when: review: shell-menu-budget re-checked
note: The re-check of the fix round (your finding 1 was high): read only the fix diff and its report. Check that no staff page's HTML carries icon path data, the sprite route is cached and versioned and leaks nothing, the JavaScript saving holds, the icons look the same, and findings 3 and 4 are fixed. Write a "Re-check" entry under the Review section and commit "review: shell-menu-budget re-checked".

lane: 315
role: prep
branch: fix/shell-menu-budget
run_file: docs/runs/phase3/shell-menu-budget.md
wait_for: none
done_when: report: shell-menu-budget prepped
note: Its prep against main as it is when the lane starts (D2 merged; #350, the minimatch fix, may merge while you run: if pnpm audit fails on GHSA-cf2h-pxjq-68xw or GHSA-c859-jr93-m5j4, take origin/fix/minimatch-advisory in too and say so). No migrations, no checks file: keep it that way. Then the journeys and Linux baselines on fresh databases: no picture should change (the menu is masked in every baseline); if one does, say which and why. The review's new low finding 5 (the sprite route answers any version) is a follow-up, not this lane's.

lane: 324
role: prep
branch: feat/tc4-connector-updates
run_file: docs/runs/phase5/tc4-connector-updates.md
wait_for: none
done_when: report: tc4-connector-updates prepped after f4
note: Its prep against main as it is (7e0c3bd8: D2, #350 and F4 merged since its prep after #339), to settle the conflicts now; the chain ahead of it (AU1, TC3, J9, FN5) means one more light re-take before its pull request. Carry every line of main's latest in each redefinition (D2's 0306, 0309, 0310, 0314; F4's 0318). Drop its js-budget.json raises wherever the page passes without them. Its release workflow (tally-connector-release.yml) stays as reviewed. Commit "report: tc4-connector-updates prepped after f4".

lane: 343
role: review
branch: feat/hr2-attendance-review
run_file: docs/runs/phase5/hr2-attendance-review.md
wait_for: none
done_when: review: hr2-attendance-review done
note: Tier B; built on seat 2 (early check read and accepted by the lead). Check above all: a team approver decides only for the people they manage and never their own day, the one classifier decides every day (no second copy), a regularisation never sets a future time and stays inside the day's window, the review guard refuses a check-in not marked for review, leave reads give dates only, the selfie stays behind its readers, HR4's month totals come from the classifier.

lane: 345
role: review
branch: feat/hr3-incentives
run_file: docs/runs/phase5/hr3-incentives.md
wait_for: none
done_when: review: hr3-incentives done
note: Tier A; built on seat 4 (early check read and accepted by the lead). Check above all: an incentive is released only when receipts pay the order (TC3's rule and finding 8), finance.order.unpaid withdraws only what a payment released, repeated or out-of-order events never release or withdraw twice, a rule never pays back in time, pay reaches only hr.incentive.read's readers on both pools, no agent reads or writes any of it, and the rounding sums to the paisa.

lane: 346
role: review
branch: feat/ag1-sizing-agent
run_file: docs/runs/phase6/ag1-sizing-agent.md
wait_for: none
done_when: review: ag1-sizing-agent done
note: Tier A; built on seat 4 (early check read and accepted by the lead). Check above all: the agent proposes only after a person's sizing, no price or cost in its run, trace, action, audit row or prompt, customer text only in the untrusted part with the filter's order, Automatic only through AU1's rule with sizing_changed refusals, the injection set fails safely, agent:sizing holds no finance.cost.read or procurement.rate.read.

lane: 353
role: fix
branch: feat/ag1-sizing-agent
run_file: docs/runs/phase6/ag1-sizing-agent.md
wait_for: none
done_when: report: ag1-sizing-agent fixes
note: AG1's fix round, all five findings of your review (seat 4 built it; it has no free agent). 1: count only a withdraw of a draft as the undo (the row as locked, before the transition) and a test that a sent agent-made quote, withdrawn, demotes nothing. 2: re-check the live quote at execution: buildQuote() refuses an agent principal's input carrying sizingId while the lead has a draft, sent or accepted quote (a conflict with a new catalogue reason and its sentence in en.json), so AU1's execute() files it for a person; a domain test of an Automatic run answered after a person's quote. 3: SECURITY §10's Sizing & Quote section, DATABASE line 373's undo case, SECURITY line 379's two field kinds and 4,000 characters. 4: the cost rows written in beforeAll as the migrator, seen by it and not by the agent. 5: no Approve these lines when sizedAgain; the way back to the Inbox and the lead's plain builder. Do not merge main. Run the touched suites and the security suite through heavy.sh, then report: ag1-sizing-agent fixes. The lead reads the diff; no re-check.

lane: 356
role: prep
branch: feat/hr2-attendance-review
run_file: docs/runs/phase5/hr2-attendance-review.md
wait_for: none
done_when: report: hr2-attendance-review prepped
note: HR2's first prep against main (the lead accepted its fix round 60d4b67e4; no re-check). Take origin/main by a merge commit (slice-integration §5): HR2's migrations 0337–0339 move after main's last (0340 today, or later if main moves) with renumber-migrations.mjs; check every function, check and key HR2 redefines against main's latest (app.platform_only_permissions() if touched: the latest is J9's 0328, or J7's 0342 once #359 merges; attendance and F4's definers; FN5's guards), then every integrate.sh part, the journeys and the Linux baselines (each project on a fresh database, update then verify), as a seat's prep does. js-budget.json is a checks file: raise only with the measure in the reason. Report: hr2-attendance-review prepped. (Lane 349, HR3's re-check, was withdrawn: the lead runs it.)

lane: 366
role: prep
branch: feat/ag1-sizing-agent
run_file: docs/runs/phase6/ag1-sizing-agent.md
wait_for: none
done_when: report: ag1-sizing-agent prepped
note: AG1's first prep against main (the lead accepted its fix round ee413a674; no re-check). Take origin/main (e8073244f, RP1a #361 merged, or later) by a merge commit (slice-integration §5): AG1's migrations move after main's last (0344) with renumber-migrations.mjs and journal times after main's. AG1's 0337 redefines AU1's app.agent_note_reversal() (0321) plus one case: diff it against main's latest body line by line (AU1's 0321 unless a later migration redefined it) and keep every line. Check the agent refusal sweep and AGENT_MATRIX keep main's entries. Then every integrate.sh part, the journeys (sizing-agent.spec.ts included) and the Linux baselines, each project on a fresh database, update then verify. js-budget.json raises only with the measure in the reason. Report: ag1-sizing-agent prepped.

lane: 372
role: prep
branch: feat/tc4-connector-updates
run_file: docs/runs/phase5/tc4-connector-updates.md
wait_for: none
done_when: report: tc4-connector-updates prepped
note: TC4's prep against today's main (its last prep was after #339; since then D2, F4, AU1, TC3, J9, FN5, J6, J4, J7, RP1a and the lint and chromium changes merged). Take origin/main (e8073244f or later) by a merge commit (slice-integration §5); renumber TC4's migrations after main's last (0344) if it has any, journal times after main's; check every function, check and key it redefines against main's latest (TC3's tally tables and definers from 0324–0326 above all, app.platform_only_permissions() if touched: J7's 0342 is the latest). Its release workflow is a checks file (.github/): keep it as built, and say in the report exactly which checks files the branch changes. Then every integrate.sh part, the Tally connector's own tests (Windows-only steps are CI's), the journeys and the Linux baselines, each project on a fresh database, update then verify. Report: tc4-connector-updates prepped.

lane: 377
role: prep
branch: feat/sr1-hardening
run_file: docs/runs/phase7/sr1-security-review.md
wait_for: none
done_when: report: sr1-security-review prepped after the menu
note: SR1 part two's re-take against today's main (PR #348, label hold, the lead's; its last prep was after D2). Take origin/main (650f41bb9, the menu slice #352 merged, or later) by a merge commit (slice-integration §5): its migrations move after main's last (0344) with renumber-migrations.mjs and journal times after main's. Check every function, check, policy and key it redefines against main's latest (app.platform_only_permissions(): J7's 0342 is the latest; the realtime.messages policies; the auth and session definers), every line of main's latest body kept. With the menu slice merged, drop any budget raise SR1-2 added to a shared page where the page passes without it. Review item 10 (the ASVS rows in docs/04-architecture-appendix/asvs-l2.md) current with the merged slices. Then every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify. Do not touch the PR or its label. Report: sr1-security-review prepped after the menu.

lane: 382
role: ahead
branch: prep/j8-dcr-loan-gates
run_file: docs/runs/phase4/j8-dcr-loan-gates.md
wait_for: none
done_when: report: j8-dcr-loan-gates ahead-prepped on VC1
note: ahead-prep on VC1's head (D4): VC1 changes no checks file and merges tonight; this slice changes no checks file either, so it can merge without the owner's label right after. Make the scratch branch prep/j8-dcr-loan-gates from feat/j8-dcr-loan-gates, push it, and take in by merge commits origin/main (19776343d or later: HR2 #364, #363) and then VC1's head origin/feat/vc1-voice-command (0f99737d0 or later; VC1's migrations are 0349–0352). Renumber this slice's migrations after VC1's 0352 with renumber-migrations.mjs against VC1's head, journal times after VC1's last; db:generate no changes; DATABASE's numbers corrected. Redefinitions: app.dispatch_gate() (0316), app.dispatch_depart() (0306) and app.subsidy_applications_guard() (J4's 0340): each keeps every line of main's latest body plus J8's block (diff each). Also app.platform_only_permissions() if touched (J7's 0342 is the latest). js-budget must hold with no change (this slice changes no checks file: if a page fails, stop and report, do not raise). Every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify. Push every 10 minutes. Report: j8-dcr-loan-gates ahead-prepped on VC1. The lead opens the pull request after VC1 merges.

lane: 386
role: ahead
branch: prep/hp1-help
run_file: docs/runs/phase7/hp1-help.md
wait_for: none
done_when: report: hp1-help ahead-prepped on VC1
note: ahead-prep on VC1's head (D4). Make the scratch branch prep/hp1-help from feat/hp1-help, push it, and take in by merge commits origin/main (the docs #367 merged, or later) and then VC1's head origin/feat/vc1-voice-command (fba3bb18b or later; migrations 0349–0352). Renumber this slice's migrations after VC1's 0352 with renumber-migrations.mjs against VC1's head, journal times after; db:generate no changes; DATABASE's numbers corrected. Redefinitions: every object HP1 and AU1 both define (DP1's review item 12), against main's latest; add help files for VC1's and HR2's screens if HP1's rule covers them, or list them as left out. js-budget.json: the menu slice has merged, so drop any raise this slice added to a shared page if it passes without it; its own pages at measure plus 5 % with the measure. Every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify. Push every 10 minutes. Report: hp1-help ahead-prepped on VC1. AG1, J10 and J8 (also ahead-prepped on VC1 from 0353) merge first; the lead renumbers and re-checks after each.

lane: 387
role: ahead
branch: prep/hp1-help
run_file: docs/runs/phase7/hp1-help.md
wait_for: none
done_when: report: hp1-help ahead-prepped on VC1
note: continue HP1's ahead-prep (lane 386 blocked at the lint, prep/hp1-help 775cf236f). The lead's fix is PR #368 (unmasked-fields.test.ts reads the registry through one narrow view: the file alone 1.57 GB, the packages/domain/src part 3.26 GB on main). Once #368 has merged into main, take origin/main into prep/hp1-help by a merge commit (no conflict expected; HP1's migrations stay 0353–0356 after VC1's 0352), then continue from part 1 (lint) through every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify. If #368 has not merged when you start, wait: check `git log origin/main --oneline -5` for "#368" every few minutes. Report: hp1-help ahead-prepped on VC1.

lane: 391
role: fix
branch: fix/slot-cancel-confirmed
run_file: none
wait_for: none
done_when: report: slot-cancel-confirmed done
note: a defect on main found by AG2's builder: `projects.slot.cancel` (packages/domain/src/commands/projects/schedule-slots.ts, cancelSlot) moves a confirmed visit to cancelled but leaves confirmed_at and confirmed_by set, so schedule_slots_confirmed_check (0285: state in (confirmed, done) = (confirmed_at and confirmed_by not null)) refuses it with 23514; J5's tests only cancel proposed visits. The lead's decision: no migration; the cancel clears confirmed_at and confirmed_by (writeSlot with them null) when the visit was confirmed; who confirmed it stays in the audit row (add `confirmedBy` and `confirmedAt` to the audit's before when present, labelled in apps/web/src/screens/audit.ts if new keys). Check every other path that leaves confirmed or done (the reschedule or move of a confirmed visit, J9's visit offers and any definer writing schedule_slots) for the same flaw and fix the same way, or say there is none. Tests in packages/domain/tests/commands/schedule.test.ts: cancel a confirmed visit (passes, fields cleared, audit holds them), and the same for any other path found. Run the schedule tests, the domain unit tests, typecheck, eslint on packages/domain, and the security suite through heavy.sh. This branch is new from main; commit with clear subjects, push, then report: slot-cancel-confirmed done (the lead opens the pull request).

lane: 393
role: review
branch: feat/j11-handover-cmc
run_file: docs/runs/phase4/j11-handover-cmc.md
wait_for: none
done_when: review: j11-handover-cmc done
note: Tier A review of J11 (handover and CMC, built by seat 3), with the slice-reviewer's checklist and the phase4 design's J11 section. Check above all: the handover kit's PDF (rendered light by headless Chromium from an HTML template) carries no identity number unmasked and reaches only the people the project's and the customer's reads allow; the three definers (request_handover_kit among them) check their permission and company and are people only where the brief says; the milestones and app.whatsapp_queue_milestone() keep every line of main's latest bodies (J9's 0331 or later) plus J11's; customer messages only through approved templates; the CMC renewal dates and states; the reminder run under projects.reminders.process; J1's handover_kit and register_warranty effects flipped to built; EXPLAIN for the new reads; the journeys with axe. Run the whole security suite on your slot's database. Write the findings into the run file's Review section, then review: j11-handover-cmc done.

lane: 396
role: review
branch: feat/ag2-orchestrator
run_file: docs/runs/phase6/ag2-orchestrator.md
wait_for: none
done_when: review: ag2-orchestrator done
note: Tier A review of AG2, the Project Orchestrator (built in the lead's VM), with the slice-reviewer's checklist, the phase6 design §2 point 3 and §5 AG2. Check above all: agent:orchestrator keeps its declared grants only (no finance.cost.read, procurement.rate.read, documents.sensitive.read, or any write beyond its three action types), acts only through commands with AU1's autonomy (Shadow first), and customer messages go only through approved templates and the WhatsApp rules; customer WhatsApp content is untrusted (the injection set fails safe); the SLA clock and its named defaults; app.agent_note_reversal() keeps every line of main's latest body (AU1's 0321 or a later one) plus AG2's branches; project_sla_alerts' row security and its definers; the filter's refusals and the five reason codes; the Inbox cards read under the viewer; the 07:30 IST schedule in schedules.ts and qstash-schedules.ts; NOTICE_EVENT_TYPES carries projects.sla.alerted. Run the whole security suite on your slot's database. Write the findings into the run file's Review section, then review: ag2-orchestrator done.

lane: 398
role: review
branch: feat/ag2-orchestrator
run_file: docs/runs/phase6/ag2-orchestrator.md
wait_for: none
done_when: review: ag2-orchestrator re-checked
note: Re-check of AG2's fix round (your review; the fixes up to "report: ag2-orchestrator fixes", cbaaadf56, which also took main in at 7f7ab2a6). Above all the two high: 1, recordReversal() only when the visit was proposed before the cancel, the definer's confirmed_at clause gone, and the tests both ways, against main's #370 cancel; 2, the scan's cursor hands on the rest (body strict, deduplicationId of the IST day and the cursor, publishWorkerRun() when out of time), tested for a cut-short call and company 2. Then 3 (rejectedHoldDays 7, a named default) and 4 to 9. Note: AG2's migrations are 0356–0357 on the branch while main now has HR3's 0356–0357: an integration note, not a finding (the prep renumbers). Run the touched suites and the whole security suite on your slot's database (J9's visits race test is a known flake). Write a Re-check entry under the Review section, then review: ag2-orchestrator re-checked.

lane: 399
role: build
branch: feat/hr4-ca-export
run_file: docs/runs/phase5/hr4-ca-export.md
wait_for: none
done_when: report: hr4-ca-export early check
note: continue HR4's build, started in the lead's VM and stopped at 380574112 ("wip(hr): hr4 salary sheet tables, policies and definers") when the lead's account neared its 5-hour limit; main is already merged in (9697af7eb). Read the run file's brief and the branch's work so far, then go on from there: the pure functions, commands, queries, contracts. Migrations after main's last (0357, HR3's; renumber if main moved), journal times after main's; any function you redefine (app.platform_only_permissions(): HR3's 0357 is the latest; HR2's and HR3's objects) starts from main's latest body with every line kept; nothing invented that the client or the CA must give. Stop at the run file's early check: push report: hr4-ca-export early check; the lead answers in a lane of its own.

lane: 401
role: fix
branch: feat/ag2-orchestrator
run_file: docs/runs/phase6/ag2-orchestrator.md
wait_for: none
done_when: report: ag2-orchestrator fixes 2
note: close your re-check's open points on AG2 (the lead's account is near its limit, so this round is yours): N1 (medium: the rejected hold for the Suggest level too, with its test) and the three new lows as your re-check proposes; also give finding 4's race a test if it can be made deterministic, or say why not. Do not merge main (the prep renumbers AG2's migrations after HR3's 0357). Run the touched suites and the security suite's orchestrator and agent files through heavy.sh, then report: ag2-orchestrator fixes 2. The lead reads the diff; no further re-check.

lane: 406
role: prep
branch: feat/ag3-chief-of-staff
run_file: docs/runs/phase6/ag3-chief-of-staff.md
wait_for: none
done_when: report: ag3-chief-of-staff prepped after HR3
note: first prep against today's main (0e0856ac1: HR3 #365, #370, J10, VC1 merged; or later). Take origin/main by a merge commit (slice-integration §5); renumber this slice's migrations after main's last (0357) with renumber-migrations.mjs, journal times after main's; db:generate no changes; DATABASE's numbers corrected. Redefinitions against main's latest, every line kept: app.role_may_hold() (J9's 0328 unless later), app.platform_only_permissions() (HR3's 0357 is the latest), the notice checks (AU1's 0322 or later), AU1's objects; at the merge with AG1 later, both add amount_in_answer and cost_in_answer: keep one of each. js-budget.json: the menu slice has merged; drop any raise of a shared page that passes without it; new pages at measure plus 5 % with the measure. Every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify (J9's visits race test and fail-closed's pin_codes case are known: rerun once, clearing db's vitest results cache for the latter). Report: ag3-chief-of-staff prepped after HR3. J8 (0358–0359) and AG1 merge before it: the lead renumbers at its pull request.

lane: 409
role: build
branch: feat/hr4-ca-export
run_file: docs/runs/phase5/hr4-ca-export.md
wait_for: none
done_when: report: hr4-ca-export done
note: continue. The lead read the early check (03-12): accepted, every decision as you made it (the brief's first choices where it asked the lead to confirm; the two extra definers and queries; salary_sheet_inputs_changed; the frozen lines; the two restrictive file policies). Go on to done: the screens and their actions through executeCommand()/executeQuery(), the file (its columns are the brief's; nothing the CA must give is invented: name any open column as a named default), en.json and copy-lint's button keys, the journeys with axe (run them; Linux pictures are the lead's prep), EXPLAIN for the reads, js-budget for new pages (measure plus 5 %, the measure in the reason), the documents, the whole security suite, the whole-repository lint and build last. Report: hr4-ca-export done.

lane: 410
role: prep
branch: feat/ag3-chief-of-staff
run_file: docs/runs/phase6/ag3-chief-of-staff.md
wait_for: none
done_when: report: ag3-chief-of-staff prepped after HR3
note: continue AG3's prep (lane 406 blocked at the journeys: triage.spec.ts:28 counts every "Shadow only. There is no action for this yet" on Admin › Agents and expects 2; AG3's own shadow-only agents.briefing.compose adds a third). The lead's decision: the count is the Triage agent's own, so scope the locator in apps/web/e2e/triage.spec.ts to the Triage agent's section of the page (its heading's region), keeping the expected 2, with a comment saying why; nothing else changes. Then the journeys and the Linux baselines from where you stopped: each project on a fresh database, update then verify in full; nothing may change on verify; the merge and the four integrate.sh parts stand for the tree. Report: ag3-chief-of-staff prepped after HR3.

lane: 411
role: prep
branch: feat/ag3-chief-of-staff
run_file: docs/runs/phase6/ag3-chief-of-staff.md
wait_for: none
done_when: report: ag3-chief-of-staff prepped after HR3, contrast fixed
note: continue AG3's prep (blocked at desktop-dark, b9af96c86: the briefing card's check links fail colour contrast, 4.03:1 on dark). The lead's decision: briefing-card.tsx:90 uses `text-accent-text` as ask-screen.tsx and visit-offers.tsx do (a token, no hard-coded colour); check every other link or text on the card for the same, and the card's unit test if it names the class. Then rerun the web unit tests and lint on the folder, and the journeys: desktop-light again (the card's picture may change) and desktop-dark and phone, each on a fresh database, update then verify in full; nothing may change on verify. Report: ag3-chief-of-staff prepped after HR3, contrast fixed.

lane: 415
role: prep
branch: feat/r2-returns-surplus
run_file: docs/runs/phase3/r2-returns-surplus.md
wait_for: none
done_when: report: r2-returns-surplus prepped after J8
note: R2's first prep (re-checked 02d9bb6f3: nothing blocks). Its second fix round already took main 42c7617c0 (J8) in, migrations 0360–0361. If main has moved, take it in by a merge commit and renumber after main's last. The lead confirms the widened R3 `return_supplier` registry row (a quarantined serial goes back to its supplier from where it is); record "the lead confirmed" in the run file. Every redefinition keeps every line of main's latest (stock_move, bins_guard, line_availability, dispatch_deliver, dispatch_cancel, dispatch_depart from J8's 0359, J8's dcr_pick_lines and dcr_dispatch_stamp): diff each on the merged tree. js-budget.json: R2's five pages and the picking page's raise with their measures (the menu slice has merged: drop the picking page's raise if it passes without it). Every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify in full; D2's dispatch-sheet pictures change (Record a return and Log leftovers on a delivered delivery): remake them; known flakes rerun once. Report: r2-returns-surplus prepped after J8.

lane: 417
role: prep
branch: feat/r2-returns-surplus
run_file: docs/runs/phase3/r2-returns-surplus.md
wait_for: none
done_when: report: r2-returns-surplus prepped after J8, its two fixes in
note: continue R2's prep (blocked at desktop-light). The lead decides both as your entry proposes: labels.spec.ts line 61 counts 6, naming R2's leftover bin JS-01 in the comment (as R3's fix did); js-budget.json's documents["/leads"].maxKb goes to 52 with the line "Raised by 1 kB on 04-12-2026 for R2's sentences and the shell's Returns and Leftover stock entries: measured 51.4 kB". Then integrate.sh part 1 (format and lint) and part 4 (js-budget), and the three projects from desktop-light, each on a fresh database, update then verify in full. Report: r2-returns-surplus prepped after J8, its two fixes in.

lane: 419
role: fix
branch: feat/hr4-ca-export
run_file: docs/runs/phase5/hr4-ca-export.md
wait_for: none
done_when: report: hr4-ca-export fixes
note: HR4's fix round from seat 4's review (no high). Fix all six as the review proposes: M1, app.salary_sheet_issue() reads the month's runs once (lock them, or take them into one set the three checks and the insert all use), so a run changing between the reads cannot make a version disagree with itself, with a test where a run changes during the issue; L1, minutes worked on a day of approved leave follow brief point 4 (do not count them as time beyond the shift unless the brief says so: name the rule in the run file); L2, snapshots of the months list and the check's people grid on wide and phone; L3, the file route compares the [month] segment with the version's month and answers nothing for a mismatch; L4, a month counts as over only after HR2's day window of its last day ends (a named default or HR2's own window); L5, Make the sheet on a month without one in the months list as brief point 12 says, or the deviation recorded. Do not merge main. Run the touched suites and the security suite through heavy.sh, then report: hr4-ca-export fixes. The lead reads the diff.

lane: 420
role: prep
branch: feat/hr4-ca-export
run_file: docs/runs/phase5/hr4-ca-export.md
wait_for: none
done_when: report: hr4-ca-export prepped after J8
note: HR4's first prep against today's main (42c7617c0 or later; HR4's fixes accepted by the lead, 507e8ced4). Take origin/main by a merge commit (slice-integration §5); renumber HR4's migrations after main's last (0359) with renumber-migrations.mjs, journal times after; fold the fix migration into HR4's RLS migration if it has not reached main (it has not), or keep it separate; db:generate no changes; DATABASE's numbers corrected. Redefinitions against main's latest, every line kept: app.platform_only_permissions() (HR3's 0357), HR2's and HR3's objects, FN5's reimbursement objects (the issue locks expense_reimbursements in share mode: check FN5's run takes no lock that inverts that order). js-budget.json: HR4's pages at measure plus 5 % with the measure (the /leads document is 51 on main; FN6 raises it to 52 when it merges: if HR4 measures over 51, raise by 1 kB with the measure). Every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify in full (known flakes rerun once). Report: hr4-ca-export prepped after J8.
