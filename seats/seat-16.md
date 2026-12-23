seat: 16
max_agents: 2
updated: 23-12-2026 15:06 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 691
role: build
branch: fix/fu-customers-across
run_file: docs/runs/phase7/fu-customers-across.md
wait_for: none
done_when: report: fu-customers-across early check
note: Tier A. What it needs is on main (fu-sales-truth) or in its last preparation: start from origin/fix/fu-money-confirm (the line: main, imports, messaging, leave, money) with origin/fix/fu-shell-search and origin/fix/fu-scope-null taken in, each by a merge commit; take each in again when it reports, and main once it holds them. fu-scope-null's reviews add two things for you: the sentence a team lead reads when refused (customer_held_by_colleague tells them to ask their team lead), and its answer on question 1 (a merge runs narrowed to the pair's company). To the early check: the reads of section 1 and the writes of section 3 below the screens, with their tests by role and company, then stop.
