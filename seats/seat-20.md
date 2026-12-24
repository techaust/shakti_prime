seat: 20
max_agents: 2
updated: 24-12-2026 15:49 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 949
role: review
branch: fix/fu-erase-own
run_file: docs/runs/phase7/fu-erase-own.md
wait_for: report: fu-erase-own fixes
done_when: review: fu-erase-own check
note: Your findings by the ways you found them, the whole database before and after once more, and what was written while an order was waited for. Then the words of the case and of the answer against what the database holds. A review one can build on.

lane: 982
role: review
branch: feat/vs-field-2
run_file: docs/runs/phase7/vs-field-2.md
wait_for: report: vs-field-2 last mends
done_when: review: vs-field-2 last look
note: N1, N2 and what else you listed as new, by the ways you found them, and nothing else; then it merges.

lane: 987
role: review
branch: feat/vs-sales
run_file: docs/runs/phase7/vs-sales.md
wait_for: none
done_when: review: vs-sales data verdict
note: The second look at sales, for the data alone, beside seat 1 which has the screens: who sees which order, price, total and credit figure, role by role and company by company, on Postgres; the Inventory Manager's views through the dispatcher's definers with no total anywhere, in an answer, a count, an export or a history; what the two migrations redefine against main's latest; and two people acting on one order or quote in the same moment. Findings ranked, under Review.
