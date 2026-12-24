seat: 6
max_agents: 2
updated: 24-12-2026 23:51 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1063
role: fix
branch: feat/vs-home
run_file: docs/runs/phase7/vs-home.md
wait_for: none
done_when: report: vs-home ready
note: URGENT, first in line, by the agent of HR's fixes, which waits for GitHub (it stops there and does this first): four points before Home merges, some twenty links in eight files. The lead's word at the end of the run file says exactly how.

lane: 1033
role: review
branch: fix/fu-as-read-b
run_file: docs/runs/phase7/fu-read-then-done.md
wait_for: report: fu-as-read-b done
done_when: review: fu-as-read-b done
note: Each command by its own row: two people, two connections, the change still open; is the sentence true and the record as the second person left it; and does any caller that is no screen (a worker, the field app, an assistant) now get refused that should not.

lane: 1034
role: fix
branch: feat/vs-people-hr
run_file: docs/runs/phase7/vs-people-hr.md
wait_for: none
done_when: report: vs-people-hr fixes
note: Start now. Your numbers hold; the first thing to mend is a sentence that says nothing waits when something does. The review and the lead's word stand at the end of the run file.

lane: 1078
role: review
branch: fix/fu-as-read-a
run_file: docs/runs/phase7/fu-read-then-done.md
wait_for: none
done_when: review: fu-as-read-a done
note: Moved here from seat 15, whose account waits for its limit; start as soon as a place is free. You know the helper best. Each command by its own row: two people, two connections, the change still open; a person without the rates; is the sentence true and the record as the second person left it; and does any caller that is no screen (a worker, the field app, an assistant) now get refused that should not.
