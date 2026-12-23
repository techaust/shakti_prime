seat: 8
max_agents: 2
updated: 23-12-2026 08:12 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 532
role: build
branch: fix/fu-stock-truth
run_file: docs/runs/phase7/fu-stock-truth.md
wait_for: none
done_when: report: fu-stock-truth done
note: continue. The early check is accepted, its assumptions too. Go on to points 4 to 10 and the journeys. The untrue comment in dispatch-gates.tsx is yours to correct once you have taken nothing else of that file.

lane: 581
role: build
branch: fix/fu-scope-null
run_file: docs/runs/phase7/fu-scope-null.md
wait_for: none
done_when: report: fu-scope-null early check
note: Tier A. You found this one. It comes before fu-stock-truth whenever both want the machine. All four points, then stop at the early check.
