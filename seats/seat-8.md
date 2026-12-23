seat: 8
max_agents: 2
updated: 23-12-2026 06:37 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 525
role: review
branch: fix/fu-sales-truth
run_file: docs/runs/phase7/fu-sales-truth.md
wait_for: none
done_when: review: fu-sales-truth done
note: Tier B, one review. Your time on who sees which rows: leads, quotes and orders read once per company, for every role, a team in one company and not the other, paging and sorting across companies with equal keys; the credit hold and its button; the dispatch's reasons with no amount for those who may not see one; the merge question's counts.

lane: 532
role: build
branch: fix/fu-stock-truth
run_file: docs/runs/phase7/fu-stock-truth.md
wait_for: none
done_when: report: fu-stock-truth done
note: continue. The early check is accepted, its assumptions too. Go on to points 4 to 10 and the journeys. The untrue comment in dispatch-gates.tsx is yours to correct once you have taken nothing else of that file.
