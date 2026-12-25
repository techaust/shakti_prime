seat: 18
max_agents: 2
updated: 25-12-2026 16:17 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1198
role: build
branch: fix/fu-goods-and-money
run_file: docs/runs/phase7/fu-goods-and-money.md
wait_for: none
done_when: report: fu-goods-and-money done
note: Taken over from seat 15, which stands still; what it pushed stands. Its plan is approved whole, the lead's words at the end of the report are the order: the three faults, 2, 4, then 1 (the dealer's days; sales is in join/two); 3 once the returns are in. First take in origin/join/two.

lane: 1227
role: close
branch: fix/fu-goods-and-money
run_file: docs/runs/phase7/fu-goods-and-money.md
wait_for: none
done_when: close: seat 18
note: For the seat session itself, no agent for it: seats/readme.md, 'The close of a day'. The week's limit of the accounts is near. FIRST, within minutes: tell each running agent (SendMessage) to commit and push what it has and to write 'Where it stands' at the end of its report. THEN let it go on to its lane's done_when, pushing after every part. Start no other lane. When your lanes are done, push this subject and end your turn: do not run wait.sh again until the owner starts the day.
