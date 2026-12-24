seat: 10
max_agents: 2
updated: 24-12-2026 08:08 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 893
role: fix
branch: feat/vs-stock
run_file: docs/runs/phase7/vs-stock.md
wait_for: none
done_when: report: vs-stock fixes
note: First in line. You know this area from the returns. Seat 9's review stands in the run file with the lead's answers after it: all of its findings. Seat 17 built it and is on the buying screens; ask nothing of it. Take in origin/feat/vs-shell and origin/main first.

lane: 872
role: review
branch: feat/vs-field-2
run_file: docs/runs/phase7/vs-field-2.md
wait_for: report: vs-field-2 fixes
done_when: review: vs-field-2 check
note: A first rate review: thank you. Opens when seat 13 has reported its fixes. The check of them, short, above all 1 to 7 by the ways you found them.

lane: 886
role: build
branch: feat/vs-returns
run_file: docs/runs/phase7/vs-returns.md
wait_for: none
done_when: report: vs-returns reads gone
note: A fine area, and thank you for the four finds. Short: the lead's answers stand at the end of the report (the reads with no screen go, the helpers shared). Then the check of the field app's second part when it opens.
