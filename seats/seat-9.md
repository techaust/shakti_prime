seat: 9
max_agents: 2
updated: 25-12-2026 09:27 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1107
role: build
branch: fix/fu-seen-areas
run_file: docs/runs/phase7/fu-seen-areas.md
wait_for: none
done_when: report: fu-seen-areas done
note: Start now: you wrote parts one and two. The branch stands on feat/vs-areas; the run file is the list.

lane: 1155
role: review
branch: feat/vs-settings
run_file: docs/runs/phase7/vs-settings.md
wait_for: report: vs-settings joined
done_when: review: vs-settings join
note: The join alone (it stands on join/two too, at ab19e522b): every act of the old Team members on the new pages, by an Executive of one company and of all, and by HR; docs/runs/phase7/fu-person-leaves.md is the leaving side. Short: one table and the verdict.
