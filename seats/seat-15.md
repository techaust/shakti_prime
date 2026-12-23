seat: 15
max_agents: 2
updated: 23-12-2026 14:05 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 641
role: fix
branch: fix/fu-inbox-knowledge
run_file: docs/runs/phase7/fu-inbox-knowledge.md
wait_for: none
done_when: report: fu-inbox-knowledge fixes
note: Every finding of your review, high and medium first, each with its test seen to fail; a low one that is more than a few lines is reported instead. The keys act on the card that has the focus, whatever the list does meanwhile.

lane: 679
role: prep
branch: fix/fu-imports-truth
run_file: docs/runs/phase7/fu-imports-truth.md
wait_for: none
done_when: report: fu-imports-truth pictures
note: This takes the place of lane 657: the lead has taken the papers slice in as well (pull request 463: sales assistants, sales, papers; your migration is 0429 now) and pushed; take the branch as it stands. What is left is one thing and it is waited for: imports-row-counts made again in the three projects, now that the journey goes to the page's top (part 2 whole, or the part uat.spec.ts stands in, on a fresh database), with no other picture changed. The unit tests you ran stand; CI runs the rest. A few lines of report, one push.
