seat: 18
max_agents: 2
updated: 23-12-2026 13:01 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 666
role: build
branch: feat/vs-shell
run_file: docs/runs/phase7/vs-shell.md
wait_for: none
done_when: report: vs-shell early check
note: The first slice of the visual build with screens, and you know the kit best. What it waits for is on its way in: begin on origin/fix/fu-shell-search as pushed, with origin/fix/fu-imports-truth (the queue, which holds pull request 454), origin/feat/vs-kit and origin/feat/vs-kit-looks taken in, each by a merge commit; take each in again when it reports, and main once it holds them. To the early check alone: what it lists, with its tests, no frame drawn yet. The five additions of the lead stand before it in the brief.
