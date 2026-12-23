seat: 10
max_agents: 2
updated: 23-12-2026 07:46 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 570
role: build
branch: fix/fu-joined-customers
run_file: docs/runs/phase7/fu-joined-customers.md
wait_for: none
done_when: report: fu-joined-customers early check
note: Tier A. Stop at the early check.

lane: 575
role: review
branch: review/fu-merge-guard-3
run_file: docs/runs/phase7/fu-merge-guard.md
wait_for: none
done_when: review: fu-merge-guard-3 done
note: Short: check the fixes of your own findings 1 to 9 on the definitions as they now stand, with your attacks and your random search, and look for a new way the fixes opened. Verdict: may the owner's label be asked for, or not. The owner waits on this one: put it before your build.
