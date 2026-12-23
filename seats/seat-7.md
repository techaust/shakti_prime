seat: 7
max_agents: 2
updated: 23-12-2026 21:26 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 775
role: prep
branch: fix/fu-orders-without-prices
run_file: docs/runs/phase7/fu-orders-without-prices.md
wait_for: none
done_when: report: fu-orders-without-prices pictures
note: First in line and short: GitHub cannot make a new picture. On the branch as the lead pushed it (a7b950f7c), with e2e:snap in the Linux image, on a fresh database, only orders-without-prices.spec.ts, dispatch-gates.spec.ts and dispatch.spec.ts in the three projects, --update-snapshots=changed. Open each; commit; report. Nothing else changes there.

lane: 774
role: build
branch: feat/vs-visits
run_file: docs/runs/phase7/vs-visits.md
wait_for: none
done_when: report: vs-visits early check
note: Your orders without prices are on the merge line, with GitHub running the whole: push nothing more there; fine work. Next, the visit schedule and what hangs on it, the projects area's second part: the early check only, its reads and commands with their tests by role and company and their plans at volume; no screen, those wait for vs-shell. Take in feat/vs-projects (its early check is approved; its rule of what a project waits for is yours to use) and origin/fix/fu-visits-end, which holds main (#474; migrations to 0452): the visits of an ended project. Every mark is answered by visual-borders.md section 2, the rows projects (on main). fix/fu-visit-cancelled (seat 10) and fix/fu-leave-cancel (seat 19) touch the schedule: keep to their fields and take them in when they report. Number after 0460.
