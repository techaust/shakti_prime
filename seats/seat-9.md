seat: 9
max_agents: 2
updated: 23-12-2026 13:09 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 647
role: review
branch: review/fu-phone-signout-2
run_file: docs/runs/phase7/fu-phone-signout.md
wait_for: none
done_when: review: fu-phone-signout done
note: Tier A, the second of two; do not read the other's. The phone's side: what stays in the store, the secure store, the files and the alerts after each of the three sign-outs, with no signal, the app closed at each write, a sync or an upload under way, and another person signing in; that unsent work is never lost and never shown to another; the random run with seeds of your own and faults of your own planted. Lane 602 comes first when both want the machine.

lane: 668
role: prep
branch: fix/fu-money-confirm
run_file: docs/runs/phase7/fu-money-confirm.md
wait_for: none
done_when: report: fu-money-confirm on the queue
note: Short, beside your review of the phone. Very good prep. The queue before this slice: origin/fix/fu-imports-truth, which holds pull request 454 (projects, files, lighter pages, the journeys in two parts), sales assistants, sales and imports; messaging is being lined up beside you and takes its own numbers. Merge it, renumber after 0424, join tools/copy-lint/copy-lint.config.json (both sides' keys). The page limits are lower there, /hr/holidays, /hr/offices and /tally-checks among them: none is raised; a question too heavy loads with its form and not before the page. Your six pictures again with its snap.ts, which leaves out the page's blocks behind a dialog, each project's part whole on a fresh database; no other picture changes. Typecheck, the unit tests, the security suite once, build, js-budget. Link the run file from the design (phase5.md), never from a table's row of 05-database.md. One push.
