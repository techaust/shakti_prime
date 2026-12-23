seat: 7
max_agents: 2
updated: 23-12-2026 10:37 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 606
role: build
branch: fix/fu-orders-without-prices
run_file: docs/runs/phase7/fu-orders-without-prices.md
wait_for: none
done_when: report: fu-orders-without-prices done
note: continue. The lead read your early check: good, and inventory.dispatch.write is the right permission. Go on with point 3: the list, the page, the links from a dispatch, a hold and a stock card, the search, and the journeys. On your questions: 1, the owner was told on 23-12-2026 and the lead writes the decision's row: build it. 2, a dealer's own order opens as today until the owner answers: change nothing. 3, the delivery's value stays, since the e-way bill needs it. fu-sales-truth is corrected and about to be prepared: take origin/fix/fu-sales-truth in now, as your merge note says, since your screens stand on its. The whole security suite green on a fresh database that the seat session makes.

lane: 620
role: fix
branch: fix/fu-orders-without-prices
run_file: docs/runs/phase7/fu-orders-without-prices.md
wait_for: report: fu-orders-without-prices done
done_when: report: fu-orders-without-prices dealers
note: The owner has answered your question 2 on 23-12-2026: a dealer's own order opens for the Inventory Manager without prices too. So one form for every order they open: no read of a sales order, its lines, its payments, proformas or quote answers this role with a rate, an amount, a tax or a total, by the page, the list, the search, a direct select as app_user and app_reader, or an answer of an agent. Find by which policy and permission they read a dealer's order today, and narrow that for this role alone, by the permission and not by the role's name: say who else holds it, and show by data that no other role loses anything. A delivery's value stays, since the e-way bill needs it. With its migration, tests seen to fail first, and SECURITY's line.
