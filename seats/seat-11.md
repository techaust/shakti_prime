seat: 11
max_agents: 2
updated: 24-12-2026 18:53 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 995
role: review
branch: fix/fu-lead-asker
run_file: docs/runs/phase7/fu-lead-asker.md
wait_for: report: fu-lead-asker fixes
done_when: review: fu-lead-asker data check
note: Your findings by the ways you found them, the two bodies against the erasure's latest text, and what the fixes brought.

lane: 1023
role: review
branch: feat/vs-shell-panels
run_file: docs/runs/phase7/vs-shell-panels.md
wait_for: report: vs-shell-panels fixes
done_when: review: vs-shell-panels data check
note: Your own findings of the first look, by the ways you found them, and the weight before and after.

lane: 1031
role: build
branch: fix/fu-as-read-b
run_file: docs/runs/phase7/fu-read-then-done.md
wait_for: none
done_when: report: fu-as-read-b done
note: Start now: the second half of the commands that must do what the person read, and nothing else. Section 3 of the run file has every row with its smallest mend, AGENTS §5 the recipe. Visits first, then the others in the lead's order; read the area's own branch before each row, since some are mended there.

lane: 1040
role: fix
branch: feat/vs-leads
run_file: docs/runs/phase7/vs-leads.md
wait_for: none
done_when: report: vs-leads ready
note: Start now: your slice may merge. N1 and N2 of the check, then main taken in and everything made ready for the pull request, as the lead's word at the end of the run file says.
