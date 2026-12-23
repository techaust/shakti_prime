seat: 8
max_agents: 2
updated: 23-12-2026 12:06 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 650
role: build
branch: fix/fu-calling-lead
run_file: docs/runs/phase7/fu-calling-lead.md
wait_for: none
done_when: report: fu-calling-lead done
note: Tier B, small: go to done. What it waits for is reviewed, corrected and in its last preparation: start from origin/fix/fu-sales-assistants with origin/fix/fu-messaging-controls taken in, each by a merge commit, and the queue (origin/fix/fu-ci-journeys); main once they are there. Points 1 and 2 alone, each journey seen to fail on the old screen.
