seat: 5
max_agents: 2
updated: 24-12-2026 12:02 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 914
role: fix
branch: fix/fu-chance-tests
run_file: docs/runs/phase7/fu-chance-tests.md
wait_for: none
done_when: report: fu-chance-tests done
note: The settings of people are built with a careful hand, thank you; their review opens. Now what costs the whole line most: tests that fail by chance. The review of the money area stays yours and opens when it is reported done.

lane: 927
role: review
branch: feat/vs-money
run_file: docs/runs/phase7/vs-money.md
wait_for: report: vs-money fixes
done_when: review: vs-money check
note: Your sixteen findings by the ways you found them, your 719 sums again, then every command of the area with something changed between the page and the press, the three searches by each role, and your scores. An outstanding review.

lane: 946
role: review
branch: fix/fu-visit-cancelled
run_file: docs/runs/phase7/fu-visit-cancelled.md
wait_for: none
done_when: review: fu-visit-cancelled check
note: Moved here from seat 11, short, it goes on the merge line. M1 to M4 and L1 to L4 by the ways the review found them: what the customer was really told, against what the message names, with messages waiting, refused, failed late, several visits, a move and a cancel close together, two people; and who in the office is told to call, once. The two migrations against main's latest bodies (#485 and #486 are in main now).
