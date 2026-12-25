seat: 16
max_agents: 2
updated: 25-12-2026 16:17 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1208
role: fix
branch: feat/vs-shell-panels
run_file: docs/runs/phase7/vs-shell-panels.md
wait_for: none
done_when: report: vs-shell-panels after the join
note: It is in join/two: look once at the six places the lead decided (last word at the end of the report). Before lane 1172 goes on with its pages.

lane: 1172
role: build
branch: fix/fu-seller-sees
run_file: docs/runs/phase7/fu-seller-sees.md
wait_for: none
done_when: report: fu-seller-sees done
note: Moved from seat 5, not begun there. After lane 1141 or beside it, two agents at most. The table first ('report: fu-seller-sees early check'), then go on without waiting; the rights and reads before the page.

lane: 1225
role: close
branch: feat/vs-shell-panels
run_file: docs/runs/phase7/vs-shell-panels.md
wait_for: none
done_when: close: seat 16
note: For the seat session itself, no agent for it: seats/readme.md, 'The close of a day'. The week's limit of the accounts is near. FIRST, within minutes: tell each running agent (SendMessage) to commit and push what it has and to write 'Where it stands' at the end of its report. THEN let it go on to its lane's done_when, pushing after every part. Start no other lane. When your lanes are done, push this subject and end your turn: do not run wait.sh again until the owner starts the day.
