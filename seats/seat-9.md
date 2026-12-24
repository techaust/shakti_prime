seat: 9
max_agents: 2
updated: 24-12-2026 15:38 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 989
role: fix
branch: fix/fu-read-then-done
run_file: docs/runs/phase7/fu-read-then-done.md
wait_for: none
done_when: report: fu-read-then-done helper mends
note: URGENT, first in line, by the agent of the 75 commands if one runs (it stops them and does this first): the review of the helper, taken whole. The lead's word stands at the end of the reports.

lane: 894
role: review
branch: feat/vs-stock
run_file: docs/runs/phase7/vs-stock.md
wait_for: report: vs-stock fixes
done_when: review: vs-stock check
note: A review that sets the measure: thank you. Opens when seat 10 has reported the fixes. The check of them by the ways you found them, picking first, and your scores again.

lane: 961
role: fix
branch: feat/vs-prices
run_file: docs/runs/phase7/vs-prices.md
wait_for: none
done_when: report: vs-prices last
note: After the helper, which six areas wait for. The check found it good; the last mends and the wiring of what a person read. The lead's word stands at the end of the reports.

lane: 976
role: build
branch: fix/fu-read-then-done
run_file: docs/runs/phase7/fu-read-then-done.md
wait_for: none
done_when: report: fu-read-then-done commands
note: Beside the prices' last mends. The helper is accepted; the command side of the high rows now, by area. The lead's word stands at the end of the report.
