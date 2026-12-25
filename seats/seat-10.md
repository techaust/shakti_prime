seat: 10
max_agents: 2
updated: 25-12-2026 04:45 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1090
role: fix
branch: feat/vs-returns
run_file: docs/runs/phase7/vs-returns.md
wait_for: none
done_when: report: vs-returns ready
note: Your own slice, first in line once a place is free: four small points after seat 9's check; the lead's word of 25-12-2026 at the end of the report is the list.

lane: 1075
role: review
branch: feat/vs-visits
run_file: docs/runs/phase7/vs-visits.md
wait_for: report: vs-visits fixes
done_when: review: vs-visits check
note: The check of your own review's findings and of the lead's rulings: run each high and medium case again, two people at once in both orders, then your scores again.

lane: 1077
role: build
branch: feat/vs-assistants
run_file: docs/runs/phase7/vs-assistants.md
wait_for: none
done_when: report: vs-assistants done
note: Moved here from seat 5, whose account waits for its limit; go on from what is pushed (e07f26323). Beside the tests that fail by chance: start now, it has waited long enough. The Agent Inbox, Ask, Talk to Shakti, Files and the Playbook. The early check is seat 14's and excellent; the lead's word at the end of the report opens the screens.
