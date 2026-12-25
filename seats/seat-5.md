seat: 5
max_agents: 2
updated: 25-12-2026 16:18 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1135
role: review
branch: fix/fu-chat-readers
run_file: docs/runs/phase7/fu-chat-readers.md
wait_for: report: fu-chat-readers done
done_when: review: fu-chat-readers, the matrix and the cost
note: Tier A, one of two: every role and company, two companies with two roles, changed roles, every agent, both pools, no context; every read of the early check's table before and after; the plans at 50,000 customers and 500,000 messages.

lane: 1230
role: close
branch: fix/fu-chat-readers
run_file: docs/runs/phase7/fu-chat-readers.md
wait_for: none
done_when: close: seat 5
note: For the seat session itself, no agent for it: seats/readme.md, 'The close of a day'. The week's limit of the accounts is near. FIRST, within minutes: tell each running agent (SendMessage) to commit and push what it has and to write 'Where it stands' at the end of its report. THEN let it go on to its lane's done_when, pushing after every part. Start no other lane. When your lanes are done, push this subject and end your turn: do not run wait.sh again until the owner starts the day.
