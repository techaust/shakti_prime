seat: 9
max_agents: 2
updated: 23-12-2026 21:27 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 766
role: fix
branch: fix/fu-told-before
run_file: docs/runs/phase7/fu-told-before.md
wait_for: none
done_when: report: fu-told-before fixes
note: First in line, before vs-sales, and small. Seat 3's review stands in the run file: all four findings, each with its test seen to fail. The lead's answers: 1, the draft names the newest message the assistant had read, and every later one of the customer marks it, whatever moment the draft was filed; no prompt changes. 2 as proposed, and look for the same live region that is not there before its words elsewhere in the app: name what you find. 3, a refusal always leaves an alert: when its spend is gone the sentence stands at the form. 4 as proposed. Then point 2 of the brief with fix/fu-visits-end as it stands (seat 16 finishes it), and main taken in (pull request 472, migrations to 0446).

lane: 776
role: build
branch: feat/vs-prices
run_file: docs/runs/phase7/vs-prices.md
wait_for: none
done_when: report: vs-prices early check
note: After the fixes of fu-told-before (766). The sales area's reads are approved; the lead's answers stand at the end of vs-sales' run file. Now prices and items, its second part: the early check only, its reads and commands with their tests by role and company and their plans at volume; no screen. Take in feat/vs-sales and origin/main (#474 is on it). The Inventory Manager loses the price list with fix/fu-orders-without-prices, on the merge line: every new read here refuses them. Every mark is answered by visual-borders.md section 2, the rows sales (on main). Number after 0460.
