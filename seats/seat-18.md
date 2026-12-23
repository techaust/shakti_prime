seat: 18
max_agents: 2
updated: 23-12-2026 06:47 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 539
role: build
branch: feat/vs-kit
run_file: docs/runs/phase7/vs-kit.md
wait_for: none
done_when: report: vs-kit early check
note: The first slice of the visual build, and the one all others wait for: it comes before any other lane of yours. Stop at the early check.
