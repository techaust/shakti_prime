seat: 1
max_agents: 2
updated: 23-12-2026 12:43 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 651
role: prep
branch: fix/fu-sales-truth
run_file: docs/runs/phase7/fu-sales-truth.md
wait_for: none
done_when: report: fu-sales-truth on the queue
note: Short. Very good prep. The lead has taken the queue in (origin/fix/fu-sales-assistants, which holds origin/fix/fu-ci-journeys, pull request 454) and joined two clashes by hand: lead-board-screen.tsx (CardMenu keeps the late menu and your cardActions(lead, can)) and list-dialogs.tsx (istToday from screens/ist). Check both by reading, look for any other new static import of audit.ts or of a deferred menu, and prove the tree: typecheck, web and domain unit tests, lint of apps/web/src, build, js-budget (limits are lower there; none is raised), the journeys leads, quotes, orders, duplicates, customers, messages, catalogue in desktop light. Mend what fails. A few lines of report, one push.

lane: 655
role: fix
branch: fix/fu-group-writes
run_file: docs/runs/phase7/fu-group-writes.md
wait_for: none
done_when: report: fu-group-writes fixes
note: Two reviews: seat 8's in the Review section, seat 3's on review/fu-group-writes-2: copy it in word for word. Every finding of both, high and medium first, each with its test seen to fail; the list takes in trigger functions and the keys' own actions, or says by a test why one is left out. fix/fu-test-suites merges first: take it in and remove the closedBy lines, if it is prepared by then. fu-teams stands on this branch: keep the names it uses.

lane: 656
role: prep
branch: fix/fu-group-writes
run_file: docs/runs/phase7/fu-group-writes.md
wait_for: report: fu-group-writes fixes
done_when: report: fu-group-writes prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
