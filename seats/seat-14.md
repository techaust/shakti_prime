seat: 14
max_agents: 2
updated: 25-12-2026 04:45 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1110
role: review
branch: feat/vs-customers
run_file: docs/runs/phase7/vs-customers.md
wait_for: none
done_when: review: vs-customers done
note: First in line once a place is free. Beside the frame's panels, opens when Customers is reported done. As a caller who looks a customer up with the phone at the ear, a Store Manager, a Team Lead, Accounts, of one company and two: a customer of two companies, two customers with one name, one merged, one erased, one who asked not to be called; who sees a number, a chat, a price, a colleague's customer, in every answer. Then screen by screen beside the approved drawing and the 10/10 checklist, computer, 400 and 320 px, light and dark, twice the text, by keyboard, with no signal, with your own scores.

lane: 1098
role: build
branch: fix/fu-phone-keeps
run_file: docs/runs/phase7/fu-phone-keeps.md
wait_for: none
done_when: report: fu-phone-keeps done
note: Start now. Moved here from seat 13, whose account waits for its limit; go on from what is pushed (871c95ed0). Go on: the early check is answered. Point 7 goes out (seat 15 has one round for every file), the rest stays; main in, the refused claim, then done.

lane: 1095
role: build
branch: fix/fu-phone-empty
run_file: docs/runs/phase7/fu-phone-empty.md
wait_for: none
done_when: report: fu-phone-empty done
note: Start now. Moved here from seat 2, whose account waits for its limit; go on from what is pushed (cf23efa28). The app's part, now: fix/fu-phone-keeps is written and pushed, no need to wait for its report. The lead's word stands at the end of the report.

lane: 1020
role: review
branch: feat/vs-sales
run_file: docs/runs/phase7/vs-sales.md
wait_for: report: vs-sales fixes
done_when: review: vs-sales data check
note: Findings 2 to 7 of seat 20's look at the data, by the ways it found them, on Postgres; then what the fixes brought to the two definers and the credit figures.

lane: 1059
role: review
branch: feat/production-only
run_file: docs/runs/phase7/production-only.md
wait_for: report: production-only part one
done_when: review: production-only part one
note: Moved here from seat 18. The findings you follow stand in the run file with their ways. Your findings by the ways you found them, then the part that empties, on local databases only: cut the connection at every statement, two people, a colleague at work, a wrong copy, a wrong commit; and the way back from its first line to its last.

lane: 1093
role: review
branch: fix/fu-two-tabs
run_file: docs/runs/phase7/fu-two-tabs.md
wait_for: report: fu-two-tabs fixes
done_when: review: fu-two-tabs check
note: Your findings by the ways you found them, and the four mends no test noticed.

lane: 1104
role: review
branch: feat/vs-settings
run_file: docs/runs/phase7/vs-settings.md
wait_for: report: vs-settings joined
done_when: review: vs-settings join
note: The join alone, against the lead's list: you know the leaving side. Every act of the old Team members on the new pages, by an Executive of one company and of all, and by HR.
