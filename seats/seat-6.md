seat: 6
max_agents: 2
updated: 24-12-2026 17:24 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1026
role: review
branch: fix/fu-read-then-done
run_file: docs/runs/phase7/fu-read-then-done.md
wait_for: none
done_when: review: fu-read-then-done helper mends
note: Moved here from seat 15 (its account waits until 00:10): start now. The review you follow is not yours: it stands in the run file with its scenarios, take them one by one. The mends of your review alone, each by the way you found it, and the 12 faults you did not come to. Urgent: 75 commands wait for it.

lane: 907
role: review
branch: feat/vs-visits
run_file: docs/runs/phase7/vs-visits.md
wait_for: report: vs-visits done
done_when: review: vs-visits done
note: Beside the last part of My people, opens when Visits is reported done. As a Project Manager who books forty visits a week, an engineer, a crew of three, a scheduler of two companies: a clash, leave under way, a visit moved twice, cancelled with the customer told or not, the same visit moved by two people, midnight and a holiday; is the board, the visit's page, the phone and the customer's message one truth. Then screen by screen beside the approved drawing and the 10/10 checklist, computer, 400 and 320 px, light and dark, twice the text, by keyboard, with no signal, with your own scores.

lane: 922
role: fix
branch: feat/vs-home
run_file: docs/runs/phase7/vs-home.md
wait_for: none
done_when: report: vs-home fixes
note: Beside Staff and pay, and before it when both need the machine: Home merges first. The review and the lead's rulings stand in the run file.
