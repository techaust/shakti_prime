seat: 7
max_agents: 2
updated: 23-12-2026 16:21 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 620
role: fix
branch: fix/fu-orders-without-prices
run_file: docs/runs/phase7/fu-orders-without-prices.md
wait_for: none
done_when: report: fu-orders-without-prices dealers
note: The owner has answered your question 2 on 23-12-2026: a dealer's own order opens for the Inventory Manager without prices too. So one form for every order they open: no read of a sales order, its lines, its payments, proformas or quote answers this role with a rate, an amount, a tax or a total, by the page, the list, the search, a direct select as app_user and app_reader, or an answer of an agent. Find by which policy and permission they read a dealer's order today, and narrow that for this role alone, by the permission and not by the role's name: say who else holds it, and show by data that no other role loses anything. A delivery's value stays, since the e-way bill needs it. With its migration, tests seen to fail first, and SECURITY's line.

lane: 707
role: review
branch: review/vs-shared-2
run_file: docs/runs/phase7/vs-shared.md
wait_for: none
done_when: review: vs-shared done
note: Tier A, the second of two; do not read the other's (seat 16, on feat/vs-shared). The code and what it opens: the content policy in a real browser with a made-up bucket, and with none set; can a page be made to fetch from elsewhere; the viewer's signed address in no log, history, storage or error report; an identity paper opened by the viewer always leaves its record; the ten-second hold when the page is left, the network goes, the clock is wrong, two tabs hold the same thing; the names and props the area slices will lean on, and whether each says what it does; what the readiness of 200 leads costs with 50,000 leads in the table, and the plan. Every sentence in en.json read as the staff would.
