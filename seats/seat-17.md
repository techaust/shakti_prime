seat: 17
max_agents: 2
updated: 25-12-2026 03:43 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1085
role: fix
branch: feat/vs-buying
run_file: docs/runs/phase7/vs-buying.md
wait_for: none
done_when: report: vs-buying ready
note: Your own slice, first in line once a place is free. The check of seat 20 found only small points; the lead's list of 25-12-2026 at the end of the report is all that is left.

lane: 1002
role: fix
branch: feat/vs-sales
run_file: docs/runs/phase7/vs-sales.md
wait_for: none
done_when: report: vs-sales fixes
note: Start now with the data's findings 2 to 7 (seat 20's); the screens' review is being written by seat 1 and joins the same round. The lead's word stands at the end of the reports.

lane: 1100
role: review
branch: feat/vs-insight
run_file: docs/runs/phase7/vs-insight.md
wait_for: none
done_when: review: vs-insight check
note: As soon as a place is free. Your twelve points by the ways you found them, and your scores.

lane: 1108
role: review
branch: fix/fu-seen-areas
run_file: docs/runs/phase7/fu-seen-areas.md
wait_for: report: fu-seen-areas done
done_when: review: fu-seen-areas done
note: You reviewed part one: the same script over these commands, each as every role, two people on two connections.
