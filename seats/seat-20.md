seat: 20
max_agents: 2
updated: 25-12-2026 09:06 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1149
role: build
branch: fix/fu-next-person
run_file: docs/runs/phase7/fu-next-person.md
wait_for: none
done_when: report: fu-next-person, the mechanism
note: The lead has approved your table and answered the questions (the word of 25-12-2026 at the end of the report). Build cut 1's mechanism and its corrections of what is told today; the new kinds follow in a lane of their own.

lane: 1151
role: fix
branch: feat/vs-home-work
run_file: docs/runs/phase7/vs-home-work.md
wait_for: none
done_when: report: vs-home-work ready
note: Your six homes after seat 2's review: the lead's ruling of 25-12-2026 at the end of the report is the list, H1 first, then take in origin/join/two.
