seat: 8
max_agents: 2
updated: 22-12-2026 22:51 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 465
role: build
branch: fix/fu-stock-truth
run_file: docs/runs/phase7/fu-stock-truth.md
wait_for: none
done_when: report: fu-stock-truth early check
note: Stop at the early check; the lead answers with a new lane. The audits are on the docs/audit-* branches, read with git show as the brief says; do not merge them.

lane: 512
role: review
branch: fix/fu-files-guides
run_file: docs/runs/phase7/fu-files-guides.md
wait_for: none
done_when: review: fu-files-guides done
note: Tier B, one review. Most of your time on what could delete or keep a file wrongly: app.retired_files_due() and _gone(), a key two files share, a file retired and made again under the same key, the guide's retirement, a store that fails half-way, and the sweep's budget with other work before it. Then the guide's edition: two people asking at once, a changed word, template, style or font, an old guide still opening; and the packed OCR files proved from a real build's trace, with nothing secret or huge packed along.
