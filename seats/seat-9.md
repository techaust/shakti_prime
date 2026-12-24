seat: 9
max_agents: 2
updated: 24-12-2026 20:53 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1061
role: fix
branch: feat/vs-leads
run_file: docs/runs/phase7/vs-leads.md
wait_for: none
done_when: report: vs-leads ready
note: Moved here from seat 11, whose account waits for its limit: start now from what is pushed (main is taken in, N1 and N2 are mended; the checks on the merged code are what is left). Start now: your slice may merge. N1 and N2 of the check, then main taken in and everything made ready for the pull request, as the lead's word at the end of the run file says.

lane: 1030
role: build
branch: fix/fu-as-read-a
run_file: docs/runs/phase7/fu-read-then-done.md
wait_for: none
done_when: report: fu-as-read-a done
note: This is lane 976 going on, by the same agent, on a branch of its own: push nothing more to fix/fu-read-then-done, merge what you have committed into this branch. Buying, Stock, Money, Returns and Settings are yours, the high rows first; seat 11 takes the other half. The lead's word stands at the end of the reports.
