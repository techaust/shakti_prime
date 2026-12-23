seat: 5
max_agents: 2
updated: 23-12-2026 09:55 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 577
role: prep
branch: fix/fu-files-guides
run_file: docs/runs/phase7/fu-files-guides.md
wait_for: none
done_when: report: fu-files-guides prepped
note: Three migrations here move after main's last one; the index files_original_key_idx and the edited definer are checked on a database made from empty. fu-field-jobs and fu-finance-speed are being prepared at the same time and also carry a migration: whichever merges second is renumbered again, so say in the report which numbers you took. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
