seat: 15
max_agents: 2
updated: 23-12-2026 14:40 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 641
role: fix
branch: fix/fu-inbox-knowledge
run_file: docs/runs/phase7/fu-inbox-knowledge.md
wait_for: none
done_when: report: fu-inbox-knowledge fixes
note: Every finding of your review, high and medium first, each with its test seen to fail; a low one that is more than a few lines is reported instead. The keys act on the card that has the focus, whatever the list does meanwhile.
