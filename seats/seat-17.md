seat: 17
max_agents: 2
updated: 25-12-2026 00:36 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1085
role: fix
branch: feat/vs-buying
run_file: docs/runs/phase7/vs-buying.md
wait_for: none
done_when: report: vs-buying ready
note: Your own slice, first in line once a place is free. The check of seat 20 found only small points; the lead's list of 25-12-2026 at the end of the report is all that is left.

lane: 1081
role: review
branch: fix/fu-as-read-a
run_file: docs/runs/phase7/fu-read-then-done.md
wait_for: none
done_when: review: fu-as-read-a done
note: Moved here from seat 15, whose account waits for its limit; start as soon as a place is free. You know the helper best. Each command by its own row: two people, two connections, the change still open; a person without the rates; is the sentence true and the record as the second person left it; and does any caller that is no screen (a worker, the field app, an assistant) now get refused that should not.

lane: 1002
role: fix
branch: feat/vs-sales
run_file: docs/runs/phase7/vs-sales.md
wait_for: none
done_when: report: vs-sales fixes
note: Start now with the data's findings 2 to 7 (seat 20's); the screens' review is being written by seat 1 and joins the same round. The lead's word stands at the end of the reports.
