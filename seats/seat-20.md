seat: 20
max_agents: 2
updated: 24-12-2026 12:19 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 920
role: build
branch: fix/fu-person-leaves
run_file: docs/runs/phase7/fu-person-leaves.md
wait_for: none
done_when: report: fu-person-leaves early check
note: Your own find of part 2, and a good one. Beside the review of the erasure. The early check: the commands, the notice and the count of Executives with their tests, before any screen.

lane: 949
role: review
branch: fix/fu-erase-own
run_file: docs/runs/phase7/fu-erase-own.md
wait_for: report: fu-erase-own fixes
done_when: review: fu-erase-own check
note: Your findings by the ways you found them, the whole database before and after once more, and what was written while an order was waited for. Then the words of the case and of the answer against what the database holds. A review one can build on.
