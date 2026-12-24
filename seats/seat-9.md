seat: 9
max_agents: 2
updated: 24-12-2026 10:42 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 878
role: fix
branch: feat/vs-prices
run_file: docs/runs/phase7/vs-prices.md
wait_for: none
done_when: report: vs-prices fixes
note: Beside the review of the stock area. Seat 1's review stands in the run file, 12 findings: a list typed down must never show as saved what the database does not hold. All of them, each with a test seen to fail. The lead's answers: 1 and 2, after a lost answer the row asks the database what stands there before it says anything, and one key goes with the last price sent. 3, what is being saved counts as unsaved everywhere. 4, a list that is no longer a draft stops being typed on, says who approved it and when, and a price on a list in use is changed by Set a price with its question alone. 6, every read of a price asks app.require_price_reader(). 7, a change names its version and the day it counts from; a draft's is no change yet. 8, a draft whose day has passed is left out and says so on its list. 5 and 9 to 12 as proposed. Then seat 1 checks.

lane: 894
role: review
branch: feat/vs-stock
run_file: docs/runs/phase7/vs-stock.md
wait_for: report: vs-stock fixes
done_when: review: vs-stock check
note: A review that sets the measure: thank you. Opens when seat 10 has reported the fixes. The check of them by the ways you found them, picking first, and your scores again.

lane: 928
role: build
branch: fix/fu-read-then-done
run_file: docs/runs/phase7/fu-read-then-done.md
wait_for: none
done_when: report: fu-read-then-done early check
note: Beside the price area's fixes: mostly reading, light on the machine. A list first and nothing built: what each command does when somebody changed something between the page and the press. Then the ten that weigh most, tried on two connections.
