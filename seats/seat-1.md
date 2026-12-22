seat: 1
max_agents: 2
updated: 22-12-2026 20:25 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 438
role: review
branch: feat/sr1-sessions-lockout
run_file: docs/runs/phase7/sr1-sessions-lockout.md
wait_for: none
done_when: review: sr1-sessions-lockout done
note: Tier A, the first of two independent reviews (seat 6 makes the other on its own branch; do not read it). Review the whole diff against main, with most of your time on the website: no session lives past 12 hours by any path (auth routes, server actions, quiet reads, the sign-ins list, the administrators' list); the 50-an-hour cap counts from any address, refuses before any password check, tells nobody that an account exists, cannot be lifted by a success and is not a cheap way to lock a colleague out for longer than decided; the reused code is audited once and mailed only after an accepted first use. Run the touched web and domain suites on your slot's database, and prove each doubt with a test you describe in the finding.

lane: 458
role: build
branch: fix/fu-sales-assistants
run_file: docs/runs/phase7/fu-sales-assistants.md
wait_for: none
done_when: report: fu-sales-assistants early check
note: Stop at the early check; the lead answers with a new lane.
