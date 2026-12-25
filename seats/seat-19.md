seat: 19
max_agents: 2
updated: 25-12-2026 16:17 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1207
role: fix
branch: fix/fu-web-types
run_file: docs/runs/phase7/fu-web-types.md
wait_for: none
done_when: report: fu-web-types the weight
note: Two passes of the types first, as a commit of its own, then the seven pages' weight: the lead's last words at the end of the report.

lane: 1203
role: fix
branch: fix/fu-sign-in-closes
run_file: docs/runs/phase7/fu-sign-in-closes.md
wait_for: none
done_when: report: fu-sign-in-closes mends
note: Your own SC1 to SC7, ruled at the end of the review. After lane 1202.

lane: 1228
role: close
branch: fix/fu-web-types
run_file: docs/runs/phase7/fu-web-types.md
wait_for: none
done_when: close: seat 19
note: For the seat session itself, no agent for it: seats/readme.md, 'The close of a day'. The week's limit of the accounts is near. FIRST, within minutes: tell each running agent (SendMessage) to commit and push what it has and to write 'Where it stands' at the end of its report. THEN let it go on to its lane's done_when, pushing after every part. Start no other lane. When your lanes are done, push this subject and end your turn: do not run wait.sh again until the owner starts the day.
