seat: 9
max_agents: 2
updated: 23-12-2026 06:37 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 529
role: review
branch: review/fu-field-jobs-2
run_file: docs/runs/phase7/fu-field-jobs.md
wait_for: none
done_when: review: fu-field-jobs-2 done
note: Check the fixes of your own findings on this review branch: run each reproduction again, then try to break the fix, the photo kept at the shutter first. Verdict: ready to merge or not.

lane: 533
role: build
branch: fix/fu-imports-truth
run_file: docs/runs/phase7/fu-imports-truth.md
wait_for: none
done_when: report: fu-imports-truth done
note: continue. The early check is accepted, its assumptions too. The rule that every ready row is added, or none, stays. Go on to point 3's sentences and the form's warning, then points 1, 4, 5 and 6 with their journeys.
