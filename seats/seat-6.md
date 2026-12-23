seat: 6
max_agents: 2
updated: 23-12-2026 21:36 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 773
role: review
branch: fix/fu-orders-without-prices
run_file: docs/runs/phase7/fu-orders-without-prices.md
wait_for: none
done_when: review: fu-orders-without-prices check
note: Short, first in line: the check of the fixes of both reviews and of the price list's going. As the Inventory Manager: an amount in no chat (each template, the chat's search, the draft beside it), no loan's, no line's on a dispatch, no dealer's credit by any policy, no price list by any page, search, Ask or address, and everything they work with still opens; the delivery's total and the challan's values stay. Every other role reads exactly what it read. The branch holds main (#474) and the visits' end; its migrations are 0453 and 0454; GitHub runs the suites, so look and probe by data. Verdict: may it merge.

lane: 782
role: build
branch: fix/fu-error-words
run_file: docs/runs/phase7/fu-error-words.md
wait_for: none
done_when: report: fu-error-words done
note: Your own finding, and every area that comes needs it: after the check of orders without prices (773), which is short and first. Do not wait after the early check; go straight on to done. origin/main holds #474.
