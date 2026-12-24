seat: 14
max_agents: 2
updated: 24-12-2026 17:08 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 909
role: review
branch: feat/vs-customers
run_file: docs/runs/phase7/vs-customers.md
wait_for: report: vs-customers done
done_when: review: vs-customers done
note: Beside the frame's panels, opens when Customers is reported done. As a caller who looks a customer up with the phone at the ear, a Store Manager, a Team Lead, Accounts, of one company and two: a customer of two companies, two customers with one name, one merged, one erased, one who asked not to be called; who sees a number, a chat, a price, a colleague's customer, in every answer. Then screen by screen beside the approved drawing and the 10/10 checklist, computer, 400 and 320 px, light and dark, twice the text, by keyboard, with no signal, with your own scores.

lane: 929
role: fix
branch: feat/vs-settings-work
run_file: docs/runs/phase7/vs-settings-work.md
wait_for: none
done_when: report: vs-settings-work fixes
note: Beside the frame's panels. Its builder mends the shared parts now, so this round is yours: the report and the review whole, then finding 1 first.

lane: 1006
role: review
branch: feat/vs-projects
run_file: docs/runs/phase7/vs-projects.md
wait_for: none
done_when: review: vs-projects check
note: Moved here from seat 2: start now, the review it follows stands in the run file. S1 to S17 by the ways you found them, D1 to D6 of seat 7 with two people at once, then what the fixes brought with them, and your scores. An excellent review.

lane: 1012
role: review
branch: fix/fu-two-tabs
run_file: docs/runs/phase7/fu-two-tabs.md
wait_for: report: fu-two-tabs done
done_when: review: fu-two-tabs done
note: One person, two tabs, two companies: is anything ever saved, sent or shown for the company of the other tab; a form half filled as the other tab changes company; Back, a reload, a link opened in a new tab, signing out in one; and the weight every page now carries.

lane: 1020
role: review
branch: feat/vs-sales
run_file: docs/runs/phase7/vs-sales.md
wait_for: report: vs-sales fixes
done_when: review: vs-sales data check
note: Findings 2 to 7 of seat 20's look at the data, by the ways it found them, on Postgres; then what the fixes brought to the two definers and the credit figures.
