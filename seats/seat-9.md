seat: 9
max_agents: 2
updated: 23-12-2026 06:49 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 533
role: build
branch: fix/fu-imports-truth
run_file: docs/runs/phase7/fu-imports-truth.md
wait_for: none
done_when: report: fu-imports-truth done
note: continue. The early check is accepted, its assumptions too. The rule that every ready row is added, or none, stays. Go on to point 3's sentences and the form's warning, then points 1, 4, 5 and 6 with their journeys.

lane: 552
role: fix
branch: fix/fu-field-jobs
run_file: docs/runs/phase7/fu-field-jobs.md
wait_for: none
done_when: report: fu-field-jobs last point
note: One point: N1 of your own second check on review/fu-field-jobs-2 (copy that check into the Review section first): a number box that holds what is no number is kept as typed when the app is opened again. With its test, and the field app's suites run. The prep follows once SR1 has merged; do not take main in.
