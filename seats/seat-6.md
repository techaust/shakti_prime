seat: 6
max_agents: 2
updated: 25-12-2026 16:17 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1157
role: build
branch: fix/fu-booked-and-away
run_file: docs/runs/phase7/fu-booked-and-away.md
wait_for: none
done_when: report: fu-booked-and-away done
note: You know both sides of it now. The table first ('report: fu-booked-and-away early check'), then go on without waiting. While you stood still every screen area and the menu panels came into join/two (082b53011): take it once, before your last runs, not for each part.

lane: 1217
role: close
branch: fix/fu-booked-and-away
run_file: docs/runs/phase7/fu-booked-and-away.md
wait_for: none
done_when: close: seat 6
note: For the seat session itself, no agent for it: seats/readme.md, 'The close of a day'. The week's limit of the accounts is near. FIRST, within minutes: tell each running agent (SendMessage) to commit and push what it has and to write 'Where it stands' at the end of its report. THEN let it go on to its lane's done_when, pushing after every part. Start no other lane. When your lanes are done, push this subject and end your turn: do not run wait.sh again until the owner starts the day.
