seat: 11
max_agents: 2
updated: 25-12-2026 16:17 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1209
role: fix
branch: fix/fu-two-tabs
run_file: docs/runs/phase7/fu-two-tabs.md
wait_for: none
done_when: report: fu-two-tabs joined
note: The join with join/two, all screens in it: the lead's last word at the end of the report. Start now, do not wait for seat 14's look.

lane: 1222
role: close
branch: fix/fu-two-tabs
run_file: docs/runs/phase7/fu-two-tabs.md
wait_for: none
done_when: close: seat 11
note: For the seat session itself, no agent for it: seats/readme.md, 'The close of a day'. The week's limit of the accounts is near. FIRST, within minutes: tell each running agent (SendMessage) to commit and push what it has and to write 'Where it stands' at the end of its report. THEN let it go on to its lane's done_when, pushing after every part. Start no other lane. When your lanes are done, push this subject and end your turn: do not run wait.sh again until the owner starts the day.
