seat: 12
max_agents: 2
updated: 22-12-2026 22:35 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 468
role: build
branch: fix/fu-money-confirm
run_file: docs/runs/phase7/fu-money-confirm.md
wait_for: none
done_when: report: fu-money-confirm early check
note: Stop at the early check; the lead answers with a new lane. The audits are on the docs/audit-* branches, read with git show as the brief says; do not merge them.

lane: 506
role: review
branch: review/fu-merge-guard-2
run_file: docs/runs/phase7/fu-merge-guard.md
wait_for: none
done_when: review: fu-merge-guard done
note: Tier A, the second of two independent reviews, on a review branch (seat 10 makes the other; do not read it). Your part: does the workflow still do its daily work, and does it end? An ordinary pull request merging on green; main moved; a red run caused by main tried once and not for ever; a merge that answers with an error after it merged; the held run; a Dependabot bump; a pull request on an eval path; the live-evals start; GitHub's rate limits and a schedule every 30 minutes; the permissions, line by line against what each call needs; a failure in one pull request not stopping the look at the others; the documents saying what it does now. Run the real definitions with a stand-in gh, and never start a workflow.
