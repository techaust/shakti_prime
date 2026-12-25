seat: 13
max_agents: 2
updated: 25-12-2026 12:53 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1188
role: fix
branch: feat/vs-customers
run_file: docs/runs/phase7/vs-customers.md
wait_for: none
done_when: report: vs-customers joined
note: The way onto the collecting branch goes by the leads: the lead's last word at the end of the report is the list.

lane: 1142
role: review
branch: fix/fu-other-person
run_file: docs/runs/phase7/fu-other-person.md
wait_for: report: fu-other-person done
done_when: review: fu-other-person done
note: Your eight findings by the ways you found them, then the frame: the cover, the question, A coming back, a page renewed under the hands, on a computer and a phone.
