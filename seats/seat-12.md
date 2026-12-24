seat: 12
max_agents: 2
updated: 24-12-2026 12:02 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 912
role: build
branch: feat/vs-kit-rows
run_file: docs/runs/phase7/vs-kit-rows.md
wait_for: none
done_when: report: vs-kit-rows done
note: The settings of the work are built with great care, thank you. Your list of what the kit lacks, with those of nine other areas, is this slice: mended once for all. Short, and before the areas merge, so begin at once.

lane: 945
role: review
branch: feat/vs-settings
run_file: docs/runs/phase7/vs-settings.md
wait_for: report: vs-settings fixes
done_when: review: vs-settings check
note: Your findings by the ways you found them, H1 through the engine on the day itself, then what the fixes brought with them, and your scores. An excellent review.
