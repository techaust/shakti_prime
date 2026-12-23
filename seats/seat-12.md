seat: 12
max_agents: 2
updated: 23-12-2026 06:37 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 520
role: review
branch: review/fu-ci-journeys-2
run_file: docs/runs/phase7/fu-ci-journeys.md
wait_for: none
done_when: review: fu-ci-journeys done
note: The second of two independent reviews, on a review branch. Your part is the workflow itself: shell, permissions, pinned actions, the time limits in their order, the number of jobs at once for one and for three pull requests, the load harness job's paths and its first real run's risks, the webhook phrases, Dependabot's line; and the journeys that hold only their own rows now, read for what else they could lean on.

lane: 534
role: build
branch: fix/fu-money-confirm
run_file: docs/runs/phase7/fu-money-confirm.md
wait_for: none
done_when: report: fu-money-confirm done
note: continue. The early check is accepted, its assumptions too. Go on to points 2, 3, 5, 7 and 8 and the rest of 6 and 9, with their journeys.
