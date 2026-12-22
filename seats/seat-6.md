seat: 6
max_agents: 2
updated: 22-12-2026 22:49 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 486
role: build
branch: fix/fu-ci-journeys
run_file: docs/runs/phase7/fu-ci-journeys.md
wait_for: none
done_when: report: fu-ci-journeys done
note: continue. The early check is accepted; the four pinned actions were checked against GitHub. Go on to points 5 to 7 on a fresh database. Then one more point, 8, because about 22 slices merge one after another and each waits 22 to 26 minutes for the journeys and the security suite: split both in CI so that each part takes about half, with every test still run once in every pull request. (a) The journeys: two parts per project by whole spec files, each part with its own database, seed and sign-in, balanced by the measured time of each file; a test in ci-journeys.test.ts proves that the parts together are every spec, none twice. A picture that depended on a file of the other part is a fault of the journey: make it hold only its own rows, never remake it to fit. (b) The security suite: its db, domain and web parts as jobs of their own, with a last job that keeps the exact name Security suite (real Postgres), since the ruleset asks for that name: it runs always and passes only when every part succeeded, so a part that is skipped, cancelled or failed fails it. No more than 20 jobs at once is GitHub's limit for this account: count them and say the number for one pull request. The merge workflow reads the whole run's result, so a part that fails still stops the merge; prove it from automerge.yml's own lines. If (a) needs more than six journeys mended, build (b) alone and report the list. Tier B, but it changes how the checks run: two reviews follow.

lane: 509
role: fix
branch: fix/sr1-last-points
run_file: docs/runs/phase7/sr1-sessions-lockout.md
wait_for: none
done_when: report: sr1-last-points fixes
note: A side branch of feat/sr1-sessions-lockout, whose prep runs on seat 14 at the same time; the lead merges yours into it. Fix five low points, each with its test: your own V1 to V4 of review/sr1-verify-2, and seat 1's V1 of review/sr1-verify-1 (takeHour in lockout.ts: the hour's count lives PLACE_SECONDS longer than its hour, in the incr and the incrBy, with the crossing test kept). Then your open question: bring the random run back as a test of the repository with a fixed seed and a short length, keep its long form for running by hand, run it long, and trace the sign-out nobody asked for to its order of events; fix it if it is ours, and say so plainly if it is the model's. Touch nothing else, and do not take main in.
