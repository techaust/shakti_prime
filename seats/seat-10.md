seat: 10
max_agents: 2
updated: 25-12-2026 13:11 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1181
role: fix
branch: feat/vs-assistants
run_file: docs/runs/phase7/vs-assistants.md
wait_for: none
done_when: report: vs-assistants joined
note: The suites are joined, thank you. What is left: the scores of every screen on the joined build, light, dark and phone, and what they show.

lane: 1167
role: fix
branch: fix/fu-lead-asker
run_file: docs/runs/phase7/fu-lead-asker.md
wait_for: none
done_when: report: fu-lead-asker data mends
note: Step 1 of the lead's word of 25-12-2026, 15:55, at the end of the report: whose words go to whom. Its pages come later.

lane: 1192
role: fix
branch: fix/fu-lead-asker
run_file: docs/runs/phase7/fu-lead-asker.md
wait_for: review: fu-lead-asker data mends
done_when: report: fu-lead-asker joined
note: Step 2 of the lead's word of 25-12-2026, 15:55: the join and the pages, P12 first. The leads are in join/two.
