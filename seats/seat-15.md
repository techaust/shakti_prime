seat: 15
max_agents: 2
updated: 24-12-2026 23:51 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1007
role: build
branch: fix/fu-files-certain
run_file: docs/runs/phase7/fu-files-certain.md
wait_for: none
done_when: report: fu-files-certain done
note: Start now. A paper stored without its row is found by no erasure and no sweep, and it names a customer. Tests first, with two real runs beside each other.

lane: 1042
role: review
branch: fix/fu-field-server
run_file: docs/runs/phase7/fu-field-server.md
wait_for: report: fu-field-server ready
done_when: review: fu-field-server check
note: M1 to M4 by the ways you found them, on the real push and pull.
