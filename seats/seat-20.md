seat: 20
max_agents: 2
updated: 25-12-2026 16:04 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1149
role: build
branch: fix/fu-next-person
run_file: docs/runs/phase7/fu-next-person.md
wait_for: none
done_when: report: fu-next-person, the mechanism
note: The lead has approved your table and answered the questions (the word of 25-12-2026 at the end of the report). Build cut 1's mechanism and its corrections of what is told today; the new kinds follow in a lane of their own.

lane: 1210
role: build
branch: fix/fu-stop-kept
run_file: docs/runs/phase7/fu-stop-kept.md
wait_for: none
done_when: report: fu-stop-kept done
note: Beside lane 1149. The early check first ('report: fu-stop-kept early check'), then go on without waiting.
