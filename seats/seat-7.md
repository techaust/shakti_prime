seat: 7
max_agents: 2
updated: 25-12-2026 16:04 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1197
role: review
branch: fix/fu-lead-asker
run_file: docs/runs/phase7/fu-lead-asker.md
wait_for: none
done_when: review: fu-lead-asker data mends
note: Moved from seat 11, which stands still. R1 to R4 are described in the check of lane 995 with the way each was found. Your R1 to R4 by the ways you found them, and the new tests with the mends taken out; the copies read after every kind of answer to 'Who asked?'. Only that.

lane: 1211
role: review
branch: fix/fu-stop-kept
run_file: docs/runs/phase7/fu-stop-kept.md
wait_for: report: fu-stop-kept done
done_when: review: fu-stop-kept done
note: You named what it needs: hold it against your list and against the erasure you built.
