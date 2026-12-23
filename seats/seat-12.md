seat: 12
max_agents: 2
updated: 23-12-2026 07:46 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 534
role: build
branch: fix/fu-money-confirm
run_file: docs/runs/phase7/fu-money-confirm.md
wait_for: none
done_when: report: fu-money-confirm done
note: continue. The early check is accepted, its assumptions too. Go on to points 2, 3, 5, 7 and 8 and the rest of 6 and 9, with their journeys.

lane: 576
role: review
branch: review/fu-merge-guard-4
run_file: docs/runs/phase7/fu-merge-guard.md
wait_for: none
done_when: review: fu-merge-guard-4 done
note: Short: check the fixes of your own findings 1 to 10 on the definitions as they now stand: an ordinary day of merges, a red run, a failed read, a Dependabot pull request, and what the summary and the documents promise. Verdict: may the owner's label be asked for, or not. The owner waits on this one: put it before your build.
