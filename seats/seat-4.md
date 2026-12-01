seat: 4
max_agents: 4
updated: 01-12-2026 15:14 UTC
note: protocol v2.1 (seats/readme.md: the brief and ahead roles are new); the push of 01-12 to 07-12-2026. Start lanes in the order listed. Usage reading 01-12-2026 14:07 UTC.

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

lane: 304
role: prep
branch: feat/j4-subsidy
run_file: docs/runs/phase4/j4-subsidy.md
wait_for: none
done_when: report: j4-subsidy prepped
note: Its prep against main as it is when the lane starts (FN4 and H3, and whatever has merged since, came in after its prep after #339). Start it after lane 283 (one prep at a time). Drop its js-budget.json raises wherever the page passes without them. Carry every line of main's latest in each redefinition (the watch list in seats/lead-handover.md).
