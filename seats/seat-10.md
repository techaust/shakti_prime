seat: 10
max_agents: 2
updated: 22-12-2026 22:50 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 505
role: review
branch: fix/fu-merge-guard
run_file: docs/runs/phase7/fu-merge-guard.md
wait_for: none
done_when: review: fu-merge-guard done
note: Tier A, the first of two independent reviews (seat 12 makes the other on a branch of its own; do not read it). Your part: can a change to the checks reach main without the owner having read it? Attack it as somebody who can push to a branch and open a pull request, but cannot label: the order of pushes and the label to the second, two looks at once, a rename in and out of a checks path, a branch with a strange name, a commit with a chosen date, a base changed and changed back, a pull request of 300 files, a head that moves between any two calls, a merge commit that is not main's. Run the real definitions from the workflow file with a stand-in gh, as the tests do, and never start a workflow.

lane: 511
role: build
branch: fix/fu-visits-race
run_file: docs/runs/phase7/fu-visits-race.md
wait_for: none
done_when: report: fu-visits-race done
note: Small: one flaky test that four slices have now met. No early check.
