seat: 9
max_agents: 2
updated: 23-12-2026 15:37 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 682
role: build
branch: fix/fu-told-before
run_file: docs/runs/phase7/fu-told-before.md
wait_for: none
done_when: report: fu-told-before early check
note: Tier B. You found these. What it waits for is in the queue or its last preparation: start from origin/fix/fu-money-confirm (the whole queue), with origin/fix/fu-inbox-knowledge and origin/fix/fu-visits-end taken in when each reports; leave point 5's sentences of a branch that is not there for last. To the early check: points 1 and 3 below the screens, with their tests, then stop.

lane: 697
role: review
branch: review/fu-teams-2
run_file: docs/runs/phase7/fu-teams.md
wait_for: none
done_when: review: fu-teams done
note: Tier A, the second of two; do not read the other's. What people do with it, in the browser on a fresh database, light, dark and phone, by keyboard: an Executive on the first day of production with four companies, no team and thirty people makes every team from the Teams page and Team members; is each sentence true and is anybody left out who needs one? Half-done forms, no signal, a double press, two tabs, a refusal in every dialog; the empty screens of Calling, Converting, Targets and Home for a person without a team; the sizing nobody can review; the cutover's rows, DEPLOY and the acceptance tests followed word by word. Then the code: reads that grow with the company, the weight of the leads page, words not in the catalogue, the new line in js-budget.json and playwright.config.ts (does either weaken a check?).
