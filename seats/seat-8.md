seat: 8
max_agents: 2
updated: 23-12-2026 20:33 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 729
role: prep
branch: fix/fu-visits-end
run_file: docs/runs/phase7/fu-visits-end.md
wait_for: report: fu-visits-end fixes
done_when: report: fu-visits-end prepped
note: After your prep of fu-stock-truth. main of the moment you start, renumber after its last migration, the two functions it redefines against main's latest text; integrate.sh in parts, then every journey, one project and part at a time, each on a fresh database, --update-snapshots=changed. Open every changed picture.
