seat: 18
max_agents: 2
updated: 24-12-2026 15:49 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 986
role: fix
branch: feat/vs-settings-people
run_file: docs/runs/phase7/vs-settings-people.md
wait_for: none
done_when: report: vs-settings-people last mends
note: Moved here from seat 1: start now. Your round held in every race; four small things are left, N1 first. The lead's word stands at the end of the reports.

lane: 992
role: review
branch: feat/production-only
run_file: docs/runs/phase7/production-only.md
wait_for: none
done_when: review: production-only early check
note: Start now. The one tool of this product that can destroy everything. Assume a tired owner, a wrong window, a wrong shell, an agent, a live database that somebody marked by hand, a copy of another database, two people, a cut connection at every step, a colleague at work on the site: try to get past the refusals, on local databases only, and count what each fault leaves behind. Then read the order for the moment in which something is gone and cannot come back. Findings ranked, under Review; push the high ones as you find them, since the builder goes on beside you.
