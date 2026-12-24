seat: 18
max_agents: 2
updated: 24-12-2026 19:43 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 986
role: fix
branch: feat/vs-settings-people
run_file: docs/runs/phase7/vs-settings-people.md
wait_for: none
done_when: report: vs-settings-people last mends
note: Moved here from seat 1: start now. Your round held in every race; four small things are left, N1 first. The lead's word stands at the end of the reports.

lane: 1027
role: review
branch: feat/production-only
run_file: docs/runs/phase7/production-only.md
wait_for: report: production-only part one
done_when: review: production-only part one
note: Your findings by the ways you found them, then the part that empties, on local databases only: cut the connection at every statement, two people, a colleague at work, a wrong copy, a wrong commit; and the way back from its first line to its last.

lane: 1047
role: build
branch: feat/vs-settings-people
run_file: docs/runs/phase7/vs-settings-people.md
wait_for: none
done_when: report: seat 18 alive
note: Light, at once, beside whatever runs: one line under Report with the time, what runs now in each of your lanes and what each waits for; push it with this subject. For your information: feat/vs-people stands on main and the corrected Money since 01:13 (5dec6e61b); take it in when your last mends are done. Then go on as before.
