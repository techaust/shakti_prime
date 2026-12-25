seat: 12
max_agents: 2
updated: 25-12-2026 16:18 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1118
role: build
branch: fix/fu-other-person
run_file: docs/runs/phase7/fu-other-person.md
wait_for: none
done_when: report: fu-other-person done
note: The brief is on the branch, cut from fix/fu-two-tabs. Begin with the early check (what the page sends, where it is refused, the test over every command) and report it as 'report: fu-other-person early check'; go on without waiting for an answer. Take in fix/fu-two-tabs whenever seat 11's fixes come (lane 1092): the same files.

lane: 1137
role: fix
branch: feat/production-only
run_file: docs/runs/phase7/production-only.md
wait_for: report: production-only, the first round of mends
done_when: report: production-only, the second round of mends
note: All of seat 18's and seat 14's findings by the lead's ruling of 25-12-2026: what empties, the look and the way back.

lane: 1223
role: close
branch: fix/fu-other-person
run_file: docs/runs/phase7/fu-other-person.md
wait_for: none
done_when: close: seat 12
note: For the seat session itself, no agent for it: seats/readme.md, 'The close of a day'. The week's limit of the accounts is near. FIRST, within minutes: tell each running agent (SendMessage) to commit and push what it has and to write 'Where it stands' at the end of its report. THEN let it go on to its lane's done_when, pushing after every part. Start no other lane. When your lanes are done, push this subject and end your turn: do not run wait.sh again until the owner starts the day.
