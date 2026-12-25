seat: 20
max_agents: 2
updated: 25-12-2026 16:17 UTC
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
done_when: report: fu-stop-kept early check
note: The early check alone today; the building waits for the next day.

lane: 1229
role: close
branch: fix/fu-next-person
run_file: docs/runs/phase7/fu-next-person.md
wait_for: none
done_when: close: seat 20
note: For the seat session itself, no agent for it: seats/readme.md, 'The close of a day'. The week's limit of the accounts is near. FIRST, within minutes: tell each running agent (SendMessage) to commit and push what it has and to write 'Where it stands' at the end of its report. THEN let it go on to its lane's done_when, pushing after every part. Start no other lane. When your lanes are done, push this subject and end your turn: do not run wait.sh again until the owner starts the day.
