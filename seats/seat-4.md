seat: 4
max_agents: 4
updated: 01-12-2026 14:07 UTC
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
