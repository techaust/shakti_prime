seat: 9
max_agents: 2
updated: 25-12-2026 05:22 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1115
role: fix
branch: fix/fu-as-read-b
run_file: docs/runs/phase7/fu-read-then-done.md
wait_for: none
done_when: report: fu-as-read-b ready
note: First in line once a place is free: your own part two after seat 16's review; the lead's word of 25-12-2026 is the list. fu-seen-areas needs it.

lane: 1080
role: fix
branch: feat/vs-visits
run_file: docs/runs/phase7/vs-visits.md
wait_for: none
done_when: report: vs-visits fixes
note: Start now. Seat 10's review of the visits and the lead's ruling on each finding stand in the run file: do them all. You wrote the first part of `seen` for the other forms, which H2 and H3 need; seat 7 built the slice and its report says how it is laid out.

lane: 1107
role: build
branch: fix/fu-seen-areas
run_file: docs/runs/phase7/fu-seen-areas.md
wait_for: none
done_when: report: fu-seen-areas done
note: Start now: you wrote parts one and two. The branch stands on feat/vs-areas; the run file is the list.
