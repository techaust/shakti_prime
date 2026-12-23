seat: 1
max_agents: 2
updated: 23-12-2026 12:18 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 651
role: prep
branch: fix/fu-sales-truth
run_file: docs/runs/phase7/fu-sales-truth.md
wait_for: none
done_when: report: fu-sales-truth on the queue
note: Short. Very good prep. The lead has taken the queue in (origin/fix/fu-sales-assistants, which holds origin/fix/fu-ci-journeys, pull request 454) and joined two clashes by hand: lead-board-screen.tsx (CardMenu keeps the late menu and your cardActions(lead, can)) and list-dialogs.tsx (istToday from screens/ist). Check both by reading, look for any other new static import of audit.ts or of a deferred menu, and prove the tree: typecheck, web and domain unit tests, lint of apps/web/src, build, js-budget (limits are lower there; none is raised), the journeys leads, quotes, orders, duplicates, customers, messages, catalogue in desktop light. Mend what fails. A few lines of report, one push.
