seat: 1
max_agents: 2
updated: 23-12-2026 16:34 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 712
role: prep
branch: fix/fu-joined-customers
run_file: docs/runs/phase7/fu-joined-customers.md
wait_for: review: fu-joined-customers check
done_when: report: fu-joined-customers prepped
note: 22:10: fu-group-writes' prep has gone to seat 10, so stop it if you are at it, and push what you have. Tier A. After your prep of fu-group-writes, and only once seat 19's check says it may be prepared; when the check left a finding of medium or worse, stop and report it. The line of the queue is origin/fix/fu-scope-null (pull request 466: main with imports, messaging, leave, money, the stock review and the team lead's guard; migrations to 0438); take main once it holds it, and fix/fu-group-writes too, since both change customers of several companies. Compare each function you redefine with the line's latest text, merges and erasure first. Then the whole integrate.sh and every journey, one project and part at a time, each on a fresh database. main holds the line now (migrations to 0440).
