seat: 10
max_agents: 2
updated: 23-12-2026 07:29 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 515
role: fix
branch: fix/fu-finance-speed
run_file: docs/runs/phase7/fu-finance-speed.md
wait_for: none
done_when: report: fu-finance-speed fixes
note: Both reviews are in: seat 3's in this file, seat 17's in the same file on review/fu-finance-speed-2 (copy it into the Review section first). Fix seat 3's 1 to 3 and seat 17's 2 to 4 (its 4 and seat 3's 2 are one test). Seat 17's 1, the Executive's job-cost summary at 311 to 324 ms: look once more at its plan for something that changes no row and loosens no rule (what it reads twice, a missing index, a join in the wrong order); if it comes under 300 ms on a fresh database in runs of 100, record it, and if not, finance.md says plainly that it misses, by how much and why. No cache.

lane: 570
role: build
branch: fix/fu-joined-customers
run_file: docs/runs/phase7/fu-joined-customers.md
wait_for: none
done_when: report: fu-joined-customers early check
note: Tier A. Stop at the early check.
