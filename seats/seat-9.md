seat: 9
max_agents: 2
updated: 23-12-2026 23:32 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 776
role: build
branch: feat/vs-prices
run_file: docs/runs/phase7/vs-prices.md
wait_for: none
done_when: report: vs-prices early check
note: After the fixes of fu-told-before (766). The sales area's reads are approved; the lead's answers stand at the end of vs-sales' run file. Now prices and items, its second part: the early check only, its reads and commands with their tests by role and company and their plans at volume; no screen. Take in feat/vs-sales and origin/main (#474 is on it). The Inventory Manager loses the price list with fix/fu-orders-without-prices, on the merge line: every new read here refuses them. Every mark is answered by visual-borders.md section 2, the rows sales (on main). Number after 0460.

lane: 811
role: review
branch: fix/fu-stock-lists
run_file: docs/runs/phase7/fu-stock-lists.md
wait_for: none
done_when: review: fu-stock-lists done
note: One review, but with the care of an A at its two functions, since they are the stock ledger's: app.stock_move() differs from main's in its ids alone (locks, their order, refusals, costs, grants, the ids it gives back in the order asked), also with two moves at once; app.line_availability() at every stage of an order, a kit, a part sent, a return, a cancelled dispatch, with every figure that leans on 'held' (backorders, reservations, reports, the assistants' facts). Then the checklist whole, in the browser as the counter, the Inventory Manager and Accounts.
