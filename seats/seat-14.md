seat: 14
max_agents: 2
updated: 24-12-2026 20:20 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 909
role: review
branch: feat/vs-customers
run_file: docs/runs/phase7/vs-customers.md
wait_for: report: vs-customers done
done_when: review: vs-customers done
note: Beside the frame's panels, opens when Customers is reported done. As a caller who looks a customer up with the phone at the ear, a Store Manager, a Team Lead, Accounts, of one company and two: a customer of two companies, two customers with one name, one merged, one erased, one who asked not to be called; who sees a number, a chat, a price, a colleague's customer, in every answer. Then screen by screen beside the approved drawing and the 10/10 checklist, computer, 400 and 320 px, light and dark, twice the text, by keyboard, with no signal, with your own scores.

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

lane: 1049
role: fix
branch: feat/vs-settings-work
run_file: docs/runs/phase7/vs-settings-work.md
wait_for: none
done_when: report: vs-settings-work ready
note: Start now: make your slice ready for main while seat 3 checks its fixes; the check's points come on top. The lead's word at the end of the run file says how.

lane: 1059
role: review
branch: feat/production-only
run_file: docs/runs/phase7/production-only.md
wait_for: report: production-only part one
done_when: review: production-only part one
note: Moved here from seat 18. The findings you follow stand in the run file with their ways. Your findings by the ways you found them, then the part that empties, on local databases only: cut the connection at every statement, two people, a colleague at work, a wrong copy, a wrong commit; and the way back from its first line to its last.
