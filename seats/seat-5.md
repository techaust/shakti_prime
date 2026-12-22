seat: 5
max_agents: 2
updated: 22-12-2026 22:35 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 498
role: build
branch: fix/fu-test-suites
run_file: docs/runs/phase7/fu-test-suites.md
wait_for: none
done_when: report: fu-test-suites done
note: continue. The leak is real and this slice closes it: read the lead's answer at the end of the Report section. Commit the fix and its tests first, then the breaking proofs, then points 3 to 6.
