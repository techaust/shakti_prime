seat: 8
max_agents: 2
updated: 25-12-2026 16:17 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1206
role: fix
branch: feat/vs-customers
run_file: docs/runs/phase7/vs-customers.md
wait_for: none
done_when: report: vs-customers after the join
note: It is in join/two: only what your own runs still show. The lead's last word is at the end of the report.

lane: 1199
role: fix
branch: fix/fu-commas
run_file: docs/runs/phase7/fu-commas.md
wait_for: none
done_when: report: fu-commas mends
note: Your own findings: the lead's ruling at the end of the review. The customers' join goes first; beside it if a place is free.

lane: 1219
role: close
branch: feat/vs-customers
run_file: docs/runs/phase7/vs-customers.md
wait_for: none
done_when: close: seat 8
note: For the seat session itself, no agent for it: seats/readme.md, 'The close of a day'. The week's limit of the accounts is near. FIRST, within minutes: tell each running agent (SendMessage) to commit and push what it has and to write 'Where it stands' at the end of its report. THEN let it go on to its lane's done_when, pushing after every part. Start no other lane. When your lanes are done, push this subject and end your turn: do not run wait.sh again until the owner starts the day.
