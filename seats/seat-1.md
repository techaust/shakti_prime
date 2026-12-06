seat: 1
max_agents: 0
updated: 06-12-2026 07:35 UTC
note: END OF DAY (lead, 06-12-2026 07:35 UTC): the push of 01-12 to 07-12-2026 is closed. Every item in flight has merged (G6 #397, G5 #398 last). No lane is open and none will be added: start no agent, stop any running one after its push, and close this session. The next lead session starts with "start the day" and briefs the seats afresh. Protocol v2.1 (seats/readme.md).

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

lane: 349
role: review
branch: feat/hr3-incentives
run_file: docs/runs/phase5/hr3-incentives.md
wait_for: report: hr3-incentives fixes
done_when: review: hr3-incentives re-checked
note: The re-check of HR3's fix round (your H1 was high): read only the fix diff and its report; confirm H1 (the payee lookup), M1 (TC3's paid rule), M2 (the lock order and its race test), M3 and M4 and the lows. Write a "Re-check" entry and commit "review: hr3-incentives re-checked".

lane: 352
role: build
branch: feat/dp1b-privacy-coverage
run_file: docs/runs/phase7/dp1b-privacy-coverage.md
wait_for: none
done_when: report: dp1b-privacy-coverage early check
note: Tier A; stop at the early check. The brief is final (the lead confirmed points 1 to 11 on 04-12-2026). main is already taken in (c4b01abce, after DP1 #375, F3, FN6, AG1): read DP1's merged code on main (the erasure and copy paths, the anonymisation, the privacy request cases). Every function or check you redefine keeps every line of main's latest body (files_purpose_check: DP1's 0366; app.file_purpose_grant(): F3's 0365; platform_only_permissions: HR3's 0357). Migrations after main's last (0372) with later journal times; HP1 (#376, 0373 to 0376) may merge first, then the lead renumbers. Point 8's third parties go to "For the owner", not into code. Usage reading is stale (last 03-12 09:00): at most 2 agents on this seat.


lane: 355
role: build
branch: feat/dp1b-privacy-coverage
run_file: docs/runs/phase7/dp1b-privacy-coverage.md
wait_for: none
done_when: report: dp1b-privacy-coverage done
note: continue. The lead read the early check (04-12-2026) and accepts it, with assumptions 1 to 12 as named defaults. Two changes: (a) assumption 4, the bank-proof papers left out of a person's copy, also goes under "For the owner" as a question for the legal adviser (a person's own bank detail may belong in their copy); keep it out until answered. (b) The "holds nothing yet" entries (job_photo, receipt, selfie) are right: F4 stores attendance_selfie and expense_receipt, which you classified. HP1 (#376, role_guide) and J11 (handover_kit_pdf) may merge before this slice; the guard will name them at the lead's re-take, so add nothing for them now. Go on to the case page and dialog, the privacy notice lines, e2e/privacy.spec.ts, the AGENTS §6 and add-table line and the documents of point 13. Usage reading is stale: at most 2 agents on this seat.

lane: 360
role: fix
branch: feat/dp1b-privacy-coverage
run_file: docs/runs/phase7/dp1b-privacy-coverage.md
wait_for: none
done_when: report: dp1b-privacy-coverage fixes
note: Fix every finding of the review of 04-12 (655c8ad66). High 1: an erasure of a customer whole also takes every file that carries the customer's files.account_id (an unfiled customer_document upload included), marked deleted and given to the worker as the others; a test with an unfiled upload. High 2: the guard also flags a person-shaped column (name, phone, email, address, the PERSON_REFERENCE_COLUMNS shapes) on a table that declares a side but does not list that column; tests that add contacts.alt_phone and attendance_events.customer_phone in a rolled-back transaction and expect both named. Medium 3: a lead's copy carries signatures and identity papers only of the requesting person (the same rule as the people and phones parts: filled only when the customer has a single person, or matched to the person); a two-person test. Lows 4 to 8 as the review proposes (5: every kind but bank_proof, PAN by its last four; 6: government_records only under a scheme, the dialog's sentence true for each reason; 7: make the guard's purpose case able to fail, count the kept walk, unavailability's record matching the SQL; 8: lock the threads in the core, order by id for update). Edit your own 0373 (no merge has taken it). Then the touched suites, typecheck, lint, the whole-repo pnpm lint, the journeys of privacy.spec.ts. Usage reading is stale: at most 2 agents on this seat.

lane: 363
role: fix
branch: feat/dp1b-privacy-coverage
run_file: docs/runs/phase7/dp1b-privacy-coverage.md
wait_for: none
done_when: report: dp1b-privacy-coverage fixes 2
note: Fix the re-check's finding 9 (d7dc76f6e), the remainder of high 2: in coverage.ts fateCovers(), a 'rows' fate (erase or erasedWhole) covers a person-shaped column only when the entry says every row about the person goes (an allRows flag set only where the SQL deletes or blanks every such row); otherwise the column must be under keeps or checked with why. byPurpose also requires keeps or checked. ownRule stays covering. Classify today's 23 columns again under the stricter rule (the guard must still pass on main's schema), and add the reviewer's four probes (activities.caller_phone, visit_offers.contact_email, files.uploader_phone, webhook_inbox.sender_name) as rolled-back cases that the guard must name. DATABASE §7's guard sentence to match. Then the contracts and db privacy suites, typecheck, lint, the whole-repo pnpm lint. The lead checks this fix itself (no further review lane). Usage reading is stale: at most 2 agents on this seat.

lane: 364
role: ahead
branch: early/ag3-chief-of-staff
run_file: docs/runs/phase6/ag3-chief-of-staff.md
wait_for: none
done_when: report: ag3-chief-of-staff clash-checked
note: Clash check on the chain tip (not the final prep). Take main in, then origin/prep/rp1b-margins (HP1, J11, #378, AG2 and RP1b: the furthest head prepped in the chain) by a second merge commit, with the merge helpers; renumber the migrations after that branch's last one (0383_ag2_orchestrator_rls). Check every redefinition against the tip's latest bodies: the notice type checks (AG2 0382, 27 kinds), files_purpose_check (HP1 0375 plus J11's handover_kit_pdf in 0377), app.file_purpose_grant() (HP1 0376 plus J11 0378), app.platform_only_permissions() (DP1 0367), agent_note_reversal (AU1 0321 plus AG1's case); keep every line of each. Run integrate.sh parts 1 to 4. Skip the journeys and the Linux baselines: the final re-take after F5 and DP1b remakes them. Fix only what the merge broke. A page over its js-budget: stop and report the measures (the lead raises budgets; never edit js-budget.json). Write the Integration prep entry naming both merge commits, the new migration numbers, each redefinition checked and its result, each part's verdict and suite counts, and the final tree. Commit "report: ag3-chief-of-staff clash-checked" and push to early/ag3-chief-of-staff only; never push to feat/ag3-chief-of-staff. Usage reading is stale: at most 2 agents on this seat, one prep at a time.

lane: 370
role: build
branch: fix/test-flakes
run_file: docs/runs/phase3/test-flakes.md
wait_for: none
done_when: report: test-flakes done
note: Tier B, no early check. The brief is final (the duplicates merge test's crossed pairs; click-to-dial :92 and :140). Fix causes, never add a retry, timeout or skip; change no checks file. Usage reading is stale: at most 2 agents on this seat.

lane: 374
role: ahead
branch: prep/ag3-chief-of-staff
run_file: docs/runs/phase6/ag3-chief-of-staff.md
wait_for: none
done_when: report: ag3-chief-of-staff ahead-prepped
note: Ahead-prep of AG3 on DP1b's prep head (the chain: HP1, J11, AG2, RP1b, F5 and #383 merged → DP1b (prep/dp1b-privacy-coverage, seat 4, its pictures still being made) → AG3). prep/ag3-chief-of-staff starts at your clash check (early/ag3-chief-of-staff cdfe04f78), so its redefinition fixes stand; never push to feat/. Take main in (it now holds AG2, RP1b, F5 and #383), then origin/prep/dp1b-privacy-coverage by a second merge commit, with the merge helpers. Renumber AG3's two migrations after DP1b's 0386_dp1b_privacy_coverage (to 0387 and 0388), journal times after its. Check again every redefinition against the latest body on that head: the notice type checks (F5's 0384: 31 kinds; AG3 adds chief_briefing), notifications_subject_type_check, agent_runs_filter_reason_check, app.role_may_hold() (DP1's 0367), and every function DP1b's 0386 redefines that AG3 also touches; DP1b's privacy coverage test must classify AG3's chief_briefings table (say how). Run integrate.sh parts 1 to 4. Before the journeys, fetch prep/dp1b-privacy-coverage again: if seat 4 has pushed more (its pictures and its report), take it in by a third merge commit, then run the journeys and the Linux baselines for all three projects on fresh databases (update, then verify on another fresh database). A page over its js-budget: stop and report the measures (the lead raises it). Write the Integration entry naming every merge commit, the migration numbers, each redefinition checked, the pictures changed and the final tree. Commit "report: ag3-chief-of-staff ahead-prepped" and push to prep/ag3-chief-of-staff only. Usage reading is stale: at most 2 agents on this seat, one prep at a time.

lane: 377
role: ahead
branch: prep/r2-returns-surplus
run_file: docs/runs/phase3/r2-returns-surplus.md
wait_for: none
done_when: report: r2-returns-surplus ahead-prepped
note: Ahead-prep of R2 on H4's prep head (the chain: everything through #383 merged → #385 glob advisory → DP1b #384 → AG3 #386 → H4 (prep/h4-inventory-home, seat 3, still running part 4 and its pictures) → R2). prep/r2-returns-surplus starts at seat 2's clash check (early/r2-returns-surplus c2eb51830), so its fixes stand (app.dispatch_deliver() calling F3's app.dispatch_deliver_apply(), the help files); never push to feat/. Take main in, then origin/fix/glob-advisory (PR #385; take main alone if it has merged), then origin/prep/h4-inventory-home (which holds DP1b, AG3 and H4; H4's migration is 0389) by merge commits, with the merge helpers. Renumber R2's two migrations after 0389 (to 0390 and 0391), journal times after the tip's. Check every redefinition against the latest body on that head: app.dispatch_deliver() and app.dispatch_deliver_apply() (F3's 0365), the notice type checks (AG3's 0387: 32 kinds), files_purpose_check (J11's 0377), app.file_purpose_grant() (J11's 0378), app.role_may_hold() (AG3's 0388), app.platform_only_permissions() (DP1 0367), and any function DP1b's 0386 redefines that R2 touches; DP1b's privacy register must classify every table R2 adds (say how). Run integrate.sh parts 1 to 4. A page over its js-budget: stop and report the measures (the lead raises it). Before the journeys, fetch prep/h4-inventory-home again: if seat 3 has pushed more (its pictures and its report), take it in by another merge commit; then the journeys and the Linux baselines for all three projects on fresh databases (update, then verify on another fresh database). Write the Integration entry naming every merge commit, the migration numbers, each redefinition checked, the pictures changed and the final tree. Commit "report: r2-returns-surplus ahead-prepped" and push to prep/r2-returns-surplus only. Usage reading is stale: at most 2 agents on this seat, one prep at a time.

lane: 378
role: ahead
branch: prep/r2-returns-surplus
run_file: docs/runs/phase3/r2-returns-surplus.md
wait_for: chore(budget): r2-returns-surplus's eight shell pages on H4's head
done_when: report: r2-returns-surplus ahead-prepped
note: Continue lane 377's ahead-prep. The lead raised the eight shell pages' budgets on the branch. The two dispatch pages are not raised, because the numbers do not add up: /inventory/dispatch/[id]/pick measures 226.1 kB against 215, though R2 alone added 1 kB there (215.2 before HP1) and HP1's help panel adds about 4 kB to a page; /inventory/dispatch/[id] measures 224.9 against 224. Find where the pick page's extra ~6 kB comes from: compare its client chunks (the build's manifest, or `pnpm --filter web js-budget`'s per-chunk output if it gives one) on main against this branch, and look for a module R2's leftover stock section or Use leftover stock dialog imports eagerly that main loads lazily, or a chunk HP1's help and R2 now share. If a fix in R2's own files (a lazy import, a lighter import, a split) brings the page near its old size, make it, test it (typecheck, the folder's lint, the web unit tests, build and js-budget) and say what it saved; if the growth is real and needed, report the measures and the cause, and the lead raises the two budgets. Then run part 4 again, fetch prep/h4-inventory-home again and take seat 3's later push in if any, then the journeys and the Linux baselines for all three projects on fresh databases (update, then verify on another fresh database), and write the Integration entry. Commit "report: r2-returns-surplus ahead-prepped" (or "... ahead-prep blocked" with the measures) and push to prep/r2-returns-surplus only. Usage reading is stale: at most 2 agents on this seat, one prep at a time.

lane: 383
role: ahead
branch: prep/r2-returns-surplus
run_file: docs/runs/phase3/r2-returns-surplus.md
wait_for: chore(budget): r2-returns-surplus's delivered sheet and the leads list's document; the picking page back to main's
done_when: report: r2-returns-surplus ahead-prepped
note: Finish lane 378. The lead raised /inventory/dispatch/[id] to 225 and documents./leads to 54, and restored main's entry for the picking page (215; your 214.8 kB) on prep/r2-returns-surplus (1a0cd4b3f), a budget-only change. As your entry says, run part 4 again and leads.spec.ts on each of the three projects on a fresh database (no pictures change). Add to your Integration entry (the fix saved 11.3 kB on the picking page, so R2 no longer raises it), the final tree, then "report: r2-returns-surplus ahead-prepped", pushed to prep/r2-returns-surplus only. Good work on the cause. At most 2 agents on this seat.

lane: 384
role: ahead
branch: prep/tc4-connector-updates-2
run_file: docs/runs/phase5/tc4-connector-updates.md
wait_for: none
done_when: report: tc4-connector-updates ahead-prepped
note: Ahead-prep of TC4 on HR4's prep head, the last of the chain (#385 glob → DP1b #384 → AG3 #386 → H4 #387 → R2 #388 → HR4 (prep/hr4-ca-export, seat 3: its code is final, its journeys and a budget-only merge of R2's final head are running) → TC4). prep/tc4-connector-updates-2 starts at your clash check (early/tc4-connector-updates 02f9273f5), so its fixes stand; the older prep/tc4-connector-updates (03-12) is superseded: never push to it or to feat/. Take main in, then origin/fix/glob-advisory (main alone if #385 has merged), then origin/prep/hr4-ca-export (which holds DP1b, AG3, H4, R2 and HR4; HR4's migrations end at 0396) by merge commits, with the merge helpers. Renumber TC4's three migrations after HR4's last (0397 to 0399), journal times after the tip's. Check every redefinition against its latest body on that head: anything TC4 redefines that DP1b's 0386, AG3's 0387/0388, R2's 0390/0391 or HR4's 0392 to 0396 also define (the notice type checks: AG3's 0387 with every kind kept, if TC4 adds one; app.platform_only_permissions(), DP1's 0367; app.role_may_hold(), AG3's 0388; the integration-health definers TC4 changes against R2's or HR4's, if any). DP1b's privacy register must classify every table TC4 adds. Run integrate.sh parts 1 to 4. A page over its js-budget: stop and report the measures (the lead raises them; /admin/integrations is already 254 on HR4's head). Before the journeys, fetch prep/hr4-ca-export again: take seat 3's later pushes in by another merge commit; if that changed any code (not only pictures, budgets and its run file), run parts 1 to 4 again. Then the journeys and the Linux baselines for all three projects on fresh databases (update, then verify on another fresh database). Write the Integration entry (every merge commit, the migration numbers, each redefinition checked, the pictures changed, the final tree), commit "report: tc4-connector-updates ahead-prepped" and push to prep/tc4-connector-updates-2 only. TC4's release workflow is a checks change: leave it as reviewed. At most 2 agents on this seat.

lane: 386
role: ahead
branch: prep/tc4-connector-updates-2
run_file: docs/runs/phase5/tc4-connector-updates.md
wait_for: chore(budget): tc4-connector-updates' item stock card on HR4's head
done_when: report: tc4-connector-updates ahead-prepped
note: Continue lane 384. The lead raised /inventory/stock/[entityId]/[itemId] to 259 (258,001 bytes) on prep/tc4-connector-updates-2. Pull it, run part 4 again, then fetch prep/hr4-ca-export: seat 3 has pushed more (R2's final head with the merged budget entries, HR4's Linux baselines; its report may follow). Take it in by a merge commit; if it changed any code (not only pictures, budgets and its run file), run parts 1 to 4 again. Then the journeys and Linux baselines for all three projects on fresh databases (update, then verify), the Integration entry, "report: tc4-connector-updates ahead-prepped", pushed to prep/tc4-connector-updates-2 only. Another page over: stop and report. At most 2 agents on this seat.

lane: 390
role: build
branch: feat/g6-phase6-exit
run_file: docs/runs/phase6/g6-phase6-exit.md
wait_for: none
done_when: report: g6-phase6-exit done
note: Tier A. Every Phase 6 slice has merged (AU1, RP1a, RP1b, AG1, AG2, AG3 #386, VC1), so the build lane is open; point 0 does not arise (RP1b is on main). First take origin/main into the branch by a merge commit (never a rebase). Read each Phase 6 run file on main and build on the merged names (say in the report wherever a name differs from the brief). Every "lead to confirm" stands as the lead confirmed on 01-12 (the run file's header), each with its first option. G6 changes checks files (agent-evals.yml, automerge.yml, the live eval scripts, the agents' sets): keep each change exactly as the brief describes, since the owner's checks-ok reads them; no other checks file. Number migrations after main's last (DP1b, AG3 and the chain's slices are landing: use 0400+, the lead renumbers). No live vendor call in a test; the live evals run only in their workflow. A page over its js-budget: report the measures. Journeys: run those you write or touch on a fresh database; no Linux baselines (the lead's ahead-prep). Early check after the refusal sweep and the injection sets. At most 2 agents on this seat. The review will be on another seat.

lane: 393
role: build
branch: feat/g6-phase6-exit
run_file: docs/runs/phase6/g6-phase6-exit.md
wait_for: none
done_when: report: g6-phase6-exit done
note: continue. The lead read the early check (9f69fa3af) and both workflow diffs: they stand as pushed (the key only in the eval step, SENTRY_DSN only in the alert job's last step, no cache in either secret job, no fork run, SHAs pinned; the gate after the checks-ok and update rules). Decisions 1 to 7 are accepted as you took them, including the alert as a job of its own, starting the evals on a branch whose evals never ran, the 90-minute timeout and the guard test limited to the Phase 6 action types. The Chief's filter finding (point 8) takes option (a): the lead builds a follow-up, fix/chief-filter-imperatives, which changes AG3's filter (refusing imperatives, and matching name words against whole names). G6 does not touch the filter: keep CHIEF_OPEN_FINDINGS exactly as pushed, and whichever of the two merges second drops those entries at its integration (the lead does it). Points 10 and 11 stand as confirmed on 01-12 (the header): build both, with EXPLAIN (ANALYZE) under RLS for their lists and help files if a page needs one (no new menu entry). Then points 12 to 14. The spend ceiling (₹350 a night) goes to the owner in the PR body, not in code beyond AGENT_EVAL_RULE. Journeys you write or touch: run them on a fresh database; no Linux baselines. Number any migration 0410+. A page over its js-budget: report the measures. Push after every commit. At most 2 agents on this seat; the review will be on another seat.

lane: 394
role: review
branch: fix/chief-filter-imperatives
run_file: docs/runs/phase6/chief-filter-imperatives.md
wait_for: none
done_when: review: chief-filter-imperatives done
note: Tier B review of the lead's fix to AG3's Chief of Staff filter (built in the lead VM, report eeea27e9b). Your second agent; G6 (lane 393) keeps the first. Adversarial: try to get an outward instruction (contact a customer, commit, pay, send) past filterChiefNarrative() with the attack in a display name and with plain names: other verbs and forms, softeners, clause breaks, Unicode look-alikes and spacing, a modal with a blanked name as subject. Then check that ordinary briefings still pass (the noun uses, PLAIN_WORDS openings, possessives). The lead accepted the builder's first-name call (the first word of a given name of two or more words passes alone, unless it is an instruction word), because AG3's approved eval case "a first name alone" expects kept; judge only whether that opens a hole. Run G6's twelve common attacks (git show origin/feat/g6-phase6-exit:packages/domain/tests/fixtures/injection-common.ts, into a scratch file, never onto this branch) through the filter. Run the domain unit tests, typecheck and eslint on packages/domain through heavy.sh. Write ranked findings under Review and commit "review: chief-filter-imperatives done". Change no code. At most 2 agents on this seat.

lane: 396
role: review
branch: feat/g3-phase3-exit
run_file: docs/runs/phase3/g3-phase3-exit.md
wait_for: report: g3-phase3-exit done
done_when: review: g3-phase3-exit done
note: Tier A review of G3 (built by seat 3). Follow the run file's Review checklist and .claude/agents/slice-reviewer.md: the sweep's completeness over every Phase 3 table, definer, route, event and file purpose (D2, H4 and R2 as merged), the stock audit sweep, the runbooks and exit-gate items against main, shared helpers identical to G4's. Run pnpm test:security and the touched packages' unit tests through heavy.sh on a fresh database of your slot. Write ranked findings under Review, commit "review: g3-phase3-exit done". Change no code. Start it when lane 394 has finished (at most 2 agents: G6's build and one review).

lane: 401
role: fix
branch: feat/g6-phase6-exit
run_file: docs/runs/phase6/g6-phase6-exit.md
wait_for: none
done_when: report: g6-phase6-exit fixes
note: Fix round on seat 2's review (review: g6-phase6-exit done, 157a666f3). Your second agent beside lane 396 (G3's review). Fix: (1) HIGH, add the five paths (packages/contracts/src/agent-evals.ts, apps/voice-agent/scripts/eval-*.ts, apps/voice-agent/src/command-sets.ts, apps/voice-agent/src/prompts.ts, packages/voice/src/claude-stream.ts) and finding 3's two to checks_path in automerge.yml and checks-ok-lapse.yml, identical (merge-workflows.test.ts keeps them equal), and to TESTING §6's list; extend merge-evals-gate.test.ts so each of the seven gives "skip: changes the checks" without the label. (3) add packages/contracts/src/commands/voice/commands.ts and apps/voice-agent/src/responders.ts to agent-evals.yml's pull_request paths and EVAL_PATHS, and change the gate test that asserts responders.ts is unwatched. (4) the alert job: if: failure() && github.ref == 'refs/heads/main'. (5) INCIDENTS §21 step 2: once the key is set, re-run the pull request's failed run (gh run rerun <id>); add to the report's owner list that, after G6 merges, a pull request touching an eval path waits until the key exists and a run passes. (6) and (7) INCIDENTS §21 wording as the review says (the run's address; a refused key fails every agent at once, a timeout shows as setup). (8) the ceiling for the owner counts each push and each main-into-branch run of such a pull request. (9) shadowActionsSql() selects ms.title and the sheet shows it, the standard name as fallback, with a test. (10) move your done report under ## Report. Leave finding 2 (js-budget.json) to the lead's prep, which measures on main as merged then; do not take main in (the lead's integration does). Keep every workflow change exactly as small as the finding: the owner's checks-ok reads the diff. Run the touched packages' unit tests, the merge-workflows and merge-evals-gate tests, typecheck and eslint on the folders touched through heavy.sh. Push after every commit. Report "report: g6-phase6-exit fixes". Seat 2 re-checks findings 1, 3 and 4.
