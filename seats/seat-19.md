seat: 19
max_agents: 2
updated: 24-12-2026 00:43 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 823
role: build
branch: fix/fu-missing-papers
run_file: docs/runs/phase7/fu-missing-papers.md
wait_for: none
done_when: report: fu-missing-papers done
note: Continue: the lead's answers stand at the end of the report. After the fixes of labels and emails where both need the machine.

lane: 825
role: build
branch: feat/vs-settings
run_file: docs/runs/phase7/vs-settings.md
wait_for: none
done_when: report: vs-settings early check
note: The early check alone: the reads and commands with their tests by role and company and their plans at volume; no screen, those come after. Every mark is answered by visual-borders.md section 2 (on main): it holds where the brief says otherwise. Take in origin/main (#475); number a migration after its last.
