seat: 7
max_agents: 2
updated: 23-12-2026 08:12 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 569
role: build
branch: fix/fu-orders-without-prices
run_file: docs/runs/phase7/fu-orders-without-prices.md
wait_for: none
done_when: report: fu-orders-without-prices early check
note: Tier A. Stop at the early check.

lane: 579
role: fix
branch: fix/fu-sales-truth
run_file: docs/runs/phase7/fu-sales-truth.md
wait_for: none
done_when: report: fu-sales-truth fixes
note: Findings 1, 2 and 4, each with its test; this lane comes before your build. 1: when the address names a company and the reader is one readsTeamsApart() picks out, the customer's page reads that company alone; everyone else keeps the wide read; look at the page's other wide reads with it, and test that every row the lead list and the orders show that person opens. 2: the words say whose count it is, on the card and in the merge question. 4: one number, archived leads named apart. 3 and 5 are follow-ups of the lead's; 6 has its own slice, fu-scope-null: leave app.scope_ok() and app.merge_customers() alone.
