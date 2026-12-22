seat: 3
max_agents: 2
updated: 22-12-2026 22:12 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 500
role: review
branch: fix/fu-finance-speed
run_file: docs/runs/phase7/fu-finance-speed.md
wait_for: none
done_when: review: fu-finance-speed done
note: Tier A, the first of two independent reviews (seat 17 makes the other on a branch of its own; do not read it). Your part is the view app.finance_readable_orders, which runs with its owner's rights: it is the whole check for four tables. Hold it to app.order_finance_readable() as main has it, line by line and by data: every role, company, team and actor of the fixture, a person in two companies, a lead moved to another team or company, an order with neither a lead nor a dealer, a customer shared by two companies (ADR 0008), an archived or replaced record, no context, an empty list of companies. Can a caller learn anything through it beyond the ids it may read (a leaky function in a condition, an error, a count, a plan)? Does any other view, definer or grant reach it? Does pg_dump's or app_backup's reading matter? The lead accepts that the planner chooses between a set and a key.
