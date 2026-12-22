seat: 5
max_agents: 2
updated: 22-12-2026 21:11 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 460
role: build
branch: fix/fu-test-suites
run_file: docs/runs/phase7/fu-test-suites.md
wait_for: none
done_when: report: fu-test-suites early check
note: Stop at the early check; the lead answers with a new lane.

lane: 474
role: build
branch: fix/fu-merge-guard
run_file: docs/runs/phase7/fu-merge-guard.md
wait_for: none
done_when: report: fu-merge-guard done
note: continue. The early check is accepted: the two records, the minute before the label and every doubt failing closed are right, and the approval stays a label. Go on to points 4 to 7. Add one more point, from your own last limit: the changed files, the scripts and every other fact the merge rule reads about a pull request come from the tested commit (a comparison by commit), never from the pull request's head at that moment, and a head that moved during the look is skipped; the merge itself stays bound to the tested commit. Test the two force pushes timed inside one look. Then the review lane follows, twice, since this is Tier A.
