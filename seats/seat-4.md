seat: 4
max_agents: 2
updated: 03-12-2026 19:50 UTC
note: protocol v2.1 (seats/readme.md: the brief and ahead roles are new); the push of 01-12 to 07-12-2026. Start lanes in the order listed. Usage reading 03-12-2026 09:00 UTC: 88 of its weekly bar against a line of 93 (reset Fri 04-12 05:00): 3 agents. Overnight 03-12 (the 09:00 reading is over 5 hours old, D6): at most 2 agents (seat 3: 1, above its line); a running agent finishes its lane.

lane: 279
role: build
branch: fix/shell-menu-budget
run_file: docs/runs/phase3/shell-menu-budget.md
wait_for: none
done_when: report: shell-menu-budget done
note: Tier B, no early check. The brief is final. It must change no checks file (no js-budget.json edit).

lane: 283
role: prep
branch: feat/f4-attendance-expenses
run_file: docs/runs/phase4/f4-attendance-expenses.md
wait_for: none
done_when: report: f4-attendance-expenses prepped
note: F4's prep against main 825793f6 (FN4 #337 and H3 #343 merged since its prep after #339: 39 conflicts, mostly pictures, the journal, snapshots and the registries; read every code hunk). Its migrations move after 0304. Drop its js-budget.json raises wherever the page passes without them. Next in the merge queue.

lane: 280
role: brief
branch: feat/r2-returns-surplus
run_file: docs/runs/phase3/r2-returns-surplus.md
wait_for: none
done_when: brief: r2-returns-surplus drafted
note: Phase 3 design, R2 (Returns and the surplus pool; needs D2, queued on feat/d2-dispatch: read its run file docs/runs/phase3/d2-dispatch.md there). Tier A.

lane: 281
role: brief
branch: feat/j10-discom-packs
run_file: docs/runs/phase4/j10-discom-packs.md
wait_for: none
done_when: brief: j10-discom-packs drafted
note: Phase 4 design, J10 (DISCOM packs; needs J4, queued on feat/j4-subsidy: read its run file docs/runs/phase4/j4-subsidy.md there). Tier B. Generic packs until each DISCOM's format (phase4 §2).

lane: 289
role: brief
branch: feat/j8-dcr-loan-gates
run_file: docs/runs/phase4/j8-dcr-loan-gates.md
wait_for: none
done_when: brief: j8-dcr-loan-gates drafted
note: Phase 4 design, J8 (DCR/ALMM and loan gates on dispatch; needs J2, merged, and J4 and D2, queued on feat/j4-subsidy and feat/d2-dispatch: read their run files there). Tier A. DCR certificate per serial with the item's ALMM reference (phase4 §2).

lane: 290
role: brief
branch: feat/j11-handover-cmc
run_file: docs/runs/phase4/j11-handover-cmc.md
wait_for: none
done_when: brief: j11-handover-cmc drafted
note: Phase 4 design, J11 (Handover, warranty and the CMC register; needs J1, merged, and J4 and D2, queued). Tier B. CMC for 5 years (phase4 §2). R3 (merged) owns warranty claims.

lane: 296
role: brief
branch: feat/g3-phase3-exit
run_file: docs/runs/phase3/g3-phase3-exit.md
wait_for: none
done_when: brief: g3-phase3-exit drafted
note: Phase 3 design §9.2, G3 (the Phase 3 exit pack: the isolation sweep, the audit rehearsal on staging's seeded copy, runbooks, Sentry alerts as steps for the owner, measures in stock.md, the final-phase checklist, currentPhase). Tier A. Built last, once D2, H4 and R2 have merged (each briefed or queued on its branch). Also fold in Phase 3's open follow-ups that STATUS marks "3 / now" or "3 / any slice" where small (R3's app.installed_base_remove() and stock count lines; the hub pairing limit; H1's stock card cursor microseconds).

lane: 297
role: brief
branch: feat/g4-phase4-exit
run_file: docs/runs/phase4/g4-phase4-exit.md
wait_for: none
done_when: brief: g4-phase4-exit drafted
note: Phase 4 design §9.3, G4 (the Phase 4 exit pack's engineering items; the pilot with engineers and the EAS rollout are people's and the final phase's). Tier A. Built last, once every Phase 4 slice has merged. Name what goes to the owner (Sentry alerts, EAS, Google Play) as numbered steps.

lane: 311
role: ahead
branch: prep/f4-attendance-expenses
run_file: docs/runs/phase4/f4-attendance-expenses.md
wait_for: none
done_when: report: f4-attendance-expenses ahead-prepped
note: F4 merges right after D2 (#347, head 60a5c8fc5; use exactly that commit). Take main, then origin/feat/d2-dispatch at 60a5c8fc5, then renumber F4's migrations after D2's 0316. D2 redefines app.platform_only_permissions() (0310), app.file_purpose_grant() and files_purpose_check (0306, 0314) and the notice checks (0309): carry every line of D2's versions in each of F4's redefinitions. Drop F4's js-budget.json raises wherever the page passes without them. Run before lane 304.

lane: 304
role: prep
branch: feat/j4-subsidy
run_file: docs/runs/phase4/j4-subsidy.md
wait_for: none
done_when: report: j4-subsidy prepped
note: Its prep against main as it is when the lane starts (FN4 and H3, and whatever has merged since, came in after its prep after #339). Start it after lane 283 (one prep at a time). Drop its js-budget.json raises wherever the page passes without them. Carry every line of main's latest in each redefinition (the watch list in seats/lead-handover.md).

lane: 307
role: fix
branch: fix/shell-menu-budget
run_file: docs/runs/phase3/shell-menu-budget.md
wait_for: none
done_when: report: shell-menu-budget fixes
note: The one fix round, all four findings. Finding 1 (high), the lead's fix: the icons leave the HTML too. Serve one SVG sprite of the menu's icons from a route handler of the web app (for example apps/web/src/app/menu-icons.svg/route.ts, server only: it builds a <symbol id="<entry id>"> per NAV_ITEMS entry from the entry's lucide icon's own node data, answers image/svg+xml with a long immutable Cache-Control, and is addressed with a version, the build id or a hash of the table, so a new entry gives a new address). shellNav() then hands the shell only { id, href, group, label } and the shell draws each icon as <svg aria-hidden="true" class=…><use href="/menu-icons.svg?v=…#<id>"/></svg> with the same size, stroke and current colour as today. The route is public-safe (icons only, no grants), and the proxy must let it through for a signed-in page (check apps/web/src/proxy.ts). Measure and report: JavaScript per page as before (the saving must hold), each staff page's first-visit HTML gzip for an Executive and a tele-caller before and after (it must not grow beyond the labels), and run leads.spec.ts's document-weight journey up to what this VM can run. Findings 3 and 4 as the review says (the source check also refuses a client module importing menu-access or nav-entries). No checks file, no package.json, no js-budget.json edit. Commit "report: shell-menu-budget fixes".

lane: 317
role: ahead
branch: prep/tc3-reconciliation
run_file: docs/runs/phase5/tc3-reconciliation.md
wait_for: none
done_when: report: tc3-reconciliation ahead-prepped
note: TC3 merges right after AU1 (#351, head 9aa4a57d2; use exactly that commit). TC3 was prepped on 31e56c06, so D2, #350, F4 and AU1 are all new to it. Take origin/main (7e0c3bd8: D2, #350 and F4 merged), then origin/feat/au1-autonomy at 9aa4a57d2, then renumber TC3's migrations after AU1's 0323. Carry every line of the latest version in each of TC3's redefinitions: app.platform_only_permissions() (AU1's 0321), the notice checks (AU1's 0322), app.file_purpose_grant() (F4's 0318), and anything else TC3 redefines. Finding 8 (the owner's decision) stays as fixed. Drop TC3's js-budget.json raises wherever the page passes without them.

lane: 320
role: review
branch: feat/fn5-expense-approval
run_file: docs/runs/phase5/fn5-expense-approval.md
wait_for: none
done_when: review: fn5-expense-approval done
note: Tier A; built on seat 3 (early check read and accepted by the lead). The brief's review checklist first: nobody approves or rejects their own claim on any path, the Accounts step never by the manager approver, a team approver only for the people they manage, drafts reach no approver (the Executive's read through F4's policy is the brief's choice), each approved claim in exactly one month's run under a race, job cost entries once per project line and no cost without finance.cost.read anywhere, receipts only for the claim's readers, app.expense_claims_guard() keeps F4's submit rule word for word, no agent takes any step. Also the shared runner and policies it touched.

lane: 322
role: review
branch: feat/fn5-expense-approval
run_file: docs/runs/phase5/fn5-expense-approval.md
wait_for: report: fn5-expense-approval fixes
done_when: review: fn5-expense-approval re-checked
note: The re-check of FN5's fix round (your finding 1 was high): read only the fix diff and its report; confirm the run pays a month holding the payer's own approved claim, the decision steps still refuse one's own claim on every path, the stamps are bounded, and findings 3 to 5 are fixed. Write a "Re-check" entry and commit "review: fn5-expense-approval re-checked".

lane: 326
role: prep
branch: feat/hp1-help
run_file: docs/runs/phase7/hp1-help.md
wait_for: none
done_when: report: hp1-help prepped after f4
note: Its prep against main as it is (7e0c3bd8: D2, #350 and F4 merged since its prep after #339), to settle the conflicts now; the chain ahead of it (AU1, TC3, J9, FN5) means one more light re-take before its pull request. Carry every line of main's latest in each redefinition (D2's 0306, 0309, 0310, 0314; F4's 0318). Drop its js-budget.json raises wherever the page passes without them.  Commit "report: hp1-help prepped after f4".

lane: 329
role: build
branch: feat/hr3-incentives
run_file: docs/runs/phase5/hr3-incentives.md
wait_for: none
done_when: report: hr3-incentives early check
note: Tier A; stop at the early check. The brief is final (the lead read it). Take origin/main into the branch by a merge commit first (never a rebase): TC3 (#353) is on main. On the critical path (HR3 → HR4, RP1b).

lane: 330
role: build
branch: feat/ag1-sizing-agent
run_file: docs/runs/phase6/ag1-sizing-agent.md
wait_for: none
done_when: report: ag1-sizing-agent early check
note: Tier A; stop at the early check. The brief is final (the lead read it). Take origin/main into the branch by a merge commit first (never a rebase): AU1 (#351) is on main. Its prompt and agent-defaults files are checks files now (AU1): the pull request waits for the owner's checks-ok; the live eval script lines stay with G6.

lane: 336
role: build
branch: feat/hr3-incentives
run_file: docs/runs/phase5/hr3-incentives.md
wait_for: none
done_when: report: hr3-incentives done
note: continue. The lead read the early check (02-12): accepted, decisions 1 to 13 included (finance.order.unpaid from TC3's two commands through the helper is right). Go on to the screens (the statements, the rules, HR's month confirmation), the journeys, the measures and the documents of the brief; then report: hr3-incentives done. If J9's visits.test.ts race case fails again in your full security run, name it in the report (it passed alone; a follow-up for the lead).

lane: 337
role: build
branch: feat/ag1-sizing-agent
run_file: docs/runs/phase6/ag1-sizing-agent.md
wait_for: none
done_when: report: ag1-sizing-agent done
note: continue. The lead read the early check (02-12): accepted, assumptions 1 to 11 included. Go on to the Inbox card's quote panel, the builder's suggestion mode, sizing-agent.spec.ts and its seed, and the design's "Built (AG1)" record; then report: ag1-sizing-agent done.

lane: 339
role: build
branch: feat/j8-dcr-loan-gates
run_file: docs/runs/phase4/j8-dcr-loan-gates.md
wait_for: none
done_when: report: j8-dcr-loan-gates early check
note: Tier A; stop at the early check. The brief is final (the lead read it). Take origin/main into the branch by a merge commit first (never a rebase): J4 (#357), D2 and J2 are on main.

lane: 347
role: review
branch: feat/fn6-job-costing
run_file: docs/runs/phase5/fn6-job-costing.md
wait_for: none
done_when: review: fn6-job-costing done
note: Tier A; built on seat 3 (early check read and accepted by the lead). Check above all: every job cost is written once by its source's trigger in its own transaction and no request role writes one, nothing of cost reaches anyone without finance.cost.read on either pool or through a DTO, export, event, audit value or agent, revenue is the linked sales vouchers' taxable value without GST (cancelled and optional vouchers left out, credit notes lowering it), the budget is fixed at confirmation, the engineer rows' sentence, the backfill's correctness.

lane: 348
role: fix
branch: feat/hr3-incentives
run_file: docs/runs/phase5/hr3-incentives.md
wait_for: none
done_when: report: hr3-incentives fixes
note: The one fix round: H1, M1 to M4 and L1 to L3, every one. H1: app.incentive_payees() answers only a payee of the request's company (a referral partner with a ledger row and an account_entities link, or a person with an accrual there), never a phone or any field the statement does not show. M1: "paid" is TC3's rule, a receipt link leaving the order owing nothing (finance.order.paid's own test), never a waiver or a cancelled milestone; a credit note's settlement stays as decided. M2: the close and the workers take the order's lock in the same order as app.recon_link() and app.recon_undo() before reading paid, with a race test. M3: months close from the earliest of a staff rule or a partner commission copy. M4: the close reads each target as it stood at the month's end (set_at before the month's end), with a test. L1 to L3 as the review says. Rerun the security suite, the unit tests, typecheck, eslint, format:check and the journeys you can run; write the fix-round entry; commit "report: hr3-incentives fixes".

lane: 352
role: review
branch: feat/vc1-voice-command
run_file: docs/runs/phase6/vc1-voice-command.md
wait_for: none
done_when: review: vc1-voice-command done
note: Tier A review of VC1 (built by seat 2), with the slice-reviewer's checklist and the phase6 design §2 point 8 and §5 VC1: nothing runs from speech alone (the tap is the only path to the command), only the speaker's own permitted action types through a closed tool schema, the same commands, permissions and audit as the screen, the proposal owned by the speaker, the transcript treated as untrusted input, and the spoken acknowledgement inside V2's latency budget. Run the security suite on your slot's database. Write the findings into the run file's Review section, then review: vc1-voice-command done.

lane: 354
role: build
branch: feat/j8-dcr-loan-gates
run_file: docs/runs/phase4/j8-dcr-loan-gates.md
wait_for: none
done_when: report: j8-dcr-loan-gates done
note: continue. The lead read the early check (63ab1e0a2): accepted as built, with its decisions (J4's two material cases gaining one block each, D2's departDispatch reading the gates, the reference shape of the certificate, the reason on app.serial_dcr_set()). Go on to the screens (the dispatch's gates panel, the receipt's certificate field, the correction, the subsidy panel), their actions through executeCommand()/executeQuery(), en.json and copy-lint's button keys, the journeys and their seed, js-budget, the EXPLAIN spike and the documents; the whole-repository lint and build last. Then report: j8-dcr-loan-gates done.

lane: 357
role: review
branch: feat/j10-discom-packs
run_file: docs/runs/phase4/j10-discom-packs.md
wait_for: none
done_when: review: j10-discom-packs done
note: Tier A review of J10 (built by seat 2), with the slice-reviewer's checklist, the phase4 design's J10 section and the brief: the DISCOM packs built only from J4's subsidy application and J3's checked documents, identity and bank papers only to those who may see them (documents.sensitive.read) and masked in every pack, each pack's PDF rendered light by headless Chromium from an HTML template, every generation a command with its audit row, nothing invented that the client or DISCOM must give (forms, numbering). Run the security suite on your slot's database. Write the findings into the run file's Review section, then review: j10-discom-packs done.

lane: 363
role: prep
branch: feat/hr3-incentives
run_file: docs/runs/phase5/hr3-incentives.md
wait_for: none
done_when: report: hr3-incentives prepped
note: HR3's first prep against main (re-checked by the lead, ec9fd4d95: nothing blocks). Take origin/main (30060024c, J7 #359, or later) by a merge commit (slice-integration §5): HR3's migrations move after main's last (0344) with renumber-migrations.mjs and journal times after main's; check every function, check and key HR3 redefines against main's latest (TC3's recon_link and recon_undo (0325) and settleOrder if touched, app.platform_only_permissions() (J7's 0342 is the latest: J9's list plus documents.classify), FN5's checks, the notice checks (AU1's 0322)); then every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify. js-budget.json raises only with the measure in the reason. Report: hr3-incentives prepped.

lane: 365
role: fix
branch: feat/j8-dcr-loan-gates
run_file: docs/runs/phase4/j8-dcr-loan-gates.md
wait_for: none
done_when: report: j8-dcr-loan-gates fixes
note: J8's fix round from the lead's review (111ecc8a4: no critical, high or medium). Fix findings 1 (a badly shaped certificate gets its own sentence, not the serial-number one), 2 (material delivered with no panel sent yet gets its own sentence, not the dispatch's) and 4 (DATABASE §4.1 names the migration number, not "J8"), each with its test where it has one. Finding 3 is decided by the lead: the audit keeps redacting a 12-digit run (it is Aadhaar-shaped, and Aadhaar numbers are never logged); mark it "decided: kept" in the Status column and say so in the Built note. Do not merge main. Run the touched suites through heavy.sh, then report: j8-dcr-loan-gates fixes. The lead reads the diff; no re-check.

lane: 368
role: prep
branch: feat/j8-dcr-loan-gates
run_file: docs/runs/phase4/j8-dcr-loan-gates.md
wait_for: none
done_when: report: j8-dcr-loan-gates prepped
note: J8's first prep against main (the lead accepted its fix round faba4c1c1; no re-check). Take origin/main (e8073244f, RP1a #361, or later) by a merge commit (slice-integration §5): J8's migrations (0341, 0342 on the branch) move after main's last (0344, J7's) with renumber-migrations.mjs and journal times after main's; a fresh snapshot over J7's. Its three redefinitions must keep every line of main's latest body: app.dispatch_gate() (0316 unless later), app.dispatch_depart() (0306 unless later) and app.subsidy_applications_guard() (J4's 0340): diff each against main's latest migration defining it after the merge. Then every integrate.sh part, the journeys (dispatch-gates.spec.ts and J4's subsidy journeys included) and the Linux baselines, each project on a fresh database, update then verify. js-budget.json raises only with the measure in the reason. Report: j8-dcr-loan-gates prepped.

lane: 375
role: prep
branch: feat/hp1-help
run_file: docs/runs/phase7/hp1-help.md
wait_for: none
done_when: report: hp1-help prepped
note: HP1's prep against today's main (its last prep was after #339). Take origin/main (e8073244f or later) by a merge commit (slice-integration §5); renumber HP1's migrations after main's last if it has any, journal times after main's; check every function, check and key it redefines against main's latest (DP1's review item 12 named HP1 and AU1 redefining the same objects: diff each against main's latest, AU1's included). Add the help files for every screen merged since its brief that the brief's rule covers (RP1a's /reports and /reports/[report] at least, as RP1a's run file left them for HP1), or list what is left out. Then every integrate.sh part, the journeys and the Linux baselines (below md the Help button sits in the account menu), each project on a fresh database, update then verify. js-budget.json raises only with the measure in the reason. Report: hp1-help prepped.

lane: 378
role: prep
branch: feat/vc1-voice-command
run_file: docs/runs/phase6/vc1-voice-command.md
wait_for: none
done_when: report: vc1-voice-command prepped after the menu
note: VC1 merges next (it changes no checks file, so it can merge overnight). Re-take against today's main: take origin/main (650f41bb9: RP1a #361, #362, the menu slice #352; or later) by a merge commit (slice-integration §5); its migrations stay after main's last (0344) — renumber only if main has moved past it; check its redefinitions against main's latest as the last prep did (voice_sessions_mode_check, the anonymisation scope's triggers, VOICE_SESSION_MODES, the agent refusal sweep); js-budget must hold with no change (VC1 changes no checks file: if a page fails, stop and report, do not raise). Then every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify. Report: vc1-voice-command prepped after the menu. The lead opens its pull request from that head.

lane: 379
role: prep
branch: feat/vc1-voice-command
run_file: docs/runs/phase6/vc1-voice-command.md
wait_for: report: vc1-voice-command prepped after the menu
done_when: report: vc1-voice-command prepped after HR2
note: main moved after lane 378 started: #363 (list cursors to the microsecond) and HR2 #364 (migrations 0345–0348) merged; HR3 (0349, 0350) may merge next. Take origin/main (19776343d or later) in by a merge commit; renumber VC1's migrations after main's last with renumber-migrations.mjs, journal times after main's; db:generate no changes; DATABASE's VC1 numbers corrected. Recheck the redefinitions against the new migrations (HR2 and HR3 redefine none of VC1's objects; confirm). Rerun every integrate.sh part, then the journeys and baselines only for pictures that the merge can change (the home and menu pictures HR2 and HR3 changed): each project on a fresh database, update then verify. Report: vc1-voice-command prepped after HR2. The lead opens VC1's pull request from that head.

lane: 385
role: ahead
branch: prep/dp1-privacy-rights
run_file: docs/runs/phase7/dp1-privacy-rights.md
wait_for: none
done_when: report: dp1-privacy-rights ahead-prepped on VC1
note: ahead-prep on VC1's head (D4). Make the scratch branch prep/dp1-privacy-rights from feat/dp1-privacy-rights, push it, and take in by merge commits origin/main (the docs #367 merged, or later) and then VC1's head origin/feat/vc1-voice-command (fba3bb18b or later; migrations 0349–0352). Renumber this slice's migrations after VC1's 0352 with renumber-migrations.mjs against VC1's head, journal times after; db:generate no changes; DATABASE's numbers corrected. Redefinitions: app.platform_only_permissions() (J7's 0342), the anonymisation scope and its triggers (AU1's and VC1's are their own: keep both), the notice checks (AU1's 0322), the audit and export definers. js-budget.json: the menu slice has merged, so drop any raise this slice added to a shared page if it passes without it; its own pages at measure plus 5 % with the measure. Every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify. Push every 10 minutes. Report: dp1-privacy-rights ahead-prepped on VC1. AG1, J10 and J8 (also ahead-prepped on VC1 from 0353) merge first; the lead renumbers and re-checks after each.

lane: 389
role: ahead
branch: prep/tc4-connector-updates
run_file: docs/runs/phase5/tc4-connector-updates.md
wait_for: none
done_when: report: tc4-connector-updates ahead-prepped on J10
note: TC4's prep on today's main. Make the scratch branch prep/tc4-connector-updates from feat/tc4-connector-updates (prepped after RP1a), push it, and take origin/main (J10 #369 merged: migrations through 0355; or later) in by a merge commit; renumber TC4's migrations after main's last with renumber-migrations.mjs, journal times after; db:generate no changes; DATABASE's numbers corrected. Redefinitions against main's latest: TC3's tally tables and definers (0324–0326), app.platform_only_permissions() (J7's 0342) if touched. js-budget.json: the menu slice has merged, so drop any raise TC4 added to a shared page if it passes without it. Its release workflow stays as built (a checks file; the owner's checks-ok). Every integrate.sh part, the Tally connector's own tests, the journeys and the Linux baselines, each project on a fresh database, update then verify. Report: tc4-connector-updates ahead-prepped on J10.

lane: 392
role: review
branch: feat/ag3-chief-of-staff
run_file: docs/runs/phase6/ag3-chief-of-staff.md
wait_for: none
done_when: review: ag3-chief-of-staff done
note: Tier A review of AG3, the Chief of Staff (built in the lead's VM), with the slice-reviewer's checklist, the phase6 design §2 point 4 and §5 AG3. Check above all: agent:chief holds read grants only plus reports.read and agents.briefing.write, never finance.read, finance.cost.read or procurement.rate.read (the refusal sweep and the exact-grants test); the cash check and every finance figure are read under the viewer when the card renders, never by agent:chief at 08:00; the stored narrative carries counts and names only, never an amount, cost, margin or rate, and the filter refuses numbers in words, unknown capitalised names, links, phone numbers and instructions; the six checks are deterministic and each figure equals its list under the viewer; role_may_hold is J9's 0328 body with every line kept; the briefing table's row security and the purge; the 08:00 IST schedule (and the purge's) in schedules.ts and qstash-schedules.ts; injection sets fail safe. Run the whole security suite on your slot's database. Write the findings into the run file's Review section, then review: ag3-chief-of-staff done.

lane: 395
role: review
branch: feat/ag3-chief-of-staff
run_file: docs/runs/phase6/ag3-chief-of-staff.md
wait_for: none
done_when: review: ag3-chief-of-staff re-checked
note: Re-check of AG3's fix round (your review; the fixes up to "report: ag3-chief-of-staff fixes", d20b63016). Finding 1 above all: try to get money past the filter again in forms the fix may miss (lakh and crore in words, "Rs." with a stop, "INR", "₹" with a space, figures with commas or decimals, "4 thousand", ordinal tricks, a figure inside a name, a range "3-4", a percentage), and confirm only the facts' own counts and ages pass; add any that pass to your findings. Then each of 2 to 9: fixed as asked, with a test that fails without it; 8 edited 0354 in place (not on main, so allowed): check the notice definer's body. Run the chief suites, the injection set and the whole security suite on your slot's database (J9's visits race test is a known flake: rerun it alone if it fails). Write a Re-check entry under the Review section, then review: ag3-chief-of-staff re-checked.

lane: 397
role: review
branch: feat/h4-inventory-home
run_file: docs/runs/phase3/h4-inventory-home.md
wait_for: none
done_when: review: h4-inventory-home done
note: Tier A review of H4, the inventory home and reports (built in the lead's VM), with the slice-reviewer's checklist and the phase3 design's H4 section. Check above all: no value, cost or rate reaches a stock reader without finance.cost.read (the export leaves out the valuation, which RP1a's download covers); inventory.report.export is a command with reports.export at the company and the report's own grant, people only, audited with its filters and row count, no personal value in the audit row; every figure equals its list under the same viewer; the palette's widened search rule (canSearch() now admits stock readers): what each role can now find, that a stock reader reaches no lead, customer or price it could not read before, and the serial search's row security; the stock-health tile loaded after the page through executeQuery() under the viewer; the new index; EXPLAIN for every report and the recorded follow-ups. Run the whole security suite on your slot's database. Write the findings into the run file's Review section, then review: h4-inventory-home done.

lane: 400
role: review
branch: feat/r2-returns-surplus
run_file: docs/runs/phase3/r2-returns-surplus.md
wait_for: none
done_when: review: r2-returns-surplus done
note: Tier A review of R2, customer returns, supplier returns and leftover stock (built in the lead's VM), with the slice-reviewer's checklist and the phase3 design's R2 section. Check above all: app.stock_move() (the zero-cost rule only), app.bins_guard() and D2's depart, cancel, deliver and availability definers each keep every line of main's latest body plus R2's change (diff each against main's latest migration defining it); the e-way bill gate on supplier returns (the value with GST, the bill entered at Send) holds on every path, the command and a direct definer call, as the dispatch gate does; the append-only stock ledger stays append-only; no cost or rate reaches a stock reader without finance.cost.read; held serials and lots; the refusal on an invoiced or closed order; the five queries in reader parity; EXPLAIN. Run the whole security suite on your slot's database. Write the findings into the run file's Review section, then review: r2-returns-surplus done.

lane: 402
role: fix
branch: feat/r2-returns-surplus
run_file: docs/runs/phase3/r2-returns-surplus.md
wait_for: none
done_when: report: r2-returns-surplus fixes
note: R2's fix round from your own review (the builder was the lead's VM, whose account is near its limit, so the round is yours; a re-check on another seat follows for the high). Fix 1 (high: what comes back from a customer is bounded once, the dispatch's delivered quantity less every return and every leftover logged against it, in one definer both paths call, with a test that a return and a leftover together cannot exceed what was delivered, by the command and by a direct definer call), 2 (a returned leftover enters quarantine at the leftover's own cost rule, not a zero that then reads as costed stock: decide with the brief's point 12 and test it), 3 (a serial already in the hub's quarantine bin can go back to its supplier: Send takes it from where it is), 5 to 8 as your review proposes. 4 (D2's dispatch-sheet pictures) is the lead's prep, not a fix: mark it so. Do not merge main. Run the touched suites and the whole security suite through heavy.sh, then report: r2-returns-surplus fixes.

lane: 404
role: fix
branch: feat/h4-inventory-home
run_file: docs/runs/phase3/h4-inventory-home.md
wait_for: none
done_when: report: h4-inventory-home fixes
note: H4's fix round from your own review (no high; the builder was the lead's VM, whose account is near its limit). Fix all eight as your review proposes: 1, a snap() of each new screen (the home's Inventory section, /inventory, the reports list and a report page) with only volatile values masked, so light, dark and the 400 px phone have real pictures (Linux baselines are the lead's prep); 2, each figure opens a list that shows exactly what it counts (filter the list or point at the list that does), with a test that the count equals the opened list's rows; 3 to 8 as proposed (the PRD trace rows, canSearch() for every holder of inventory.stock.read at company scope with SECURITY's paragraph, the accepted report timings in the Built record, exact assertions, no silently skipped assertion, one fragment per figure where the brief asked). Do not merge main. Run the touched suites and the security suite through heavy.sh, then report: h4-inventory-home fixes. The lead reads the diff.

lane: 408
role: prep
branch: feat/ag2-orchestrator
run_file: docs/runs/phase6/ag2-orchestrator.md
wait_for: none
done_when: report: ag2-orchestrator prepped after HR3
note: first prep against today's main (0e0856ac1: HR3 #365, #370, J10, VC1 merged; or later). Take origin/main by a merge commit (slice-integration §5); renumber this slice's migrations after main's last (0357) with renumber-migrations.mjs, journal times after main's; db:generate no changes; DATABASE's numbers corrected. Redefinitions against main's latest, every line kept: app.agent_note_reversal() (AU1's 0321 or later) plus AG2's branches, app.platform_only_permissions() (HR3's 0357), the notice checks, J5's and J9's schedule objects, #370's cancelSlot. js-budget.json: the menu slice has merged; drop any raise of a shared page that passes without it; new pages at measure plus 5 % with the measure. Every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify (J9's visits race test and fail-closed's pin_codes case are known: rerun once, clearing db's vitest results cache for the latter). Report: ag2-orchestrator prepped after HR3. J8 (0358–0359) and AG1 merge before it: the lead renumbers at its pull request.

lane: 413
role: prep
branch: feat/ag2-orchestrator
run_file: docs/runs/phase6/ag2-orchestrator.md
wait_for: none
done_when: report: ag2-orchestrator prepped after HR3, the seed fixed
note: continue AG2's prep (blocked on the phone journeys: AG2's seed puts nine projects in J5's waiting-for-a-visit queue and J5's schedule.spec.ts:30 times out behind them). The lead's decision: AG2's journey seed (ensureOrchestratorJourneys) keeps its projects out of every other journey's queues and lists: seed them in a company J5's and J9's journeys do not view (the Executive, who holds every company, can drive AG2's journey there; add no journey person to users.ts), or, if AG2's journey needs a company-1 Project Manager, seed only as many projects as its own cases need (not nine) with no step waiting on the queue's days; say which you did. Then remake the pictures that change (visit-book-from-free-times on each project, any of AG2's own), and run the journeys again: each project on a fresh database, update then verify in full; J5's schedule.spec.ts must pass on phone in the full run. Report: ag2-orchestrator prepped after HR3, the seed fixed.

lane: 416
role: ahead
branch: prep/f3-field-jobs
run_file: docs/runs/phase4/f3-field-jobs.md
wait_for: none
done_when: report: f3-field-jobs ahead-prepped on FN6
note: F3's ahead-prep in the morning's chain (AG1 #372 → FN6 → F3, each needing the owner's checks-ok). On prep/f3-field-jobs (ahead-prepped on VC1, with 0343/0344 folded into 0342), take in by merge commits origin/main (42c7617c0: J8, HR3, J10, #370 merged; or later) and then FN6's prep head origin/prep/fn6-job-costing (fe9ed7602 or later: main + AG1's head + FN6, migrations AG1 0360–0361, FN6 0362–0363; its journeys are still running in the lead's VM: if its head moves, take it in once more before your journeys). Renumber F3's migrations after FN6's 0363 against FN6's prep head, journal times after; db:generate no changes; DATABASE's numbers corrected. Redefinitions against the merged base, every line kept: app.documents_missing() (plus F3's refused-photo clause), J6's qc submit rule (F4's upload rule), D2's and J8's dispatch definers (J8's 0359 dispatch_depart and dcr functions: F3's arrival must not drop them), app.platform_only_permissions() (HR3's 0357) if touched. js-budget.json: F3's pages at measure plus 5 %; no shared page raised. Every integrate.sh part, the field app's jest suites, the journeys and the Linux baselines, each project on a fresh database, update then verify in full (known flakes rerun once). Report: f3-field-jobs ahead-prepped on FN6.

lane: 418
role: review
branch: feat/hr4-ca-export
run_file: docs/runs/phase5/hr4-ca-export.md
wait_for: none
done_when: review: hr4-ca-export done
note: Tier A review of HR4, the monthly salary sheet for the CA (started in the lead's VM, finished on seat 1), with the slice-reviewer's checklist and the phase5 design's HR4 section. Check above all: hr.export alone makes and reads a sheet, for its company; a salary_sheet file is read only by hr.export for the company (the two restrictive policies) and inserted by no request role; the sheet freezes its figures (salary_sheet_lines), so a version never changes when the staff record does, and its people and money equal HR2's attendanceMonthTotals() and HR3's released incentives and FN5's reimbursed claims (app.salary_sheet_issue()'s SQL checks); no figure the CA must give is invented (named defaults only); the audit row carries no personal value beyond the version's reason; IST months; EXPLAIN for the reads; the journeys with axe. Run the whole security suite on your slot's database (known flakes rerun once). Write the findings into the run file's Review section, then review: hr4-ca-export done.

lane: 421
role: brief
branch: feat/dp1b-privacy-coverage
run_file: docs/runs/phase7/dp1b-privacy-coverage.md
wait_for: none
done_when: brief: dp1b-privacy-coverage drafted
note: Draft a run file for a new slice, DP1b (the lead's decision of 04-12-2026): DP1's erasure and copy (docs/runs/phase7/dp1-privacy-rights.md on prep/dp1-privacy-rights; its last entries list the gaps at lines ~409, ~471 and ~530) name none of the tables merged after DP1 was built. DP1b, built after DP1 merges: for every table on main holding a person's data, a classification — erased (or anonymised) with the person's case, kept with a stated reason (statutory records: tax and GST vouchers, pay and incentive records, job costs, reconciliation, subsidy applications as government records), or listed in the person's copy — and the erasure and copy extended to match: at least F3's surveys, survey_photos and project_signatures (and a photo's captured_* place), J7's document_intakes and their WhatsApp files, J9's visit_offers, J4's subsidy flows, TC3's reconciliation rows, FN5's approvals, HR2's regularisations and attendance_event_reviews, F4's attendance_events, HR3's incentive tables, FN6's job cost tables, J10's discom_packs, J11's handovers and CMC register, AG2's project_sla_alerts, AG3's chief_briefings, VC1's voice_commands (its own trigger), H4's and R2's tables, HR4's salary sheets; plus a guard test that fails when any table with a person's data (by a declared list or a column marker) is not classified, so no later slice can leave a gap. Periods stay the legal adviser's (named defaults as DP1's). Use the run-file layout of the other phase7 run files (brief, points the lead must confirm, tests, documents). Commit the run file on the branch and push: brief: dp1b-privacy-coverage drafted.
