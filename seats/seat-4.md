seat: 4
max_agents: 2
updated: 25-12-2026 11:12 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1175
role: build
branch: fix/fu-goods-parts
run_file: docs/runs/phase7/fu-goods-parts.md
wait_for: none
done_when: report: fu-goods-parts done
note: Lane B, the goods. The brief points to seat 15's plan; point 5 first, as a commit of its own.

lane: 1153
role: review
branch: fix/fu-told-whatsapp
run_file: docs/runs/phase7/fu-told-whatsapp.md
wait_for: report: fu-told-whatsapp fixes
done_when: review: fu-told-whatsapp check
note: The four ways of M1, M2, the notices once each, and your sixty lives again, compared first.
