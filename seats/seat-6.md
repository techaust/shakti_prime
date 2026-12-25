seat: 6
max_agents: 2
updated: 25-12-2026 16:15 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1157
role: build
branch: fix/fu-booked-and-away
run_file: docs/runs/phase7/fu-booked-and-away.md
wait_for: none
done_when: report: fu-booked-and-away done
note: You know both sides of it now. The table first ('report: fu-booked-and-away early check'), then go on without waiting. While you stood still every screen area and the menu panels came into join/two (082b53011): take it once, before your last runs, not for each part.

lane: 1205
role: review
branch: fix/fu-erase-assistants
run_file: docs/runs/phase7/fu-erase-assistants.md
wait_for: none
done_when: review: fu-erase-assistants, last look
note: It is in join/two already (0522, 0523): look at it there. R2-1, R2-2, R2-3 and R2-8 by the ways you found them, on the joined branch.
