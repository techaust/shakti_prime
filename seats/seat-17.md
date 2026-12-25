seat: 17
max_agents: 2
updated: 25-12-2026 16:17 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1178
role: fix
branch: fix/fu-seen-buying
run_file: docs/runs/phase7/fu-seen-buying.md
wait_for: none
done_when: report: fu-seen-buying joined
note: Your own slice comes onto the collecting branch: the lead's word at the end of the report.

lane: 1204
role: fix
branch: fix/fu-seen-areas
run_file: docs/runs/phase7/fu-seen-areas.md
wait_for: none
done_when: report: fu-seen-areas mends
note: Your own six findings, ruled at the end of the review. Beside the join of what buying showed.

lane: 1226
role: close
branch: fix/fu-seen-buying
run_file: docs/runs/phase7/fu-seen-buying.md
wait_for: none
done_when: close: seat 17
note: For the seat session itself, no agent for it: seats/readme.md, 'The close of a day'. The week's limit of the accounts is near. FIRST, within minutes: tell each running agent (SendMessage) to commit and push what it has and to write 'Where it stands' at the end of its report. THEN let it go on to its lane's done_when, pushing after every part. Start no other lane. When your lanes are done, push this subject and end your turn: do not run wait.sh again until the owner starts the day.
