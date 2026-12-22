seat: 6
max_agents: 2
updated: 22-12-2026 20:25 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 439
role: review
branch: review/sr1-sessions-lockout-2
run_file: docs/runs/phase7/sr1-sessions-lockout.md
wait_for: none
done_when: review: sr1-sessions-lockout done
note: Tier A, the second of two independent reviews, on a review branch cut from feat/sr1-sessions-lockout (seat 1 makes the other on the slice's own branch; do not read it). Review the whole diff against main, with most of your time on the phone and the routes: the refresh answers second_factor_due only to the phone's own live token and changes nothing; the new route goes through Better Auth's lock and one-use rule, and the website session it opens inside is always deleted, on every failure path too; the two AsyncLocalStorage markers cannot be reached from a public request; the 120-second retry window on the new route; races between two refreshes and a code; no token, code or hash in a log or an audit row; the field app's code screen hides the app beneath it, keeps unsent work and locks as the app does; every JSON route answers 415 and every caller still works. Run mobile-auth, phase4-sweep and the field app's tests on your slot.

lane: 459
role: build
branch: fix/fu-ci-journeys
run_file: docs/runs/phase7/fu-ci-journeys.md
wait_for: none
done_when: report: fu-ci-journeys early check
note: Stop at the early check; the lead answers with a new lane.
