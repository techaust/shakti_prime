seat: 6
max_agents: 2
updated: 22-12-2026 21:16 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 439
role: review
branch: review/sr1-sessions-lockout-2
run_file: docs/runs/phase7/sr1-sessions-lockout.md
wait_for: none
done_when: review: sr1-sessions-lockout done
note: Tier A, the second of two independent reviews, on a review branch cut from feat/sr1-sessions-lockout (seat 1 makes the other on the slice's own branch; do not read it). Review the whole diff against main, with most of your time on the phone and the routes: the refresh answers second_factor_due only to the phone's own live token and changes nothing; the new route goes through Better Auth's lock and one-use rule, and the website session it opens inside is always deleted, on every failure path too; the two AsyncLocalStorage markers cannot be reached from a public request; the 120-second retry window on the new route; races between two refreshes and a code; no token, code or hash in a log or an audit row; the field app's code screen hides the app beneath it, keeps unsent work and locks as the app does; every JSON route answers 415 and every caller still works. Run mobile-auth, phase4-sweep and the field app's tests on your slot.

lane: 486
role: build
branch: fix/fu-ci-journeys
run_file: docs/runs/phase7/fu-ci-journeys.md
wait_for: none
done_when: report: fu-ci-journeys done
note: continue. The early check is accepted; the four pinned actions were checked against GitHub. Go on to points 5 to 7 on a fresh database. Then one more point, 8, because about 22 slices merge one after another and each waits 22 to 26 minutes for the journeys and the security suite: split both in CI so that each part takes about half, with every test still run once in every pull request. (a) The journeys: two parts per project by whole spec files, each part with its own database, seed and sign-in, balanced by the measured time of each file; a test in ci-journeys.test.ts proves that the parts together are every spec, none twice. A picture that depended on a file of the other part is a fault of the journey: make it hold only its own rows, never remake it to fit. (b) The security suite: its db, domain and web parts as jobs of their own, with a last job that keeps the exact name Security suite (real Postgres), since the ruleset asks for that name: it runs always and passes only when every part succeeded, so a part that is skipped, cancelled or failed fails it. No more than 20 jobs at once is GitHub's limit for this account: count them and say the number for one pull request. The merge workflow reads the whole run's result, so a part that fails still stops the merge; prove it from automerge.yml's own lines. If (a) needs more than six journeys mended, build (b) alone and report the list. Tier B, but it changes how the checks run: two reviews follow.
