seat: 5
max_agents: 2
updated: 25-12-2026 07:44 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1141
role: build
branch: fix/fu-commas
run_file: docs/runs/phase7/fu-commas.md
wait_for: none
done_when: report: fu-commas done
note: Small and exact: the run file is the brief. The table of every number first.

lane: 1135
role: review
branch: fix/fu-chat-readers
run_file: docs/runs/phase7/fu-chat-readers.md
wait_for: report: fu-chat-readers done
done_when: review: fu-chat-readers, the matrix and the cost
note: Tier A, one of two: every role and company, two companies with two roles, changed roles, every agent, both pools, no context; every read of the early check's table before and after; the plans at 50,000 customers and 500,000 messages.
