seat: 15
max_agents: 2
updated: 25-12-2026 09:46 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1042
role: review
branch: fix/fu-field-server
run_file: docs/runs/phase7/fu-field-server.md
wait_for: report: fu-field-server ready
done_when: review: fu-field-server check
note: M1 to M4 by the ways you found them, on the real push and pull.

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
