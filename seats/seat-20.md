seat: 20
max_agents: 2
updated: 23-12-2026 09:30 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 599
role: fix
branch: fix/fu-test-suites
run_file: docs/runs/phase7/fu-test-suites.md
wait_for: none
done_when: report: fu-test-suites fixes
note: Two reviews: seat 1's in the Review section, seat 17's on review/fu-test-suites-2: copy it in word for word first. Both name the same high one: createHub inside run() of inventory.test.ts breaks refusal-coverage.test.ts; mend the test, not the reviewed list. Then seat 17's 2 and 3: in both sweeps a definer that answers nothing where its control answers nothing proves nothing, so give each such definer a control that answers a row, or a reviewed reason in a list the test holds, and show with app.has_perm() always true that every one of them then fails; its 4 (the workers in company 2) and 5 (10 seconds in the connector's file, or a reading of why not). Seat 1's 4 and 5: ADR 0016 names hubs, bins and the other records of the whole group as fu-group-writes has them, and the runbooks and the connector's README say that All companies must be chosen first. Seat 1's 2 and 3 are fu-group-writes': leave them.

lane: 600
role: prep
branch: fix/fu-test-suites
run_file: docs/runs/phase7/fu-test-suites.md
wait_for: report: fu-test-suites fixes
done_when: report: fu-test-suites prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
