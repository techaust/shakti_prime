seat: 17
max_agents: 2
updated: 22-12-2026 22:12 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 472
role: build
branch: fix/fu-papers
run_file: docs/runs/phase7/fu-papers.md
wait_for: none
done_when: report: fu-papers early check
note: Stop at the early check; the lead answers with a new lane. The audits are on the docs/audit-* branches, read with git show as the brief says; do not merge them.

lane: 501
role: review
branch: review/fu-finance-speed-2
run_file: docs/runs/phase7/fu-finance-speed.md
wait_for: none
done_when: review: fu-finance-speed done
note: Tier A, the second of two independent reviews, on a review branch (seat 3 makes the other; do not read it). Your part is everything but the view's own conditions: the four policies against main's latest text; ageing.ts as one statement and job-costs.ts's anti-join giving the same rows and totals as before, on data with reversals, cancelled orders, empty companies and a month's edge; the two incentive functions against main's latest with one line added; the lock test really overlapping, and no new wait that could hold up a payment entered by a person during the close; the figures of finance.md run again on your slot.
