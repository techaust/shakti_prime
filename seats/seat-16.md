seat: 16
max_agents: 2
updated: 24-12-2026 06:03 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 854
role: fix
branch: fix/fu-team-day
run_file: docs/runs/phase7/fu-team-day.md
wait_for: none
done_when: report: fu-team-day fixes
note: Seat 20's review stands in the run file, nothing in it above low: 1, lock the table before the copy; 2, one word why somebody without a target stands there; 3, the sentence in the help. And the three pictures home-team-changed with e2e:snap in the Linux image on a fresh database, each opened, which your lane 841 asked for and did not deliver.

lane: 869
role: build
branch: fix/fu-lead-asker
run_file: docs/runs/phase7/fu-lead-asker.md
wait_for: none
done_when: report: fu-lead-asker early check
note: Briefed and confirmed: a lead names the person who asked. Take in origin/fix/fu-erase-own (its fixes come from seat 8 meanwhile: take its pushes in) and origin/fix/fu-stock-lists (the line with the teams); number migrations after the erasure's. The early check as the brief has it, then stop.
