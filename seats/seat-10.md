seat: 10
max_agents: 2
updated: 22-12-2026 21:53 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 453
role: build
branch: fix/fu-finance-speed
run_file: docs/runs/phase7/fu-finance-speed.md
wait_for: none
done_when: report: fu-finance-speed early check
note: Stop at the early check; the lead answers with a new lane.

lane: 497
role: fix
branch: fix/fu-dev-scripts
run_file: docs/runs/phase7/fu-dev-scripts.md
wait_for: none
done_when: report: fu-dev-scripts fixes
note: Fix R1 to R7, all of them, each with its test, and R3's five sentences as the review words them; add with names removed to the past invoices on the same page. Also yours, by the lead's word: slice-integration.md §5 step 3 says the renumbering may run again after main moves, and §10's first lesson says the script stops on an edited moved migration. Run it beside your other lane.
