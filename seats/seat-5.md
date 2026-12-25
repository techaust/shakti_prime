seat: 5
max_agents: 2
updated: 25-12-2026 09:55 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1141
role: build
branch: fix/fu-commas
run_file: docs/runs/phase7/fu-commas.md
wait_for: none
done_when: report: fu-commas done
note: Small and exact: the run file is the brief. The table of every number first.

lane: 1135
role: review
branch: fix/fu-chat-readers
run_file: docs/runs/phase7/fu-chat-readers.md
wait_for: report: fu-chat-readers done
done_when: review: fu-chat-readers, the matrix and the cost
note: Tier A, one of two: every role and company, two companies with two roles, changed roles, every agent, both pools, no context; every read of the early check's table before and after; the plans at 50,000 customers and 500,000 messages.

lane: 1160
role: review
branch: fix/fu-files-certain
run_file: docs/runs/phase7/fu-files-certain.md
wait_for: report: fu-files-certain done
done_when: review: fu-files-certain, moments and data
note: Tier A, the second of two; seat 1 has the other. Yours: every place a process may die, its table held against the code and tried on the real workers with a store that refuses, hangs or answers late; two at once in both orders; the round of files with no row (that it can never delete a file some record names, at 200,000 rows, after a restore, and under a legal hold); the locks on files beside an import of thousands; the plans. Every finding with the smallest fix.

lane: 1163
role: build
branch: fix/fu-seller-sees
run_file: docs/runs/phase7/fu-seller-sees.md
wait_for: none
done_when: report: fu-seller-sees done
note: After lane 1141 or beside it, two agents at most. The table first ('report: fu-seller-sees early check'), then go on without waiting; the rights and reads before the page.
