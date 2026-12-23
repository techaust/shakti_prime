seat: 9
max_agents: 2
updated: 23-12-2026 16:48 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 682
role: build
branch: fix/fu-told-before
run_file: docs/runs/phase7/fu-told-before.md
wait_for: none
done_when: report: fu-told-before early check
note: Tier B. You found these. What it waits for is in the queue or its last preparation: start from origin/fix/fu-money-confirm (the whole queue), with origin/fix/fu-inbox-knowledge and origin/fix/fu-visits-end taken in when each reports; leave point 5's sentences of a branch that is not there for last. To the early check: points 1 and 3 below the screens, with their tests, then stop.

lane: 717
role: review
branch: fix/fu-label-files
run_file: docs/runs/phase7/fu-label-files.md
wait_for: report: fu-label-files done
done_when: review: fu-label-files done
note: By data and in the browser: a printed sheet's file is really gone from the store 30 days after the print, for all three kinds of label, printed again meanwhile, twice at once, by two people, with the store failing half way, the row saying what happened; nothing else in the store is ever deleted by it; a sheet opened from an old link says in a plain sentence that it can be printed again; who may print again; the job's own rights and what it reads; the first run on a store with thousands of old sheets.
