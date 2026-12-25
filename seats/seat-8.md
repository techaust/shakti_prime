seat: 8
max_agents: 2
updated: 25-12-2026 09:35 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1156
role: fix
branch: feat/vs-leads
run_file: docs/runs/phase7/vs-leads.md
wait_for: none
done_when: report: vs-leads joined
note: Your own screens come onto the collecting branch: the lead's word of 25-12-2026, 15:05, at the end of the report is the list. Four slices wait for this one.

lane: 1134
role: build
branch: fix/fu-chat-readers
run_file: docs/runs/phase7/fu-chat-readers.md
wait_for: none
done_when: report: fu-chat-readers done
note: You know the chats and their definers best. The run file is the brief: the table of who reads what first ('report: fu-chat-readers early check'), then go on without waiting. When the reviews of fu-erase-assistants are in, that round comes to you as a lane of its own.
