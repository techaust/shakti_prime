seat: 4
max_agents: 2
updated: 23-12-2026 07:07 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 530
role: prep
branch: fix/fu-page-weight
run_file: docs/runs/phase7/fu-page-weight.md
wait_for: none
done_when: report: fu-page-weight prepped
note: The slice is built and held only for a fresh database, which a prep lane may make. Do the prep whole, with the security suite and every journey; say of the three red journeys whether they are green on a fresh database. If one is not, stop with its cause.
