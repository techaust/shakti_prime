seat: 6
max_agents: 2
updated: 23-12-2026 11:56 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 648
role: build
branch: feat/vs-shared
run_file: docs/runs/phase7/vs-shared.md
wait_for: none
done_when: report: vs-shared early check
note: Tier A, the first slice of the visual build that other areas wait for. fix/fu-sales-truth is reviewed, corrected and being prepared: start from it (origin/fix/fu-sales-truth taken in by a merge commit) and from origin/fix/fu-ci-journeys, the queue; take main in once they are there. All four parts with their tests; there is no screen. Stop at the early check.
