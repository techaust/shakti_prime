seat: 20
max_agents: 2
updated: 23-12-2026 08:17 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 582
role: review
branch: fix/fu-imports-truth
run_file: docs/runs/phase7/fu-imports-truth.md
wait_for: none
done_when: review: fu-imports-truth done
note: Tier B, one review. An import that counts wrongly or suggests the wrong vendor is the harm: run a real file of each kind, twice, with an undo between; two vendors of one name; a person who may import and reads no vendor; a file of 50,000 rows. Judge the builder's three points for the lead with your advice.
