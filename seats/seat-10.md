seat: 10
max_agents: 2
updated: 25-12-2026 00:53 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1090
role: fix
branch: feat/vs-returns
run_file: docs/runs/phase7/vs-returns.md
wait_for: none
done_when: report: vs-returns ready
note: Your own slice, first in line once a place is free: four small points after seat 9's check; the lead's word of 25-12-2026 at the end of the report is the list.

lane: 1073
role: build
branch: feat/vs-customers
run_file: docs/runs/phase7/vs-customers.md
wait_for: none
done_when: report: vs-customers done
note: Moved here from seat 13, whose account waits for its limit; go on from what is pushed (f6f0ac8ba), and typecheck first, since the last commits say they were not. Continue: the lead's answers stand at the end of the report. After the field app's fixes where both need the machine. The customers' list and page, the duplicates, New lead and Walk-in customer as one form, each as the approved drawing has it, computer and phone, light and dark, with much, little and nothing on it, with no signal; a form asks before unsaved work is lost. Change nothing under components/shell or components of the kit: what is missing you report. Then the journeys, the pictures looked at beside the drawing, your scores against the 10/10 checklist with what keeps each from 10.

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
