seat: 5
max_agents: 2
updated: 23-12-2026 15:47 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 675
role: prep
branch: feat/vs-kit-more
run_file: docs/runs/phase7/vs-kit-more.md
wait_for: report: vs-kit-more fixes
done_when: report: vs-kit-more prepped
note: feat/vs-kit merges before it: take it in, or main once it is there. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
