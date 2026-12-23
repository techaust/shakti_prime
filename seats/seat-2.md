seat: 2
max_agents: 2
updated: 23-12-2026 06:37 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 521
role: review
branch: fix/fu-sales-assistants
run_file: docs/runs/phase7/fu-sales-assistants.md
wait_for: none
done_when: review: fu-sales-assistants done
note: Tier B, one review. Your time on: sent_at's guard and every way a quote is sent; the report's figures against the lists for each role; the call bar staying with its own lead through every change of lead, tab and a slow load, and an outcome never saved on another; the filter still passing ordinary names while refusing look-alike words.

lane: 531
role: build
branch: fix/fu-shell-search
run_file: docs/runs/phase7/fu-shell-search.md
wait_for: none
done_when: report: fu-shell-search done
note: continue. The early check is accepted, its assumptions too. Go on to the box and points 2 to 8. One addition: a Sales Team Lead of several companies finds their teams' leads' customers with All companies chosen, the way fu-sales-truth reads the lists (one read per company, on fix/fu-sales-truth), without passing 300 ms. The top bar's look and the menu stay as they are.
