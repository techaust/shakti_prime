seat: 9
max_agents: 2
updated: 25-12-2026 01:44 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1096
role: fix
branch: fix/fu-as-read-a
run_file: docs/runs/phase7/fu-read-then-done.md
wait_for: none
done_when: report: fu-as-read-a ready
note: First in line once a place is free: your own part one, four one-line points after seat 17's review; the lead's word of 25-12-2026 is the list.

lane: 1080
role: fix
branch: feat/vs-visits
run_file: docs/runs/phase7/vs-visits.md
wait_for: none
done_when: report: vs-visits fixes
note: Start now. Seat 10's review of the visits and the lead's ruling on each finding stand in the run file: do them all. You wrote the first part of `seen` for the other forms, which H2 and H3 need; seat 7 built the slice and its report says how it is laid out.

lane: 1091
role: build
branch: fix/fu-as-read-b
run_file: docs/runs/phase7/fu-read-then-done.md
wait_for: none
done_when: report: fu-as-read-b done
note: Start now. Moved here from seat 11, whose account waits for its limit; you wrote part one. Go on from what is pushed; vs-leads is ready since (33582219d). Start now: the second half of the commands that must do what the person read, and nothing else. Section 3 of the run file has every row with its smallest mend, AGENTS §5 the recipe. Visits first, then the others in the lead's order; read the area's own branch before each row, since some are mended there.
