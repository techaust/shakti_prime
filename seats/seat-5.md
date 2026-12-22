seat: 5
max_agents: 2
updated: 22-12-2026 20:25 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 452
role: build
branch: fix/fu-merge-guard
run_file: docs/runs/phase7/fu-merge-guard.md
wait_for: none
done_when: report: fu-merge-guard early check
note: Start with this lane before lane 460: every other change to the checks waits for it. Stop at the early check; the lead answers with a new lane.

lane: 460
role: build
branch: fix/fu-test-suites
run_file: docs/runs/phase7/fu-test-suites.md
wait_for: none
done_when: report: fu-test-suites early check
note: Stop at the early check; the lead answers with a new lane.
