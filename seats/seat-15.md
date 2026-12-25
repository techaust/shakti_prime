seat: 15
max_agents: 2
updated: 25-12-2026 12:26 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1173
role: build
branch: fix/fu-goods-and-money
run_file: docs/runs/phase7/fu-goods-and-money.md
wait_for: none
done_when: report: fu-goods-and-money first part
note: Lane A, the money: your own plan is approved whole. First the three faults that lose money today, then points 2 and 4, from join/two. Point 1's plan and point 3 when the lead says.

lane: 1148
role: review
branch: fix/fu-erase-assistants
run_file: docs/runs/phase7/fu-erase-assistants.md
wait_for: report: fu-erase-assistants ready
done_when: review: fu-erase-assistants, last look
note: R2-1, R2-2, R2-3 and R2-8 by the ways you found them, on the joined branch.

lane: 1158
role: review
branch: fix/fu-booked-and-away
run_file: docs/runs/phase7/fu-booked-and-away.md
wait_for: report: fu-booked-and-away done
done_when: review: fu-booked-and-away, rights and moments
note: Tier A, one of two: every state of its table against every place, two at once in both orders, both pools, two companies; and the whole answers searched for a reason, a kind or the days of an absence.

lane: 1183
role: fix
branch: fix/fu-files-certain
run_file: docs/runs/phase7/fu-files-certain.md
wait_for: none
done_when: report: fu-files-certain fixes
note: You built it: the lead's ruling at the end of the report, the first and the fourth point first. Beside lane 1173, two agents at most.
